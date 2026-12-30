import Decimal from "decimal.js";

/**
 * Pure, Decimal.js-only helpers behind the item "Pack sizes" editor.
 * ONE place derives every displayed factor / example so the UI can never show
 * a stale `= 1 Pcs` or `6 Pcs = 6 Dozen` again.
 */

export type PackRole = "both" | "purchase" | "sales" | "packaging";

export interface PackRowInput {
  altUnitId: string;
  /** Unit this pack is measured in (base unit id or another pack's unit id). */
  parentUnitId: string | null;
  /** Raw text the user typed: how many `parent` units make one pack. */
  parentFactor: string | null;
  role?: PackRole | string | null;
}

export interface PackRowResolved {
  altUnitId: string;
  /** Exact factor to the base unit, or null when the row is not valid yet. */
  factorToBase: Decimal | null;
  error: string | null;
}

export function formatUnitLabel(
  name: string | null | undefined,
  symbol: string | null | undefined,
): string {
  const n = (name ?? "").trim();
  const s = (symbol ?? "").trim();
  if (!n) return s;
  if (!s || n.toLowerCase() === s.toLowerCase()) return n;
  return `${n} (${s})`;
}

export function parsePackFactor(
  raw: string | null | undefined,
): { ok: true; value: Decimal } | { ok: false; message: string } {
  const s = (raw ?? "").trim();
  if (!s) return { ok: false, message: "Enter how many units make one pack." };
  let d: Decimal;
  try {
    d = new Decimal(s);
  } catch {
    return { ok: false, message: "Enter a valid number." };
  }
  if (!d.isFinite() || d.lte(0)) {
    return { ok: false, message: "Quantity must be greater than 0." };
  }
  if (d.decimalPlaces() > 6) {
    return { ok: false, message: "Use at most 6 decimal places." };
  }
  return { ok: true, value: d };
}

/** True when making `parentId` the reference of `altUnitId` would loop. */
export function wouldCreateCycle(
  rows: ReadonlyArray<PackRowInput>,
  altUnitId: string,
  parentId: string | null,
  baseUnitId: string | null,
): boolean {
  if (!parentId || parentId === baseUnitId) return false;
  if (parentId === altUnitId) return true;
  const parentOf = new Map(rows.map((r) => [r.altUnitId, r.parentUnitId]));
  const seen = new Set<string>([altUnitId]);
  let cursor: string | null | undefined = parentId;
  while (cursor && cursor !== baseUnitId) {
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = parentOf.get(cursor);
  }
  return false;
}

/** Resolves every pack to the base unit, recursively, with per-row errors. */
export function resolvePackRows(
  baseUnitId: string | null,
  rows: ReadonlyArray<PackRowInput>,
): PackRowResolved[] {
  const byId = new Map(rows.map((r) => [r.altUnitId, r]));
  const memo = new Map<string, PackRowResolved>();

  const resolve = (id: string, stack: Set<string>): PackRowResolved => {
    const cached = memo.get(id);
    if (cached) return cached;
    const row = byId.get(id);
    if (!row)
      return { altUnitId: id, factorToBase: null, error: "Unknown unit." };
    if (stack.has(id)) {
      return {
        altUnitId: id,
        factorToBase: null,
        error: "A pack size cannot be measured in itself.",
      };
    }
    const step = parsePackFactor(row.parentFactor);
    let out: PackRowResolved;
    if (!step.ok) {
      out = { altUnitId: id, factorToBase: null, error: step.message };
    } else if (!row.parentUnitId || row.parentUnitId === baseUnitId) {
      out = { altUnitId: id, factorToBase: step.value, error: null };
    } else if (!byId.has(row.parentUnitId)) {
      out = {
        altUnitId: id,
        factorToBase: null,
        error: "Reference unit is no longer a pack size.",
      };
    } else {
      stack.add(id);
      const parent = resolve(row.parentUnitId, stack);
      stack.delete(id);
      out = parent.factorToBase
        ? {
            altUnitId: id,
            factorToBase: step.value.mul(parent.factorToBase),
            error: null,
          }
        : {
            altUnitId: id,
            factorToBase: null,
            error: parent.error ?? "Fix the reference pack size first.",
          };
    }
    memo.set(id, out);
    return out;
  };

  return rows.map((r) => resolve(r.altUnitId, new Set()));
}

