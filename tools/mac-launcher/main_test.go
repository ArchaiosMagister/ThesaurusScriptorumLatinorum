package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"
	"time"
)

func TestPrivateServer(t *testing.T) {
	root := fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("Thesaurus")}, "modulos/solver.wasm": &fstest.MapFile{Data: []byte("wasm")}}
	stopped := false
	h := handler(root, address, "secret", func() { stopped = true })
	cases := []struct {
		method, path, host, token string
		code                      int
		mime                      string
	}{
		{"GET", base, address, "", 200, "text/html; charset=utf-8"},
		{"HEAD", base + "modulos/solver.wasm", address, "", 200, "application/wasm"},
		{"GET", base + "../index.html", address, "", 404, ""},
		{"GET", base + "modulos/", address, "", 404, ""},
		{"GET", base + "not-here.js", address, "", 404, ""},
		{"GET", base, "attacker.example", "", 403, ""},
		{"POST", base, address, "", 405, ""},
		{"GET", stopPath, address, "secret", 403, ""},
		{"POST", stopPath, address, "wrong", 403, ""},
		{"GET", statusPath, address, "", 200, ""},
	}
	for _, c := range cases {
		r := httptest.NewRequest(c.method, "http://"+c.host+c.path, nil)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != c.code {
			t.Errorf("%s %s: %d want %d", c.method, c.path, w.Code, c.code)
		}
		if c.mime != "" && w.Header().Get("Content-Type") != c.mime {
			t.Errorf("MIME %s", w.Header().Get("Content-Type"))
		}
	}
	if stopped {
		t.Fatal("una petición no autorizada cerró el servidor")
	}
	r := httptest.NewRequest(http.MethodPost, origin+stopPath, nil)
	r.Header.Set("X-Thesaurus-Token", "secret")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 204 || !stopped {
		t.Fatal("no se cerró")
	}
}

func TestWaitForControlRelease(t *testing.T) {
	path := filepath.Join(t.TempDir(), "control")
	if err := os.WriteFile(path, []byte("old-token"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := waitForControlRelease(path, "old-token", 10*time.Millisecond); err == nil {
		t.Fatal("confirmed before server completed shutdown")
	}
	go func() { time.Sleep(30 * time.Millisecond); _ = os.Remove(path) }()
	if err := waitForControlRelease(path, "old-token", time.Second); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("new-token"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := waitForControlRelease(path, "old-token", time.Second); err != nil {
		t.Fatal(err)
	}
}

func TestLocalScopeDoesNotServePreviousWorkerOrRegisterNewOne(t *testing.T) {
	root := fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("R15")}, "sw.js": &fstest.MapFile{Data: []byte("worker")}}
	h := handler(root, address, "secret", func() {})
	for _, c := range []struct {
		path, worker string
		code         int
	}{
		{"/ThesaurusScriptorumLatinorum/", "", 404}, {base, "", 200}, {base + "sw.js", "script", 404},
	} {
		r := httptest.NewRequest(http.MethodGet, origin+c.path, nil)
		r.Header.Set("Service-Worker", c.worker)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != c.code {
			t.Fatalf("%s: %d != %d", c.path, w.Code, c.code)
		}
	}
}
