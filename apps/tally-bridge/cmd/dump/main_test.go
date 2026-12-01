package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/indisoftpro/tally-bridge/internal/tally"
)

func TestDumpVouchersUsesAdaptiveSplitting(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		// Multi-day slice returns oversized payload (> MaxBytes=200), single-day slice succeeds.
		buf := make([]byte, 4096)
		_, _ = r.Body.Read(buf)
		req := string(buf)
		if strings.Contains(req, `20260401`) && strings.Contains(req, `20260402`) {
			// Oversized multi-day response (>200 bytes)
			_, _ = w.Write([]byte("<ENVELOPE><BODY><DATA>" + strings.Repeat("<VOUCHER VCHTYPE=\"Sales\"><GUID>v1</GUID></VOUCHER>", 5) + "</DATA></BODY></ENVELOPE>"))
			return
		}
		_, _ = w.Write([]byte(`<ENVELOPE><BODY><DATA><VOUCHER VCHTYPE="Sales"><GUID>v-day</GUID></VOUCHER></DATA></BODY></ENVELOPE>`))
	}))
	defer srv.Close()

	c := tally.NewClient(srv.URL)
	c.ThrottlePause = 0
	c.MaxBytes = 200

	outDir := t.TempDir()
	count, err := dumpVouchers(c, "Synthetic Co", outDir, [][2]string{{"20260401", "20260402"}})
	if err != nil {
		t.Fatalf("dumpVouchers failed instead of splitting adaptively: %v", err)
	}
	if count != 2 {
		t.Fatalf("got %d vouchers, want 2 across split chunks", count)
	}
	files, _ := os.ReadDir(outDir)
	if len(files) != 2 {
		t.Fatalf("got %d files in %s, want 2 split chunk files (%v)", len(files), outDir, filepath.Base(outDir))
	}
}
