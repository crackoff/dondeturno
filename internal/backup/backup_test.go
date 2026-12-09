package backup

import (
	"compress/gzip"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/go-sql-driver/mysql"
)

func TestRunRotatesAndUploads(t *testing.T) {
	dir := t.TempDir()
	// A foreign file in the directory is never touched.
	os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("x"), 0o600)
	clock := time.Date(2026, 12, 1, 6, 30, 0, 0, time.UTC)
	var uploaded []string
	b := &Backup{
		Dir:  dir,
		Keep: 7,
		Dump: func(_ context.Context, w io.Writer) error {
			_, err := io.WriteString(w, "-- dump\nCREATE TABLE x;\n")
			return err
		},
		Upload: func(_ context.Context, name, path string) error {
			uploaded = append(uploaded, name)
			_, err := os.Stat(path)
			return err
		},
		Now: func() time.Time { return clock },
	}
	var paths []string
	for i := 0; i < 10; i++ {
		p, err := b.Run(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		paths = append(paths, p)
		clock = clock.Add(24 * time.Hour)
	}
	ents, _ := os.ReadDir(dir)
	var names []string
	for _, e := range ents {
		names = append(names, e.Name())
	}
	sort.Strings(names)
	if len(names) != 8 || names[0] != "dondeturno-20261204T063000Z.sql.gz" || names[6] != "dondeturno-20261210T063000Z.sql.gz" || names[7] != "notes.txt" {
		t.Fatalf("files %v", names)
	}
	if len(uploaded) != 10 || uploaded[9] != "dondeturno-20261210T063000Z.sql.gz" {
		t.Fatalf("uploaded %v", uploaded)
	}
	f, _ := os.Open(paths[9])
	defer f.Close()
	zr, err := gzip.NewReader(f)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(zr)
	if string(body) != "-- dump\nCREATE TABLE x;\n" {
		t.Fatalf("content %q", body)
	}
	if st, _ := os.Stat(paths[9]); st.Mode().Perm() != 0o600 {
		t.Fatalf("mode %v", st.Mode())
	}
}

func TestRunDumpFailureLeavesNoFile(t *testing.T) {
	dir := t.TempDir()
	b := &Backup{Dir: dir, Dump: func(_ context.Context, w io.Writer) error {
		io.WriteString(w, "partial")
		return errors.New("boom")
	}}
	if _, err := b.Run(context.Background()); err == nil || !strings.Contains(err.Error(), "boom") {
		t.Fatalf("err %v", err)
	}
	ents, _ := os.ReadDir(dir)
	if len(ents) != 0 {
		t.Fatalf("left %v", ents)
	}
}

func TestRunWithoutUploadWarnsOnly(t *testing.T) {
	b := &Backup{Dir: t.TempDir(), Dump: func(context.Context, io.Writer) error { return nil }}
	if _, err := b.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	b.Upload = func(context.Context, string, string) error { return errors.New("r2 down") }
	if p, err := b.Run(context.Background()); err == nil || p == "" {
		t.Fatalf("upload error not returned: %v", err)
	}
}

func TestOptionFile(t *testing.T) {
	c, _ := mysql.ParseDSN(`dt:p"a\ss@tcp(127.0.0.1:3307)/dondeturno_dev`)
	got := OptionFile(c)
	want := "[client]\nuser=\"dt\"\npassword=\"p\\\"a\\\\ss\"\nhost=\"127.0.0.1\"\nport=3307\nprotocol=TCP\n"
	if got != want {
		t.Fatalf("got %q", got)
	}
	c, _ = mysql.ParseDSN(`dondeturno@unix(/run/mysqld/mysqld.sock)/dondeturno`)
	if got := OptionFile(c); got != "[client]\nuser=\"dondeturno\"\nsocket=\"/run/mysqld/mysqld.sock\"\n" {
		t.Fatalf("socket %q", got)
	}
}
