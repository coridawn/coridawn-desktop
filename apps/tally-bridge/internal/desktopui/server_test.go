package desktopui

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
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

func TestOpenWebEndpointSecurityAndWorkspaceURL(t *testing.T) {
	ks := bridgecrypto.NewMemoryKeyStore()
	_, priv, _, err := bridgecrypto.GenerateKeyPair()
	if err != nil {
		t.Fatal(err)
	}
	_ = ks.Save("dev-openweb-1", priv)

	dir := t.TempDir()
	_ = app.SaveState(dir, app.PersistedState{
		DeviceID:            "dev-openweb-1",
		CompanyID:           "co-1",
		WorkspaceBridgePath: "/c/co-f2955f62/settings/bridge",
		ServerURL:           "http://localhost:3000",
		TallyPort:           59999,
	})

	rt, err := app.NewRuntime(app.Options{
		DataDir:   dir,
		DevMode:   true,
		ServerURL: "http://localhost:3000",
		TallyPort: 59999,
		KeyStore:  ks,
		Tray:      tray.NewNoopController(),
	})
	if err != nil {
		t.Fatalf("NewRuntime: %v", err)
	}

	srv, err := NewServer(rt, func() {})
	if err != nil {
		t.Fatalf("NewServer: %v", err)
	}
	defer srv.Close(context.Background())

	var opened []string
	srv.openBrowser = func(u string) error {
		opened = append(opened, u)
		return nil
	}

	// Missing token rejected
	unauthReq, _ := http.NewRequest(http.MethodPost, "http://"+srv.Addr()+"/api/open-web", strings.NewReader(`{"target":"inbox"}`))
	unauthResp, err := http.DefaultClient.Do(unauthReq)
	if err != nil {
		t.Fatalf("unauth request failed: %v", err)
	}
	unauthResp.Body.Close()
	if unauthResp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", unauthResp.StatusCode)
	}

	// Unsupported target rejected
	badTargetReq, _ := http.NewRequest(http.MethodPost, "http://"+srv.Addr()+"/api/open-web?token="+srv.Token(), strings.NewReader(`{"target":"evil"}`))
	badTargetReq.Header.Set("Origin", "http://"+srv.Addr())
	badResp, err := http.DefaultClient.Do(badTargetReq)
	if err != nil {
		t.Fatalf("badTarget request failed: %v", err)
	}
	badResp.Body.Close()
	if badResp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for bad target, got %d", badResp.StatusCode)
	}

	// Valid inbox target opens workspace path via injected browser launcher
	okReq, _ := http.NewRequest(http.MethodPost, "http://"+srv.Addr()+"/api/open-web?token="+srv.Token(), strings.NewReader(`{"target":"inbox"}`))
	okReq.Header.Set("Origin", "http://"+srv.Addr())
	okResp, err := http.DefaultClient.Do(okReq)
	if err != nil {
		t.Fatalf("valid request failed: %v", err)
	}
	okResp.Body.Close()
	if okResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", okResp.StatusCode)
	}
	if len(opened) != 1 || opened[0] != "http://localhost:3000/c/co-f2955f62/settings/bridge" {
		t.Fatalf("unexpected opened URLs: %v", opened)
	}
}
