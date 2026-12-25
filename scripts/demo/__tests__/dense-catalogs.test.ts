import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateGstinChecksum } from "../../../packages/tax/src/index";
import {
  buildPartyGstin,
  DENSE_COMPANY_CATALOGS,
  INDIA_ROOFTOP_COORDS,
} from "../companies/dense-catalogs";

describe("Dense 3-Company Demo Sandbox Catalogs", () => {
  const keys = [
    "fmcg_distributor",
    "manufacturing_sme",
    "services_agency",
  ] as const;

  it("populates valid Mod-36 GSTINs, rooftop coordinates, unique keys/SKUs, and rich surfaces for all 3 companies", () => {
    for (const key of keys) {
      const cat = DENSE_COMPANY_CATALOGS[key];
      assert.ok(cat.parties.length >= 12, `${key} should have >=12 parties`);
      assert.ok(cat.items.length >= 8, `${key} should have >=8 items`);
      assert.ok(cat.segments.length >= 2, `${key} should have >=2 segments`);
      assert.ok(cat.profitCentres.length >= 3, `${key} should have >=3 PCs`);
      assert.ok(cat.costCentres.length >= 4, `${key} should have >=4 CCs`);
      assert.ok(cat.banks.length >= 2, `${key} should have >=2 banks`);
      assert.ok(cat.automations.length >= 5, `${key} should have >=5 automations`);
      assert.ok(cat.captureDocs.length >= 4, `${key} should have >=4 OCR docs`);
      assert.ok(cat.customDocTypes.length >= 2, `${key} should have >=2 studio doc types`);
      assert.ok(cat.aiNotes.length >= 5, `${key} should have >=5 AI notes`);
      assert.ok(cat.aiChats.length >= 2, `${key} should have >=2 AI chats`);
      assert.ok(cat.stagedDrafts.length >= 2, `${key} should have >=2 staged AI drafts`);
      assert.ok(cat.workTasks.length >= 5, `${key} should have >=5 work hub tasks`);

      const seenPartyNames = new Set<string>();
      for (const p of cat.parties) {
        assert.ok(!seenPartyNames.has(p.name), `Duplicate party ${p.name}`);
        seenPartyNames.add(p.name);
        const coord = INDIA_ROOFTOP_COORDS[p.cityKey];
        assert.ok(coord, `Missing coord for ${p.cityKey}`);
        const gstin = buildPartyGstin(p);
        if (gstin) {
          assert.equal(gstin.length, 15, `Invalid GSTIN length for ${p.name}`);
          assert.equal(
            gstin[14],
            calculateGstinChecksum(gstin.slice(0, 14)),
            `Invalid GSTIN checksum for ${p.name}`,
          );
        }
      }

      const seenSkus = new Set<string>();
      for (const it of cat.items) {
        assert.ok(!seenSkus.has(it.sku), `Duplicate SKU ${it.sku}`);
        seenSkus.add(it.sku);
      }

      // Guard exact DB CHECK constraint enums for capture_documents
      const allowedDocStatuses = new Set([
        "pending",
        "extracting",
        "ready",
        "confirmed",
        "rejected",
        "purged",
      ]);
      const allowedDocKinds = new Set([
        "purchase_bill",
        "sales_invoice",
        "expense",
        "credit_note",
        "debit_note",
        "unknown",
      ]);
      for (const doc of cat.captureDocs) {
        assert.ok(
          allowedDocStatuses.has(doc.status),
          `Invalid capture_documents.status "${doc.status}" for ${doc.fileName}`,
        );
        assert.ok(
          allowedDocKinds.has(doc.kind),
          `Invalid capture_documents.document_kind "${doc.kind}" for ${doc.fileName}`,
        );
      }
    }

    // Company-specific vertical assertions
    const fmcg = DENSE_COMPANY_CATALOGS.fmcg_distributor;
    assert.ok(fmcg.items.some((i) => i.stockHealth === "low"));
    assert.ok(fmcg.items.some((i) => i.stockHealth === "out"));
    assert.ok(fmcg.items.some((i) => Boolean(i.altUnit)));
    assert.ok(fmcg.items.some((i) => Boolean(i.trackExpiry)));

    const mfg = DENSE_COMPANY_CATALOGS.manufacturing_sme;
    assert.ok((mfg.bomLines?.length ?? 0) >= 4);
    assert.ok(mfg.parties.filter((p) => Boolean(p.msmeNumber)).length >= 3);

    const svc = DENSE_COMPANY_CATALOGS.services_agency;
    assert.ok(svc.stagedDrafts.length >= 3);
    assert.ok(svc.parties.some((p) => p.tdsSection === "194J"));
    assert.ok(svc.parties.some((p) => p.tdsSection === "194I"));
    assert.ok(svc.parties.some((p) => p.tdsSection === "194C"));
    assert.ok(svc.parties.some((p) => p.tdsSection === "194H"));
  });
});
