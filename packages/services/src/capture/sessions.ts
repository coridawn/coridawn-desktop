import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import { createSql, recordAuditLogInTx, withTenantTx } from "@coridawn/db";
import { sanitizeCaptureBlob } from "./blobs";

export type CaptureSessionContext =
  "inbox" | "voucher" | "item" | "stock_count";

export interface CreateCaptureSessionResult {
  sessionId: string;
  token: string;
  pin: string;
  maskedCompanyLabel: string;
  targetContext: CaptureSessionContext;
  expiresAt: string;
  unclaimedExpiresAt: string;
}

export interface CaptureSessionSummary {
  id: string;
  status: "pending" | "paired" | "revoked" | "expired";
  targetContext: string;
  maskedCompanyLabel: string;
  pairedAt: string | null;
  pairedDeviceLabel: string | null;
  expiresAt: string;
  unclaimedExpiresAt: string;
  lastActivityAt: string;
}

export interface CaptureSessionEventRow {
  id: string;
  seq: number;
  type: "barcode" | "tax_qr" | "document" | "label_image";
  source: "companion_scan" | "companion_photo" | "gst_qr";
  payloadText: string | null;
  blobId: string | null;
  blobMime: string | null;
  blobBytes: number | null;
  receivedAt: string;
  consumedAt: string | null;
}

function getHmacSecret(explicitSecret?: string): string {
  const s = explicitSecret ?? process.env.BETTER_AUTH_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET is required in production.");
  }
  return "indisoftpro-local-dev-capture-secret";
}

export function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

export function hmacSha256Hex(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value, "utf8").digest("hex");
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

/** Masks company name for unauthenticated pairing screens ("Acme Traders" -> "A••• T••••••"). */
export function maskCompanyLabel(name: string): string {
  const clean = name.trim();
  if (!clean) return "C••••••";
  return clean
    .split(/\s+/)
    .slice(0, 3)
    .map((word) => {
      if (word.length <= 1) return word;
      const dots = "•".repeat(Math.min(5, word.length - 1));
      return `${word[0]}${dots}`;
    })
    .join(" ");
}

export function hashUserAgent(ua: string | null | undefined): string {
  return sha256Hex((ua ?? "unknown").trim().toLowerCase());
}

/**
 * Validates barcode text from companion/hardware ingest:
 * <= 256 chars, printable ASCII/Unicode only, zero ASCII control chars.
 */
export function sanitizeBarcodeText(raw: string):
  | {
      ok: true;
      value: string;
    }
  | {
      ok: false;
      error: string;
    } {
  if (typeof raw !== "string") {
    return { ok: false, error: "Barcode must be a string." };
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256) {
    return { ok: false, error: "Barcode must be 1 to 256 characters." };
  }
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return {
        ok: false,
        error: "Barcode contains forbidden control characters.",
      };
    }
  }
  return { ok: true, value: trimmed };
}

export function generateCompanionCredentials(secret?: string) {
  const s = getHmacSecret(secret);
  const token = randomBytes(32).toString("base64url"); // 256 bits
  const pin = String(randomInt(0, 100_000_000)).padStart(8, "0");
  return {
    token,
    tokenHash: sha256Hex(token),
    pin,
    pinLookup: hmacSha256Hex(s, `lookup:${pin}`),
    pinHash: hmacSha256Hex(s, `hash:${pin}`),
  };
}

