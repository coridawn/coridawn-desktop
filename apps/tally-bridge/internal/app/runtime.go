package app

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/indisoftpro/tally-bridge/internal/bridge"
	bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"
	"github.com/indisoftpro/tally-bridge/internal/daemon"
	syncengine "github.com/indisoftpro/tally-bridge/internal/sync"
	"github.com/indisoftpro/tally-bridge/internal/tally"
	"github.com/indisoftpro/tally-bridge/internal/tray"
)

type ActivityEvent struct {
	Time     string `json:"time"`
	Level    string `json:"level"`
	Message  string `json:"message"`
	Accounts int    `json:"accounts,omitempty"`
	Items    int    `json:"items,omitempty"`
	Vouchers int    `json:"vouchers,omitempty"`
}

type SyncProgress struct {
	Active     bool   `json:"active"`
	Stage      string `json:"stage"`     // idle, connecting, masters, vouchers, uploading, done, error
	StepIndex  int    `json:"stepIndex"` // 0..5
	Detail     string `json:"detail"`
	Accounts   int    `json:"accounts"`
	Items      int    `json:"items"`
	Vouchers   int    `json:"vouchers"`
	StartedAt  string `json:"startedAt,omitempty"`
	FinishedAt string `json:"finishedAt,omitempty"`
}

type CompanyOverview struct {
	Name         string `json:"name"`
	IsSelected   bool   `json:"isSelected"`
	IsExpected   bool   `json:"isExpected"`
	Accounts     int    `json:"accounts"`
	Items        int    `json:"items"`
	Vouchers     int    `json:"vouchers"`
	LastSyncedAt string `json:"lastSyncedAt,omitempty"`
}

type AutomationSettings struct {
	AutoSyncEnabled      *bool   `json:"autoSyncEnabled,omitempty"`
	AutoSyncMinutes      *int    `json:"autoSyncMinutes,omitempty"`
	StartWithWindows     *bool   `json:"startWithWindows,omitempty"`
	KeepInTray           *bool   `json:"keepInTray,omitempty"`
	Paused               *bool   `json:"paused,omitempty"`
	NotificationsEnabled *bool   `json:"notificationsEnabled,omitempty"`
	TallyPort            *int    `json:"tallyPort,omitempty"`
	DeviceName           *string `json:"deviceName,omitempty"`
	ServerURL            *string `json:"serverUrl,omitempty"`
}

type StatusSnapshot struct {
	Paired                bool              `json:"paired"`
	DevMode               bool              `json:"devMode"`
	AgentVersion          string            `json:"agentVersion"`
	DeviceID              string            `json:"deviceId,omitempty"`
	DeviceName            string            `json:"deviceName"`
	CompanyID             string            `json:"companyId,omitempty"`
	WorkspaceBridgePath   string            `json:"workspaceBridgePath,omitempty"`
	MaskedCompanyLabel    string            `json:"maskedCompanyLabel,omitempty"`
	ExpectedCompany       string            `json:"expectedCompany,omitempty"`
	ServerURL             string            `json:"serverUrl"`
	TallyPort             int               `json:"tallyPort"`
	Status                string            `json:"status"`
	TallyReachable        bool              `json:"tallyReachable"`
	TallyActiveCompany    string            `json:"tallyActiveCompany,omitempty"`
	TallyCompanies        []CompanyOverview `json:"tallyCompanies"`
	LastCursor            int64             `json:"lastCursor"`
	LastSyncedAt          string            `json:"lastSyncedAt,omitempty"`
	LastAccountsCount     int               `json:"lastAccountsCount"`
	LastItemsCount        int               `json:"lastItemsCount"`
	LastVouchersCount     int               `json:"lastVouchersCount"`
	AutoSyncEnabled       bool              `json:"autoSyncEnabled"`
	AutoSyncMinutes       int               `json:"autoSyncMinutes"`
	StartWithWindows      bool              `json:"startWithWindows"`
	KeepInTray            bool              `json:"keepInTray"`
	Paused                bool              `json:"paused"`
	NotificationsEnabled  bool              `json:"notificationsEnabled"`
	SyncProgress          SyncProgress      `json:"syncProgress"`
	NextPollSec           int               `json:"nextPollSec"`
	LastError             string            `json:"lastError,omitempty"`
	LastDiagnostic        string            `json:"lastDiagnostic,omitempty"`
	PendingProtocolCode   string            `json:"pendingProtocolCode,omitempty"`
	PendingProtocolServer string            `json:"pendingProtocolServer,omitempty"`
	Events                []ActivityEvent   `json:"events"`
}

type Options struct {
	DataDir   string
	DevMode   bool
	TallyPort int
	ServerURL string
	KeyStore  bridgecrypto.KeyStore
	Tray      tray.Controller
	Logger    *slog.Logger
	Now       func() time.Time
}

// Runtime coordinates pairing, Ed25519 heartbeats, incremental/full sync jobs,
// guarded write-back, Windows DPAPI keys, automation preferences, and tray status.
type Runtime struct {
	mu          sync.RWMutex
	dataDir     string
	devMode     bool
	state       PersistedState
	keys        bridgecrypto.KeyStore
	tray        tray.Controller
	logger      *slog.Logger
	now         func() time.Time
	cloud       *bridge.Client
	tallyClient *tally.Client

	tallyReachable        bool
	tallyCompany          string
	tallyCompanyNames     []string
	lastError             string
	lastDiagnostic        string
	syncProgress          SyncProgress
	syncInProgress        bool
	writebackEnabled      bool
	nextPollAt            time.Time
	idleSince             time.Time
	pendingProtocolCode   string
	pendingProtocolServer string
	pendingProtocolPath   string
	events                []ActivityEvent
	wakeCh                chan struct{}
	syncMu                sync.Mutex
}

func NewRuntime(opts Options) (*Runtime, error) {
	dataDir := strings.TrimSpace(opts.DataDir)
	if dataDir == "" {
		dataDir = DefaultDataDir()
	}
	st, _ := LoadState(dataDir, opts.DevMode)

	if opts.ServerURL != "" {
		validated, err := ValidateServerURL(opts.ServerURL, opts.DevMode)
		if err != nil {
			return nil, err
		}
		st.ServerURL = validated
	}
	if opts.TallyPort > 0 && opts.TallyPort <= 65535 {
		st.TallyPort = opts.TallyPort
	}
	if strings.TrimSpace(st.DeviceName) == "" {
		if host, err := os.Hostname(); err == nil && strings.TrimSpace(host) != "" {
			st.DeviceName = strings.TrimSpace(host)
		} else {
			st.DeviceName = "Windows Desktop"
		}
	}

	ks := opts.KeyStore
	if ks == nil {
		ks = bridgecrypto.NewPlatformKeyStore(KeyStoreDir(dataDir))
	}
	// If state claims paired but the encrypted DPAPI key is missing, revert cleanly to unpaired.
	if st.DeviceID != "" {
		if _, err := ks.Load(st.DeviceID); err != nil {
			st.DeviceID = ""
			st.CompanyID = ""
			st.WorkspaceBridgePath = ""
			st.MaskedCompanyLabel = ""
			st.ExpectedCompany = ""
			st.LastStatus = "unpaired"
		}
	}
	if IsAutoStartEnabled() {
		st.StartWithWindows = true
	}
	_ = SaveState(dataDir, st)

	logger := opts.Logger
	if logger == nil {
		logger = daemon.NewRedactedLogger(os.Stderr)
	}
	nowFn := opts.Now
	if nowFn == nil {
		nowFn = time.Now
	}

	r := &Runtime{
		dataDir: dataDir,
		devMode: opts.DevMode,
		state:   st,
		keys:    ks,
		tray:    opts.Tray,
		logger:  logger,
		now:     nowFn,
		syncProgress: SyncProgress{
			Stage:  "idle",
			Detail: "Ready",
		},
		wakeCh: make(chan struct{}, 1),
	}
	r.rebuildClientsLocked()
	return r, nil
}

