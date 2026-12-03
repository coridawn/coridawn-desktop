import Decimal from "decimal.js";

export type FilterFieldType =
  | "text"
  | "number"
  | "money"
  | "date"
  | "enum"
  | "status"
  | "party"
  | "item"
  | "account"
  | "boolean"
  | "tags";

export type FilterOperator =
  // text
  | "contains"
  | "starts_with"
  | "equals"
  | "is_empty"
  // number / money
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  // date
  | "today"
  | "yesterday"
  | "this_week"
  | "this_month"
  | "this_quarter"
  | "this_fy"
  | "last_fy"
  | "custom_range"
  | "before"
  | "after"
  // enum / status / entity / tags
  | "is"
  | "is_not"
  | "any_of";

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterFieldDef<TRow = unknown> {
  id: string;
  label: string;
  type?: FilterFieldType;
  options?: FilterOption[];
  /** Optional custom value extractor for client/hybrid filtering */
  accessor?: (row: TRow) => unknown;
}

export interface ActiveFilter {
  fieldId: string;
  operator: FilterOperator;
  value: string;
  /** Secondary value for 'between' and 'custom_range' */
  valueTo?: string;
  /** Multi-values for 'any_of' */
  values?: string[];
  negated?: boolean;
}

export interface SearchToken {
  raw: string;
  key: string;
  operator: FilterOperator;
  value: string;
  valueTo?: string;
  negated: boolean;
}

export interface ParsedSearchQuery {
  tokens: SearchToken[];
  freeText: string;
}

export interface SortSpec {
  columnId: string;
  direction: "asc" | "desc";
}

export interface SavedViewSpec {
  id: string;
  label: string;
  count?: number;
  builtIn?: boolean;
  filters?: ActiveFilter[];
  search?: string;
  sort?: SortSpec[];
  hiddenColumns?: string[];
  columnOrder?: string[];
}

const KNOWN_MODIFIER_KEYS = new Set([
  "party",
  "item",
  "account",
  "type",
  "status",
  "amount",
  "total",
  "price",
  "rate",
  "qty",
  "quantity",
  "date",
  "due",
  "tag",
  "no",
  "number",
  "has",
  "is",
  "gstin",
  "hsn",
  "godown",
  "side",
]);

const MAX_QUERY_LENGTH = 2000;

/**
 * Pure search modifier parser per B3.
 * Supports:
 * - party:falgun, item:"brass bearing", type:sale, status:unpaid
 * - amount:>10000, amount:>=10000, amount:<5000, amount:<=5000, amount:!=0, amount:5000..20000
 * - date:this-month, date:today, date:this-fy, date:2026-04-01..2026-06-30
 * - due:overdue, tag:retail, no:RCV/00, has:note, is:draft
 * - -status:posted (negation prefix)
 * - Free text words and quoted phrases
 */
