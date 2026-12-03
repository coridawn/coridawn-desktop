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
//
//	Header: VERSION=1, TALLYREQUEST=Export, TYPE=Data, ID="List of Companies"
//	Body:   DESC > STATICVARIABLES + TDL (defines a Company Collection that emits <COMPANYNAME>)
//	Response: ENVELOPE > COMPANYNAME.LIST > COMPANYNAME (one element per open company)
//
// For "Company Object" (TYPE=Object, FETCHLIST):
//
//	Header: VERSION=1, TALLYREQUEST=Export, TYPE=Object, SUBTYPE=Company, ID TYPE="Name"="<name>"
//	Body:   DESC > STATICVARIABLES (SVEXPORTFORMAT=$$SysName:XML) + FETCHLIST of field names
//	Response: ENVELOPE > BODY > DATA > TALLYMESSAGE > COMPANY[@NAME] with typed child elements
//
//	Key Company fields:
//	  NAME            - legal name
//	  MAILINGNAME     - trade/mailing name
//	  BOOKSFROM       - books beginning date (format: "D-M-YYYY", e.g. "1-4-2025")
//	  STATENAME       - state name (plain string, e.g. "Maharashtra")
//	  GSTREGNUMBER    - GSTIN / GST registration number
//	  INCOMETAXNUMBER - PAN
//	  BASECURRENCYNAME- currency name (e.g. "INR")
//	  ADDRESS         - registered address (can be multi-line; first line used)
//
// Source: community-confirmed against TallyPrime 5.x XML API, cross-checked with
// https://tdlexpert.com and https://help.tallysolutions.com (accessed 2026-10-27).
package tally

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"
)

var (
	portMutexRegistryMu sync.Mutex
	portMutexRegistry   = make(map[string]*sync.Mutex)
)

// portMutexFor returns a process-wide mutex keyed by normalized Tally host:port (or base URL),
// guaranteeing strict single-flight serialization even across distinct Client instances.
func portMutexFor(baseURL string) *sync.Mutex {
	key := strings.TrimSpace(strings.ToLower(baseURL))
	if u, err := url.Parse(key); err == nil && u.Host != "" {
		host := strings.ToLower(u.Hostname())
		port := u.Port()
		if port == "" {
			if strings.EqualFold(u.Scheme, "https") {
				port = "443"
			} else {
				port = "80"
			}
		}
		if host == "localhost" {
			host = "127.0.0.1"
		}
		key = host + ":" + port
	}

	portMutexRegistryMu.Lock()
	defer portMutexRegistryMu.Unlock()
	m, ok := portMutexRegistry[key]
	if !ok {
		m = &sync.Mutex{}
		portMutexRegistry[key] = m
	}
	return m
}

// MaxResponseBytes caps any single Tally XML HTTP response at 25 MB to prevent OOM.
const MaxResponseBytes = 25 * 1024 * 1024

// ErrResponseTooLarge is returned when a Tally response exceeds MaxResponseBytes.
var ErrResponseTooLarge = errors.New("tally response exceeded 25 MB limit")

// Client talks to a local TallyPrime instance via XML/HTTP.
type Client struct {
	BaseURL       string // e.g. http://localhost:9000
	HTTPClient    *http.Client
	MaxBytes      int64
	ThrottlePause time.Duration
	TraceFn       func(step string, statusCode int, bodyBytes int, recordCount int)
	lastRequestAt time.Time
}

// NewClient creates a Tally client targeting the given base URL with strict
// single-connection transport settings (`DisableKeepAlives: true`, `MaxConnsPerHost: 1`).
func NewClient(baseURL string) *Client {
	return &Client{
		BaseURL: baseURL,
		HTTPClient: &http.Client{
			Timeout: 60 * time.Second,
			Transport: &http.Transport{
				MaxConnsPerHost:     1,
				MaxIdleConnsPerHost: 1,
				DisableKeepAlives:   true,
			},
		},
		MaxBytes:      MaxResponseBytes,
		ThrottlePause: 150 * time.Millisecond,
	}
}

