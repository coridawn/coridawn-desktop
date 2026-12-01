package syncengine

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"

	"github.com/indisoftpro/tally-bridge/internal/tally"
)

// ChunkUploader abstracts cloud /chunks + /complete calls for unit & chaos testing.
type ChunkUploader interface {
	UploadChunk(ctx context.Context, jobID, entity string, chunkIndex int, rawXML string, shaHex string) error
	CompleteJob(ctx context.Context, jobID string, cursorAfter int64) error
}

// TallySource abstracts incremental export calls from TallyPrime / simulator.
type TallySource interface {
	ExportLedgersIncremental(companyName string, sinceAlterID int64) ([]byte, error)
	ExportVouchersWindow(companyName, fromYYYYMMDD, toYYYYMMDD string) ([][]byte, error)
}

type HTTPTallySource struct {
	Client *tally.Client
}

func (h *HTTPTallySource) ExportLedgersIncremental(companyName string, sinceAlterID int64) ([]byte, error) {
	return h.Client.ExportMasterIncremental(companyName, "IndisoftproLedgersInc", "Ledger", sinceAlterID)
}

func (h *HTTPTallySource) ExportVouchersWindow(companyName, fromYYYYMMDD, toYYYYMMDD string) ([][]byte, error) {
	return h.Client.ExportVouchersAdaptive(companyName, fromYYYYMMDD, toYYYYMMDD)
}

// RunIncrementalWithCheckpoint executes ledger + voucher incremental export with atomic checkpoint recovery.
// If crashAtChunk >= 0 (chaos hook), returns ErrSimulatedCrash after N chunk uploads without removing .ckpt.
func RunIncrementalWithCheckpoint(
	ctx context.Context,
	checkpointDir string,
	jobID string,
	companyName string,
	fromYYYYMMDD string,
	toYYYYMMDD string,
	priorAlterIDs map[string]int64,
	cursorBefore int64,
	src TallySource,
	up ChunkUploader,
	crashAfterUploads int,
) (uploadedCount int, maxCursor int64, err error) {
	ckpt, err := LoadCheckpoint(checkpointDir, jobID)
	if err != nil {
		return 0, cursorBefore, err
	}
	if ckpt == nil {
		ckpt = NewCheckpoint(jobID, companyName, cursorBefore)
	}

	uploadsThisRun := 0
	recordAndUpload := func(entity string, idx int, xmlBytes []byte) error {
		key := fmt.Sprintf("%s:%d", entity, idx)
		if ckpt.UploadedChunks[key] {
			return nil
		}
		if crashAfterUploads >= 0 && uploadsThisRun >= crashAfterUploads {
			_ = SaveCheckpoint(checkpointDir, ckpt)
			return fmt.Errorf("simulated mid-job crash before %s", key)
		}
		sum := sha256.Sum256(xmlBytes)
		if err := up.UploadChunk(ctx, jobID, entity, idx, string(xmlBytes), hex.EncodeToString(sum[:])); err != nil {
			_ = SaveCheckpoint(checkpointDir, ckpt)
			return err
		}
		ckpt.UploadedChunks[key] = true
		uploadsThisRun++
		uploadedCount++
		return SaveCheckpoint(checkpointDir, ckpt)
	}

	maxCursor = ckpt.LastCursor

	if !ckpt.CompletedEntities["account"] {
		ledgerXML, err := src.ExportLedgersIncremental(companyName, cursorBefore)
		if err != nil {
			_ = SaveCheckpoint(checkpointDir, ckpt)
			return uploadedCount, maxCursor, err
		}
		observed, observedMax := tally.ParseEntityIndex(ledgerXML)
		_, resetDetected := tally.DiffEntityIndex(observed, priorAlterIDs, cursorBefore)
		if resetDetected && cursorBefore > 0 {
			// Full re-export on ALTERID reset
			ledgerXML, err = src.ExportLedgersIncremental(companyName, 0)
			if err != nil {
				return uploadedCount, maxCursor, err
			}
			_, observedMax = tally.ParseEntityIndex(ledgerXML)
		}
		if observedMax > maxCursor {
			maxCursor = observedMax
			ckpt.LastCursor = maxCursor
		}
		if len(ledgerXML) > 0 {
			if err := recordAndUpload("account", 0, ledgerXML); err != nil {
				return uploadedCount, maxCursor, err
			}
		}
		ckpt.CompletedEntities["account"] = true
		if err := SaveCheckpoint(checkpointDir, ckpt); err != nil {
			return uploadedCount, maxCursor, err
		}
	}

	if !ckpt.CompletedEntities["voucher"] {
		chunks, err := src.ExportVouchersWindow(companyName, fromYYYYMMDD, toYYYYMMDD)
		if err != nil {
			_ = SaveCheckpoint(checkpointDir, ckpt)
			return uploadedCount, maxCursor, err
		}
		for i, chunk := range chunks {
			_, obsMax := tally.ParseEntityIndex(chunk)
			if obsMax > maxCursor {
				maxCursor = obsMax
				ckpt.LastCursor = maxCursor
			}
			if err := recordAndUpload("voucher", i, chunk); err != nil {
				return uploadedCount, maxCursor, err
			}
		}
		ckpt.CompletedEntities["voucher"] = true
	}

	if err := up.CompleteJob(ctx, jobID, maxCursor); err != nil {
		return uploadedCount, maxCursor, err
	}
	_ = RemoveCheckpoint(checkpointDir, jobID)
	return uploadedCount, maxCursor, nil
}
