package tally

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// TestMonthsBetweenChunksVoucherPeriod asserts the Day Book is sliced into
// inclusive calendar months, with the last chunk clipped to the end date.
func TestMonthsBetweenChunksVoucherPeriod(t *testing.T) {
	months, err := MonthsBetween("2026-04-01", "2026-06-15")
	if err != nil {
		t.Fatalf("MonthsBetween: %v", err)
	}
	want := [][2]string{
		{"20260401", "20260430"},
		{"20260501", "20260531"},
		{"20260601", "20260615"},
	}
	if len(months) != len(want) {
		t.Fatalf("got %d months %v, want %d", len(months), months, len(want))
	}
	for i := range want {
		if months[i] != want[i] {
			t.Errorf("month %d = %v, want %v", i, months[i], want[i])
		}
	}
}

// TestMonthsBetweenMidMonthStartStartsAtFirst covers a books-from date that is
// not the first of the month: the chunk still spans the whole month so no
// voucher is missed at the boundary.
func TestMonthsBetweenMidMonthStartStartsAtFirst(t *testing.T) {
	months, err := MonthsBetween("2026-04-17", "2026-04-30")
	if err != nil {
		t.Fatalf("MonthsBetween: %v", err)
	}
	if len(months) != 1 || months[0] != [2]string{"20260401", "20260430"} {
		t.Fatalf("got %v, want one chunk 20260401..20260430", months)
	}
}

func TestMonthsBetweenRejectsReversedRange(t *testing.T) {
	if _, err := MonthsBetween("2026-06-01", "2026-04-01"); err == nil {
		t.Fatal("expected an error for a reversed range")
	}
	if _, err := MonthsBetween("not-a-date", "2026-04-01"); err == nil {
		t.Fatal("expected an error for an unparseable date")
	}
}

// TestExportEnvelopeShape checks the export envelope carries the documented
// TallyPrime header (Export / TYPE / ID) plus the period variables.
func TestExportEnvelopeShape(t *testing.T) {
	envelope := exportEnvelope("Sharma & Sons", "DayBook", "Data", "", map[string]string{
		"SVTODATE":   "20260430",
		"SVFROMDATE": "20260401",
	})

	for _, want := range []string{
		"<TALLYREQUEST>Export</TALLYREQUEST>",
		"<TYPE>Data</TYPE>",
		"<ID>DayBook</ID>",
		"<SVCURRENTCOMPANY>Sharma &amp; Sons</SVCURRENTCOMPANY>",
		"<SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>",
		`<SVFROMDATE TYPE="Date">20260401</SVFROMDATE>`,
		`<SVTODATE TYPE="Date">20260430</SVTODATE>`,
	} {
		if !strings.Contains(envelope, want) {
			t.Errorf("envelope missing %q\n%s", want, envelope)
		}
	}

	// Tally.ERP 9's EXPORTDATA envelope is rejected by TallyPrime.
	if strings.Contains(envelope, "EXPORTDATA") || strings.Contains(envelope, "REQUESTDESC") {
		t.Errorf("envelope must not use the legacy ERP 9 EXPORTDATA form\n%s", envelope)
	}

	// Tally parses an untyped date variable as text and then evaluates the
	// report period as empty (no vouchers, no opening or closing balances).
	if strings.Contains(envelope, "<SVFROMDATE>") || strings.Contains(envelope, "<SVTODATE>") {
		t.Errorf("date variables must carry TYPE=\"Date\"\n%s", envelope)
	}

	// Variables must be emitted in a stable order so requests are reproducible.
	fromIndex := strings.Index(envelope, "<SVFROMDATE")
	toIndex := strings.Index(envelope, "<SVTODATE")
	if fromIndex < 0 || toIndex < 0 || fromIndex > toIndex {
		t.Errorf("expected SVFROMDATE before SVTODATE, got %d vs %d", fromIndex, toIndex)
	}
}