export function parseSearchQuery(
  input: string,
  fields: readonly FilterFieldDef[] = [],
): ParsedSearchQuery {
  if (!input || typeof input !== "string") {
    return { tokens: [], freeText: "" };
  }

  const trimmed = input.slice(0, MAX_QUERY_LENGTH).trim();
  if (!trimmed) {
    return { tokens: [], freeText: "" };
  }

  const segments: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (ch === "\\" && i + 1 < trimmed.length && trimmed[i + 1] === '"') {
      current += '"';
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
      continue;
    }
    if (!inQuotes && /\s/.test(ch)) {
      if (current.length > 0) {
        segments.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) {
    segments.push(current);
  }

  const tokens: SearchToken[] = [];
  const freeWords: string[] = [];
  const fieldsByKey = new Map(
    fields.map((field) => [field.id.toLowerCase(), field]),
  );

  for (const seg of segments) {
    let working = seg;
    let negated = false;
    if (working.startsWith("-") && working.length > 1) {
      negated = true;
      working = working.slice(1);
    }

    const colonIdx = working.indexOf(":");
    if (colonIdx <= 0) {
      freeWords.push(unquoteSegment(seg));
      continue;
    }

    const rawKey = working.slice(0, colonIdx).toLowerCase();
    const field = fieldsByKey.get(rawKey);
    if (
      !field &&
      (fields.length > 0 || !KNOWN_MODIFIER_KEYS.has(rawKey))
    ) {
      freeWords.push(unquoteSegment(seg));
      continue;
    }

    const rawVal = unquoteSegment(working.slice(colonIdx + 1));
    if (!rawVal) {
      // Malformed trailing colon like `party:` -> treat as free text
      freeWords.push(unquoteSegment(seg));
      continue;
    }

    const parsed = field
      ? parseFieldModifierValue(field, rawVal, negated)
      : parseModifierValue(rawKey, rawVal, negated);
    tokens.push({
      raw: seg,
      key: parsed.key,
      operator: parsed.operator,
      value: parsed.value,
      valueTo: parsed.valueTo,
      negated: parsed.negated,
    });
  }

  return {
    tokens,
    freeText: freeWords.filter(Boolean).join(" ").trim(),
  };
}

function parseFieldModifierValue(
  field: FilterFieldDef,
  value: string,
  negated: boolean,
): Omit<SearchToken, "raw"> {
  const type = field.type ?? "text";

  if (type === "number" || type === "money") {
    return parseNumericModifier(field.id, value, negated);
  }

  if (type === "date") {
    return { ...parseModifierValue("date", value, negated), key: field.id };
  }

  if (
    type === "enum" ||
    type === "status" ||
    type === "party" ||
    type === "item" ||
    type === "account" ||
    type === "boolean"
  ) {
    const explicitNot = value.startsWith("!=");
    const explicitEquals = value.startsWith("=");
    const isNot = negated !== explicitNot;
    const normalizedValue =
      explicitNot || explicitEquals ? value.slice(explicitNot ? 2 : 1) : value;
    return {
      key: field.id,
      operator: isNot ? "is_not" : "is",
      value: normalizedValue.toLowerCase(),
      negated: isNot,
    };
  }

  if (value.toLowerCase() === "empty" || value.toLowerCase() === "is_empty") {
    return {
      key: field.id,
      operator: negated ? "is_not" : "is_empty",
      value: "",
      negated,
    };
  }

  if (value.startsWith("!=")) {
    return {
      key: field.id,
      operator: "is_not",
      value: value.slice(2),
      negated,
    };
  }

  const explicitEquals = value.startsWith("=");
  return {
    key: field.id,
    operator: explicitEquals ? "equals" : negated ? "is_not" : "contains",
    value: explicitEquals ? value.slice(1) : value,
    negated,
  };
}

function unquoteSegment(str: string): string {
  const s = str.trim();
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    return s.slice(1, -1).trim();
  }
  if (s.startsWith('"')) {
    return s.slice(1).trim();
  }
  return s;
}