export async function createCaptureSession(
  scope: ReportScope,
  options?: {
    targetContext?: CaptureSessionContext;
    companyName?: string;
    secret?: string;
    sqlClient?: ReturnType<typeof createSql>;
  },
): Promise<CreateCaptureSessionResult> {
  const client = options?.sqlClient ?? createSql();
  const targetContext = options?.targetContext ?? "inbox";
  const creds = generateCompanionCredentials(options?.secret);

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    let companyName = options?.companyName?.trim();
    if (!companyName) {
      const compRows = await tx.execute<{ legal_name: string }>(sql`
        SELECT legal_name FROM public.company WHERE id = ${scope.companyId}::uuid LIMIT 1
      `);
      companyName = compRows[0]?.legal_name ?? "Company";
    }
    const maskedCompanyLabel = maskCompanyLabel(companyName);

    const rows = await tx.execute<{
      id: string;
      expires_at: string;
      unclaimed_expires_at: string;
    }>(sql`
      INSERT INTO public.capture_sessions (
        company_id,
        user_id,
        token_hash,
        pin_hash,
        pin_lookup,
        masked_company_label,
        target_context,
        status,
        expires_at,
        max_expires_at,
        unclaimed_expires_at
      ) VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${creds.tokenHash},
        ${creds.pinHash},
        ${creds.pinLookup},
        ${maskedCompanyLabel},
        ${targetContext},
        'pending',
        NOW() + INTERVAL '30 minutes',
        NOW() + INTERVAL '4 hours',
        NOW() + INTERVAL '5 minutes'
      )
      RETURNING id::text, expires_at::text, unclaimed_expires_at::text
    `);

    const created = rows[0]!;
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "capture.session_created",
      entityType: "capture_session",
      entityId: created.id,
      changes: { targetContext },
    });

    return {
      sessionId: created.id,
      token: creds.token,
      pin: creds.pin,
      maskedCompanyLabel,
      targetContext,
      expiresAt: created.expires_at,
      unclaimedExpiresAt: created.unclaimed_expires_at,
    };
  });
}

export async function revokeCaptureSession(
  scope: ReportScope,
  sessionId: string,
  sqlClient?: ReturnType<typeof createSql>,
): Promise<boolean> {
  const client = sqlClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const updated = await tx.execute<{ id: string }>(sql`
      UPDATE public.capture_sessions
      SET status = 'revoked',
          bearer_hash = NULL
      WHERE id = ${sessionId}::uuid
        AND company_id = ${scope.companyId}::uuid
        AND status IN ('pending', 'paired')
      RETURNING id::text
    `);
    if (!updated[0]) return false;

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "capture.session_revoked",
      entityType: "capture_session",
      entityId: sessionId,
      changes: { status: "revoked" },
    });
    return true;
  });
}

export async function listCaptureSessionEvents(
  scope: ReportScope,
  sessionId: string,
  afterSeq = 0,
  sqlClient?: ReturnType<typeof createSql>,
): Promise<{
  session: CaptureSessionSummary | null;
  events: CaptureSessionEventRow[];
}> {
  const client = sqlClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const sessRows = await tx.execute<{
      id: string;
      status: CaptureSessionSummary["status"];
      target_context: string;
      masked_company_label: string;
      paired_at: string | null;
      paired_device_label: string | null;
      expires_at: string;
      unclaimed_expires_at: string;
      last_activity_at: string;
    }>(sql`
      SELECT id::text,
             CASE
               WHEN status IN ('pending', 'paired') AND (expires_at <= NOW() OR max_expires_at <= NOW())
                 THEN 'expired'
               ELSE status
             END AS status,
             target_context,
             masked_company_label,
             paired_at::text,
             paired_device_label,
             expires_at::text,
             unclaimed_expires_at::text,
             last_activity_at::text
      FROM public.capture_sessions
      WHERE id = ${sessionId}::uuid
        AND company_id = ${scope.companyId}::uuid
      LIMIT 1
    `);

    const s = sessRows[0];
    if (!s) return { session: null, events: [] };

    const eventRows = await tx.execute<{
      id: string;
      seq: number;
      type: CaptureSessionEventRow["type"];
      source: CaptureSessionEventRow["source"];
      payload_text: string | null;
      blob_id: string | null;
      blob_mime: string | null;
      blob_bytes: number | null;
      received_at: string;
      consumed_at: string | null;
    }>(sql`
      SELECT e.id::text,
             e.seq::int,
             e.type,
             e.source,
             e.payload_text,
             e.blob_id::text,
             b.mime AS blob_mime,
             b.bytes AS blob_bytes,
             e.received_at::text,
             e.consumed_at::text
      FROM public.capture_events e
      LEFT JOIN public.capture_blobs b ON b.id = e.blob_id
      WHERE e.session_id = ${sessionId}::uuid
        AND e.company_id = ${scope.companyId}::uuid
        AND e.seq > ${afterSeq}
      ORDER BY e.seq ASC, e.received_at ASC
      LIMIT 100
    `);

    return {
      session: {
        id: s.id,
        status: s.status,
        targetContext: s.target_context,
        maskedCompanyLabel: s.masked_company_label,
        pairedAt: s.paired_at,
        pairedDeviceLabel: s.paired_device_label,
        expiresAt: s.expires_at,
        unclaimedExpiresAt: s.unclaimed_expires_at,
        lastActivityAt: s.last_activity_at,
      },
      events: eventRows.map((r) => ({
        id: r.id,
        seq: Number(r.seq),
        type: r.type,
        source: r.source,
        payloadText: r.payload_text,
        blobId: r.blob_id,
        blobMime: r.blob_mime,
        blobBytes: r.blob_bytes !== null ? Number(r.blob_bytes) : null,
        receivedAt: r.received_at,
        consumedAt: r.consumed_at,
      })),
    };
  });
}

