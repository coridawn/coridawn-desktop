package app

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"
	"github.com/indisoftpro/tally-bridge/internal/simulator"
	"github.com/indisoftpro/tally-bridge/internal/tray"
)

func TestServerURLAllowlist(t *testing.T) {
	if _, err := ValidateServerURL("https://app.coridawn.com", false); err != nil {
		t.Fatalf("expected production URL allowed in release mode: %v", err)
	}
	if _, err := ValidateServerURL("http://localhost:3000", false); err == nil {
		t.Fatalf("expected localhost URL blocked when devMode=false")
	}
	if got, err := ValidateServerURL("http://localhost:3000/", true); err != nil || got != "http://localhost:3000" {
		t.Fatalf("expected localhost allowed in devMode=true, got (%q, %v)", got, err)
	}
	if _, err := ValidateServerURL("http://evil.example.com", true); err == nil {
		t.Fatalf("expected non-loopback plain HTTP rejected even in devMode")
	}
}

func TestNormalizePairCode(t *testing.T) {
	got, err := NormalizePairCode(" jd57 tgaj ")
	if err != nil || got != "JD57-TGAJ" {
		t.Fatalf("got (%q, %v), want (JD57-TGAJ, nil)", got, err)
	}
	if _, err := NormalizePairCode("123456"); err == nil {
		t.Fatalf("expected 6-digit v1 code rejected by v2 Crockford normalizer")
	}
}