function parseModifierValue(
  key: string,
  val: string,
  negated: boolean,
): Omit<SearchToken, "raw"> {
  const normalizedKey =
    key === "number" ? "no" : key === "quantity" ? "qty" : key;

  // Handle `is:draft`, `is:posted`, `is:overdue`, `is:unpaid`, `is:paid`
  if (normalizedKey === "is") {
    const lower = val.toLowerCase();
    if (lower === "overdue") {
      return {
        key: "due",
        operator: negated ? "is_not" : "is",
        value: "overdue",
        negated,
      };
    }
    return {
      key: "status",
      operator: negated ? "is_not" : "is",
      value: lower,
      negated,
    };
  }

  // Handle `has:note`, `has:gstin`, `has:reference`
  if (normalizedKey === "has") {
    return {
      key: val.toLowerCase(),
      operator: negated ? "is_empty" : "contains",
      value: "*",
      negated,
    };
  }

  // Handle numeric/money modifiers (`amount`, `total`, `price`, `rate`, `qty`)
  if (
    normalizedKey === "amount" ||
    normalizedKey === "total" ||
    normalizedKey === "price" ||
    normalizedKey === "rate" ||
    normalizedKey === "qty"
  ) {
    return parseNumericModifier(normalizedKey, val, negated);
  }

  // Handle date modifiers
  if (normalizedKey === "date") {
    const lower = val.toLowerCase().replace(/-/g, "_");
    if (val.includes("..")) {
      const [fromDate, toDate] = val.split("..");
      return {
        key: "date",
        operator: "custom_range",
        value: (fromDate ?? "").trim(),
        valueTo: (toDate ?? "").trim(),
        negated,
      };
    }
    if (
      lower === "today" ||
      lower === "yesterday" ||
      lower === "this_week" ||
      lower === "this_month" ||
      lower === "this_quarter" ||
      lower === "this_fy" ||
      lower === "last_fy"
    ) {
      return {
        key: "date",
        operator: lower as FilterOperator,
        value: lower,
        negated,
      };
    }
    if (val.startsWith(">") || val.startsWith("after:")) {
      return {
        key: "date",
        operator: "after",
        value: val.replace(/^>|after:/, "").trim(),
        negated,
      };
    }
    if (val.startsWith("<") || val.startsWith("before:")) {
      return {
        key: "date",
        operator: "before",
        value: val.replace(/^<|before:/, "").trim(),
        negated,
      };
    }
    return {
      key: "date",
      operator: negated ? "is_not" : "is",
      value: val.trim(),
      negated,
    };
  }

  // Handle enum/status/type/due/side
  if (
    normalizedKey === "status" ||
    normalizedKey === "type" ||
    normalizedKey === "due" ||
    normalizedKey === "side"
  ) {
    return {
      key: normalizedKey,
      operator: negated ? "is_not" : "is",
      value: val.toLowerCase(),
      negated,
    };
  }

  // Default text/entity match (party, item, account, tag, no, gstin, hsn, godown)
  return {
    key: normalizedKey,
    operator: negated ? "is_not" : "contains",
    value: val,
    negated,
  };
}

function parseNumericModifier(
  key: string,
  value: string,
  negated: boolean,
): Omit<SearchToken, "raw"> {
  if (value.includes("..")) {
    const [fromRaw, toRaw] = value.split("..");
    const fromClean = cleanNumericString(fromRaw ?? "");
    const toClean = cleanNumericString(toRaw ?? "");
    if (fromClean !== "" && toClean !== "") {
      return {
        key,
        operator: "between",
        value: fromClean,
        valueTo: toClean,
        negated,
      };
    }
  }
  if (value.startsWith(">=")) {
    return {
      key,
      operator: negated ? "lt" : "gte",
      value: cleanNumericString(value.slice(2)),
      negated,
    };
  }
  if (value.startsWith("<=")) {
    return {
      key,
      operator: negated ? "gt" : "lte",
      value: cleanNumericString(value.slice(2)),
      negated,
    };
  }
  if (value.startsWith("!=")) {
    return {
      key,
      operator: negated ? "eq" : "neq",
      value: cleanNumericString(value.slice(2)),
      negated,
    };
  }
  if (value.startsWith(">")) {
    return {
      key,
      operator: negated ? "lte" : "gt",
      value: cleanNumericString(value.slice(1)),
      negated,
    };
  }
  if (value.startsWith("<")) {
    return {
      key,
      operator: negated ? "gte" : "lt",
      value: cleanNumericString(value.slice(1)),
      negated,
    };
  }
  if (value.startsWith("=")) {
    return {
      key,
      operator: negated ? "neq" : "eq",
      value: cleanNumericString(value.slice(1)),
      negated,
    };
  }
  return {
    key,
    operator: negated ? "neq" : "eq",
    value: cleanNumericString(value),
    negated,
  };
}

function cleanNumericString(s: string): string {
  return s.replace(/[₹,\s]/g, "").trim();
}

/**
 * Converts a SearchToken into an ActiveFilter so search tokens and filter pills interoperate cleanly.
 */
export function tokenToActiveFilter(token: SearchToken): ActiveFilter {
  return {
    fieldId: token.key,
    operator: token.operator,
    value: token.value,
    valueTo: token.valueTo,
    negated: token.negated,
  };
}

/**
 * Resolve date range `[startIso, endIso]` for relative Indian accounting date operators.
 * Indian FY runs April 1 to March 31.
 */