func (r *Runtime) rebuildClientsLocked() {
	targetServer := strings.TrimSpace(r.state.ServerURL)
	if r.cloud == nil || r.cloud.BaseURL != targetServer {
		r.cloud = bridge.NewClient(targetServer)
	}
	targetTally := fmt.Sprintf("http://127.0.0.1:%d", r.state.TallyPort)
	if r.tallyClient == nil || r.tallyClient.BaseURL != targetTally {
		tc := tally.NewClient(targetTally)
		tc.TraceFn = func(step string, statusCode int, bodyBytes int, recordCount int) {
			if r.logger != nil {
				r.logger.Info("tally_xml_step",
					"step", step,
					"status", statusCode,
					"bytes", bodyBytes,
					"count", recordCount,
				)
			}
		}
		r.tallyClient = tc
	}
}

func (r *Runtime) recordEvent(level, msg string, counts ...int) {
	clean := daemon.RedactString(bridge.SanitizeRawText(msg))
	if clean == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	ev := ActivityEvent{
		Time:    r.now().Format("15:04:05"),
		Level:   level,
		Message: clean,
	}
	if len(counts) >= 3 {
		ev.Accounts = counts[0]
		ev.Items = counts[1]
		ev.Vouchers = counts[2]
	}
	r.events = append([]ActivityEvent{ev}, r.events...)
	if len(r.events) > 30 {
		r.events = r.events[:30]
	}
}

func (r *Runtime) Wake() {
	select {
	case r.wakeCh <- struct{}{}:
	default:
	}
}

func (r *Runtime) setErrorLocked(err error) {
	if err == nil {
		r.lastError = ""
		r.lastDiagnostic = ""
		return
	}
	r.lastError = daemon.RedactString(bridge.UserFriendlyError(err))
	r.lastDiagnostic = daemon.RedactString(bridge.DiagnosticDetail(err))
}

func (r *Runtime) setSyncProgress(p SyncProgress) {
	r.mu.Lock()
	r.syncProgress = p
	r.mu.Unlock()
}

func (r *Runtime) IsPaired() bool {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.state.DeviceID != ""
}

func (r *Runtime) StatusSnapshot() StatusSnapshot {
	r.mu.RLock()
	defer r.mu.RUnlock()
	nextSec := 0
	if !r.nextPollAt.IsZero() && !r.state.Paused {
		if d := r.nextPollAt.Sub(r.now()); d > 0 {
			nextSec = int(d.Seconds())
		}
	}
	evCopy := make([]ActivityEvent, len(r.events))
	copy(evCopy, r.events)

	companies := make([]CompanyOverview, 0, len(r.tallyCompanyNames))
	selected := pickCompany(r.state.ExpectedCompany, r.tallyCompanyNames)
	for _, name := range r.tallyCompanyNames {
		isSel := strings.EqualFold(strings.TrimSpace(name), strings.TrimSpace(selected))
		isExp := r.state.ExpectedCompany != "" && strings.EqualFold(strings.TrimSpace(name), strings.TrimSpace(r.state.ExpectedCompany))
		co := CompanyOverview{
			Name:       name,
			IsSelected: isSel,
			IsExpected: isExp,
		}
		if isSel {
			co.Accounts = r.state.LastAccountsCount
			co.Items = r.state.LastItemsCount
			co.Vouchers = r.state.LastVouchersCount
			co.LastSyncedAt = r.state.LastSyncedAt
		}
		companies = append(companies, co)
	}

	status := r.state.LastStatus
	if status == "" {
		if r.state.DeviceID == "" {
			status = "unpaired"
		} else {
			status = "connected"
		}
	}
	if r.state.Paused && r.state.DeviceID != "" {
		status = "paused"
	}

	return StatusSnapshot{
		Paired:                r.state.DeviceID != "",
		DevMode:               r.devMode,
		AgentVersion:          AgentVersion,
		DeviceID:              r.state.DeviceID,
		DeviceName:            r.state.DeviceName,
		CompanyID:             r.state.CompanyID,
		WorkspaceBridgePath:   r.state.WorkspaceBridgePath,
		MaskedCompanyLabel:    r.state.MaskedCompanyLabel,
		ExpectedCompany:       r.state.ExpectedCompany,
		ServerURL:             r.state.ServerURL,
		TallyPort:             r.state.TallyPort,
		Status:                status,
		TallyReachable:        r.tallyReachable,
		TallyActiveCompany:    r.tallyCompany,
		TallyCompanies:        companies,
		LastCursor:            r.state.LastCursor,
		LastSyncedAt:          r.state.LastSyncedAt,
		LastAccountsCount:     r.state.LastAccountsCount,
		LastItemsCount:        r.state.LastItemsCount,
		LastVouchersCount:     r.state.LastVouchersCount,
		AutoSyncEnabled:       r.state.AutoSyncEnabled,
		AutoSyncMinutes:       r.state.AutoSyncMinutes,
		StartWithWindows:      r.state.StartWithWindows,
		KeepInTray:            r.state.KeepInTray,
		Paused:                r.state.Paused,
		NotificationsEnabled:  r.state.NotificationsEnabled,
		SyncProgress:          r.syncProgress,
		NextPollSec:           nextSec,
		LastError:             r.lastError,
		LastDiagnostic:        r.lastDiagnostic,
		PendingProtocolCode:   r.pendingProtocolCode,
		PendingProtocolServer: r.pendingProtocolServer,
		Events:                evCopy,
	}
}

// ProbeTally performs a lightweight localhost GET ping check and only queries the XML
// Company collection on startup or offline -> online transition. While syncInProgress is true,
// returns cached status immediately without touching port 9000.
func (r *Runtime) ProbeTally(tallyPort int) (bool, string) {
	return r.probeTally(tallyPort, false)
}

// ProbeTallyForce runs a serialized liveness + Company collection refresh (explicit user Test/Refresh).
// Never runs while a sync job is actively streaming on port 9000.
func (r *Runtime) ProbeTallyForce(tallyPort int) (bool, string) {
	return r.probeTally(tallyPort, true)
}