// TestUnitCollectionIsSelfDefined guards the live TallyPrime failure
// "Collection:List of Units Could not find description!". Units must be fetched
// through a collection this request defines, not a Tally.ERP 9 default name.
func TestUnitCollectionIsSelfDefined(t *testing.T) {
	var unit CollectionExport
	for _, collection := range MasterCollections {
		if collection.Entity == "unit" {
			unit = collection
		}
	}
	if unit.TDLType != "Unit" {
		t.Fatalf("unit collection must define its own TDL type, got %q", unit.TDLType)
	}
	if unit.Report == "List of Units" {
		t.Fatal("unit collection must not rely on the removed ERP 9 default name")
	}

	envelope := exportEnvelope(
		"Sharma & Sons",
		unit.Report,
		unit.Type,
		collectionTDL(unit.Report, unit.TDLType, unit.Fetch),
		nil,
	)
	for _, want := range []string{
		"<ID>" + unit.Report + "</ID>",
		"<TDL>",
		"<TDLMESSAGE>",
		`<COLLECTION NAME="` + unit.Report + `"`,
		"<TYPE>Unit</TYPE>",
		"<FETCH>ISSIMPLEUNIT</FETCH>",
		"<FETCH>CONVERSION</FETCH>",
		"<FETCH>GUID</FETCH>",
	} {
		if !strings.Contains(envelope, want) {
			t.Errorf("envelope missing %q\n%s", want, envelope)
		}
	}
	if strings.Contains(envelope, "List of Units") {
		t.Errorf("envelope still references the missing default collection\n%s", envelope)
	}
}

// TestNoMasterReliesOnBuiltinCollectionNames guards against reintroducing a
// Tally.ERP 9 default name. TallyPrime answers a missing collection with a modal
// TDL error that blocks every later request.
func TestNoMasterReliesOnBuiltinCollectionNames(t *testing.T) {
	for _, collection := range MasterCollections {
		if collection.TDLType == "" {
			t.Errorf("%s must define its own collection, not use %q", collection.Entity, collection.Report)
		}
		if strings.HasPrefix(collection.Report, "List of ") {
			t.Errorf("%s still uses the built-in collection name %q", collection.Entity, collection.Report)
		}
		if strings.Contains(collection.TDLType, " ") {
			t.Errorf("%s uses TDLType with space %q (e.g. TaxUnit must not contain a space)", collection.Entity, collection.TDLType)
		}
	}
}

// TestResponseSizeLimitAndAdaptiveSplit verifies that responses exceeding MaxBytes
// return ErrResponseTooLarge and ExportVouchersAdaptive splits the date range.
func TestResponseSizeLimitAndAdaptiveSplit(t *testing.T) {
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls++
		w.Header().Set("Content-Type", "text/xml")
		if calls == 1 {
			// Exceed the 256-byte cap on the full month request
			_, _ = w.Write([]byte("<ENVELOPE>" + strings.Repeat("X", 300) + "</ENVELOPE>"))
			return
		}
		_, _ = w.Write([]byte("<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>"))
	}))
	defer server.Close()

	client := NewClient(server.URL)
	client.MaxBytes = 256
	client.ThrottlePause = 0

	chunks, err := client.ExportVouchersAdaptive("Sharma & Sons", "20260401", "20260410")
	if err != nil {
		t.Fatalf("ExportVouchersAdaptive failed: %v", err)
	}
	if len(chunks) != 2 {
		t.Fatalf("expected 2 split chunks after ErrResponseTooLarge, got %d", len(chunks))
	}
}

// TestMasterCollectionsOrder asserts parents are exported before the records
// that reference them, because parents are resolved by name at commit time.
func TestMasterCollectionsOrder(t *testing.T) {
	index := make(map[string]int, len(MasterCollections))
	for position, collection := range MasterCollections {
		index[collection.Entity] = position
	}

	pairs := [][2]string{
		{"account_group", "account"},
		{"unit", "stock_item"},
		{"stock_group", "stock_item"},
		{"voucher_type", "voucher"},
	}
	for _, pair := range pairs {
		parent, child := pair[0], pair[1]
		parentPos, parentOK := index[parent]
		childPos, childOK := index[child]
		if !parentOK {
			t.Errorf("%s is missing from MasterCollections", parent)
			continue
		}
		if childOK && parentPos > childPos {
			t.Errorf("%s must be exported before %s", parent, child)
		}
	}
}

