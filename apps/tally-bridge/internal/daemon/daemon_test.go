package daemon

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/indisoftpro/tally-bridge/internal/bridge"
	bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"
	"github.com/indisoftpro/tally-bridge/internal/tray"
)

type stubTally struct {
	pingErr   error
	companies []string
}

func (s *stubTally) Ping() error                      { return s.pingErr }
func (s *stubTally) ListCompanies() ([]string, error) { return s.companies, nil }

type stubCloud struct {
	invocations int
	err         error
	nextStatus  string
}

func (s *stubCloud) SendHeartbeatV2(_ string, _ ed25519.PrivateKey, req bridge.HeartbeatV2Request, _ time.Time) (*bridge.HeartbeatV2Response, error) {
	s.invocations++
	if s.err != nil {
		return nil, s.err
	}
	status := s.nextStatus
	if status == "" {
		if !req.TallyReachable {
			status = "tally_offline"
		} else {
			status = "online"
		}
	}
	return &bridge.HeartbeatV2Response{
		OK:                  true,
		Status:              status,
		PollIntervalSeconds: int(DefaultIdlePollInterval.Seconds()),
	}, nil
}

func TestIdlePollingBudgetWithinHobbyLimit(t *testing.T) {
	if DefaultIdlePollInterval != 60*time.Second {
		t.Fatalf("DefaultIdlePollInterval = %v, want 60s", DefaultIdlePollInterval)
	}

	ks := bridgecrypto.NewMemoryKeyStore()
	_, priv, _, err := bridgecrypto.GenerateKeyPair()
	if err != nil {
		t.Fatal(err)
	}
	_ = ks.Save("dev-budget", priv)

	clock := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	cloud := &stubCloud{}
	d := &Daemon{
		DeviceID:   "dev-budget",
		ExpectedCo: "Synthetic Alpha Mfg Pvt Ltd",
		TallyPort:  9000,
		KeyStore:   ks,
		Tally:      &stubTally{companies: []string{"Synthetic Alpha Mfg Pvt Ltd"}},
		Cloud:      cloud,
		Now:        func() time.Time { return clock },
	}

	end := clock.Add(24 * time.Hour)
	for clock.Before(end) {
		res, stepErr := d.Step(context.Background())
		if stepErr != nil {
			t.Fatalf("step failed: %v", stepErr)
		}
		if res.NextInterval < DefaultIdlePollInterval {
			t.Fatalf("idle interval %v dropped below 60s floor", res.NextInterval)
		}
		clock = clock.Add(res.NextInterval)
	}

	// Strict Hobby-tier budget check: <= 1,440 calls/day baseline and much lower with idle escalation.
	if cloud.invocations > 1440 {
		t.Fatalf("24h idle invocations = %d, exceeds 1440/day Hobby budget", cloud.invocations)
	}
	if cloud.invocations > 400 {
		t.Fatalf("expected extended idle escalation to keep 24h invocations <= 400, got %d", cloud.invocations)
	}
}

func TestDaemonStatesAndRevocationWipesKey(t *testing.T) {
	ks := bridgecrypto.NewMemoryKeyStore()
	_, priv, _, _ := bridgecrypto.GenerateKeyPair()
	_ = ks.Save("dev-1", priv)

	var logBuf bytes.Buffer
	tr := tray.NewNoopController()
	cloud := &stubCloud{}
	tallyProbe := &stubTally{pingErr: errors.New("connection refused")}

	d := &Daemon{
		DeviceID:   "dev-1",
		ExpectedCo: "Synthetic Alpha Mfg Pvt Ltd",
		TallyPort:  9000,
		KeyStore:   ks,
		Tally:      tallyProbe,
		Cloud:      cloud,
		Tray:       tr,
		Logger:     NewRedactedLogger(&logBuf),
	}

	// 1. Offline Tally sets Tray to StatusTallyOffline
	res, err := d.Step(context.Background())
	if err != nil {
		t.Fatalf("offline step err: %v", err)
	}
	if res.Status != "tally_offline" || tr.LastStatus != tray.StatusTallyOffline {
		t.Fatalf("got status=%s tray=%s, want tally_offline", res.Status, tr.LastStatus)
	}

	// 2. Wrong company sets Tray to StatusWrongCompany
	tallyProbe.pingErr = nil
	tallyProbe.companies = []string{"Synthetic Beta Services"}
	cloud.nextStatus = "wrong_company"
	res, err = d.Step(context.Background())
	if err != nil {
		t.Fatalf("wrong-company step err: %v", err)
	}
	if tr.LastStatus != tray.StatusWrongCompany {
		t.Fatalf("tray status = %s, want wrong_company", tr.LastStatus)
	}

	// 3. Revocation deletes local private key immediately
	cloud.err = bridge.ErrDeviceRevoked
	res, err = d.Step(context.Background())
	if !errors.Is(err, bridge.ErrDeviceRevoked) || !res.Revoked {
		t.Fatalf("expected ErrDeviceRevoked, got res=%+v err=%v", res, err)
	}
	if _, loadErr := ks.Load("dev-1"); !errors.Is(loadErr, bridgecrypto.ErrKeyNotFound) {
		t.Fatalf("expected key deleted after revocation, load err=%v", loadErr)
	}

	// 4. Redacted logger scrubs GSTIN/PAN/tokens
	d.Logger.Info("probe",
		slog.String("gstin", "27SYNTH0000A1Z5"),
		slog.String("private_key", "supersecret"),
	)
	logged := logBuf.String()
	if strings.Contains(logged, "27SYNTH0000A1Z5") || strings.Contains(logged, "supersecret") {
		t.Fatalf("logger leaked unredacted value: %s", logged)
	}
}