func (r *Runtime) probeTally(tallyPort int, forceCompanyRefresh bool) (bool, string) {
	r.mu.Lock()
	if r.syncInProgress {
		reachable := r.tallyReachable
		active := r.tallyCompany
		r.mu.Unlock()
		return reachable, active
	}
	if tallyPort > 0 && tallyPort <= 65535 && tallyPort != r.state.TallyPort {
		r.state.TallyPort = tallyPort
		r.rebuildClientsLocked()
		_ = SaveState(r.dataDir, r.state)
		forceCompanyRefresh = true
	}
	tc := r.tallyClient
	expected := r.state.ExpectedCompany
	wasReachable := r.tallyReachable
	hasCachedCompanies := len(r.tallyCompanyNames) > 0
	cachedCompanies := append([]string(nil), r.tallyCompanyNames...)
	r.mu.Unlock()

	if err := tc.Ping(); err != nil {
		r.mu.Lock()
		r.tallyReachable = false
		r.tallyCompany = ""
		r.tallyCompanyNames = nil
		r.mu.Unlock()
		return false, ""
	}

	companies := cachedCompanies
	if forceCompanyRefresh || !wasReachable || !hasCachedCompanies {
		fetched, err := tc.ListCompanies()
		if err == nil {
			companies = fetched
		}
	}
	active := pickCompany(expected, companies)
	r.mu.Lock()
	r.tallyReachable = true
	r.tallyCompanyNames = companies
	r.tallyCompany = active
	r.mu.Unlock()
	return true, active
}

// Pair claims an 8-character Crockford code, saves the Ed25519 key in DPAPI storage,
// and triggers an immediate heartbeat + poll cycle.
func (r *Runtime) Pair(rawCode, serverURL string, tallyPort int) error {
	normalizedCode, err := NormalizePairCode(rawCode)
	if err != nil {
		return errors.New("Please enter a valid 8-character pairing code (example: JD57-TGAJ).")
	}

	r.mu.Lock()
	targetServer := r.state.ServerURL
	if strings.TrimSpace(serverURL) != "" {
		targetServer = serverURL
	}
	validatedURL, err := ValidateServerURL(targetServer, r.devMode)
	if err != nil {
		r.mu.Unlock()
		return err
	}
	port := r.state.TallyPort
	if tallyPort > 0 && tallyPort <= 65535 {
		port = tallyPort
	}
	r.state.ServerURL = validatedURL
	r.state.TallyPort = port
	deviceName := strings.TrimSpace(r.state.DeviceName)
	if deviceName == "" {
		deviceName = "Windows Desktop"
	}
	r.rebuildClientsLocked()
	cloud := r.cloud
	r.mu.Unlock()

	_, priv, pubB64, err := bridgecrypto.GenerateKeyPair()
	if err != nil {
		return fmt.Errorf("Could not create encrypted computer key: %w", err)
	}

	resp, err := cloud.ClaimPairV2(bridge.ClaimPairV2Request{
		Code:         normalizedCode,
		DeviceName:   deviceName,
		OS:           runtime.GOOS,
		Arch:         runtime.GOARCH,
		AgentVersion: AgentVersion,
		PublicKey:    pubB64,
		TallyPort:    port,
	})
	if err != nil {
		friendly := bridge.UserFriendlyError(err)
		r.mu.Lock()
		r.setErrorLocked(err)
		r.mu.Unlock()
		r.recordEvent("error", "Could not connect: "+friendly)
		return errors.New(friendly)
	}

	if err := r.keys.Save(resp.DeviceID, priv); err != nil {
		return fmt.Errorf("Could not save encrypted computer key: %w", err)
	}

	r.mu.Lock()
	r.state.DeviceID = resp.DeviceID
	r.state.CompanyID = resp.CompanyID
	if wsPath := NormalizeBridgeWorkspacePath(resp.BridgeSettingsPath); wsPath != "" {
		r.state.WorkspaceBridgePath = wsPath
	} else if r.pendingProtocolPath != "" {
		r.state.WorkspaceBridgePath = r.pendingProtocolPath
	} else if r.state.WorkspaceBridgePath == "" {
		r.state.WorkspaceBridgePath = "/settings/bridge"
	}
	r.state.MaskedCompanyLabel = resp.MaskedCompanyLabel
	if resp.PollIntervalSeconds >= 60 {
		r.state.PollIntervalSec = resp.PollIntervalSeconds
	}
	r.state.LastStatus = "online"
	r.lastError = ""
	r.lastDiagnostic = ""
	r.pendingProtocolCode = ""
	r.pendingProtocolServer = ""
	r.pendingProtocolPath = ""
	r.idleSince = r.now()
	_ = SaveState(r.dataDir, r.state)
	r.mu.Unlock()

	r.recordEvent("info", "Connected to Coridawn workspace ("+resp.MaskedCompanyLabel+").")
	r.Wake()
	return nil
}

// HandleProtocolPair processes a validated coridawn-bridge://pair invocation.
// If unpaired, it connects immediately using the valid single-use pairing code.
// If already paired, it stores a pending confirmation banner in StatusSnapshot so existing pairing is never silently overwritten.
func (r *Runtime) HandleProtocolPair(code, serverURL, bridgePath string) {
	if code == "" {
		return
	}
	normPath := NormalizeBridgeWorkspacePath(bridgePath)
	if !r.IsPaired() {
		if normPath != "" {
			r.mu.Lock()
			r.pendingProtocolPath = normPath
			r.mu.Unlock()
		}
		_ = r.Pair(code, serverURL, 0)
		return
	}
	r.mu.Lock()
	r.pendingProtocolCode = code
	if r.devMode && serverURL != "" {
		r.pendingProtocolServer = serverURL
	} else {
		r.pendingProtocolServer = ""
	}
	r.pendingProtocolPath = normPath
	r.mu.Unlock()
	r.recordEvent("info", "New pairing link received — confirm in Settings if you want to switch workspaces.")
}

func (r *Runtime) DismissPendingProtocol() {
	r.mu.Lock()
	r.pendingProtocolCode = ""
	r.pendingProtocolServer = ""
	r.pendingProtocolPath = ""
	r.mu.Unlock()
}

// ResolveBridgeWebURL returns a validated http(s) URL pointing at the active Coridawn workspace's Desktop Bridge page.
func (r *Runtime) ResolveBridgeWebURL(_ string) (string, error) {
	r.mu.RLock()
	serverURL := r.state.ServerURL
	wsPath := NormalizeBridgeWorkspacePath(r.state.WorkspaceBridgePath)
	if wsPath == "" {
		wsPath = NormalizeBridgeWorkspacePath(r.pendingProtocolPath)
	}
	r.mu.RUnlock()

	if wsPath == "" {
		wsPath = "/settings/bridge"
	}
	base, err := ValidateServerURL(serverURL, r.devMode)
	if err != nil {
		return "", err
	}
	return strings.TrimRight(base, "/") + wsPath, nil
}