export type PairClaimResult =
  | {
      ok: true;
      bearerToken: string;
      sessionId: string;
      maskedCompanyLabel: string;
      targetContext: string;
      expiresAt: string;
    }
  | {
      ok: false;
      status: 400 | 401 | 429;
      error: string;
      retryAfterSeconds?: number;
    };

export async function claimCompanionSession(input: {
  pin?: string;
  token?: string;
  clientIp: string;
  userAgent: string;
  deviceLabel?: string;
  secret?: string;
  skipDelay?: boolean;
  sqlClient?: ReturnType<typeof createSql>;
}): Promise<PairClaimResult> {
  const client = input.sqlClient ?? createSql();
  const secret = getHmacSecret(input.secret);
  const ipHash = hmacSha256Hex(secret, input.clientIp || "unknown");
  const uaHash = hashUserAgent(input.userAgent);
  const cleanPin = input.pin?.replace(/\s+/g, "");
  const cleanToken = input.token?.trim();

  if (!cleanPin && !cleanToken) {
    return { ok: false, status: 400, error: "Invalid pairing credentials." };
  }
  if (cleanPin && !/^\d{8}$/.test(cleanPin)) {
    return { ok: false, status: 400, error: "Invalid pairing credentials." };
  }

  const pinLookup = cleanPin
    ? hmacSha256Hex(secret, `lookup:${cleanPin}`)
    : null;
  const pinHash = cleanPin ? hmacSha256Hex(secret, `hash:${cleanPin}`) : null;
  const tokenHash = cleanToken ? sha256Hex(cleanToken) : null;
  const sessionLookup = pinLookup ?? tokenHash!;

  const rlRows = await client<
    {
      allowed: boolean;
      retry_after_seconds: number;
      global_delay_ms: number;
    }[]
  >`
    SELECT * FROM public.consume_capture_pair_rate_limit(${ipHash}, ${sessionLookup})
  `;
  const rl = rlRows[0];
  if (!rl || !rl.allowed) {
    return {
      ok: false,
      status: 429,
      error: "Too many pairing attempts. Please wait and try again.",
      retryAfterSeconds: rl?.retry_after_seconds ?? 60,
    };
  }

  if (!input.skipDelay && rl.global_delay_ms > 0) {
    await new Promise((r) => setTimeout(r, rl.global_delay_ms));
  }

  const bearerToken = randomBytes(32).toString("base64url");
  const bearerHash = sha256Hex(bearerToken);
  const deviceLabel = (input.deviceLabel ?? "Phone Companion").slice(0, 80);

  if (cleanPin && pinLookup && pinHash) {
    const claimRows = await client<
      {
        ok: boolean;
        session_id: string | null;
        company_id: string | null;
        user_id: string | null;
        masked_company_label: string | null;
        target_context: string | null;
        expires_at: string | null;
        locked_out: boolean;
      }[]
    >`
      SELECT * FROM public.claim_capture_session_by_pin(
        ${pinLookup},
        ${pinHash},
        ${bearerHash},
        ${deviceLabel},
        ${uaHash}
      )
    `;
    const row = claimRows[0];
    if (!row || !row.ok) {
      if (row?.locked_out && row.company_id && row.user_id && row.session_id) {
        await withTenantTx(client, row.company_id, row.user_id, async (tx) => {
          await recordAuditLogInTx(tx, {
            companyId: row.company_id!,
            userId: row.user_id!,
            action: "capture.pair_lockout",
            entityType: "capture_session",
            entityId: row.session_id!,
            changes: { reason: "max_pin_attempts_exceeded" },
          });
        }).catch(() => {});
      }
      // Uniform error response: never reveal whether PIN existed or expired
      return {
        ok: false,
        status: 401,
        error: "Pairing code is invalid, expired, or already used.",
      };
    }

    return {
      ok: true,
      bearerToken,
      sessionId: row.session_id!,
      maskedCompanyLabel: row.masked_company_label ?? "Company",
      targetContext: row.target_context ?? "inbox",
      expiresAt: row.expires_at ?? new Date().toISOString(),
    };
  }

  if (tokenHash) {
    const claimRows = await client<
      {
        ok: boolean;
        session_id: string | null;
        company_id: string | null;
        user_id: string | null;
        masked_company_label: string | null;
        target_context: string | null;
        expires_at: string | null;
      }[]
    >`
      SELECT * FROM public.claim_capture_session_by_token(
        ${tokenHash},
        ${bearerHash},
        ${deviceLabel},
        ${uaHash}
      )
    `;
    const row = claimRows[0];
    if (!row || !row.ok) {
      return {
        ok: false,
        status: 401,
        error: "Pairing link is invalid, expired, or already claimed.",
      };
    }
    return {
      ok: true,
      bearerToken,
      sessionId: row.session_id!,
      maskedCompanyLabel: row.masked_company_label ?? "Company",
      targetContext: row.target_context ?? "inbox",
      expiresAt: row.expires_at ?? new Date().toISOString(),
    };
  }

  return {
    ok: false,
    status: 401,
    error: "Pairing code is invalid, expired, or already used.",
  };
}

