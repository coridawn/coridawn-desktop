// Package simulator provides an in-process HTTP XML/TDL mock of TallyPrime 5.x
// with stateful AlterID tracking, outbound Create/Alter/Cancel support, and fault injection.
package simulator

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"unicode/utf16"
)

// FaultConfig injects realistic TallyPrime failure modes during tests.
type FaultConfig struct {
	Closed              bool // Returns STATUS=0 / LINEERROR "Could not set 'SVCURRENTCOMPANY'"
	DropAfterRequests   int  // If > 0, closes TCP connection after N POST requests
	LargeMultiDayBytes  int  // If > 0, pads multi-day voucher responses to exceed this size
	UTF16LE             bool // Encodes XML responses as UTF-16 LE with BOM
	IncludeCMPINFONoise bool // Includes <DESC><CMPINFO><VOUCHER>0</VOUCHER></CMPINFO></DESC>
	IgnoreAlterIDFilter bool // Simulates broken $ALTERID filter returning all rows
}

// Server is a stateful TallyPrime XML/HTTP simulator.
type Server struct {
	mu           sync.Mutex
	Companies    []CompanyRecord
	Masters      []MasterRecord
	Vouchers     []VoucherRecord
	Faults       FaultConfig
	NextAlterID  int64
	NextMasterID int64
	PostRequests int
	HTTP         *httptest.Server
}

// NewServer starts a simulator listening on an ephemeral localhost port.
func NewServer(opts ...func(*Server)) *Server {
	s := &Server{
		Companies:    []CompanyRecord{SyntheticCompanyAlpha},
		Masters:      DefaultSyntheticMasters(),
		Vouchers:     DefaultSyntheticVouchers(),
		NextAlterID:  1000,
		NextMasterID: 1000,
	}
	for _, opt := range opts {
		opt(s)
	}
	s.HTTP = httptest.NewServer(http.HandlerFunc(s.handleHTTP))
	return s
}

// URL returns the simulator's base HTTP URL.
func (s *Server) URL() string { return s.HTTP.URL }

// Close shuts down the simulator HTTP server.
func (s *Server) Close() { s.HTTP.Close() }

// BumpMasterAlter updates an existing master's AlterID (simulating an edit in Tally).
func (s *Server) BumpMasterAlter(guid string) int64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.NextAlterID++
	for i := range s.Masters {
		if s.Masters[i].GUID == guid {
			s.Masters[i].AlterID = s.NextAlterID
			return s.NextAlterID
		}
	}
	return 0
}

// AddVoucher appends a synthetic voucher with the next monotonic AlterID/MasterID.
func (s *Server) AddVoucher(v VoucherRecord) VoucherRecord {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.NextAlterID++
	s.NextMasterID++
	if v.GUID == "" {
		v.GUID = fmt.Sprintf("sim-v-%d", s.NextMasterID)
	}
	v.MasterID = s.NextMasterID
	v.AlterID = s.NextAlterID
	s.Vouchers = append(s.Vouchers, v)
	return v
}

func (s *Server) handleHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("<RESPONSE>TallyPrime Server is Running</RESPONSE>"))
		return
	}
	rawBytes, _ := io.ReadAll(r.Body)
	req := string(rawBytes)

	s.mu.Lock()
	s.PostRequests++
	if s.Faults.DropAfterRequests > 0 && s.PostRequests > s.Faults.DropAfterRequests {
		s.mu.Unlock()
		if hj, ok := w.(http.Hijacker); ok {
			if conn, _, err := hj.Hijack(); err == nil {
				_ = conn.Close()
				return
			}
		}
		http.Error(w, "simulated drop", http.StatusServiceUnavailable)
		return
	}
	faults := s.Faults
	s.mu.Unlock()

	if faults.Closed {
		s.writeXML(w, `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>0</STATUS></HEADER><BODY><DATA><LINEERROR>Could not set &apos;SVCURRENTCOMPANY&apos; to &apos;Unknown&apos;</LINEERROR></DATA></BODY></ENVELOPE>`, faults.UTF16LE)
		return
	}

	if strings.Contains(req, "<TALLYREQUEST>Import</TALLYREQUEST>") {
		resp := s.handleImport(req)
		s.writeXML(w, resp, faults.UTF16LE)
		return
	}

	resp := s.handleExport(req, faults)
	s.writeXML(w, resp, faults.UTF16LE)
}

