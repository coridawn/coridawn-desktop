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
	Time    string `json:"time"`
	Level   string `json:"level"`
	Message string `json:"message"`
}

type StatusSnapshot struct {
	Paired             bool            `json:"paired"`
	DevMode            bool            `json:"devMode"`
	DeviceID           string          `json:"deviceId,omitempty"`
	CompanyID          string          `json:"companyId,omitempty"`
	MaskedCompanyLabel string          `json:"maskedCompanyLabel,omitempty"`
	ExpectedCompany    string          `json:"expectedCompany,omitempty"`
	ServerURL          string          `json:"serverUrl"`
	TallyPort          int             `json:"tallyPort"`
	Status             string          `json:"status"`
	TallyReachable     bool            `json:"tallyReachable"`
	TallyActiveCompany string          `json:"tallyActiveCompany,omitempty"`
	LastCursor         int64           `json:"lastCursor"`
	LastSyncedAt       string          `json:"lastSyncedAt,omitempty"`
	NextPollSec        int             `json:"nextPollSec"`
	LastError          string          `json:"lastError,omitempty"`
	Events             []ActivityEvent `json:"events"`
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
// guarded write-back, Windows DPAPI keys, and tray status.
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

	tallyReachable bool
	tallyCompany   string
	lastError      string
	nextPollAt     time.Time
	idleSince      time.Time
	events         []ActivityEvent
	wakeCh         chan struct{}
	syncMu         sync.Mutex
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

	ks := opts.KeyStore
	if ks == nil {
		ks = bridgecrypto.NewPlatformKeyStore(KeyStoreDir(dataDir))
	}
	// If state claims paired but the encrypted DPAPI key is missing, revert cleanly to unpaired.
	if st.DeviceID != "" {
		if _, err := ks.Load(st.DeviceID); err != nil {
			st.DeviceID = ""
			st.CompanyID = ""
			st.MaskedCompanyLabel = ""
			st.ExpectedCompany = ""
			st.LastStatus = "unpaired"
		}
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
		dataDir:     dataDir,
		devMode:     opts.DevMode,
		state:       st,
		keys:        ks,
		tray:        opts.Tray,
		logger:      logger,
		now:         nowFn,
		cloud:       bridge.NewClient(st.ServerURL),
		tallyClient: tally.NewClient(fmt.Sprintf("http://127.0.0.1:%d", st.TallyPort)),
		wakeCh:      make(chan struct{}, 1),
	}
	r.rebuildClientsLocked()
	return r, nil
}

func (r *Runtime) rebuildClientsLocked() {
	r.cloud = bridge.NewClient(r.state.ServerURL)
	r.tallyClient = tally.NewClient(fmt.Sprintf("http://127.0.0.1:%d", r.state.TallyPort))
}

func (r *Runtime) recordEvent(level, msg string) {
	clean := daemon.RedactString(strings.TrimSpace(msg))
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
	r.events = append([]ActivityEvent{ev}, r.events...)
	if len(r.events) > 25 {
		r.events = r.events[:25]
	}
}

func (r *Runtime) Wake() {
	select {
	case r.wakeCh <- struct{}{}:
	default:
	}
}

func (r *Runtime) StatusSnapshot() StatusSnapshot {
	r.mu.RLock()
	defer r.mu.RUnlock()
	nextSec := 0
	if !r.nextPollAt.IsZero() {
		if d := r.nextPollAt.Sub(r.now()); d > 0 {
			nextSec = int(d.Seconds())
		}
	}
	evCopy := make([]ActivityEvent, len(r.events))
	copy(evCopy, r.events)

	status := r.state.LastStatus
	if status == "" {
		if r.state.DeviceID == "" {
			status = "unpaired"
		} else {
			status = "connected"
		}
	}
	return StatusSnapshot{
		Paired:             r.state.DeviceID != "",
		DevMode:            r.devMode,
		DeviceID:           r.state.DeviceID,
		CompanyID:          r.state.CompanyID,
		MaskedCompanyLabel: r.state.MaskedCompanyLabel,
		ExpectedCompany:    r.state.ExpectedCompany,
		ServerURL:          r.state.ServerURL,
		TallyPort:          r.state.TallyPort,
		Status:             status,
		TallyReachable:     r.tallyReachable,
		TallyActiveCompany: r.tallyCompany,
		LastCursor:         r.state.LastCursor,
		LastSyncedAt:       r.state.LastSyncedAt,
		NextPollSec:        nextSec,
		LastError:          r.lastError,
		Events:             evCopy,
	}
}