function clean(d: Decimal, dp = 4): string {
  const s = d.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP).toString();
  return s;
}

export interface LadderPack {
  label: string;
  factorToBase: Decimal;
}

/**
 * `150 Pcs = 1 Carton + 2 Dozen + 6 Pcs`. Greedy from the largest pack;
 * leftovers stay in base units (fractions kept exactly).
 */
export function compoundBreakdown(
  baseQty: Decimal.Value,
  baseLabel: string,
  packs: ReadonlyArray<LadderPack>,
): string {
  let rest = new Decimal(baseQty);
  const parts: string[] = [];
  for (const p of [...packs].sort((a, b) =>
    b.factorToBase.cmp(a.factorToBase),
  )) {
    if (p.factorToBase.lte(0)) continue;
    const whole = rest.div(p.factorToBase).floor();
    if (whole.gt(0)) {
      parts.push(`${clean(whole)} ${p.label}`);
      rest = rest.minus(whole.mul(p.factorToBase));
    }
  }
  if (rest.gt(0) || parts.length === 0)
    parts.push(`${clean(rest)} ${baseLabel}`);
  return `${clean(new Decimal(baseQty))} ${baseLabel} = ${parts.join(" + ")}`;
}

export interface LiveCheckInput {
  baseLabel: string;
  packs: ReadonlyArray<
    LadderPack & { parentLabel?: string | null; parentFactor?: Decimal | null }
  >;
}

export interface LiveCheck {
  equations: string[];
  example: string | null;
}

export function buildLiveCheck(input: LiveCheckInput): LiveCheck {
  const { baseLabel, packs } = input;
  if (packs.length === 0) return { equations: [], example: null };
  const equations = packs.map((p) => {
    const toBase = `${clean(p.factorToBase, 6)} ${baseLabel}`;
    return p.parentLabel && p.parentFactor
      ? `1 ${p.label} = ${clean(p.parentFactor, 6)} ${p.parentLabel} = ${toBase}`
      : `1 ${p.label} = ${toBase}`;
  });
  const sorted = [...packs].sort((a, b) => b.factorToBase.cmp(a.factorToBase));
  const first = sorted[0]!;
  let example: string;
  if (sorted.length === 1) {
    example = `2 ${first.label} = ${clean(first.factorToBase.mul(2), 6)} ${baseLabel}`;
  } else {
    const second = sorted[1]!;
    const leftover = Decimal.min(6, second.factorToBase.minus(1)).floor();
    const qty = first.factorToBase
      .plus(second.factorToBase.mul(2))
      .plus(leftover.gt(0) ? leftover : 0);
    example = compoundBreakdown(qty, baseLabel, sorted);
  }
  return { equations, example };
}

/**
 * Applies a role change and resets defaults that are no longer allowed.
 */
export function applyPackRoleChange(params: {
  baseUnitId: string | null;
  altUnitId: string;
  nextRole: PackRole;
  defaultPurchaseUnitId: string | null;
  defaultSalesUnitId: string | null;
}): {
  defaultPurchaseUnitId: string | null;
  defaultSalesUnitId: string | null;
  resetPurchase: boolean;
  resetSales: boolean;
} {
  const canBuy = params.nextRole === "both" || params.nextRole === "purchase";
  const canSell = params.nextRole === "both" || params.nextRole === "sales";
  const resetPurchase =
    params.defaultPurchaseUnitId === params.altUnitId && !canBuy;
  const resetSales = params.defaultSalesUnitId === params.altUnitId && !canSell;
  return {
    defaultPurchaseUnitId: resetPurchase
      ? params.baseUnitId
      : params.defaultPurchaseUnitId,
    defaultSalesUnitId: resetSales
      ? params.baseUnitId
      : params.defaultSalesUnitId,
    resetPurchase,
    resetSales,
  };
}
