import Decimal from "decimal.js";

/**
 * Pure Decimal.js multi-mode discount & inline arithmetic engine.
 * Precision 40, ROUND_HALF_UP per Coridawn Money Law. Zero JS floating-point math.
 */
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type DiscountType = "percent" | "flat" | "per_unit" | "free_qty";

export interface LineDiscountInput {
  qty: string | null | undefined;
  rate: string | null | undefined;
  discountType?: DiscountType | null;
  discountValue?: string | null;
  freeQty?: string | null;
}

export interface LineDiscountResult {
  grossAmount: string;
  discountAmount: string;
  taxableBase: string;
  billedQty: string;
  stockQty: string;
  effectiveDiscountPercent: string;
}

function safeDec(value: string | null | undefined): Decimal {
  const trimmed = (value ?? "").trim().replace(/,/g, "");
  if (!trimmed) return new D(0);
  try {
    const parsed = new D(trimmed);
    return parsed.isFinite() ? parsed : new D(0);
  } catch {
    return new D(0);
  }
}

function clampNonNeg(value: Decimal): Decimal {
  return value.isNegative() ? new D(0) : value;
}

/**
 * Computes line gross, discount deduction, taxable base, billed qty, stock qty,
 * and effective discount percentage across all 4 modes:
 * - `percent` (`%`): percentage off line gross (`qty * rate * (value / 100)`)
 * - `flat` (`₹`): fixed currency deduction capped at gross
 * - `per_unit` (`₹/u`): fixed deduction per billed unit (`min(value * qty, gross)`)
 * - `free_qty` (`+Free`): scheme qty — bills paid qty only, moves `qty + freeQty` in stock
 */
export function computeLineDiscount(
  input: LineDiscountInput,
): LineDiscountResult {
  const billedQty = clampNonNeg(safeDec(input.qty));
  const rate = clampNonNeg(safeDec(input.rate));
  const gross = billedQty.times(rate);
  const mode: DiscountType = input.discountType ?? "percent";
  const val = clampNonNeg(safeDec(input.discountValue));
  const freeQtyInput =
    mode === "free_qty"
      ? clampNonNeg(
          safeDec(
            input.freeQty && input.freeQty.trim() !== ""
              ? input.freeQty
              : input.discountValue,
          ),
        )
      : new D(0);

  let discount = new D(0);
  let stockQty = billedQty;
  let effectivePct = new D(0);

  if (mode === "percent") {
    const cappedPct = Decimal.min(val, new D(100));
    discount = gross.times(cappedPct).div(100);
    effectivePct = cappedPct;
  } else if (mode === "flat") {
    discount = Decimal.min(val, gross);
    effectivePct = gross.gt(0) ? discount.times(100).div(gross) : new D(0);
  } else if (mode === "per_unit") {
    discount = Decimal.min(val.times(billedQty), gross);
    effectivePct = gross.gt(0) ? discount.times(100).div(gross) : new D(0);
  } else if (mode === "free_qty") {
    discount = new D(0);
    stockQty = billedQty.plus(freeQtyInput);
    effectivePct = stockQty.gt(0)
      ? freeQtyInput.times(100).div(stockQty)
      : new D(0);
  }

  const roundedGross = gross.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const roundedDiscount = Decimal.min(
    discount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
    roundedGross,
  );
  const taxableBase = clampNonNeg(roundedGross.minus(roundedDiscount));

  return {
    grossAmount: roundedGross.toFixed(2),
    discountAmount: roundedDiscount.toFixed(2),
    taxableBase: taxableBase.toFixed(2),
    billedQty: billedQty.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
    stockQty: stockQty.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
    effectiveDiscountPercent: effectivePct
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toFixed(2),
  };
}

export type DocumentDiscountMode = "percent" | "flat";

export interface DocumentDiscountInput {
  subtotal: string;
  taxTotal: string;
  tradeDiscountMode?: DocumentDiscountMode;
  tradeDiscountValue?: string | null;
  cashDiscountMode?: DocumentDiscountMode;
  cashDiscountValue?: string | null;
}

export interface DocumentDiscountResult {
  tradeDiscountAmount: string;
  taxableSubtotal: string;
  cashDiscountAmount: string;
  netPayable: string;
}

/**
 * CGST Sec. 15 document-level discount helper:
 * - Pre-tax trade discount reduces the taxable value before GST.
 * - Post-tax cash (early-payment) discount reduces the net payable after GST.
 */
