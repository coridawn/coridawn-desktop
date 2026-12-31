"use client";

import Decimal from "decimal.js";
import type { ColumnDataType, FilterClause, FilterOperator } from "./types";

function parseFilterDecimal(raw: unknown): Decimal | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const cleaned = String(raw).replace(/[₹,\s]/g, "");
  if (!cleaned) return null;
  try {
    const d = new Decimal(cleaned);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

/**
 * Get the column data type from a column definition key.
 */
export function getColumnType(
  columnDef: Record<string, unknown>,
): ColumnDataType {
  const dataType = columnDef.dataType;
  if (typeof dataType === "string" && isValidColumnDataType(dataType)) {
    return dataType;
  }
  // Infer from accessorKey or id
  const key = (columnDef.accessorKey ?? columnDef.id ?? "")
    .toString()
    .toLowerCase();
  if (
    key.includes("amount") ||
    key.includes("price") ||
    key.includes("total") ||
    key.includes("balance") ||
    key.includes("debit") ||
    key.includes("credit")
  ) {
    return "currency";
  }
  if (
    key.includes("date") ||
    key.includes("time") ||
    key.includes("created") ||
    key.includes("posted")
  ) {
    return "date";
  }
  if (key.includes("status") || key.includes("state")) {
    return "status";
  }
  if (
    key.includes("active") ||
    key.includes("enabled") ||
    key.includes("deleted") ||
    key.includes("cancelled")
  ) {
    return "boolean";
  }
  if (
    key.includes("number") ||
    key.includes("count") ||
    key.includes("qty") ||
    key.includes("quantity")
  ) {
    return "number";
  }
  if (
    key.includes("party") ||
    key.includes("customer") ||
    key.includes("vendor") ||
    key.includes("supplier")
  ) {
    return "party";
  }
  if (
    key.includes("doc") ||
    key.includes("invoice") ||
    key.includes("voucher") ||
    key.includes("reference")
  ) {
    return "documentNumber";
  }
  return "text";
}

function isValidColumnDataType(value: string): value is ColumnDataType {
  const validTypes: ColumnDataType[] = [
    "text",
    "number",
    "date",
    "currency",
    "status",
    "enum",
    "boolean",
    "documentNumber",
    "party",
    "percent",
    "quantity",
    "dateTime",
    "reference",
    "avatar",
    "attachment",
    "progress",
    "sparkline",
    "rating",
    "drCrBalance",
    "ageingBucket",
    "stockLevel",
    "gstRate",
  ];
  return validTypes.includes(value as ColumnDataType);
}

/**
 * Get available filter operators for a column data type.
 */
export function getFilterOperators(dataType: ColumnDataType): FilterOperator[] {
  const operators: Record<ColumnDataType, FilterOperator[]> = {
    text: [
      "contains",
      "notContains",
      "equals",
      "notEquals",
      "startsWith",
      "endsWith",
      "isEmpty",
      "isNotEmpty",
    ],
    number: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    date: ["isOn", "isBefore", "isAfter", "isBetween", "isEmpty", "isNotEmpty"],
    currency: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    status: ["equals", "notEquals"],
    enum: ["equals", "notEquals"],
    boolean: ["isTrue", "isFalse"],
    documentNumber: [
      "contains",
      "equals",
      "startsWith",
      "isEmpty",
      "isNotEmpty",
    ],
    party: ["contains", "equals", "startsWith", "isEmpty", "isNotEmpty"],
    percent: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    quantity: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    dateTime: [
      "isOn",
      "isBefore",
      "isAfter",
      "isBetween",
      "isEmpty",
      "isNotEmpty",
    ],
    reference: ["contains", "equals", "startsWith", "isEmpty", "isNotEmpty"],
    avatar: [],
    attachment: ["isEmpty", "isNotEmpty"],
    progress: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    sparkline: [],
    rating: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    drCrBalance: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    ageingBucket: ["equals", "notEquals"],
    stockLevel: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    gstRate: ["equals", "notEquals"],
    title: [
      "contains",
      "notContains",
      "equals",
      "notEquals",
      "startsWith",
      "endsWith",
      "isEmpty",
      "isNotEmpty",
    ],
    longText: ["contains", "notContains", "isEmpty", "isNotEmpty"],
    note: ["contains", "notContains", "isEmpty", "isNotEmpty"],
    qty: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    money: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "greaterThanOrEqual",
      "lessThanOrEqual",
      "between",
      "isEmpty",
      "isNotEmpty",
    ],
    tax: ["equals", "notEquals", "greaterThan", "lessThan", "between"],
    datetime: [
      "isOn",
      "isBefore",
      "isAfter",
      "isBetween",
      "isEmpty",
      "isNotEmpty",
    ],
    select: ["equals", "notEquals"],
    relation: ["contains", "equals", "startsWith", "isEmpty", "isNotEmpty"],
    stock: ["equals", "notEquals", "greaterThan", "lessThan", "between"],
    inventory: ["equals", "notEquals", "greaterThan", "lessThan", "between"],
    person: ["contains", "equals", "startsWith", "isEmpty", "isNotEmpty"],
    media: ["isEmpty", "isNotEmpty"],
    formula: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "isEmpty",
      "isNotEmpty",
    ],
    computed: [
      "equals",
      "notEquals",
      "greaterThan",
      "lessThan",
      "isEmpty",
      "isNotEmpty",
    ],
    ai: ["contains", "equals", "isEmpty", "isNotEmpty"],
  };
  return operators[dataType];
}

/**
 * Check if a filter operator is valid for a given column data type.
 */
