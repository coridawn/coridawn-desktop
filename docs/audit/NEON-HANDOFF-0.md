# Neon Handoff 0 — Invariants, Contracts & Verification Harness

> Depends on [ACCOUNTING-AUDIT.md](file:///d:/coridawn/coridawn-desktop/docs/audit/ACCOUNTING-AUDIT.md).
> Defines the invariant catalogue, typed contracts, ESLint Money Law gate, and shared `@indisoftpro/testing` harness that Phase 1+ Neon prompts must mirror and extend.

---

## 1. Exact File Paths & Exports

### 1.1 Invariant Catalogue
- **File**: [docs/INVARIANTS.md](file:///d:/coridawn/coridawn-desktop/docs/INVARIANTS.md)
- **Contents**: Formal definitions (`Statement`, `Scope`, `Test Strategy`, `Owning Package`, `Audit Ref`) for invariants `I1` through `I20`.

### 1.2 Persistence-Parity Contract (`@indisoftpro/contracts`)
- **Files**:
  - [packages/contracts/src/field-registry/types.ts](file:///d:/coridawn/coridawn-desktop/packages/contracts/src/field-registry/types.ts)
  - [packages/contracts/src/field-registry/registry.ts](file:///d:/coridawn/coridawn-desktop/packages/contracts/src/field-registry/registry.ts)
  - [packages/contracts/src/field-registry/index.ts](file:///d:/coridawn/coridawn-desktop/packages/contracts/src/field-registry/index.ts)
  - Re-exported from [packages/contracts/src/index.ts](file:///d:/coridawn/coridawn-desktop/packages/contracts/src/index.ts) and subpath `@indisoftpro/contracts/field-registry`.
- **Exports**:
  - Types: `FieldKind`, `FieldPersistence`, `FieldRoundTripMode`, `FieldEntity`, `FieldSpec`
  - Values/helpers: `FIELD_REGISTRY` (currently empty `[]` — intentional stub), `getFieldSpecsForEntity(entity)`, `getStoredFieldSpecs(entity?)`

### 1.3 Document-Type Capabilities Contract (`@indisoftpro/contracts`)
- **Files**:
  - [packages/contracts/src/doc-type-capabilities/types.ts](file:///d:/coridawn/coridawn-desktop/packages/contracts/src/doc-type-capabilities/types.ts)
  - [packages/contracts/src/doc-type-capabilities/examples.ts](file:///d:/coridawn/coridawn-desktop/packages/contracts/src/doc-type-capabilities/examples.ts)
  - [packages/contracts/src/doc-type-capabilities/index.ts](file:///d:/coridawn/coridawn-desktop/packages/contracts/src/doc-type-capabilities/index.ts)
  - Re-exported from [packages/contracts/src/index.ts](file:///d:/coridawn/coridawn-desktop/packages/contracts/src/index.ts) and subpath `@indisoftpro/contracts/doc-type-capabilities`.
- **Exports**:
  - Types: `DocVoucherType`, `DocFieldKey`, `DocGstDocumentKind`, `DocEffectTemplateId`, `DocCapabilitiesFieldConfig`, `DocTypeCapabilities`
  - Worked example & registry: `CREDIT_NOTE_CAPABILITIES`, `DOC_TYPE_CAPABILITIES_REGISTRY` (`Partial<Record<DocVoucherType, DocTypeCapabilities>>`)

### 1.4 ESLint Money Law Rule (`@indisoftpro/config`)
- **Files**:
  - [packages/config/eslint/no-js-number-money.js](file:///d:/coridawn/coridawn-desktop/packages/config/eslint/no-js-number-money.js) (subpath export `@indisoftpro/config/eslint/money-rule`)
  - Registered as `"indisoftpro/no-js-number-money"` in [packages/config/eslint/index.js](file:///d:/coridawn/coridawn-desktop/packages/config/eslint/index.js)
  - RuleTester tests in [packages/config/eslint/__tests__/no-js-number-money.test.js](file:///d:/coridawn/coridawn-desktop/packages/config/eslint/__tests__/no-js-number-money.test.js)
- **Scoped directories**:
  - `packages/kernel/src/**`
  - `packages/tax/src/**`
  - `packages/services/src/{stock,billwise,cpc,charges,transactions}/**`
  - `packages/testing/src/**`
  - Excludes `__tests__/`, `test/audit/`, `__fixtures__/`, `*.test.*`, `*.spec.*`.
- **Rollout state for Neon**:
  - Currently `"warn"` in `base` because legacy code in `kernel`, `tax`, and `services` contains pre-existing `parseFloat`/`Number(`/`.toFixed`/`Math.round` violations flagged in `ACCOUNTING-AUDIT.md`.
  - Already `"error"` in [packages/testing/eslint.config.js](file:///d:/coridawn/coridawn-desktop/packages/testing/eslint.config.js).
  - As each package's money paths are refactored to Decimal-only in Phases 1–4, flip `"indisoftpro/no-js-number-money": "error"` per package in its `eslint.config.js` (and globally in `base` once clean).

### 1.5 Shared Verification Harness (`@indisoftpro/testing`)
- **Package**: `packages/testing` (`@indisoftpro/testing`)
- **Files & exports** (also exported from `@indisoftpro/testing`):
  - `@indisoftpro/testing` ([src/index.ts](file:///d:/coridawn/coridawn-desktop/packages/testing/src/index.ts))
  - `@indisoftpro/testing/fixtures` ([src/fixtures.ts](file:///d:/coridawn/coridawn-desktop/packages/testing/src/fixtures.ts)): `FixturesBuilder`, `createAccountingFixture`, plus `AccountingFixtureBundle`, `FixtureTenant`, `FixtureLedger`, `FixtureGodown`, `FixtureStockItem`, `FixtureVoucher`, `FixtureVoucherLine`, `FixtureChargeLine`, `FixtureTaxBucket`
  - `@indisoftpro/testing/assertions` ([src/assertions.ts](file:///d:/coridawn/coridawn-desktop/packages/testing/src/assertions.ts)): `InvariantViolationError`, `assertBooksBalanced`, `assertSubledgerTiesToGL`, `assertCpcEqualsGl`, `assertReplayEquivalence`, `assertNoSilentCap`, `CpcLineCheckInput`, `CpcAllocationCheckInput`, `StockReplayState`, `PagedReportResponse`
  - `@indisoftpro/testing/fast-check` ([src/fast-check.ts](file:///d:/coridawn/coridawn-desktop/packages/testing/src/fast-check.ts)): `fc`, `FC_DEFAULT_PARAMS`, `GST_STANDARD_RATES`, `VALID_GST_STATE_CODES`, `arbPositiveMoney`, `arbNonNegativeMoney`, `arbPositiveQty`, `arbGstRatePct`, `arbGstStateCode`, `arbIsoDateInFy2627`, `arbPositiveWeights`
  - `@indisoftpro/testing/parity` ([src/parity.ts](file:///d:/coridawn/coridawn-desktop/packages/testing/src/parity.ts)): `REQUIRED_PARITY_ENTITIES`, `verifyParityRegistry`, `ParityVerificationResult`
  - Decimal helpers ([src/decimal-config.ts](file:///d:/coridawn/coridawn-desktop/packages/testing/src/decimal-config.ts)): `ensureMoneyDecimalConfig`, `D`, `formatFixed`, `formatMoney`, `formatQty`

### 1.6 Root Verification Scripts
- `pnpm verify:invariants` -> runs `@indisoftpro/testing` `scripts/verify-invariants.ts` (verifies Decimal config, core accounting fixtures, `assertBooksBalanced`, and harness tests).
- `pnpm verify:parity` -> runs `@indisoftpro/testing` `scripts/verify-parity.ts` (loads `FIELD_REGISTRY` via `verifyParityRegistry()` and exits non-zero until all `REQUIRED_PARITY_ENTITIES` — `company`, `account`, `godown`, `stock_item`, `voucher`, `voucher_line` — are registered with valid `stored` paths).

---

## 2. Example Usage for Phase 1+ Prompts

```ts
import {
  CREDIT_NOTE_CAPABILITIES,
  type FieldSpec,
} from "@indisoftpro/contracts";
import {
  FixturesBuilder,
  assertBooksBalanced,
  assertCpcEqualsGl,
  assertNoSilentCap,
  assertReplayEquivalence,
  assertSubledgerTiesToGL,
  arbPositiveMoney,
  FC_DEFAULT_PARAMS,
  fc,
} from "@indisoftpro/testing";

// 1. Registering a stored field in FIELD_REGISTRY
const itemNameSpec: FieldSpec = {
  entity: "stock_item",
  key: "name",
  label: "Item Name",
  kind: "text",
  ui: { formPath: "name", component: "Input" },
  api: { zodPath: "name" },
  db: { table: "stock_items", column: "name" },
  persistence: "stored",
  roundTrip: "exact",
};

// 2. Checking capability-driven voucher UI/validation
if (CREDIT_NOTE_CAPABILITIES.gst.originalInvoiceLinkRequired) {
  // require originalInvoiceNumber & originalInvoiceDate
}

// 3. Building balanced fixtures & asserting invariants
const bundle = new FixturesBuilder()
  .addStandardLedgers()
  .addGodown({ name: "Main Location", isDefault: true })
  .addItem({ name: "Wire Coil", openingQuantity: "10.0000", openingRate: "100.00" })
  .addBalancedSalesVoucher({ taxableAmount: "1000.00", gstRatePct: "18.00" })
  .build();

assertBooksBalanced(bundle.vouchers);
assertSubledgerTiesToGL("1000.00", "1000.00", "Stock-in-Hand vs GL");
assertCpcEqualsGl({
  pnlLines: [{ lineId: "l1", pnlAmount: "1000.00" }],
  allocations: [{ voucherLineId: "l1", costCentreId: "cc1", amount: "1000.00" }],
});
assertNoSilentCap({ rows: bundle.items, totalCount: bundle.items.length, offset: 0, limit: null });

// 4. Property testing with fast-check
fc.assert(
  fc.property(arbPositiveMoney(), (taxableAmount) => {
    const propBundle = new FixturesBuilder()
      .addBalancedSalesVoucher({ taxableAmount })
      .build();
    assertBooksBalanced(propBundle.vouchers);
  }),
  FC_DEFAULT_PARAMS,
);
```

---

## 3. Handoff Expectations for Later Phases

1. Populate `FIELD_REGISTRY` in `packages/contracts/src/field-registry/registry.ts` entity-by-entity so `pnpm verify:parity` turns green, and wire a shared Zod/Drizzle round-trip test for every `"stored"` `FieldSpec` (Invariant `I12`).
2. Complete all 13 `DocVoucherType` entries in `DOC_TYPE_CAPABILITIES_REGISTRY` and delete hardcoded per-form field visibility/terms/explanation branches (Invariant `I20`).
3. Extend `pnpm verify:invariants` with live DB/engine property suites (kernel ledger postings, stock FIFO/WAvg replay, bill-wise reconciliation, CPC conservation, GSTR-1/3B totals, multi-tenant RLS isolation) as each module is remediated.
4. Upgrade `"indisoftpro/no-js-number-money"` to `"error"` package-by-package as legacy `.toFixed()`/`parseFloat`/`Math.round`/`Number()` calls are replaced with `Decimal`.
