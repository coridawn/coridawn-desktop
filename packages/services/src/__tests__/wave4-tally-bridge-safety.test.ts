import http from "node:http";
import { describe, expect, it } from "vitest";
import { cleanTallyXml } from "@indisoftpro/kernel";
import {
  TALLY_EXPLICIT_FETCH_FIELDS,
  TALLY_SYNC_PHASES,
  buildTallyTdlCollectionXml,
  chunkTallyDateWindows,
  fetchTallyVouchersChunked,
  postToTallyBridge,
} from "../tally/tally-bridge-client";
import { sanitizeTallyXml } from "../tally/tally-safety";

describe("Wave 4 — TallyPrime Crash-Safety, Sequential Queue, Date Chunking & XML Sanitizer", () => {
  it("normalizes &#4; Primary and control chars in cleanTallyXml / sanitizeTallyXml", () => {
    const dirtyXml =
      '<ENVELOPE><LEDGER NAME="Sales"><PARENT>&#4; Primary</PARENT><NARRATION>Bad\x07\x1f\x7fChar</NARRATION></LEDGER></ENVELOPE>';
    const cleaned = cleanTallyXml(dirtyXml);
    expect(cleaned).toContain("<PARENT>Primary</PARENT>");
    expect(cleaned).not.toContain("&#4;");
    expect(cleaned).not.toContain(String.fromCharCode(7));
    expect(cleaned).not.toContain(String.fromCharCode(0x1f));
    expect(cleaned).not.toContain(String.fromCharCode(0x7f));
    expect(sanitizeTallyXml(dirtyXml)).toBe(cleaned);
  });

  it("never emits ISINITIALIZE=Yes, <FETCH>*</FETCH>, or <NATIVEMETHOD>*</NATIVEMETHOD> across all 12 sync phases", () => {
    expect(TALLY_SYNC_PHASES).toHaveLength(12);
    for (const phase of TALLY_SYNC_PHASES) {
      expect(
        TALLY_EXPLICIT_FETCH_FIELDS[phase.objectType]?.length,
      ).toBeGreaterThan(0);
      expect(phase.objectType).not.toContain(" ");
      const env = buildTallyTdlCollectionXml({
        collectionName: phase.collectionName,
        objectType: phase.objectType,
        companyName: "Sharma & Sons",
        fromDate: "2025-04-01",
        toDate: "2025-04-07",
      });
      expect(env).toContain('ISINITIALIZE="No"');
      expect(env).not.toContain('ISINITIALIZE="Yes"');
      expect(env).not.toContain("<FETCH>*</FETCH>");
      expect(env).not.toContain("<NATIVEMETHOD>*</NATIVEMETHOD>");
    }
  });

  it("chunks fiscal year voucher export into 7-day date windows", () => {
    const windows = chunkTallyDateWindows("2025-04-01", "2025-04-20", 7);
    expect(windows).toEqual([
      { from: "20250401", to: "20250407" },
      { from: "20250408", to: "20250414" },
      { from: "20250415", to: "20250420" },
    ]);
  });

  it("serializes concurrent Tally HTTP requests with concurrency = 1 and >= 150ms inter-request throttle, and subdivides oversized date ranges", async () => {
    let activeRequests = 0;
    let maxObservedConcurrency = 0;
    const requestTimestamps: number[] = [];
    const receivedEnvelopes: string[] = [];

    const server = http.createServer((req, res) => {
      activeRequests += 1;
      if (activeRequests > maxObservedConcurrency) {
        maxObservedConcurrency = activeRequests;
      }
      requestTimestamps.push(Date.now());

      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        receivedEnvelopes.push(body);
        activeRequests -= 1;

        res.writeHead(200, { "Content-Type": "text/xml; charset=utf-8" });
        res.end(
          "<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><TALLYMESSAGE><VOUCHER><GUID>g-1</GUID></VOUCHER></TALLYMESSAGE></DATA></BODY></ENVELOPE>",
        );
      });
    });

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 9000;
    const endpoint = `http://127.0.0.1:${port}`;

    try {
      await Promise.all([
        postToTallyBridge({
          endpoint,
          xml: buildTallyTdlCollectionXml({
            collectionName: "ISP_Groups",
            objectType: "Group",
          }),
        }),
        postToTallyBridge({
          endpoint,
          xml: buildTallyTdlCollectionXml({
            collectionName: "ISP_Units",
            objectType: "Unit",
          }),
        }),
        fetchTallyVouchersChunked({
          endpoint,
          fromDate: "2025-04-01",
          toDate: "2025-04-05",
        }),
      ]);

      expect(maxObservedConcurrency).toBe(1);
      expect(requestTimestamps.length).toBe(3);
      for (let i = 1; i < requestTimestamps.length; i += 1) {
        const delta =
          (requestTimestamps[i] ?? 0) - (requestTimestamps[i - 1] ?? 0);
        expect(delta).toBeGreaterThanOrEqual(150);
      }
      for (const env of receivedEnvelopes) {
        expect(env).not.toContain("<FETCH>*</FETCH>");
        expect(env).not.toContain('ISINITIALIZE="Yes"');
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
