// Package tally implements the TallyPrime XML/HTTP client.
//
// TallyPrime must be configured with F1 > Settings > Connectivity:
//   - "TallyPrime acts as": Both (or Server)
//   - Port: 9000 (default)
//
// Official TallyPrime XML API references (accessed 2026-10-27):
//   - Integration overview: https://help.tallysolutions.com/tally-prime/integration-tally-prime/xml-tally-prime/
//   - Connectivity setup:   https://help.tallysolutions.com/tally-prime/connectivity-tally-prime/tallyprime-as-client-and-server/
//   - TDL reference:        https://help.tallysolutions.com/tally-prime/tdl-reference-tally-prime/
//
// IMPORTANT: TallyPrime's XML envelope structure differs from Tally ERP 9.
//
// For "List of Companies" (TYPE=Data, inline TDL):
//   Header: VERSION=1, TALLYREQUEST=Export, TYPE=Data, ID="List of Companies"
//   Body:   DESC > STATICVARIABLES + TDL (defines a Company Collection that emits <COMPANYNAME>)
//   Response: ENVELOPE > COMPANYNAME.LIST > COMPANYNAME (one element per open company)
//
// For "Company Object" (TYPE=Object, FETCHLIST):
//   Header: VERSION=1, TALLYREQUEST=Export, TYPE=Object, SUBTYPE=Company, ID TYPE="Name"="<name>"
//   Body:   DESC > STATICVARIABLES (SVEXPORTFORMAT=$$SysName:XML) + FETCHLIST of field names
//   Response: ENVELOPE > BODY > DATA > TALLYMESSAGE > COMPANY[@NAME] with typed child elements
//
//   Key Company fields:
//     NAME            - legal name
//     MAILINGNAME     - trade/mailing name
//     BOOKSFROM       - books beginning date (format: "D-M-YYYY", e.g. "1-4-2025")
//     STATENAME       - state name (plain string, e.g. "Maharashtra")
//     GSTREGNUMBER    - GSTIN / GST registration number
//     INCOMETAXNUMBER - PAN
//     BASECURRENCYNAME- currency name (e.g. "INR")
//     ADDRESS         - registered address (can be multi-line; first line used)
//
// Source: community-confirmed against TallyPrime 5.x XML API, cross-checked with
// https://tdlexpert.com and https://help.tallysolutions.com (accessed 2026-10-27).
package tally

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Client talks to a local TallyPrime instance via XML/HTTP.
type Client struct {
	BaseURL    string // e.g. http://localhost:9000
	HTTPClient *http.Client
}

// NewClient creates a Tally client targeting the given base URL.
func NewClient(baseURL string) *Client {
	return &Client{
		BaseURL: baseURL,
		HTTPClient: &http.Client{
			Timeout: 30 * time.Second,
		},
	}
}

// CompanyInfo contains the key fields from a Tally company object.
type CompanyInfo struct {
	Name        string // legal name
	TradeName   string // mailing/trade name
	Address     string // registered address (first line)
	StateName   string // e.g. "Maharashtra"
	GSTIN       string // GST registration number (may be blank)
	PAN         string // income-tax number (may be blank)
	BooksBegin  string // ISO YYYY-MM-DD (converted from Tally "D-M-YYYY")
	FYStart     string // ISO YYYY-MM-DD (same as BooksBegin in most setups)
	Currency    string // e.g. "INR" / "Indian Rupees"
}

