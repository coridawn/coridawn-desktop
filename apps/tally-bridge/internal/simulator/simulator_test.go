package simulator

import (
	"bytes"
	"net/http"
	"strings"
	"testing"

	"github.com/indisoftpro/tally-bridge/internal/tally"
)

func TestSimulatorFullHandshakeAndExports(t *testing.T) {
	srv := NewServer()
	defer srv.Close()

	c := tally.NewClient(srv.URL())
	c.ThrottlePause = 0

	if err := c.Ping(); err != nil {
		t.Fatalf("Ping: %v", err)
	}

	companies, err := c.ListCompanies()
	if err != nil || len(companies) != 1 || companies[0] != SyntheticCompanyAlpha.Name {
		t.Fatalf("ListCompanies = %v, err=%v", companies, err)
	}

	profile, err := c.GetCompanyProfile(SyntheticCompanyAlpha.Name)
	if err != nil {
		t.Fatalf("GetCompanyProfile: %v", err)
	}
	if profile.GSTIN != SyntheticCompanyAlpha.GSTIN {
		t.Fatalf("profile.GSTIN = %q, want %q via TaxUnit fallback", profile.GSTIN, SyntheticCompanyAlpha.GSTIN)
	}
	if profile.BooksBegin != "2026-04-01" {
		t.Fatalf("profile.BooksBegin = %q, want 2026-04-01", profile.BooksBegin)
	}

	for _, col := range tally.MasterCollections {
		xmlBytes, err := c.ExportCollection(SyntheticCompanyAlpha.Name, col)
		if err != nil {
			t.Fatalf("ExportCollection(%s): %v", col.Entity, err)
		}
		if len(xmlBytes) == 0 {
			t.Fatalf("ExportCollection(%s) returned empty", col.Entity)
		}
	}

	chunks, err := c.ExportVouchersAdaptive(SyntheticCompanyAlpha.Name, "20260401", "20260430")
	if err != nil || len(chunks) != 1 {
		t.Fatalf("ExportVouchersAdaptive: chunks=%d err=%v", len(chunks), err)
	}
	if count := strings.Count(string(chunks[0]), "<VOUCHER "); count != 3 {
		t.Fatalf("got %d synthetic vouchers, want 3", count)
	}
}

func TestSimulatorFaultInjection(t *testing.T) {
	t.Run("closed company", func(t *testing.T) {
		srv := NewServer(func(s *Server) { s.Faults.Closed = true })
		defer srv.Close()
		c := tally.NewClient(srv.URL())
		c.ThrottlePause = 0
		if _, err := c.ListCompanies(); err == nil || !strings.Contains(err.Error(), "no company is open") {
			t.Fatalf("want closed-company error, got %v", err)
		}
	})

	t.Run("large response triggers adaptive split", func(t *testing.T) {
		srv := NewServer(func(s *Server) { s.Faults.LargeMultiDayBytes = 1200 })
		defer srv.Close()
		c := tally.NewClient(srv.URL())
		c.ThrottlePause = 0
		c.MaxBytes = 1024
		chunks, err := c.ExportVouchersAdaptive(SyntheticCompanyAlpha.Name, "20260405", "20260406")
		if err != nil {
			t.Fatalf("adaptive split failed: %v", err)
		}
		if len(chunks) != 2 {
			t.Fatalf("got %d chunks, want 2 single-day chunks", len(chunks))
		}
	})

	t.Run("connection drop mid-batch", func(t *testing.T) {
		srv := NewServer(func(s *Server) { s.Faults.DropAfterRequests = 1 })
		defer srv.Close()
		c := tally.NewClient(srv.URL())
		c.ThrottlePause = 0
		if _, err := c.ListCompanies(); err != nil {
			t.Fatalf("first request should pass: %v", err)
		}
		if _, err := c.ListCompanies(); err == nil {
			t.Fatal("second request should fail after DropAfterRequests=1")
		}
	})
}

func TestSimulatorAlterIDAndWriteBackState(t *testing.T) {
	srv := NewServer()
	defer srv.Close()

	// Entity-escaped $ALTERID &gt; 100 returns only masters with AlterID > 100
	alterReq := `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>L</ID></HEADER><BODY><DESC><TDL><TDLMESSAGE><COLLECTION NAME="L"><TYPE>Ledger</TYPE><FILTERS>F</FILTERS></COLLECTION><SYSTEM TYPE="Formulae" NAME="F">$ALTERID &gt; 105</SYSTEM></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`
	resp, err := http.Post(srv.URL(), "text/xml", bytes.NewBufferString(alterReq))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	buf := new(bytes.Buffer)
	_, _ = buf.ReadFrom(resp.Body)
	if cnt := strings.Count(buf.String(), "<LEDGER "); cnt != 1 {
		t.Fatalf("expected 1 ledger with AlterID > 105, got %d", cnt)
	}

	// Outbound Create with REMOTEID preserves REMOTEID and bumps AlterID
	impReq := `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>Vouchers</ID></HEADER><BODY><IMPORTDATA><REQUESTDATA><TALLYMESSAGE><VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>20260415</DATE><VOUCHERNUMBER>WB-1</VOUCHERNUMBER><REMOTEID>CORIDAWN_REF:0001</REMOTEID><NARRATION>Writeback</NARRATION></VOUCHER></TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`
	resp2, err := http.Post(srv.URL(), "text/xml", bytes.NewBufferString(impReq))
	if err != nil {
		t.Fatal(err)
	}
	defer resp2.Body.Close()
	buf2 := new(bytes.Buffer)
	_, _ = buf2.ReadFrom(resp2.Body)
	if !strings.Contains(buf2.String(), "<CREATED>1</CREATED>") {
		t.Fatalf("expected CREATED=1, got %s", buf2.String())
	}
	c := tally.NewClient(srv.URL())
	c.ThrottlePause = 0
	vXml, err := c.ExportVouchers(SyntheticCompanyAlpha.Name, "20260415", "20260415")
	if err != nil || !strings.Contains(string(vXml), "<REMOTEID>CORIDAWN_REF:0001</REMOTEID>") {
		t.Fatalf("expected preserved REMOTEID in exported voucher, err=%v", err)
	}
}