// ProbeTally checks localhost:port (read-only GET/ListCompanies) and updates UI detector state.
func (r *Runtime) ProbeTally(tallyPort int) (bool, string) {
	r.mu.Lock()
	if tallyPort > 0 && tallyPort <= 65535 && tallyPort != r.state.TallyPort {
		r.state.TallyPort = tallyPort
		r.rebuildClientsLocked()
		_ = SaveState(r.dataDir, r.state)
	}
	tc := r.tallyClient
	r.mu.Unlock()

	if err := tc.Ping(); err != nil {
		r.mu.Lock()
		r.tallyReachable = false
		r.tallyCompany = ""
		r.mu.Unlock()
		return false, ""
	}
	companies, err := tc.ListCompanies()
	active := ""
	if err == nil && len(companies) > 0 {
		active = companies[0]
	}
	r.mu.Lock()
	r.tallyReachable = true
	r.tallyCompany = active
	r.mu.Unlock()
	return true, active
}

// Pair claims an 8-character Crockford code, saves the Ed25519 key in DPAPI storage,
// and triggers an immediate heartbeat + poll cycle.
func (r *Runtime) Pair(rawCode, serverURL string, tallyPort int) error {
	normalizedCode, err := NormalizePairCode(rawCode)
	if err != nil {
		return err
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
	r.rebuildClientsLocked()
	cloud := r.cloud
	r.mu.Unlock()

	_, priv, pubB64, err := bridgecrypto.GenerateKeyPair()
	if err != nil {
		return fmt.Errorf("generate device key: %w", err)
	}

	host, _ := os.Hostname()
	if host == "" {
		host = "Windows Desktop"
	}

	resp, err := cloud.ClaimPairV2(bridge.ClaimPairV2Request{
		Code:         normalizedCode,
		DeviceName:   host,
		OS:           runtime.GOOS,
		Arch:         runtime.GOARCH,
		AgentVersion: AgentVersion,
		PublicKey:    pubB64,
		TallyPort:    port,
	})
	if err != nil {
		r.recordEvent("error", "Pairing failed: "+err.Error())
		return err
	}

	if err := r.keys.Save(resp.DeviceID, priv); err != nil {
		return fmt.Errorf("save encrypted device key: %w", err)
	}

	r.mu.Lock()
	r.state.DeviceID = resp.DeviceID
	r.state.CompanyID = resp.CompanyID
	r.state.MaskedCompanyLabel = resp.MaskedCompanyLabel
	if resp.PollIntervalSeconds >= 60 {
		r.state.PollIntervalSec = resp.PollIntervalSeconds
	}
	r.state.LastStatus = "online"
	r.lastError = ""
	r.idleSince = r.now()
	_ = SaveState(r.dataDir, r.state)
	r.mu.Unlock()

	r.recordEvent("info", "Paired with Coridawn workspace ("+resp.MaskedCompanyLabel+").")
	r.Wake()
	return nil
}

// Disconnect wipes the local DPAPI device key and resets state to unpaired.
func (r *Runtime) Disconnect() error {
	r.mu.Lock()
	deviceID := r.state.DeviceID
	serverURL := r.state.ServerURL
	port := r.state.TallyPort
	r.state = DefaultState(r.devMode)
	r.state.ServerURL = serverURL
	r.state.TallyPort = port
	r.state.LastStatus = "unpaired"
	r.lastError = ""
	_ = SaveState(r.dataDir, r.state)
	r.mu.Unlock()

	if deviceID != "" {
		_ = r.keys.Delete(deviceID)
	}
	if r.tray != nil {
		r.tray.SetStatus(tray.StatusPaused, "Desktop Bridge disconnected")
	}
	r.recordEvent("info", "Disconnected device from Coridawn workspace.")
	return nil
}

// TriggerSyncNow requests an incremental sync job on the server and runs immediately.
func (r *Runtime) TriggerSyncNow(ctx context.Context) (string, error) {
	r.mu.RLock()
	deviceID := r.state.DeviceID
	cloud := r.cloud
	r.mu.RUnlock()

	if deviceID == "" {
		return "", errors.New("device is not paired yet")
	}
	priv, err := r.keys.Load(deviceID)
	if err != nil {
		return "", err
	}

	kind := "incremental"
	r.mu.RLock()
	if r.state.LastCursor == 0 && r.state.LastSyncedAt == "" {
		kind = "initial"
	}
	r.mu.RUnlock()

	jobID, err := cloud.RequestSyncNowV2(deviceID, priv, kind, r.now())
	if err != nil {
		r.recordEvent("error", "Sync trigger failed: "+err.Error())
		return "", err
	}
	r.recordEvent("info", "Sync requested — processing now.")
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

	if st.DeviceID == "" {
		_, _ = r.ProbeTally(st.TallyPort)
		return daemon.DefaultIdlePollInterval, nil
	}

	priv, err := r.keys.Load(st.DeviceID)
	if err != nil {
		r.recordEvent("error", "Encrypted device key unavailable; please re-pair.")
		_ = r.Disconnect()
		return daemon.DefaultIdlePollInterval, err
	}

	// Probe Tally + record state for UI + Heartbeat
	reachable, activeCo := r.ProbeTally(st.TallyPort)
	hb := bridge.HeartbeatV2Request{
		TallyReachable: reachable,
		TallyPort:      st.TallyPort,
		AgentVersion:   AgentVersion,
	}
	if !reachable {
		msg := "TallyPrime not detected on localhost"
		hb.LastError = &msg
	} else if activeCo != "" {
		chosen := pickCompany(st.ExpectedCompany, []string{activeCo})
		hb.TallyCompanyName = &chosen
	}

	hbResp, err := cloud.SendHeartbeatV2(st.DeviceID, priv, hb, r.now())
	if err != nil {
		if errors.Is(err, bridge.ErrDeviceRevoked) {
			r.recordEvent("warn", "Device access revoked in Coridawn; local key wiped.")
			_ = r.Disconnect()
			return daemon.DefaultIdlePollInterval, err
		}
		r.mu.Lock()
		r.lastError = daemon.RedactString(err.Error())
		r.state.LastStatus = "error"
		_ = SaveState(r.dataDir, r.state)
		r.mu.Unlock()
		r.recordEvent("error", "Connection issue: "+err.Error())
		return daemon.NextPollInterval(daemon.PollState{ConsecutiveFailures: 1}), err
	}

	r.mu.Lock()
	r.lastError = ""
	r.state.LastStatus = hbResp.Status
	if hbResp.ExpectedTallyCompany != nil && *hbResp.ExpectedTallyCompany != "" {
		r.state.ExpectedCompany = *hbResp.ExpectedTallyCompany
	}
	if hbResp.PollIntervalSeconds >= 60 {
		r.state.PollIntervalSec = hbResp.PollIntervalSeconds
	}
	_ = SaveState(r.dataDir, r.state)
	r.mu.Unlock()

	if r.tray != nil {
		switch hbResp.Status {
		case string(tray.StatusWrongCompany):
			r.tray.SetStatus(tray.StatusWrongCompany, "Wrong company open in Tally")
		case string(tray.StatusTallyOffline):
			r.tray.SetStatus(tray.StatusTallyOffline, "Start TallyPrime to sync")
		default:
			r.tray.SetStatus(tray.StatusOnline, "Coridawn Desktop Bridge connected")
		}
	}

	hasActiveWork := false

	// Poll & execute pending sync jobs when Tally is reachable
	if reachable {
		worked, jobErr := r.processOneSyncJob(ctx, st, priv, cloud, tc)
		if jobErr != nil {
			r.recordEvent("error", "Sync error: "+jobErr.Error())
		}
		if worked {
			hasActiveWork = true
		}

		wbWorked, wbErr := r.processWritebackQueue(ctx, st, priv, cloud, tc)
		if wbErr != nil {
			r.recordEvent("error", "Write-back error: "+wbErr.Error())
		}
		if wbWorked {
			hasActiveWork = true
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

	next := daemon.NextPollInterval(daemon.PollState{
		HasActiveWork:      hasActiveWork,
		IdleDuration:       idleFor,
		ServerSuggestedSec: suggested,
	})
	return next, nil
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

	r.recordEvent("info", "Sync started ("+job.Kind+").")

	companies, err := tc.ListCompanies()
	if err != nil || len(companies) == 0 {
		return true, fmt.Errorf("no open company in TallyPrime: %w", err)
	}
	companyName := pickCompany(st.ExpectedCompany, companies)

	fromDate := "2026-04-01"
	toDate := r.now().Format("2006-01-02")
	if job.FromDate != nil && *job.FromDate != "" {
		fromDate = *job.FromDate
	}
	if job.ToDate != nil && *job.ToDate != "" {
		toDate = *job.ToDate
	}
	fromTally := strings.ReplaceAll(fromDate, "-", "")
	toTally := strings.ReplaceAll(toDate, "-", "")

	cursorBefore := st.LastCursor
	if job.CursorBefore != nil {
		cursorBefore = *job.CursorBefore
	}

	uploader := &v2ChunkUploader{
		deviceID: st.DeviceID,
		priv:     priv,
		cloud:    cloud,
		now:      r.now,
	}

	var uploaded int
	var maxCursor int64 = cursorBefore

	if job.Kind == "initial" {
		// Initial full sync: export all MasterCollections + adaptive DayBook vouchers
		for _, col := range tally.MasterCollections {
			xmlBytes, expErr := tc.ExportCollection(companyName, col)
			if expErr != nil {
				continue
			}
			_, obsMax := tally.ParseEntityIndex(xmlBytes)
			if obsMax > maxCursor {
				maxCursor = obsMax
			}
			sum := sha256.Sum256(xmlBytes)
			if err := uploader.UploadChunk(ctx, job.JobID, col.Entity, 0, string(xmlBytes), hex.EncodeToString(sum[:])); err != nil {
				return true, err
			}
			uploaded++
		}
		chunks, expErr := tc.ExportVouchersAdaptive(companyName, fromTally, toTally)
		if expErr == nil {
			for idx, chunk := range chunks {
				_, obsMax := tally.ParseEntityIndex(chunk)
				if obsMax > maxCursor {
					maxCursor = obsMax
				}
				sum := sha256.Sum256(chunk)
				if err := uploader.UploadChunk(ctx, job.JobID, "voucher", idx, string(chunk), hex.EncodeToString(sum[:])); err != nil {
					return true, err
				}
				uploaded++
			}
		}
		res, compErr := cloud.CompleteJobV2(st.DeviceID, priv, job.JobID, &maxCursor, r.now())
		if compErr != nil {
			return true, compErr
		}
		r.markSyncCompleted(maxCursor, res)
	} else {
		// Incremental sync via internal/sync/engine.go with crash-resumable checkpoints
		uploaded, maxCursor, err = syncengine.RunIncrementalWithCheckpoint(
			ctx,
			CheckpointDir(r.dataDir),
			job.JobID,
			companyName,
			fromTally,
			toTally,
			nil,
			cursorBefore,
			&syncengine.HTTPTallySource{Client: tc},
			uploader,
			-1,
		)
		if err != nil {
			return true, err
		}
		r.markSyncCompleted(maxCursor, nil)
	}

	r.recordEvent("info", fmt.Sprintf("Sync uploaded (%d chunk(s)) — ready for review.", uploaded))
	return true, nil
}

func (r *Runtime) markSyncCompleted(maxCursor int64, res *bridge.CompleteJobV2Response) {
	r.mu.Lock()
	if maxCursor > r.state.LastCursor {
		r.state.LastCursor = maxCursor
	}
	r.state.LastSyncedAt = r.now().Format(time.RFC3339)
	_ = SaveState(r.dataDir, r.state)
	r.mu.Unlock()
	if res != nil && res.AutoApproved {
		r.recordEvent("info", fmt.Sprintf("Posted %d record(s) automatically.", res.ValidItems))
	}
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
			r.recordEvent("warn", "Write-back blocked/failed: "+err.Error())
		} else {
			ack.Success = out.Success
			ack.TallyGUID = out.TallyGUID
			alterCopy := out.TallyAlterID
			ack.TallyAlterID = &alterCopy
			ack.ErrorMessage = out.ErrorMessage
			if out.Success {
				r.recordEvent("info", "Pushed "+item.EntityType+" update cleanly.")
			} else {
				r.recordEvent("warn", "Desktop app rejected "+item.EntityType+": "+out.ErrorMessage)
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
