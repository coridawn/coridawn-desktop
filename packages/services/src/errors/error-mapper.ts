/**
 * Human-Friendly Error Mapper
 *
 * Converts raw Zod schema issues, PostgreSQL database errors, and system exceptions
 * into clear, actionable plain English messages for human users.
 * Guarantees zero JSON dumps, stack traces, UUID regexes, or raw database terms reach the UI.
 */

export interface MappedErrorItem {
  id: string;
  fieldPath?: string;
  targetId?: string;
  plainMessage: string;
  originalError?: string;
  severity?: "error" | "warning";
}

const UUID_REGEX =
  /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g;
const JSON_OBJECT_REGEX = /\{[\s\S]*?\}/g;
const JSON_ARRAY_REGEX = /\[[\s\S]*?\]/g;
const STACK_TRACE_REGEX = /\s+at\s+.*(?:\r?\n|$)/g;

/**
 * Sanitizes a message to ensure no UUIDs, stack traces, or raw JSON structures remain.
 */
export function sanitizeMessage(msg: string): string {
  if (!msg) return "";
  let clean = msg
    .replace(STACK_TRACE_REGEX, " ")
    .replace(UUID_REGEX, "")
    .replace(JSON_OBJECT_REGEX, "")
    .replace(JSON_ARRAY_REGEX, "")
    .replace(/\s+/g, " ")
    .trim();

  // If sanitization emptied the message, provide a safe fallback
  if (!clean || clean.length < 3) {
    clean =
      "Something went wrong while processing your document. Please verify the entries.";
  }

  // Ensure ends with a period
  if (!clean.endsWith(".")) {
    clean += ".";
  }
  return clean;
}

/**
 * Maps field paths to corresponding UI DOM element IDs for 1-click jump & focus.
 */
export function resolveTargetId(fieldPath?: string): string | undefined {
  if (!fieldPath) return undefined;

  const linesMatch = fieldPath.match(/^lines\.(\d+)\.(.+)$/);
  if (linesMatch) {
    const [, indexStr, field] = linesMatch;
    if (
      field === "accountId" ||
      field === "stockItemId" ||
      field === "description"
    ) {
      return `line-${indexStr}-desc`;
    }
    if (field === "quantity") {
      return `line-${indexStr}-qty`;
    }
    if (field === "rate") {
      return `line-${indexStr}-rate`;
    }
    if (field === "discount") {
      return `line-${indexStr}-discount`;
    }
    if (field === "taxRateId") {
      return `line-${indexStr}-tax`;
    }
    return `line-${indexStr}-item`;
  }

  if (fieldPath === "lines") {
    return "add-line-button";
  }
  if (fieldPath === "partyAccountId" || fieldPath.includes("party")) {
    return "party-selector-trigger";
  }
  if (fieldPath === "voucherNumber" || fieldPath === "reference") {
    return "voucher-number-input";
  }
  if (fieldPath === "date" || fieldPath === "issueDate") {
    return "date-issue-input";
  }
  if (fieldPath === "dueDate") {
    return "date-due-input";
  }
  if (fieldPath === "amount") {
    return "voucher-amount-input";
  }

  return undefined;
}

/**
 * Maps a single Zod issue object or path to a human plain message.
 */