export function resolveDatePresetRange(
  operator: FilterOperator,
  referenceDate: Date = new Date(),
): [string, string] | null {
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth(); // 0-indexed (0 = Jan, 3 = Apr)
  const d = referenceDate.getDate();

  const fmt = (dt: Date) => {
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    return `${yy}-${mm}-${dd}`;
  };

  switch (operator) {
    case "today": {
      const s = fmt(new Date(y, m, d));
      return [s, s];
    }
    case "yesterday": {
      const s = fmt(new Date(y, m, d - 1));
      return [s, s];
    }
    case "this_week": {
      const dayOfWeek = referenceDate.getDay();
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const start = new Date(y, m, d + diffToMonday);
      const end = new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + 6,
      );
      return [fmt(start), fmt(end)];
    }
    case "this_month": {
      const start = new Date(y, m, 1);
      const end = new Date(y, m + 1, 0);
      return [fmt(start), fmt(end)];
    }
    case "this_quarter": {
      const qStartMonth = Math.floor(m / 3) * 3;
      const start = new Date(y, qStartMonth, 1);
      const end = new Date(y, qStartMonth + 3, 0);
      return [fmt(start), fmt(end)];
    }
    case "this_fy": {
      const fyStartYear = m >= 3 ? y : y - 1;
      return [`${fyStartYear}-04-01`, `${fyStartYear + 1}-03-31`];
    }
    case "last_fy": {
      const fyStartYear = (m >= 3 ? y : y - 1) - 1;
      return [`${fyStartYear}-04-01`, `${fyStartYear + 1}-03-31`];
    }
    default:
      return null;
  }
}

/**
 * Evaluate a single ActiveFilter against a field value.
 */
export function matchesFilterValue(
  rawVal: unknown,
  filter: ActiveFilter,
  fieldType: FilterFieldType = "text",
  referenceDate: Date = new Date(),
): boolean {
  const strVal =
    rawVal === null || rawVal === undefined ? "" : String(rawVal).trim();

  // Handle is_empty
  if (filter.operator === "is_empty") {
    return strVal.length === 0;
  }

  // Handle 'has:*' presence filter
  if (filter.value === "*" && filter.operator === "contains") {
    return strVal.length > 0;
  }

  // Handle numeric / money comparisons using Decimal.js
  if (
    fieldType === "money" ||
    fieldType === "number" ||
    filter.operator === "eq" ||
    filter.operator === "neq" ||
    filter.operator === "gt" ||
    filter.operator === "gte" ||
    filter.operator === "lt" ||
    filter.operator === "lte" ||
    filter.operator === "between"
  ) {
    try {
      const rowDec = new Decimal(cleanNumericString(strVal || "0") || "0");
      const targetDec = new Decimal(
        cleanNumericString(filter.value || "0") || "0",
      );
      switch (filter.operator) {
        case "eq":
        case "is":
        case "equals":
          return rowDec.equals(targetDec);
        case "neq":
        case "is_not":
          return !rowDec.equals(targetDec);
        case "gt":
          return rowDec.greaterThan(targetDec);
        case "gte":
          return rowDec.greaterThanOrEqualTo(targetDec);
        case "lt":
          return rowDec.lessThan(targetDec);
        case "lte":
          return rowDec.lessThanOrEqualTo(targetDec);
        case "between": {
          const toDec = new Decimal(
            cleanNumericString(filter.valueTo || filter.value || "0") || "0",
          );
          const min = Decimal.min(targetDec, toDec);
          const max = Decimal.max(targetDec, toDec);
          return (
            rowDec.greaterThanOrEqualTo(min) && rowDec.lessThanOrEqualTo(max)
          );
        }
        default:
          break;
      }
    } catch {
      return false;
    }
  }

  // Handle date comparisons
  if (
    fieldType === "date" ||
    filter.operator === "today" ||
    filter.operator === "yesterday" ||
    filter.operator === "this_week" ||
    filter.operator === "this_month" ||
    filter.operator === "this_quarter" ||
    filter.operator === "this_fy" ||
    filter.operator === "last_fy" ||
    filter.operator === "custom_range" ||
    filter.operator === "before" ||
    filter.operator === "after"
  ) {
    const isoDate = strVal.slice(0, 10);
    if (!isoDate) return false;
    const presetRange = resolveDatePresetRange(filter.operator, referenceDate);
    if (presetRange) {
      const [start, end] = presetRange;
      const inRange = isoDate >= start && isoDate <= end;
      return filter.negated ? !inRange : inRange;
    }
    if (filter.operator === "custom_range") {
      const start = (filter.value || "").slice(0, 10);
      const end = (filter.valueTo || filter.value || "").slice(0, 10);
      const inRange = (!start || isoDate >= start) && (!end || isoDate <= end);
      return filter.negated ? !inRange : inRange;
    }
    if (filter.operator === "before") {
      const bound = (filter.value || "").slice(0, 10);
      return filter.negated ? isoDate >= bound : isoDate < bound;
    }
    if (filter.operator === "after") {
      const bound = (filter.value || "").slice(0, 10);
      return filter.negated ? isoDate <= bound : isoDate > bound;
    }
  }

  // Handle multi-value 'any_of' (OR within a field)
  if (filter.operator === "any_of") {
    const list =
      filter.values && filter.values.length > 0
        ? filter.values
        : filter.value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    if (list.length === 0) return true;
    const lowerRow = strVal.toLowerCase();
    const matched = list.some(
      (item) =>
        lowerRow === item.toLowerCase() ||
        lowerRow.includes(item.toLowerCase()),
    );
    return filter.negated ? !matched : matched;
  }

  const lowerVal = strVal.toLowerCase();
  const lowerTarget = (filter.value ?? "").toLowerCase().trim();

  switch (filter.operator) {
    case "starts_with":
      return filter.negated
        ? !lowerVal.startsWith(lowerTarget)
        : lowerVal.startsWith(lowerTarget);
    case "equals":
    case "is": {
      // Allow alias matching for sale/sales and purchase/purchases
      const eq =
        lowerVal === lowerTarget ||
        (lowerTarget === "sale" && lowerVal === "sales") ||
        (lowerTarget === "sales" && lowerVal === "sale") ||
        (lowerTarget === "purchase" && lowerVal === "purchases") ||
        (lowerTarget === "purchases" && lowerVal === "purchase");
      return filter.negated ? !eq : eq;
    }
    case "is_not": {
      const eq =
        lowerVal === lowerTarget ||
        (lowerTarget === "sale" && lowerVal === "sales") ||
        (lowerTarget === "sales" && lowerVal === "sale") ||
        (lowerTarget === "purchase" && lowerVal === "purchases") ||
        (lowerTarget === "purchases" && lowerVal === "purchase");
      return !eq;
    }
    case "contains":
    default: {
      const has = lowerVal.includes(lowerTarget);
      return filter.negated ? !has : has;
    }
  }
}