// UpdateSettings updates automation toggles, Tally port, device name, pause state, and --dev server URL.
func (r *Runtime) UpdateSettings(patch AutomationSettings) error {
	r.mu.Lock()
	st := r.state
	prevPort := st.TallyPort
	prevServer := st.ServerURL

	if patch.AutoSyncEnabled != nil {
		st.AutoSyncEnabled = *patch.AutoSyncEnabled
		if *patch.AutoSyncEnabled && st.AutoSyncMinutes == 0 {
			st.AutoSyncMinutes = 5
		}
	}
	if patch.AutoSyncMinutes != nil {
		mins := normalizeSyncMinutes(*patch.AutoSyncMinutes)
		st.AutoSyncMinutes = mins
		st.AutoSyncEnabled = mins > 0
	}
	if patch.KeepInTray != nil {
		st.KeepInTray = *patch.KeepInTray
	}
	if patch.Paused != nil {
		st.Paused = *patch.Paused
	}
	if patch.NotificationsEnabled != nil {
		st.NotificationsEnabled = *patch.NotificationsEnabled
	}
	if patch.TallyPort != nil && *patch.TallyPort > 0 && *patch.TallyPort <= 65535 {
		st.TallyPort = *patch.TallyPort
	}
	if patch.DeviceName != nil {
		cleanedName := bridge.SanitizeRawText(*patch.DeviceName)
		if cleanedName != "" {
			st.DeviceName = cleanedName
		}
	}
	if patch.ServerURL != nil && strings.TrimSpace(*patch.ServerURL) != "" {
		validated, err := ValidateServerURL(*patch.ServerURL, r.devMode)
		if err != nil {
			r.mu.Unlock()
			return err
		}
		st.ServerURL = validated
	}

	if patch.StartWithWindows != nil {
		wantAuto := *patch.StartWithWindows
		r.mu.Unlock()
		if err := SetAutoStart(wantAuto, r.devMode); err != nil {
			return err
		}
		r.mu.Lock()
		st.StartWithWindows = wantAuto
	}

	r.state = st
	if st.TallyPort != prevPort || st.ServerURL != prevServer {
		r.rebuildClientsLocked()
	}
	err := SaveState(r.dataDir, st)
	r.mu.Unlock()
	if err != nil {
		return err
	}

	if r.tray != nil {
		if st.Paused {
			r.tray.SetStatus(tray.StatusPaused, "Coridawn Bridge syncing paused")
		} else if st.DeviceID != "" {
			r.tray.SetStatus(tray.StatusOnline, "Coridawn Desktop Bridge connected")
		}
	}
	if patch.Paused != nil {
		if *patch.Paused {
			r.recordEvent("info", "Automatic syncing paused by user.")
		} else {
			r.recordEvent("info", "Automatic syncing resumed.")
			r.Wake()
		}
	}
	return nil
}

// SelectCompany updates the preferred TallyPrime company for syncing (read-only).
func (r *Runtime) SelectCompany(name string) {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		return
	}
	r.mu.Lock()
	r.state.ExpectedCompany = trimmed
	r.tallyCompany = trimmed
	_ = SaveState(r.dataDir, r.state)
	r.mu.Unlock()
	r.recordEvent("info", "Selected active company for sync.")
}

// ClearError resets the UI error banner after retry/acknowledge.
func (r *Runtime) ClearError() {
	r.mu.Lock()
	r.lastError = ""
	r.lastDiagnostic = ""
	r.mu.Unlock()
}

// DiagnosticSummary returns redacted, PII-free diagnostic metadata for support copy.
func (r *Runtime) DiagnosticSummary() string {
	s := r.StatusSnapshot()
	lines := []string{
		"Coridawn Desktop Bridge Diagnostics (Redacted)",
		fmt.Sprintf("Version: %s (%s/%s)", s.AgentVersion, runtime.GOOS, runtime.GOARCH),
		fmt.Sprintf("Mode: %s", map[bool]string{true: "Local Dev (--dev)", false: "Standard Release"}[s.DevMode]),
		fmt.Sprintf("Server URL: %s", s.ServerURL),
		fmt.Sprintf("Paired: %v", s.Paired),
		fmt.Sprintf("Tally Port: %d (Reachable: %v, Open Companies: %d)", s.TallyPort, s.TallyReachable, len(s.TallyCompanies)),
		fmt.Sprintf("Auto-Sync: %v (%dm) · Paused: %v", s.AutoSyncEnabled, s.AutoSyncMinutes, s.Paused),
		fmt.Sprintf("Last Synced: %s (Accounts: %d, Items: %d, Vouchers: %d)",
			emptyDash(s.LastSyncedAt), s.LastAccountsCount, s.LastItemsCount, s.LastVouchersCount),
	}
	if s.LastDiagnostic != "" {
		lines = append(lines, "Last Technical Note: "+s.LastDiagnostic)
	}
	return strings.Join(lines, "\n")
}

func emptyDash(s string) string {
	if strings.TrimSpace(s) == "" {
		return "Never"
	}
	return s
}

// Disconnect wipes the local DPAPI device key and resets state to unpaired.
func (r *Runtime) Disconnect() error {
	r.mu.Lock()
	deviceID := r.state.DeviceID
	serverURL := r.state.ServerURL
	port := r.state.TallyPort
	deviceName := r.state.DeviceName
	autoSync := r.state.AutoSyncEnabled
	autoMins := r.state.AutoSyncMinutes
	startWin := r.state.StartWithWindows
	keepTray := r.state.KeepInTray
	notifs := r.state.NotificationsEnabled

	r.state = DefaultState(r.devMode)
	r.state.ServerURL = serverURL
	r.state.TallyPort = port
	r.state.DeviceName = deviceName
	r.state.AutoSyncEnabled = autoSync
	r.state.AutoSyncMinutes = autoMins
	r.state.StartWithWindows = startWin
	r.state.KeepInTray = keepTray
	r.state.NotificationsEnabled = notifs
	r.state.LastStatus = "unpaired"
	r.lastError = ""
	r.lastDiagnostic = ""
	r.syncProgress = SyncProgress{Stage: "idle", Detail: "Ready"}
	_ = SaveState(r.dataDir, r.state)
	r.mu.Unlock()

	if deviceID != "" {
		_ = r.keys.Delete(deviceID)
	}
	if r.tray != nil {
		r.tray.SetStatus(tray.StatusPaused, "Desktop Bridge disconnected")
	}
	r.recordEvent("info", "Disconnected this computer from Coridawn.")
	return nil
}

