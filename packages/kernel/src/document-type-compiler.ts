import Decimal from "decimal.js";
import { z } from "zod";
import {
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";

ensureMoneyDecimalConfig();

const ZERO = new Decimal(0);
const HUNDRED = new Decimal(100);
const TWO = new Decimal(2);
const DECIMAL_LITERAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/**
 * Formats a Decimal with explicit ROUND_HALF_UP without calling `.toFixed()`
 * (keeps Money Law ESLint rule `coridawn/no-js-number-money` strictly clean).
 */
export function formatDecimalPlaces(value: Decimal, dp = 2): string {
  if (!value.isFinite()) return dp > 0 ? `0.${"0".repeat(dp)}` : "0";
  const rounded = value.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
  if (dp === 2) {
    return formatMoney(rounded);
  }
  const normalized = rounded.isZero() ? ZERO : rounded;
  const neg = normalized.isNegative();
  const abs = normalized.abs();
  // Avoid scientific notation by expanding `e` notation manually.
  let raw = abs.toString();
  if (raw.includes("e") || raw.includes("E")) {
    const [mantissa = "0", expStr = "0"] = raw.toLowerCase().split("e");
    const exp = parseInt(expStr, 10);
    const [intP = "0", fracP = ""] = mantissa.split(".");
    const digits = `${intP}${fracP}`;
    const newDotPos = intP.length + exp;
    if (newDotPos <= 0) {
      raw = `0.${"0".repeat(-newDotPos)}${digits}`;
    } else if (newDotPos >= digits.length) {
      raw = `${digits}${"0".repeat(newDotPos - digits.length)}`;
    } else {
      raw = `${digits.slice(0, newDotPos)}.${digits.slice(newDotPos)}`;
    }
  }
  if (dp <= 0) {
    const whole = raw.split(".")[0] ?? "0";
    return neg ? `-${whole}` : whole;
  }
  const [whole = "0", frac = ""] = raw.split(".");
  const padded = frac.padEnd(dp, "0").slice(0, dp);
  return `${neg ? "-" : ""}${whole}.${padded}`;
}

export function safeDecimal(raw: unknown, fallback: Decimal = ZERO): Decimal {
  if (raw instanceof Decimal) return raw.isFinite() ? raw : fallback;
  if (typeof raw === "number") {
    const d = new Decimal(raw);
    return d.isFinite() ? d : fallback;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().replaceAll(",", "");
    if (!trimmed || !DECIMAL_LITERAL_RE.test(trimmed)) return fallback;
    try {
      const d = new Decimal(trimmed);
      return d.isFinite() ? d : fallback;
    } catch {
      return fallback;
    }
  }
  if (typeof raw === "boolean") {
    return raw ? new Decimal(1) : ZERO;
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// Blueprint Zod Schemas (strict, versioned, shared between server & studio UI)
// ---------------------------------------------------------------------------

export const STUDIO_FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "currency",
  "date",
  "select",
  "checkbox",
  "party_picker",
  "account_picker",
  "item_table",
  "gst_block",
  "tds_block",
  "cost_centre",
  "file_upload",
  "computed",
  "divider",
] as const;

export type StudioFieldType = (typeof STUDIO_FIELD_TYPES)[number];

export const STUDIO_COL_SPANS = [3, 4, 6, 8, 12] as const;
export type StudioColSpan = (typeof STUDIO_COL_SPANS)[number];

export const STUDIO_DOC_CATEGORIES = [
  "sales",
  "purchases",
  "banking",
  "accounting",
  "inventory",
  "internal",
  "memo",
] as const;

export type StudioDocCategory = (typeof STUDIO_DOC_CATEGORIES)[number];

export const STUDIO_BASE_VOUCHER_TYPES = [
  "sales",
  "purchase",
  "payment",
  "receipt",
  "journal",
  "contra",
  "credit_note",
  "debit_note",
  "delivery_note",
  "receipt_note",
  "purchase_order",
  "stock_journal",
  "memorandum",
] as const;

export type StudioBaseVoucherType = (typeof STUDIO_BASE_VOUCHER_TYPES)[number];

export const STUDIO_NODE_TYPES = [
  "source_field",
  "source_table",
  "formula",
  "gst_split",
  "tds_calc",
  "condition_gate",
  "debit_leg",
  "credit_leg",
  "inventory_move",
  "approval_rule",
] as const;

export type StudioNodeType = (typeof STUDIO_NODE_TYPES)[number];

export const STUDIO_PORT_DATA_TYPES = [
  "money",
  "number",
  "qty",
  "party",
  "ledger",
  "cpc",
  "boolean",
  "text",
  "table",
] as const;

export type StudioPortDataType = (typeof STUDIO_PORT_DATA_TYPES)[number];

export const STUDIO_AUDIENCES = ["both", "founder", "ca_pro"] as const;
export type StudioAudience = (typeof STUDIO_AUDIENCES)[number];

export const RepeaterColumnSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,39}$/),
  label: z.string().trim().min(1).max(60),
  type: z.enum([
    "text",
    "item_picker",
    "number",
    "qty",
    "currency",
    "gst_rate",
    "godown_picker",
    "computed",
  ]),
  width: z.enum(["sm", "md", "lg"]).optional(),
  required: z.boolean().optional(),
  formula: z.string().max(240).optional(),
  defaultValue: z.string().max(80).optional(),
});

export type RepeaterColumnDef = z.infer<typeof RepeaterColumnSchema>;

export const StudioFieldValidationSchema = z.object({
  min: z.string().max(32).optional(),
  max: z.string().max(32).optional(),
  pattern: z.string().max(120).optional(),
  message: z.string().max(160).optional(),
});

export const StudioFieldSchema = z.object({
  id: z.string().min(1).max(64),
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,48}$/, {
      message:
        "Field key must start with a lowercase letter and use lowercase letters, numbers, or underscores.",
    }),
  label: z.string().trim().min(1).max(80),
  type: z.enum(STUDIO_FIELD_TYPES),
  colSpan: z.union([
    z.literal(3),
    z.literal(4),
    z.literal(6),
    z.literal(8),
    z.literal(12),
  ]),
  required: z.boolean().default(false),
  placeholder: z.string().max(120).optional(),
  helpText: z.string().max(200).optional(),
  defaultValue: z.string().max(200).optional(),
  options: z.array(z.string().trim().min(1).max(80)).optional(),
  order: z.number().int().min(0),
  formula: z.string().max(300).optional(),
  visibilityExpr: z.string().max(240).optional(),
  audience: z.enum(STUDIO_AUDIENCES).default("both"),
  columns: z.array(RepeaterColumnSchema).max(16).optional(),
  validation: StudioFieldValidationSchema.optional(),
});

export type StudioFieldDef = z.infer<typeof StudioFieldSchema>;

export const AccountBindingSchema = z.object({
  source: z.enum(["fixed", "field", "party_control"]).default("fixed"),
  accountId: z.string().uuid().nullable().optional(),
  accountNameHint: z.string().max(120).nullable().optional(),
  fieldKey: z.string().max(64).nullable().optional(),
  cpcFieldKey: z.string().max(64).nullable().optional(),
  cpcId: z.string().uuid().nullable().optional(),
});

export type AccountBinding = z.infer<typeof AccountBindingSchema>;

export const StudioNodeDataSchema = z.object({
  label: z.string().trim().min(1).max(80),
  description: z.string().max(200).optional(),
  fieldKey: z.string().max(64).optional(),
  dataType: z.enum(STUDIO_PORT_DATA_TYPES).optional(),
  // Formula node
  expression: z.string().max(400).optional(),
  // GST Split node
  gstRatePercent: z.string().max(16).optional(),
  gstRateFieldKey: z.string().max(64).optional(),
  supplyType: z.enum(["auto", "intra", "inter"]).optional(),
  cessRatePercent: z.string().max(16).optional(),
  itcEligible: z.boolean().optional(),
  isReverseCharge: z.boolean().optional(),
  // TDS Calc node
  tdsSection: z.string().max(32).optional(),
  tdsRatePercent: z.string().max(16).optional(),
  tdsThresholdAmount: z.string().max(24).optional(),
  deductOnExcessOnly: z.boolean().optional(),
  // Condition Gate node
  conditionExpr: z.string().max(300).optional(),
  // Debit / Credit Leg node
  accountBinding: AccountBindingSchema.optional(),
  amountFallbackExpr: z.string().max(300).optional(),
  narrationTemplate: z.string().max(240).optional(),
  itcEligibility: z
    .enum(["eligible", "ineligible_17_5", "capital_goods", "input_services"])
    .optional(),
  // Inventory Move node
  direction: z.enum(["inward", "outward", "transfer"]).optional(),
  tableFieldKey: z.string().max(64).optional(),
  godownFieldKey: z.string().max(64).optional(),
  // Approval Rule node
  approverRole: z.string().max(64).optional(),
  requireAttachment: z.boolean().optional(),
  approvalMessage: z.string().max(180).optional(),
  webhookEvent: z.string().max(80).optional(),
});

export type StudioNodeData = z.infer<typeof StudioNodeDataSchema>;

export const StudioNodeSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.enum(STUDIO_NODE_TYPES),
  position: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
  }),
  data: StudioNodeDataSchema,
});

export type StudioNode = z.infer<typeof StudioNodeSchema>;