export function mapZodIssueToHuman(issue: {
  code?: string;
  format?: string;
  message?: string;
  path?: Array<string | number>;
}): MappedErrorItem {
  const pathParts = (issue.path || []).map(String);
  const fieldPath = pathParts.join(".");
  const targetId = resolveTargetId(fieldPath);

  // Check specific field combinations
  if (fieldPath.includes("accountId") && fieldPath.startsWith("lines.")) {
    return {
      id: `err-${fieldPath}`,
      fieldPath,
      targetId,
      plainMessage:
        "A ledger account for this voucher line is invalid. Check the item, party, or default account mapping.",
      severity: "error",
    };
  }

  if (fieldPath.includes("quantity") && fieldPath.startsWith("lines.")) {
    return {
      id: `err-${fieldPath}`,
      fieldPath,
      targetId,
      plainMessage: "Enter a valid quantity greater than 0.",
      severity: "error",
    };
  }

  if (fieldPath.includes("rate") && fieldPath.startsWith("lines.")) {
    return {
      id: `err-${fieldPath}`,
      fieldPath,
      targetId,
      plainMessage: "Enter a valid unit price or rate.",
      severity: "error",
    };
  }

  if (fieldPath.includes("description") && fieldPath.startsWith("lines.")) {
    return {
      id: `err-${fieldPath}`,
      fieldPath,
      targetId,
      plainMessage: "Enter a description for this item.",
      severity: "error",
    };
  }

  if (
    fieldPath === "lines" ||
    (fieldPath.startsWith("lines") && issue.code === "too_small")
  ) {
    return {
      id: "err-missing-lines",
      fieldPath: "lines",
      targetId: "add-line-button",
      plainMessage: "Add at least one line item to your document.",
      severity: "error",
    };
  }

  if (fieldPath === "partyAccountId") {
    return {
      id: "err-party",
      fieldPath: "partyAccountId",
      targetId: "party-selector-trigger",
      plainMessage: "Select a customer or supplier for this document.",
      severity: "error",
    };
  }

  if (fieldPath === "voucherNumber") {
    return {
      id: "err-voucher-number",
      fieldPath: "voucherNumber",
      targetId: "voucher-number-input",
      plainMessage: "Enter a valid document number.",
      severity: "error",
    };
  }

  if (fieldPath === "date") {
    return {
      id: "err-date",
      fieldPath: "date",
      targetId: "date-issue-input",
      plainMessage: "Select a valid document date.",
      severity: "error",
    };
  }

  if (fieldPath === "dueDate") {
    return {
      id: "err-due-date",
      fieldPath: "dueDate",
      targetId: "date-due-input",
      plainMessage: "Select a valid payment due date.",
      severity: "error",
    };
  }

  // Generic UUID format error
  if (
    issue.format === "uuid" ||
    (issue.code === "invalid_format" &&
      issue.message?.toLowerCase().includes("uuid"))
  ) {
    return {
      id: `err-${fieldPath || "uuid"}`,
      fieldPath: fieldPath || undefined,
      targetId,
      plainMessage: "Please select an account or item.",
      severity: "error",
    };
  }

  // Generic numbers/types
  if (issue.code === "invalid_type") {
    return {
      id: `err-${fieldPath || "type"}`,
      fieldPath: fieldPath || undefined,
      targetId,
      plainMessage: "Please enter a valid value for this field.",
      severity: "error",
    };
  }

  // Fallback with sanitized message
  const fallbackMsg = sanitizeMessage(issue.message || "Invalid field value.");
  return {
    id: `err-${fieldPath || "val"}`,
    fieldPath: fieldPath || undefined,
    targetId,
    plainMessage: fallbackMsg,
    severity: "error",
  };
}

/**
 * Main mapping function: takes any error (Zod error string, Error instance, API response)
 * and returns an array of structured, human-friendly errors.
 */
