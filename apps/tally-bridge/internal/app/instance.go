package app

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type instanceMeta struct {
	LockAddr string `json:"lockAddr"`
	Token    string `json:"token"`
	UIURL    string `json:"uiUrl"`
}

// InstanceLock opens an authenticated loopback control server so clicking a coridawn-bridge:// link
// or double-clicking the executable re-focuses or hands off pairing to the live background instance.
type InstanceLock struct {
	ln       net.Listener
	srv      *http.Server
	metaPath string
	token    string
	uiURL    string
	mu       sync.RWMutex
	onFocus  func(uri string)
}

func TryAcquireSingleInstance(dataDir string, openURI string, onFocus func(uri string)) (*InstanceLock, string, bool) {
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return nil, "", true
	}
	metaPath := filepath.Join(dataDir, "instance.json")

	if raw, err := os.ReadFile(metaPath); err == nil {
		var existing instanceMeta
		if json.Unmarshal(raw, &existing) == nil && existing.LockAddr != "" && existing.Token != "" {
			if handoffToRunningInstance(existing, openURI) {
				return nil, existing.UIURL, false
			}
		}
	}

	rawTok := make([]byte, 32)
	_, _ = rand.Read(rawTok)
	tok := hex.EncodeToString(rawTok)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, "", true
	}

	lock := &InstanceLock{
		ln:       ln,
		metaPath: metaPath,
		token:    tok,
		onFocus:  onFocus,
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/handoff", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		gotTok := r.Header.Get("X-Instance-Token")
		if len(gotTok) != len(tok) || subtle.ConstantTimeCompare([]byte(gotTok), []byte(tok)) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		var body struct {
			URI string `json:"uri"`
		}
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
		lock.mu.RLock()
		fn := lock.onFocus
		lock.mu.RUnlock()
		if fn != nil {
			go fn(strings.TrimSpace(body.URI))
		}
		w.WriteHeader(http.StatusOK)
	})

	lock.srv = &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 3 * time.Second,
	}
	go func() {
		_ = lock.srv.Serve(ln)
	}()
	lock.writeMeta("")
	return lock, "", true
}

func handoffToRunningInstance(existing instanceMeta, openURI string) bool {
	payload, _ := json.Marshal(struct {
		URI string `json:"uri,omitempty"`
	}{
		URI: strings.TrimSpace(openURI),
	})
	req, err := http.NewRequest(http.MethodPost, "http://"+existing.LockAddr+"/handoff", bytes.NewReader(payload))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Instance-Token", existing.Token)
	client := &http.Client{Timeout: 1500 * time.Millisecond}
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

func (l *InstanceLock) SetFocusHandler(fn func(uri string)) {
	if l == nil {
		return
	}
	l.mu.Lock()
	l.onFocus = fn
	l.mu.Unlock()
}

func (l *InstanceLock) RecordUIURL(uiURL string) {
	if l == nil || l.ln == nil {
		return
	}
	l.mu.Lock()
	l.uiURL = strings.TrimSpace(uiURL)
	l.mu.Unlock()
	l.writeMeta(strings.TrimSpace(uiURL))
}

func (l *InstanceLock) writeMeta(uiURL string) {
	data, _ := json.Marshal(instanceMeta{
		LockAddr: l.ln.Addr().String(),
		Token:    l.token,
		UIURL:    uiURL,
	})
	_ = os.WriteFile(l.metaPath, data, 0o600)
}

func (l *InstanceLock) Close() {
	if l == nil {
		return
	}
	if l.srv != nil {
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		_ = l.srv.Shutdown(ctx)
		cancel()
	} else if l.ln != nil {
		_ = l.ln.Close()
	}
	if l.metaPath != "" {
		_ = os.Remove(l.metaPath)
	}
}
