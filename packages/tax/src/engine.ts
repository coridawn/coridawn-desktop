import Decimal from "decimal.js";
import { isUtgstStateCode } from "./gstin";
import {
  allocateExactToTarget,
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  round2,
} from "@coridawn/contracts/money";
import {
  taxDocumentSchema,
  type TaxDocument,
  type TaxEngine,
  type TaxResult,
  type TaxResultLine,
} from "@coridawn/contracts";

ensureMoneyDecimalConfig();

/**
 * A rate is a row the owner picked. The engine never supplies one: it asks for
 * the rows by id and, when a row is missing or unverified, says so instead of
 * guessing. `verified` false (or a dev placeholder) is what the UI reports as
 * "Rates not verified".
 */
export type TaxRateRow = {
  id: string;
  label: string;
  rate: string;
  cess: string;
  hsnSac: string | null;
  verified: boolean;
  devPlaceholder: boolean;
  isReverseCharge: boolean;
  isActive: boolean;
};

export type TaxRateLoader = (
  companyId: string,
  ids: string[],
) => Promise<Map<string, TaxRateRow>>;

const ZERO = "0.00";
/** Money rounds half up to paise, per CAS-007 decision. */
const MONEY = Decimal.ROUND_HALF_UP;

function money(value: Decimal): string {
  return formatMoney(value);
}

function roundToStep(total: Decimal, step: string): Decimal {
  const unit = D(step);
  return total
    .dividedBy(unit)
    .toDecimalPlaces(0, MONEY)
    .times(unit)
    .toDecimalPlaces(2, MONEY);
}

function emptyResult(unresolved: string[]): TaxResult {
  return {
    lines: [],
    taxableValue: ZERO,
    cgst: ZERO,
    sgst: ZERO,
    igst: ZERO,
    cess: ZERO,
    roundOff: ZERO,
    grandTotal: ZERO,
    hasUnverifiedRates: true,
    unresolved,
  };
}

