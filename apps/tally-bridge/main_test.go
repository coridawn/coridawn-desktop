package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync"
	"testing"

	"github.com/indisoftpro/tally-bridge/internal/app"
	"github.com/indisoftpro/tally-bridge/internal/simulator"
)

func TestNormalizedPairCode(t *testing.T) {
	code, err := app.NormalizePairCode("jd57tgaj")
	if err != nil || code != "JD57-TGAJ" {
		t.Fatalf("NormalizePairCode = (%q, %v)", code, err)
	}
}

// Amendment 6: Build and run the actual compiled executable headless against the simulator
// and a mock v2 cloud server, asserting pair -> heartbeat -> sync -> complete succeeds with exit 0.
func TestBuiltExecutablePairSyncCompleteEndToEnd(t *testing.T) {
	sim := simulator.NewServer()
	defer sim.Close()

	var (
		mu        sync.Mutex
		claimed   bool
		heartbeat bool
		chunks    int
		completed bool
		jobOnce   bool
	)

	cloud := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.ReadAll(r.Body)
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/pair/claim":
			claimed = true
			_ = json.NewEncoder(w).Encode(map[string]any{
				"deviceId":            "dev-exe-1",
				"companyId":           "comp-exe-1",
				"maskedCompanyLabel":  "Sy***td",
				"pollIntervalSeconds": 60,
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/heartbeat":
			heartbeat = true
			_ = json.NewEncoder(w).Encode(map[string]any{
				"ok":                  true,
				"status":              "online",
				"pollIntervalSeconds": 60,
			})
		case r.Method == http.MethodGet && r.URL.Path == "/api/bridge/v2/jobs/next":
			if jobOnce {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			jobOnce = true
			_ = json.NewEncoder(w).Encode(map[string]any{
				"job": map[string]any{
					"jobId":        "job-exe-1",
					"kind":         "incremental",
					"fromDate":     "2026-04-01",
					"toDate":       "2026-04-30",
					"cursorBefore": 0,
				},
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/jobs/job-exe-1/chunks":
			chunks++
			_, _ = w.Write([]byte(`{"ok":true,"replayed":false,"byteLength":120,"totalJobBytes":120}`))
		case r.Method == http.MethodPost && r.URL.Path == "/api/bridge/v2/jobs/job-exe-1/complete":
			completed = true
			_, _ = w.Write([]byte(`{"batchId":"batch-exe-1","status":"ready_for_approval","totalItems":2,"validItems":2,"quarantinedItems":0,"autoApproved":false}`))
		case r.Method == http.MethodGet && r.URL.Path == "/api/bridge/v2/writeback/next":
			w.WriteHeader(http.StatusNoContent)
		default:
			http.NotFound(w, r)
		}
	}))
	defer cloud.Close()

	// Extract ephemeral port of simulator URL
	simURL := sim.URL()
	portStr := ""
	for i := len(simURL) - 1; i >= 0; i-- {
		if simURL[i] == ':' {
			portStr = simURL[i+1:]
			break
		}
	}

	binName := "tally-bridge-test"
	if runtime.GOOS == "windows" {
		binName += ".exe"
	}
	binPath := filepath.Join(t.TempDir(), binName)

	buildCmd := exec.Command("go", "build", "-o", binPath, ".")
	buildCmd.Env = append(buildCmd.Environ(), "CGO_ENABLED=0")
	if out, err := buildCmd.CombinedOutput(); err != nil {
		t.Fatalf("go build failed: %v\n%s", err, string(out))
	}

	dataDir := t.TempDir()
	runCmd := exec.Command(
		binPath,
		"--headless",
		"--dev",
		"--once",
		"--server", cloud.URL,
		"--tally-port", portStr,
		"--code", "JD57-TGAJ",
		"--data-dir", dataDir,
	)
	if out, err := runCmd.CombinedOutput(); err != nil {
		t.Fatalf("executable run failed: %v\n%s", err, string(out))
	}

	mu.Lock()
	defer mu.Unlock()
	if !claimed || !heartbeat || chunks == 0 || !completed {
		t.Fatalf("exe lifecycle incomplete: claimed=%v heartbeat=%v chunks=%d completed=%v", claimed, heartbeat, chunks, completed)
	}
}
