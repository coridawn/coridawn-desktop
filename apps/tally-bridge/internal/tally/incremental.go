package tally

import (
	"fmt"
	"strconv"
	"strings"
)

// EntityIndexEntry holds the lightweight (GUID, ALTERID) pair returned by index queries.
type EntityIndexEntry struct {
	GUID    string
	AlterID int64
	Name    string
}

// BuildIncrementalMasterTDL builds an XML-entity-escaped TDL filter (`$ALTERID &gt; N`).
// Per B0_RESULTS.md ASM-01: TallyPrime silently ignores `<![CDATA[$ALTERID > N]]>`
// and requires XML-entity-escaped `&gt;`.
func BuildIncrementalMasterTDL(collectionName, tdlType string, sinceAlterID int64) string {
	return BuildIncrementalCollectionTDL(collectionName, tdlType, []string{"NAME", "GUID", "ALTERID", "PARENT", "REMOTEID"}, sinceAlterID)
}

// BuildIncrementalCollectionTDL builds a full-field TDL collection with optional `$ALTERID &gt; N` filtering.
func BuildIncrementalCollectionTDL(collectionName, tdlType string, fetch []string, sinceAlterID int64) string {
	if len(fetch) == 0 {
		fetch = []string{"NAME", "GUID", "ALTERID", "PARENT"}
	}
	hasAlter := false
	var fetchBlock strings.Builder
	for _, f := range fetch {
		if strings.EqualFold(strings.TrimSpace(f), "ALTERID") {
			hasAlter = true
		}
		fetchBlock.WriteString("          <FETCH>" + xmlEscape(f) + "</FETCH>\n")
	}
	if !hasAlter {
		fetchBlock.WriteString("          <FETCH>ALTERID</FETCH>\n")
	}

	filterBlock := ""
	if sinceAlterID > 0 {
		filterBlock = "\n          <FILTERS>AlterIdFilter</FILTERS>"
	}
	systemBlock := ""
	if sinceAlterID > 0 {
		systemBlock = fmt.Sprintf("\n        <SYSTEM TYPE=\"Formulae\" NAME=\"AlterIdFilter\">$ALTERID &gt; %d</SYSTEM>", sinceAlterID)
	}
	return fmt.Sprintf(`<TDL>
      <TDLMESSAGE>
        <COLLECTION NAME="%s" ISMODIFY="No">
          <TYPE>%s</TYPE>%s
%s        </COLLECTION>%s
      </TDLMESSAGE>
    </TDL>`, xmlEscape(collectionName), xmlEscape(tdlType), filterBlock, fetchBlock.String(), systemBlock)
}

// ExportMasterIncremental fetches Masters with `$ALTERID &gt; N` when sinceAlterID > 0.
func (c *Client) ExportMasterIncremental(companyName, collectionName, tdlType string, sinceAlterID int64) ([]byte, error) {
	tdl := BuildIncrementalMasterTDL(collectionName, tdlType, sinceAlterID)
	xmlBody := exportEnvelope(companyName, collectionName, "Collection", tdl, nil)
	return c.doRequest(xmlBody)
}

// ExportCollectionIncremental fetches a full-field MasterCollection with `$ALTERID &gt; N` when sinceAlterID > 0.
func (c *Client) ExportCollectionIncremental(companyName string, col CollectionExport, sinceAlterID int64) ([]byte, error) {
	tdl := BuildIncrementalCollectionTDL(col.Report, col.TDLType, col.Fetch, sinceAlterID)
	xmlBody := exportEnvelope(companyName, col.Report, "Collection", tdl, nil)
	return c.doRequest(xmlBody)
}

// ParseEntityIndex extracts lightweight (GUID, ALTERID, NAME) rows from an XML collection response.
func ParseEntityIndex(xmlBytes []byte) ([]EntityIndexEntry, int64) {
	raw := string(xmlBytes)
	guids := extractTagValues(raw, "GUID")
	alters := extractTagValues(raw, "ALTERID")
	names := extractTagValues(raw, "NAME")

	n := len(guids)
	entries := make([]EntityIndexEntry, 0, n)
	var maxAlter int64
	for i := 0; i < n; i++ {
		guid := strings.TrimSpace(guids[i])
		if guid == "" {
			continue
		}
		var alter int64
		if i < len(alters) {
			if parsed, err := strconv.ParseInt(strings.TrimSpace(alters[i]), 10, 64); err == nil {
				alter = parsed
			}
		}
		if alter > maxAlter {
			maxAlter = alter
		}
		name := ""
		if i < len(names) {
			name = strings.TrimSpace(names[i])
		}
		entries = append(entries, EntityIndexEntry{
			GUID:    guid,
			AlterID: alter,
			Name:    name,
		})
	}
	return entries, maxAlter
}

// DiffEntityIndex computes new/changed GUIDs against a prior GUID->AlterID map
// and detects TallyPrime ALTERID resets (`maxObservedAlterID < cursorBefore`).
func DiffEntityIndex(observed []EntityIndexEntry, prior map[string]int64, cursorBefore int64) (changed []string, resetDetected bool) {
	var maxSeen int64
	for _, e := range observed {
		if e.AlterID > maxSeen {
			maxSeen = e.AlterID
		}
		prev, exists := prior[e.GUID]
		if !exists || e.AlterID > prev || e.AlterID == 0 {
			changed = append(changed, e.GUID)
		}
	}
	if cursorBefore > 0 && len(observed) > 0 && maxSeen < cursorBefore {
		resetDetected = true
		changed = make([]string, 0, len(observed))
		for _, e := range observed {
			changed = append(changed, e.GUID)
		}
	}
	return changed, resetDetected
}
