package syncengine

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
)

// Checkpoint tracks durable per-job incremental upload progress so restarts never re-upload completed chunks.
type Checkpoint struct {
	JobID             string          `json:"jobId"`
	CompanyName       string          `json:"companyName"`
	CompletedEntities map[string]bool `json:"completedEntities"`
	UploadedChunks    map[string]bool `json:"uploadedChunks"`
	LastCursor        int64           `json:"lastCursor"`
}

func NewCheckpoint(jobID, companyName string, cursor int64) *Checkpoint {
	return &Checkpoint{
		JobID:             jobID,
		CompanyName:       companyName,
		CompletedEntities: make(map[string]bool),
		UploadedChunks:    make(map[string]bool),
		LastCursor:        cursor,
	}
}

func CheckpointPath(dir, jobID string) string {
	safe := strings.NewReplacer("/", "_", "\\", "_", "..", "_").Replace(jobID)
	return filepath.Join(dir, "job_"+safe+".ckpt")
}

// SaveCheckpoint writes atomically via temp file + rename so crashes never corrupt state.
func SaveCheckpoint(dir string, ckpt *Checkpoint) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	data, err := json.Marshal(ckpt)
	if err != nil {
		return err
	}
	target := CheckpointPath(dir, ckpt.JobID)
	tmp := target + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, target)
}

func LoadCheckpoint(dir, jobID string) (*Checkpoint, error) {
	data, err := os.ReadFile(CheckpointPath(dir, jobID))
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	var ckpt Checkpoint
	if err := json.Unmarshal(data, &ckpt); err != nil {
		return nil, err
	}
	if ckpt.CompletedEntities == nil {
		ckpt.CompletedEntities = make(map[string]bool)
	}
	if ckpt.UploadedChunks == nil {
		ckpt.UploadedChunks = make(map[string]bool)
	}
	return &ckpt, nil
}

func RemoveCheckpoint(dir, jobID string) error {
	err := os.Remove(CheckpointPath(dir, jobID))
	if os.IsNotExist(err) {
		return nil
	}
	return err
}
