package app

import (
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	ProductionServerURL = "https://app.coridawn.com"
	DefaultDevServerURL = "http://localhost:3000"
	DefaultTallyPort    = 9000
	AgentVersion        = "2.1.0"
	currentConfigVer    = 2
)

// PersistedState holds non-secret Bridge v2 configuration under %LOCALAPPDATA%\Coridawn\TallyBridge\.
// Private keys are stored separately via bridgecrypto.KeyStore (Windows DPAPI).
type PersistedState struct {
	ConfigVersion        int    `json:"configVersion,omitempty"`
	DeviceID             string `json:"deviceId,omitempty"`
	DeviceName           string `json:"deviceName,omitempty"`
	CompanyID            string `json:"companyId,omitempty"`
	WorkspaceBridgePath  string `json:"workspaceBridgePath,omitempty"`
	MaskedCompanyLabel   string `json:"maskedCompanyLabel,omitempty"`
	ExpectedCompany      string `json:"expectedCompany,omitempty"`
	ServerURL            string `json:"serverUrl"`
	TallyPort            int    `json:"tallyPort"`
	PollIntervalSec      int    `json:"pollIntervalSec"`
	AutoSyncEnabled      bool   `json:"autoSyncEnabled"`
	AutoSyncMinutes      int    `json:"autoSyncMinutes"`
	StartWithWindows     bool   `json:"startWithWindows"`
	KeepInTray           bool   `json:"keepInTray"`
	Paused               bool   `json:"paused"`
	NotificationsEnabled bool   `json:"notificationsEnabled"`
	HasPostedBaseline    bool   `json:"hasPostedBaseline,omitempty"`
	LastCursor           int64  `json:"lastCursor"`
	LastSyncedAt         string `json:"lastSyncedAt,omitempty"`
	LastStatus           string `json:"lastStatus,omitempty"`
	LastAccountsCount    int    `json:"lastAccountsCount,omitempty"`
	LastItemsCount       int    `json:"lastItemsCount,omitempty"`
	LastVouchersCount    int    `json:"lastVouchersCount,omitempty"`
}

// DefaultDataDir resolves %LOCALAPPDATA%\Coridawn\TallyBridge on Windows
// (never %APPDATA% roaming profiles) and falls back cleanly on Unix/CI.
func DefaultDataDir() string {
	if runtime.GOOS == "windows" {
		if local := strings.TrimSpace(os.Getenv("LOCALAPPDATA")); local != "" {
			return filepath.Join(local, "Coridawn", "TallyBridge")
		}
		if cache, err := os.UserCacheDir(); err == nil && cache != "" {
			return filepath.Join(cache, "Coridawn", "TallyBridge")
		}
	}
	if cfg, err := os.UserConfigDir(); err == nil && cfg != "" {
		return filepath.Join(cfg, "coridawn", "tally-bridge")
	}
	return filepath.Join(os.TempDir(), "coridawn-tally-bridge")
}

func StateFilePath(dataDir string) string {
	return filepath.Join(dataDir, "state.json")
}

func KeyStoreDir(dataDir string) string {
	return filepath.Join(dataDir, "keys")
}

func CheckpointDir(dataDir string) string {
	return filepath.Join(dataDir, "checkpoints")
}

func UIProfileDir(dataDir string) string {
	return filepath.Join(dataDir, "ui-profile")
}

func DefaultState(devMode bool) PersistedState {
	serverURL := ProductionServerURL
	if devMode {
		serverURL = DefaultDevServerURL
	}
	return PersistedState{
		ConfigVersion:        currentConfigVer,
		ServerURL:            serverURL,
		TallyPort:            DefaultTallyPort,
		PollIntervalSec:      60,
		AutoSyncEnabled:      true,
		AutoSyncMinutes:      5,
		StartWithWindows:     false,
		KeepInTray:           true,
		Paused:               false,
		NotificationsEnabled: true,
	}
}

func normalizeSyncMinutes(mins int) int {
	switch mins {
	case 0, 5, 15, 60:
		return mins
	default:
		if mins < 0 {
			return 0
		}
		if mins < 10 {
			return 5
		}
		if mins < 30 {
			return 15
		}
		return 60
	}
}