func TestStateAndDPAPIKeyReuse(t *testing.T) {
	dir := t.TempDir()
	ks := bridgecrypto.NewPlatformKeyStore(KeyStoreDir(dir))

	rt1, err := NewRuntime(Options{
		DataDir:   dir,
		DevMode:   true,
		TallyPort: 9000,
		ServerURL: "http://localhost:3000",
		KeyStore:  ks,
		Tray:      tray.NewNoopController(),
	})
	if err != nil {
		t.Fatalf("NewRuntime 1: %v", err)
	}
	_, priv, _, err := bridgecrypto.GenerateKeyPair()
	if err != nil {
		t.Fatal(err)
	}
	if err := ks.Save("dev-123", priv); err != nil {
		t.Fatal(err)
	}
	rt1.mu.Lock()
	rt1.state.DeviceID = "dev-123"
	rt1.state.MaskedCompanyLabel = "Sy***d"
	_ = SaveState(dir, rt1.state)
	rt1.mu.Unlock()

	// Re-open Runtime on the same DataDir -> key & identity must persist seamlessly.
	rt2, err := NewRuntime(Options{
		DataDir:  dir,
		DevMode:  true,
		KeyStore: bridgecrypto.NewPlatformKeyStore(KeyStoreDir(dir)),
		Tray:     tray.NewNoopController(),
	})
	if err != nil {
		t.Fatalf("NewRuntime 2: %v", err)
	}
	snap := rt2.StatusSnapshot()
	if !snap.Paired || snap.DeviceID != "dev-123" || snap.ServerURL != "http://localhost:3000" {
		t.Fatalf("persisted snapshot mismatch: %+v", snap)
	}

	// Simulate crash recovery of state.json without any key material inside JSON.
	rawState, err := osReadFile(filepath.Join(dir, "state.json"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(strings.ToLower(rawState), "private") {
		t.Fatalf("state.json must never store private key material")
	}
}

func osReadFile(p string) (string, error) {
	b, err := os.ReadFile(p)
	return string(b), err
}

func TestEndToEndPairPollAndSyncAgainstSimulatorAndMockV2(t *testing.T) {
	sim := simulator.NewServer()
	defer sim.Close()

	var (
		mu             sync.Mutex
		claimedCode    string
		heartbeats     int
		uploadedChunks int
		completedJobs  int
		jobServed      bool
	)

	cloud := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		defer mu.Unlock()
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/pair/claim":
			var req struct {
				Code string `json:"code"`
			}
			_ = json.Unmarshal(body, &req)
			claimedCode = req.Code
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"deviceId":            "dev-e2e-1",
				"companyId":           "comp-e2e-1",
				"maskedCompanyLabel":  "Sy***td",
				"pollIntervalSeconds": 60,
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/heartbeat":
			heartbeats++
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"ok":                  true,
				"status":              "online",
				"pollIntervalSeconds": 60,
			})
		case r.Method == http.MethodGet && r.URL.Path == "/api/bridge/v2/jobs/next":
			if jobServed {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			jobServed = true
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"job": map[string]any{
					"jobId":        "job-e2e-1",
					"kind":         "incremental",
					"fromDate":     "2026-04-01",
					"toDate":       "2026-04-30",
					"cursorBefore": 0,
				},
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/jobs/job-e2e-1/chunks":
			uploadedChunks++
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"ok":true,"replayed":false,"byteLength":100,"totalJobBytes":100}`))
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/jobs/job-e2e-1/complete":
			completedJobs++
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"batchId":"batch-1","status":"ready_for_approval","totalItems":2,"validItems":2,"quarantinedItems":0,"autoApproved":false}`))
		case r.Method == http.MethodGet && r.URL.Path == "/api/bridge/v2/writeback/next":
			w.WriteHeader(http.StatusNoContent)
		default:
			http.NotFound(w, r)
		}
	}))
	defer cloud.Close()

	// Extract simulator ephemeral port
	simPort := 0
	for i := len(sim.URL()) - 1; i >= 0; i-- {
		if sim.URL()[i] == ':' {
			for _, ch := range sim.URL()[i+1:] {
				simPort = simPort*10 + int(ch-'0')
			}
			break
		}
	}

	dir := t.TempDir()
	rt, err := NewRuntime(Options{
		DataDir:   dir,
		DevMode:   true,
		ServerURL: cloud.URL,
		TallyPort: simPort,
		Tray:      tray.NewNoopController(),
	})
	if err != nil {
		t.Fatal(err)
	}

	if err := rt.Pair("jd57 tgaj", cloud.URL, simPort); err != nil {
		t.Fatalf("Pair failed: %v", err)
	}
	delay, err := rt.StepOnce(context.Background())
	if err != nil {
		t.Fatalf("StepOnce failed: %v", err)
	}
	if delay != 5*time.Second {
		t.Fatalf("expected ActivePollInterval 5s after active job, got %v", delay)
	}

	// Next idle poll must be >= 60s
	delayIdle, err := rt.StepOnce(context.Background())
	if err != nil {
		t.Fatalf("StepOnce idle failed: %v", err)
	}
	if delayIdle < 60*time.Second {
		t.Fatalf("expected >= 60s idle poll, got %v", delayIdle)
	}

	mu.Lock()
	defer mu.Unlock()
	if claimedCode != "JD57-TGAJ" || heartbeats < 2 || uploadedChunks == 0 || completedJobs != 1 {
		t.Fatalf("unexpected sync counts: code=%q hb=%d chunks=%d complete=%d", claimedCode, heartbeats, uploadedChunks, completedJobs)
	}
}

func TestDevModeDefaultsToLocalhostAndReleaseToProd(t *testing.T) {
	dir := t.TempDir()

	// Fresh release runtime -> https://app.coridawn.com
	rtRel, err := NewRuntime(Options{
		DataDir:  dir,
		DevMode:  false,
		KeyStore: bridgecrypto.NewMemoryKeyStore(),
		Tray:     tray.NewNoopController(),
	})
	if err != nil {
		t.Fatal(err)
	}
	if got := rtRel.StatusSnapshot().ServerURL; got != ProductionServerURL {
		t.Fatalf("release ServerURL = %q, want %q", got, ProductionServerURL)
	}

	// Launching --dev on the same unpaired DataDir must auto-default to http://localhost:3000!
	rtDev, err := NewRuntime(Options{
		DataDir:  dir,
		DevMode:  true,
		KeyStore: bridgecrypto.NewMemoryKeyStore(),
		Tray:     tray.NewNoopController(),
	})
	if err != nil {
		t.Fatal(err)
	}
	if got := rtDev.StatusSnapshot().ServerURL; got != DefaultDevServerURL {
		t.Fatalf("--dev ServerURL = %q, want %q", got, DefaultDevServerURL)
	}
	if !rtDev.StatusSnapshot().DevMode {
		t.Fatalf("expected DevMode=true in snapshot")
	}
}

