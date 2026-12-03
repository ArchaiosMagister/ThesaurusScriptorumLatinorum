// Private local preview launcher. No external services or runtime required.
package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
)

const address = "127.0.0.1:8125"
const origin = "http://" + address
const base = "/ThesaurusLocal/"
const version = "Thesaurus-private-R18"
const statusPath = "/__thesaurus/status"
const stopPath = "/__thesaurus/stop"

func handler(root fs.FS, host, token string, stop func()) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Loopback binding plus exact Host prevents LAN access and DNS rebinding.
		if r.Host != host {
			http.Error(w, "Host no autorizado", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.URL.Path == statusPath {
			if r.Method != http.MethodGet {
				w.WriteHeader(405)
				return
			}
			fmt.Fprint(w, version)
			return
		}
		if r.URL.Path == stopPath {
			if r.Method != http.MethodPost || subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Thesaurus-Token")), []byte(token)) != 1 {
				w.WriteHeader(403)
				return
			}
			w.WriteHeader(204)
			stop()
			return
		}
		// The desktop package serves its resources directly, without service workers.
		if r.Header.Get("Service-Worker") == "script" {
			http.Error(w, "Modo local: no se requiere service worker", http.StatusNotFound)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.WriteHeader(405)
			return
		}
		if !strings.HasPrefix(r.URL.Path, base) {
			http.NotFound(w, r)
			return
		}
		name := strings.TrimPrefix(r.URL.Path, base)
		if strings.HasSuffix(r.URL.Path, "/") {
			name += "index.html"
		}
		if !fs.ValidPath(name) || strings.Contains(name, "\\") {
			http.NotFound(w, r)
			return
		}
		f, err := root.Open(name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil || !st.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		seeker, ok := f.(io.ReadSeeker)
		if !ok {
			http.Error(w, "Recurso no disponible", 500)
			return
		}
		switch filepath.Ext(name) {
		case ".js", ".mjs":
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		case ".wasm":
			w.Header().Set("Content-Type", "application/wasm")
		case ".webmanifest":
			w.Header().Set("Content-Type", "application/manifest+json")
		case ".json":
			w.Header().Set("Content-Type", "application/json")
		case ".woff2":
			w.Header().Set("Content-Type", "font/woff2")
		}
		http.ServeContent(w, r, name, st.ModTime(), seeker)
	})
}

// Only temporary test profiles override this directory. Finder always uses the
// existing macOS per-user cache directory, and Safari keeps the same origin.
var testControlDir string

var client = &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func status() bool {
	res, err := client.Get(origin + statusPath)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, 256))
	return err == nil && res.StatusCode == 200 && string(b) == version
}
func tokenPath() (string, error) {
	dir, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	if testControlDir != "" {
		dir = testControlDir
	} else {
		dir = filepath.Join(dir, "ThesaurusCandidata")
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	return filepath.Join(dir, "R18-control"), nil
}
func dialog(message string, confirm bool) bool {
	if runtime.GOOS != "darwin" {
		fmt.Fprintln(os.Stderr, message)
		return !confirm
	}
	script := `on run argv
 display dialog (item 1 of argv) with title "Thesaurus Scriptorum Latinorum" buttons {"Aceptar"} default button "Aceptar" with icon note
end run`
	if confirm {
		script = `on run argv
 display dialog (item 1 of argv) with title "Thesaurus Scriptorum Latinorum" buttons {"Cancelar", "Cerrar servidor"} default button "Cancelar" cancel button "Cancelar" with icon caution
end run`
	}
	return exec.Command("/usr/bin/osascript", "-e", script, message).Run() == nil
}
func openBrowser() error {
	if runtime.GOOS != "darwin" {
		return nil
	}
	return exec.Command("/usr/bin/open", "-a", "Safari", origin+base).Run()
}
func stopServer() error {
	if !status() {
		return errors.New("La candidata R18 no está ejecutándose en el puerto 8125.")
	}
	if !dialog("Cierra primero las pestañas de Thesaurus y comprueba que has guardado los cambios. ¿Cerrar el servidor local?", true) {
		return nil
	}
	path, err := tokenPath()
	if err != nil {
		return err
	}
	token, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	req, err := http.NewRequest(http.MethodPost, origin+stopPath, nil)
	if err != nil {
		return err
	}
	req.Header.Set("X-Thesaurus-Token", string(token))
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 204 {
		return fmt.Errorf("No se pudo cerrar el servidor (%d)", res.StatusCode)
	}
	// The 204 confirms acceptance, not completion of server.Shutdown.
	// Wait for this instance to retire its control file before returning.
	return waitForControlRelease(path, string(token), 7*time.Second)
}

func waitForControlRelease(path, token string, limit time.Duration) error {
	deadline := time.Now().Add(limit)
	for {
		current, err := os.ReadFile(path)
		if errors.Is(err, os.ErrNotExist) || (err == nil && string(current) != token) {
			return nil
		}
		if err != nil {
			return err
		}
		if time.Now().After(deadline) {
			return errors.New("El servidor aún está cerrándose. Espera a que termine antes de abrir otra revisión.")
		}
		time.Sleep(50 * time.Millisecond)
	}
}

func serve(root string, browser bool) error {
	if st, err := os.Stat(filepath.Join(root, "index.html")); err != nil || !st.Mode().IsRegular() {
		return errors.New("No se encuentra la aplicación compilada dentro del paquete.")
	}
	path, err := tokenPath()
	if err != nil {
		return err
	}
	lock, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer lock.Close()
	if err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		if status() && browser {
			return openBrowser()
		}
		return errors.New("Thesaurus R18 está iniciándose o cerrándose. Vuelve a abrirlo en unos segundos.")
	}
	listener, err := net.Listen("tcp4", address)
	if err != nil {
		return fmt.Errorf("El puerto local 8125 está ocupado. Cierra la candidata anterior y vuelve a abrir R18: %w", err)
	}
	defer listener.Close()
	raw := make([]byte, 32)
	if _, err = rand.Read(raw); err != nil {
		return err
	}
	token := hex.EncodeToString(raw)
	// Rename a private, freshly created file, rather than following an old symlink.
	tmp, err := os.CreateTemp(filepath.Dir(path), "control-")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err = tmp.WriteString(token); err != nil {
		tmp.Close()
		return err
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	if err = os.Rename(tmp.Name(), path); err != nil {
		return err
	}
	defer os.Remove(path)
	stopped := make(chan struct{}, 1)
	stop := func() {
		select {
		case stopped <- struct{}{}:
		default:
		}
	}
	server := &http.Server{Handler: handler(os.DirFS(root), address, token, stop), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 32 << 10}
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	if browser {
		if err = openBrowser(); err != nil {
			server.Close()
			return fmt.Errorf("No se pudo abrir Safari: %w", err)
		}
	}
	signals := make(chan os.Signal, 1)
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(signals)
	select {
	case <-stopped:
	case <-signals:
	case err = <-done:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return server.Shutdown(ctx)
}
func main() {
	exe, err := os.Executable()
	if err != nil {
		dialog(err.Error(), false)
		os.Exit(1)
	}
	if filepath.Base(exe) == "CerrarThesaurus" {
		err = stopServer()
	} else if len(os.Args) == 3 && os.Args[1] == "--serve-test" {
		testControlDir = os.Getenv("THESAURUS_TEST_CONTROL_DIR")
		err = serve(os.Args[2], false)
	} else {
		err = serve(filepath.Join(filepath.Dir(exe), "..", "Resources", "dist-candidate"), true)
	}
	if err != nil {
		dialog(err.Error(), false)
		os.Exit(1)
	}
}