// TestEveryMasterCollectionFetchesFields guards the live bug where a collection
// with no FETCH enumerated objects but emitted them as a bare
// `<LEDGER NAME="..."> </LEDGER>`: every imported ledger then had no PARENT, no
// GUID and an opening balance of zero (verified live on TallyPrime, 2026-10-29).
func TestEveryMasterCollectionFetchesFields(t *testing.T) {
	for _, collection := range MasterCollections {
		if collection.TDLType == "" {
			continue // built-in collection, Tally supplies its own fields
		}
		if len(collection.Fetch) == 0 {
			t.Errorf("%s (%s) declares no FETCH and would export name-only objects", collection.Entity, collection.TDLType)
			continue
		}
		envelope := exportEnvelope(
			"Sharma & Sons",
			collection.Report,
			collection.Type,
			collectionTDL(collection.Report, collection.TDLType, collection.Fetch),
			nil,
		)
		for _, field := range collection.Fetch {
			if !strings.Contains(envelope, "<FETCH>"+field+"</FETCH>") {
				t.Errorf("%s: envelope missing FETCH %s", collection.Entity, field)
			}
		}
	}
}

// TestLedgerCollectionFetchesBalances guards the opening-balance regression: a
// ledger export without OPENINGBALANCE imports every ledger at 0.00.
func TestLedgerCollectionFetchesBalances(t *testing.T) {
	for _, collection := range MasterCollections {
		if collection.Entity != "account" {
			continue
		}
		for _, required := range []string{"OPENINGBALANCE", "CLOSINGBALANCE", "PARENT", "GUID"} {
			found := false
			for _, field := range collection.Fetch {
				if field == required {
					found = true
				}
			}
			if !found {
				t.Errorf("ledger collection must fetch %s", required)
			}
		}
		return
	}
	t.Fatal("account collection is missing from MasterCollections")
}

// TestVoucherCollectionFetchesEntries guards the live finding that a voucher
// collection with no FETCH returns zero rows, and that without the entry lists
// the importer would see a voucher with no ledger entries (and quarantine it as
// unbalanced). It also guards the removal of the TDL date filter, which matched
// nothing while the same period via SVFROMDATE/SVTODATE returned the voucher.
func TestVoucherCollectionFetchesEntries(t *testing.T) {
	tdl := voucherTDL()
	for _, want := range []string{
		"<TYPE>Voucher</TYPE>",
		"<FETCH>DATE</FETCH>",
		"<FETCH>VOUCHERTYPENAME</FETCH>",
		"<FETCH>ALLLEDGERENTRIES.LIST</FETCH>",
		"<FETCH>ALLINVENTORYENTRIES.LIST</FETCH>",
	} {
		if !strings.Contains(tdl, want) {
			t.Errorf("voucher TDL missing %q\n%s", want, tdl)
		}
	}
	for _, unwanted := range []string{"<FILTER>", "$$Date:"} {
		if strings.Contains(tdl, unwanted) {
			t.Errorf("voucher TDL must not filter dates itself (%q)\n%s", unwanted, tdl)
		}
	}
}

// TestVoucherRequestSendsTypedPeriod asserts the period reaches Tally as a date,
// not as text. It is the only thing that selects the month: the collection has
// no filter of its own.
func TestVoucherRequestSendsTypedPeriod(t *testing.T) {
	envelope := exportEnvelope("Sharma & Sons", voucherCollectionName, "Collection", voucherTDL(), map[string]string{
		"SVFROMDATE": "20260401",
		"SVTODATE":   "20260430",
	})
	for _, want := range []string{
		`<SVFROMDATE TYPE="Date">20260401</SVFROMDATE>`,
		`<SVTODATE TYPE="Date">20260430</SVTODATE>`,
	} {
		if !strings.Contains(envelope, want) {
			t.Errorf("voucher envelope missing %q\n%s", want, envelope)
		}
	}
}

// TestClosedCompanyIsAnError asserts a closed company surfaces as an error. The
// alternative is what shipped before: Tally answers STATUS=0 with a LINEERROR
// and the bridge silently exported zero vouchers for every month.
func TestClosedCompanyIsAnError(t *testing.T) {
	const response = `<?xml version="1.0"?>
<ENVELOPE>
 <HEADER><VERSION>1</VERSION><STATUS>0</STATUS></HEADER>
 <BODY><DATA>
  <LINEERROR>Could not set &apos;SVCurrentCompany&apos; to &apos;Synthetic Trading Co (Demo)&apos;</LINEERROR>
 </DATA></BODY>
</ENVELOPE>`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/xml")
		_, _ = w.Write([]byte(response))
	}))
	defer server.Close()

	client := NewClient(server.URL)
	_, err := client.ExportCollection("Synthetic Trading Co (Demo)", CollectionExport{
		Entity: "account",
		Report: "Indisoftpro Ledgers",
		Type:   "Collection",
	})
	if err == nil {
		t.Fatal("expected an error when Tally has no company open")
	}
	if !strings.Contains(err.Error(), "no company is open") {
		t.Fatalf("error should name the cause, got %v", err)
	}
}