func (s *Server) writeXML(w http.ResponseWriter, xmlStr string, asUTF16 bool) {
	w.Header().Set("Content-Type", "text/xml;charset=utf-8")
	w.WriteHeader(http.StatusOK)
	if !asUTF16 {
		_, _ = w.Write([]byte(xmlStr))
		return
	}
	runes := []rune(xmlStr)
	u16 := utf16.Encode(runes)
	buf := make([]byte, 2+len(u16)*2)
	buf[0] = 0xFF
	buf[1] = 0xFE
	for i, v := range u16 {
		buf[2+i*2] = byte(v)
		buf[2+i*2+1] = byte(v >> 8)
	}
	_, _ = w.Write(buf)
}

func (s *Server) handleExport(req string, faults FaultConfig) string {
	s.mu.Lock()
	defer s.mu.Unlock()

	reqCompany := extractFirst(req, "SVCURRENTCOMPANY")
	if reqCompany != "" && !s.hasCompany(reqCompany) {
		return `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>0</STATUS></HEADER><BODY><DATA><LINEERROR>Could not find company &apos;` + xmlEsc(reqCompany) + `&apos;</LINEERROR></DATA></BODY></ENVELOPE>`
	}

	if strings.Contains(req, "<TYPE>Object</TYPE>") && strings.Contains(req, "<SUBTYPE>Company</SUBTYPE>") {
		co := s.findCompany(reqCompany)
		gstTag := ""
		if !co.UseTaxUnit && co.GSTIN != "" {
			gstTag = `<GSTREGNUMBER TYPE="String">` + xmlEsc(co.GSTIN) + `</GSTREGNUMBER>`
		}
		return `<ENVELOPE><BODY><DATA><TALLYMESSAGE><COMPANY NAME="` + xmlEsc(co.Name) + `">` +
			`<NAME TYPE="String">` + xmlEsc(co.Name) + `</NAME>` +
			`<MAILINGNAME TYPE="String">` + xmlEsc(co.TradeName) + `</MAILINGNAME>` +
			`<ADDRESS TYPE="String">` + xmlEsc(co.Address) + `</ADDRESS>` +
			`<STATENAME TYPE="String">` + xmlEsc(co.StateName) + `</STATENAME>` +
			`<BOOKSFROM TYPE="Date">` + xmlEsc(co.BooksFrom) + `</BOOKSFROM>` +
			`<STARTINGFROM TYPE="Date">` + xmlEsc(co.StartFrom) + `</STARTINGFROM>` +
			`<LASTVOUCHERDATE TYPE="Date">` + xmlEsc(co.LastVoucherDate) + `</LASTVOUCHERDATE>` +
			gstTag +
			`<INCOMETAXNUMBER TYPE="String">` + xmlEsc(co.PAN) + `</INCOMETAXNUMBER>` +
			`<BASECURRENCYNAME TYPE="String">` + xmlEsc(co.Currency) + `</BASECURRENCYNAME>` +
			`</COMPANY></TALLYMESSAGE></DATA></BODY></ENVELOPE>`
	}

	tdlType := extractFirst(req, "TYPE")
	// Check inner collection <TYPE> inside <TDL>
	if idx := strings.Index(req, "<TDL>"); idx >= 0 {
		if inner := extractFirst(req[idx:], "TYPE"); inner != "" {
			tdlType = inner
		}
	}

	if tdlType == "Company" {
		var b strings.Builder
		b.WriteString(`<ENVELOPE><BODY><DATA><COLLECTION>`)
		for _, c := range s.Companies {
			b.WriteString(`<COMPANY NAME="` + xmlEsc(c.Name) + `"><NAME TYPE="String">` + xmlEsc(c.Name) + `</NAME><GUID>` + xmlEsc(c.GUID) + `</GUID><STARTINGFROM TYPE="Date">` + xmlEsc(c.StartFrom) + `</STARTINGFROM><BOOKSFROM TYPE="Date">` + xmlEsc(c.BooksFrom) + `</BOOKSFROM></COMPANY>`)
		}
		b.WriteString(`</COLLECTION></DATA></BODY></ENVELOPE>`)
		return b.String()
	}

	if tdlType == "TaxUnit" {
		co := s.findCompany(reqCompany)
		return `<ENVELOPE><BODY><DATA><COLLECTION><TAXUNIT NAME="Default Tax Unit"><NAME TYPE="String">Default Tax Unit</NAME><GSTIN TYPE="String">` + xmlEsc(co.GSTIN) + `</GSTIN></TAXUNIT></COLLECTION></DATA></BODY></ENVELOPE>`
	}

	alterMin := int64(-1)
	if !faults.IgnoreAlterIDFilter {
		alterMin = parseEntityEscapedAlterFilter(req)
	}

	cmpInfo := ""
	if faults.IncludeCMPINFONoise {
		cmpInfo = `<DESC><CMPINFO><VOUCHER>0</VOUCHER><LEDGER>0</LEDGER></CMPINFO></DESC>`
	}

	if tdlType == "Voucher" {
		fromDate := extractFirst(req, "SVFROMDATE")
		toDate := extractFirst(req, "SVTODATE")
		var rows strings.Builder
		for _, v := range s.Vouchers {
			if alterMin >= 0 && v.AlterID <= alterMin {
				continue
			}
			if fromDate != "" && v.Date < fromDate {
				continue
			}
			if toDate != "" && v.Date > toDate {
				continue
			}
			rows.WriteString(renderVoucherXML(v))
		}
		if faults.LargeMultiDayBytes > 0 && fromDate != "" && toDate != "" && fromDate != toDate {
			pad := strings.Repeat("<!--pad-->", faults.LargeMultiDayBytes/10+1)
			rows.WriteString(pad)
		}
		return `<ENVELOPE><BODY>` + cmpInfo + `<DATA><COLLECTION>` + rows.String() + `</COLLECTION></DATA></BODY></ENVELOPE>`
	}

	// Master collections
	tag := strings.ToUpper(tdlType)
	var rows strings.Builder
	for _, m := range s.Masters {
		if m.Entity != tdlType {
			continue
		}
		if alterMin >= 0 && m.AlterID <= alterMin {
			continue
		}
		rows.WriteString(`<` + tag + ` NAME="` + xmlEsc(m.Name) + `" RESERVEDNAME="">` +
			`<NAME TYPE="String">` + xmlEsc(m.Name) + `</NAME>` +
			`<GUID>` + xmlEsc(m.GUID) + `</GUID>` +
			`<MASTERID>` + strconv.FormatInt(m.MasterID, 10) + `</MASTERID>` +
			`<ALTERID>` + strconv.FormatInt(m.AlterID, 10) + `</ALTERID>`)
		if m.Parent != "" {
			rows.WriteString(`<PARENT TYPE="String">` + m.Parent + `</PARENT>`)
		}
		rows.WriteString(m.ExtraFields + `</` + tag + `>`)
	}
	return `<ENVELOPE><BODY>` + cmpInfo + `<DATA><COLLECTION>` + rows.String() + `</COLLECTION></DATA></BODY></ENVELOPE>`
}

