package bridge

import (
	"crypto/ed25519"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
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