// TriggerSyncNow requests an incremental/initial sync job on the server and runs immediately.
func (r *Runtime) TriggerSyncNow(ctx context.Context) (string, error) {
	r.mu.RLock()
	deviceID := r.state.DeviceID
	cloud := r.cloud
	paused := r.state.Paused
	r.mu.RUnlock()

	if deviceID == "" {
		return "", errors.New("Connect this computer to Coridawn before syncing.")
	}
	if paused {
		return "", errors.New("Syncing is currently paused. Turn off Pause Syncing in Automations to sync.")
	}
	priv, err := r.keys.Load(deviceID)
	if err != nil {
		return "", errors.New("Saved security key was unavailable. Reconnect this computer.")
	}

	kind := "initial"
	r.mu.RLock()
	if r.state.HasPostedBaseline {
		kind = "incremental"
	}
	r.mu.RUnlock()

	r.setSyncProgress(SyncProgress{
		Active:    true,
		Stage:     "connecting",
		StepIndex: 1,
		Detail:    "Starting sync request with Coridawn...",
		StartedAt: r.now().Format(time.RFC3339),
	})

	jobID, err := cloud.RequestSyncNowV2(deviceID, priv, kind, r.now())
	if err != nil {
		friendly := bridge.UserFriendlyError(err)
		r.mu.Lock()
		r.setErrorLocked(err)
		r.mu.Unlock()
		r.setSyncProgress(SyncProgress{
			Active:     false,
			Stage:      "error",
			StepIndex:  0,
			Detail:     friendly,
			FinishedAt: r.now().Format(time.RFC3339),
		})
		r.recordEvent("error", "Sync request failed: "+friendly)
		return "", errors.New(friendly)
	}
	r.mu.Lock()
	r.lastError = ""
	r.lastDiagnostic = ""
	r.mu.Unlock()
	r.recordEvent("info", "Sync requested — checking TallyPrime now.")
	r.Wake()
	_ = ctx
	return jobID, nil
}

// StepOnce executes one heartbeat + job poll + write-back pass and returns the recommended delay.
func (r *Runtime) StepOnce(ctx context.Context) (time.Duration, error) {
	r.mu.RLock()
	st := r.state
	cloud := r.cloud
	tc := r.tallyClient
	r.mu.RUnlock()

	if st.DeviceID == "" || st.Paused {
		_, _ = r.ProbeTally(st.TallyPort)
		return r.nextIdleDelay(st), nil
	}

	priv, err := r.keys.Load(st.DeviceID)
	if err != nil {
		r.recordEvent("error", "Saved computer security key unavailable; please reconnect.")
		_ = r.Disconnect()
		return daemon.DefaultIdlePollInterval, err
	}

	reachable, activeCo := r.ProbeTally(st.TallyPort)
	hb := bridge.HeartbeatV2Request{
		TallyReachable: reachable,
		TallyPort:      st.TallyPort,
		AgentVersion:   AgentVersion,
	}
	if !reachable {
		msg := "TallyPrime not detected locally"
		hb.LastError = &msg
	} else if activeCo != "" {
		hb.TallyCompanyName = &activeCo
	}

	hbResp, err := cloud.SendHeartbeatV2(st.DeviceID, priv, hb, r.now())
	if err != nil {
		if errors.Is(err, bridge.ErrDeviceRevoked) {
			r.recordEvent("warn", "Access revoked in Coridawn; disconnected locally.")
			_ = r.Disconnect()
			return daemon.DefaultIdlePollInterval, err
		}
		friendly := bridge.UserFriendlyError(err)
		r.mu.Lock()
		r.setErrorLocked(err)
		r.state.LastStatus = "error"
		_ = SaveState(r.dataDir, r.state)
		r.mu.Unlock()
		r.recordEvent("error", "Connection issue: "+friendly)
		return daemon.NextPollInterval(daemon.PollState{ConsecutiveFailures: 1}), errors.New(friendly)
	}

	r.mu.Lock()
	r.lastError = ""
	r.lastDiagnostic = ""
	r.state.LastStatus = hbResp.Status
	r.writebackEnabled = hbResp.WritebackEnabled
	if hbResp.HasPostedBaseline != nil {
		r.state.HasPostedBaseline = *hbResp.HasPostedBaseline
		if !*hbResp.HasPostedBaseline {
			r.state.LastCursor = 0
		}
	}
	if hbResp.ExpectedTallyCompany != nil && *hbResp.ExpectedTallyCompany != "" && r.state.ExpectedCompany == "" {
		r.state.ExpectedCompany = *hbResp.ExpectedTallyCompany
	}
	if wsPath := NormalizeBridgeWorkspacePath(hbResp.BridgeSettingsPath); wsPath != "" {
		r.state.WorkspaceBridgePath = wsPath
	}
	if hbResp.PollIntervalSeconds >= 60 {
		r.state.PollIntervalSec = hbResp.PollIntervalSeconds
	}
	_ = SaveState(r.dataDir, r.state)
	st = r.state
	writebackOn := r.writebackEnabled
	r.mu.Unlock()

	if r.tray != nil {
		switch hbResp.Status {
		case string(tray.StatusWrongCompany):
			r.tray.SetStatus(tray.StatusWrongCompany, "Wrong company open in TallyPrime")
		case string(tray.StatusTallyOffline):
			r.tray.SetStatus(tray.StatusTallyOffline, "Start TallyPrime to sync")
		default:
			r.tray.SetStatus(tray.StatusOnline, "Coridawn Desktop Bridge connected")
		}
	}

	hasActiveWork := false

	if reachable {
		worked, jobErr := r.processOneSyncJob(ctx, st, priv, cloud, tc)
		if jobErr != nil {
			friendly := bridge.UserFriendlyError(jobErr)
			r.recordEvent("error", "Sync paused: "+friendly)
		}
		if worked {
			hasActiveWork = true
		} else if st.AutoSyncEnabled && st.AutoSyncMinutes > 0 && st.LastSyncedAt != "" {
			if lastT, parseErr := time.Parse(time.RFC3339, st.LastSyncedAt); parseErr == nil {
				if r.now().Sub(lastT) >= time.Duration(st.AutoSyncMinutes)*time.Minute {
					autoKind := "initial"
					if st.HasPostedBaseline {
						autoKind = "incremental"
					}
					if _, trigErr := cloud.RequestSyncNowV2(st.DeviceID, priv, autoKind, r.now()); trigErr == nil {
						worked2, _ := r.processOneSyncJob(ctx, st, priv, cloud, tc)
						if worked2 {
							hasActiveWork = true
						}
					}
				}
			}
		}

		if writebackOn {
			wbWorked, wbErr := r.processWritebackQueue(ctx, st, priv, cloud, tc)
			if wbErr != nil {
				friendly := bridge.UserFriendlyError(wbErr)
				r.recordEvent("error", "Write-back issue: "+friendly)
			}
			if wbWorked {
				hasActiveWork = true
			}
		}
	}

	r.mu.RLock()
	idleFor := time.Duration(0)
	if !r.idleSince.IsZero() {
		idleFor = r.now().Sub(r.idleSince)
	}
	suggested := r.state.PollIntervalSec
	r.mu.RUnlock()

	if hasActiveWork {
		r.mu.Lock()
		r.idleSince = r.now()
		r.mu.Unlock()
	}

	if hasActiveWork {
		return daemon.ActivePollInterval, nil
	}
	return r.nextIdleDelayWithHint(st, idleFor, suggested), nil
}