// CompanyInfo contains the key fields from a Tally company object.
type CompanyInfo struct {
	Name            string // legal name
	TradeName       string // mailing/trade name
	Address         string // registered address (first line)
	StateName       string // e.g. "Maharashtra"
	GSTIN           string // GST registration number (may be blank)
	PAN             string // income-tax number (may be blank)
	BooksBegin      string // ISO YYYY-MM-DD (converted from Tally "D-M-YYYY")
	FYStart         string // ISO YYYY-MM-DD (same as BooksBegin in most setups)
	LastVoucherDate string // ISO YYYY-MM-DD (latest voucher date recorded in Tally)
	Currency        string // e.g. "INR" / "Indian Rupees"
}

// doRequest sends an XML request to TallyPrime and returns the raw response body.
// Holds the process-wide port mutex from request start through full body read + close + cooldown.
func (c *Client) doRequest(xmlBody string) ([]byte, error) {
	portMu := portMutexFor(c.BaseURL)
	portMu.Lock()
	defer portMu.Unlock()

	maxBytes := c.MaxBytes
	if maxBytes <= 0 {
		maxBytes = MaxResponseBytes
	}

	stepName := firstOf(extractTagValues(xmlBody, "ID"), "xml_request")
	var lastErr error
	for attempt := 0; attempt < 3; attempt++ {
		if !c.lastRequestAt.IsZero() && c.ThrottlePause > 0 {
			elapsed := time.Since(c.lastRequestAt)
			if elapsed < c.ThrottlePause {
				time.Sleep(c.ThrottlePause - elapsed)
			}
		}

		req, err := http.NewRequest(http.MethodPost, c.BaseURL, bytes.NewBufferString(xmlBody))
		if err != nil {
			return nil, fmt.Errorf("build request: %w", err)
		}
		req.Close = true
		req.Header.Set("Content-Type", "text/xml;charset=utf-8")
		req.ContentLength = int64(len(xmlBody))

		resp, err := c.HTTPClient.Do(req)
		if err != nil {
			c.lastRequestAt = time.Now()
			if c.ThrottlePause > 0 {
				time.Sleep(c.ThrottlePause)
			}
			lastErr = fmt.Errorf("tally http: %w", err)
			if attempt < 2 {
				time.Sleep(time.Duration(250*(1<<attempt)) * time.Millisecond)
				continue
			}
			return nil, lastErr
		}

		limited := io.LimitReader(resp.Body, maxBytes+1)
		body, readErr := io.ReadAll(limited)
		resp.Body.Close()
		c.lastRequestAt = time.Now()
		if c.ThrottlePause > 0 {
			time.Sleep(c.ThrottlePause)
		}

		if readErr != nil {
			lastErr = fmt.Errorf("read body: %w", readErr)
			if attempt < 2 {
				time.Sleep(time.Duration(250*(1<<attempt)) * time.Millisecond)
				continue
			}
			return nil, lastErr
		}
		if int64(len(body)) > maxBytes {
			return nil, fmt.Errorf("%w (%d bytes > %d)", ErrResponseTooLarge, len(body), maxBytes)
		}

		if c.TraceFn != nil {
			c.TraceFn(stepName, resp.StatusCode, len(body), len(extractTagValues(string(body), "GUID")))
		}

		if resp.StatusCode != http.StatusOK {
			lastErr = fmt.Errorf("tally returned HTTP %d: %.300s", resp.StatusCode, string(body))
			if attempt < 2 && resp.StatusCode >= 500 {
				time.Sleep(time.Duration(250*(1<<attempt)) * time.Millisecond)
				continue
			}
			return nil, lastErr
		}

		raw := string(body)

		// TallyPrime returns <RESPONSE> for rejected requests or server errors
		trimmed := strings.TrimSpace(raw)
		if strings.HasPrefix(trimmed, "<RESPONSE>") && !strings.Contains(trimmed, "<DATA>") && !strings.Contains(trimmed, "<CREATED>") {
			lineErrors := extractTagValues(raw, "LINEERROR")
			if len(lineErrors) > 0 {
				return nil, fmt.Errorf("tally error: %s", unescapeXMLText(lineErrors[0]))
			}
			return nil, fmt.Errorf("tally rejected request: %s", trimmed)
		}

		// TallyPrime returns STATUS=0 with a LINEERROR for application-level failures
		if strings.Contains(raw, "<STATUS>0</STATUS>") {
			lineErrors := extractTagValues(raw, "LINEERROR")
			if len(lineErrors) > 0 {
				msg := unescapeXMLText(lineErrors[0])
				lower := strings.ToLower(msg)
				if strings.Contains(lower, "could not find company") || strings.Contains(lower, "could not set 'svcurrentcompany'") {
					return nil, fmt.Errorf(
						"no company is open in TallyPrime (%s) — open the company from the "+
							"TallyPrime company list and run the bridge again; while no company "+
							"is open Tally returns no vouchers and no balances",
						msg,
					)
				}
				return nil, fmt.Errorf("tally error: %s", msg)
			}
			return nil, fmt.Errorf("tally returned STATUS=0 (failure): %.300s", raw)
		}

		return body, nil
	}

	return nil, lastErr
}

