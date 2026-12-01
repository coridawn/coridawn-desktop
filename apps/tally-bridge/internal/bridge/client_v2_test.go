package bridge

import (
	"crypto/ed25519"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"
)

func TestClientV2ClaimHeartbeatAndRevoked(t *testing.T) {
	pub, priv, pubB64, err := bridgecrypto.GenerateKeyPair()
	if err != nil {
		t.Fatal(err)
	}

	revoked := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/bridge/v2/pair/claim":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"deviceId":"11111111-1111-1111-1111-111111111111","companyId":"22222222-2222-2222-2222-222222222222","maskedCompanyLabel":"Sy***td","pollIntervalSeconds":60}`))
		case "/api/bridge/v2/heartbeat":
			if revoked {
				w.WriteHeader(http.StatusUnauthorized)
				_, _ = w.Write([]byte(`{"code":"DEVICE_REVOKED","error":"revoked"}`))
				return
			}
			body, _ := io.ReadAll(r.Body)
			tsHeader := r.Header.Get("x-bridge-timestamp")
			nonce := r.Header.Get("x-bridge-nonce")
			sigB64 := r.Header.Get("x-bridge-signature")
			var ts int64 = 1764590000
			if tsHeader != "1764590000" {
				t.Fatalf("unexpected timestamp %s", tsHeader)
			}
			canonical := bridgecrypto.BuildCanonicalPayload("POST", "/api/bridge/v2/heartbeat", ts, nonce, body)
			sig, _ := base64.StdEncoding.DecodeString(sigB64)
			if !ed25519.Verify(pub, []byte(canonical), sig) {
				t.Fatal("server rejected Ed25519 signature")
			}
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"ok":true,"status":"online","pollIntervalSeconds":60}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	c := NewClient(srv.URL)
	claimed, err := c.ClaimPairV2(ClaimPairV2Request{
		Code:       "ABCD-EFGH",
		DeviceName: "TestPC",
		OS:         "windows",
		PublicKey:  pubB64,
		TallyPort:  9000,
	})
	if err != nil {
		t.Fatalf("ClaimPairV2 failed: %v", err)
	}
	if claimed.PollIntervalSeconds != 60 {
		t.Fatalf("PollIntervalSeconds = %d, want 60", claimed.PollIntervalSeconds)
	}

	now := time.Unix(1764590000, 0).UTC()
	hb, err := c.SendHeartbeatV2(claimed.DeviceID, priv, HeartbeatV2Request{TallyReachable: true}, now)
	if err != nil {
		t.Fatalf("SendHeartbeatV2 failed: %v", err)
	}
	if hb.Status != "online" {
		t.Fatalf("Status = %s, want online", hb.Status)
	}

	revoked = true
	_, err = c.SendHeartbeatV2(claimed.DeviceID, priv, HeartbeatV2Request{TallyReachable: true}, now)
	if err != ErrDeviceRevoked {
		t.Fatalf("expected ErrDeviceRevoked, got %v", err)
	}
}

func TestHumanFriendlyErrorTranslationStripsHTML(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Header.Get("X-Case") {
		case "html404":
			w.Header().Set("Content-Type", "text/html")
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`<!DOCTYPE html><html><head><title>404: This page could not be found.</title></head><body><h1>404</h1></body></html>`))
		case "json401":
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":"Pairing code expired"}`))
		default:
			w.WriteHeader(http.StatusInternalServerError)
			_, _ = w.Write([]byte(`<html><body>Internal error stack</body></html>`))
		}
	}))
	defer srv.Close()

	// Test HTML 404 from pair claim
	c := NewClient(srv.URL)
	_, err := c.ClaimPairV2(ClaimPairV2Request{
		Code:       "JD57-TGAJ",
		DeviceName: "TestPC",
		OS:         "windows",
		PublicKey:  "abc",
	})
	if err == nil {
		t.Fatal("expected error")
	}
	msg := err.Error()
	if strings.Contains(strings.ToLower(msg), "<!doctype") || strings.Contains(strings.ToLower(msg), "<html") {
		t.Fatalf("error leaked raw HTML: %q", msg)
	}
	if !strings.Contains(msg, "temporarily unavailable") {
		// default handler returned 500
		t.Fatalf("unexpected 500 friendly msg: %q", msg)
	}

	// Test direct newHTTPAPIError cases
	err404 := newHTTPAPIError("pair", http.MethodPost, "/api/bridge/v2/pair/claim", 404, []byte(`<!DOCTYPE html><html><body>Not Found</body></html>`))
	if strings.Contains(strings.ToLower(err404.Error()), "<html") || strings.Contains(strings.ToLower(err404.Error()), "doctype") {
		t.Fatalf("404 leaked HTML: %q", err404.Error())
	}
	if !strings.Contains(err404.Error(), "Couldn't reach the Coridawn sync service") {
		t.Fatalf("404 copy mismatch: %q", err404.Error())
	}
	diag := DiagnosticDetail(err404)
	if strings.Contains(strings.ToLower(diag), "<html") || !strings.Contains(diag, "status=404") {
		t.Fatalf("diagnostic mismatch: %q", diag)
	}

	err401 := newHTTPAPIError("pair", http.MethodPost, "/api/bridge/v2/pair/claim", 401, []byte(`{"error":"invalid"}`))
	if !strings.Contains(err401.Error(), "expired or was already used") {
		t.Fatalf("401 copy mismatch: %q", err401.Error())
	}

	// Unreachable port -> clean offline message
	deadClient := NewClient("http://127.0.0.1:1")
	_, deadErr := deadClient.ClaimPairV2(ClaimPairV2Request{Code: "JD57-TGAJ"})
	if deadErr == nil || !strings.Contains(deadErr.Error(), "Cannot reach Coridawn right now") {
		t.Fatalf("unexpected transport error message: %v", deadErr)
	}
}
