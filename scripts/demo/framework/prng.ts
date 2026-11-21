import { createHash } from "node:crypto";
import Decimal from "decimal.js";

const DEMO_UUID_NAMESPACE = "indisoftpro-demo-v1";

/**
 * Computes a deterministic UUID (v4-compatible layout via SHA-256 digest)
 * so re-running the demo seeder produces stable, valid UUID primary keys.
 */
export function deterministicUuid(namespace: string, label: string): string {
  const digest = createHash("sha256")
    .update(`${DEMO_UUID_NAMESPACE}:${namespace}:${label}`)
    .digest();
  digest[6] = (digest[6]! & 0x0f) | 0x40;
  digest[8] = (digest[8]! & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export interface DeterministicPrng {
  readonly seed: number;
  next(): number;
  nextInt(minInclusive: number, maxInclusive: number): number;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
  chance(probability: number): boolean;
  uuid(label: string): string;
}

/**
 * Seeded Mulberry32 PRNG — guaranteed identical across OS/Node runs for a fixed seed.
 */
export function createPrng(
  seed: number,
  namespace = "default",
): DeterministicPrng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    seed,
    next,
    nextInt(minInclusive: number, maxInclusive: number): number {
      const lo = Math.ceil(minInclusive);
      const hi = Math.floor(maxInclusive);
      if (hi < lo) {
        throw new Error(
          `Invalid nextInt bounds: [${minInclusive}, ${maxInclusive}]`,
        );
      }
      return Math.floor(next() * (hi - lo + 1)) + lo;
    },
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) {
        throw new Error("Cannot pick from empty array");
      }
      const idx = Math.floor(next() * items.length);
      return items[idx]!;
    },
    shuffle<T>(items: readonly T[]): T[] {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const tmp = copy[i]!;
        copy[i] = copy[j]!;
        copy[j] = tmp;
      }
      return copy;
    },
    chance(probability: number): boolean {
      return next() < probability;
    },
    uuid(label: string): string {
      return deterministicUuid(namespace, label);
    },
  };
}

export function rupeesToPaise(amount: string | number | Decimal): number {
  return new Decimal(amount).mul(100).round().toNumber();
}

export function paiseToMoney(paise: number): string {
  return new Decimal(paise).div(100).toFixed(2);
}

export function paiseToQty(qty: string | number | Decimal): string {
  return new Decimal(qty).toFixed(4);
}

/**
 * Splits `totalPaise` across `weights` using largest-remainder allocation
 * so the sum of returned integer paise equals `totalPaise` with zero rounding drift.
 */
export function allocatePaiseByWeights(
  totalPaise: number,
  weights: readonly number[],
): number[] {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (totalWeight <= 0) {
    throw new Error("Allocation weights must sum to > 0");
  }
  const exact = weights.map((w) => (totalPaise * Math.max(0, w)) / totalWeight);
  const floored = exact.map((x) => Math.trunc(x));
  let residual = totalPaise - floored.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, idx) => ({ idx, rem: Math.abs(x - floored[idx]!) }))
    .sort((a, b) => b.rem - a.rem || a.idx - b.idx);
  const step = residual >= 0 ? 1 : -1;
  let cursor = 0;
  while (residual !== 0) {
    const target = order[cursor % order.length]!.idx;
    floored[target] = floored[target]! + step;
    residual -= step;
    cursor += 1;
  }
  return floored;
}