func TestAutomationSettingsPersistenceAndPause(t *testing.T) {
	dir := t.TempDir()
	ks := bridgecrypto.NewMemoryKeyStore()
	rt1, err := NewRuntime(Options{
		DataDir:  dir,
		DevMode:  true,
		KeyStore: ks,
		Tray:     tray.NewNoopController(),
	})
	if err != nil {
		t.Fatal(err)
	}

	mins := 15
	keepTray := false
	paused := true
	notifs := false
	autoSync := true
	if err := rt1.UpdateSettings(AutomationSettings{
		AutoSyncEnabled:      &autoSync,
		AutoSyncMinutes:      &mins,
		KeepInTray:           &keepTray,
		Paused:               &paused,
		NotificationsEnabled: &notifs,
	}); err != nil {
		t.Fatalf("UpdateSettings failed: %v", err)
	}

	rt2, err := NewRuntime(Options{
		DataDir:  dir,
		DevMode:  true,
		KeyStore: ks,
		Tray:     tray.NewNoopController(),
	})
	if err != nil {
		t.Fatal(err)
	}
	snap := rt2.StatusSnapshot()
	if !snap.AutoSyncEnabled || snap.AutoSyncMinutes != 15 || snap.KeepInTray || !snap.Paused || snap.NotificationsEnabled {
		t.Fatalf("automation preferences did not persist accurately: %+v", snap)
	}

	// Paused StepOnce returns extended idle poll (5m)
	delay, _ := rt2.StepOnce(context.Background())
	if delay < 5*time.Minute {
		t.Fatalf("paused delay = %v, want >= 5m", delay)
	}
}