// Ping checks that TallyPrime's HTTP server is reachable and responding (lightweight GET, no XML/TDL body).
// Serialized through the shared port mutex so it never overlaps an active Tally XML operation.
func (c *Client) Ping() error {
	portMu := portMutexFor(c.BaseURL)
	portMu.Lock()
	defer portMu.Unlock()

	if !c.lastRequestAt.IsZero() && c.ThrottlePause > 0 {
		elapsed := time.Since(c.lastRequestAt)
		if elapsed < c.ThrottlePause {
			time.Sleep(c.ThrottlePause - elapsed)
		}
	}

	req, err := http.NewRequest(http.MethodGet, c.BaseURL, nil)
	if err != nil {
		return fmt.Errorf("tally ping build request: %w", err)
	}
	req.Close = true
	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		c.lastRequestAt = time.Now()
		if c.ThrottlePause > 0 {
			time.Sleep(c.ThrottlePause)
		}
		return fmt.Errorf("tally connection: %w", err)
	}
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	resp.Body.Close()
	c.lastRequestAt = time.Now()
	if c.ThrottlePause > 0 {
		time.Sleep(c.ThrottlePause)
	}

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("tally returned HTTP %d: %.200s", resp.StatusCode, string(body))
	}
	if !strings.Contains(strings.ToLower(string(body)), "tally") {
		return fmt.Errorf("unexpected response from port: %.200s", string(body))
	}
	return nil
}

// ListCompanies returns the names of companies currently open in TallyPrime.
//
// TallyPrime only exposes companies that are loaded; the user must open them first.
// The request uses TYPE=Collection with an inline TDL block to query Tally's
// internal Company Collection and emit the names.
func (c *Client) ListCompanies() ([]string, error) {
	const xml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ISP_Companies</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ISP_Companies" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <TYPE>Company</TYPE>
            <FETCH>NAME, GUID, STARTINGFROM, BOOKSFROM, LASTVOUCHERDATE</FETCH>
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

	// Extract company names. TallyPrime returns:
	// <COLLECTION><COMPANY NAME="..."><NAME TYPE="String">Company Name</NAME></COMPANY></COLLECTION>
	// We extract <NAME> values, falling back to <COMPANYNAME>.
	rawNames := extractTagValues(string(body), "NAME")
	if len(rawNames) == 0 {
		rawNames = extractTagValues(string(body), "COMPANYNAME")
	}

	// Deduplicate and filter out empty / system names
	seen := make(map[string]bool)
	var names []string
	for _, n := range rawNames {
		n = strings.TrimSpace(n)
		if n != "" && !seen[n] {
			seen[n] = true
			names = append(names, n)
		}
	}

	if len(names) == 0 {
		return nil, fmt.Errorf("no companies found in Tally response (is a company open in TallyPrime?). Raw: %.200s", string(body))
	}
	return names, nil
}

