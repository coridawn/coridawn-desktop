package tally

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

type WritebackOutcome struct {
	Success      bool
	Created      int
	Altered      int
	Exceptions   int
	Errors       int
	TallyGUID    string
	TallyAlterID int64
	ErrorMessage string
}

var (
	reCreated    = regexp.MustCompile(`(?i)<CREATED>\s*(\d+)\s*</CREATED>`)
	reAltered    = regexp.MustCompile(`(?i)<ALTERED>\s*(\d+)\s*</ALTERED>`)
	reExceptions = regexp.MustCompile(`(?i)<EXCEPTIONS>\s*(\d+)\s*</EXCEPTIONS>`)
	reErrors     = regexp.MustCompile(`(?i)<ERRORS>\s*(\d+)\s*</ERRORS>`)
	reLineError  = regexp.MustCompile(`(?is)<LINEERROR>(.*?)</LINEERROR>`)
)

// AssertWritebackCompanySafe enforces the non-live `ISP_` sandbox prefix unless explicitly bypassed.
func AssertWritebackCompanySafe(targetCompanyName string, allowCustom bool) error {
	trimmed := strings.TrimSpace(targetCompanyName)
	if trimmed == "" {
		return fmt.Errorf("writeback blocked: empty target company name")
	}
	if !allowCustom && !strings.HasPrefix(trimmed, "ISP_") {
		return fmt.Errorf("writeback safety guard blocked outbound import for company %q: missing ISP_ prefix", trimmed)
	}
	return nil
}

func parseRespInt(re *regexp.Regexp, body string) int {
	m := re.FindStringSubmatch(body)
	if len(m) != 2 {
		return 0
	}
	v, _ := strconv.Atoi(m[1])
	return v
}

// DispatchWriteback posts a pre-built Import XML envelope to TallyPrime/Simulator and
// performs post-write read-only verification to resolve the resulting GUID and AlterID.
func (c *Client) DispatchWriteback(targetCompanyName, entityType, remoteID, xmlPayload string, allowCustom bool) (*WritebackOutcome, error) {
	if err := AssertWritebackCompanySafe(targetCompanyName, allowCustom); err != nil {
		return nil, err
	}

	rawResp, err := c.doRequest(xmlPayload)
	if err != nil {
		return nil, fmt.Errorf("dispatch writeback: %w", err)
	}
	respStr := string(rawResp)
	created := parseRespInt(reCreated, respStr)
	altered := parseRespInt(reAltered, respStr)
	exceptions := parseRespInt(reExceptions, respStr)
	errorsCount := parseRespInt(reErrors, respStr)

	lineErr := ""
	if m := reLineError.FindStringSubmatch(respStr); len(m) == 2 {
		lineErr = strings.TrimSpace(m[1])
	}

	if errorsCount > 0 || exceptions > 0 || lineErr != "" || (created == 0 && altered == 0) {
		msg := lineErr
		if msg == "" {
			msg = fmt.Sprintf("Tally returned created=%d altered=%d exceptions=%d errors=%d", created, altered, exceptions, errorsCount)
		}
		return &WritebackOutcome{
			Success:      false,
			Created:      created,
			Altered:      altered,
			Exceptions:   exceptions,
			Errors:       errorsCount,
			ErrorMessage: msg,
		}, nil
	}

	guid, alterID := c.verifyWritebackByRemoteID(targetCompanyName, entityType, remoteID)
	return &WritebackOutcome{
		Success:      true,
		Created:      created,
		Altered:      altered,
		Exceptions:   exceptions,
		Errors:       errorsCount,
		TallyGUID:    guid,
		TallyAlterID: alterID,
	}, nil
}

func (c *Client) verifyWritebackByRemoteID(companyName, entityType, remoteID string) (string, int64) {
	if strings.TrimSpace(remoteID) == "" {
		return "", 0
	}
	var raw []byte
	var err error
	if entityType == "voucher" {
		raw, err = c.ExportVouchers(companyName, "20200401", "20990331")
	} else if entityType == "stock_item" {
		raw, err = c.ExportMasterIncremental(companyName, "ISP_WritebackStockItems", "StockItem", 0)
	} else {
		raw, err = c.ExportMasterIncremental(companyName, "ISP_WritebackLedgers", "Ledger", 0)
	}
	if err != nil {
		return "", 0
	}

	// Scan individual <VOUCHER ...> or <LEDGER ...> blocks for matching <REMOTEID>.
	text := string(raw)
	tag := "LEDGER"
	if entityType == "voucher" {
		tag = "VOUCHER"
	} else if entityType == "stock_item" {
		tag = "STOCKITEM"
	}

	openPrefix := "<" + tag
	closeTag := "</" + tag + ">"
	searchFrom := 0
	for {
		start := strings.Index(text[searchFrom:], openPrefix)
		if start < 0 {
			break
		}
		absStart := searchFrom + start
		end := strings.Index(text[absStart:], closeTag)
		if end < 0 {
			break
		}
		block := text[absStart : absStart+end+len(closeTag)]
		searchFrom = absStart + end + len(closeTag)

		if !strings.Contains(block, "<REMOTEID>"+remoteID+"</REMOTEID>") && !strings.Contains(block, `REMOTEID="`+remoteID+`"`) {
			continue
		}
		guids := extractTagValues(block, "GUID")
		alters := extractTagValues(block, "ALTERID")
		var g string
		if len(guids) > 0 {
			g = strings.TrimSpace(guids[0])
		}
		var aid int64
		if len(alters) > 0 {
			aid, _ = strconv.ParseInt(strings.TrimSpace(alters[0]), 10, 64)
		}
		return g, aid
	}
	return "", 0
}
