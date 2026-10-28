package tally

import (
	"strings"
	"testing"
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
		"<SVFROMDATE>20260401</SVFROMDATE>",
		"<SVTODATE>20260430</SVTODATE>",
	} {
		if !strings.Contains(envelope, want) {
			t.Errorf("envelope missing %q\n%s", want, envelope)
		}
	}

	// Tally.ERP 9's EXPORTDATA envelope is rejected by TallyPrime.
	if strings.Contains(envelope, "EXPORTDATA") || strings.Contains(envelope, "REQUESTDESC") {
		t.Errorf("envelope must not use the legacy ERP 9 EXPORTDATA form\n%s", envelope)
	}

	// Variables must be emitted in a stable order so requests are reproducible.
	fromIndex := strings.Index(envelope, "<SVFROMDATE>")
	toIndex := strings.Index(envelope, "<SVTODATE>")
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
	// Verified live on TallyPrime, 2026-10-28. Everything else must be defined
	// by the request itself.
	verified := map[string]bool{"account_group": true}

	for _, collection := range MasterCollections {
		if verified[collection.Entity] {
			continue
		}
		if collection.TDLType == "" {
			t.Errorf("%s must define its own collection, not use %q", collection.Entity, collection.Report)
		}
		if strings.HasPrefix(collection.Report, "List of ") {
			t.Errorf("%s still uses the built-in collection name %q", collection.Entity, collection.Report)
		}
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