// GetCompanyProfile fetches the profile of the named company using the
// TallyPrime Object Export API.
//
// In TallyPrime, GSTIN and PAN are often stored in the company's Tax Unit
// object rather than directly on the root Company object. If GSTIN is missing
// from the Company object response, this function automatically falls back
// to querying the Tax Unit collection for the company.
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
        <FETCH>LastVoucherDate</FETCH>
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

	raw := string(body)

	// Combine multi-line address elements if present
	addrList := extractTagValues(raw, "ADDRESS")
	fullAddress := strings.Join(addrList, ", ")

	info := &CompanyInfo{
		Name:      firstOf(extractTagValues(raw, "NAME"), companyName),
		TradeName: firstOf(extractTagValues(raw, "MAILINGNAME"), ""),
		Address:   fullAddress,
		StateName: firstOf(extractTagValues(raw, "STATENAME"), ""),
		GSTIN:     firstOf(extractTagValues(raw, "GSTREGNUMBER"), ""),
		PAN:       firstOf(extractTagValues(raw, "INCOMETAXNUMBER"), ""),
		Currency:  firstOf(extractTagValues(raw, "BASECURRENCYNAME"), "INR"),
	}

	// BooksFrom: "20260401" or "1-4-2025" → ISO "YYYY-MM-DD"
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

	// LastVoucherDate captures the latest posted voucher in the company (supports future-dated entries too)
	lastVchDate := firstOf(extractTagValues(raw, "LASTVOUCHERDATE"), "")
	if iso := tallyDateToISO(lastVchDate); iso != "" {
		info.LastVoucherDate = iso
	}

	// If GSTIN is not on the Company object, query the Tax Unit collection
	if info.GSTIN == "" {
		if taxGstin := c.getGSTINFromTaxUnit(companyName); taxGstin != "" {
			info.GSTIN = taxGstin
			if info.PAN == "" && len(taxGstin) >= 12 {
				info.PAN = taxGstin[2:12]
			}
		}
	}

	return info, nil
}

// getGSTINFromTaxUnit queries TallyPrime's Tax Unit collection to retrieve
// the GSTIN when it is not bound directly on the Company object.
func (c *Client) getGSTINFromTaxUnit(companyName string) string {
	escapedName := xmlEscape(companyName)
	xmlReq := `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>TaxUnitCollection</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        <SVCURRENTCOMPANY>` + escapedName + `</SVCURRENTCOMPANY>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="TaxUnitCollection" ISINITIALIZE="No">
            <TYPE>TaxUnit</TYPE>
            <FETCH>Name, GSTRegNumber, GSTIN</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`

	body, err := c.doRequest(xmlReq)
	if err != nil {
		return ""
	}

	gstList := append(
		extractTagValues(string(body), "GSTREGNUMBER"),
		extractTagValues(string(body), "GSTIN")...,
	)
	for _, g := range gstList {
		g = strings.TrimSpace(g)
		if len(g) == 15 {
			return g
		}
	}
	return ""
}

// ─── collection export (raw XML) ─────────────────────────────────────────────

// CollectionExport names one Tally report that the importer understands.
//
// Report names are TallyPrime's own report names from Display More Reports and
// the Export Data dialog; see https://help.tallysolutions.com/export-data-in-tally/.
type CollectionExport struct {
	// Entity is the hint sent to the cloud so it picks the right mapper.
	Entity string
	// Report is the Tally definition name used as <ID>.
	Report string
	// Type is the Tally <TYPE>: "Collection" for masters, "Data" for reports
	// such as the Day Book. See the official TallyHelp "Sample XML" page
	// (https://help.tallysolutions.com/sample-xml/, accessed 2026-10-28).
	Type string
	// TDLType, when set, makes the request define its own collection instead of
	// relying on a built-in one (TallyPrime dropped some ERP 9 defaults, e.g.
	// "List of Units"). It is the Tally object type: Unit, Ledger, Group, …
	TDLType string
	// Fetch lists the fields to pull for a self-defined collection. Empty means
	// Tally's default field set for that object type.
	Fetch []string
}