func (r *Runtime) nextIdleDelay(st PersistedState) time.Duration {
	if st.Paused {
		return daemon.ExtendedIdlePollInterval
	}
	return daemon.NextPollInterval(daemon.PollState{
		ServerSuggestedSec: st.PollIntervalSec,
	})
}

func (r *Runtime) nextIdleDelayWithHint(st PersistedState, idleFor time.Duration, suggested int) time.Duration {
	if !st.AutoSyncEnabled || st.Paused {
		return daemon.ExtendedIdlePollInterval
	}
	// Honor server >= 60s cadence while letting "Every 15 min" / "Hourly" back off smoothly when nothing is queued.
	d := daemon.NextPollInterval(daemon.PollState{
		IdleDuration:       idleFor,
		ServerSuggestedSec: suggested,
	})
	if st.AutoSyncMinutes >= 15 && idleFor >= 3*time.Minute {
		target := time.Duration(st.AutoSyncMinutes) * time.Minute
		if target > daemon.ExtendedIdlePollInterval {
			target = daemon.ExtendedIdlePollInterval
		}
		if target > d {
			return target
		}
	}
	return d
}

func (r *Runtime) failSync(
	st PersistedState,
	priv ed25519.PrivateKey,
	cloud *bridge.Client,
	jobID string,
	stepIndex int,
	stepLabel string,
	accounts int,
	items int,
	vouchers int,
	startedAt string,
	rawErr error,
) error {
	friendly := bridge.UserFriendlyError(rawErr)
	if strings.Contains(strings.ToLower(rawErr.Error()), "tally") ||
		strings.Contains(strings.ToLower(rawErr.Error()), "eof") ||
		strings.Contains(strings.ToLower(rawErr.Error()), "reset") ||
		strings.Contains(strings.ToLower(rawErr.Error()), "refused") ||
		strings.Contains(strings.ToLower(rawErr.Error()), "timeout") {
		if stepIndex == 3 {
			friendly = "TallyPrime stopped responding while reading vouchers. Make sure TallyPrime is open with no error popups, then click Retry."
		} else if stepIndex == 2 {
			friendly = "TallyPrime stopped responding while reading masters. Make sure TallyPrime is open with no error popups, then click Retry."
		}
	}
	diag := bridge.DiagnosticDetail(rawErr)

	r.mu.Lock()
	r.lastError = daemon.RedactString(friendly)
	r.lastDiagnostic = fmt.Sprintf("step=%s detail=%s", stepLabel, daemon.RedactString(diag))
	r.syncProgress = SyncProgress{
		Active:     false,
		Stage:      "error",
		StepIndex:  stepIndex,
		Detail:     friendly,
		Accounts:   accounts,
		Items:      items,
		Vouchers:   vouchers,
		StartedAt:  startedAt,
		FinishedAt: r.now().Format(time.RFC3339),
	}
	r.mu.Unlock()

	r.recordEvent("error", friendly)
	if cloud != nil && st.DeviceID != "" && priv != nil && jobID != "" {
		_ = cloud.FailJobV2(st.DeviceID, priv, jobID, friendly, r.now())
	}
	return errors.New(friendly)
}

