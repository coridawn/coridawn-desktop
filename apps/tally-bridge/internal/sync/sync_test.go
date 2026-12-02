package syncengine

import (
	"context"
	"strings"
	"testing"

	"github.com/indisoftpro/tally-bridge/internal/simulator"
	"github.com/indisoftpro/tally-bridge/internal/tally"
)

type recordingUploader struct {
	chunks    []string
	completed int64
}

func (r *recordingUploader) UploadChunk(_ context.Context, _, entity string, chunkIndex int, rawXML, _ string) error {
	r.chunks = append(r.chunks, entity+":"+string(rune('0'+chunkIndex)))
	if rawXML == "" {
		return context.Canceled
	}
	return nil
}

func (r *recordingUploader) CompleteJob(_ context.Context, _ string, cursorAfter int64) error {
	r.completed = cursorAfter
	return nil
}

func TestIncrementalIndexDiffAndAlterIDResetDetector(t *testing.T) {
	tdl := tally.BuildIncrementalMasterTDL("Ledgers", "Ledger", 42)
	if !strings.Contains(tdl, "$ALTERID &gt; 42") || strings.Contains(tdl, "<![CDATA[") {
		t.Fatalf("TDL must use entity-escaped &gt; and never CDATA: %s", tdl)
	}

	prior := map[string]int64{
		"g-1": 10,
		"g-2": 20,
	}
	observed := []tally.EntityIndexEntry{
		{GUID: "g-1", AlterID: 10},
		{GUID: "g-2", AlterID: 25}, // modified
		{GUID: "g-3", AlterID: 26}, // new
	}
	changed, reset := tally.DiffEntityIndex(observed, prior, 20)
	if reset {
		t.Fatal("unexpected reset detected")
	}
	if len(changed) != 2 {
		t.Fatalf("expected 2 changed GUIDs, got %v", changed)
	}

	// Simulate Tally company rewrite resetting ALTERID below cursor
	resetObs := []tally.EntityIndexEntry{
		{GUID: "g-1", AlterID: 1},
		{GUID: "g-2", AlterID: 2},
	}
	changedReset, isReset := tally.DiffEntityIndex(resetObs, prior, 50)
	if !isReset || len(changedReset) != 2 {
		t.Fatalf("expected ALTERID reset to trigger full diff, got reset=%v changed=%v", isReset, changedReset)
	}
}

func TestChaosCheckpointResumeZeroDuplicateUploads(t *testing.T) {
	sim := simulator.NewServer()
	defer sim.Close()

	client := tally.NewClient(sim.URL())
	client.ThrottlePause = 0
	src := &HTTPTallySource{Client: client}
	ckptDir := t.TempDir()
	up := &recordingUploader{}

	// 1. Crash after uploading first chunk (account_group:0)
	n1, _, err := RunIncrementalWithCheckpoint(
		context.Background(), ckptDir, "job-chaos-1", "Synthetic Alpha Mfg Pvt Ltd",
		"20260401", "20260430", map[string]int64{}, 0, src, up, 1,
	)
	if err == nil {
		t.Fatal("expected simulated crash error on run 1")
	}
	if n1 != 1 {
		t.Fatalf("expected 1 upload before crash, got %d", n1)
	}

	// Checkpoint file must exist cleanly
	ckpt, loadErr := LoadCheckpoint(ckptDir, "job-chaos-1")
	if loadErr != nil || ckpt == nil {
		t.Fatalf("expected checkpoint after crash, got err=%v ckpt=%v", loadErr, ckpt)
	}

	// 2. Resume after crash — account_group:0 is skipped; account, stock_item, and voucher upload; checkpoint deleted
	n2, cursorAfter, err2 := RunIncrementalWithCheckpoint(
		context.Background(), ckptDir, "job-chaos-1", "Synthetic Alpha Mfg Pvt Ltd",
		"20260401", "20260430", map[string]int64{}, 0, src, up, -1,
	)
	if err2 != nil {
		t.Fatalf("resume failed: %v", err2)
	}
	if n2 != 3 {
		t.Fatalf("expected remaining 3 chunks (account, stock_item, voucher) on resume, got %d (total chunks=%v)", n2, up.chunks)
	}
	if cursorAfter <= 0 {
		t.Fatalf("expected positive cursorAfter, got %d", cursorAfter)
	}
	if ckptAfter, _ := LoadCheckpoint(ckptDir, "job-chaos-1"); ckptAfter != nil {
		t.Fatal("expected checkpoint file cleaned up after completion")
	}
}