export function createTaxEngine(loadRates: TaxRateLoader): TaxEngine {
  return {
    async computeDocumentTax(document: TaxDocument): Promise<TaxResult> {
      ensureMoneyDecimalConfig();
      const doc = taxDocumentSchema.parse(document);
      const ids = [
        ...new Set(
          doc.lines
            .map((line) => line.taxRateId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const rates =
        ids.length > 0 ? await loadRates(doc.companyId, ids) : new Map();
      const unresolved: string[] = [];
      let hasUnverifiedRates = false;

      const supplyType = doc.supplyType ?? "regular";
      const effectiveRecipientState =
        doc.placeOfSupplyStateCode ?? doc.recipientStateCode;
      const isExportOrSez =
        supplyType === "export_wp" ||
        supplyType === "export_wop" ||
        supplyType === "sez_wp" ||
        supplyType === "sez_wop";
      const isZeroRatedLut =
        supplyType === "export_wop" || supplyType === "sez_wop";
      const isOutwardDoc =
        doc.documentType === "sales" || doc.documentType === "credit_note";

      let taxDisabledReason: string | null = null;
      if (
        isOutwardDoc &&
        (doc.supplierRegistrationType === "composition" ||
          doc.supplierRegistrationType === "unregistered")
      ) {
        taxDisabledReason =
          doc.supplierRegistrationType === "composition"
            ? "Composition taxpayer (CGST Act Sec. 10) cannot collect GST; issued as Bill of Supply (0% tax)."
            : "Unregistered supplier cannot collect GST; supply carries 0% tax.";
      } else if (
        !isOutwardDoc &&
        !doc.isReverseCharge &&
        (doc.supplierRegistrationType === "composition" ||
          doc.supplierRegistrationType === "unregistered")
      ) {
        taxDisabledReason =
          doc.supplierRegistrationType === "composition"
            ? "Purchase from Composition supplier carries 0% GST and no ITC eligibility (CGST Act Sec. 10/17)."
            : "Purchase from Unregistered supplier carries 0% forward GST (enable Reverse Charge if RCM applies).";
      }

      const stateKnown = isExportOrSez
        ? Boolean(doc.supplierStateCode)
        : Boolean(doc.supplierStateCode) && Boolean(effectiveRecipientState);
      const interState =
        isExportOrSez ||
        (stateKnown && doc.supplierStateCode !== effectiveRecipientState);
      const isUtgst =
        !interState && stateKnown && isUtgstStateCode(doc.supplierStateCode);
      if (
        !stateKnown &&
        ids.length > 0 &&
        !isZeroRatedLut &&
        !taxDisabledReason
      ) {
        unresolved.push(
          "Supplier or recipient state is missing, so intra-state and inter-state tax cannot be decided. Add the party's state.",
        );
      }

      let hasReverseChargeRate = Boolean(doc.isReverseCharge);

      type WorkingLine = {
        idx: number;
        lineId: string;
        nominal: Decimal;
        taxRateId: string | null;
        taxable: Decimal;
        ratePercent: Decimal;
        cessPercent: Decimal;
        effectiveZero: boolean;
        verified: boolean;
        skipTax: boolean;
        cgst: Decimal;
        sgst: Decimal;
        igst: Decimal;
        cess: Decimal;
      };

      const working: WorkingLine[] = doc.lines.map((line, idx) => {
        const nominal = D(line.taxableValue);
        if (!line.taxRateId) {
          return {
            idx,
            lineId: line.lineId,
            nominal,
            taxRateId: null,
            taxable: round2(nominal),
            ratePercent: D(0),
            cessPercent: D(0),
            effectiveZero: true,
            verified: true,
            skipTax: true,
            cgst: D(0),
            sgst: D(0),
            igst: D(0),
            cess: D(0),
          };
        }
        const rate = rates.get(line.taxRateId);
        if (!rate) {
          unresolved.push(
            `Tax rate ${line.taxRateId} was not found, so this line carries no tax.`,
          );
          hasUnverifiedRates = true;
          return {
            idx,
            lineId: line.lineId,
            nominal,
            taxRateId: line.taxRateId,
            taxable: round2(nominal),
            ratePercent: D(0),
            cessPercent: D(0),
            effectiveZero: true,
            verified: false,
            skipTax: true,
            cgst: D(0),
            sgst: D(0),
            igst: D(0),
            cess: D(0),
          };
        }
        const verified = rate.verified && !rate.devPlaceholder;
        if (!verified) hasUnverifiedRates = true;
        if (!rate.isActive) {
          unresolved.push(
            `Tax rate "${rate.label}" is inactive and was not applied.`,
          );
          return {
            idx,
            lineId: line.lineId,
            nominal,
            taxRateId: line.taxRateId,
            taxable: round2(nominal),
            ratePercent: D(0),
            cessPercent: D(0),
            effectiveZero: true,
            verified,
            skipTax: true,
            cgst: D(0),
            sgst: D(0),
            igst: D(0),
            cess: D(0),
          };
        }
        if (!stateKnown && !isZeroRatedLut && !taxDisabledReason) {
          return {
            idx,
            lineId: line.lineId,
            nominal,
            taxRateId: line.taxRateId,
            taxable: round2(nominal),
            ratePercent: D(rate.rate),
            cessPercent: D(rate.cess),
            effectiveZero: true,
            verified,
            skipTax: true,
            cgst: D(0),
            sgst: D(0),
            igst: D(0),
            cess: D(0),
          };
        }

        if (rate.isReverseCharge) {
          hasReverseChargeRate = true;
        }

        const effectiveZero = Boolean(taxDisabledReason) || isZeroRatedLut;
        const ratePercent = effectiveZero ? D(0) : D(rate.rate);
        const cessPercent = effectiveZero ? D(0) : D(rate.cess);

        return {
          idx,
          lineId: line.lineId,
          nominal,
          taxRateId: line.taxRateId,
          taxable: round2(nominal),
          ratePercent,
          cessPercent,
          effectiveZero,
          verified,
          skipTax: false,
          cgst: D(0),
          sgst: D(0),
          igst: D(0),
          cess: D(0),
        };
      });

      // Group taxable lines into rate buckets so bucket tax agrees with aggregate
      // taxable * rate (no systematic penny drift) while sum(line tax) === bucket tax.
      const buckets = new Map<string, WorkingLine[]>();
      for (const item of working) {
        if (item.skipTax) continue;
        const key = `${item.ratePercent.toString()}|${item.cessPercent.toString()}|${item.effectiveZero ? "0" : "1"}`;
        const arr = buckets.get(key) ?? [];
        arr.push(item);
        buckets.set(key, arr);
      }

      for (const bucketLines of buckets.values()) {
        const sample = bucketLines[0]!;
        const combinedPct = sample.ratePercent
          .plus(sample.cessPercent)
          .dividedBy(100);
        if (doc.isTaxInclusive && !sample.effectiveZero && combinedPct.gt(0)) {
          const divisor = D(1).plus(combinedPct);
          const bucketInclusive = bucketLines.reduce(
            (s, l) => s.plus(l.nominal),
            D(0),
          );
          const exactBases = bucketLines.map((l) =>
            l.nominal.dividedBy(divisor),
          );
          const targetBucketBase = round2(bucketInclusive.dividedBy(divisor));
          // Assign rounded bases to first n-1 lines and deterministic remainder to last line
          let prefixSum = D(0);
          for (let i = 0; i < bucketLines.length - 1; i += 1) {
            const b = round2(exactBases[i]!);
            bucketLines[i]!.taxable = b;
            prefixSum = prefixSum.plus(b);
          }
          bucketLines[bucketLines.length - 1]!.taxable = round2(
            targetBucketBase.minus(prefixSum),
          );
        }

        const bucketTaxable = bucketLines.reduce(
          (s, l) => s.plus(l.taxable),
          D(0),
        );

        const exactCess = bucketLines.map((l) =>
          l.taxable.times(l.cessPercent).dividedBy(100),
        );
        const targetBucketCess = round2(
          bucketTaxable.times(sample.cessPercent).dividedBy(100),
        );
        const allocCess = allocateExactToTarget(exactCess, targetBucketCess, 2);
        for (let i = 0; i < bucketLines.length; i += 1) {
          bucketLines[i]!.cess = allocCess[i]!;
        }

        if (interState) {
          const exactIgst = bucketLines.map((l) =>
            l.taxable.times(l.ratePercent).dividedBy(100),
          );
          const targetBucketIgst = round2(
            bucketTaxable.times(sample.ratePercent).dividedBy(100),
          );
          const allocIgst = allocateExactToTarget(
            exactIgst,
            targetBucketIgst,
            2,
          );
          for (let i = 0; i < bucketLines.length; i += 1) {
            bucketLines[i]!.igst = allocIgst[i]!;
          }
        } else {
          // GSTN rule: intra-state CGST and SGST/UTGST must be equal (half rate each).
          const halfRate = sample.ratePercent.dividedBy(2);
          const exactHalf = bucketLines.map((l) =>
            l.taxable.times(halfRate).dividedBy(100),
          );
          const targetBucketHalf = round2(
            bucketTaxable.times(halfRate).dividedBy(100),
          );
          const allocHalf = allocateExactToTarget(
            exactHalf,
            targetBucketHalf,
            2,
          );
          for (let i = 0; i < bucketLines.length; i += 1) {
            bucketLines[i]!.cgst = allocHalf[i]!;
            bucketLines[i]!.sgst = allocHalf[i]!;
          }
        }

        // For tax-inclusive pricing, absorb any 1-paisa back-calculation residual onto
        // the last line's taxable value so sum(line totals) === inclusive total cleanly.
        if (
          doc.isTaxInclusive &&
          !sample.effectiveZero &&
          bucketLines.length > 0
        ) {
          const targetInclusive = round2(
            bucketLines.reduce((s, l) => s.plus(l.nominal), D(0)),
          );
          const computedBucketTotal = bucketLines.reduce(
            (s, l) =>
              s
                .plus(l.taxable)
                .plus(l.cgst)
                .plus(l.sgst)
                .plus(l.igst)
                .plus(l.cess),
            D(0),
          );
          const residual = round2(targetInclusive.minus(computedBucketTotal));
          if (!residual.isZero()) {
            const last = bucketLines[bucketLines.length - 1]!;
            last.taxable = round2(last.taxable.plus(residual));
          }
        }
      }

      const lines: TaxResultLine[] = working.map((w) => ({
        lineId: w.lineId,
        taxableValue: money(w.taxable),
        cgst: money(w.cgst),
        sgst: money(w.sgst),
        igst: money(w.igst),
        cess: money(w.cess),
        total: money(
          w.taxable.plus(w.cgst).plus(w.sgst).plus(w.igst).plus(w.cess),
        ),
        taxRateId: w.taxRateId,
        ratePercent: w.skipTax
          ? w.ratePercent.isZero()
            ? ZERO
            : formatMoney(w.ratePercent)
          : w.effectiveZero
            ? ZERO
            : formatMoney(w.ratePercent),
        rateVerified: w.verified,
      }));

      if (lines.length === 0) return emptyResult(unresolved);

      const sum = (pick: (line: TaxResultLine) => string) =>
        lines.reduce(
          (total, line) => total.plus(new Decimal(pick(line))),
          new Decimal(0),
        );
      const taxableValue = sum((line) => line.taxableValue);
      const cgst = sum((line) => line.cgst);
      const sgst = sum((line) => line.sgst);
      const igst = sum((line) => line.igst);
      const cess = sum((line) => line.cess);
      const rawTotal = taxableValue.plus(cgst).plus(sgst).plus(igst).plus(cess);
      const rounded = doc.roundOffTo
        ? roundToStep(rawTotal, doc.roundOffTo)
        : rawTotal.toDecimalPlaces(2, MONEY);
      const rawRoundOff = rounded.minus(rawTotal);
      // A sub-paise difference is not a round-off, and "-0.00" is not a figure.
      const roundOff = rawRoundOff.abs().lessThan(new Decimal("0.005"))
        ? new Decimal(0)
        : rawRoundOff;

      return {
        lines,
        taxableValue: money(taxableValue),
        cgst: money(cgst),
        sgst: money(sgst),
        igst: money(igst),
        cess: money(cess),
        roundOff: money(roundOff),
        grandTotal: money(rounded),
        hasUnverifiedRates,
        unresolved,
        isInterState: interState,
        isUtgst,
        supplyType,
        isReverseCharge: hasReverseChargeRate,
        taxDisabledReason,
      };
    },
  };
}