func TestSyncAbortsOnTallyCrashDuringVoucherExport(t *testing.T) {
	// 1 ListCompanies + 10 MasterCollections = 11 POST requests before voucher export triggers POST #12.
	// Note: Ping uses GET, ProbeTallyForce/initial ProbeTally uses ListCompanies, then processOneSyncJob calls ListCompanies again.
	// Configure simulator to drop right when voucher export starts by flipping DropAfterRequests once all masters finish.
	sim := simulator.NewServer()
	defer sim.Close()

	var (
		mu             sync.Mutex
		completedCalls int
		failedCalls    int
		failedMsg      string
		jobClaimed     bool
		chunksSent     int
	)

	cloud := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/pair/claim":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"deviceId":            "dev-abort-1",
				"companyId":           "comp-abort-1",
				"maskedCompanyLabel":  "Sy***td",
				"pollIntervalSeconds": 60,
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/heartbeat":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"ok":                  true,
				"status":              "online",
				"pollIntervalSeconds": 60,
			})
		case r.Method == http.MethodGet && r.URL.Path == "/api/bridge/v2/jobs/next":
			if jobClaimed {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			jobClaimed = true
			_ = json.NewEncoder(w).Encode(map[string]any{
				"job": map[string]any{
					"jobId":        "job-abort-1",
					"kind":         "initial",
					"fromDate":     "2026-04-01",
					"toDate":       "2026-04-30",
					"cursorBefore": 0,
				},
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/jobs/job-abort-1/chunks":
			chunksSent++
			// After the last master collection chunk is uploaded, simulate Tally crashing on the next POST (voucher export)!
			var chunkPayload struct {
				Entity string `json:"entity"`
			}
			_ = json.Unmarshal(body, &chunkPayload)
			if chunkPayload.Entity == "stock_item" {
				sim.Faults.DropAfterRequests = sim.PostRequests
			}
			_, _ = w.Write([]byte(`{"ok":true,"replayed":false,"byteLength":100,"totalJobBytes":100}`))
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/jobs/job-abort-1/complete":
			completedCalls++
			_, _ = w.Write([]byte(`{"batchId":"should-never-exist"}`))
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/jobs/job-abort-1/fail":
			failedCalls++
			var p struct {
				ErrorMessage string `json:"errorMessage"`
			}
			_ = json.Unmarshal(body, &p)
			failedMsg = p.ErrorMessage
			_, _ = w.Write([]byte(`{"ok":true}`))
		case r.Method == http.MethodGet && r.URL.Path == "/api/bridge/v2/writeback/next":
			w.WriteHeader(http.StatusNoContent)
		default:
			http.NotFound(w, r)
		}
	}))
	defer cloud.Close()

	simPort := 0
	for i := len(sim.URL()) - 1; i >= 0; i-- {
		if sim.URL()[i] == ':' {
			for _, ch := range sim.URL()[i+1:] {
				simPort = simPort*10 + int(ch-'0')
			}
			break
		}
	}

	dir := t.TempDir()
	rt, err := NewRuntime(Options{
		DataDir:   dir,
		DevMode:   true,
		ServerURL: cloud.URL,
		TallyPort: simPort,
		Tray:      tray.NewNoopController(),
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := rt.Pair("JD57-TGAJ", cloud.URL, simPort); err != nil {
		t.Fatalf("Pair failed: %v", err)
	}

	_, _ = rt.StepOnce(context.Background())

	mu.Lock()
	defer mu.Unlock()
	if completedCalls != 0 {
		t.Fatalf("CRITICAL: CompleteJobV2 was called %d time(s) despite voucher crash", completedCalls)
	}
	if failedCalls != 1 {
		t.Fatalf("expected FailJobV2 called once, got %d (chunksSent=%d)", failedCalls, chunksSent)
	}
	if !strings.Contains(strings.ToLower(failedMsg), "reading vouchers") {
		t.Fatalf("expected friendly voucher failure message, got %q", failedMsg)
	}

	snap := rt.StatusSnapshot()
	if snap.SyncProgress.Stage == "done" {
		t.Fatalf("CRITICAL: SyncProgress marked 'done' despite voucher export failure: %+v", snap.SyncProgress)
	}
	if snap.SyncProgress.Stage != "error" || snap.SyncProgress.StepIndex != 3 {
		t.Fatalf("expected error at step 3, got stage=%q step=%d", snap.SyncProgress.Stage, snap.SyncProgress.StepIndex)
	}
	if snap.LastSyncedAt != "" {
		t.Fatalf("expected LastSyncedAt empty on aborted sync, got %q", snap.LastSyncedAt)
	}
}

func TestIdlePollingSkipsWritebackWhenDisabledAndEnforcesBaselineUntilPosted(t *testing.T) {
	sim := simulator.NewServer()
	defer sim.Close()

	var (
		mu              sync.Mutex
		writebackPolls  int
		writebackOn     bool
		postedBaseline  bool
		claimedKind     string
		uploadedChunks  []string
	)

	cloud := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		defer mu.Unlock()
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/pair/claim":
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"deviceId":            "dev-wb-1",
				"companyId":           "comp-wb-1",
				"maskedCompanyLabel":  "Sy***td",
				"pollIntervalSeconds": 60,
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/heartbeat":
			syncMode := "full"
			if postedBaseline {
				syncMode = "incremental"
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"ok":                  true,
				"status":              "online",
				"pollIntervalSeconds": 60,
				"writebackEnabled":    writebackOn,
				"hasPostedBaseline":   postedBaseline,
				"syncMode":            syncMode,
			})
		case r.Method == http.MethodGet && r.URL.Path == "/api/bridge/v2/jobs/next":
			if len(uploadedChunks) > 0 {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			// Even if job says incremental on server mock, hasPostedBaseline=false + syncMode="full" forces full master export
			claimedKind = "incremental"
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"job": map[string]any{
					"jobId":             "job-base-1",
					"kind":              claimedKind,
					"fromDate":          "2026-04-01",
					"toDate":            "2026-04-30",
					"cursorBefore":      999,
					"hasPostedBaseline": postedBaseline,
					"syncMode":          "full",
				},
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/jobs/job-base-1/chunks":
			var p struct {
				Entity string `json:"entity"`
			}
			_ = json.Unmarshal(body, &p)
			uploadedChunks = append(uploadedChunks, p.Entity)
			_, _ = w.Write([]byte(`{"ok":true,"replayed":false,"byteLength":100,"totalJobBytes":100}`))
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/jobs/job-base-1/complete":
			_, _ = w.Write([]byte(`{"batchId":"b-1","status":"ready_for_approval","totalItems":5,"validItems":5,"quarantinedItems":0,"autoApproved":false}`))
		case r.Method == http.MethodGet && r.URL.Path == "/api/bridge/v2/writeback/next":
			writebackPolls++
			w.WriteHeader(http.StatusNoContent)
		default:
			http.NotFound(w, r)
		}
	}))
	defer cloud.Close()

	simPort := 0
	for i := len(sim.URL()) - 1; i >= 0; i-- {
		if sim.URL()[i] == ':' {
			for _, ch := range sim.URL()[i+1:] {
				simPort = simPort*10 + int(ch-'0')
			}
			break
		}
	}

	dir := t.TempDir()
	rt, err := NewRuntime(Options{
		DataDir:   dir,
		DevMode:   true,
		ServerURL: cloud.URL,
		TallyPort: simPort,
		Tray:      tray.NewNoopController(),
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := rt.Pair("JD57-TGAJ", cloud.URL, simPort); err != nil {
		t.Fatalf("Pair failed: %v", err)
	}

	// Step 1: writebackEnabled=false, hasPostedBaseline=false -> 0 writeback polls, full master export ran, cursor NOT prematurely advanced
	_, _ = rt.StepOnce(context.Background())

	mu.Lock()
	if writebackPolls != 0 {
		t.Fatalf("expected 0 /writeback/next polls when writebackEnabled=false, got %d", writebackPolls)
	}
	hasGroup := false
	hasItem := false
	hasVoucher := false
	for _, ent := range uploadedChunks {
		switch ent {
		case "account_group":
			hasGroup = true
		case "stock_item":
			hasItem = true
		case "voucher":
			hasVoucher = true
		}
	}
	mu.Unlock()

	if !hasGroup || !hasItem || !hasVoucher {
		t.Fatalf("expected full baseline export (groups, items, vouchers) when hasPostedBaseline=false, got entities=%v", uploadedChunks)
	}
	if snap := rt.StatusSnapshot(); snap.LastCursor != 0 {
		t.Fatalf("expected LastCursor to stay 0 until server confirms posted baseline, got %d", snap.LastCursor)
	}

	// Step 2: flip writebackEnabled=true on heartbeat -> /writeback/next is polled once
	mu.Lock()
	writebackOn = true
	mu.Unlock()
	_, _ = rt.StepOnce(context.Background())

	mu.Lock()
	gotPolls := writebackPolls
	mu.Unlock()
	if gotPolls != 1 {
		t.Fatalf("expected 1 /writeback/next poll when writebackEnabled=true, got %d", gotPolls)
	}
}

func TestNormalizeBridgeWorkspacePath(t *testing.T) {
	if got := NormalizeBridgeWorkspacePath("/c/co-f2955f62/settings/bridge"); got != "/c/co-f2955f62/settings/bridge" {
		t.Fatalf("expected valid workspace bridge path, got %q", got)
	}
	if got := NormalizeBridgeWorkspacePath("/settings/bridge"); got != "/settings/bridge" {
		t.Fatalf("expected /settings/bridge allowed, got %q", got)
	}
	for _, bad := range []string{"https://evil.example/settings/bridge", "//evil.example/c/foo/settings/bridge", "/c/../admin", "/c/foo/billing", "/c/co-123/settings/bridge?x=1"} {
		if got := NormalizeBridgeWorkspacePath(bad); got != "" {
			t.Fatalf("expected %q rejected, got %q", bad, got)
		}
	}
}

func TestWorkspaceBridgePathPersistsOnPairHeartbeatAndClearsOnDisconnect(t *testing.T) {
	dir := t.TempDir()
	ks := bridgecrypto.NewPlatformKeyStore(KeyStoreDir(dir))

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/bridge/v2/pair/claim":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"deviceId":            "dev-ws-1",
				"companyId":           "co-uuid-1",
				"companyHandle":       "co-f2955f62",
				"bridgeSettingsPath":  "/c/co-f2955f62/settings/bridge",
				"maskedCompanyLabel":  "In***ro",
				"pollIntervalSeconds": 60,
			})
		case "/api/bridge/v2/heartbeat":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"ok":                  true,
				"status":              "tally_offline",
				"pollIntervalSeconds": 60,
				"companyHandle":       "co-renamed9",
				"bridgeSettingsPath":  "/c/co-renamed9/settings/bridge",
				"hasPostedBaseline":   true,
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	rt, err := NewRuntime(Options{
		DataDir:   dir,
		DevMode:   true,
		TallyPort: 59999,
		ServerURL: srv.URL,
		KeyStore:  ks,
		Tray:      tray.NewNoopController(),
	})
	if err != nil {
		t.Fatalf("NewRuntime: %v", err)
	}

	// Default unpaired URL points to /settings/bridge
	unpairedURL, err := rt.ResolveBridgeWebURL("pair")
	if err != nil || unpairedURL != srv.URL+"/settings/bridge" {
		t.Fatalf("unpaired ResolveBridgeWebURL = (%q, %v)", unpairedURL, err)
	}

	if err := rt.Pair("E53Z-HDQ4", srv.URL, 59999); err != nil {
		t.Fatalf("Pair: %v", err)
	}
	pairedURL, err := rt.ResolveBridgeWebURL("inbox")
	if err != nil || pairedURL != srv.URL+"/c/co-f2955f62/settings/bridge" {
		t.Fatalf("paired ResolveBridgeWebURL = (%q, %v)", pairedURL, err)
	}

	_, _ = rt.StepOnce(context.Background())
	updatedURL, err := rt.ResolveBridgeWebURL("inbox")
	if err != nil || updatedURL != srv.URL+"/c/co-renamed9/settings/bridge" {
		t.Fatalf("heartbeat-updated ResolveBridgeWebURL = (%q, %v)", updatedURL, err)
	}

	_ = rt.Disconnect()
	if snap := rt.StatusSnapshot(); snap.WorkspaceBridgePath != "" {
		t.Fatalf("expected WorkspaceBridgePath cleared on Disconnect, got %q", snap.WorkspaceBridgePath)
	}
}

func TestDateWindowHelpersSpanBooksRange(t *testing.T) {
	if got := earliestValidISODate("", "2024-04-01", "2026-04-01"); got != "2024-04-01" {
		t.Fatalf("earliestValidISODate = %q, want 2024-04-01", got)
	}
	if got := latestValidISODate("2026-12-03", "2027-03-31", "not-a-date"); got != "2027-03-31" {
		t.Fatalf("latestValidISODate = %q, want 2027-03-31", got)
	}
}

