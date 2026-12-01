package tally

import (
	"testing"

	"github.com/indisoftpro/tally-bridge/internal/simulator"
)

func TestDispatchWritebackSafetyAndRoundTripAgainstSimulator(t *testing.T) {
	sim := simulator.NewServer(func(s *simulator.Server) {
		s.Companies = []simulator.CompanyRecord{
			{
				Name:      "ISP_NavBharat_Test",
				GUID:      "sim-comp-isp-1",
				StateName: "Maharashtra",
				StartFrom: "20260401",
				BooksFrom: "20260401",
				Currency:  "INR",
			},
		}
	})
	defer sim.Close()

	client := NewClient(sim.URL())

	// 1. Safety guard blocks non-ISP_ company before any HTTP call reaches Tally
	beforeReqs := sim.PostRequests
	_, err := client.DispatchWriteback(
		"Real Client Books Pvt Ltd",
		"voucher",
		"CORIDAWN_REF:v1",
		`<ENVELOPE><HEADER><TALLYREQUEST>Import</TALLYREQUEST></HEADER></ENVELOPE>`,
		false,
	)
	if err == nil {
		t.Fatalf("expected safety error for non-ISP_ company")
	}
	if sim.PostRequests != beforeReqs {
		t.Fatalf("expected 0 Tally requests when safety guard blocks writeback, got %d", sim.PostRequests-beforeReqs)
	}

	// 2. Dispatch Create voucher -> verify post-write re-export discovers GUID + AlterID + REMOTEID
	remoteID := "CORIDAWN_REF:11111111-1111-4111-8111-111111111111"
	createXML := `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE>
  <HEADER><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>Vouchers</ID></HEADER>
  <BODY>
    <DESC><STATICVARIABLES><SVCURRENTCOMPANY>ISP_NavBharat_Test</SVCURRENTCOMPANY></STATICVARIABLES></DESC>
    <DATA><TALLYMESSAGE>
      <VOUCHER REMOTEID="` + remoteID + `" VCHTYPE="Sales" ACTION="Create">
        <REMOTEID>` + remoteID + `</REMOTEID>
        <DATE>20260416</DATE>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>SLS-ISP-001</VOUCHERNUMBER>
        <NARRATION>Outbound B6 Test</NARRATION>
      </VOUCHER>
    </TALLYMESSAGE></DATA>
  </BODY>
</ENVELOPE>`

	out, err := client.DispatchWriteback("ISP_NavBharat_Test", "voucher", remoteID, createXML, false)
	if err != nil {
		t.Fatalf("create writeback failed: %v", err)
	}
	if !out.Success || out.Created != 1 || out.TallyGUID == "" || out.TallyAlterID == 0 {
		t.Fatalf("unexpected create outcome: %+v", out)
	}

	// 3. Alter updates the same voucher and bumps AlterID
	alterXML := `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE>
  <HEADER><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>Vouchers</ID></HEADER>
  <BODY>
    <DESC><STATICVARIABLES><SVCURRENTCOMPANY>ISP_NavBharat_Test</SVCURRENTCOMPANY></STATICVARIABLES></DESC>
    <DATA><TALLYMESSAGE>
      <VOUCHER REMOTEID="` + remoteID + `" VCHTYPE="Sales" ACTION="Alter">
        <GUID>` + out.TallyGUID + `</GUID>
        <REMOTEID>` + remoteID + `</REMOTEID>
        <VOUCHERNUMBER>SLS-ISP-001</VOUCHERNUMBER>
        <NARRATION>Updated Outbound B6 Test</NARRATION>
      </VOUCHER>
    </TALLYMESSAGE></DATA>
  </BODY>
</ENVELOPE>`

	alterOut, err := client.DispatchWriteback("ISP_NavBharat_Test", "voucher", remoteID, alterXML, false)
	if err != nil {
		t.Fatalf("alter writeback failed: %v", err)
	}
	if !alterOut.Success || alterOut.Altered != 1 || alterOut.TallyAlterID <= out.TallyAlterID {
		t.Fatalf("expected Alter to bump AlterID > %d, got %+v", out.TallyAlterID, alterOut)
	}

	// 4. Cancel sets IsCancelled on the simulator
	cancelXML := `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE>
  <HEADER><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>Vouchers</ID></HEADER>
  <BODY>
    <DESC><STATICVARIABLES><SVCURRENTCOMPANY>ISP_NavBharat_Test</SVCURRENTCOMPANY></STATICVARIABLES></DESC>
    <DATA><TALLYMESSAGE>
      <VOUCHER REMOTEID="` + remoteID + `" VCHTYPE="Sales" ACTION="Cancel">
        <GUID>` + out.TallyGUID + `</GUID>
        <REMOTEID>` + remoteID + `</REMOTEID>
      </VOUCHER>
    </TALLYMESSAGE></DATA>
  </BODY>
</ENVELOPE>`

	cancelOut, err := client.DispatchWriteback("ISP_NavBharat_Test", "voucher", remoteID, cancelXML, false)
	if err != nil {
		t.Fatalf("cancel writeback failed: %v", err)
	}
	if !cancelOut.Success || cancelOut.Altered != 1 {
		t.Fatalf("unexpected cancel outcome: %+v", cancelOut)
	}
}
