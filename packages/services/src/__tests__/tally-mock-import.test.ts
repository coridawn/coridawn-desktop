import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findNodes, parseXml, tagText } from "@indisoftpro/kernel";
import {
  assertTallyOutboundRequestSafe,
  detectTallyFlavor,
  sanitizeTallyXml,
  TallyCircuitBreaker,
} from "../tally/tally-safety";
import {
  buildTallyHandshakeXml,
  buildTallyTdlCollectionXml,
  extractTallyLineError,
  postToTallyBridge,
  TALLY_SYNC_PHASES,
  TallyTdlError,
} from "../tally/tally-bridge-client";

let server: http.Server;
let baseUrl: string;
let returnDirtyXml = false;
let forceFailure = false;

const COMPANIES_XML = `<ENVELOPE>
  <HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER>
  <BODY>
    <DATA>
      <SVCURRENTCOMPANY>ISP_SANDBOX_TRADERS</SVCURRENTCOMPANY>
      <COLLECTION>
        <COMPANY NAME="ISP_SANDBOX_TRADERS">
          <NAME>ISP_SANDBOX_TRADERS</NAME>
          <GSTIN>27AABCI1234F1Z5</GSTIN>
          <STATENAME>Maharashtra</STATENAME>
          <BOOKSFROM>20260401</BOOKSFROM>
          <STARTINGFROM>20260401</STARTINGFROM>
        </COMPANY>
      </COLLECTION>
    </DATA>
  </BODY>
</ENVELOPE>`;

const GROUPS_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
  <GROUP NAME="Sundry Debtors"><NAME>Sundry Debtors</NAME><PARENT>Current Assets</PARENT></GROUP>
  <GROUP NAME="Sales Accounts"><NAME>Sales Accounts</NAME><PARENT>Primary</PARENT></GROUP>
</COLLECTION></DATA></BODY></ENVELOPE>`;

const LEDGERS_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
  <LEDGER NAME="Acme Retail Pvt Ltd"><NAME>Acme Retail Pvt Ltd</NAME><PARENT>Sundry Debtors</PARENT><PARTYGSTIN>27AABCU9603R1ZM</PARTYGSTIN></LEDGER>
  <LEDGER NAME="Sales A/c"><NAME>Sales A/c</NAME><PARENT>Sales Accounts</PARENT></LEDGER>
</COLLECTION></DATA></BODY></ENVELOPE>`;

const ITEMS_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
  <STOCKITEM NAME="Submersible Pump 1HP"><NAME>Submersible Pump 1HP</NAME><BASEUNITS>Nos</BASEUNITS><HSNCODE>8413</HSNCODE></STOCKITEM>
</COLLECTION></DATA></BODY></ENVELOPE>`;

const VOUCHERS_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
  <VOUCHER VCHTYPE="Sales" ACTION="Create">
    <DATE>20260412</DATE>
    <VOUCHERNUMBER>INV/26-27/0001</VOUCHERNUMBER>
    <PARTYLEDGERNAME>Acme Retail Pvt Ltd</PARTYLEDGERNAME>
  </VOUCHER>
</COLLECTION></DATA></BODY></ENVELOPE>`;