export const StudioEdgeSchema = z.object({
  id: z.string().min(1).max(100),
  source: z.string().min(1).max(80),
  target: z.string().min(1).max(80),
  sourceHandle: z.string().max(64).nullable().optional(),
  targetHandle: z.string().max(64).nullable().optional(),
  label: z.string().max(60).optional(),
  dataType: z.enum(STUDIO_PORT_DATA_TYPES).optional(),
});

export type StudioEdge = z.infer<typeof StudioEdgeSchema>;

export const NumberingConfigSchema = z.object({
  format: z.string().trim().min(3).max(40).default("{PREFIX}-{SEQ:4}"),
  fyReset: z.boolean().default(true),
  padding: z.number().int().min(1).max(8).default(4),
  startFrom: z.number().int().min(1).default(1),
});

export type NumberingConfig = z.infer<typeof NumberingConfigSchema>;

export const SuggestedLedgerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  nature: z.enum(["asset", "liability", "income", "expense"]),
  groupHint: z.string().max(80).optional(),
  reason: z.string().max(200).optional(),
});

export type SuggestedLedger = z.infer<typeof SuggestedLedgerSchema>;

export const DocumentTypeBlueprintSchema = z.object({
  schemaVersion: z.number().int().min(1).default(2),
  code: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(280).nullable().optional(),
  category: z.enum(STUDIO_DOC_CATEGORIES).default("accounting"),
  baseVoucherType: z.enum(STUDIO_BASE_VOUCHER_TYPES).default("journal"),
  prefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/),
  iconName: z.string().trim().min(1).max(48).default("file-text"),
  numbering: NumberingConfigSchema.default({
    format: "{PREFIX}-{SEQ:4}",
    fyReset: true,
    padding: 4,
    startFrom: 1,
  }),
  allowedRoles: z
    .array(z.string().trim().min(1).max(40))
    .default(["owner", "admin", "accountant", "staff"]),
  fields: z.array(StudioFieldSchema).max(60),
  nodes: z.array(StudioNodeSchema).max(80),
  edges: z.array(StudioEdgeSchema).max(160),
  sampleValues: z.record(z.string(), z.unknown()).default({}),
  postingSignature: z.string().max(180).optional(),
  badges: z.array(z.string().max(32)).default([]),
  suggestedNewLedgers: z.array(SuggestedLedgerSchema).default([]),
});

export type DocumentTypeBlueprint = z.infer<typeof DocumentTypeBlueprintSchema>;

// ---------------------------------------------------------------------------
// Sandboxed Zero-Eval Decimal.js Formula AST Evaluator
// ---------------------------------------------------------------------------

type Token =
  | { kind: "number"; value: string }
  | { kind: "string"; value: string }
  | { kind: "ident"; value: string }
  | { kind: "bool"; value: boolean }
  | { kind: "op"; value: string }
  | { kind: "lparen" }
  | { kind: "rparen" }
  | { kind: "comma" }
  | { kind: "eof" };

type FormulaValue = Decimal | string | boolean;

const TWO_CHAR_OPS = new Set(["==", "!=", ">=", "<=", "&&", "||"]);
const SINGLE_CHAR_OPS = new Set(["+", "-", "*", "/", ">", "<", "!"]);

function tokenizeFormula(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i]!;
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "lparen" });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen" });
      i += 1;
      continue;
    }
    if (ch === ",") {
      tokens.push({ kind: "comma" });
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      let str = "";
      while (i < len && input[i] !== quote) {
        if (input[i] === "\\" && i + 1 < len) {
          i += 1;
          str += input[i]!;
        } else {
          str += input[i]!;
        }
        i += 1;
      }
      if (i >= len) throw new Error("Unterminated string literal in formula.");
      i += 1;
      tokens.push({ kind: "string", value: str });
      continue;
    }
    const two = input.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ kind: "op", value: two });
      i += 2;
      continue;
    }
    if (SINGLE_CHAR_OPS.has(ch)) {
      tokens.push({ kind: "op", value: ch });
      i += 1;
      continue;
    }
    if (ch === "=") {
      // Treat single '=' in user formulas as equality check for friendlier authoring.
      tokens.push({ kind: "op", value: "==" });
      i += 1;
      continue;
    }
    if (
      (ch >= "0" && ch <= "9") ||
      (ch === "." &&
        i + 1 < len &&
        input[i + 1]! >= "0" &&
        input[i + 1]! <= "9")
    ) {
      let num = "";
      let dotCount = 0;
      while (
        i < len &&
        ((input[i]! >= "0" && input[i]! <= "9") || input[i] === ".")
      ) {
        if (input[i] === ".") {
          dotCount += 1;
          if (dotCount > 1)
            throw new Error("Invalid numeric literal in formula.");
        }
        num += input[i]!;
        i += 1;
      }
      tokens.push({ kind: "number", value: num });
      continue;
    }
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      let id = "";
      while (
        i < len &&
        ((input[i]! >= "a" && input[i]! <= "z") ||
          (input[i]! >= "A" && input[i]! <= "Z") ||
          (input[i]! >= "0" && input[i]! <= "9") ||
          input[i] === "_" ||
          input[i] === ".")
      ) {
        id += input[i]!;
        i += 1;
      }
      if (id === "true") tokens.push({ kind: "bool", value: true });
      else if (id === "false") tokens.push({ kind: "bool", value: false });
      else tokens.push({ kind: "ident", value: id });
      continue;
    }
    throw new Error(`Unexpected character '${ch}' in formula.`);
  }

  tokens.push({ kind: "eof" });
  return tokens;
}

function isTruthy(val: FormulaValue): boolean {
  if (typeof val === "boolean") return val;
  if (val instanceof Decimal) return !val.isZero();
  return val.trim().length > 0 && val.trim().toLowerCase() !== "false";
}

function asDecimal(val: FormulaValue): Decimal {
  if (val instanceof Decimal) return val;
  return safeDecimal(val, ZERO);
}

export interface FormulaEvalResult {
  ok: boolean;
  value: FormulaValue;
  decimal: Decimal;
  boolean: boolean;
  text: string;
  error?: string;
  warnings: string[];
}

export interface FormulaEvalContext {
  values: Record<string, unknown>;
  tables?: Record<string, Array<Record<string, unknown>>>;
}

/**
 * Evaluates a safe, sandboxed expression using `decimal.js` (precision 40, ROUND_HALF_UP).
 * Zero `eval`, zero `Function`, zero native JS float math.
 */
