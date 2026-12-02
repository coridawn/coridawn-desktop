package tally

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// TestTallyDateToISO covers all three input formats:
//   - "D-M-YYYY"  (TallyPrime Object API)
//   - "YYYYMMDD"  (Tally ERP 9 legacy)
//   - Already-ISO or empty
func TestTallyDateToISO(t *testing.T) {
	cases := []struct {
		input string
		want  string
	}{
		// TallyPrime "D-M-YYYY" format
		{"1-4-2025", "2025-04-01"},
		{"31-3-2026", "2026-03-31"},
		{"1-1-2024", "2024-01-01"},
		// Tally ERP 9 "YYYYMMDD" format (8 digits, no dash)
		{"20250401", "2025-04-01"},
		{"20231231", "2023-12-31"},
		// Empty → empty
		{"", ""},
		// Already ISO → passthrough
		{"2025-04-01", "2025-04-01"},
	}
	for _, tc := range cases {
		got := tallyDateToISO(tc.input)
		if got != tc.want {
			t.Errorf("tallyDateToISO(%q) = %q, want %q", tc.input, got, tc.want)
		}
	}
}

// TestExtractTagValues verifies the case-insensitive tag scanner handles
// typed elements (with attributes), nested values, and multiple occurrences.
func TestExtractTagValues(t *testing.T) {
	body := `<ENVELOPE>
  <COMPANYNAME.LIST>
    <CompanyName>Acme Pvt Ltd</CompanyName>
    <COMPANYNAME>Beta Corp</COMPANYNAME>
  </COMPANYNAME.LIST>
  <BODY>
    <DATA>
      <TALLYMESSAGE>
        <COMPANY NAME="Acme Pvt Ltd">
          <NAME TYPE="String">Acme Pvt Ltd</NAME>
          <BOOKSFROM TYPE="Date">1-4-2025</BOOKSFROM>
          <GSTREGNUMBER TYPE="String">27SYNTH0000A1Z0</GSTREGNUMBER>
          <INCOMETAXNUMBER TYPE="String">SYNTH0000A</INCOMETAXNUMBER>
          <STATENAME TYPE="String">Maharashtra</STATENAME>
          <BASECURRENCYNAME TYPE="String">Indian Rupees</BASECURRENCYNAME>
        </COMPANY>
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>`

	check := func(tag string, wantFirst string) {
		t.Helper()
		vals := extractTagValues(body, tag)
		if len(vals) == 0 {
			t.Errorf("extractTagValues(body, %q): got no results, want %q", tag, wantFirst)
			return
		}
		if vals[0] != wantFirst {
			t.Errorf("extractTagValues(body, %q)[0] = %q, want %q", tag, vals[0], wantFirst)
		}
	}

	// Case-insensitive matches
	check("CompanyName", "Acme Pvt Ltd")
	check("COMPANYNAME", "Acme Pvt Ltd") // same tag, different case → normalised
	check("NAME", "Acme Pvt Ltd")
	check("BOOKSFROM", "1-4-2025")
	check("GSTREGNUMBER", "27SYNTH0000A1Z0")
	check("INCOMETAXNUMBER", "SYNTH0000A")
	check("STATENAME", "Maharashtra")
	check("BASECURRENCYNAME", "Indian Rupees")
}

// TestXMLEscape covers the five XML special characters.
func TestXMLEscape(t *testing.T) {
	cases := []struct {
		input string
		want  string
	}{
		{"Acme & Sons", "Acme &amp; Sons"},
		{"<Test>", "&lt;Test&gt;"},
		{`He said "hi"`, "He said &quot;hi&quot;"},
		{"It's fine", "It&apos;s fine"},
		{"Normal Company", "Normal Company"},
	}
	for _, tc := range cases {
		got := xmlEscape(tc.input)
		if got != tc.want {
			t.Errorf("xmlEscape(%q) = %q, want %q", tc.input, got, tc.want)
		}
	}
}

// TestResponseErrorDetection verifies that doRequest-equivalent detection would
// flag a <RESPONSE> error body. We test the string check directly.
func TestResponseErrorDetection(t *testing.T) {
	cases := []struct {
		body      string
		wantError bool
	}{
		{"<RESPONSE>Unknown Request, cannot be processed</RESPONSE>", true},
		{"<RESPONSE>No data available</RESPONSE>", true},
		{"<ENVELOPE><BODY><DATA></DATA></BODY></ENVELOPE>", false},
	}
	for _, tc := range cases {
		trimmed := strings.TrimSpace(tc.body)
		isErr := strings.HasPrefix(trimmed, "<RESPONSE>")
		if isErr != tc.wantError {
			t.Errorf("error detection for %q: got %v, want %v", tc.body, isErr, tc.wantError)
		}
	}
}

// TestListCompaniesParseResponse simulates parsing a real TallyPrime response
// for the "List of Companies" TDL export.
func TestListCompaniesParseResponse(t *testing.T) {
	// Simulated TallyPrime response: company names in <CompanyName> elements
	// (matching the XMLTAG defined in the TDL FIELD block).
	responseBody := `<ENVELOPE>
  <List of Companies>
    <List of Companies>
      <CompanyName>Acme Pvt Ltd</CompanyName>
    </List of Companies>
    <List of Companies>
      <CompanyName>Beta Industries</CompanyName>
    </List of Companies>
  </List of Companies>
</ENVELOPE>`

	names := extractTagValues(responseBody, "CompanyName")
	if len(names) != 2 {
		t.Fatalf("expected 2 company names, got %d: %v", len(names), names)
	}
	if names[0] != "Acme Pvt Ltd" {
		t.Errorf("names[0] = %q, want %q", names[0], "Acme Pvt Ltd")
	}
	if names[1] != "Beta Industries" {
		t.Errorf("names[1] = %q, want %q", names[1], "Beta Industries")
	}
}

