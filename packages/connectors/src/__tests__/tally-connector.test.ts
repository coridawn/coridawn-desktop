import { describe, expect, it } from "vitest";
import {
  assertWritebackTargetSafe,
  computeTallyParityReport,
  decideTallySyncAction,
  resolveLedgerMapping,
  selectTallyTransport,
} from "../tally/router";

describe("P9-01 TallyPrime transport router", () => {
  it("routes desktop runtime to native local Tally XML without bridge exe", () => {
    const result = selectTallyTransport({
      runtime: "tauri_desktop",
      localPort: 9001,
    });
    expect(result.transport).toBe("native_local_xml");
    expect(result.requiresBridgeExe).toBe(false);
    expect(result.endpointUrl).toBe("http://localhost:9001");
  });

  it("falls back to bridge_v2_relay when desktop sidecar is unavailable", () => {
    const result = selectTallyTransport({
      runtime: "tauri_desktop",
      desktopSidecarAvailable: false,
      bridgeOnline: true,
    });
    expect(result.transport).toBe("bridge_v2_relay");
    expect(result.requiresBridgeExe).toBe(true);
    expect(result.endpointUrl).toBe("/api/bridge/v2");
  });

  it("routes web browser runtime to Coridawn-Bridge.exe relay", () => {
    const result = selectTallyTransport({
      runtime: "web_browser",
      bridgeOnline: false,
    });
    expect(result.transport).toBe("bridge_v2_relay");
    expect(result.requiresBridgeExe).toBe(true);
    expect(result.reason).toContain("offline");
  });
});

describe("P9-01 writeback safety guard", () => {
  it("blocks empty company name", () => {
    expect(assertWritebackTargetSafe("   ").ok).toBe(false);
  });

  it("blocks non-ISP_ company unless allowCustom is true", () => {
    expect(assertWritebackTargetSafe("Bharat Traders Pvt Ltd").ok).toBe(false);
    expect(assertWritebackTargetSafe("Bharat Traders Pvt Ltd", true).ok).toBe(
      true,
    );
  });

  it("allows ISP_ and CRD_ sandbox companies by default", () => {
    expect(assertWritebackTargetSafe("ISP_TestCo_2026").ok).toBe(true);
    expect(assertWritebackTargetSafe("CRD_DesktopCo_2026").ok).toBe(true);
  });
});

describe("P9-01 bidirectional sync decision engine", () => {
  it("skips selectively dropped rows", () => {
    const out = decideTallySyncAction(
      { entityType: "voucher", coridawnId: "v1", dropped: true },
      "bidirectional",
    );
    expect(out.decision).toBe("skip_dropped");
  });

  it("pulls new Tally-only records in pull and bidirectional modes", () => {
    const base = { entityType: "account" as const, tallyGuid: "guid-1" };
    expect(decideTallySyncAction(base, "pull").decision).toBe(
      "pull_from_tally",
    );
    expect(decideTallySyncAction(base, "bidirectional").decision).toBe(
      "pull_from_tally",
    );
    expect(decideTallySyncAction(base, "push").decision).toBe("noop_in_sync");
  });

  it("pushes new Coridawn-only records in push and bidirectional modes", () => {
    const base = { entityType: "stock_item" as const, coridawnId: "item-1" };
    expect(decideTallySyncAction(base, "push").decision).toBe("push_to_tally");
    expect(decideTallySyncAction(base, "bidirectional").decision).toBe(
      "push_to_tally",
    );
    expect(decideTallySyncAction(base, "pull").decision).toBe("noop_in_sync");
  });

  it("detects exact Decimal.js monetary conflict and respects strategy", () => {
    const rec = {
      entityType: "voucher" as const,
      coridawnId: "v-1",
      tallyGuid: "t-1",
      tallyAlterId: 12,
      lastSyncedAlterId: 10,
      coridawnTotal: "1180.00",
      tallyTotal: "1180.01",
    };

    const manual = decideTallySyncAction(rec, "bidirectional", "manual_review");
    expect(manual.decision).toBe("conflict_manual_review");
    expect(manual.monetaryDiff).toBe("-0.01");

    expect(
      decideTallySyncAction(rec, "bidirectional", "prefer_tally").decision,
    ).toBe("pull_from_tally");
    expect(
      decideTallySyncAction(rec, "bidirectional", "prefer_coridawn").decision,
    ).toBe("push_to_tally");
    expect(
      decideTallySyncAction(rec, "bidirectional", "skip_conflict").decision,
    ).toBe("noop_in_sync");
  });

  it("reports noop_in_sync when alterId and exact totals match", () => {
    const out = decideTallySyncAction(
      {
        entityType: "voucher",
        coridawnId: "v-2",
        tallyGuid: "t-2",
        tallyAlterId: 10,
        lastSyncedAlterId: 10,
        coridawnTotal: "999999999999.99",
        tallyTotal: "999999999999.99",
      },
      "bidirectional",
    );
    expect(out.decision).toBe("noop_in_sync");
    expect(out.monetaryDiff).toBe("0.00");
  });
});

describe("P9-01 Trial Balance & Stock Value parity check", () => {
  it("passes exact Decimal.js parity check", () => {
    const report = computeTallyParityReport({
      coridawnTotalDebit: "1250000.50",
      coridawnTotalCredit: "1250000.50",
      tallyTotalDebit: "1250000.50",
      tallyTotalCredit: "1250000.50",
      coridawnStockValue: "340120.75",
      tallyStockValue: "340120.75",
    });
    expect(report.isParityMatched).toBe(true);
    expect(report.issues).toEqual([]);
  });

  it("flags single-paisa drift and unbalanced trial balance", () => {
    const report = computeTallyParityReport({
      coridawnTotalDebit: "1000.01",
      coridawnTotalCredit: "1000.00",
      tallyTotalDebit: "1000.00",
      tallyTotalCredit: "1000.00",
      coridawnStockValue: "500.00",
      tallyStockValue: "499.90",
    });
    expect(report.isParityMatched).toBe(false);
    expect(report.debitDiff).toBe("0.01");
    expect(report.stockValueDiff).toBe("0.10");
    expect(report.coridawnTrialBalanceNet).toBe("0.01");
    expect(report.issues.length).toBeGreaterThanOrEqual(3);
  });
});

describe("P9-01 deterministic ledger mapper", () => {
  const candidates = [
    { id: "acc-1", name: "Acme Supplies Pvt Ltd" },
    { id: "acc-2", name: "HDFC Bank" },
  ];

  it("matches exact name without requiring review", () => {
    const out = resolveLedgerMapping("hdfc bank", candidates);
    expect(out.matched?.id).toBe("acc-2");
    expect(out.confidence).toBe("exact");
    expect(out.requiresReview).toBe(false);
  });

  it("matches normalized suffix variant with review required", () => {
    const out = resolveLedgerMapping(
      "Acme Supplies Private Limited A/c",
      candidates,
    );
    expect(out.matched?.id).toBe("acc-1");
    expect(out.confidence).toBe("normalized");
    expect(out.requiresReview).toBe(true);
  });
});