export function evaluateFormulaExpression(
  expression: string,
  context: FormulaEvalContext,
): FormulaEvalResult {
  const trimmed = (expression ?? "").trim();
  if (!trimmed) {
    return {
      ok: true,
      value: ZERO,
      decimal: ZERO,
      boolean: false,
      text: "0.00",
      warnings: [],
    };
  }

  const warnings: string[] = [];
  let tokens: Token[];
  try {
    tokens = tokenizeFormula(trimmed);
  } catch (err) {
    return {
      ok: false,
      value: ZERO,
      decimal: ZERO,
      boolean: false,
      text: "0.00",
      error: err instanceof Error ? err.message : "Invalid formula syntax.",
      warnings,
    };
  }

  let pos = 0;
  const peek = (): Token => tokens[pos] ?? { kind: "eof" };
  const consume = (): Token => {
    const t = tokens[pos] ?? { kind: "eof" };
    pos += 1;
    return t;
  };

  const resolveIdent = (name: string): FormulaValue => {
    const raw = context.values[name];
    if (raw instanceof Decimal) return raw;
    if (typeof raw === "boolean") return raw;
    if (typeof raw === "number") return new Decimal(raw);
    if (typeof raw === "string") {
      const s = raw.trim();
      if (s && DECIMAL_LITERAL_RE.test(s.replaceAll(",", ""))) {
        return safeDecimal(s, ZERO);
      }
      return s;
    }
    // Check dotted table aggregate fallback: items.taxable_sum
    if (name.includes(".")) {
      const [tblKey, colKey] = name.split(".");
      if (tblKey && colKey && context.tables?.[tblKey]) {
        const rows = context.tables[tblKey]!;
        let sum = ZERO;
        for (const r of rows) {
          sum = sum.plus(safeDecimal(r[colKey], ZERO));
        }
        return sum;
      }
    }
    return ZERO;
  };

  const evalTableSum = (argName: string): Decimal => {
    const [tblKey, colKey] = argName.split(".");
    if (!tblKey || !colKey) return ZERO;
    const rows =
      context.tables?.[tblKey] ??
      (Array.isArray(context.values[tblKey])
        ? (context.values[tblKey] as Array<Record<string, unknown>>)
        : []);
    let sum = ZERO;
    for (const row of rows) {
      sum = sum.plus(safeDecimal(row[colKey], ZERO));
    }
    return sum;
  };

  const evalTableCount = (argName: string): Decimal => {
    const rows =
      context.tables?.[argName] ??
      (Array.isArray(context.values[argName])
        ? (context.values[argName] as Array<Record<string, unknown>>)
        : []);
    return new Decimal(rows.length);
  };

  const parseOr = (): FormulaValue => {
    let left = parseAnd();
    while (
      peek().kind === "op" &&
      (peek() as { value: string }).value === "||"
    ) {
      consume();
      const right = parseAnd();
      left = isTruthy(left) || isTruthy(right);
    }
    return left;
  };

  const parseAnd = (): FormulaValue => {
    let left = parseEquality();
    while (
      peek().kind === "op" &&
      (peek() as { value: string }).value === "&&"
    ) {
      consume();
      const right = parseEquality();
      left = isTruthy(left) && isTruthy(right);
    }
    return left;
  };

  const parseEquality = (): FormulaValue => {
    let left = parseComparison();
    while (
      peek().kind === "op" &&
      ((peek() as { value: string }).value === "==" ||
        (peek() as { value: string }).value === "!=")
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseComparison();
      let eq: boolean;
      if (left instanceof Decimal && right instanceof Decimal) {
        eq = left.equals(right);
      } else if (typeof left === "boolean" && typeof right === "boolean") {
        eq = left === right;
      } else {
        eq =
          String(left instanceof Decimal ? left.toString() : left)
            .trim()
            .toLowerCase() ===
          String(right instanceof Decimal ? right.toString() : right)
            .trim()
            .toLowerCase();
      }
      left = op === "==" ? eq : !eq;
    }
    return left;
  };

  const parseComparison = (): FormulaValue => {
    let left = parseAddSub();
    while (
      peek().kind === "op" &&
      ["<", "<=", ">", ">="].includes((peek() as { value: string }).value)
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseAddSub();
      const ld = asDecimal(left);
      const rd = asDecimal(right);
      if (op === "<") left = ld.lt(rd);
      else if (op === "<=") left = ld.lte(rd);
      else if (op === ">") left = ld.gt(rd);
      else left = ld.gte(rd);
    }
    return left;
  };

  const parseAddSub = (): FormulaValue => {
    let left = parseMulDiv();
    while (
      peek().kind === "op" &&
      ((peek() as { value: string }).value === "+" ||
        (peek() as { value: string }).value === "-")
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseMulDiv();
      const ld = asDecimal(left);
      const rd = asDecimal(right);
      left = op === "+" ? ld.plus(rd) : ld.minus(rd);
    }
    return left;
  };

  const parseMulDiv = (): FormulaValue => {
    let left = parseUnary();
    while (
      peek().kind === "op" &&
      ((peek() as { value: string }).value === "*" ||
        (peek() as { value: string }).value === "/")
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseUnary();
      const ld = asDecimal(left);
      const rd = asDecimal(right);
      if (op === "*") {
        left = ld.times(rd);
      } else if (rd.isZero()) {
        warnings.push("Division by zero evaluated to 0.00.");
        left = ZERO;
      } else {
        left = ld.dividedBy(rd);
      }
    }
    return left;
  };

  const parseUnary = (): FormulaValue => {
    if (peek().kind === "op") {
      const op = (peek() as { value: string }).value;
      if (op === "-") {
        consume();
        return asDecimal(parseUnary()).negated();
      }
      if (op === "+") {
        consume();
        return asDecimal(parseUnary());
      }
      if (op === "!") {
        consume();
        return !isTruthy(parseUnary());
      }
    }
    return parsePrimary();
  };

  const parsePrimary = (): FormulaValue => {
    const t = peek();
    if (t.kind === "number") {
      consume();
      return new Decimal(t.value);
    }
    if (t.kind === "string") {
      consume();
      return t.value;
    }
    if (t.kind === "bool") {
      consume();
      return t.value;
    }
    if (t.kind === "lparen") {
      consume();
      const v = parseOr();
      if (peek().kind !== "rparen") {
        throw new Error("Missing closing parenthesis ')' in formula.");
      }
      consume();
      return v;
    }
    if (t.kind === "ident") {
      consume();
      const ident = t.value;
      if (peek().kind === "lparen") {
        consume();
        const fn = ident.toLowerCase();
        // Special identifier-arg aggregates SUM(items.amount) / COUNT(items)
        if (fn === "sum" || fn === "count") {
          const argToken = peek();
          if (argToken.kind !== "ident") {
            throw new Error(`${ident}() expects a table field reference.`);
          }
          consume();
          if (peek().kind !== "rparen") {
            throw new Error(`Expected ')' after ${ident}() argument.`);
          }
          consume();
          return fn === "sum"
            ? evalTableSum(argToken.value)
            : evalTableCount(argToken.value);
        }

        const args: FormulaValue[] = [];
        if (peek().kind !== "rparen") {
          args.push(parseOr());
          while (peek().kind === "comma") {
            consume();
            args.push(parseOr());
          }
        }
        if (peek().kind !== "rparen") {
          throw new Error(`Expected ')' after ${ident}() arguments.`);
        }
        consume();

        switch (fn) {
          case "min":
            return args.length === 0
              ? ZERO
              : Decimal.min(...args.map(asDecimal));
          case "max":
            return args.length === 0
              ? ZERO
              : Decimal.max(...args.map(asDecimal));
          case "abs":
            return asDecimal(args[0] ?? ZERO).abs();
          case "round": {
            const val = asDecimal(args[0] ?? ZERO);
            const dpDec = asDecimal(args[1] ?? new Decimal(2));
            const dp = Math.min(
              8,
              Math.max(0, parseInt(dpDec.trunc().toString(), 10) || 0),
            );
            return val.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
          }
          case "if": {
            const cond = isTruthy(args[0] ?? false);
            return cond ? (args[1] ?? ZERO) : (args[2] ?? ZERO);
          }
          default:
            throw new Error(`Unsupported formula function '${ident}()'.`);
        }
      }
      return resolveIdent(ident);
    }
    throw new Error("Unexpected token in formula expression.");
  };

  try {
    const value = parseOr();
    if (peek().kind !== "eof") {
      throw new Error("Unexpected trailing tokens in formula expression.");
    }
    const decimal = asDecimal(value);
    return {
      ok: true,
      value,
      decimal,
      boolean: isTruthy(value),
      text:
        typeof value === "string"
          ? value
          : typeof value === "boolean"
            ? String(value)
            : formatDecimalPlaces(decimal, 2),
      warnings,
    };
  } catch (err) {
    return {
      ok: false,
      value: ZERO,
      decimal: ZERO,
      boolean: false,
      text: "0.00",
      error: err instanceof Error ? err.message : "Formula evaluation failed.",
      warnings,
    };
  }
}

// ---------------------------------------------------------------------------
// Auto-Layout & Graph Helpers
// ---------------------------------------------------------------------------

export function getNodeLayer(type: StudioNodeType): 0 | 1 | 2 {
  if (type === "source_field" || type === "source_table") return 0;
  if (
    type === "formula" ||
    type === "gst_split" ||
    type === "tds_calc" ||
    type === "condition_gate"
  ) {
    return 1;
  }
  return 2;
}

export function autoLayoutBlueprintGraph(
  nodes: StudioNode[],
  _edges: StudioEdge[],
): StudioNode[] {
  const layerX: Record<0 | 1 | 2, number> = { 0: 40, 1: 380, 2: 740 };
  const counters: Record<0 | 1 | 2, number> = { 0: 0, 1: 0, 2: 0 };

  return nodes.map((node) => {
    const layer = getNodeLayer(node.type);
    const row = counters[layer];
    counters[layer] += 1;
    return {
      ...node,
      position: {
        x: layerX[layer],
        y: 40 + row * 155,
      },
    };
  });
}

export function interpolateNarration(
  template: string | undefined,
  values: Record<string, unknown>,
  fallback: string,
): string {
  const raw = (template ?? "").trim();
  if (!raw) return fallback;
  return raw.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_m, key: string) => {
    const val = values[key];
    if (val === null || val === undefined) return "";
    if (val instanceof Decimal) return formatMoney(val);
    return String(val);
  });
}

// ---------------------------------------------------------------------------
// Compiled Output Types
// ---------------------------------------------------------------------------

export interface CompilerDiagnostic {
  severity: "error" | "warning";
  code: string;
  message: string;
  nodeId?: string;
  fieldKey?: string;
}

export interface CompiledJournalLine {
  nodeId: string;
  label: string;
  side: "debit" | "credit";
  amount: string;
  accountSource: "fixed" | "field" | "party_control";
  accountId: string | null;
  accountLabel: string;
  cpcId: string | null;
  cpcFieldKey: string | null;
  narration: string;
  itcEligibility?: string;
}

export interface CompiledTaxSummary {
  taxableValue: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  tdsTotal: string;
  netPayable: string;
  itcEligible: boolean;
  isReverseCharge: boolean;
  tdsBreakdown: Array<{
    nodeId: string;
    section: string;
    ratePercent: string;
    baseAmount: string;
    tdsAmount: string;
  }>;
}

export interface CompiledInventoryMovement {
  nodeId: string;
  direction: "inward" | "outward" | "transfer";
  tableFieldKey: string;
  rows: Array<{
    stockItemId: string | null;
    stockItemName: string;
    qty: string;
    rate: string;
    amount: string;
    godownId: string | null;
  }>;
}

export interface CompiledApprovalTrigger {
  nodeId: string;
  label: string;
  approverRole: string;
  requireAttachment: boolean;
  message: string;
  active: boolean;
}

export interface BranchVerificationResult {
  branchLabel: string;
  isBalanced: boolean;
  totalDebit: string;
  totalCredit: string;
  difference: string;
}