export type CompanionIngestResult =
  | {
      ok: true;
      eventId: string;
      seq: number;
      deduplicated: boolean;
      blobId?: string;
    }
  | {
      ok: false;
      status: 400 | 401 | 413 | 422;
      error: string;
    };

export async function ingestFromCompanion(input: {
  bearerToken: string;
  userAgent: string;
  idempotencyKey: string;
  type: "barcode" | "tax_qr" | "document" | "label_image";
  source: "companion_scan" | "companion_photo" | "gst_qr";
  payloadText?: string;
  file?: {
    buffer: Buffer;
    fileName: string;
  };
  sqlClient?: ReturnType<typeof createSql>;
}): Promise<CompanionIngestResult> {
  const client = input.sqlClient ?? createSql();
  const bearerHash = sha256Hex(input.bearerToken.trim());
  const uaHash = hashUserAgent(input.userAgent);

  const authRows = await client<
    {
      ok: boolean;
      session_id: string | null;
      company_id: string | null;
      user_id: string | null;
      target_context: string | null;
    }[]
  >`
    SELECT * FROM public.resolve_capture_session_bearer(${bearerHash}, ${uaHash})
  `;
  const auth = authRows[0];
  if (
    !auth ||
    !auth.ok ||
    !auth.session_id ||
    !auth.company_id ||
    !auth.user_id
  ) {
    return {
      ok: false,
      status: 401,
      error: "Capture session expired or revoked. Pair again from desktop.",
    };
  }

  let cleanText: string | null = null;
  if (input.payloadText !== undefined) {
    if (input.type === "barcode") {
      const check = sanitizeBarcodeText(input.payloadText);
      if (!check.ok) {
        return { ok: false, status: 400, error: check.error };
      }
      cleanText = check.value;
    } else {
      const trimmed = input.payloadText.trim();
      if (!trimmed || trimmed.length > 8192) {
        return {
          ok: false,
          status: 400,
          error: "Payload exceeds 8192 character limit.",
        };
      }
      cleanText = trimmed;
    }
  }

  let cleanBlob: {
    buffer: Buffer;
    mime: string;
    bytes: number;
    sha256: string;
    exifStripped: boolean;
  } | null = null;

  if (input.file) {
    const sanitized = await sanitizeCaptureBlob(
      input.file.buffer,
      input.file.fileName,
    );
    if (!sanitized.ok) {
      return {
        ok: false,
        status: sanitized.code === "TOO_LARGE" ? 413 : 422,
        error: sanitized.error,
      };
    }
    cleanBlob = sanitized;
  }

  if (!cleanText && !cleanBlob) {
    return {
      ok: false,
      status: 400,
      error: "Event must contain payloadText or a valid file.",
    };
  }

  const sessionId = auth.session_id;
  const companyId = auth.company_id;
  const userId = auth.user_id;

  return withTenantTx(client, companyId, userId, async (tx) => {
    // Check idempotency key first before inserting a blob so retries never leak orphan blobs
    const existing = await tx.execute<{
      id: string;
      seq: number;
      blob_id: string | null;
    }>(sql`
      SELECT id::text, seq::int, blob_id::text
      FROM public.capture_events
      WHERE session_id = ${sessionId}::uuid
        AND idempotency_key = ${input.idempotencyKey}
      LIMIT 1
    `);
    if (existing[0]) {
      return {
        ok: true,
        eventId: existing[0].id,
        seq: Number(existing[0].seq),
        deduplicated: true,
        blobId: existing[0].blob_id ?? undefined,
      };
    }

    let blobId: string | null = null;
    if (cleanBlob) {
      const blobRows = await tx.execute<{ id: string }>(sql`
        INSERT INTO public.capture_blobs (
          company_id, session_id, sha256, mime, bytes, data, exif_stripped, scan_status, expires_at
        ) VALUES (
          ${companyId}::uuid,
          ${sessionId}::uuid,
          ${cleanBlob.sha256},
          ${cleanBlob.mime},
          ${cleanBlob.bytes},
          ${cleanBlob.buffer},
          ${cleanBlob.exifStripped},
          'clean',
          NOW() + INTERVAL '30 days'
        )
        RETURNING id::text
      `);
      blobId = blobRows[0]!.id;
    }

    const inserted = await tx.execute<{ id: string; seq: number }>(sql`
      INSERT INTO public.capture_events (
        session_id, company_id, idempotency_key, type, source, payload_text, blob_id
      ) VALUES (
        ${sessionId}::uuid,
        ${companyId}::uuid,
        ${input.idempotencyKey},
        ${input.type},
        ${input.source},
        ${cleanText},
        ${blobId}::uuid
      )
      ON CONFLICT (session_id, idempotency_key) DO NOTHING
      RETURNING id::text, seq::int
    `);

    if (!inserted[0]) {
      const raced = await tx.execute<{
        id: string;
        seq: number;
        blob_id: string | null;
      }>(sql`
        SELECT id::text, seq::int, blob_id::text
        FROM public.capture_events
        WHERE session_id = ${sessionId}::uuid
          AND idempotency_key = ${input.idempotencyKey}
        LIMIT 1
      `);
      return {
        ok: true,
        eventId: raced[0]!.id,
        seq: Number(raced[0]!.seq),
        deduplicated: true,
        blobId: raced[0]!.blob_id ?? undefined,
      };
    }

    return {
      ok: true,
      eventId: inserted[0].id,
      seq: Number(inserted[0].seq),
      deduplicated: false,
      blobId: blobId ?? undefined,
    };
  });
}

