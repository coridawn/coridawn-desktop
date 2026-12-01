package app

import (
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"strings"
)

type instanceInfo struct {
	UIURL string `json:"uiUrl"`
}

// AcquireSingleInstance opens a loopback lock socket so double-clicking the executable
// re-opens the existing running Desktop Bridge window instead of spawning duplicate agents.
type InstanceLock struct {
	ln       net.Listener
	metaPath string
}

func TryAcquireSingleInstance(dataDir string) (*InstanceLock, string, bool) {
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return nil, "", true
	}
	metaPath := filepath.Join(dataDir, "instance.json")

	// Bind an ephemeral loopback control port only when none is active, or check saved lock.
	if raw, err := os.ReadFile(metaPath); err == nil {
		var existing struct {
			LockAddr string `json:"lockAddr"`
			UIURL    string `json:"uiUrl"`
		}
		if json.Unmarshal(raw, &existing) == nil && existing.LockAddr != "" {
			if conn, dialErr := net.Dial("tcp", existing.LockAddr); dialErr == nil {
				_ = conn.Close()
				return nil, existing.UIURL, false
			}
		}
	}

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, "", true
	}

	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			_ = c.Close()
		}
	}()

	return &InstanceLock{ln: ln, metaPath: metaPath}, "", true
}

func (l *InstanceLock) RecordUIURL(uiURL string) {
	if l == nil || l.ln == nil {
		return
	}
	data, _ := json.Marshal(struct {
		LockAddr string `json:"lockAddr"`
		UIURL    string `json:"uiUrl"`
	}{
		LockAddr: l.ln.Addr().String(),
		UIURL:    strings.TrimSpace(uiURL),
	})
	_ = os.WriteFile(l.metaPath, data, 0o600)
}

func (l *InstanceLock) Close() {
	if l == nil {
		return
	}
	if l.ln != nil {
		_ = l.ln.Close()
	}
	if l.metaPath != "" {
		_ = os.Remove(l.metaPath)
	}
}