// MasterCollections is exported in this order: parents before children.
// Order matters because the importer resolves parent groups, units and
// stock groups by name as it commits each collection.
//
// Every entry except the group list defines its own collection through inline
// TDL. TallyPrime no longer ships every Tally.ERP 9 default collection
// ("Collection:List of Units Could not find description!"), and each rejected
// request opens a modal dialog that blocks all further HTTP. "List of Groups" is
// kept because it is verified live (57 KB of real groups, 2026-10-28).
//
// Every self-defined collection MUST list its FETCH fields. A collection with no
// FETCH still enumerates objects, but Tally emits them as a bare
// `<LEDGER NAME="…"> </LEDGER>` with no PARENT, no OPENINGBALANCE and no GUID.
// That silently imported every live ledger with zero opening balance
// (verified live, 2026-10-29). TestEveryCollectionFetchesFields guards this.
var MasterCollections = []CollectionExport{
	{
		Entity:  "account_group",
		Report:  "ISP_Groups",
		Type:    "Collection",
		TDLType: "Group",
		Fetch: []string{
			"NAME", "PARENT", "GUID", "ALTERID", "ALIAS", "DESCRIPTION",
			"ISSUBLEDGER", "ISREVENUE", "AFFECTSGROSSPROFIT",
		},
	},
	{
		Entity:  "unit",
		Report:  "Indisoftpro Units",
		Type:    "Collection",
		TDLType: "Unit",
		Fetch: []string{
			"NAME", "ORIGINALNAME", "ISSIMPLEUNIT", "DECIMALPLACES",
			"BASEUNITS", "ADDITIONALUNITS", "CONVERSION", "GUID", "ALTERID",
		},
	},
	{
		Entity:  "currency",
		Report:  "Indisoftpro Currencies",
		Type:    "Collection",
		TDLType: "Currency",
		Fetch:   []string{"NAME", "SYMBOL", "FORMALNAME", "DECIMALPLACES", "GUID"},
	},
	{
		Entity:  "stock_group",
		Report:  "Indisoftpro Stock Groups",
		Type:    "Collection",
		TDLType: "StockGroup",
		Fetch: []string{
			"NAME", "PARENT", "GUID", "ALTERID", "ALIAS", "DESCRIPTION",
			"SHOULDQUANTITIESBEADDED", "COSTINGMETHOD", "VALUATIONMETHOD",
			"HSNDETAILS.LIST", "GSTDETAILS.LIST", "RATEDETAILS.LIST",
		},
	},
	{
		Entity:  "stock_category",
		Report:  "Indisoftpro Stock Categories",
		Type:    "Collection",
		TDLType: "StockCategory",
		Fetch:   []string{"NAME", "PARENT", "GUID", "ALIAS", "DESCRIPTION"},
	},
	{
		Entity:  "godown",
		Report:  "Indisoftpro Godowns",
		Type:    "Collection",
		TDLType: "Godown",
		Fetch:   []string{"NAME", "PARENT", "GUID", "ALIAS", "DESCRIPTION"},
	},
	{
		Entity:  "cost_centre",
		Report:  "Indisoftpro Cost Centres",
		Type:    "Collection",
		TDLType: "CostCentre",
		Fetch:   []string{"NAME", "PARENT", "GUID", "ALIAS", "CATEGORY"},
	},
	{
		Entity:  "voucher_type",
		Report:  "Indisoftpro Voucher Types",
		Type:    "Collection",
		TDLType: "VoucherType",
		Fetch: []string{
			"NAME", "PARENT", "GUID", "VCHPREFIX", "VCHSUFFIX",
			"VCHSTARTINGNUMBER", "VCHNUMBERINGPADDING", "ISINACTIVE",
		},
	},
	{
		Entity:  "account",
		Report:  "Indisoftpro Ledgers",
		Type:    "Collection",
		TDLType: "Ledger",
		// Verified live on TallyPrime 2026-10-29: this exact list returns
		// GUID/PARENT/OPENINGBALANCE/CLOSINGBALANCE for all 711 ledgers in the
		// demo company without a TDL error dialog.
		Fetch: []string{
			"NAME", "PARENT", "GUID", "ALTERID", "ALIAS", "DESCRIPTION",
			"OPENINGBALANCE", "CLOSINGBALANCE", "ISBILLWISEON",
			"PARTYGSTIN", "GSTREGISTRATIONTYPE", "LEDSTATENAME", "INCOMETAXNUMBER",
			"EMAIL", "LEDGERPHONE", "CREDITLIMIT", "CREDITPERIOD", "GSTAPPLICABLE",
			"BILLALLOCATIONS.LIST", "ADDRESS.LIST", "BANKDETAILS.LIST",
			"LEDGERGSTREGDETAILS.LIST", "GSTDETAILS.LIST",
		},
	},
	{
		Entity:  "stock_item",
		Report:  "Indisoftpro Stock Items",
		Type:    "Collection",
		TDLType: "StockItem",
		Fetch: []string{
			"NAME", "PARENT", "CATEGORY", "GUID", "ALTERID", "ALIAS", "DESCRIPTION",
			"BASEUNITS", "ADDITIONALUNITS", "DENOMINATOR", "ALTCONVERSION", "CONVERSION",
			"OPENINGBALANCE", "OPENINGRATE", "OPENINGVALUE",
			"CLOSINGBALANCE", "CLOSINGVALUE",
			"GSTAPPLICABLE", "GSTTYPEOFSUPPLY", "GSTSUPPLYTYPE",
			"HSNCODE", "HSNDESCRIPTION", "HSNDETAILS.LIST",
			"COSTINGMETHOD", "VALUATIONMETHOD",
			"MRP", "REORDERBASE", "REORDERLEVEL", "MINIMUMORDERBASE", "MINIMUMORDERQTY",
			"ISBATCHWISEON", "ISSERIALNUMBERWISE", "STANDARDCOST", "STANDARDSELLINGPRICE",
			"GSTDETAILS.LIST", "RATEDETAILS.LIST", "BATCHALLOCATIONS.LIST",
		},
	},
}