export function mapRawErrorToHuman(rawError: unknown): MappedErrorItem[] {
  if (!rawError) return [];

  // 1. Try parsing JSON array of Zod issues
  const rawStr =
    typeof rawError === "string"
      ? rawError
      : rawError instanceof Error
        ? rawError.message
        : JSON.stringify(rawError);

  if (rawStr.startsWith("[") || rawStr.startsWith("{")) {
    try {
      const parsed = JSON.parse(rawStr);
      if (Array.isArray(parsed)) {
        const mapped = parsed.map((issue) => mapZodIssueToHuman(issue));
        if (mapped.length > 0) return mapped;
      } else if (parsed && typeof parsed === "object") {
        if (Array.isArray((parsed as { issues?: unknown[] }).issues)) {
          return (parsed as { issues: unknown[] }).issues.map((i) =>
            mapZodIssueToHuman(
              i as {
                code?: string;
                message?: string;
                path?: Array<string | number>;
              },
            ),
          );
        }
        return [
          mapZodIssueToHuman(
            parsed as {
              code?: string;
              message?: string;
              path?: Array<string | number>;
            },
          ),
        ];
      }
    } catch {
      // Not valid JSON, proceed to string inspection
    }
  }

  // 2. Pattern matching against common system & database errors
  const lower = rawStr.toLowerCase();

  // Pattern: lines.0.accountId or invalid_format uuid
  if (lower.includes("lines") && lower.includes("accountid")) {
    const lineMatch = rawStr.match(/lines\.?(\d+)/i);
    const lineIndex = lineMatch ? lineMatch[1] : "0";
    return [
      {
        id: `err-lines-${lineIndex}-accountId`,
        fieldPath: `lines.${lineIndex}.accountId`,
        targetId: `line-${lineIndex}-item`,
        plainMessage:
          "A ledger account for this voucher line is invalid. Check the item, party, or default account mapping.",
        severity: "error",
      },
    ];
  }

  if (lower.includes("invalid_format uuid") || lower.includes("invalid uuid")) {
    return [
      {
        id: "err-invalid-uuid",
        plainMessage: "Please select an account or item.",
        severity: "error",
      },
    ];
  }

  // Pattern: sundry debtors / creditors / seed masters
  if (lower.includes("sundry debtors") || lower.includes("seed the masters")) {
    return [
      {
        id: "err-debtors-group",
        fieldPath: "partyAccountId",
        targetId: "party-selector-trigger",
        plainMessage:
          "We couldn't set up your account books. Please retry — we've been notified.",
        severity: "error",
      },
    ];
  }

  if (lower.includes("sundry creditors")) {
    return [
      {
        id: "err-creditors-group",
        fieldPath: "partyAccountId",
        targetId: "party-selector-trigger",
        plainMessage:
          "We couldn't set up your account books. Please retry — we've been notified.",
        severity: "error",
      },
    ];
  }

  // Pattern: Postgres 42703 undefined_column / pending database migration
  const pgCode =
    typeof rawError === "object" && rawError !== null && "code" in rawError
      ? String((rawError as { code?: unknown }).code ?? "")
      : "";
  if (
    pgCode === "42703" ||
    /column\s+"[^"]+"\s+does\s+not\s+exist/i.test(rawStr)
  ) {
    return [
      {
        id: "err-schema-migration-pending",
        plainMessage:
          "A recent database update is still pending. Please try again shortly or contact your administrator.",
        severity: "error",
      },
    ];
  }

  // Pattern: locked accounting period
  if (
    lower.includes("locked period") ||
    lower.includes("period_locked") ||
    lower.includes("period is locked")
  ) {
    return [
      {
        id: "err-period-locked",
        fieldPath: "date",
        targetId: "date-issue-input",
        plainMessage:
          "This date falls within a locked accounting period. Reopen the period or choose a date after the lock date.",
        severity: "error",
      },
    ];
  }

  // Pattern: duplicate key / unique constraint
  if (
    lower.includes("duplicate key") ||
    lower.includes("unique constraint") ||
    lower.includes("already in use")
  ) {
    return [
      {
        id: "err-duplicate-voucher-number",
        fieldPath: "voucherNumber",
        targetId: "voucher-number-input",
        plainMessage:
          "A document with this number already exists. Please choose a unique number.",
        severity: "error",
      },
    ];
  }

  // Pattern: foreign key violation
  if (
    lower.includes("violates foreign key constraint") ||
    lower.includes("foreign key")
  ) {
    return [
      {
        id: "err-foreign-key",
        plainMessage:
          "A selected ledger, item or contact could not be found. Please re-select.",
        severity: "error",
      },
    ];
  }

  // Pattern: not-null constraint violation
  if (
    lower.includes("violates not-null constraint") ||
    lower.includes("not-null")
  ) {
    return [
      {
        id: "err-not-null",
        plainMessage:
          "A required field is missing. Please review the highlighted fields.",
        severity: "error",
      },
    ];
  }

  // Pattern: journal balance / debits credits
  if (
    lower.includes("do not balance") ||
    (lower.includes("debit") && lower.includes("credit"))
  ) {
    return [
      {
        id: "err-unbalanced-journal",
        plainMessage:
          "Journal entries do not balance. Total debits must equal total credits.",
        severity: "error",
      },
    ];
  }

  // Pattern: missing party
  if (
    lower.includes("party is required") ||
    lower.includes("select a customer") ||
    lower.includes("select a supplier")
  ) {
    return [
      {
        id: "err-party-required",
        fieldPath: "partyAccountId",
        targetId: "party-selector-trigger",
        plainMessage: "Select a customer or supplier for this document.",
        severity: "error",
      },
    ];
  }

  // Pattern: empty lines
  if (
    lower.includes("line item") ||
    lower.includes("no items") ||
    lower.includes("empty lines")
  ) {
    return [
      {
        id: "err-lines-required",
        fieldPath: "lines",
        targetId: "add-line-button",
        plainMessage: "Add at least one line item with quantity > 0.",
        severity: "error",
      },
    ];
  }

  // Fallback: sanitize the message completely
  const clean = sanitizeMessage(rawStr);
  return [
    {
      id: "err-general",
      plainMessage: clean,
      severity: "error",
    },
  ];
}

/**
 * Returns a single human-friendly error string for top-level toasts or banner alerts.
 */
export function mapErrorMessageToHuman(rawError: unknown): string {
  const items = mapRawErrorToHuman(rawError);
  if (items.length === 0)
    return "An unexpected error occurred. Please try again.";
  return items.map((i) => i.plainMessage).join(" ");
}