func (r *Runtime) processOneSyncJob(
	ctx context.Context,
	st PersistedState,
	priv ed25519.PrivateKey,
	cloud *bridge.Client,
	tc *tally.Client,
) (bool, error) {
	r.syncMu.Lock()
	defer r.syncMu.Unlock()

	job, err := cloud.ClaimNextJobV2(st.DeviceID, priv, r.now())
	if err != nil {
		return false, err
	}
	if job == nil {
		return false, nil
	}

	r.mu.Lock()
	r.syncInProgress = true
	r.mu.Unlock()
	defer func() {
		r.mu.Lock()
		r.syncInProgress = false
		r.mu.Unlock()
	}()

	startedAt := r.now().Format(time.RFC3339)
	r.setSyncProgress(SyncProgress{
		Active:    true,
		Stage:     "connecting",
		StepIndex: 1,
		Detail:    "Connecting to TallyPrime...",
		StartedAt: startedAt,
	})
	r.recordEvent("info", "Started syncing with TallyPrime...")

	companies, err := tc.ListCompanies()
	if err != nil || len(companies) == 0 {
		msg := errors.New("please open a company inside TallyPrime before syncing")
		if err != nil {
			msg = err
		}
		return true, r.failSync(st, priv, cloud, job.JobID, 1, "connecting", 0, 0, 0, startedAt, msg)
	}
	companyName := pickCompany(st.ExpectedCompany, companies)

	fromDate := ""
	toDate := ""
	if job.FromDate != nil && *job.FromDate != "" {
		fromDate = *job.FromDate
	}
	if job.ToDate != nil && *job.ToDate != "" {
		toDate = *job.ToDate
	}
	if fromDate == "" || toDate == "" {
		if profile, profErr := tc.GetCompanyProfile(companyName); profErr == nil && profile != nil {
			if fromDate == "" {
				fromDate = earliestValidISODate(profile.BooksBegin, profile.FYStart)
			}
			if toDate == "" {
				toDate = latestValidISODate(r.now().Format("2006-01-02"), profile.LastVoucherDate)
			}
		}
	}
	if fromDate == "" {
		fromDate = "2020-04-01"
	}
	if toDate == "" {
		toDate = r.now().Format("2006-01-02")
	}
	if toDate < fromDate {
		toDate = fromDate
	}
	fromTally := strings.ReplaceAll(fromDate, "-", "")
	toTally := strings.ReplaceAll(toDate, "-", "")

	if job.HasPostedBaseline != nil {
		r.mu.Lock()
		r.state.HasPostedBaseline = *job.HasPostedBaseline
		if !*job.HasPostedBaseline {
			r.state.LastCursor = 0
		}
		_ = SaveState(r.dataDir, r.state)
		st = r.state
		r.mu.Unlock()
	}

	cursorBefore := st.LastCursor
	if job.CursorBefore != nil {
		cursorBefore = *job.CursorBefore
	}

	runFull := job.Kind == "initial" ||
		job.SyncMode == "full" ||
		(job.HasPostedBaseline != nil && !*job.HasPostedBaseline)
	if runFull && cursorBefore != 0 && !st.HasPostedBaseline {
		cursorBefore = 0
	}

	uploader := &v2ChunkUploader{
		deviceID: st.DeviceID,
		priv:     priv,
		cloud:    cloud,
		now:      r.now,
	}

	var accountsCount, itemsCount, vouchersCount int
	var maxCursor int64 = cursorBefore

	if runFull {
		r.setSyncProgress(SyncProgress{
			Active:    true,
			Stage:     "masters",
			StepIndex: 2,
			Detail:    "Reading accounts, groups, and stock items...",
			StartedAt: startedAt,
		})
		for _, col := range tally.MasterCollections {
			xmlBytes, expErr := tc.ExportCollection(companyName, col)
			if expErr != nil {
				return true, r.failSync(st, priv, cloud, job.JobID, 2, "masters:"+col.Entity, accountsCount, itemsCount, vouchersCount, startedAt, expErr)
			}
			_, obsMax := tally.ParseEntityIndex(xmlBytes)
			if obsMax > maxCursor {
				maxCursor = obsMax
			}
			c := countEntityRecords(col.Entity, xmlBytes)
			switch col.Entity {
			case "account", "account_group", "group":
				accountsCount += c
			case "stock_item", "item", "unit", "godown":
				itemsCount += c
			}
			r.setSyncProgress(SyncProgress{
				Active:    true,
				Stage:     "masters",
				StepIndex: 2,
				Detail:    fmt.Sprintf("Reading accounts and items (%d accounts, %d items)...", accountsCount, itemsCount),
				Accounts:  accountsCount,
				Items:     itemsCount,
				Vouchers:  vouchersCount,
				StartedAt: startedAt,
			})
			sum := sha256.Sum256(xmlBytes)
			if err := uploader.UploadChunk(ctx, job.JobID, col.Entity, 0, string(xmlBytes), hex.EncodeToString(sum[:])); err != nil {
				return true, r.failSync(st, priv, cloud, job.JobID, 4, "upload:"+col.Entity, accountsCount, itemsCount, vouchersCount, startedAt, err)
			}
		}

		r.setSyncProgress(SyncProgress{
			Active:    true,
			Stage:     "vouchers",
			StepIndex: 3,
			Detail:    "Reading vouchers and invoices...",
			Accounts:  accountsCount,
			Items:     itemsCount,
			StartedAt: startedAt,
		})
		chunks, expErr := tc.ExportVouchersAdaptive(companyName, fromTally, toTally)
		if expErr != nil {
			return true, r.failSync(st, priv, cloud, job.JobID, 3, "vouchers", accountsCount, itemsCount, vouchersCount, startedAt, expErr)
		}
		for idx, chunk := range chunks {
			_, obsMax := tally.ParseEntityIndex(chunk)
			if obsMax > maxCursor {
				maxCursor = obsMax
			}
			vouchersCount += countEntityRecords("voucher", chunk)
			r.setSyncProgress(SyncProgress{
				Active:    true,
				Stage:     "uploading",
				StepIndex: 4,
				Detail:    fmt.Sprintf("Sending %d vouchers to Approval Inbox...", vouchersCount),
				Accounts:  accountsCount,
				Items:     itemsCount,
				Vouchers:  vouchersCount,
				StartedAt: startedAt,
			})
			sum := sha256.Sum256(chunk)
			if err := uploader.UploadChunk(ctx, job.JobID, "voucher", idx, string(chunk), hex.EncodeToString(sum[:])); err != nil {
				return true, r.failSync(st, priv, cloud, job.JobID, 4, "upload:voucher", accountsCount, itemsCount, vouchersCount, startedAt, err)
			}
		}

		r.setSyncProgress(SyncProgress{
			Active:    true,
			Stage:     "uploading",
			StepIndex: 4,
			Detail:    "Finalizing Approval Inbox batch in Coridawn...",
			Accounts:  accountsCount,
			Items:     itemsCount,
			Vouchers:  vouchersCount,
			StartedAt: startedAt,
		})
		res, compErr := cloud.CompleteJobV2(st.DeviceID, priv, job.JobID, &maxCursor, r.now())
		if compErr != nil {
			return true, r.failSync(st, priv, cloud, job.JobID, 4, "complete", accountsCount, itemsCount, vouchersCount, startedAt, compErr)
		}
		r.markSyncCompleted(maxCursor, res, accountsCount, itemsCount, vouchersCount, startedAt)
	} else {
		lastIncStage := 2
		countingUp := &progressCountingUploader{
			inner: uploader,
			onChunk: func(entity string, rawXML string) {
				c := countEntityRecords(entity, []byte(rawXML))
				switch entity {
				case "voucher":
					lastIncStage = 3
					vouchersCount += c
					r.setSyncProgress(SyncProgress{
						Active:    true,
						Stage:     "vouchers",
						StepIndex: 3,
						Detail:    fmt.Sprintf("Reading vouchers (%d checked)...", vouchersCount),
						Accounts:  accountsCount,
						Items:     itemsCount,
						Vouchers:  vouchersCount,
						StartedAt: startedAt,
					})
				case "stock_item", "item", "unit", "godown":
					lastIncStage = 2
					itemsCount += c
					r.setSyncProgress(SyncProgress{
						Active:    true,
						Stage:     "masters",
						StepIndex: 2,
						Detail:    fmt.Sprintf("Checking item updates (%d)...", itemsCount),
						Accounts:  accountsCount,
						Items:     itemsCount,
						Vouchers:  vouchersCount,
						StartedAt: startedAt,
					})
				default:
					lastIncStage = 2
					accountsCount += c
					r.setSyncProgress(SyncProgress{
						Active:    true,
						Stage:     "masters",
						StepIndex: 2,
						Detail:    fmt.Sprintf("Checking account updates (%d)...", accountsCount),
						Accounts:  accountsCount,
						Items:     itemsCount,
						Vouchers:  vouchersCount,
						StartedAt: startedAt,
					})
				}
			},
			onComplete: func() {
				lastIncStage = 4
				r.setSyncProgress(SyncProgress{
					Active:    true,
					Stage:     "uploading",
					StepIndex: 4,
					Detail:    "Sending updates to Approval Inbox...",
					Accounts:  accountsCount,
					Items:     itemsCount,
					Vouchers:  vouchersCount,
					StartedAt: startedAt,
				})
			},
		}
		_, maxCursor, err = syncengine.RunIncrementalWithCheckpoint(
			ctx,
			CheckpointDir(r.dataDir),
			job.JobID,
			companyName,
			fromTally,
			toTally,
			nil,
			cursorBefore,
			&syncengine.HTTPTallySource{Client: tc},
			countingUp,
			-1,
		)
		if err != nil {
			step := lastIncStage
			if strings.Contains(strings.ToLower(err.Error()), "voucher") {
				step = 3
			}
			return true, r.failSync(st, priv, cloud, job.JobID, step, "incremental", accountsCount, itemsCount, vouchersCount, startedAt, err)
		}
		r.markSyncCompleted(maxCursor, nil, accountsCount, itemsCount, vouchersCount, startedAt)
	}

	return true, nil
}