export interface CompiledBlueprintResult {
  ok: boolean;
  isBalanced: boolean;
  totalDebit: string;
  totalCredit: string;
  difference: string;
  errors: CompilerDiagnostic[];
  warnings: CompilerDiagnostic[];
  journalLines: CompiledJournalLine[];
  taxSummary: CompiledTaxSummary;
  inventoryMovements: CompiledInventoryMovement[];
  approvals: CompiledApprovalTrigger[];
  computedValues: Record<string, string>;
  branchResults: BranchVerificationResult[];
  executionOrder: string[];
}

export interface CompileOptions {
  sampleValues?: Record<string, unknown>;
  companyStateCode?: string;
  partyStateCode?: string;
  accountNamesById?: Record<string, string>;
  verifyAllBranches?: boolean;
}

function buildTablesFromFields(
  fields: StudioFieldDef[],
  values: Record<string, unknown>,
): {
  tables: Record<string, Array<Record<string, unknown>>>;
  tableAggregates: Record<string, Decimal>;
} {
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  const tableAggregates: Record<string, Decimal> = {};

  for (const field of fields) {
    if (field.type !== "item_table") continue;
    const rawRows = values[field.key];
    const rows: Array<Record<string, unknown>> = Array.isArray(rawRows)
      ? rawRows.filter((r): r is Record<string, unknown> =>
          Boolean(r && typeof r === "object"),
        )
      : [];

    let taxableSum = ZERO;
    let cgstSum = ZERO;
    let sgstSum = ZERO;
    let igstSum = ZERO;
    let cessSum = ZERO;
    let qtySum = ZERO;
    let grossSum = ZERO;

    const normalizedRows = rows.map((row) => {
      const qty = safeDecimal(row.qty ?? row.quantity, ZERO);
      const rate = safeDecimal(row.rate, ZERO);
      const baseAmt =
        row.amount !== undefined && String(row.amount).trim() !== ""
          ? safeDecimal(row.amount, qty.times(rate))
          : qty.times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const gstRate = safeDecimal(row.gst_rate ?? row.gstRate, ZERO);
      const rowTax = baseAmt
        .times(gstRate)
        .dividedBy(HUNDRED)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const rowCgst = rowTax
        .dividedBy(TWO)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const rowSgst = rowTax.minus(rowCgst);

      taxableSum = taxableSum.plus(baseAmt);
      qtySum = qtySum.plus(qty);
      cgstSum = cgstSum.plus(rowCgst);
      sgstSum = sgstSum.plus(rowSgst);
      igstSum = igstSum.plus(safeDecimal(row.igst, ZERO));
      cessSum = cessSum.plus(safeDecimal(row.cess, ZERO));
      grossSum = grossSum.plus(baseAmt).plus(rowTax);

      return {
        ...row,
        qty: formatDecimalPlaces(qty, 4),
        rate: formatMoney(rate),
        amount: formatMoney(baseAmt),
        tax_amount: formatMoney(rowTax),
      };
    });

    tables[field.key] = normalizedRows;
    tableAggregates[`${field.key}.taxable_sum`] = taxableSum.toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    tableAggregates[`${field.key}.cgst_sum`] = cgstSum.toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    tableAggregates[`${field.key}.sgst_sum`] = sgstSum.toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    tableAggregates[`${field.key}.igst_sum`] = igstSum.toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    tableAggregates[`${field.key}.cess_sum`] = cessSum.toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    tableAggregates[`${field.key}.qty_sum`] = qtySum.toDecimalPlaces(
      4,
      Decimal.ROUND_HALF_UP,
    );
    tableAggregates[`${field.key}.gross_sum`] = grossSum.toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    tableAggregates[`${field.key}.row_count`] = new Decimal(
      normalizedRows.length,
    );
  }

  return { tables, tableAggregates };
}

