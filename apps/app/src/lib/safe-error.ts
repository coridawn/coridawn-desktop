const SQL_OR_INTERNAL_PATTERNS: ReadonlyArray<RegExp> = [
  /failed query:/i,
  /\bselect\b[\s\S]*\bfrom\b/i,
  /\binsert\s+into\b/i,
  /\bupdate\b[\s\S]*\bset\b/i,
  /\bdelete\s+from\b/i,
  /\bparams:\s/i,
  /\brelation\s+"[^"]+"\s+does\s+not\s+exist/i,
  /\bcolumn\s+"[^"]+"\s+does\s+not\s+exist/i,
  /\bviolates\s+[a-z0-9_\s]+\s+constraint/i,
  /\bsyntax\s+error\s+at\s+or\s+near/i,
  /\bpostgres(?:ql)?\b/i,
  /\bdrizzle\b/i,
  /\bECONNREFUSED\b/i,
  /\bETIMEDOUT\b/i,
  /\bENOTFOUND\b/i,
  /\bat\s+[A-Za-z0-9_$.]+\s+\([^)]*:\d+:\d+\)/,
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
];

const MAX_SAFE_ERROR_LENGTH = 220;

export function isUnsafeErrorMessage(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return true;
  if (trimmed.length > MAX_SAFE_ERROR_LENGTH) return true;
  if (trimmed.includes("\n")) return true;
  return SQL_OR_INTERNAL_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function extractErrorMeta(err: unknown): {
  name: string;
  code: string | null;
  message: string;
} {
  if (err instanceof Error) {
    const withCode = err as Error & { code?: unknown; cause?: unknown };
    const cause =
      withCode.cause && typeof withCode.cause === "object"
        ? (withCode.cause as { code?: unknown; message?: unknown })
        : null;
    const code =
      typeof withCode.code === "string"
        ? withCode.code
        : typeof cause?.code === "string"
          ? cause.code
          : null;
    return {
      name: err.name || "Error",
      code,
      message: err.message || "",
    };
  }
  return {
    name: typeof err,
    code: null,
    message: typeof err === "string" ? err : "",
  };
}

/**
 * Logs structured diagnostics server-side only and returns a user-safe message.
 * Never allows Drizzle/Postgres SQL, stack traces, or UUIDs to reach end users.
 */
export function sanitizeActionError(
  err: unknown,
  fallbackMessage: string,
  context?: string,
): string {
  const meta = extractErrorMeta(err);
  const logLabel = context ? `[coridawn:${context}]` : "[coridawn:action]";

  // Always log structured diagnostics server-side for observability
  if (typeof process !== "undefined" && process.env?.NODE_ENV !== "test") {
    console.error(logLabel, {
      name: meta.name,
      code: meta.code,
      message: meta.message.slice(0, 500),
    });
  }

  if (!meta.message) return fallbackMessage;
  if (
    meta.code === "42703" ||
    /\bcolumn\s+"[^"]+"\s+does\s+not\s+exist/i.test(meta.message)
  ) {
    return "A recent database update is still pending. Please try again shortly or contact your administrator.";
  }
  if (isUnsafeErrorMessage(meta.message)) return fallbackMessage;
  return meta.message.trim();
}

/**
 * Client-side defense-in-depth helper for error banners so even a cached or
 * unexpectedly leaked internal error string is replaced with a clean message.
 */
export function toUserFriendlyError(
  message: string | null | undefined,
  fallbackMessage = "We could not load this data right now. Nothing in your books was changed.",
): string {
  if (!message) return fallbackMessage;
  if (isUnsafeErrorMessage(message)) return fallbackMessage;
  return message.trim();
}