// collectionTDL renders the inline TDL that defines a collection of one object
// type. TallyPrime no longer ships every Tally.ERP 9 default collection (for
// example "List of Units" answers "Collection:List of Units Could not find
// description!"), so the request defines its own collection instead of guessing
// a built-in name. The pattern is the same one verified live for the company
// list: <COLLECTION NAME="…"><TYPE>Company</TYPE><FETCH>NAME</FETCH></COLLECTION>
// (official TallyHelp "Sample XML", accessed 2026-10-28).
func collectionTDL(name, tdlType string, fetch []string) string {
	var b strings.Builder
	b.WriteString("      <TDL>\n        <TDLMESSAGE>\n")
	b.WriteString(`          <COLLECTION NAME="` + xmlEscape(name) + `" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">` + "\n")
	b.WriteString("            <TYPE>" + xmlEscape(tdlType) + "</TYPE>\n")
	for _, field := range fetch {
		b.WriteString("            <FETCH>" + xmlEscape(field) + "</FETCH>\n")
	}
	b.WriteString("          </COLLECTION>\n        </TDLMESSAGE>\n      </TDL>\n")
	return b.String()
}

// exportEnvelope builds the export envelope documented for TallyPrime:
//
//	HEADER: VERSION, TALLYREQUEST=Export, TYPE=<Collection|Data>, ID=<definition>
//	BODY:   DESC > STATICVARIABLES (SVEXPORTFORMAT, SVCURRENTCOMPANY, dates…)
//	        plus an optional inline TDL that defines the collection
//
// TallyPrime rejects the Tally.ERP 9 EXPORTDATA/REQUESTDESC/REPORTNAME envelope
// with "Unknown Request" (verified live against TallyPrime 5.x, 2026-10-28).
func exportEnvelope(companyName, report, reportType, tdlBlock string, extraVariables map[string]string) string {
	keys := make([]string, 0, len(extraVariables))
	for key := range extraVariables {
		keys = append(keys, key)
	}
	sort.Strings(keys)

	var vars strings.Builder
	for _, key := range keys {
		// Tally needs TYPE="Date" on date variables; without it the value is
		// treated as text and period-aggregated fields (opening balance,
		// closing balance, the Day Book window) silently evaluate empty.
		// Verified live 2026-10-29.
		if strings.HasSuffix(key, "DATE") {
			vars.WriteString("        <" + key + ` TYPE="Date">` + xmlEscape(extraVariables[key]) + "</" + key + ">\n")
			continue
		}
		vars.WriteString("        <" + key + ">" + xmlEscape(extraVariables[key]) + "</" + key + ">\n")
	}
	if reportType == "" {
		reportType = "Collection"
	}
	return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>` + reportType + `</TYPE>
    <ID>` + xmlEscape(report) + `</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        <SVCURRENTCOMPANY>` + xmlEscape(companyName) + `</SVCURRENTCOMPANY>
` + vars.String() + `      </STATICVARIABLES>
` + tdlBlock + `    </DESC>
  </BODY>
</ENVELOPE>`
}

// ExportCollection returns the raw XML for one master collection.
// The bytes are uploaded verbatim; the cloud parses them with the same parser
// that reads a manually exported XML file.
func (c *Client) ExportCollection(companyName string, collection CollectionExport) ([]byte, error) {
	tdl := ""
	if collection.TDLType != "" {
		tdl = collectionTDL(collection.Report, collection.TDLType, collection.Fetch)
	}
	body, err := c.doRequest(exportEnvelope(companyName, collection.Report, collection.Type, tdl, nil))
	if err != nil {
		return nil, fmt.Errorf("export %s: %w", collection.Report, err)
	}
	return body, nil
}

// CollectionByEntity returns the MasterCollections definition matching entity.
func CollectionByEntity(entity string) (CollectionExport, bool) {
	for _, col := range MasterCollections {
		if col.Entity == entity {
			return col, true
		}
	}
	return CollectionExport{}, false
}

// voucherCollectionName is the name of the voucher collection defined by each
// request. It is not a Tally built-in, so it cannot drift between versions.
const voucherCollectionName = "Indisoftpro Vouchers"

// voucherFetch lists the voucher fields the importer reads. A collection with no
// FETCH returns no voucher rows at all (verified live, 2026-10-29), so the field
// list is mandatory rather than an optimisation.
// ALLLEDGERENTRIES.LIST holds the complete consolidated accounting view (including
// item-allocated Sales/Purchase lines); omit LEDGERENTRIES.LIST to avoid duplicate
// party/tax payloads on Invoice-mode vouchers.
var voucherFetch = []string{
	"DATE", "GUID", "REMOTEID", "ALTERID", "VOUCHERTYPENAME", "VOUCHERNUMBER", "VOUCHERSUBTYPE",
	"REFERENCE", "REFERENCEDATE", "NARRATION", "PARTYLEDGERNAME", "PARTYGSTIN",
	"PLACEOFSUPPLY", "ISINVOICE", "ISCANCELLED", "ISOPTIONAL", "ISPOSTDATED",
	"EFFECTIVEDATE",
	"ALLLEDGERENTRIES.LIST", "ALLINVENTORYENTRIES.LIST",
	"INVENTORYENTRIESIN.LIST", "INVENTORYENTRIESOUT.LIST",
	"BILLALLOCATIONS.LIST", "BATCHALLOCATIONS.LIST", "CATEGORYALLOCATIONS.LIST",
	"COSTCENTREALLOCATIONS.LIST", "HSNDETAILS.LIST", "GST.LIST", "GSTDETAILS.LIST",
	"STATEWISEDETAILS.LIST", "RATEDETAILS.LIST",
}

// voucherTDL defines the voucher collection. It deliberately has no TDL filter:
// a `SYSTEM TYPE="Formulae"` filter comparing $Date with $$Date:"1-Apr-2026"
// silently matched nothing on TallyPrime 5.x, while the same period expressed
// through SVFROMDATE/SVTODATE returns the voucher (verified live, 2026-10-29).
// The period is applied by the typed static variables instead, and the bridge
// still asks for one calendar month at a time.
func voucherTDL() string {
	var fetch strings.Builder
	for _, field := range voucherFetch {
		fetch.WriteString("            <FETCH>" + xmlEscape(field) + "</FETCH>\n")
	}

	return `      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="` + voucherCollectionName + `" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <TYPE>Voucher</TYPE>
` + fetch.String() + `          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
`
}

// ExportVouchers returns the raw XML for every voucher in the period. Dates are
// Tally's YYYYMMDD form. Tally only honours the period through the typed
// SVFROMDATE/SVTODATE variables, so they carry the month slice.
func (c *Client) ExportVouchers(companyName, fromYYYYMMDD, toYYYYMMDD string) ([]byte, error) {
	body, err := c.doRequest(exportEnvelope(companyName, voucherCollectionName, "Collection", voucherTDL(), map[string]string{
		"SVFROMDATE": fromYYYYMMDD,
		"SVTODATE":   toYYYYMMDD,
	}))
	if err != nil {
		return nil, fmt.Errorf("export vouchers %s..%s: %w", fromYYYYMMDD, toYYYYMMDD, err)
	}
	return body, nil
}

// ExportVouchersAdaptive exports vouchers for [fromYYYYMMDD, toYYYYMMDD], automatically
// splitting the period in half down to 1-day slices if a chunk exceeds MaxBytes.
func (c *Client) ExportVouchersAdaptive(companyName, fromYYYYMMDD, toYYYYMMDD string) ([][]byte, error) {
	body, err := c.ExportVouchers(companyName, fromYYYYMMDD, toYYYYMMDD)
	if err == nil {
		return [][]byte{body}, nil
	}
	if !errors.Is(err, ErrResponseTooLarge) || fromYYYYMMDD == toYYYYMMDD {
		return nil, err
	}

	start, err1 := time.Parse("20060102", fromYYYYMMDD)
	end, err2 := time.Parse("20060102", toYYYYMMDD)
	if err1 != nil || err2 != nil || !end.After(start) {
		return nil, err
	}
	mid := start.Add(end.Sub(start) / 2)
	midStr := mid.Format("20060102")
	nextDayStr := mid.AddDate(0, 0, 1).Format("20060102")

	left, err := c.ExportVouchersAdaptive(companyName, fromYYYYMMDD, midStr)
	if err != nil {
		return nil, err
	}
	right, err := c.ExportVouchersAdaptive(companyName, nextDayStr, toYYYYMMDD)
	if err != nil {
		return nil, err
	}
	return append(left, right...), nil
}

// MonthsBetween splits [from, to] (ISO YYYY-MM-DD) into inclusive calendar
// months as Tally YYYYMMDD pairs. Monthly chunks keep a large Day Book export
// inside the bridge's memory and make an interrupted upload resumable.
func MonthsBetween(fromISO, toISO string) ([][2]string, error) {
	from, err := time.Parse("2006-01-02", fromISO)
	if err != nil {
		return nil, fmt.Errorf("books-from date %q: %w", fromISO, err)
	}
	to, err := time.Parse("2006-01-02", toISO)
	if err != nil {
		return nil, fmt.Errorf("today date %q: %w", toISO, err)
	}
	if to.Before(from) {
		return nil, fmt.Errorf("books-from %s is after %s", fromISO, toISO)
	}

	var months [][2]string
	cursor := time.Date(from.Year(), from.Month(), 1, 0, 0, 0, 0, time.UTC)
	for !cursor.After(to) {
		chunkEnd := time.Date(cursor.Year(), cursor.Month()+1, 0, 0, 0, 0, 0, time.UTC)
		if chunkEnd.After(to) {
			chunkEnd = to
		}
		months = append(months, [2]string{
			cursor.Format("20060102"),
			chunkEnd.Format("20060102"),
		})
		cursor = time.Date(cursor.Year(), cursor.Month()+1, 1, 0, 0, 0, 0, time.UTC)
	}
	return months, nil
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
	open1 := "<" + tagLower + ">" // no-attribute form: <TAG>
	open2 := "<" + tagLower + " " // with-attribute form: <TAG attr=...>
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

// unescapeXMLText reverses the five predefined XML entities so Tally's LINEERROR
// text reads normally in logs and errors (Tally escapes apostrophes in company
// names: "Could not set &apos;SVCurrentCompany&apos; to &apos;Acme&apos;").
func unescapeXMLText(s string) string {
	s = strings.ReplaceAll(s, "&lt;", "<")
	s = strings.ReplaceAll(s, "&gt;", ">")
	s = strings.ReplaceAll(s, "&quot;", "\"")
	s = strings.ReplaceAll(s, "&apos;", "'")
	s = strings.ReplaceAll(s, "&#39;", "'")
	s = strings.ReplaceAll(s, "&amp;", "&")
	return s
}