export function isValidOperator(
  dataType: ColumnDataType,
  operator: FilterOperator,
): boolean {
  return getFilterOperators(dataType).includes(operator);
}

/**
 * Apply a filter clause to a row value. Returns true if the row matches the filter.
 */
export function applyFilter(rowValue: unknown, clause: FilterClause): boolean {
  const { operator, value } = clause;

  // Handle null/undefined values
  const isNull = rowValue === null || rowValue === undefined;

  // Empty checks
  if (operator === "isEmpty")
    return (
      isNull ||
      rowValue === "" ||
      (typeof rowValue === "string" && rowValue.trim() === "")
    );
  if (operator === "isNotEmpty")
    return (
      !isNull &&
      rowValue !== "" &&
      (typeof rowValue !== "string" || rowValue.trim() !== "")
    );

  // If value is null and operator is not empty check, row must also be null
  if (value === null || value === undefined) {
    return isNull;
  }

  // Boolean checks
  if (operator === "isTrue")
    return rowValue === true || rowValue === "true" || rowValue === 1;
  if (operator === "isFalse")
    return rowValue === false || rowValue === "false" || rowValue === 0;

  // String operations
  const stringValue = String(rowValue ?? "").toLowerCase();
  const searchValue = String(value).toLowerCase();

  if (operator === "contains") return stringValue.includes(searchValue);
  if (operator === "notContains") return !stringValue.includes(searchValue);
  if (operator === "equals") return stringValue === searchValue;
  if (operator === "notEquals") return stringValue !== searchValue;
  if (operator === "startsWith") return stringValue.startsWith(searchValue);
  if (operator === "endsWith") return stringValue.endsWith(searchValue);

  // Numeric operations (Decimal.js — zero float drift)
  const decRow = parseFilterDecimal(rowValue);
  if (
    operator === "greaterThan" ||
    operator === "lessThan" ||
    operator === "greaterThanOrEqual" ||
    operator === "lessThanOrEqual"
  ) {
    const decTarget = parseFilterDecimal(value);
    if (decRow && decTarget) {
      if (operator === "greaterThan") return decRow.gt(decTarget);
      if (operator === "lessThan") return decRow.lt(decTarget);
      if (operator === "greaterThanOrEqual") return decRow.gte(decTarget);
      if (operator === "lessThanOrEqual") return decRow.lte(decTarget);
    }
    return false;
  }

  // Between operations (value is [min, max] array, Decimal.js)
  if (operator === "between" && Array.isArray(value) && value.length === 2) {
    const min = parseFilterDecimal(value[0]);
    const max = parseFilterDecimal(value[1]);
    if (decRow && min && max) {
      return decRow.gte(min) && decRow.lte(max);
    }
    return false;
  }

  // Date operations (value is ISO string or [start, end] array)
  const dateValue =
    typeof rowValue === "string" ? new Date(rowValue).getTime() : NaN;
  if (operator === "isOn" && !isNaN(dateValue)) {
    const target = new Date(String(value)).getTime();
    if (!isNaN(target)) {
      // Compare date parts only
      return isSameDay(dateValue, target);
    }
  }
  if (operator === "isBefore" && !isNaN(dateValue)) {
    const target = new Date(String(value)).getTime();
    if (!isNaN(target)) return dateValue < startOfDay(target);
  }
  if (operator === "isAfter" && !isNaN(dateValue)) {
    const target = new Date(String(value)).getTime();
    if (!isNaN(target)) return dateValue >= startOfDay(target);
  }
  if (
    operator === "isBetween" &&
    Array.isArray(value) &&
    value.length === 2 &&
    !isNaN(dateValue)
  ) {
    const start = new Date(String(value[0])).getTime();
    const end = new Date(String(value[1])).getTime();
    if (!isNaN(start) && !isNaN(end)) {
      return dateValue >= startOfDay(start) && dateValue < endOfDay(end);
    }
  }

  return false;
}

function isSameDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function endOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/**
 * Apply multiple filter clauses to a row. All clauses must match (AND logic).
 */
export function applyFilters<T extends Record<string, unknown>>(
  row: T,
  clauses: FilterClause[],
): boolean {
  if (clauses.length === 0) return true;
  return clauses.every((clause) => {
    const rowValue = row[clause.id];
    return applyFilter(rowValue, clause);
  });
}

/**
 * Get the human-readable label for a filter operator.
 */
export function getOperatorLabel(operator: FilterOperator): string {
  const labels: Record<FilterOperator, string> = {
    contains: "Contains",
    notContains: "Does not contain",
    equals: "Equals",
    notEquals: "Does not equal",
    startsWith: "Starts with",
    endsWith: "Ends with",
    isEmpty: "Is empty",
    isNotEmpty: "Is not empty",
    greaterThan: "Greater than",
    lessThan: "Less than",
    greaterThanOrEqual: "Greater than or equal",
    lessThanOrEqual: "Less than or equal",
    between: "Between",
    isBefore: "Is before",
    isAfter: "Is after",
    isOn: "Is on",
    isBetween: "Is between",
    isTrue: "Is true",
    isFalse: "Is false",
  };
  return labels[operator];
}

/**
 * Check if a filter clause requires a value input.
 */
export function filterRequiresValue(operator: FilterOperator): boolean {
  return !["isEmpty", "isNotEmpty", "isTrue", "isFalse"].includes(operator);
}

/**
 * Check if a filter clause requires a range (two values).
 */
export function filterRequiresRange(operator: FilterOperator): boolean {
  return ["between", "isBetween"].includes(operator);
}