describe("WS6: Tally Bridge Safety Guards, XML Sanitiser, Circuit Breaker & Mock Import", () => {
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        if (forceFailure) {
          res.writeHead(500, { "Content-Type": "text/plain" });
          res.end("Tally internal busy error");
          return;
        }
        const body = Buffer.concat(chunks).toString("utf8");
        res.writeHead(200, {
          "Content-Type": "text/xml; charset=utf-8",
          Server: "TallyPrime/4.1",
        });

        let payload = VOUCHERS_XML;
        if (body.includes("List of Companies")) payload = COMPANIES_XML;
        else if (body.includes("List of Groups")) payload = GROUPS_XML;
        else if (body.includes("List of Ledgers")) payload = LEDGERS_XML;
        else if (body.includes("List of Stock Items")) payload = ITEMS_XML;

        if (returnDirtyXml) {
          // Simulate illegal XML 1.0 control bytes often emitted by Tally DB narrations
          payload = payload.replace(
            "Acme Retail Pvt Ltd",
            "Acme\x00\x07\x1B Retail Pvt Ltd&#7;",
          );
        }
        res.end(payload);
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it("uses self-contained inline TDL collections (including Unit & Voucher) and surfaces LINEERROR without hanging", async () => {
    const unitReq = buildTallyTdlCollectionXml({
      collectionName: "ISP_Units",
      objectType: "Unit",
      companyName: "Nav Bharat Trading Corporation- Mundka",
    });
    expect(unitReq).not.toContain("List of Units");
    expect(unitReq).toContain("<TDLMESSAGE>");
    expect(unitReq).toContain("<TYPE>Unit</TYPE>");
    expect(() =>
      assertTallyOutboundRequestSafe(
        unitReq,
        "Nav Bharat Trading Corporation- Mundka",
      ),
    ).not.toThrow();

    const voucherReq = buildTallyTdlCollectionXml({
      collectionName: "ISP_Vouchers",
      objectType: "Voucher",
      companyName: "Nav Bharat Trading Corporation- Mundka",
      fromDate: "2026-04-01",
      toDate: "2027-03-31",
    });
    expect(voucherReq).toContain(
      '<SVFROMDATE TYPE="Date">20260401</SVFROMDATE>',
    );
    expect(voucherReq).toContain("<TYPE>Voucher</TYPE>");
    expect(TALLY_SYNC_PHASES.find((p) => p.id === "units")?.required).toBe(
      false,
    );
    expect(buildTallyHandshakeXml()).toContain("<ID>List of Companies</ID>");

    const lineErrorXml = `<RESPONSE><LINEERROR>'Collection:Missing' Could not find description!</LINEERROR></RESPONSE>`;
    expect(extractTallyLineError(lineErrorXml)).toBe(
      "'Collection:Missing' Could not find description!",
    );

    const errServer = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/xml; charset=utf-8" });
      res.end(lineErrorXml);
    });
    await new Promise<void>((resolve) =>
      errServer.listen(0, "127.0.0.1", resolve),
    );
    const errAddr = errServer.address() as AddressInfo;
    const breaker = new TallyCircuitBreaker();
    try {
      await expect(
        postToTallyBridge({
          endpoint: `http://127.0.0.1:${errAddr.port}`,
          xml: unitReq,
          companyName: "Nav Bharat Trading Corporation- Mundka",
          breaker,
        }),
      ).rejects.toThrow(TallyTdlError);
      expect(breaker.getState(`http://127.0.0.1:${errAddr.port}`).isOpen).toBe(
        false,
      );
    } finally {
      await new Promise<void>((resolve) => errServer.close(() => resolve()));
    }
  });

  it("completes handshake and 4-phase collection pull against a mock TallyPrime listener", async () => {
    const collections = [
      "List of Companies",
      "List of Groups",
      "List of Ledgers",
      "List of Stock Items",
      "Day Book",
    ];
    const results: Record<string, string> = {};

    for (const id of collections) {
      const reqXml = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>${id}</ID></HEADER></ENVELOPE>`;
      assertTallyOutboundRequestSafe(reqXml);
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "text/xml; charset=utf-8" },
        body: reqXml,
      });
      expect(res.ok).toBe(true);
      const clean = sanitizeTallyXml(await res.text());
      expect(detectTallyFlavor(clean, res.headers.get("server"))).toBe(
        "TallyPrime",
      );
      results[id] = clean;
    }

    const compRoot = parseXml(results["List of Companies"]!);
    const companyNodes = findNodes(compRoot, "COMPANY");
    expect(companyNodes).toHaveLength(1);
    expect(tagText(companyNodes[0]!, "NAME")).toBe("ISP_SANDBOX_TRADERS");
    expect(findNodes(compRoot, "SVCURRENTCOMPANY")[0]?.text).toBe(
      "ISP_SANDBOX_TRADERS",
    );
    expect(
      findNodes(parseXml(results["List of Ledgers"]!), "LEDGER"),
    ).toHaveLength(2);
    expect(
      findNodes(parseXml(results["List of Stock Items"]!), "STOCKITEM"),
    ).toHaveLength(1);
    expect(findNodes(parseXml(results["Day Book"]!), "VOUCHER")).toHaveLength(
      1,
    );
  });

  it("strips illegal XML 1.0 control characters and numeric control entities from Tally responses", async () => {
    returnDirtyXml = true;
    try {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "text/xml; charset=utf-8" },
        body: "<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST><ID>List of Ledgers</ID></HEADER></ENVELOPE>",
      });
      const raw = await res.text();
      expect(raw).toContain("\x07");
      const cleaned = sanitizeTallyXml(raw);
      expect(cleaned).not.toContain("\u0000");
      expect(cleaned).not.toContain("\u0007");
      expect(cleaned).not.toContain("\u001b");
      expect(cleaned).not.toContain("&#7;");

      const root = parseXml(cleaned);
      const ledgers = findNodes(root, "LEDGER");
      expect(tagText(ledgers[0]!, "NAME")).toBe("Acme Retail Pvt Ltd");
    } finally {
      returnDirtyXml = false;
    }
  });

  it("blocks outbound write/import XML targeting any non-ISP_ company while allowing ISP_ sandbox and Export", () => {
    const readOnlyExport = `<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST></HEADER><BODY><DESC><STATICVARIABLES><SVCURRENTCOMPANY>Real Live Business</SVCURRENTCOMPANY></STATICVARIABLES></DESC></BODY></ENVELOPE>`;
    expect(() =>
      assertTallyOutboundRequestSafe(readOnlyExport, "Real Live Business"),
    ).not.toThrow();

    const unsafeWrite = `<ENVELOPE><HEADER><TALLYREQUEST>Import</TALLYREQUEST></HEADER><BODY><DESC><STATICVARIABLES><SVCURRENTCOMPANY>Real Live Business</SVCURRENTCOMPANY></STATICVARIABLES></DESC></BODY></ENVELOPE>`;
    expect(() => assertTallyOutboundRequestSafe(unsafeWrite)).toThrow(
      /ISP_ sandbox prefix/i,
    );
    expect(() =>
      assertTallyOutboundRequestSafe(unsafeWrite, "Real Live Business"),
    ).toThrow(/ISP_ sandbox prefix/i);

    const safeSandboxWrite = `<ENVELOPE><HEADER><TALLYREQUEST>Import</TALLYREQUEST></HEADER><BODY><DESC><STATICVARIABLES><SVCURRENTCOMPANY>ISP_SANDBOX_CO</SVCURRENTCOMPANY></STATICVARIABLES></DESC></BODY></ENVELOPE>`;
    expect(() =>
      assertTallyOutboundRequestSafe(safeSandboxWrite),
    ).not.toThrow();
  });

  it("trips circuit breaker after 3 consecutive endpoint failures and resets after 30s cooldown", async () => {
    let nowMs = 1_000_000;
    const breaker = new TallyCircuitBreaker({
      failureThreshold: 3,
      cooldownMs: 30_000,
      now: () => nowMs,
    });

    forceFailure = true;
    try {
      for (let i = 0; i < 3; i += 1) {
        breaker.assertClosed(baseUrl);
        const res = await fetch(baseUrl, {
          method: "POST",
          body: "<ENVELOPE />",
        });
        if (!res.ok) breaker.recordFailure(baseUrl);
      }

      expect(breaker.getState(baseUrl).isOpen).toBe(true);
      expect(() => breaker.assertClosed(baseUrl)).toThrow(/circuit open/i);

      nowMs += 30_001;
      expect(breaker.getState(baseUrl).isOpen).toBe(false);
      expect(() => breaker.assertClosed(baseUrl)).not.toThrow();
    } finally {
      forceFailure = false;
    }
  });
});
