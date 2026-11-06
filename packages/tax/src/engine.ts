import Decimal from "decimal.js";
import {
  taxDocumentSchema,
  type TaxDocument,
  type TaxEngine,
  type TaxResult,
  type TaxResultLine,
} from "@indisoftpro/contracts";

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
  return value.toDecimalPlaces(2, MONEY).toFixed(2);
}

function roundToStep(total: Decimal, step: string): Decimal {
  const unit = new Decimal(step);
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

      const stateKnown =
        Boolean(doc.supplierStateCode) && Boolean(doc.recipientStateCode);
      const interState =
        stateKnown && doc.supplierStateCode !== doc.recipientStateCode;
      if (!stateKnown && ids.length > 0) {
        unresolved.push(
          "Supplier or recipient state is missing, so intra-state and inter-state tax cannot be decided. Add the party's state.",
        );
      }

      const lines: TaxResultLine[] = doc.lines.map((line) => {
        const nominal = new Decimal(line.taxableValue);
        if (!line.taxRateId) {
          return {
            lineId: line.lineId,
            taxableValue: money(nominal),
            cgst: ZERO,
            sgst: ZERO,
            igst: ZERO,
            cess: ZERO,
            total: money(nominal),
            taxRateId: null,
            ratePercent: ZERO,
            rateVerified: true,
          };
        }
        const rate = rates.get(line.taxRateId);
        if (!rate) {
          unresolved.push(
            `Tax rate ${line.taxRateId} was not found, so this line carries no tax.`,
          );
          hasUnverifiedRates = true;
          return {
            lineId: line.lineId,
            taxableValue: money(nominal),
            cgst: ZERO,
            sgst: ZERO,
            igst: ZERO,
            cess: ZERO,
            total: money(nominal),
            taxRateId: line.taxRateId,
            ratePercent: ZERO,
            rateVerified: false,
          };
        }
        const verified = rate.verified && !rate.devPlaceholder;
        if (!verified) hasUnverifiedRates = true;
        if (!rate.isActive) {
          unresolved.push(
            `Tax rate "${rate.label}" is inactive and was not applied.`,
          );
          return {
            lineId: line.lineId,
            taxableValue: money(nominal),
            cgst: ZERO,
            sgst: ZERO,
            igst: ZERO,
            cess: ZERO,
            total: money(nominal),
            taxRateId: line.taxRateId,
            ratePercent: ZERO,
            rateVerified: verified,
          };
        }
        if (!stateKnown) {
          return {
            lineId: line.lineId,
            taxableValue: money(nominal),
            cgst: ZERO,
            sgst: ZERO,
            igst: ZERO,
            cess: ZERO,
            total: money(nominal),
            taxRateId: line.taxRateId,
            ratePercent: rate.rate,
            rateVerified: verified,
          };
        }

        const ratePercent = new Decimal(rate.rate);
        const cessPercent = new Decimal(rate.cess);
        const combined = ratePercent.plus(cessPercent).dividedBy(100);

        const taxable = doc.isTaxInclusive
          ? nominal.dividedBy(new Decimal(1).plus(combined))
          : nominal;
        const lineTaxable = new Decimal(money(taxable));
        // Tax on the rounded taxable value, so the printed lines add up.
        const tax = lineTaxable.times(ratePercent).dividedBy(100);
        const cess = lineTaxable.times(cessPercent).dividedBy(100);

        const taxMoney = new Decimal(money(tax));
        const cessMoney = money(cess);
        let cgst = "0.00";
        let sgst = "0.00";
        let igst = "0.00";
        if (interState) {
          igst = money(taxMoney);
        } else {
          cgst = money(taxMoney.dividedBy(2));
          sgst = money(taxMoney.minus(new Decimal(cgst)));
        }
        return {
          lineId: line.lineId,
          taxableValue: money(lineTaxable),
          cgst,
          sgst,
          igst,
          cess: cessMoney,
          total: money(lineTaxable.plus(taxMoney).plus(cess)),
          taxRateId: line.taxRateId,
          ratePercent: rate.rate,
          rateVerified: verified,
        };
      });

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
      };
    },
  };
}