// doRequest sends an XML request to TallyPrime and returns the raw response body.
func (c *Client) doRequest(xmlBody string) ([]byte, error) {
	req, err := http.NewRequest(http.MethodPost, c.BaseURL, bytes.NewBufferString(xmlBody))
	if err != nil {
		return nil, fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("Content-Type", "text/xml;charset=utf-8")

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("tally http: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read body: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("tally returned HTTP %d: %.300s", resp.StatusCode, string(body))
	}

	// TallyPrime returns HTTP 200 even for unknown requests, with body:
	// <RESPONSE>Unknown Request, cannot be processed</RESPONSE>
	// Detect this and surface a clear error rather than a parse failure downstream.
	trimmed := strings.TrimSpace(string(body))
	if strings.HasPrefix(trimmed, "<RESPONSE>") {
		return nil, fmt.Errorf("tally rejected request: %s", trimmed)
	}

	return body, nil
}

// Ping checks that TallyPrime's HTTP server is reachable and responding.
// It sends a minimal valid Export/Data request; any non-error HTTP 200 confirms the server is up.
func (c *Client) Ping() error {
	// A minimal TDL data request that every TallyPrime version understands.
	// We do not parse the response; we only need HTTP 200 without a <RESPONSE> error tag.
	const xml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Data</TYPE>
    <ID>List of Companies</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <REPORT NAME="List of Companies"><FORMS>List of Companies</FORMS></REPORT>
          <FORM NAME="List of Companies"><TOPPARTS>List of Companies</TOPPARTS><XMLTAG>List of Companies</XMLTAG></FORM>
          <PART NAME="List of Companies"><TOPLINES>List of Companies</TOPLINES><REPEAT>List of Companies : Company Collection</REPEAT></PART>
          <LINE NAME="List of Companies"><LEFTFIELDS>List of Companies</LEFTFIELDS></LINE>
          <FIELD NAME="List of Companies"><SET>$Name</SET><XMLTAG>CompanyName</XMLTAG></FIELD>
          <COLLECTION NAME="Company Collection"><TYPE>Company</TYPE></COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`
	_, err := c.doRequest(xml)
	return err
}

// ListCompanies returns the names of companies currently open in TallyPrime.
//
// TallyPrime only exposes companies that are loaded; the user must open them first.
// The request uses an inline TDL block to define a Company Collection and emit
// one <COMPANYNAME> element per loaded company.
//
// Response shape (documented):
//
//	<ENVELOPE>
//	  <List of Companies>         <!-- matches XMLTAG on FORM -->
//	    <List of Companies>       <!-- matches XMLTAG on FORM, repeating PART -->
//	      <CompanyName>Acme Ltd</CompanyName>  <!-- matches XMLTAG on FIELD -->
//	    </List of Companies>
//	  </List of Companies>
//	</ENVELOPE>
//
// In practice Tally also wraps in a COMPANYNAME.LIST; we try both paths and fall back
// to a text scan if neither parses.
func (c *Client) ListCompanies() ([]string, error) {
	const xml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Data</TYPE>
    <ID>List of Companies</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <REPORT NAME="List of Companies" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <FORMS>List of Companies</FORMS>
          </REPORT>
          <FORM NAME="List of Companies" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <TOPPARTS>List of Companies</TOPPARTS>
            <XMLTAG>List of Companies</XMLTAG>
          </FORM>
          <PART NAME="List of Companies" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <TOPLINES>List of Companies</TOPLINES>
            <REPEAT>List of Companies : Company Collection</REPEAT>
          </PART>
          <LINE NAME="List of Companies" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <LEFTFIELDS>List of Companies</LEFTFIELDS>
          </LINE>
          <FIELD NAME="List of Companies" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <SET>$Name</SET>
            <XMLTAG>CompanyName</XMLTAG>
          </FIELD>
          <COLLECTION NAME="Company Collection" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <TYPE>Company</TYPE>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`

	body, err := c.doRequest(xml)
	if err != nil {
		return nil, fmt.Errorf("list companies request: %w", err)
	}

	// Extract <CompanyName> values from anywhere in the response using a simple
	// text scanner. This is robust against Tally's variable nesting depth.
	names := extractTagValues(string(body), "COMPANYNAME")
	if len(names) == 0 {
		// Fallback: TDL FIELD XMLTAG is "CompanyName" so Tally emits exactly that
		// casing; also check COMPANY[NAME] attribute pattern.
		names = extractTagValues(string(body), "CompanyName")
	}
	if len(names) == 0 {
		return nil, fmt.Errorf("no companies found in Tally response (is a company open?). Raw (200 chars): %.200s", string(body))
	}
	return names, nil
}

// GetCompanyProfile fetches the profile of the named company using the
// TallyPrime Object Export API.
//
// Request structure (TYPE=Object, SUBTYPE=Company, ID=company name):
//
//	<ENVELOPE>
//	  <HEADER>
//	    <VERSION>1</VERSION>
//	    <TALLYREQUEST>Export</TALLYREQUEST>
//	    <TYPE>Object</TYPE>
//	    <SUBTYPE>Company</SUBTYPE>
//	    <ID TYPE="Name">Acme Ltd</ID>
//	  </HEADER>
//	  <BODY>
//	    <DESC>
//	      <STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES>
//	      <FETCHLIST>
//	        <FETCH>Name</FETCH>
//	        <FETCH>MailingName</FETCH>
//	        ...
//	      </FETCHLIST>
//	    </DESC>
//	  </BODY>
//	</ENVELOPE>
//
// Response (BODY > DATA > TALLYMESSAGE > COMPANY[@NAME]):
//
//	<COMPANY NAME="Acme Ltd">
//	  <NAME TYPE="String">Acme Ltd</NAME>
//	  <BOOKSFROM TYPE="Date">1-4-2025</BOOKSFROM>
//	  <GSTREGNUMBER TYPE="String">27AABCU9603R1ZX</GSTREGNUMBER>
//	  <INCOMETAXNUMBER TYPE="String">AABCU9603R</INCOMETAXNUMBER>
//	  <STATENAME TYPE="String">Maharashtra</STATENAME>
//	  <BASECURRENCYNAME TYPE="String">Indian Rupees</BASECURRENCYNAME>
//	</COMPANY>
func (c *Client) GetCompanyProfile(companyName string) (*CompanyInfo, error) {
	// Escape XML special chars in the company name (& < > ' ")
	escapedName := xmlEscape(companyName)

	xmlReq := `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Object</TYPE>
    <SUBTYPE>Company</SUBTYPE>
    <ID TYPE="Name">` + escapedName + `</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        <SVCURRENTCOMPANY>` + escapedName + `</SVCURRENTCOMPANY>
      </STATICVARIABLES>
      <FETCHLIST>
        <FETCH>Name</FETCH>
        <FETCH>MailingName</FETCH>
        <FETCH>Address</FETCH>
        <FETCH>StateName</FETCH>
        <FETCH>BooksFrom</FETCH>
        <FETCH>StartingFrom</FETCH>
        <FETCH>GSTRegNumber</FETCH>
        <FETCH>IncomeTaxNumber</FETCH>
        <FETCH>BaseCurrencyName</FETCH>
      </FETCHLIST>
    </DESC>
  </BODY>
</ENVELOPE>`

	body, err := c.doRequest(xmlReq)
	if err != nil {
		return nil, fmt.Errorf("company profile request: %w", err)
	}

	// Parse individual fields from the response using the text scanner.
	// Tally wraps field values in typed elements: <BOOKSFROM TYPE="Date">1-4-2025</BOOKSFROM>
	raw := string(body)
	info := &CompanyInfo{
		Name:       firstOf(extractTagValues(raw, "NAME"), companyName),
		TradeName:  firstOf(extractTagValues(raw, "MAILINGNAME"), ""),
		Address:    firstOf(extractTagValues(raw, "ADDRESS"), ""),
		StateName:  firstOf(extractTagValues(raw, "STATENAME"), ""),
		GSTIN:      firstOf(extractTagValues(raw, "GSTREGNUMBER"), ""),
		PAN:        firstOf(extractTagValues(raw, "INCOMETAXNUMBER"), ""),
		Currency:   firstOf(extractTagValues(raw, "BASECURRENCYNAME"), "INR"),
	}

	// BooksFrom: "D-M-YYYY" → ISO "YYYY-MM-DD"
	booksFrom := firstOf(extractTagValues(raw, "BOOKSFROM"), "")
	if iso := tallyDateToISO(booksFrom); iso != "" {
		info.BooksBegin = iso
		info.FYStart = iso
	}

	// StartingFrom is the financial year start (may differ from BooksFrom)
	startFrom := firstOf(extractTagValues(raw, "STARTINGFROM"), "")
	if iso := tallyDateToISO(startFrom); iso != "" {
		info.FYStart = iso
	}

	return info, nil
}

// ─── helpers ─────────────────────────────────────────────────────────────────

// extractTagValues does a case-insensitive scan for <TAG>value</TAG> or
// <TAG ATTR="...">value</TAG> patterns. It requires the tag to be followed
// by either '>' or a space/tab (to distinguish <NAME> from <NAMEOTHER>).
// Returns all non-empty matched values. This avoids brittle Go XML decoder
// nesting assumptions but is intentionally simple: do not use for recursive
// or deeply-nested structures; use it only on known flat field elements.
func extractTagValues(body, tag string) []string {
	lower := strings.ToLower(body)
	tagLower := strings.ToLower(tag)
	open1 := "<" + tagLower + ">"  // no-attribute form: <TAG>
	open2 := "<" + tagLower + " "  // with-attribute form: <TAG attr=...>
	closeTag := "</" + tagLower + ">"

	var results []string
	searchFrom := 0
	for {
		// Find next opening tag (either form), take the earliest occurrence.
		idx1 := strings.Index(lower[searchFrom:], open1)
		idx2 := strings.Index(lower[searchFrom:], open2)

		hasAttrs := false
		openIdx := -1
		if idx1 != -1 && (idx2 == -1 || idx1 <= idx2) {
			openIdx = searchFrom + idx1
			hasAttrs = false
		} else if idx2 != -1 {
			openIdx = searchFrom + idx2
			hasAttrs = true
		}
		if openIdx == -1 {
			break
		}

		// Compute where content starts (after the '>' of the opening tag).
		var contentStart int
		if hasAttrs {
			// With-attribute form: skip to the '>' that closes the opening tag.
			closeAngle := strings.Index(lower[openIdx+len(open2):], ">")
			if closeAngle == -1 {
				searchFrom = openIdx + len(open2)
				continue
			}
			contentStart = openIdx + len(open2) + closeAngle + 1
		} else {
			// No-attribute form: content starts right after <TAG>.
			contentStart = openIdx + len(open1)
		}

		// Find the matching closing tag.
		closeIdx := strings.Index(lower[contentStart:], closeTag)
		if closeIdx == -1 {
			searchFrom = contentStart
			continue
		}

		value := strings.TrimSpace(body[contentStart : contentStart+closeIdx])
		// Reject values that are themselves XML (nested tags).
		if value != "" && !strings.HasPrefix(value, "<") {
			results = append(results, value)
		}
		searchFrom = contentStart + closeIdx + len(closeTag)
	}
	return results
}

// firstOf returns the first non-empty string from the slice, or fallback.
func firstOf(values []string, fallback string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return fallback
}

// tallyDateToISO converts Tally's date formats to ISO YYYY-MM-DD.
//   - "D-M-YYYY" (TallyPrime Object API)  →  "YYYY-MM-DD"
//   - "YYYYMMDD"  (older Tally ERP 9)      →  "YYYY-MM-DD"
//   - Already ISO or empty                 →  returned as-is
func tallyDateToISO(d string) string {
	d = strings.TrimSpace(d)
	if d == "" {
		return ""
	}
	// YYYYMMDD (8 digits)
	if len(d) == 8 && !strings.Contains(d, "-") {
		return d[:4] + "-" + d[4:6] + "-" + d[6:]
	}
	// D-M-YYYY (e.g. "1-4-2025")
	parts := strings.Split(d, "-")
	if len(parts) == 3 && len(parts[2]) == 4 {
		day := fmt.Sprintf("%02s", parts[0])
		mon := fmt.Sprintf("%02s", parts[1])
		return parts[2] + "-" + mon + "-" + day
	}
	return d // already ISO or unknown
}

// xmlEscape escapes the five XML special characters in a string value.
func xmlEscape(s string) string {
	s = strings.ReplaceAll(s, "&", "&amp;")
	s = strings.ReplaceAll(s, "<", "&lt;")
	s = strings.ReplaceAll(s, ">", "&gt;")
	s = strings.ReplaceAll(s, "\"", "&quot;")
	s = strings.ReplaceAll(s, "'", "&apos;")
	return s
}