func (r *Runtime) markSyncCompleted(maxCursor int64, res *bridge.CompleteJobV2Response, accounts, items, vouchers int, startedAt string) {
	finishedAt := r.now().Format(time.RFC3339)
	r.mu.Lock()
	// Never advance the local incremental cursor until a baseline batch has been
	// committed/posted in Coridawn; otherwise discarded or unposted runs cause
	// the next Sync Now to skip masters/groups/items.
	if r.state.HasPostedBaseline && maxCursor > r.state.LastCursor {
		r.state.LastCursor = maxCursor
	}
	r.state.LastSyncedAt = finishedAt
	if accounts > 0 {
		r.state.LastAccountsCount = accounts
	}
	if items > 0 {
		r.state.LastItemsCount = items
	}
	if vouchers > 0 {
		r.state.LastVouchersCount = vouchers
	}
	r.lastError = ""
	r.lastDiagnostic = ""
	_ = SaveState(r.dataDir, r.state)
	r.mu.Unlock()

	summary := fmt.Sprintf("Synced %d accounts, %d items, %d vouchers — ready to review in Coridawn.", accounts, items, vouchers)
	if res != nil && res.AutoApproved {
		summary = fmt.Sprintf("Synced and posted %d record(s) to Coridawn.", res.ValidItems)
	}
	r.setSyncProgress(SyncProgress{
		Active:     false,
		Stage:      "done",
		StepIndex:  5,
		Detail:     summary,
		Accounts:   accounts,
		Items:      items,
		Vouchers:   vouchers,
		StartedAt:  startedAt,
		FinishedAt: finishedAt,
	})
	r.recordEvent("info", summary, accounts, items, vouchers)
}

func countEntityRecords(entity string, xmlBytes []byte) int {
	raw := strings.ToUpper(string(xmlBytes))
	var tag string
	switch entity {
	case "voucher":
		tag = "<VOUCHER"
	case "account":
		tag = "<LEDGER"
	case "account_group", "group":
		tag = "<GROUP"
	case "stock_item", "item":
		tag = "<STOCKITEM"
	case "stock_group":
		tag = "<STOCKGROUP"
	case "stock_category":
		tag = "<STOCKCATEGORY"
	case "unit":
		tag = "<UNIT"
	case "godown":
		tag = "<GODOWN"
	case "currency":
		tag = "<CURRENCY"
	case "cost_centre":
		tag = "<COSTCENTRE"
	case "voucher_type":
		tag = "<VOUCHERTYPE"
	default:
		entries, _ := tally.ParseEntityIndex(xmlBytes)
		return len(entries)
	}
	return strings.Count(raw, tag+" ") + strings.Count(raw, tag+">")
}

func (r *Runtime) processWritebackQueue(
	_ context.Context,
	st PersistedState,
	priv ed25519.PrivateKey,
	cloud *bridge.Client,
	tc *tally.Client,
) (bool, error) {
	items, err := cloud.ClaimWritebackItems(st.DeviceID, priv, r.now())
	if err != nil {
		return false, err
	}
	if len(items) == 0 {
		return false, nil
	}

	for _, item := range items {
		// Safety guard stays strictly active (`allowCustom=false` requires `ISP_` prefix).
		out, err := tc.DispatchWriteback(item.TargetCompanyName, item.EntityType, item.RemoteID, item.XMLPayload, false)
		ack := bridge.AckWritebackV2Request{
			ItemID: item.ID,
		}
		if err != nil {
			ack.Success = false
			ack.ErrorMessage = err.Error()
			r.recordEvent("warn", "Write-back skipped: "+bridge.SanitizeRawText(err.Error()))
		} else {
			ack.Success = out.Success
			ack.TallyGUID = out.TallyGUID
			alterCopy := out.TallyAlterID
			ack.TallyAlterID = &alterCopy
			ack.ErrorMessage = out.ErrorMessage
			if out.Success {
				r.recordEvent("info", "Updated "+item.EntityType+" in TallyPrime.")
			} else {
				r.recordEvent("warn", "TallyPrime rejected "+item.EntityType+" update: "+bridge.SanitizeRawText(out.ErrorMessage))
			}
		}
		if ackErr := cloud.AckWritebackItem(st.DeviceID, priv, ack, r.now()); ackErr != nil {
			return true, ackErr
		}
	}
	return true, nil
}

// RunLoop runs heartbeats and sync polling continuously until ctx is cancelled.
func (r *Runtime) RunLoop(ctx context.Context) {
	for {
		if ctx.Err() != nil {
			return
		}
		delay, _ := r.StepOnce(ctx)
		if delay < 5*time.Second {
			delay = 5 * time.Second
		}
		r.mu.Lock()
		r.nextPollAt = r.now().Add(delay)
		r.mu.Unlock()

		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-r.wakeCh:
			timer.Stop()
		case <-timer.C:
		}
	}
}

type v2ChunkUploader struct {
	deviceID string
	priv     ed25519.PrivateKey
	cloud    *bridge.Client
	now      func() time.Time
}

func (u *v2ChunkUploader) UploadChunk(_ context.Context, jobID, entity string, chunkIndex int, rawXML string, shaHex string) error {
	return u.cloud.UploadChunkV2(u.deviceID, u.priv, jobID, bridge.UploadChunkV2Request{
		Entity:     entity,
		ChunkIndex: chunkIndex,
		RawXMLText: rawXML,
		SHA256Hex:  shaHex,
	}, u.now())
}

func (u *v2ChunkUploader) CompleteJob(_ context.Context, jobID string, cursorAfter int64) error {
	_, err := u.cloud.CompleteJobV2(u.deviceID, u.priv, jobID, &cursorAfter, u.now())
	return err
}

type progressCountingUploader struct {
	inner      syncengine.ChunkUploader
	onChunk    func(entity string, rawXML string)
	onComplete func()
}

func (p *progressCountingUploader) UploadChunk(ctx context.Context, jobID, entity string, chunkIndex int, rawXML string, shaHex string) error {
	if p.onChunk != nil {
		p.onChunk(entity, rawXML)
	}
	return p.inner.UploadChunk(ctx, jobID, entity, chunkIndex, rawXML, shaHex)
}

func (p *progressCountingUploader) CompleteJob(ctx context.Context, jobID string, cursorAfter int64) error {
	if p.onComplete != nil {
		p.onComplete()
	}
	return p.inner.CompleteJob(ctx, jobID, cursorAfter)
}

func pickCompany(expected string, companies []string) string {
	want := strings.TrimSpace(strings.ToLower(expected))
	if want != "" {
		for _, c := range companies {
			if strings.TrimSpace(strings.ToLower(c)) == want {
				return c
			}
		}
	}
	if len(companies) > 0 {
		return companies[0]
	}
	return ""
}

func validISODate(raw string) string {
	s := strings.TrimSpace(raw)
	if len(s) != 10 {
		return ""
	}
	if _, err := time.Parse("2006-01-02", s); err != nil {
		return ""
	}
	return s
}

func earliestValidISODate(candidates ...string) string {
	best := ""
	for _, c := range candidates {
		iso := validISODate(c)
		if iso == "" {
			continue
		}
		if best == "" || iso < best {
			best = iso
		}
	}
	return best
}

func latestValidISODate(candidates ...string) string {
	best := ""
	for _, c := range candidates {
		iso := validISODate(c)
		if iso == "" {
			continue
		}
		if best == "" || iso > best {
			best = iso
		}
	}
	return best
}