func (s *Server) handleImport(req string) string {
	s.mu.Lock()
	defer s.mu.Unlock()

	created, altered := 0, 0
	// Support VOUCHER Create / Alter / Cancel
	reVch := regexp.MustCompile(`(?is)<VOUCHER\b([^>]*)>([\s\S]*?)</VOUCHER>`)
	for _, match := range reVch.FindAllStringSubmatch(req, -1) {
		attrs := match[1]
		body := match[2]
		action := extractAttr(attrs, "ACTION")
		guid := extractFirst(body, "GUID")
		remoteID := extractFirst(body, "REMOTEID")
		vType := extractFirst(body, "VOUCHERTYPENAME")
		if vType == "" {
			vType = extractAttr(attrs, "VCHTYPE")
		}
		vNum := extractFirst(body, "VOUCHERNUMBER")
		vDate := extractFirst(body, "DATE")
		narr := extractFirst(body, "NARRATION")

		if strings.EqualFold(action, "Cancel") {
			for i := range s.Vouchers {
				if (guid != "" && s.Vouchers[i].GUID == guid) || (remoteID != "" && s.Vouchers[i].RemoteID == remoteID) {
					s.NextAlterID++
					s.Vouchers[i].IsCancelled = true
					s.Vouchers[i].AlterID = s.NextAlterID
					altered++
				}
			}
			continue
		}
		if strings.EqualFold(action, "Alter") {
			for i := range s.Vouchers {
				if (guid != "" && s.Vouchers[i].GUID == guid) || (remoteID != "" && s.Vouchers[i].RemoteID == remoteID) {
					s.NextAlterID++
					if narr != "" {
						s.Vouchers[i].Narration = narr
					}
					if vNum != "" {
						s.Vouchers[i].Number = vNum
					}
					s.Vouchers[i].AlterID = s.NextAlterID
					altered++
				}
			}
			continue
		}
		s.NextAlterID++
		s.NextMasterID++
		if guid == "" {
			guid = fmt.Sprintf("sim-imp-v-%d", s.NextMasterID)
		}
		s.Vouchers = append(s.Vouchers, VoucherRecord{
			GUID:      guid,
			MasterID:  s.NextMasterID,
			AlterID:   s.NextAlterID,
			Date:      vDate,
			TypeName:  vType,
			Number:    vNum,
			RemoteID:  remoteID,
			Narration: narr,
		})
		created++
	}
	return fmt.Sprintf(`<RESPONSE><CREATED>%d</CREATED><ALTERED>%d</ALTERED><DELETED>0</DELETED><EXCEPTIONS>0</EXCEPTIONS><ERRORS>0</ERRORS></RESPONSE>`, created, altered)
}