/**
 * T9 / DEC-02: Purges companion capture sessions (and cascading capture_events / unlinked blobs)
 * more than 30 days past expiry and writes an append-only audit event.
 * Never deletes posted voucher attachments.
 */
export async function purgeExpiredCaptureSessions(
  scope: ReportScope,
  options?: {
    asOfIsoTimestamp?: string;
    sqlClient?: ReturnType<typeof createSql>;
  },
): Promise<{ purgedCount: number }> {
  const client = options?.sqlClient ?? createSql();
  const cutoff = options?.asOfIsoTimestamp ?? new Date().toISOString();

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const expired = await tx.execute<{ id: string }>(sql`
      DELETE FROM public.capture_sessions
      WHERE company_id = ${scope.companyId}::uuid
        AND (
          COALESCE(max_expires_at, expires_at) <= (${cutoff}::timestamptz - INTERVAL '30 days')
          OR (
            status IN ('revoked', 'expired')
            AND COALESCE(last_activity_at, created_at) <= (${cutoff}::timestamptz - INTERVAL '30 days')
          )
        )
      RETURNING id::text
    `);

    if (expired.length > 0) {
      await tx.execute(sql`
        DELETE FROM public.capture_blobs b
        WHERE b.company_id = ${scope.companyId}::uuid
          AND b.expires_at IS NOT NULL
          AND b.expires_at <= ${cutoff}::timestamptz
          AND NOT EXISTS (
            SELECT 1 FROM public.voucher_attachments va WHERE va.blob_id = b.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.capture_document_blobs cdb WHERE cdb.blob_id = b.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.capture_events ce WHERE ce.blob_id = b.id
          )
      `);

      await recordAuditLogInTx(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        action: "capture.sessions_purged",
        entityType: "capture_session",
        entityId: scope.companyId,
        changes: { purgedCount: expired.length, cutoff },
      });
    }

    return { purgedCount: expired.length };
  });
}