// TestEmptyResultIsNotAnError asserts an empty but successful collection still
// returns bytes: a company with no vouchers is a legitimate result, and the
// importer must report zero rather than fail the job.
func TestEmptyResultIsNotAnError(t *testing.T) {
	const response = `<?xml version="1.0"?>
<ENVELOPE>
 <HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER>
 <BODY><DATA><COLLECTION ISCMPDEPTYPE="Yes">   </COLLECTION></DATA></BODY>
</ENVELOPE>`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/xml")
		_, _ = w.Write([]byte(response))
	}))
	defer server.Close()

	client := NewClient(server.URL)
	body, err := client.ExportCollection("Sharma & Sons", CollectionExport{
		Entity: "account",
		Report: "Indisoftpro Ledgers",
		Type:   "Collection",
	})
	if err != nil {
		t.Fatalf("an empty result is not an error: %v", err)
	}
	if !strings.Contains(string(body), "<COLLECTION") {
		t.Fatalf("expected the raw body, got %s", body)
	}
}

func TestTallyClientStrictSingleFlightSerialization(t *testing.T) {
	var inFlight atomic.Int32
	var maxInFlight atomic.Int32
	var totalCalls atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cur := inFlight.Add(1)
		for {
			prev := maxInFlight.Load()
			if cur <= prev || maxInFlight.CompareAndSwap(prev, cur) {
				break
			}
		}
		totalCalls.Add(1)
		_, _ = io.ReadAll(r.Body)
		time.Sleep(12 * time.Millisecond)
		inFlight.Add(-1)

		if r.Method == http.MethodGet {
			_, _ = w.Write([]byte("<RESPONSE>TallyPrime Server is Running</RESPONSE>"))
			return
		}
		_, _ = w.Write([]byte(`<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><COLLECTION><COMPANY NAME="ISP_Test"><NAME>ISP_Test</NAME></COMPANY><GROUP NAME="Primary"><NAME>Primary</NAME><GUID>g1</GUID></GROUP><VOUCHER><GUID>v1</GUID></VOUCHER></COLLECTION></DATA></BODY></ENVELOPE>`))
	}))
	defer srv.Close()

	// Create two distinct Client instances targeting the exact same URL to prove process-wide port locking.
	c1 := NewClient(srv.URL)
	c1.ThrottlePause = 5 * time.Millisecond
	c2 := NewClient(srv.URL)
	c2.ThrottlePause = 5 * time.Millisecond

	var wg sync.WaitGroup
	errs := make(chan error, 16)
	for i := 0; i < 4; i++ {
		wg.Add(4)
		go func() {
			defer wg.Done()
			errs <- c1.Ping()
		}()
		go func() {
			defer wg.Done()
			_, err := c2.ListCompanies()
			errs <- err
		}()
		go func() {
			defer wg.Done()
			_, err := c1.ExportCollection("ISP_Test", MasterCollections[0])
			errs <- err
		}()
		go func() {
			defer wg.Done()
			_, err := c2.ExportVouchers("ISP_Test", "20260401", "20260430")
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)

	for err := range errs {
		if err != nil {
			t.Fatalf("concurrent serialized Tally request failed: %v", err)
		}
	}
	if max := maxInFlight.Load(); max != 1 {
		t.Fatalf("expected strict single-flight maxInFlight == 1, got %d (total calls=%d)", max, totalCalls.Load())
	}
}

func TestVoucherTDLOmitsDuplicateLedgerEntriesList(t *testing.T) {
	tdl := voucherTDL()
	if !strings.Contains(tdl, "<FETCH>ALLLEDGERENTRIES.LIST</FETCH>") {
		t.Fatalf("expected ALLLEDGERENTRIES.LIST in voucher TDL")
	}
	if !strings.Contains(tdl, "<FETCH>ALTERID</FETCH>") {
		t.Fatalf("expected ALTERID in voucher TDL")
	}
	if strings.Contains(tdl, "<FETCH>LEDGERENTRIES.LIST</FETCH>") {
		t.Fatalf("voucher TDL must not fetch duplicate LEDGERENTRIES.LIST alongside ALLLEDGERENTRIES.LIST")
	}
}
