package media_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
	"dondeturno/internal/media"
	"dondeturno/internal/store"
	"dondeturno/internal/testdb"
)

// AWS documentation example "GET Object" (Signature Version 4, S3).
func TestSignV4KnownVector(t *testing.T) {
	req, _ := http.NewRequest("GET", "https://examplebucket.s3.amazonaws.com/test.txt", nil)
	req.Header.Set("Range", "bytes=0-9")
	ts := time.Date(2013, 5, 24, 0, 0, 0, 0, time.UTC)
	media.SignV4(req, "AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "us-east-1", "s3",
		"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", ts)
	want := "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
		"SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, " +
		"Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
	if got := req.Header.Get("Authorization"); got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}
}

func TestR2PutDelete(t *testing.T) {
	var got []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		got = append(got, fmt.Sprintf("%s %s %s %d %t", r.Method, r.URL.Path, r.Header.Get("Content-Type"), len(b),
			strings.HasPrefix(r.Header.Get("Authorization"), "AWS4-HMAC-SHA256 Credential=key/")))
		if r.Method == "DELETE" {
			w.WriteHeader(404) // missing object is fine
		}
	}))
	defer srv.Close()
	c := &media.R2{Endpoint: srv.URL, Bucket: "media", AccessKey: "key", SecretKey: "secret"}
	if err := c.Put(context.Background(), "p/abc.jpg", []byte("12345"), "image/jpeg"); err != nil {
		t.Fatal(err)
	}
	if err := c.Delete(context.Background(), "p/abc.jpg"); err != nil {
		t.Fatal(err)
	}
	f, _ := os.CreateTemp(t.TempDir(), "b")
	f.WriteString("backup")
	f.Close()
	if err := c.PutFile(context.Background(), "db/x.sql.gz", f.Name(), "application/gzip"); err != nil {
		t.Fatal(err)
	}
	want := "PUT /media/p/abc.jpg image/jpeg 5 true|DELETE /media/p/abc.jpg  0 true|PUT /media/db/x.sql.gz application/gzip 6 true"
	if strings.Join(got, "|") != want {
		t.Fatalf("got %q", strings.Join(got, "|"))
	}
	srv.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Error(w, "denied", 403) })
	if err := c.Put(context.Background(), "p/abc.jpg", []byte("x"), "image/jpeg"); err == nil || !strings.Contains(err.Error(), "403") {
		t.Fatalf("want 403 error, got %v", err)
	}
}

func TestKeys(t *testing.T) {
	k := media.NewKey("p", ".jpg")
	if !media.ValidKey(k) || len(k) != len("p/")+24+len(".jpg") {
		t.Fatalf("key %q", k)
	}
	for _, bad := range []string{"../x.jpg", "p/../x.jpg", "p/x.exe", "P/X.jpg", "/p/x.jpg", "p//x.jpg"} {
		if media.ValidKey(bad) {
			t.Errorf("%q valid", bad)
		}
	}
}

func jpegWithExif(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{uint8(x), uint8(y), 100, 255})
		}
	}
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	payload := append([]byte("Exif\x00\x00"), []byte("GPS-SECRET-LOCATION")...)
	seg := []byte{0xFF, 0xE1, byte((len(payload) + 2) >> 8), byte(len(payload) + 2)}
	raw := b.Bytes()
	out := append([]byte{}, raw[:2]...)
	out = append(out, seg...)
	out = append(out, payload...)
	return append(out, raw[2:]...)
}