export function computeDocumentDiscount(
  input: DocumentDiscountInput,
): DocumentDiscountResult {
  const subtotal = clampNonNeg(safeDec(input.subtotal));
  const taxTotal = clampNonNeg(safeDec(input.taxTotal));

  const tradeVal = clampNonNeg(safeDec(input.tradeDiscountValue));
  const rawTrade =
    (input.tradeDiscountMode ?? "flat") === "percent"
      ? subtotal.times(Decimal.min(tradeVal, new D(100))).div(100)
      : tradeVal;
  const tradeDiscount = Decimal.min(
    rawTrade.toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
    subtotal,
  );
  const taxableSubtotal = clampNonNeg(subtotal.minus(tradeDiscount));

  const grossAfterTax = taxableSubtotal.plus(taxTotal);
  const cashVal = clampNonNeg(safeDec(input.cashDiscountValue));
  const rawCash =
    (input.cashDiscountMode ?? "flat") === "percent"
      ? grossAfterTax.times(Decimal.min(cashVal, new D(100))).div(100)
      : cashVal;
  const cashDiscount = Decimal.min(
    rawCash.toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
    grossAfterTax,
  );
  const netPayable = clampNonNeg(grossAfterTax.minus(cashDiscount));

  return {
    tradeDiscountAmount: tradeDiscount.toFixed(2),
    taxableSubtotal: taxableSubtotal.toFixed(2),
    cashDiscountAmount: cashDiscount.toFixed(2),
    netPayable: netPayable.toFixed(2),
  };
}

/**
 * Pure recursive-descent Decimal.js arithmetic expression evaluator.
 * Supports optional leading `=`, `+`, `-`, `*`, `/`, parentheses, commas,
 * and Indian shorthand suffixes (`K` = 1e3, `L` = 1e5, `CR` = 1e7).
 * Zero `eval()`, zero JS floating-point arithmetic.
 */
export function evaluateInlineMathExpression(
  raw: string,
  decimals = 2,
): string | null {
  const cleaned = raw
    .trim()
    .replace(/^=/, "")
    .replace(/,/g, "")
    .replace(/₹/g, "")
    .trim();
  if (!cleaned) return null;

  // Reject any unexpected characters early.
  if (!/^[0-9+\-*/().\sKkLlCcRr]+$/.test(cleaned)) return null;

  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if ("+-*/()".includes(ch)) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    // Number with optional Indian magnitude suffix (K, L, CR)
    const numMatch = /^[0-9]*\.?[0-9]+(?:[Cc][Rr]|[KkLl])?/.exec(
      cleaned.slice(i),
    );
    if (!numMatch) return null;
    tokens.push(numMatch[0]);
    i += numMatch[0].length;
  }

  if (tokens.length === 0) return null;

  let pos = 0;

  function parseNumberToken(tok: string): Decimal | null {
    const m = /^([0-9]*\.?[0-9]+)([Cc][Rr]|[KkLl])?$/.exec(tok);
    if (!m) return null;
    let value: Decimal;
    try {
      value = new D(m[1]!);
    } catch {
      return null;
    }
    const suffix = m[2]?.toLowerCase();
    if (suffix === "k") value = value.times(1000);
    else if (suffix === "l") value = value.times(100000);
    else if (suffix === "cr") value = value.times(10000000);
    return value;
  }

  function parseExpr(): Decimal | null {
    let left = parseTerm();
    if (left === null) return null;
    while (
      pos < tokens.length &&
      (tokens[pos] === "+" || tokens[pos] === "-")
    ) {
      const op = tokens[pos++]!;
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left.plus(right) : left.minus(right);
    }
    return left;
  }

  function parseTerm(): Decimal | null {
    let left = parseFactor();
    if (left === null) return null;
    while (
      pos < tokens.length &&
      (tokens[pos] === "*" || tokens[pos] === "/")
    ) {
      const op = tokens[pos++]!;
      const right = parseFactor();
      if (right === null) return null;
      if (op === "/") {
        if (right.isZero()) return null;
        left = left.div(right);
      } else {
        left = left.times(right);
      }
    }
    return left;
  }

  function parseFactor(): Decimal | null {
    if (pos >= tokens.length) return null;
    const tok = tokens[pos]!;
    if (tok === "+") {
      pos += 1;
      return parseFactor();
    }
    if (tok === "-") {
      pos += 1;
      const val = parseFactor();
      return val === null ? null : val.negated();
    }
    if (tok === "(") {
      pos += 1;
      const inner = parseExpr();
      if (inner === null || tokens[pos] !== ")") return null;
      pos += 1;
      return inner;
    }
    pos += 1;
    return parseNumberToken(tok);
  }

  const result = parseExpr();
  if (result === null || pos !== tokens.length || !result.isFinite()) {
    return null;
  }
  return result
    .toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP)
    .toFixed(decimals);
}