function runTopologicalSort(
  nodes: StudioNode[],
  edges: StudioEdge[],
): { order: string[]; cycleIds: string[] } {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const id of nodeIds) {
    inDegree.set(id, 0);
    adj.set(id, []);
  }

  for (const edge of edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    adj.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const order: string[] = [];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    order.push(curr);
    for (const next of adj.get(curr) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  const cycleIds: string[] = [];
  if (order.length < nodeIds.size) {
    for (const id of nodeIds) {
      if (!order.includes(id)) cycleIds.push(id);
    }
  }

  return { order, cycleIds };
}

function evaluateDagPass(
  blueprint: DocumentTypeBlueprint,
  order: string[],
  contextValues: Record<string, unknown>,
  tables: Record<string, Array<Record<string, unknown>>>,
  options: CompileOptions,
  forcedBranches?: Record<string, boolean>,
): {
  journalLines: CompiledJournalLine[];
  taxSummary: CompiledTaxSummary;
  inventoryMovements: CompiledInventoryMovement[];
  approvals: CompiledApprovalTrigger[];
  computedValues: Record<string, string>;
  totalDebit: Decimal;
  totalCredit: Decimal;
  passErrors: CompilerDiagnostic[];
  passWarnings: CompilerDiagnostic[];
} {
  const nodeMap = new Map(blueprint.nodes.map((n) => [n.id, n]));
  const incomingEdges = new Map<string, StudioEdge[]>();
  for (const e of blueprint.edges) {
    if (!incomingEdges.has(e.target)) incomingEdges.set(e.target, []);
    incomingEdges.get(e.target)!.push(e);
  }

  const passErrors: CompilerDiagnostic[] = [];
  const passWarnings: CompilerDiagnostic[] = [];
  const outputs = new Map<string, Record<string, FormulaValue>>();
  const activeFlags = new Map<string, boolean>();
  const computedValues: Record<string, string> = {};
  const journalLines: CompiledJournalLine[] = [];
  const inventoryMovements: CompiledInventoryMovement[] = [];
  const approvals: CompiledApprovalTrigger[] = [];

  let taxTaxable = ZERO;
  let taxCgst = ZERO;
  let taxSgst = ZERO;
  let taxIgst = ZERO;
  let taxCess = ZERO;
  let taxTds = ZERO;
  let taxNetPayable = ZERO;
  let taxItc = true;
  let taxRcm = false;
  const tdsBreakdown: CompiledTaxSummary["tdsBreakdown"] = [];

  const getPortValue = (edge: StudioEdge): FormulaValue => {
    const srcOut = outputs.get(edge.source);
    if (!srcOut) return ZERO;
    const handle = edge.sourceHandle ?? "out";
    if (handle in srcOut) return srcOut[handle]!;
    if ("out" in srcOut) return srcOut.out!;
    const first = Object.values(srcOut)[0];
    return first ?? ZERO;
  };

  const isNodeActive = (nodeId: string): boolean => {
    const inc = incomingEdges.get(nodeId) ?? [];
    if (inc.length === 0) return true;
    const gateEdges = inc.filter(
      (e) => nodeMap.get(e.source)?.type === "condition_gate",
    );
    if (gateEdges.length === 0) return true;
    return gateEdges.some((e) => {
      const gateResult = activeFlags.get(e.source);
      if (gateResult === undefined) return true;
      const wantTrue = (e.sourceHandle ?? "true") !== "false";
      return gateResult === wantTrue;
    });
  };

  for (const nodeId of order) {
    const node = nodeMap.get(nodeId);
    if (!node) continue;
    const inc = incomingEdges.get(nodeId) ?? [];
    const active = isNodeActive(nodeId);
    activeFlags.set(nodeId, active);

    if (node.type === "source_field") {
      const key = node.data.fieldKey ?? node.id;
      const raw = contextValues[key];
      const dec = safeDecimal(raw, ZERO);
      const val: FormulaValue =
        node.data.dataType === "boolean"
          ? Boolean(raw)
          : node.data.dataType === "text" ||
              node.data.dataType === "party" ||
              node.data.dataType === "ledger" ||
              node.data.dataType === "cpc"
            ? String(raw ?? "")
            : dec;
      outputs.set(nodeId, { out: val, [key]: val });
      continue;
    }

    if (node.type === "source_table") {
      const key = node.data.fieldKey ?? "items";
      const outMap: Record<string, FormulaValue> = {
        taxable_sum: safeDecimal(contextValues[`${key}.taxable_sum`], ZERO),
        cgst_sum: safeDecimal(contextValues[`${key}.cgst_sum`], ZERO),
        sgst_sum: safeDecimal(contextValues[`${key}.sgst_sum`], ZERO),
        igst_sum: safeDecimal(contextValues[`${key}.igst_sum`], ZERO),
        cess_sum: safeDecimal(contextValues[`${key}.cess_sum`], ZERO),
        qty_sum: safeDecimal(contextValues[`${key}.qty_sum`], ZERO),
        gross_sum: safeDecimal(contextValues[`${key}.gross_sum`], ZERO),
        row_count: safeDecimal(contextValues[`${key}.row_count`], ZERO),
        out: safeDecimal(contextValues[`${key}.taxable_sum`], ZERO),
      };
      outputs.set(nodeId, outMap);
      continue;
    }

    if (node.type === "formula") {
      const expr = node.data.expression ?? "";
      const res = evaluateFormulaExpression(expr, {
        values: contextValues,
        tables,
      });
      if (!res.ok) {
        passErrors.push({
          severity: "error",
          code: "FORMULA_ERROR",
          message: `${node.data.label}: ${res.error}`,
          nodeId,
        });
      }
      for (const w of res.warnings) {
        passWarnings.push({
          severity: "warning",
          code: "FORMULA_WARNING",
          message: `${node.data.label}: ${w}`,
          nodeId,
        });
      }
      const rounded = res.decimal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      outputs.set(nodeId, { out: rounded, result: rounded });
      computedValues[nodeId] = formatMoney(rounded);
      contextValues[nodeId] = rounded;
      continue;
    }

    if (node.type === "gst_split") {
      const amountEdge =
        inc.find(
          (e) =>
            (e.targetHandle ?? "amount") === "amount" ||
            (e.targetHandle ?? "taxable") === "taxable",
        ) ?? inc[0];
      const taxable = amountEdge
        ? asDecimal(getPortValue(amountEdge)).toDecimalPlaces(
            2,
            Decimal.ROUND_HALF_UP,
          )
        : safeDecimal(
            contextValues.amount ?? contextValues["items.taxable_sum"],
            ZERO,
          ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const rateFromField = node.data.gstRateFieldKey
        ? safeDecimal(contextValues[node.data.gstRateFieldKey], ZERO)
        : null;
      const gstRate =
        rateFromField ?? safeDecimal(node.data.gstRatePercent ?? "18", ZERO);
      const cessRate = safeDecimal(node.data.cessRatePercent ?? "0", ZERO);

      const supplyMode = node.data.supplyType ?? "auto";
      const coState = (options.companyStateCode ?? "").trim();
      const partyState = (
        options.partyStateCode ?? String(contextValues.place_of_supply ?? "")
      ).trim();
      const isInterState =
        supplyMode === "inter"
          ? true
          : supplyMode === "intra"
            ? false
            : Boolean(coState && partyState && coState !== partyState);

      const totalTax = taxable
        .times(gstRate)
        .dividedBy(HUNDRED)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const cgst = isInterState
        ? ZERO
        : totalTax.dividedBy(TWO).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const sgst = isInterState ? ZERO : totalTax.minus(cgst);
      const igst = isInterState ? totalTax : ZERO;
      const cess = taxable
        .times(cessRate)
        .dividedBy(HUNDRED)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const grossTotal = taxable.plus(cgst).plus(sgst).plus(igst).plus(cess);

      taxTaxable = taxTaxable.plus(taxable);
      taxCgst = taxCgst.plus(cgst);
      taxSgst = taxSgst.plus(sgst);
      taxIgst = taxIgst.plus(igst);
      taxCess = taxCess.plus(cess);
      taxItc = node.data.itcEligible !== false;
      taxRcm = Boolean(node.data.isReverseCharge);

      outputs.set(nodeId, {
        out: grossTotal,
        taxable,
        cgst,
        sgst,
        igst,
        cess,
        total_tax: totalTax.plus(cess),
        gross: grossTotal,
        itc_eligible: taxItc,
      });
      computedValues[`${nodeId}.cgst`] = formatMoney(cgst);
      computedValues[`${nodeId}.sgst`] = formatMoney(sgst);
      computedValues[`${nodeId}.igst`] = formatMoney(igst);
      computedValues[`${nodeId}.cess`] = formatMoney(cess);
      computedValues[`${nodeId}.gross`] = formatMoney(grossTotal);
      continue;
    }

    if (node.type === "tds_calc") {
      const baseEdge =
        inc.find(
          (e) =>
            (e.targetHandle ?? "base") === "base" ||
            (e.targetHandle ?? "amount") === "amount",
        ) ?? inc[0];
      const baseAmount = baseEdge
        ? asDecimal(getPortValue(baseEdge)).toDecimalPlaces(
            2,
            Decimal.ROUND_HALF_UP,
          )
        : safeDecimal(
            contextValues.amount ?? contextValues["items.taxable_sum"],
            ZERO,
          ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const rate = safeDecimal(node.data.tdsRatePercent ?? "0", ZERO);
      const threshold = safeDecimal(node.data.tdsThresholdAmount ?? "0", ZERO);
      const eligible = threshold.isZero() || baseAmount.gt(threshold);
      const tdsBase = eligible
        ? node.data.deductOnExcessOnly && !threshold.isZero()
          ? baseAmount.minus(threshold)
          : baseAmount
        : ZERO;
      const tdsDeducted = tdsBase
        .times(rate)
        .dividedBy(HUNDRED)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const netPayable = baseAmount.minus(tdsDeducted);

      taxTds = taxTds.plus(tdsDeducted);
      taxNetPayable = netPayable;
      tdsBreakdown.push({
        nodeId,
        section: node.data.tdsSection ?? "Custom",
        ratePercent: formatMoney(rate),
        baseAmount: formatMoney(baseAmount),
        tdsAmount: formatMoney(tdsDeducted),
      });

      outputs.set(nodeId, {
        out: tdsDeducted,
        tds_deducted: tdsDeducted,
        net_payable: netPayable,
      });
      computedValues[`${nodeId}.tds_deducted`] = formatMoney(tdsDeducted);
      computedValues[`${nodeId}.net_payable`] = formatMoney(netPayable);
      continue;
    }

    if (node.type === "condition_gate") {
      let result: boolean;
      if (forcedBranches && nodeId in forcedBranches) {
        result = forcedBranches[nodeId]!;
      } else {
        const res = evaluateFormulaExpression(
          node.data.conditionExpr ?? "true",
          {
            values: contextValues,
            tables,
          },
        );
        if (!res.ok) {
          passErrors.push({
            severity: "error",
            code: "CONDITION_ERROR",
            message: `${node.data.label}: ${res.error}`,
            nodeId,
          });
        }
        result = res.boolean;
      }
      activeFlags.set(nodeId, result);
      outputs.set(nodeId, { out: result, true: result, false: !result });
      continue;
    }

    if (node.type === "debit_leg" || node.type === "credit_leg") {
      if (!active) continue;
      const amountEdges = inc.filter(
        (e) => nodeMap.get(e.source)?.type !== "condition_gate",
      );
      let amt = ZERO;
      if (amountEdges.length > 0) {
        for (const ae of amountEdges) {
          amt = amt.plus(asDecimal(getPortValue(ae)));
        }
      } else if (node.data.amountFallbackExpr) {
        const res = evaluateFormulaExpression(node.data.amountFallbackExpr, {
          values: contextValues,
          tables,
        });
        if (!res.ok) {
          passErrors.push({
            severity: "error",
            code: "LEG_AMOUNT_ERROR",
            message: `${node.data.label}: ${res.error}`,
            nodeId,
          });
        }
        amt = res.decimal;
      } else {
        passWarnings.push({
          severity: "warning",
          code: "UNWIRED_LEG",
          message: `${node.data.label} has no incoming amount wire.`,
          nodeId,
        });
      }

      amt = amt.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const binding = node.data.accountBinding ?? { source: "fixed" as const };
      let resolvedAccountId: string | null = null;
      let accountLabel = binding.accountNameHint ?? node.data.label;

      if (binding.source === "fixed") {
        resolvedAccountId = binding.accountId ?? null;
        if (
          resolvedAccountId &&
          options.accountNamesById?.[resolvedAccountId]
        ) {
          accountLabel = options.accountNamesById[resolvedAccountId]!;
        } else if (!resolvedAccountId && !binding.accountNameHint) {
          passWarnings.push({
            severity: "warning",
            code: "MISSING_ACCOUNT_BINDING",
            message: `${node.data.label} needs a ledger mapped before posting.`,
            nodeId,
          });
        }
      } else if (
        binding.source === "field" ||
        binding.source === "party_control"
      ) {
        const key =
          binding.fieldKey ??
          (binding.source === "party_control" ? "party_id" : "");
        const fieldVal = key ? contextValues[key] : null;
        resolvedAccountId =
          typeof fieldVal === "string" && fieldVal.trim().length > 0
            ? fieldVal.trim()
            : (binding.accountId ?? null);
        if (
          resolvedAccountId &&
          options.accountNamesById?.[resolvedAccountId]
        ) {
          accountLabel = options.accountNamesById[resolvedAccountId]!;
        } else if (binding.fieldKey) {
          accountLabel =
            binding.accountNameHint ?? `Field: ${binding.fieldKey}`;
        }
      }

      const cpcFieldKey = binding.cpcFieldKey ?? null;
      const cpcId =
        binding.cpcId ??
        (cpcFieldKey && typeof contextValues[cpcFieldKey] === "string"
          ? String(contextValues[cpcFieldKey])
          : null);

      journalLines.push({
        nodeId,
        label: node.data.label,
        side: node.type === "debit_leg" ? "debit" : "credit",
        amount: formatMoney(amt),
        accountSource: binding.source,
        accountId: resolvedAccountId,
        accountLabel,
        cpcId: cpcId || null,
        cpcFieldKey,
        narration: interpolateNarration(
          node.data.narrationTemplate,
          contextValues,
          `${blueprint.name}: ${node.data.label}`,
        ),
        itcEligibility: node.data.itcEligibility,
      });
      continue;
    }

    if (node.type === "inventory_move") {
      if (!active) continue;
      const tblKey = node.data.tableFieldKey ?? "items";
      const rows = tables[tblKey] ?? [];
      const fallbackGodown =
        node.data.godownFieldKey &&
        typeof contextValues[node.data.godownFieldKey] === "string"
          ? String(contextValues[node.data.godownFieldKey])
          : null;
      inventoryMovements.push({
        nodeId,
        direction: node.data.direction ?? "outward",
        tableFieldKey: tblKey,
        rows: rows.map((r) => ({
          stockItemId:
            typeof r.stock_item_id === "string" && r.stock_item_id
              ? r.stock_item_id
              : null,
          stockItemName: String(
            r.item_name ?? r.stock_item_name ?? r.description ?? "Item",
          ),
          qty: formatDecimalPlaces(safeDecimal(r.qty ?? r.quantity, ZERO), 4),
          rate: formatMoney(safeDecimal(r.rate, ZERO)),
          amount: formatMoney(safeDecimal(r.amount, ZERO)),
          godownId:
            typeof r.godown_id === "string" && r.godown_id
              ? r.godown_id
              : fallbackGodown,
        })),
      });
      continue;
    }

    if (node.type === "approval_rule") {
      approvals.push({
        nodeId,
        label: node.data.label,
        approverRole: node.data.approverRole ?? "manager",
        requireAttachment: Boolean(node.data.requireAttachment),
        message:
          node.data.approvalMessage ??
          `Requires ${node.data.approverRole ?? "manager"} approval before posting.`,
        active,
      });
    }
  }

  let totalDebit = ZERO;
  let totalCredit = ZERO;
  for (const line of journalLines) {
    if (line.side === "debit")
      totalDebit = totalDebit.plus(safeDecimal(line.amount));
    else totalCredit = totalCredit.plus(safeDecimal(line.amount));
  }

  if (taxTaxable.gt(0)) {
    taxNetPayable = taxTaxable
      .plus(taxCgst)
      .plus(taxSgst)
      .plus(taxIgst)
      .plus(taxCess)
      .minus(taxTds);
  }

  return {
    journalLines,
    taxSummary: {
      taxableValue: formatMoney(taxTaxable),
      cgst: formatMoney(taxCgst),
      sgst: formatMoney(taxSgst),
      igst: formatMoney(taxIgst),
      cess: formatMoney(taxCess),
      tdsTotal: formatMoney(taxTds),
      netPayable: formatMoney(taxNetPayable),
      itcEligible: taxItc,
      isReverseCharge: taxRcm,
      tdsBreakdown,
    },
    inventoryMovements,
    approvals,
    computedValues,
    totalDebit,
    totalCredit,
    passErrors,
    passWarnings,
  };
}

/**
 * Deterministically compiles, validates, checks DAG acyclicity, evaluates Decimal.js
 * expressions, and verifies zero-sum (Dr === Cr) across active & optional conditional branches.
 */
export function compileAndVerifyBlueprint(
  blueprint: DocumentTypeBlueprint,
  options: CompileOptions = {},
): CompiledBlueprintResult {
  const errors: CompilerDiagnostic[] = [];
  const warnings: CompilerDiagnostic[] = [];

  // 1. Validate unique field keys & 12-col spans
  const seenKeys = new Set<string>();
  const validSpans = new Set<number>([3, 4, 6, 8, 12]);
  for (const field of blueprint.fields) {
    if (seenKeys.has(field.key)) {
      errors.push({
        severity: "error",
        code: "DUPLICATE_FIELD_KEY",
        message: `Duplicate field key '${field.key}'.`,
        fieldKey: field.key,
      });
    }
    seenKeys.add(field.key);
    if (!validSpans.has(field.colSpan)) {
      errors.push({
        severity: "error",
        code: "INVALID_COL_SPAN",
        message: `Field '${field.label}' has invalid column span (${field.colSpan}).`,
        fieldKey: field.key,
      });
    }
  }

  // 2. Validate edge node references
  const nodeIds = new Set(blueprint.nodes.map((n) => n.id));
  for (const edge of blueprint.edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      errors.push({
        severity: "error",
        code: "BROKEN_EDGE_REF",
        message: `Wire '${edge.id}' references a missing node.`,
      });
    }
  }

  // 3. Cycle detection via Kahn's topological sort
  const { order, cycleIds } = runTopologicalSort(
    blueprint.nodes,
    blueprint.edges,
  );
  if (cycleIds.length > 0) {
    errors.push({
      severity: "error",
      code: "CYCLE_DETECTED",
      message: `Circular wire detected involving nodes: ${cycleIds.join(", ")}.`,
      nodeId: cycleIds[0],
    });
    return {
      ok: false,
      isBalanced: false,
      totalDebit: "0.00",
      totalCredit: "0.00",
      difference: "0.00",
      errors,
      warnings,
      journalLines: [],
      taxSummary: {
        taxableValue: "0.00",
        cgst: "0.00",
        sgst: "0.00",
        igst: "0.00",
        cess: "0.00",
        tdsTotal: "0.00",
        netPayable: "0.00",
        itcEligible: true,
        isReverseCharge: false,
        tdsBreakdown: [],
      },
      inventoryMovements: [],
      approvals: [],
      computedValues: {},
      branchResults: [],
      executionOrder: [],
    };
  }

  // 4. Hydrate context values & table aggregates
  const baseValues: Record<string, unknown> = {
    ...blueprint.sampleValues,
    ...(options.sampleValues ?? {}),
  };
  const { tables, tableAggregates } = buildTablesFromFields(
    blueprint.fields,
    baseValues,
  );
  const contextValues: Record<string, unknown> = {
    ...baseValues,
    ...tableAggregates,
  };

  // Evaluate computed fields in order
  for (const field of blueprint.fields) {
    if (field.type !== "computed" || !field.formula) continue;
    const res = evaluateFormulaExpression(field.formula, {
      values: contextValues,
      tables,
    });
    if (!res.ok) {
      errors.push({
        severity: "error",
        code: "COMPUTED_FIELD_ERROR",
        message: `Computed field '${field.label}': ${res.error}`,
        fieldKey: field.key,
      });
    } else {
      contextValues[field.key] = res.decimal.toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_UP,
      );
    }
  }

  // 5. Primary DAG evaluation
  const primary = evaluateDagPass(
    blueprint,
    order,
    { ...contextValues },
    tables,
    options,
  );
  errors.push(...primary.passErrors);
  warnings.push(...primary.passWarnings);

  // Merge computed field values into computedValues
  for (const field of blueprint.fields) {
    if (field.type === "computed" && field.key in contextValues) {
      primary.computedValues[field.key] = formatMoney(
        safeDecimal(contextValues[field.key], ZERO),
      );
    }
  }

  const diff = primary.totalDebit.minus(primary.totalCredit).abs();
  const isMemo =
    blueprint.baseVoucherType === "memorandum" || blueprint.category === "memo";
  const isInventoryOnly =
    blueprint.baseVoucherType === "stock_journal" ||
    blueprint.baseVoucherType === "delivery_note" ||
    blueprint.baseVoucherType === "receipt_note" ||
    blueprint.baseVoucherType === "purchase_order";
  const noGlLegs = primary.journalLines.length === 0;
  const isBalanced =
    isMemo || (isInventoryOnly && noGlLegs) ? true : diff.isZero();

  if (!isBalanced) {
    errors.push({
      severity: "error",
      code: "UNBALANCED_JOURNAL",
      message: `Journal is out of balance by ₹${formatMoney(diff)} (Dr ₹${formatMoney(primary.totalDebit)} vs Cr ₹${formatMoney(primary.totalCredit)}).`,
    });
  }

  // 6. Optional conditional branch verification (up to 4 gates => max 16 combos)
  const branchResults: BranchVerificationResult[] = [
    {
      branchLabel: "Current preview values",
      isBalanced,
      totalDebit: formatMoney(primary.totalDebit),
      totalCredit: formatMoney(primary.totalCredit),
      difference: formatMoney(diff),
    },
  ];

  if (options.verifyAllBranches) {
    const gates = blueprint.nodes.filter((n) => n.type === "condition_gate");
    // Only test gates that affect Dr/Cr legs directly (skip approval-only gates)
    const postingAffectingGates = gates.filter((g) => {
      const downstream = blueprint.edges.filter((e) => e.source === g.id);
      return downstream.some((e) => {
        const tgt = blueprint.nodes.find((n) => n.id === e.target);
        return tgt?.type === "debit_leg" || tgt?.type === "credit_leg";
      });
    });

    if (postingAffectingGates.length > 0 && postingAffectingGates.length <= 3) {
      const combos = 1 << postingAffectingGates.length;
      for (let mask = 0; mask < combos; mask += 1) {
        const forced: Record<string, boolean> = {};
        const labelParts: string[] = [];
        postingAffectingGates.forEach((g, idx) => {
          const val = Boolean(mask & (1 << idx));
          forced[g.id] = val;
          labelParts.push(`${g.data.label}=${val ? "true" : "false"}`);
        });
        const branchPass = evaluateDagPass(
          blueprint,
          order,
          { ...contextValues },
          tables,
          options,
          forced,
        );
        const bDiff = branchPass.totalDebit.minus(branchPass.totalCredit).abs();
        const bBalanced =
          isMemo || (isInventoryOnly && branchPass.journalLines.length === 0)
            ? true
            : bDiff.isZero();
        branchResults.push({
          branchLabel: labelParts.join(" & "),
          isBalanced: bBalanced,
          totalDebit: formatMoney(branchPass.totalDebit),
          totalCredit: formatMoney(branchPass.totalCredit),
          difference: formatMoney(bDiff),
        });
        if (!bBalanced) {
          errors.push({
            severity: "error",
            code: "BRANCH_UNBALANCED",
            message: `Branch [${labelParts.join(" & ")}] is unbalanced by ₹${formatMoney(bDiff)}.`,
          });
        }
      }
    }
  }

  return {
    ok: errors.length === 0 && isBalanced,
    isBalanced,
    totalDebit: formatMoney(primary.totalDebit),
    totalCredit: formatMoney(primary.totalCredit),
    difference: formatMoney(diff),
    errors,
    warnings,
    journalLines: primary.journalLines,
    taxSummary: primary.taxSummary,
    inventoryMovements: primary.inventoryMovements,
    approvals: primary.approvals,
    computedValues: primary.computedValues,
    branchResults,
    executionOrder: order,
  };
}

// ---------------------------------------------------------------------------
// Runtime Kernel Payload Compiler (zero bypass of createAndPostVoucher)
// ---------------------------------------------------------------------------

export interface KernelReadyLine {
  accountId: string;
  debit: string;
  credit: string;
  narration: string;
  itcEligibility?:
    "eligible" | "ineligible_17_5" | "capital_goods" | "input_services" | null;
  costCentreAllocations?: Array<{
    costCentreId: string;
    costCentreName: string;
    amount: string;
  }>;
}

export interface KernelReadyStockLine {
  stockItemId?: string | null;
  stockItemName: string;
  godownId?: string | null;
  quantity: string;
  rate: string;
  amount: string;
  isDeemedPositive: boolean;
}

export function compileBlueprintToKernelInput(
  blueprint: DocumentTypeBlueprint,
  runtimeInput: {
    values: Record<string, unknown>;
    companyStateCode?: string;
    partyStateCode?: string;
    fallbackDebitAccountId?: string | null;
    fallbackCreditAccountId?: string | null;
    accountNamesById?: Record<string, string>;
    costCentreNamesById?: Record<string, string>;
  },
): {
  lines: KernelReadyLine[];
  stockLines: KernelReadyStockLine[];
  totalAmount: string;
  approvals: CompiledApprovalTrigger[];
  taxSummary: CompiledTaxSummary;
} {
  const compiled = compileAndVerifyBlueprint(blueprint, {
    sampleValues: runtimeInput.values,
    companyStateCode: runtimeInput.companyStateCode,
    partyStateCode: runtimeInput.partyStateCode,
    accountNamesById: runtimeInput.accountNamesById,
    verifyAllBranches: false,
  });

  if (!compiled.ok) {
    throw new Error(
      compiled.errors[0]?.message ??
        "Document blueprint failed verification before posting.",
    );
  }

  const lines: KernelReadyLine[] = [];
  for (const jl of compiled.journalLines) {
    const amt = safeDecimal(jl.amount, ZERO);
    if (amt.isZero()) continue;
    const accountId =
      jl.accountId ??
      (jl.side === "debit"
        ? runtimeInput.fallbackDebitAccountId
        : runtimeInput.fallbackCreditAccountId);
    if (!accountId) {
      throw new Error(
        `Missing ledger account for posting leg '${jl.label}'. Configure a ledger in Document Studio or select one on the entry.`,
      );
    }
    const cpcAlloc = jl.cpcId
      ? [
          {
            costCentreId: jl.cpcId,
            costCentreName:
              runtimeInput.costCentreNamesById?.[jl.cpcId] ?? "Cost Centre",
            amount: formatMoney(amt),
          },
        ]
      : undefined;

    lines.push({
      accountId,
      debit: jl.side === "debit" ? formatMoney(amt) : "0.00",
      credit: jl.side === "credit" ? formatMoney(amt) : "0.00",
      narration: jl.narration,
      itcEligibility:
        (jl.itcEligibility as KernelReadyLine["itcEligibility"]) ?? null,
      costCentreAllocations: cpcAlloc,
    });
  }

  const stockLines: KernelReadyStockLine[] = [];
  for (const mv of compiled.inventoryMovements) {
    for (const row of mv.rows) {
      const qty = safeDecimal(row.qty, ZERO);
      if (qty.lte(0)) continue;
      stockLines.push({
        stockItemId: row.stockItemId,
        stockItemName: row.stockItemName,
        godownId: row.godownId,
        quantity: formatDecimalPlaces(qty, 4),
        rate: row.rate,
        amount: row.amount,
        isDeemedPositive: mv.direction === "inward",
      });
    }
  }

  return {
    lines,
    stockLines,
    totalAmount: compiled.totalDebit,
    approvals: compiled.approvals,
    taxSummary: compiled.taxSummary,
  };
}

// ---------------------------------------------------------------------------
// Default Graph Synthesizer (for Founder Mode 1-click Auto-Wire & legacy docs)
// ---------------------------------------------------------------------------

export type AutoWirePreset =
  | "simple_double_entry"
  | "expense_cash"
  | "sales_gst"
  | "purchase_gst_tds"
  | "stock_transfer"
  | "approval_threshold";

export function synthesizeDefaultGraphForFields(
  fields: StudioFieldDef[],
  options: {
    preset?: AutoWirePreset;
    amountFieldKey?: string;
    debitAccountId?: string | null;
    creditAccountId?: string | null;
    debitLabel?: string;
    creditLabel?: string;
    gstRatePercent?: string;
    tdsSection?: string;
    tdsRatePercent?: string;
    approvalThreshold?: string;
  } = {},
): { nodes: StudioNode[]; edges: StudioEdge[] } {
  const preset = options.preset ?? "simple_double_entry";
  const amountField =
    fields.find((f) => f.key === options.amountFieldKey) ??
    fields.find((f) => f.type === "currency") ??
    fields.find((f) => f.type === "item_table");
  const tableField = fields.find((f) => f.type === "item_table");
  const partyField = fields.find((f) => f.type === "party_picker");

  const nodes: StudioNode[] = [];
  const edges: StudioEdge[] = [];

  if (preset === "stock_transfer" && tableField) {
    nodes.push(
      {
        id: "src_table",
        type: "source_table",
        position: { x: 40, y: 80 },
        data: {
          label: tableField.label,
          fieldKey: tableField.key,
          dataType: "table",
        },
      },
      {
        id: "inv_out",
        type: "inventory_move",
        position: { x: 420, y: 40 },
        data: {
          label: "Stock Outward",
          direction: "outward",
          tableFieldKey: tableField.key,
        },
      },
      {
        id: "inv_in",
        type: "inventory_move",
        position: { x: 420, y: 200 },
        data: {
          label: "Stock Inward",
          direction: "inward",
          tableFieldKey: tableField.key,
        },
      },
    );
    edges.push(
      {
        id: "e_out",
        source: "src_table",
        target: "inv_out",
        sourceHandle: "out",
        targetHandle: "in",
        dataType: "table",
      },
      {
        id: "e_in",
        source: "src_table",
        target: "inv_in",
        sourceHandle: "out",
        targetHandle: "in",
        dataType: "table",
      },
    );
    return { nodes: autoLayoutBlueprintGraph(nodes, edges), edges };
  }

  const amtKey = amountField?.key ?? "amount";
  const isTableAmt = amountField?.type === "item_table";

  nodes.push({
    id: "src_amount",
    type: isTableAmt ? "source_table" : "source_field",
    position: { x: 40, y: 120 },
    data: {
      label: amountField?.label ?? "Amount (₹)",
      fieldKey: amtKey,
      dataType: isTableAmt ? "table" : "money",
    },
  });

  if (preset === "sales_gst") {
    const rate = options.gstRatePercent ?? "18";
    nodes.push(
      {
        id: "gst_node",
        type: "gst_split",
        position: { x: 380, y: 80 },
        data: {
          label: `GST Split (${rate}%)`,
          gstRatePercent: rate,
          supplyType: "auto",
          itcEligible: true,
        },
      },
      {
        id: "dr_party",
        type: "debit_leg",
        position: { x: 740, y: 40 },
        data: {
          label: options.debitLabel ?? "Customer Receivable",
          accountBinding: {
            source: partyField ? "party_control" : "fixed",
            fieldKey: partyField?.key ?? null,
            accountId: options.debitAccountId ?? null,
            accountNameHint: options.debitLabel ?? "Sundry Debtors",
          },
        },
      },
      {
        id: "cr_sales",
        type: "credit_leg",
        position: { x: 740, y: 185 },
        data: {
          label: options.creditLabel ?? "Sales Revenue",
          accountBinding: {
            source: "fixed",
            accountId: options.creditAccountId ?? null,
            accountNameHint: options.creditLabel ?? "Sales Accounts",
          },
        },
      },
      {
        id: "cr_cgst",
        type: "credit_leg",
        position: { x: 740, y: 330 },
        data: {
          label: "Output CGST",
          accountBinding: { source: "fixed", accountNameHint: "Output CGST" },
        },
      },
      {
        id: "cr_sgst",
        type: "credit_leg",
        position: { x: 740, y: 475 },
        data: {
          label: "Output SGST",
          accountBinding: { source: "fixed", accountNameHint: "Output SGST" },
        },
      },
      {
        id: "cr_igst",
        type: "credit_leg",
        position: { x: 740, y: 620 },
        data: {
          label: "Output IGST",
          accountBinding: { source: "fixed", accountNameHint: "Output IGST" },
        },
      },
    );
    edges.push(
      {
        id: "e_amt_gst",
        source: "src_amount",
        target: "gst_node",
        sourceHandle: isTableAmt ? "taxable_sum" : "out",
        targetHandle: "taxable",
        dataType: "money",
      },
      {
        id: "e_gst_dr",
        source: "gst_node",
        target: "dr_party",
        sourceHandle: "gross",
        targetHandle: "amount",
        dataType: "money",
        label: "Gross",
      },
      {
        id: "e_amt_cr",
        source: "src_amount",
        target: "cr_sales",
        sourceHandle: isTableAmt ? "taxable_sum" : "out",
        targetHandle: "amount",
        dataType: "money",
        label: "Taxable",
      },
      {
        id: "e_gst_cgst",
        source: "gst_node",
        target: "cr_cgst",
        sourceHandle: "cgst",
        targetHandle: "amount",
        dataType: "money",
        label: "CGST",
      },
      {
        id: "e_gst_sgst",
        source: "gst_node",
        target: "cr_sgst",
        sourceHandle: "sgst",
        targetHandle: "amount",
        dataType: "money",
        label: "SGST",
      },
      {
        id: "e_gst_igst",
        source: "gst_node",
        target: "cr_igst",
        sourceHandle: "igst",
        targetHandle: "amount",
        dataType: "money",
        label: "IGST",
      },
    );
    return { nodes: autoLayoutBlueprintGraph(nodes, edges), edges };
  }

  if (preset === "purchase_gst_tds") {
    const gstRate = options.gstRatePercent ?? "18";
    const tdsSection = options.tdsSection ?? "194J";
    const tdsRate = options.tdsRatePercent ?? "10";
    nodes.push(
      {
        id: "gst_node",
        type: "gst_split",
        position: { x: 380, y: 40 },
        data: {
          label: `Input GST (${gstRate}%)`,
          gstRatePercent: gstRate,
          supplyType: "auto",
          itcEligible: true,
        },
      },
      {
        id: "tds_node",
        type: "tds_calc",
        position: { x: 380, y: 200 },
        data: {
          label: `TDS ${tdsSection} (${tdsRate}%)`,
          tdsSection,
          tdsRatePercent: tdsRate,
          tdsThresholdAmount: "0",
        },
      },
      {
        id: "net_formula",
        type: "formula",
        position: { x: 380, y: 360 },
        data: {
          label: "Net Vendor Payable",
          expression: `${isTableAmt ? `${amtKey}.taxable_sum` : amtKey} + gst_node.total_tax - tds_node.tds_deducted`,
        },
      },
      {
        id: "dr_exp",
        type: "debit_leg",
        position: { x: 740, y: 40 },
        data: {
          label: options.debitLabel ?? "Purchase / Expense",
          accountBinding: {
            source: "fixed",
            accountId: options.debitAccountId ?? null,
            accountNameHint: options.debitLabel ?? "Purchase Accounts",
          },
        },
      },
      {
        id: "dr_cgst",
        type: "debit_leg",
        position: { x: 740, y: 185 },
        data: {
          label: "Input CGST",
          accountBinding: { source: "fixed", accountNameHint: "Input CGST" },
          itcEligibility: "eligible",
        },
      },
      {
        id: "dr_sgst",
        type: "debit_leg",
        position: { x: 740, y: 330 },
        data: {
          label: "Input SGST",
          accountBinding: { source: "fixed", accountNameHint: "Input SGST" },
          itcEligibility: "eligible",
        },
      },
      {
        id: "dr_igst",
        type: "debit_leg",
        position: { x: 740, y: 475 },
        data: {
          label: "Input IGST",
          accountBinding: { source: "fixed", accountNameHint: "Input IGST" },
          itcEligibility: "eligible",
        },
      },
      {
        id: "cr_tds",
        type: "credit_leg",
        position: { x: 740, y: 620 },
        data: {
          label: `TDS Payable (${tdsSection})`,
          accountBinding: { source: "fixed", accountNameHint: "TDS Payable" },
        },
      },
      {
        id: "cr_vendor",
        type: "credit_leg",
        position: { x: 740, y: 765 },
        data: {
          label: options.creditLabel ?? "Vendor Payable",
          accountBinding: {
            source: partyField ? "party_control" : "fixed",
            fieldKey: partyField?.key ?? null,
            accountId: options.creditAccountId ?? null,
            accountNameHint: options.creditLabel ?? "Sundry Creditors",
          },
        },
      },
    );
    // Keep vendor payable exact via expression wired directly from taxable + gst - tds.
    // Remove formula reference complexity by computing net_payable directly from node-local fallback.
    const taxableRef = isTableAmt ? `${amtKey}.taxable_sum` : amtKey;
    nodes[3]!.data.expression = `${taxableRef} + round(${taxableRef} * ${gstRate} / 100, 2) - round(${taxableRef} * ${tdsRate} / 100, 2)`;
    edges.push(
      {
        id: "e_amt_gst",
        source: "src_amount",
        target: "gst_node",
        sourceHandle: isTableAmt ? "taxable_sum" : "out",
        targetHandle: "taxable",
        dataType: "money",
      },
      {
        id: "e_amt_tds",
        source: "src_amount",
        target: "tds_node",
        sourceHandle: isTableAmt ? "taxable_sum" : "out",
        targetHandle: "base",
        dataType: "money",
      },
      {
        id: "e_amt_dr",
        source: "src_amount",
        target: "dr_exp",
        sourceHandle: isTableAmt ? "taxable_sum" : "out",
        targetHandle: "amount",
        dataType: "money",
        label: "Taxable",
      },
      {
        id: "e_gst_cgst",
        source: "gst_node",
        target: "dr_cgst",
        sourceHandle: "cgst",
        targetHandle: "amount",
        dataType: "money",
        label: "CGST",
      },
      {
        id: "e_gst_sgst",
        source: "gst_node",
        target: "dr_sgst",
        sourceHandle: "sgst",
        targetHandle: "amount",
        dataType: "money",
        label: "SGST",
      },
      {
        id: "e_gst_igst",
        source: "gst_node",
        target: "dr_igst",
        sourceHandle: "igst",
        targetHandle: "amount",
        dataType: "money",
        label: "IGST",
      },
      {
        id: "e_tds_cr",
        source: "tds_node",
        target: "cr_tds",
        sourceHandle: "tds_deducted",
        targetHandle: "amount",
        dataType: "money",
        label: "TDS",
      },
      {
        id: "e_net_cr",
        source: "net_formula",
        target: "cr_vendor",
        sourceHandle: "out",
        targetHandle: "amount",
        dataType: "money",
        label: "Net",
      },
    );
    return { nodes: autoLayoutBlueprintGraph(nodes, edges), edges };
  }

  // Default balanced 2-leg entry (plus optional approval condition gate)
  nodes.push(
    {
      id: "dr_leg",
      type: "debit_leg",
      position: { x: 740, y: 60 },
      data: {
        label:
          options.debitLabel ??
          (preset === "expense_cash" ? "Expense Account" : "Debit Account"),
        accountBinding: {
          source: "fixed",
          accountId: options.debitAccountId ?? null,
          accountNameHint:
            options.debitLabel ??
            (preset === "expense_cash" ? "Indirect Expenses" : "Debit Ledger"),
        },
      },
    },
    {
      id: "cr_leg",
      type: "credit_leg",
      position: { x: 740, y: 220 },
      data: {
        label:
          options.creditLabel ??
          (preset === "expense_cash" ? "Cash / Petty Cash" : "Credit Account"),
        accountBinding: {
          source: "fixed",
          accountId: options.creditAccountId ?? null,
          accountNameHint:
            options.creditLabel ??
            (preset === "expense_cash" ? "Cash" : "Credit Ledger"),
        },
      },
    },
  );
  edges.push(
    {
      id: "e_src_dr",
      source: "src_amount",
      target: "dr_leg",
      sourceHandle: isTableAmt ? "taxable_sum" : "out",
      targetHandle: "amount",
      dataType: "money",
      label: "Dr",
    },
    {
      id: "e_src_cr",
      source: "src_amount",
      target: "cr_leg",
      sourceHandle: isTableAmt ? "taxable_sum" : "out",
      targetHandle: "amount",
      dataType: "money",
      label: "Cr",
    },
  );

  if (preset === "approval_threshold" || options.approvalThreshold) {
    const threshold = options.approvalThreshold ?? "5000";
    nodes.push(
      {
        id: "cond_approval",
        type: "condition_gate",
        position: { x: 380, y: 240 },
        data: {
          label: `Amount > ₹${threshold}`,
          conditionExpr: `${isTableAmt ? `${amtKey}.taxable_sum` : amtKey} > ${threshold}`,
        },
      },
      {
        id: "approval_mgr",
        type: "approval_rule",
        position: { x: 740, y: 380 },
        data: {
          label: "Manager Approval",
          approverRole: "manager",
          requireAttachment: true,
          approvalMessage: `Attach receipt and obtain manager sign-off above ₹${threshold}.`,
        },
      },
    );
    edges.push(
      {
        id: "e_amt_cond",
        source: "src_amount",
        target: "cond_approval",
        sourceHandle: isTableAmt ? "taxable_sum" : "out",
        targetHandle: "in",
        dataType: "money",
      },
      {
        id: "e_cond_appr",
        source: "cond_approval",
        target: "approval_mgr",
        sourceHandle: "true",
        targetHandle: "in",
        dataType: "boolean",
        label: "Yes",
      },
    );
  }

  return { nodes: autoLayoutBlueprintGraph(nodes, edges), edges };
}