export function filterRowsByQuery<TRow>(
  rows: readonly TRow[],
  query: string,
  fields: readonly FilterFieldDef[],
  activeFilters: readonly ActiveFilter[] = [],
  getFieldValue: (row: TRow, fieldId: string) => unknown = getDefaultFieldValue,
): TRow[] {
  const parsed = parseSearchQuery(query, fields);
  const fieldById = new Map(
    fields.map((field) => [field.id.toLowerCase(), field]),
  );
  const filters = [
    ...activeFilters,
    ...parsed.tokens.map(tokenToActiveFilter),
  ];
  const searchTerms = parsed.freeText.toLowerCase().split(/\s+/).filter(Boolean);

  return rows.filter((row) => {
    for (const filter of filters) {
      const field = fieldById.get(filter.fieldId.toLowerCase());
      if (
        field &&
        !matchesFilterValue(
          getFieldValue(row, field.id),
          filter,
          field.type ?? "text",
        )
      ) {
        return false;
      }
    }

    return searchTerms.every((term) =>
      fields.some((field) =>
        toSearchText(getFieldValue(row, field.id)).includes(term),
      ),
    );
  });
}

function getDefaultFieldValue(row: unknown, fieldId: string): unknown {
  if (typeof row !== "object" || row === null) return undefined;
  return Reflect.get(row, fieldId);
}

function toSearchText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) {
    return value.map(toSearchText).filter(Boolean).join(" ").toLowerCase();
  }
  if (typeof value === "object") return "";
  return String(value).toLowerCase();
}

