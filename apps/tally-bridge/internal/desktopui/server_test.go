package desktopui

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/indisoftpro/tally-bridge/internal/app"
	bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"
	"github.com/indisoftpro/tally-bridge/internal/tray"
)

func TestDesktopUISecurityMiddleware(t *testing.T) {
	dir := t.TempDir()
	rt, err := app.NewRuntime(app.Options{
		DataDir:  dir,
		DevMode:  false,
		KeyStore: bridgecrypto.NewMemoryKeyStore(),
		Tray:     tray.NewNoopController(),
	})
	if err != nil {
		t.Fatal(err)
	}

	srv, err := NewServer(rt, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = srv.Close(context.Background()) }()

	client := &http.Client{}

	// 1. Missing token -> 401 Unauthorized (with no CORS headers)
	req1, _ := http.NewRequest(http.MethodGet, "http://"+srv.Addr()+"/api/status", nil)
	resp1, err := client.Do(req1)
	if err != nil {
		t.Fatal(err)
	}
	resp1.Body.Close()
	if resp1.StatusCode != http.StatusUnauthorized {
		t.Fatalf("missing token status = %d, want 401", resp1.StatusCode)
	}
	if resp1.Header.Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("unexpected CORS header emitted")
	}

	// 2. Wrong token -> 401 Unauthorized
	req2, _ := http.NewRequest(http.MethodGet, "http://"+srv.Addr()+"/api/status", nil)
	req2.Header.Set("X-Bridge-Token", "deadbeef")
	resp2, err := client.Do(req2)
	if err != nil {
		t.Fatal(err)
	}
	resp2.Body.Close()
	if resp2.StatusCode != http.StatusUnauthorized {
		t.Fatalf("wrong token status = %d, want 401", resp2.StatusCode)
	}

	// 3. DNS rebinding / mismatched Host header -> 403 Forbidden via direct handler
	rec := httptest.NewRecorder()
	reqHost := httptest.NewRequest(http.MethodGet, "http://"+srv.Addr()+"/api/status", nil)
	reqHost.Host = "evil.rebind.test:9999"
	reqHost.Header.Set("X-Bridge-Token", srv.Token())
	srv.srv.Handler.ServeHTTP(rec, reqHost)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("DNS-rebinding Host status = %d, want 403", rec.Code)
	}

	// 4. Cross-origin POST -> 403 Forbidden
	reqOrig, _ := http.NewRequest(http.MethodPost, "http://"+srv.Addr()+"/api/probe", bytes.NewBufferString(`{}`))
	reqOrig.Header.Set("X-Bridge-Token", srv.Token())
	reqOrig.Header.Set("Origin", "https://attacker.example")
	respOrig, err := client.Do(reqOrig)
	if err != nil {
		t.Fatal(err)
	}
	respOrig.Body.Close()
	if respOrig.StatusCode != http.StatusForbidden {
		t.Fatalf("cross-origin POST status = %d, want 403", respOrig.StatusCode)
	}

	// 5. Valid token serves index HTML cleanly & status JSON
	reqIdx, _ := http.NewRequest(http.MethodGet, srv.URL(), nil)
	respIdx, err := client.Do(reqIdx)
	if err != nil {
		t.Fatal(err)
	}
	respIdx.Body.Close()
	if respIdx.StatusCode != http.StatusOK {
		t.Fatalf("valid GET / status = %d, want 200", respIdx.StatusCode)
	}

	reqStatus, _ := http.NewRequest(http.MethodGet, "http://"+srv.Addr()+"/api/status", nil)
	reqStatus.Header.Set("X-Bridge-Token", srv.Token())
	respStatus, err := client.Do(reqStatus)
	if err != nil {
		t.Fatal(err)
	}
	defer respStatus.Body.Close()
	if respStatus.StatusCode != http.StatusOK {
		t.Fatalf("valid GET /api/status = %d, want 200", respStatus.StatusCode)
	}
	var snap app.StatusSnapshot
	if err := json.NewDecoder(respStatus.Body).Decode(&snap); err != nil {
		t.Fatalf("decode status: %v", err)
	}
	if snap.Paired || snap.ServerURL != app.ProductionServerURL {
		t.Fatalf("unexpected initial status snapshot: %+v", snap)
	}
}
