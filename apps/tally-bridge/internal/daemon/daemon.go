package daemon

import (
	"context"
	"crypto/ed25519"
	"errors"
	"io"
	"log/slog"
	"regexp"
	"strings"
	"time"

	"github.com/indisoftpro/tally-bridge/internal/bridge"
	bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"
	"github.com/indisoftpro/tally-bridge/internal/tray"
)

// Tightening (OQ-10): Default idle polling interval is locked to 60 seconds
// (never 30s) so idle devices stay within Vercel Hobby invocation limits.
const (
	DefaultIdlePollInterval  = 60 * time.Second
	ExtendedIdlePollInterval = 5 * time.Minute
	ActivePollInterval       = 5 * time.Second
	MaxErrorBackoff          = 5 * time.Minute
	IdleEscalationThreshold  = 10 * time.Minute
)

var (
	gstinRedactor = regexp.MustCompile(`\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b`)
	panRedactor   = regexp.MustCompile(`\b[A-Z]{5}[0-9]{4}[A-Z]\b`)
)

// RedactString strips sensitive Indian tax IDs and credential-like strings from log attributes.
func RedactString(s string) string {
	out := gstinRedactor.ReplaceAllString(s, "[GSTIN]")
	out = panRedactor.ReplaceAllString(out, "[PAN]")
	return out
}

// NewRedactedLogger creates a structured slog logger that scrubs tax IDs and secrets.
func NewRedactedLogger(w io.Writer) *slog.Logger {
	h := slog.NewJSONHandler(w, &slog.HandlerOptions{
		Level: slog.LevelInfo,
		ReplaceAttr: func(_ []string, a slog.Attr) slog.Attr {
			switch strings.ToLower(a.Key) {
			case "privatekey", "private_key", "signature", "token", "bearer", "password", "secret":
				return slog.String(a.Key, "[REDACTED]")
			}
			if a.Value.Kind() == slog.KindString {
				return slog.String(a.Key, RedactString(a.Value.String()))
			}
			return a
		},
	})
	return slog.New(h)
}

// TallyInspector abstracts local TallyPrime probing for tests vs live HTTP XML client.
type TallyInspector interface {
	Ping() error
	ListCompanies() ([]string, error)
}

// HeartbeatTransport abstracts the cloud v2 heartbeat POST for unit testing.
type HeartbeatTransport interface {
	SendHeartbeatV2(deviceID string, priv ed25519.PrivateKey, reqPayload bridge.HeartbeatV2Request, now time.Time) (*bridge.HeartbeatV2Response, error)
}

type PollState struct {
	HasActiveWork       bool
	ConsecutiveFailures int
	IdleDuration        time.Duration
	ServerSuggestedSec  int
}

// NextPollInterval computes the adaptive outbound poll delay while respecting
// the 60s default idle cadence and exponential error backoff capped at 5 minutes.
func NextPollInterval(state PollState) time.Duration {
	if state.ConsecutiveFailures > 0 {
		shift := min(state.ConsecutiveFailures-1, 5)
		backoff := DefaultIdlePollInterval * time.Duration(1<<shift)
		if backoff > MaxErrorBackoff {
			return MaxErrorBackoff
		}
		return backoff
	}
	if state.HasActiveWork {
		return ActivePollInterval
	}
	base := DefaultIdlePollInterval
	if state.ServerSuggestedSec >= int(DefaultIdlePollInterval.Seconds()) {
		base = time.Duration(state.ServerSuggestedSec) * time.Second
	}
	if state.IdleDuration >= IdleEscalationThreshold && ExtendedIdlePollInterval > base {
		return ExtendedIdlePollInterval
	}
	return base
}

type Daemon struct {
	DeviceID     string
	ExpectedCo   string
	TallyPort    int
	AgentVersion string
	KeyStore     bridgecrypto.KeyStore
	Tally        TallyInspector
	Cloud        HeartbeatTransport
	Tray         tray.Controller
	Logger       *slog.Logger
	Now          func() time.Time

	consecutiveFailures int
	idleSince           time.Time
}

type StepResult struct {
	Status       string
	NextInterval time.Duration
	Revoked      bool
}

func (d *Daemon) now() time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

// Step performs one probe + signed heartbeat iteration. If the cloud reports DEVICE_REVOKED,
// the local key is deleted immediately from KeyStore and Revoked=true is returned.
func (d *Daemon) Step(_ context.Context) (StepResult, error) {
	now := d.now()
	if d.idleSince.IsZero() {
		d.idleSince = now
	}

	priv, err := d.KeyStore.Load(d.DeviceID)
	if err != nil {
		return StepResult{}, err
	}

	hb := bridge.HeartbeatV2Request{
		TallyPort:    d.TallyPort,
		AgentVersion: d.AgentVersion,
	}

	if err := d.Tally.Ping(); err != nil {
		errMsg := RedactString(err.Error())
		hb.TallyReachable = false
		hb.LastError = &errMsg
		if d.Tray != nil {
			d.Tray.SetStatus(tray.StatusTallyOffline, "TallyPrime offline")
		}
	} else {
		hb.TallyReachable = true
		companies, listErr := d.Tally.ListCompanies()
		if listErr != nil {
			errMsg := RedactString(listErr.Error())
			hb.LastError = &errMsg
		} else if len(companies) > 0 {
			active := matchCompanyOrFirst(d.ExpectedCo, companies)
			hb.TallyCompanyName = &active
		}
	}

	resp, err := d.Cloud.SendHeartbeatV2(d.DeviceID, priv, hb, now)
	if err != nil {
		if errors.Is(err, bridge.ErrDeviceRevoked) {
			_ = d.KeyStore.Delete(d.DeviceID)
			if d.Tray != nil {
				d.Tray.SetStatus(tray.StatusRevoked, "Device revoked")
			}
			if d.Logger != nil {
				d.Logger.Warn("bridge device revoked; local key wiped", slog.String("device_id", d.DeviceID))
			}
			return StepResult{Status: "revoked", Revoked: true}, err
		}
		d.consecutiveFailures++
		delay := NextPollInterval(PollState{ConsecutiveFailures: d.consecutiveFailures})
		if d.Logger != nil {
			d.Logger.Warn("heartbeat failed", slog.Int("failures", d.consecutiveFailures), slog.Duration("next_delay", delay))
		}
		return StepResult{Status: "error", NextInterval: delay}, err
	}

	d.consecutiveFailures = 0
	if d.Tray != nil {
		switch resp.Status {
		case string(tray.StatusWrongCompany):
			d.Tray.SetStatus(tray.StatusWrongCompany, "Wrong Tally company open")
		case string(tray.StatusTallyOffline):
			d.Tray.SetStatus(tray.StatusTallyOffline, "TallyPrime offline")
		default:
			d.Tray.SetStatus(tray.StatusOnline, "Connected")
		}
	}

	delay := NextPollInterval(PollState{
		IdleDuration:       now.Sub(d.idleSince),
		ServerSuggestedSec: resp.PollIntervalSeconds,
	})
	return StepResult{Status: resp.Status, NextInterval: delay}, nil
}

func matchCompanyOrFirst(expected string, companies []string) string {
	want := strings.TrimSpace(strings.ToLower(expected))
	if want != "" {
		for _, c := range companies {
			if strings.TrimSpace(strings.ToLower(c)) == want {
				return c
			}
		}
	}
	return companies[0]
}
