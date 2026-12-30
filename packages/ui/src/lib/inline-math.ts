import Decimal from "decimal.js";

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/**
 * Pure recursive-descent Decimal.js arithmetic expression evaluator.
 * Supports optional leading `=`, `+`, `-`, `*`, `/`, parentheses, commas, `₹`,
 * and Indian shorthand suffixes (`K` = 1e3, `L` = 1e5, `CR` = 1e7).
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

/** Formats a decimal string using Indian digit grouping (e.g. `1,25,000.00`). */
export function formatIndianDecimalString(raw: string, decimals = 2): string {
  const cleaned = (raw ?? "").trim().replace(/,/g, "");
  if (!cleaned) return "";
  try {
    const dec = new D(cleaned);
    if (!dec.isFinite()) return raw;
    const fixed = dec
      .abs()
      .toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP)
      .toFixed(decimals);
    const [intPart = "0", decPart] = fixed.split(".");
    const grouped =
      intPart.length <= 3
        ? intPart
        : `${intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${intPart.slice(-3)}`;
    const sign = dec.isNegative() && !dec.isZero() ? "-" : "";
    return decPart !== undefined
      ? `${sign}${grouped}.${decPart}`
      : `${sign}${grouped}`;
  } catch {
    return raw;
  }
}