// TestGetCompanyProfileParse simulates parsing a real TallyPrime Object Export response.
func TestGetCompanyProfileParse(t *testing.T) {
	responseBody := `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Object</TYPE>
    <SUBTYPE>Company</SUBTYPE>
    <ID TYPE="Name">Acme Pvt Ltd</ID>
  </HEADER>
  <BODY>
    <DATA>
      <TALLYMESSAGE>
        <COMPANY NAME="Acme Pvt Ltd" RESERVEDNAME="" REQNAME="Acme Pvt Ltd">
          <NAME TYPE="String">Acme Pvt Ltd</NAME>
          <MAILINGNAME TYPE="String">Acme Private Limited</MAILINGNAME>
          <ADDRESS TYPE="String">123 MG Road, Pune</ADDRESS>
          <STATENAME TYPE="String">Maharashtra</STATENAME>
          <BOOKSFROM TYPE="Date">1-4-2025</BOOKSFROM>
          <STARTINGFROM TYPE="Date">1-4-2025</STARTINGFROM>
          <GSTREGNUMBER TYPE="String">27SYNTH0000A1Z0</GSTREGNUMBER>
          <INCOMETAXNUMBER TYPE="String">SYNTH0000A</INCOMETAXNUMBER>
          <BASECURRENCYNAME TYPE="String">Indian Rupees</BASECURRENCYNAME>
        </COMPANY>
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>`

	raw := responseBody
	info := &CompanyInfo{
		Name:      firstOf(extractTagValues(raw, "NAME"), ""),
		TradeName: firstOf(extractTagValues(raw, "MAILINGNAME"), ""),
		Address:   firstOf(extractTagValues(raw, "ADDRESS"), ""),
		StateName: firstOf(extractTagValues(raw, "STATENAME"), ""),
		GSTIN:     firstOf(extractTagValues(raw, "GSTREGNUMBER"), ""),
		PAN:       firstOf(extractTagValues(raw, "INCOMETAXNUMBER"), ""),
		Currency:  firstOf(extractTagValues(raw, "BASECURRENCYNAME"), "INR"),
	}
	booksFrom := firstOf(extractTagValues(raw, "BOOKSFROM"), "")
	info.BooksBegin = tallyDateToISO(booksFrom)
	info.FYStart = info.BooksBegin

	if info.Name != "Acme Pvt Ltd" {
		t.Errorf("Name = %q", info.Name)
	}
	if info.TradeName != "Acme Private Limited" {
		t.Errorf("TradeName = %q", info.TradeName)
	}
	if info.StateName != "Maharashtra" {
		t.Errorf("StateName = %q", info.StateName)
	}
	if info.GSTIN != "27SYNTH0000A1Z0" {
		t.Errorf("GSTIN = %q", info.GSTIN)
	}
	if info.PAN != "SYNTH0000A" {
		t.Errorf("PAN = %q", info.PAN)
	}
	if info.BooksBegin != "2025-04-01" {
		t.Errorf("BooksBegin = %q, want 2025-04-01", info.BooksBegin)
	}
	if info.Currency != "Indian Rupees" {
		t.Errorf("Currency = %q", info.Currency)
	}
}

func TestGetCompanyProfileTaxUnitGSTINFallback(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		reqStr := string(body)
		w.WriteHeader(http.StatusOK)
		if strings.Contains(reqStr, "TaxUnitCollection") {
			_, _ = w.Write([]byte(`<ENVELOPE><BODY><DATA><COLLECTION>
				<TAXUNIT NAME="Default Tax Unit">
					<NAME TYPE="String">Default Tax Unit</NAME>
					<GSTIN TYPE="String">27SYNTH0000A1Z0</GSTIN>
				</TAXUNIT>
			</COLLECTION></DATA></BODY></ENVELOPE>`))
			return
		}
		_, _ = w.Write([]byte(`<ENVELOPE><BODY><DATA><TALLYMESSAGE>
			<COMPANY NAME="Synthetic Co">
				<NAME TYPE="String">Synthetic Co</NAME>
				<BOOKSFROM TYPE="Date">1-4-2026</BOOKSFROM>
				<STATENAME TYPE="String">Maharashtra</STATENAME>
			</COMPANY>
		</TALLYMESSAGE></DATA></BODY></ENVELOPE>`))
	}))
	defer srv.Close()

	c := NewClient(srv.URL)
	c.ThrottlePause = 0
	info, err := c.GetCompanyProfile("Synthetic Co")
	if err != nil {
		t.Fatalf("GetCompanyProfile failed: %v", err)
	}
	if info.GSTIN != "27SYNTH0000A1Z0" {
		t.Fatalf("GSTIN = %q, want %q from <GSTIN> fallback", info.GSTIN, "27SYNTH0000A1Z0")
	}
	if info.PAN != "SYNTH0000A" {
		t.Fatalf("PAN = %q, want %q derived from GSTIN", info.PAN, "SYNTH0000A")
	}
}