func TestProcessPhoto(t *testing.T) {
	in := jpegWithExif(t, 300, 200)
	out, err := media.ProcessPhoto(in)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(out, []byte("Exif")) || bytes.Contains(out, []byte("GPS-SECRET")) {
		t.Fatal("metadata kept")
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(out))
	if err != nil || format != "jpeg" || cfg.Width != 300 || cfg.Height != 200 {
		t.Fatalf("out %v %s %v", cfg, format, err)
	}
	// PNG with alpha → JPEG; big images are scaled to fit 1024.
	img := image.NewNRGBA(image.Rect(0, 0, 2048, 1024))
	var b bytes.Buffer
	png.Encode(&b, img)
	out, err = media.ProcessPhoto(b.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	if cfg, format, _ := image.DecodeConfig(bytes.NewReader(out)); format != "jpeg" || cfg.Width != 1024 || cfg.Height != 512 {
		t.Fatalf("scaled %v %s", cfg, format)
	}
	if _, err := media.ProcessPhoto([]byte("not an image")); err != media.ErrInvalid {
		t.Fatalf("garbage: %v", err)
	}
}

func TestLocalStore(t *testing.T) {
	l := &media.Local{Dir: t.TempDir()}
	k := media.NewKey("p", ".jpg")
	if err := l.Put(context.Background(), k, []byte("jpeg"), "image/jpeg"); err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	l.ServeHTTP(rec, httptest.NewRequest("GET", "/media/"+k, nil))
	if rec.Code != 200 || rec.Body.String() != "jpeg" || rec.Header().Get("Content-Type") != "image/jpeg" ||
		!strings.Contains(rec.Header().Get("Cache-Control"), "immutable") {
		t.Fatalf("serve %d %q %v", rec.Code, rec.Body, rec.Header())
	}
	for _, p := range []string{"/media/../media_test.go", "/media/p/nope.jpg", "/media/"} {
		rec = httptest.NewRecorder()
		l.ServeHTTP(rec, httptest.NewRequest("GET", p, nil))
		if rec.Code != 404 {
			t.Fatalf("%s: %d", p, rec.Code)
		}
	}
	if err := l.Delete(context.Background(), k); err != nil || l.Exists(k) {
		t.Fatalf("delete %v", err)
	}
	if err := l.Delete(context.Background(), k); err != nil {
		t.Fatalf("delete missing: %v", err)
	}
	if err := l.Put(context.Background(), "../evil.jpg", nil, ""); err == nil {
		t.Fatal("traversal accepted")
	}
}

// ── PUT/DELETE /me/photo through the full HTTP stack ──

var sharedDB *sql.DB

func TestMain(m *testing.M) {
	db, cleanup, err := testdb.Open(context.Background())
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	sharedDB = db
	code := m.Run()
	cleanup()
	os.Exit(code)
}

var seq atomic.Int64

func multipartBody(t *testing.T, field string, data []byte) ([]byte, string) {
	t.Helper()
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	fw, err := w.CreateFormFile(field, "photo.jpg")
	if err != nil {
		t.Fatal(err)
	}
	fw.Write(data)
	w.Close()
	return b.Bytes(), w.FormDataContentType()
}

func TestPhotoEndpoints(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	local := &media.Local{Dir: t.TempDir()}
	env.Server.Media = local
	u := testdb.User(t, env.DB, fmt.Sprintf("+5989977%04d", seq.Add(1)))
	tok := env.Login(u.ID)
	put := func(field string, data []byte) *apitest.Response {
		body, ct := multipartBody(t, field, data)
		return env.Do("PUT", "/api/v1/me/photo", body, tok, "Content-Type", ct)
	}
	keyOf := func(me api.Me) string {
		t.Helper()
		if me.User.PhotoUrl == nil {
			t.Fatal("no photo_url")
		}
		return strings.TrimPrefix(*me.User.PhotoUrl, env.Config.MediaURL+"/")
	}

	var me api.Me
	put("photo", jpegWithExif(t, 64, 64)).Expect(t, 200).JSON(t, &me)
	k1 := keyOf(me)
	stored, err := local.Read(k1)
	if err != nil || bytes.Contains(stored, []byte("GPS-SECRET")) {
		t.Fatalf("stored %v (metadata kept: %v)", err, bytes.Contains(stored, []byte("GPS-SECRET")))
	}
	if _, f, err := image.DecodeConfig(bytes.NewReader(stored)); err != nil || f != "jpeg" {
		t.Fatalf("not jpeg: %s %v", f, err)
	}

	// Replace: new key, old file deleted.
	put("photo", jpegWithExif(t, 32, 32)).Expect(t, 200).JSON(t, &me)
	k2 := keyOf(me)
	if k2 == k1 || local.Exists(k1) || !local.Exists(k2) {
		t.Fatalf("replace: %s → %s, old exists %v", k1, k2, local.Exists(k1))
	}
	got, _ := store.New(env.DB).GetUserByID(context.Background(), u.ID)
	if got.PhotoKey.String != k2 {
		t.Fatalf("db key %q", got.PhotoKey.String)
	}

	// Limits and bad input.
	big := make([]byte, media.MaxPhotoBytes+1)
	rand.Read(big)
	put("photo", big).ExpectError(t, 413, "photo_too_large")
	put("photo", make([]byte, 3<<20)).ExpectError(t, 413, "photo_too_large")
	put("photo", []byte("not an image")).ExpectError(t, 400, "photo_invalid")
	put("file", jpegWithExif(t, 8, 8)).ExpectError(t, 400, "photo_invalid")
	env.Do("PUT", "/api/v1/me/photo", map[string]any{"photo": "x"}, tok).ExpectError(t, 415, "unsupported_media_type")
	if !local.Exists(k2) {
		t.Fatal("failed uploads removed the current photo")
	}

	// Delete.
	env.Do("DELETE", "/api/v1/me/photo", nil, tok).Expect(t, 200).JSON(t, &me)
	if me.User.PhotoUrl != nil || local.Exists(k2) {
		t.Fatalf("after delete: %v exists %v", me.User.PhotoUrl, local.Exists(k2))
	}
	env.Do("DELETE", "/api/v1/me/photo", nil, tok).Expect(t, 200)
	env.Do("PUT", "/api/v1/me/photo", nil, "").ExpectError(t, 401, "unauthenticated")

	// The app serves the local store under /media/.
	put("photo", jpegWithExif(t, 16, 16)).Expect(t, 200).JSON(t, &me)
	res := env.Do("GET", "/media/"+keyOf(me), nil, "")
	if res.Status != 200 || res.Header.Get("Content-Type") != "image/jpeg" {
		t.Fatalf("serve %d %v", res.Status, res.Header)
	}
}