func (s *Server) hasCompany(name string) bool {
	for _, c := range s.Companies {
		if strings.EqualFold(strings.TrimSpace(c.Name), strings.TrimSpace(name)) {
			return true
		}
	}
	return false
}

func (s *Server) findCompany(name string) CompanyRecord {
	for _, c := range s.Companies {
		if strings.EqualFold(strings.TrimSpace(c.Name), strings.TrimSpace(name)) {
			return c
		}
	}
	return s.Companies[0]
}

// parseEntityEscapedAlterFilter parses ONLY entity-escaped `$ALTERID &gt; N`
// (ignoring raw `>` inside CDATA, matching live TallyPrime behaviour verified in B0b).
func parseEntityEscapedAlterFilter(req string) int64 {
	if strings.Contains(req, "<![CDATA[") {
		return -1
	}
	re := regexp.MustCompile(`\$ALTERID\s*&gt;\s*(\d+)`)
	m := re.FindStringSubmatch(req)
	if len(m) != 2 {
		return -1
	}
	n, err := strconv.ParseInt(m[1], 10, 64)
	if err != nil {
		return -1
	}
	return n
}

func renderVoucherXML(v VoucherRecord) string {
	var b strings.Builder
	b.WriteString(`<VOUCHER VCHTYPE="` + xmlEsc(v.TypeName) + `" ACTION="Create">`)
	b.WriteString(`<DATE>` + xmlEsc(v.Date) + `</DATE>`)
	b.WriteString(`<GUID>` + xmlEsc(v.GUID) + `</GUID>`)
	b.WriteString(`<MASTERID>` + strconv.FormatInt(v.MasterID, 10) + `</MASTERID>`)
	b.WriteString(`<ALTERID>` + strconv.FormatInt(v.AlterID, 10) + `</ALTERID>`)
	if v.RemoteID != "" {
		b.WriteString(`<REMOTEID>` + xmlEsc(v.RemoteID) + `</REMOTEID>`)
	}
	b.WriteString(`<VOUCHERTYPENAME>` + xmlEsc(v.TypeName) + `</VOUCHERTYPENAME>`)
	b.WriteString(`<VOUCHERNUMBER>` + xmlEsc(v.Number) + `</VOUCHERNUMBER>`)
	if v.PartyName != "" {
		b.WriteString(`<PARTYLEDGERNAME>` + xmlEsc(v.PartyName) + `</PARTYLEDGERNAME>`)
	}
	if v.Narration != "" {
		b.WriteString(`<NARRATION>` + xmlEsc(v.Narration) + `</NARRATION>`)
	}
	b.WriteString(`<ISINVOICE>` + yesNo(v.IsInvoice) + `</ISINVOICE>`)
	b.WriteString(`<ISCANCELLED>` + yesNo(v.IsCancelled) + `</ISCANCELLED>`)
	b.WriteString(`<ISOPTIONAL>` + yesNo(v.IsOptional) + `</ISOPTIONAL>`)
	b.WriteString(`<ISPOSTDATED>` + yesNo(v.IsPostDated) + `</ISPOSTDATED>`)
	for _, le := range v.LedgerEntries {
		b.WriteString(`<ALLLEDGERENTRIES.LIST>`)
		b.WriteString(`<LEDGERNAME>` + xmlEsc(le.LedgerName) + `</LEDGERNAME>`)
		b.WriteString(`<ISDEEMEDPOSITIVE>` + yesNo(le.IsDeemedPositive) + `</ISDEEMEDPOSITIVE>`)
		b.WriteString(`<AMOUNT>` + xmlEsc(le.Amount) + `</AMOUNT>`)
		b.WriteString(`</ALLLEDGERENTRIES.LIST>`)
	}
	b.WriteString(`</VOUCHER>`)
	return b.String()
}

func yesNo(b bool) string {
	if b {
		return "Yes"
	}
	return "No"
}

func extractFirst(s, tag string) string {
	re := regexp.MustCompile(`(?is)<` + tag + `(?:\s[^>]*)?>([\s\S]*?)</` + tag + `>`)
	m := re.FindStringSubmatch(s)
	if len(m) < 2 {
		return ""
	}
	return strings.TrimSpace(m[1])
}

func extractAttr(attrs, name string) string {
	re := regexp.MustCompile(`(?i)` + name + `\s*=\s*"([^"]*)"`)
	m := re.FindStringSubmatch(attrs)
	if len(m) < 2 {
		return ""
	}
	return m[1]
}

func xmlEsc(s string) string {
	r := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&apos;")
	return r.Replace(s)
}