/**
 * Multi-column stable sort comparator per B4:
 * - Supports asc / desc
 * - Shift-click multi-sort
 * - Nulls / empty strings ALWAYS sort last regardless of asc / desc
 * - Money / numeric columns sort by Decimal value, never by string
 * - Stable tie-breaking by original index
 */
export function sortRowsMulti<TRow>(
  rows: readonly TRow[],
  sorts: readonly SortSpec[],
  getColumnMeta: (columnId: string) => {
    accessor: (row: TRow) => unknown;
    type?: FilterFieldType;
  } | null,
): TRow[] {
  if (!sorts.length || rows.length <= 1) {
    return [...rows];
  }

  const indexed = rows.map((row, idx) => ({ row, idx }));

  indexed.sort((a, b) => {
    for (const sort of sorts) {
      const meta = getColumnMeta(sort.columnId);
      if (!meta) continue;

      const rawA = meta.accessor(a.row);
      const rawB = meta.accessor(b.row);

      const emptyA =
        rawA === null ||
        rawA === undefined ||
        (typeof rawA === "string" && rawA.trim() === "");
      const emptyB =
        rawB === null ||
        rawB === undefined ||
        (typeof rawB === "string" && rawB.trim() === "");

      if (emptyA && emptyB) continue;
      // Nulls last regardless of asc or desc
      if (emptyA) return 1;
      if (emptyB) return -1;

      const dir = sort.direction === "asc" ? 1 : -1;

      if (meta.type === "money" || meta.type === "number") {
        try {
          const decA = new Decimal(cleanNumericString(String(rawA)) || "0");
          const decB = new Decimal(cleanNumericString(String(rawB)) || "0");
          const cmp = decA.comparedTo(decB);
          if (cmp !== 0) return cmp * dir;
          continue;
        } catch {
          // Fallback to string compare
        }
      }

      if (meta.type === "date") {
        const strA = String(rawA).slice(0, 10);
        const strB = String(rawB).slice(0, 10);
        if (strA !== strB) {
          return (strA < strB ? -1 : 1) * dir;
        }
        continue;
      }

      const strA = String(rawA).toLowerCase();
      const strB = String(rawB).toLowerCase();
      const cmp = strA.localeCompare(strB, "en-IN", { numeric: true });
      if (cmp !== 0) return cmp * dir;
    }

    // Stable tie-breaker
    return a.idx - b.idx;
  });

  return indexed.map((item) => item.row);
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel injection) per B6:
 * Any string cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (unless it's a pure valid decimal number like `-1250.00`)
 * is prefixed with a single quote `'` so Excel/Sheets never executes it as a formula.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (!str) return "";

  const firstChar = str[0];
  if (
    firstChar === "=" ||
    firstChar === "+" ||
    firstChar === "@" ||
    firstChar === "\t" ||
    firstChar === "\r" ||
    (firstChar === "-" && !/^-\d+(\.\d+)?$/.test(str.trim()))
  ) {
    return `'${str}`;
  }
  return str;
}

/**
 * Serializes rows + headers into RFC-4180 CSV with formula-injection protection.
 */
export function serializeFormulaSafeCsv(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
): string {
  const escapeCell = (cell: unknown): string => {
    const safe = sanitizeSpreadsheetCell(cell);
    if (
      safe.includes(",") ||
      safe.includes('"') ||
      safe.includes("\n") ||
      safe.includes("\r")
    ) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };

  const lines = [
    headers.map(escapeCell).join(","),
    ...rows.map((r) => r.map(escapeCell).join(",")),
  ];
  return lines.join("\n");
}

/**
 * Sums a numeric/money column across rows using Decimal.js, returning a 2-decimal string.
 */
export function sumDecimalColumn<TRow>(
  rows: readonly TRow[],
  accessor: (row: TRow) => string | number | null | undefined,
): string {
  let sum = new Decimal(0);
  for (const row of rows) {
    const val = accessor(row);
    if (val === null || val === undefined || val === "") continue;
    try {
      const cleaned = cleanNumericString(String(val));
      if (cleaned) {
        sum = sum.plus(new Decimal(cleaned));
      }
    } catch {
      // Ignore non-numeric cells
    }
  }
  return sum.toFixed(2);
}