func LoadState(dataDir string, devMode bool) (PersistedState, error) {
	p := StateFilePath(dataDir)
	raw, err := os.ReadFile(p)
	if err != nil {
		if os.IsNotExist(err) {
			return DefaultState(devMode), nil
		}
		return DefaultState(devMode), err
	}
	st := DefaultState(devMode)
	if err := json.Unmarshal(raw, &st); err != nil {
		return DefaultState(devMode), err
	}
	if st.ConfigVersion < currentConfigVer {
		st.ConfigVersion = currentConfigVer
		st.AutoSyncEnabled = true
		if st.AutoSyncMinutes == 0 {
			st.AutoSyncMinutes = 5
		}
		st.KeepInTray = true
		st.NotificationsEnabled = true
	}
	st.AutoSyncMinutes = normalizeSyncMinutes(st.AutoSyncMinutes)
	if st.AutoSyncMinutes == 0 {
		st.AutoSyncEnabled = false
	}
	if st.TallyPort <= 0 || st.TallyPort > 65535 {
		st.TallyPort = DefaultTallyPort
	}
	if st.PollIntervalSec < 60 {
		st.PollIntervalSec = 60
	}
	validated, err := ValidateServerURL(st.ServerURL, devMode)
	if err != nil {
		// In release builds, force back to the allowlisted production URL so tampered config cannot exfiltrate.
		st.ServerURL = ProductionServerURL
	} else {
		st.ServerURL = validated
	}
	// If running in --dev mode and not yet paired, automatically default away from production URL to localhost:3000.
	if devMode && st.DeviceID == "" && (st.ServerURL == "" || st.ServerURL == ProductionServerURL) {
		st.ServerURL = DefaultDevServerURL
	}
	return st, nil
}

func SaveState(dataDir string, st PersistedState) error {
	st.ConfigVersion = currentConfigVer
	st.AutoSyncMinutes = normalizeSyncMinutes(st.AutoSyncMinutes)
	if st.TallyPort <= 0 || st.TallyPort > 65535 {
		st.TallyPort = DefaultTallyPort
	}
	if st.PollIntervalSec < 60 {
		st.PollIntervalSec = 60
	}
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return err
	}
	data, err := json.MarshalIndent(st, "", "  ")
	if err != nil {
		return err
	}
	target := StateFilePath(dataDir)
	tmp := target + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, target)
}

// ValidateServerURL enforces the release server allowlist:
// Release builds only permit https://app.coridawn.com.
// Any custom URL (http://localhost:3000, staging preview URLs, etc.) requires --dev.
func ValidateServerURL(raw string, devMode bool) (string, error) {
	trimmed := strings.TrimSpace(strings.TrimRight(raw, "/"))
	if trimmed == "" {
		if devMode {
			return DefaultDevServerURL, nil
		}
		return ProductionServerURL, nil
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return "", errors.New("invalid server URL")
	}
	if strings.EqualFold(parsed.Scheme, "https") && strings.EqualFold(parsed.Host, "app.coridawn.com") {
		return ProductionServerURL, nil
	}
	if !devMode {
		return "", fmt.Errorf("custom server URLs require --dev (release builds only allow %s)", ProductionServerURL)
	}
	scheme := strings.ToLower(parsed.Scheme)
	host := parsed.Hostname()
	if scheme == "https" {
		return trimmed, nil
	}
	if scheme == "http" && isLoopbackHost(host) {
		return trimmed, nil
	}
	return "", fmt.Errorf("non-HTTPS server URL is only permitted for loopback hosts in --dev mode")
}

func isLoopbackHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if h == "localhost" || h == "127.0.0.1" || h == "::1" {
		return true
	}
	ip := net.ParseIP(h)
	return ip != nil && ip.IsLoopback()
}

// NormalizeBridgeWorkspacePath validates an app bridge settings path ("/settings/bridge"
// or "/c/<handle>/settings/bridge"), returning "" for anything unexpected to prevent open redirects.
func NormalizeBridgeWorkspacePath(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "/settings/bridge" {
		return "/settings/bridge"
	}
	if !strings.HasPrefix(trimmed, "/c/") || !strings.HasSuffix(trimmed, "/settings/bridge") {
		return ""
	}
	handle := strings.TrimSuffix(strings.TrimPrefix(trimmed, "/c/"), "/settings/bridge")
	if len(handle) == 0 || len(handle) > 64 {
		return ""
	}
	for i := 0; i < len(handle); i++ {
		c := handle[i]
		if !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_') {
			return ""
		}
	}
	return "/c/" + handle + "/settings/bridge"
}

// NormalizePairCode validates and normalizes an 8-character Crockford Base32 pairing code (e.g. JD57-TGAJ).
func NormalizePairCode(raw string) (string, error) {
	replacer := strings.NewReplacer("-", "", " ", "", "\t", "", "\n", "", "\r", "")
	cleaned := strings.ToUpper(replacer.Replace(strings.TrimSpace(raw)))
	if len(cleaned) != 8 {
		return "", fmt.Errorf("pairing code must be 8 characters (got %d)", len(cleaned))
	}
	const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
	for i := 0; i < len(cleaned); i++ {
		if !strings.ContainsRune(crockford, rune(cleaned[i])) {
			return "", fmt.Errorf("invalid character %q in pairing code", cleaned[i])
		}
	}
	return cleaned[:4] + "-" + cleaned[4:], nil
}
