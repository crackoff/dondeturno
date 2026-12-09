// Package web serves the built SPA embedded from dist/ (written by the frontend build, vite outDir).
package web

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
	"testing/fstest"
	"time"
)

// dist/ is written (and emptied first) by the Vite build; dist_placeholder.html keeps the pattern matching
// when dist/ does not exist yet, and is served as index.html until the frontend is built.
//
//go:embed all:dist*
var dist embed.FS

type file struct {
	data []byte
	etag string
	ct   string
}

// Handler serves files from dist with cache headers; unknown non-asset paths get index.html
// (client-side routes like /admin/nautico-ribera/estudiantes or /l/K7Q2X9PM).
//
//	/assets/*            public, max-age=31536000, immutable (hashed file names)
//	index.html, sw.js,
//	manifest, registerSW no-cache
//	other files          public, max-age=86400
func Handler() (http.Handler, error) {
	var root fs.FS = dist
	if _, err := fs.Stat(dist, "dist/index.html"); err == nil {
		if root, err = fs.Sub(dist, "dist"); err != nil {
			return nil, err
		}
	} else {
		ph, err := fs.ReadFile(dist, "dist_placeholder.html")
		if err != nil {
			return nil, err
		}
		root = placeholderFS(ph)
	}
	files := map[string]*file{}
	err := fs.WalkDir(root, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, err := fs.ReadFile(root, p)
		if err != nil {
			return err
		}
		sum := sha256.Sum256(b)
		ct := mime.TypeByExtension(path.Ext(p))
		if ct == "" {
			ct = http.DetectContentType(b)
		}
		if strings.HasSuffix(p, ".webmanifest") {
			ct = "application/manifest+json"
		}
		files["/"+p] = &file{data: b, etag: `"` + hex.EncodeToString(sum[:8]) + `"`, ct: ct}
		return nil
	})
	if err != nil {
		return nil, err
	}
	index := files["/index.html"]
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		p := path.Clean("/" + r.URL.Path)
		f, ok := files[p]
		switch {
		case ok && p != "/index.html":
			w.Header().Set("Cache-Control", cacheControl(p))
		case strings.HasPrefix(p, "/assets/") || (!ok && path.Ext(p) != "" && !strings.HasPrefix(p, "/l/")):
			http.NotFound(w, r)
			return
		default:
			if index == nil {
				http.NotFound(w, r)
				return
			}
			f = index
			w.Header().Set("Cache-Control", "no-cache")
		}
		w.Header().Set("Content-Type", f.ct)
		w.Header().Set("ETag", f.etag)
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(f.data))
	}), nil
}

func cacheControl(p string) string {
	switch {
	case strings.HasPrefix(p, "/assets/"):
		return "public, max-age=31536000, immutable"
	case p == "/sw.js", p == "/registerSW.js", strings.HasSuffix(p, ".webmanifest"), strings.HasPrefix(p, "/workbox-"):
		return "no-cache"
	default:
		return "public, max-age=86400"
	}
}

// placeholderFS is an FS with only index.html (frontend not built yet).
func placeholderFS(index []byte) fs.FS {
	return fstest.MapFS{"index.html": &fstest.MapFile{Data: index}}
}
