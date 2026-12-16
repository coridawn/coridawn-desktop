import {
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { serializeSignedCookie } from "better-call";
import { isSignupEmailAllowed } from "@coridawn/config/env";
import { createSql } from "@coridawn/db";
import {
  ACCOUNTS_URL,
  APP_URL,
  getAllowedOrigins,
  getDefaultFromEmail,
  normalizeRootDomain,
  resolveUrls,
} from "@coridawn/config/urls";
import { auth } from "./auth";
import { getAuthRuntimeConfig } from "./config";
import {
  renderOtpEmail,
  renderSecurityAlertEmail,
  renderWelcomeEmail,
} from "./email-templates";
import {
  toBase64Url,
  verifyAuthenticationPayload,
  verifyRegistrationPayload,
} from "./webauthn";

const sql = createSql();

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const STEP_UP_WINDOW_MS = 10 * 60 * 1000;
const PASSKEY_NUDGE_SNOOZE_DAYS = 30;
const DELETION_COOLING_OFF_DAYS = 14;
const RATE_WINDOW_MS = 15 * 60 * 1000;

export interface DevEmailEntry {
  id: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  code?: string;
  kind: "otp" | "security_alert" | "welcome" | "invitation" | "billing";
  createdAt: string;
}

function isDevOrQa(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.QA_MODE === "1";
}

export async function emitAuthEmail(
  entry: Omit<DevEmailEntry, "id" | "createdAt">,
): Promise<void> {
  if (!isDevOrQa()) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      throw new Error(
        "Auth email delivery requires RESEND_API_KEY to be configured in production.",
      );
    }
    const from = getDefaultFromEmail(process.env, "auth");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [entry.to],
        subject: entry.subject,
        html: entry.html,
        text: entry.text,
      }),
    });
    if (!response.ok) {
      throw new Error(
        `Failed to send verification email via Resend (HTTP ${response.status}).`,
      );
    }
    return;
  }

  const full: DevEmailEntry = {
    ...entry,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  };

  await sql`
    INSERT INTO user_security_event (
      email, event_type, metadata
    ) VALUES (
      ${full.to.trim().toLowerCase()},
      'DEV_EMAIL_SINK',
      ${JSON.stringify(full)}::text::jsonb
    )
  `.catch(() => {});

  if (process.env.QA_MODE !== "1") {
    console.info(
      `[auth-email-sink] to=${full.to} subject="${full.subject}"${full.code ? ` code=${full.code}` : ""}`,
    );
  }
}

export async function readDevAuthEmails(
  email?: string,
): Promise<DevEmailEntry[]> {
  if (!isDevOrQa()) return [];
  const norm = email?.trim().toLowerCase();
  const rows = norm
    ? await sql<{ metadata: DevEmailEntry }[]>`
        SELECT metadata
        FROM user_security_event
        WHERE event_type = 'DEV_EMAIL_SINK'
          AND email = ${norm}
        ORDER BY created_at DESC
        LIMIT 20
      `
    : await sql<{ metadata: DevEmailEntry }[]>`
        SELECT metadata
        FROM user_security_event
        WHERE event_type = 'DEV_EMAIL_SINK'
        ORDER BY created_at DESC
        LIMIT 20
      `;
  return rows.map((r) =>
    typeof r.metadata === "string"
      ? (JSON.parse(r.metadata) as DevEmailEntry)
      : r.metadata,
  );
}

export function parseUserAgentSummary(ua: string | null | undefined): string {
  const raw = (ua ?? "").trim();
  if (!raw) return "Unknown browser";

  let browser = "Browser";
  if (/Edg\//.test(raw)) browser = "Edge";
  else if (/Firefox\//.test(raw)) browser = "Firefox";
  else if (/Chrome\//.test(raw)) browser = "Chrome";
  else if (/Safari\//.test(raw) && !/Chrome\//.test(raw)) browser = "Safari";
  else if (/HeadlessChrome/.test(raw) || /Playwright/.test(raw))
    browser = "Chromium";

  let os = "Unknown OS";
  if (/Windows/.test(raw)) os = "Windows";
  else if (/Macintosh|Mac OS X/.test(raw)) os = "macOS";
  else if (/Android/.test(raw)) os = "Android";
  else if (/iPhone|iPad|iOS/.test(raw)) os = "iOS";
  else if (/Linux/.test(raw)) os = "Linux";

  return `${browser} on ${os}`;
}

export async function recordSecurityEvent(params: {
  userId?: string | null;
  email?: string | null;
  eventType: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await sql`
    INSERT INTO user_security_event (
      user_id, email, event_type, ip_address, user_agent, metadata
    ) VALUES (
      ${params.userId ?? null},
      ${params.email ?? null},
      ${params.eventType},
      ${params.ipAddress ?? null},
      ${params.userAgent ?? null},
      ${JSON.stringify(params.metadata ?? {})}::text::jsonb
    )
  `;
}

export async function checkAuthRateLimit(params: {
  bucket: string;
  limit: number;
  windowMs?: number;
}): Promise<{ allowed: boolean; retryAfterSeconds: number; count: number }> {
  const now = Date.now();
  const windowMs = params.windowMs ?? RATE_WINDOW_MS;
  const rows = await sql<{ count: number; last_request: string | number }[]>`
    SELECT count, last_request
    FROM auth_rate_limit
    WHERE key = ${params.bucket}
    LIMIT 1
  `;
  const existing = rows[0];
  if (!existing) {
    await sql`
      INSERT INTO auth_rate_limit (id, key, count, last_request)
      VALUES (${randomUUID()}, ${params.bucket}, 1, ${now})
      ON CONFLICT (key) DO UPDATE SET count = 1, last_request = ${now}
    `;
    return { allowed: true, retryAfterSeconds: 0, count: 1 };
  }

  const lastReq = Number(existing.last_request);
  if (now - lastReq > windowMs) {
    await sql`
      UPDATE auth_rate_limit
      SET count = 1, last_request = ${now}
      WHERE key = ${params.bucket}
    `;
    return { allowed: true, retryAfterSeconds: 0, count: 1 };
  }

  const nextCount = Number(existing.count) + 1;
  if (nextCount > params.limit) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((lastReq + windowMs - now) / 1000),
    );
    return { allowed: false, retryAfterSeconds, count: nextCount };
  }

  await sql`
    UPDATE auth_rate_limit
    SET count = ${nextCount}, last_request = ${now}
    WHERE key = ${params.bucket}
  `;
  return { allowed: true, retryAfterSeconds: 0, count: nextCount };
}

function hashOtp(email: string, code: string): string {
  const cfg = getAuthRuntimeConfig(process.env, APP_URL, ACCOUNTS_URL);
  return createHmac("sha256", cfg.secret)
    .update(`${email.trim().toLowerCase()}:${code.trim()}`)
    .digest("hex");
}

function signSignupToken(email: string): string {
  const cfg = getAuthRuntimeConfig(process.env, APP_URL, ACCOUNTS_URL);
  const payload = Buffer.from(
    JSON.stringify({
      email: email.trim().toLowerCase(),
      exp: Date.now() + 15 * 60 * 1000,
    }),
    "utf8",
  ).toString("base64url");
  const sig = createHmac("sha256", cfg.secret)
    .update(`signup:${payload}`)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySignupToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const cfg = getAuthRuntimeConfig(process.env, APP_URL, ACCOUNTS_URL);
  const expected = createHmac("sha256", cfg.secret)
    .update(`signup:${payload}`)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { email?: string; exp?: number };
    if (!parsed.email || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed.email;
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordHash(
  password: string,
  storedHash: string,
): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

export async function createSessionCookieForUser(params: {
  userId: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  rememberMe?: boolean;
  companyId?: string | null;
  stepUp?: boolean;
}): Promise<{
  sessionToken: string;
  setCookie: string;
  clearCookieNames: string[];
}> {
  const context = await auth.$context;
  const rememberMe = params.rememberMe ?? true;
  const session = await context.internalAdapter.createSession(
    params.userId,
    !rememberMe,
    params.companyId ? { activeCompanyId: params.companyId } : {},
  );
  if (!session) {
    throw new Error("Unable to create authentication session.");
  }

  const deviceName = parseUserAgentSummary(params.userAgent);
  await sql`
    UPDATE session
    SET
      ip_address = COALESCE(${params.ipAddress ?? null}, ip_address),
      user_agent = COALESCE(${params.userAgent ?? null}, user_agent),
      device_name = ${deviceName},
      location_hint = 'India (local)',
      remember_me = ${rememberMe},
      last_active_at = NOW(),
      step_up_verified_at = CASE WHEN ${Boolean(params.stepUp)} THEN NOW() ELSE NULL END
    WHERE token = ${session.token}
  `;

  const setCookie = await serializeSignedCookie(
    context.authCookies.sessionToken.name,
    session.token,
    context.secret,
    {
      ...context.authCookies.sessionToken.attributes,
      maxAge: rememberMe ? 30 * 24 * 60 * 60 : undefined,
    },
  );

  return {
    sessionToken: session.token,
    setCookie,
    clearCookieNames: [
      context.authCookies.sessionToken.name,
      `__Secure-${context.authCookies.sessionToken.name}`,
    ],
  };
}

export async function buildClearSessionCookies(): Promise<string[]> {
  const context = await auth.$context;
  const resolvedUrls = resolveUrls(process.env);
  const cfg = getAuthRuntimeConfig(
    process.env,
    resolvedUrls.appUrl,
    resolvedUrls.accountsUrl,
  );
  const names = new Set([
    context.authCookies.sessionToken.name,
    "indisoftpro.session_token",
    "__Secure-indisoftpro.session_token",
    "isp_last_auth_method_clear_noop",
  ]);
  names.delete("isp_last_auth_method_clear_noop");

  const headersOut: string[] = [];
  for (const name of names) {
    const secureFlag =
      cfg.useSecureCookies || name.startsWith("__Secure-") ? "; Secure" : "";
    const base = `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax${secureFlag}`;
    headersOut.push(base);
    if (cfg.crossSubDomainCookies.enabled && cfg.crossSubDomainCookies.domain) {
      headersOut.push(`${base}; Domain=.${cfg.crossSubDomainCookies.domain}`);
    }
  }
  return headersOut;
}

export async function getActiveSessionFromHeaders(
  reqHeaders: Headers,
): Promise<{
  userId: string;
  email: string;
  name: string | null;
  sessionToken: string;
  sessionId: string;
  activeCompanyId: string | null;
  stepUpVerifiedAt: string | null;
} | null> {
  const session = await auth.api.getSession({ headers: reqHeaders });
  if (!session?.user?.id || !session.session?.token) {
    return null;
  }
  const token = session.session.token;
  const rows = await sql<
    {
      id: string;
      revoked_at: Date | string | null;
      step_up_verified_at: Date | string | null;
      active_company_id: string | null;
    }[]
  >`
    SELECT id, revoked_at, step_up_verified_at, active_company_id
    FROM session
    WHERE token = ${token}
      AND expires_at > NOW()
    LIMIT 1
  `;
  const row = rows[0];
  if (!row || row.revoked_at) {
    return null;
  }

  // Touch last_active_at gently
  await sql`
    UPDATE session
    SET last_active_at = NOW()
    WHERE token = ${token}
      AND (last_active_at IS NULL OR last_active_at < NOW() - INTERVAL '60 seconds')
  `.catch(() => {});

  return {
    userId: session.user.id,
    email: session.user.email,
    name: session.user.name ?? null,
    sessionToken: token,
    sessionId: row.id,
    activeCompanyId: row.active_company_id ?? null,
    stepUpVerifiedAt: row.step_up_verified_at
      ? new Date(row.step_up_verified_at).toISOString()
      : null,
  };
}

function formatSessionErrorDiagnostics(err: unknown, context: string) {
  const e = err as {
    name?: string;
    message?: string;
    code?: string;
    cause?: { code?: string; message?: string; detail?: string };
  } | null;
  return {
    context,
    name: e?.name ?? (err instanceof Error ? err.name : "UnknownError"),
    message: e?.message ?? String(err),
    code: e?.code ?? e?.cause?.code ?? null,
    causeMessage: e?.cause?.message ?? null,
  };
}

/**
 * Resilient wrapper around `getActiveSessionFromHeaders` for Server Components
 * (`/`, `/sign-in`, `/sign-up`, `/auth`) so transient DB / Better Auth schema
 * errors are logged with structured diagnostics without crashing unauthenticated renders.
 */
export async function getSafeSessionFromHeaders(
  reqHeaders: Headers,
  context = "auth-page",
) {
  try {
    return await getActiveSessionFromHeaders(reqHeaders);
  } catch (err) {
    console.error(
      "[auth] getActiveSessionFromHeaders failed; falling back to unauthenticated render",
      formatSessionErrorDiagnostics(err, context),
    );
    return null;
  }
}

/**
 * Resilient wrapper around `auth.api.getSession` for Server Components (`/onboarding`)
 * that distinguish transient session failures from authenticated sessions.
 */
export async function getSafeBetterAuthSession(
  reqHeaders: Headers,
  context = "onboarding",
): Promise<{
  session: Awaited<ReturnType<typeof auth.api.getSession>> | null;
  error: boolean;
}> {
  try {
    const session = await auth.api.getSession({ headers: reqHeaders });
    return { session, error: false };
  } catch (err) {
    console.error(
      "[auth] auth.api.getSession failed; treating request as unauthenticated",
      formatSessionErrorDiagnostics(err, context),
    );
    return { session: null, error: true };
  }
}

export async function revokeSessionToken(params: {
  token: string;
  userId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  await sql`
    UPDATE session
    SET revoked_at = NOW()
    WHERE token = ${params.token}
  `;
  if (params.userId) {
    await recordSecurityEvent({
      userId: params.userId,
      eventType: "LOGOUT",
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
  }
}

export interface IdentifyAuthEmailResult {
  exists: boolean;
  hasPasskey: boolean;
  hasGoogle: boolean;
  hasPassword: boolean;
  pendingInvitesCount: number;
  preferredMethod: "passkey" | "google" | "email";
}

export async function identifyAuthEmail(params: {
  email: string;
  ipAddress?: string | null;
}): Promise<IdentifyAuthEmailResult> {
  const email = params.email.trim().toLowerCase();

  if (params.ipAddress) {
    const ipLimit = await checkAuthRateLimit({
      bucket: `identify:ip:${params.ipAddress}`,
      limit: 30,
    });
    if (!ipLimit.allowed) {
      throw new Error(
        "Too many requests from this network. Try again shortly.",
      );
    }
  }

  const emailLimit = await checkAuthRateLimit({
    bucket: `identify:email:${email}`,
    limit: 15,
  });
  if (!emailLimit.allowed) {
    throw new Error("Too many attempts for this email. Try again shortly.");
  }

  const users = await sql<
    { id: string; password_hash: string | null }[]
  >`
    SELECT id, password_hash
    FROM "user"
    WHERE LOWER(email) = ${email}
    LIMIT 1
  `;
  const user = users[0];

  const inviteRows = await sql<{ cnt: number }[]>`
    SELECT COUNT(*)::int AS cnt
    FROM company_invitation
    WHERE LOWER(email) = ${email}
      AND accepted_at IS NULL
      AND revoked_at IS NULL
      AND expires_at > NOW()
  `.catch(() => [{ cnt: 0 }]);

  if (!user) {
    return {
      exists: false,
      hasPasskey: false,
      hasGoogle: false,
      hasPassword: false,
      pendingInvitesCount: Number(inviteRows[0]?.cnt ?? 0),
      preferredMethod: "email",
    };
  }

  const [passkeys, accounts] = await Promise.all([
    sql<{ id: string }[]>`
      SELECT id FROM user_passkey WHERE user_id = ${user.id} LIMIT 1
    `,
    sql<{ provider_id: string }[]>`
      SELECT provider_id FROM auth_account WHERE user_id = ${user.id}
    `,
  ]);

  const hasPasskey = passkeys.length > 0;
  const hasGoogle = accounts.some((a) => a.provider_id === "google");
  const hasPassword = Boolean(user.password_hash);
  const preferredMethod: "passkey" | "google" | "email" = hasPasskey
    ? "passkey"
    : hasGoogle
      ? "google"
      : "email";

  return {
    exists: true,
    hasPasskey,
    hasGoogle,
    hasPassword,
    pendingInvitesCount: Number(inviteRows[0]?.cnt ?? 0),
    preferredMethod,
  };
}

export async function sendEmailOtp(params: {
  email: string;
  purpose?: "login" | "step_up" | "recovery";
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{
  ok: true;
  cooldownSeconds: number;
  expiresInSeconds: number;
}> {
  const email = params.email.trim().toLowerCase();
  const purpose = params.purpose ?? "login";

  if (purpose === "login" && !isSignupEmailAllowed(email, process.env)) {
    const existingUser = await sql<{ id: string }[]>`
      SELECT id FROM "user" WHERE LOWER(email) = ${email} LIMIT 1
    `;
    if (!existingUser[0]) {
      throw new Error(
        "Private beta access is invite-only. Ask an administrator to allowlist your email.",
      );
    }
  }

  if (params.ipAddress) {
    const ipLimit = await checkAuthRateLimit({
      bucket: `otp-send:ip:${params.ipAddress}`,
      limit: 30,
    });
    if (!ipLimit.allowed) {
      throw new Error(
        "Too many requests from this network. Try again shortly.",
      );
    }
  }

  const emailLimit = await checkAuthRateLimit({
    bucket: `otp-send:email:${email}`,
    limit: 10,
  });
  if (!emailLimit.allowed) {
    throw new Error("Too many verification code requests. Try again shortly.");
  }

  const recent = await sql<{ wait_seconds: number }[]>`
    SELECT EXTRACT(EPOCH FROM (resend_available_at - NOW())) AS wait_seconds
    FROM auth_email_otp
    WHERE email = ${email}
      AND purpose = ${purpose}
      AND consumed_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1
  `;
  if (recent[0] && Number(recent[0].wait_seconds) > 0) {
    throw new Error(
      `Please wait ${Math.ceil(Number(recent[0].wait_seconds))}s before requesting another code.`,
    );
  }

  const code = String(randomInt(100000, 1000000));
  const codeHash = hashOtp(email, code);

  await sql`
    INSERT INTO auth_email_otp (
      email, code_hash, purpose, attempts, max_attempts, expires_at, resend_available_at, ip_address
    ) VALUES (
      ${email},
      ${codeHash},
      ${purpose},
      0,
      ${OTP_MAX_ATTEMPTS},
      NOW() + INTERVAL '10 minutes',
      NOW() + INTERVAL '30 seconds',
      ${params.ipAddress ?? null}
    )
  `;

  const rendered = renderOtpEmail({ code, expiryMinutes: 10 });
  await emitAuthEmail({
    to: email,
    kind: "otp",
    code,
    ...rendered,
  });

  await recordSecurityEvent({
    email,
    eventType: "OTP_SENT",
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    metadata: { purpose },
  });

  return { ok: true, cooldownSeconds: 30, expiresInSeconds: 600 };
}

export async function verifyEmailOtp(params: {
  email: string;
  code: string;
  purpose?: "login" | "step_up" | "recovery";
  ipAddress?: string | null;
  userAgent?: string | null;
  rememberMe?: boolean;
}): Promise<
  | {
      mode: "signed_in";
      userId: string;
      email: string;
      setCookie: string;
      needsPasskeyNudge: boolean;
      hasPassword: boolean;
    }
  | {
      mode: "needs_signup";
      email: string;
      signupToken: string;
    }
  | {
      mode: "verified_only";
      email: string;
    }
> {
  const email = params.email.trim().toLowerCase();
  const purpose = params.purpose ?? "login";

  if (purpose === "login" && !isSignupEmailAllowed(email, process.env)) {
    const existingUser = await sql<{ id: string }[]>`
      SELECT id FROM "user" WHERE LOWER(email) = ${email} LIMIT 1
    `;
    if (!existingUser[0]) {
      throw new Error(
        "Private beta access is invite-only. Ask an administrator to allowlist your email.",
      );
    }
  }
  const cleanCode = params.code.replace(/\s+/g, "");

  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error("Enter the 6-digit verification code.");
  }

  const verifyIpLimit = await checkAuthRateLimit({
    bucket: `otp-verify:${email}`,
    limit: 15,
  });
  if (!verifyIpLimit.allowed) {
    throw new Error("Too many invalid attempts. Request a new code shortly.");
  }

  const rows = await sql<
    {
      id: string;
      code_hash: string;
      attempts: number;
      max_attempts: number;
      not_expired: boolean;
    }[]
  >`
    SELECT id, code_hash, attempts, max_attempts, (expires_at > NOW()) AS not_expired
    FROM auth_email_otp
    WHERE email = ${email}
      AND purpose = ${purpose}
      AND consumed_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1
  `;

  const row = rows[0];
  if (!row || !row.not_expired) {
    throw new Error("That verification code is invalid or expired.");
  }
  if (row.attempts >= row.max_attempts) {
    throw new Error(
      "Too many incorrect attempts for this code. Request a new one.",
    );
  }

  const expectedHash = hashOtp(email, cleanCode);
  const a = Buffer.from(row.code_hash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await sql`
      UPDATE auth_email_otp
      SET attempts = attempts + 1
      WHERE id = ${row.id}::uuid
    `;
    throw new Error("That verification code is invalid or expired.");
  }

  await sql`
    UPDATE auth_email_otp
    SET consumed_at = NOW()
    WHERE id = ${row.id}::uuid
  `;

  if (purpose === "step_up" || purpose === "recovery") {
    return { mode: "verified_only", email };
  }

  const users = await sql<
    {
      id: string;
      password_hash: string | null;
      passkey_snoozed: boolean;
      default_company_id: string | null;
    }[]
  >`
    SELECT
      id,
      password_hash,
      COALESCE(passkey_nudge_snoozed_until > NOW(), false) AS passkey_snoozed,
      default_company_id
    FROM "user"
    WHERE LOWER(email) = ${email}
    LIMIT 1
  `;
  const existing = users[0];

  if (!existing) {
    return {
      mode: "needs_signup",
      email,
      signupToken: signSignupToken(email),
    };
  }

  await sql`
    UPDATE "user"
    SET email_verified = COALESCE(email_verified, NOW()), updated_at = NOW()
    WHERE id = ${existing.id}
  `;

  const passkeys = await sql<{ id: string }[]>`
    SELECT id FROM user_passkey WHERE user_id = ${existing.id} LIMIT 1
  `;
  const snoozed = existing.passkey_snoozed;
  const needsPasskeyNudge = passkeys.length === 0 && !snoozed;

  const { setCookie } = await createSessionCookieForUser({
    userId: existing.id,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    rememberMe: params.rememberMe,
    companyId: existing.default_company_id,
    stepUp: true,
  });

  await recordSecurityEvent({
    userId: existing.id,
    email,
    eventType: "LOGIN_EMAIL_OTP",
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    mode: "signed_in",
    userId: existing.id,
    email,
    setCookie,
    needsPasskeyNudge,
    hasPassword: Boolean(existing.password_hash),
  };
}

export async function completeEmailSignup(params: {
  signupToken: string;
  name: string;
  phone?: string | null;
  acceptTerms: boolean;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{
  userId: string;
  email: string;
  setCookie: string;
}> {
  if (!params.acceptTerms) {
    throw new Error("Please accept the Terms of Service and Privacy Policy.");
  }
  const email = verifySignupToken(params.signupToken);
  if (!email) {
    throw new Error("Signup verification expired. Request a new code.");
  }
  const cleanName = params.name.trim();
  if (cleanName.length < 2) {
    throw new Error("Enter your full name.");
  }

  const existing = await sql<{ id: string }[]>`
    SELECT id FROM "user" WHERE LOWER(email) = ${email} LIMIT 1
  `;
  if (existing[0]) {
    const { setCookie } = await createSessionCookieForUser({
      userId: existing[0].id,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      stepUp: true,
    });
    return { userId: existing[0].id, email, setCookie };
  }

  if (!isSignupEmailAllowed(email, process.env)) {
    throw new Error(
      "Private beta access is invite-only. Ask an administrator to allowlist your email.",
    );
  }

  const userId = randomUUID();
  await sql`
    INSERT INTO "user" (
      id, name, email, email_verified, phone, terms_accepted_at, created_at, updated_at
    ) VALUES (
      ${userId},
      ${cleanName},
      ${email},
      NOW(),
      ${params.phone?.trim() || null},
      NOW(),
      NOW(),
      NOW()
    )
  `;

  await emitAuthEmail({
    to: email,
    kind: "welcome",
    ...renderWelcomeEmail({ name: cleanName, appUrl: APP_URL }),
  });

  await recordSecurityEvent({
    userId,
    email,
    eventType: "ACCOUNT_CREATED",
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  const { setCookie } = await createSessionCookieForUser({
    userId,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    stepUp: true,
  });

  return { userId, email, setCookie };
}

export async function loginWithEmailPassword(params: {
  email: string;
  password: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  rememberMe?: boolean;
}): Promise<{
  userId: string;
  email: string;
  setCookie: string;
  needsPasskeyNudge: boolean;
}> {
  const email = params.email.trim().toLowerCase();
  const limit = await checkAuthRateLimit({
    bucket: `pwd-login:${email}:${params.ipAddress ?? "local"}`,
    limit: 10,
  });
  if (!limit.allowed) {
    throw new Error("Too many sign-in attempts. Please wait and try again.");
  }

  const users = await sql<
    {
      id: string;
      password_hash: string | null;
      passkey_snoozed: boolean;
      default_company_id: string | null;
    }[]
  >`
    SELECT
      id,
      password_hash,
      COALESCE(passkey_nudge_snoozed_until > NOW(), false) AS passkey_snoozed,
      default_company_id
    FROM "user"
    WHERE LOWER(email) = ${email}
    LIMIT 1
  `;
  const user = users[0];
  if (
    !user?.password_hash ||
    !verifyPasswordHash(params.password, user.password_hash)
  ) {
    throw new Error("Invalid email or password.");
  }

  const passkeys = await sql<{ id: string }[]>`
    SELECT id FROM user_passkey WHERE user_id = ${user.id} LIMIT 1
  `;
  const snoozed = user.passkey_snoozed;

  const { setCookie } = await createSessionCookieForUser({
    userId: user.id,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    rememberMe: params.rememberMe,
    companyId: user.default_company_id,
    stepUp: true,
  });

  await recordSecurityEvent({
    userId: user.id,
    email,
    eventType: "LOGIN_PASSWORD",
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    userId: user.id,
    email,
    setCookie,
    needsPasskeyNudge: passkeys.length === 0 && !snoozed,
  };
}

function resolvePasskeyRpId(originUrl: URL): string {
  const host = originUrl.hostname.toLowerCase();
  const rawDomain =
    process.env.COOKIE_DOMAIN?.trim().toLowerCase().replace(/^\.+/, "") ||
    normalizeRootDomain(
      process.env.ROOT_DOMAIN ?? process.env.NEXT_PUBLIC_ROOT_DOMAIN,
    );
  if (rawDomain && (host === rawDomain || host.endsWith(`.${rawDomain}`))) {
    return rawDomain;
  }
  return host;
}

export async function generatePasskeyRegistrationChallenge(params: {
  userId: string;
  email: string;
  name: string | null;
  origin: string;
}) {
  const rpUrl = new URL(params.origin);
  const rpId = resolvePasskeyRpId(rpUrl);
  const challenge = toBase64Url(randomBytes(32));

  const existing = await sql<{ credential_id: string; transports: string[] }[]>`
    SELECT credential_id, transports FROM user_passkey WHERE user_id = ${params.userId}
  `;

  await sql`
    INSERT INTO verification (id, identifier, value, expires_at)
    VALUES (
      ${randomUUID()},
      ${`passkey:reg:${params.userId}`},
      ${challenge},
      NOW() + INTERVAL '5 minutes'
    )
  `;

  return {
    challenge,
    rp: { name: "Coridawn", id: rpId },
    user: {
      id: toBase64Url(Buffer.from(params.userId, "utf8")),
      name: params.email,
      displayName: params.name || params.email,
    },
    pubKeyCredParams: [
      { type: "public-key" as const, alg: -7 },
      { type: "public-key" as const, alg: -257 },
    ],
    timeout: 60000,
    attestation: "none" as const,
    authenticatorSelection: {
      residentKey: "preferred" as const,
      userVerification: "preferred" as const,
    },
    excludeCredentials: existing.map((k) => ({
      id: k.credential_id,
      type: "public-key" as const,
    })),
  };
}

export async function verifyAndSavePasskeyRegistration(params: {
  userId: string;
  email: string;
  origin: string;
  name?: string;
  credential: {
    id: string;
    response: {
      clientDataJSON: string;
      attestationObject: string;
      transports?: string[];
    };
  };
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const challengeRows = await sql<
    { id: string; value: string; not_expired: boolean }[]
  >`
    SELECT id, value, (expires_at > NOW()) AS not_expired
    FROM verification
    WHERE identifier = ${`passkey:reg:${params.userId}`}
    ORDER BY created_at DESC
    LIMIT 1
  `;
  const chRow = challengeRows[0];
  if (!chRow || !chRow.not_expired) {
    throw new Error("Passkey registration challenge expired.");
  }

  const allowedOrigins = Array.from(getAllowedOrigins());
  const parsedOrigin = new URL(params.origin);
  if (!allowedOrigins.includes(parsedOrigin.origin)) {
    throw new Error("Untrusted passkey registration origin.");
  }

  const verified = verifyRegistrationPayload({
    expectedChallenge: chRow.value,
    expectedOrigins: allowedOrigins,
    expectedRpId: resolvePasskeyRpId(parsedOrigin),
    clientDataJSONBase64Url: params.credential.response.clientDataJSON,
    attestationObjectBase64Url: params.credential.response.attestationObject,
  });

  await sql`DELETE FROM verification WHERE id = ${chRow.id}`;

  const passkeyName =
    params.name?.trim() || parseUserAgentSummary(params.userAgent);
  const [inserted] = await sql<
    { id: string; name: string; created_at: string }[]
  >`
    INSERT INTO user_passkey (
      user_id, credential_id, public_key, counter, device_type, backed_up, transports, name
    ) VALUES (
      ${params.userId},
      ${verified.credentialId},
      ${verified.publicKeyPem},
      ${verified.counter},
      ${verified.deviceType},
      ${verified.backedUp},
      ${JSON.stringify(params.credential.response.transports ?? ["internal"])}::text::jsonb,
      ${passkeyName}
    )
    ON CONFLICT (credential_id) DO UPDATE SET name = EXCLUDED.name
    RETURNING id, name, created_at
  `;

  await emitAuthEmail({
    to: params.email,
    kind: "security_alert",
    ...renderSecurityAlertEmail({
      headline: "A new passkey was added to your Coridawn account",
      detail: `Passkey "${passkeyName}" was added to your account.`,
      accountUrl: `${ACCOUNTS_URL}/account`,
    }),
  });

  await recordSecurityEvent({
    userId: params.userId,
    email: params.email,
    eventType: "PASSKEY_ADDED",
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    metadata: { passkeyName },
  });

  return inserted;
}

export async function generatePasskeyLoginChallenge(params: {
  email?: string | null;
  origin: string;
}) {
  const rpId = resolvePasskeyRpId(new URL(params.origin));
  const challenge = toBase64Url(randomBytes(32));
  const challengeId = randomUUID();

  let allowCredentials: Array<{ id: string; type: "public-key" }> = [];
  if (params.email?.trim()) {
    const cleanEmail = params.email.trim().toLowerCase();
    const creds = await sql<{ credential_id: string }[]>`
      SELECT p.credential_id
      FROM user_passkey p
      JOIN "user" u ON u.id = p.user_id
      WHERE LOWER(u.email) = ${cleanEmail}
    `;
    allowCredentials = creds.map((c) => ({
      id: c.credential_id,
      type: "public-key" as const,
    }));
  }

  await sql`
    INSERT INTO verification (id, identifier, value, expires_at)
    VALUES (
      ${challengeId},
      ${`passkey:auth:${challengeId}`},
      ${challenge},
      NOW() + INTERVAL '5 minutes'
    )
  `;

  return {
    challengeId,
    options: {
      challenge,
      timeout: 60000,
      rpId,
      userVerification: "preferred" as const,
      ...(allowCredentials.length > 0 ? { allowCredentials } : {}),
    },
  };
}

export async function verifyPasskeyLoginChallenge(params: {
  challengeId: string;
  origin: string;
  credential: {
    id: string;
    rawId?: string;
    response: {
      clientDataJSON: string;
      authenticatorData: string;
      signature: string;
    };
  };
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ userId: string; email: string; setCookie: string }> {
  const chRows = await sql<
    { id: string; value: string; not_expired: boolean }[]
  >`
    SELECT id, value, (expires_at > NOW()) AS not_expired
    FROM verification
    WHERE identifier = ${`passkey:auth:${params.challengeId}`}
    LIMIT 1
  `;
  const chRow = chRows[0];
  if (!chRow || !chRow.not_expired) {
    throw new Error("Passkey sign-in challenge expired.");
  }

  const credRows = await sql<
    {
      id: string;
      user_id: string;
      public_key: string;
      counter: number;
      email: string;
      default_company_id: string | null;
    }[]
  >`
    SELECT p.id, p.user_id, p.public_key, p.counter, u.email, u.default_company_id
    FROM user_passkey p
    JOIN "user" u ON u.id = p.user_id
    WHERE p.credential_id = ${params.credential.id}
    LIMIT 1
  `;
  const pk = credRows[0];
  if (!pk) {
    throw new Error("Recognized passkey was not found for this account.");
  }

  const allowedOrigins = Array.from(getAllowedOrigins());
  const parsedOrigin = new URL(params.origin);
  if (!allowedOrigins.includes(parsedOrigin.origin)) {
    throw new Error("Untrusted passkey authentication origin.");
  }

  const { newCounter } = verifyAuthenticationPayload({
    expectedChallenge: chRow.value,
    expectedOrigins: allowedOrigins,
    expectedRpId: resolvePasskeyRpId(parsedOrigin),
    storedPublicKeyPem: pk.public_key,
    storedCounter: pk.counter,
    clientDataJSONBase64Url: params.credential.response.clientDataJSON,
    authenticatorDataBase64Url: params.credential.response.authenticatorData,
    signatureBase64Url: params.credential.response.signature,
  });

  await sql`DELETE FROM verification WHERE id = ${chRow.id}`;
  await sql`
    UPDATE user_passkey
    SET counter = ${newCounter}, last_used_at = NOW()
    WHERE id = ${pk.id}::uuid
  `;

  const { setCookie } = await createSessionCookieForUser({
    userId: pk.user_id,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    companyId: pk.default_company_id,
    stepUp: true,
  });

  await recordSecurityEvent({
    userId: pk.user_id,
    email: pk.email,
    eventType: "LOGIN_PASSKEY",
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return { userId: pk.user_id, email: pk.email, setCookie };
}

export async function snoozePasskeyNudge(userId: string): Promise<void> {
  await sql`
    UPDATE "user"
    SET passkey_nudge_snoozed_until = NOW() + (${PASSKEY_NUDGE_SNOOZE_DAYS} * INTERVAL '1 day'),
        updated_at = NOW()
    WHERE id = ${userId}
  `;
}

export async function requireRecentStepUp(sessionToken: string): Promise<void> {
  const rows = await sql<{ recent_step_up: boolean }[]>`
    SELECT (
      step_up_verified_at IS NOT NULL
      AND step_up_verified_at >= NOW() - INTERVAL '10 minutes'
    ) AS recent_step_up
    FROM session
    WHERE token = ${sessionToken}
      AND revoked_at IS NULL
      AND expires_at > NOW()
    LIMIT 1
  `;
  if (!rows[0]?.recent_step_up) {
    throw new Error("STEP_UP_REQUIRED");
  }
}

export async function markSessionStepUp(sessionToken: string): Promise<void> {
  await sql`
    UPDATE session
    SET step_up_verified_at = NOW()
    WHERE token = ${sessionToken}
  `;
}

export async function getAccountSecuritySnapshot(params: {
  userId: string;
  currentSessionId: string;
}) {
  const users = await sql<
    {
      id: string;
      name: string | null;
      email: string;
      email_verified: Date | string | null;
      image: string | null;
      phone: string | null;
      preferred_language: string;
      number_format: string;
      timezone: string;
      default_company_id: string | null;
      recovery_email: string | null;
      recovery_email_verified_at: Date | string | null;
      password_hash: string | null;
      password_changed_at: Date | string | null;
      totp_enabled: boolean;
      deletion_requested_at: Date | string | null;
      deletion_cooling_off_ends_at: Date | string | null;
      auto_open_single_company: boolean;
    }[]
  >`
    SELECT
      id, name, email, email_verified, image, phone,
      preferred_language, number_format, timezone, default_company_id,
      recovery_email, recovery_email_verified_at,
      password_hash, password_changed_at, totp_enabled,
      deletion_requested_at, deletion_cooling_off_ends_at,
      auto_open_single_company
    FROM "user"
    WHERE id = ${params.userId}
    LIMIT 1
  `;
  const u = users[0];
  if (!u) throw new Error("Account not found.");

  const [passkeys, providers, sessions, events, companies] = await Promise.all([
    sql<
      {
        id: string;
        name: string;
        device_type: string;
        backed_up: boolean;
        created_at: Date | string;
        last_used_at: Date | string | null;
      }[]
    >`
      SELECT id, name, device_type, backed_up, created_at, last_used_at
      FROM user_passkey
      WHERE user_id = ${params.userId}
      ORDER BY created_at DESC
    `,
    sql<{ id: string; provider_id: string; created_at: Date | string }[]>`
      SELECT id, provider_id, created_at
      FROM auth_account
      WHERE user_id = ${params.userId}
        AND provider_id != 'qa'
    `,
    sql<
      {
        id: string;
        device_name: string | null;
        user_agent: string | null;
        ip_address: string | null;
        location_hint: string | null;
        last_active_at: Date | string | null;
        created_at: Date | string;
      }[]
    >`
      SELECT id, device_name, user_agent, ip_address, location_hint, last_active_at, created_at
      FROM session
      WHERE user_id = ${params.userId}
        AND revoked_at IS NULL
        AND expires_at > NOW()
      ORDER BY last_active_at DESC NULLS LAST, created_at DESC
    `,
    sql<
      {
        id: string;
        event_type: string;
        ip_address: string | null;
        created_at: Date | string;
      }[]
    >`
      SELECT id, event_type, ip_address, created_at
      FROM user_security_event
      WHERE user_id = ${params.userId}
      ORDER BY created_at DESC
      LIMIT 15
    `,
    sql<{ id: string; legal_name: string; trade_name: string | null }[]>`
      SELECT c.id, c.legal_name, c.trade_name
      FROM membership m
      JOIN company c ON c.id = m.company_id
      WHERE m.user_id = ${params.userId}
        AND m.is_active = true
      ORDER BY c.legal_name ASC
    `,
  ]);

  return {
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: Boolean(u.email_verified),
      image: u.image,
      phone: u.phone,
      preferredLanguage: u.preferred_language,
      numberFormat: u.number_format,
      timezone: u.timezone,
      defaultCompanyId: u.default_company_id,
      recoveryEmail: u.recovery_email,
      recoveryEmailVerified: Boolean(u.recovery_email_verified_at),
      hasPassword: Boolean(u.password_hash),
      passwordChangedAt: u.password_changed_at
        ? new Date(u.password_changed_at).toISOString()
        : null,
      totpEnabled: u.totp_enabled,
      deletionRequestedAt: u.deletion_requested_at
        ? new Date(u.deletion_requested_at).toISOString()
        : null,
      deletionCoolingOffEndsAt: u.deletion_cooling_off_ends_at
        ? new Date(u.deletion_cooling_off_ends_at).toISOString()
        : null,
      autoOpenSingleCompany: Boolean(u.auto_open_single_company ?? true),
    },
    passkeys: passkeys.map((p) => ({
      id: p.id,
      name: p.name,
      deviceType: p.device_type,
      backedUp: p.backed_up,
      createdAt: new Date(p.created_at).toISOString(),
      lastUsedAt: p.last_used_at
        ? new Date(p.last_used_at).toISOString()
        : null,
    })),
    socialProviders: providers.map((pr) => ({
      id: pr.id,
      providerId: pr.provider_id,
      createdAt: new Date(pr.created_at).toISOString(),
    })),
    devices: sessions.map((s) => ({
      id: s.id,
      isCurrent: s.id === params.currentSessionId,
      deviceName: s.device_name || parseUserAgentSummary(s.user_agent),
      ipAddress: s.ip_address || "Local",
      locationHint: s.location_hint || "India",
      lastLoginAt: new Date(s.last_active_at ?? s.created_at).toISOString(),
    })),
    companies: companies.map((c) => ({
      id: c.id,
      name: c.trade_name || c.legal_name,
    })),
    recentEvents: events.map((e) => ({
      id: e.id,
      eventType: e.event_type,
      ipAddress: e.ip_address,
      createdAt: new Date(e.created_at).toISOString(),
    })),
  };
}

export async function updateAccountDetails(params: {
  userId: string;
  sessionToken: string;
  name?: string;
  preferredLanguage?: "en" | "hi";
  numberFormat?: "indian" | "international";
  timezone?: string;
  defaultCompanyId?: string | null;
  autoOpenSingleCompany?: boolean;
}) {
  const preserveDefaultCompany = params.defaultCompanyId === undefined;
  await sql`
    UPDATE "user"
    SET
      name = COALESCE(${params.name?.trim() || null}, name),
      preferred_language = COALESCE(${params.preferredLanguage ?? null}, preferred_language),
      number_format = COALESCE(${params.numberFormat ?? null}, number_format),
      timezone = COALESCE(${params.timezone ?? null}, timezone),
      default_company_id = CASE
        WHEN ${preserveDefaultCompany} THEN default_company_id
        ELSE ${params.defaultCompanyId ?? null}::uuid
      END,
      auto_open_single_company = COALESCE(${params.autoOpenSingleCompany ?? null}, auto_open_single_company),
      updated_at = NOW()
    WHERE id = ${params.userId}
  `;
  await recordSecurityEvent({
    userId: params.userId,
    eventType: "ACCOUNT_PROFILE_UPDATED",
  });
}

export async function setAccountPassword(params: {
  userId: string;
  email: string;
  sessionToken: string;
  newPassword: string;
}) {
  if (params.newPassword.length < 10) {
    throw new Error("Password must be at least 10 characters long.");
  }
  const existing = await sql<{ password_hash: string | null }[]>`
    SELECT password_hash FROM "user" WHERE id = ${params.userId} LIMIT 1
  `;
  if (existing[0]?.password_hash) {
    await requireRecentStepUp(params.sessionToken);
  }

  const hash = hashPassword(params.newPassword);
  await sql`
    UPDATE "user"
    SET password_hash = ${hash}, password_changed_at = NOW(), updated_at = NOW()
    WHERE id = ${params.userId}
  `;

  await emitAuthEmail({
    to: params.email,
    kind: "security_alert",
    ...renderSecurityAlertEmail({
      headline: "Your Coridawn password was updated",
      detail:
        "Your Coridawn account password was updated. If this was not you, sign out other devices immediately.",
      accountUrl: `${ACCOUNTS_URL}/account`,
    }),
  });

  await recordSecurityEvent({
    userId: params.userId,
    email: params.email,
    eventType: "PASSWORD_CHANGED",
  });
}

export async function setAccountRecoveryEmail(params: {
  userId: string;
  email: string;
  sessionToken: string;
  recoveryEmail: string;
}) {
  await requireRecentStepUp(params.sessionToken);
  const clean = params.recoveryEmail.trim().toLowerCase();
  if (!clean || clean === params.email.trim().toLowerCase()) {
    throw new Error("Recovery email must differ from your primary email.");
  }
  await sql`
    UPDATE "user"
    SET recovery_email = ${clean}, recovery_email_verified_at = NOW(), updated_at = NOW()
    WHERE id = ${params.userId}
  `;
  await emitAuthEmail({
    to: params.email,
    kind: "security_alert",
    ...renderSecurityAlertEmail({
      headline: "Recovery email updated on Coridawn",
      detail: `Your backup recovery email was updated to ${clean}.`,
      accountUrl: `${ACCOUNTS_URL}/account`,
    }),
  });
  await recordSecurityEvent({
    userId: params.userId,
    email: params.email,
    eventType: "RECOVERY_EMAIL_UPDATED",
    metadata: { recoveryEmail: clean },
  });
}

export async function unlinkSocialProvider(params: {
  userId: string;
  email: string;
  sessionToken: string;
  providerId: string;
}) {
  await requireRecentStepUp(params.sessionToken);
  const [userRow, passkeys, providers] = await Promise.all([
    sql<
      { password_hash: string | null; email_verified: Date | string | null }[]
    >`
      SELECT password_hash, email_verified FROM "user" WHERE id = ${params.userId} LIMIT 1
    `,
    sql<{ id: string }[]>`
      SELECT id FROM user_passkey WHERE user_id = ${params.userId}
    `,
    sql<{ id: string; provider_id: string }[]>`
      SELECT id, provider_id FROM auth_account WHERE user_id = ${params.userId} AND provider_id != 'qa'
    `,
  ]);

  const otherProviders = providers.filter(
    (p) => p.provider_id !== params.providerId,
  );
  const hasPassword = Boolean(userRow[0]?.password_hash);
  const hasPasskey = passkeys.length > 0;
  const hasVerifiedEmail = Boolean(userRow[0]?.email_verified);
  if (
    !hasPassword &&
    !hasPasskey &&
    otherProviders.length === 0 &&
    !hasVerifiedEmail
  ) {
    throw new Error(
      "Add a passkey, password, or verified email method before removing Google login.",
    );
  }

  await sql`
    DELETE FROM auth_account
    WHERE user_id = ${params.userId} AND provider_id = ${params.providerId}
  `;
  await recordSecurityEvent({
    userId: params.userId,
    email: params.email,
    eventType: "SOCIAL_UNLINKED",
    metadata: { providerId: params.providerId },
  });
}

export async function removeUserPasskey(params: {
  userId: string;
  email: string;
  sessionToken: string;
  passkeyId: string;
}) {
  await requireRecentStepUp(params.sessionToken);
  await sql`
    DELETE FROM user_passkey
    WHERE id = ${params.passkeyId}::uuid AND user_id = ${params.userId}
  `;
  await emitAuthEmail({
    to: params.email,
    kind: "security_alert",
    ...renderSecurityAlertEmail({
      headline: "A passkey was removed from your Coridawn account",
      detail:
        "A passkey sign-in method was removed from your Coridawn account.",
      accountUrl: `${ACCOUNTS_URL}/account`,
    }),
  });
  await recordSecurityEvent({
    userId: params.userId,
    email: params.email,
    eventType: "PASSKEY_REMOVED",
    metadata: { passkeyId: params.passkeyId },
  });
}

export async function revokeDeviceSession(params: {
  userId: string;
  targetSessionId: string;
}) {
  await sql`
    UPDATE session
    SET revoked_at = NOW()
    WHERE id = ${params.targetSessionId} AND user_id = ${params.userId}
  `;
  await recordSecurityEvent({
    userId: params.userId,
    eventType: "SESSION_REVOKED",
    metadata: { targetSessionId: params.targetSessionId },
  });
}

export async function revokeAllOtherDeviceSessions(params: {
  userId: string;
  currentSessionId: string;
}) {
  await sql`
    UPDATE session
    SET revoked_at = NOW()
    WHERE user_id = ${params.userId}
      AND id != ${params.currentSessionId}
      AND revoked_at IS NULL
  `;
  await recordSecurityEvent({
    userId: params.userId,
    eventType: "LOGOUT_ALL_DEVICES",
  });
}

export async function requestUserAccountDeletion(params: {
  userId: string;
  email: string;
  sessionToken: string;
}) {
  await requireRecentStepUp(params.sessionToken);
  const [updated] = await sql<
    { deletion_cooling_off_ends_at: Date | string }[]
  >`
    UPDATE "user"
    SET deletion_requested_at = NOW(),
        deletion_cooling_off_ends_at = NOW() + (${DELETION_COOLING_OFF_DAYS} * INTERVAL '1 day'),
        updated_at = NOW()
    WHERE id = ${params.userId}
    RETURNING deletion_cooling_off_ends_at
  `;
  const coolingEnds = updated?.deletion_cooling_off_ends_at
    ? new Date(updated.deletion_cooling_off_ends_at).toISOString()
    : new Date(
        Date.now() + DELETION_COOLING_OFF_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();
  await recordSecurityEvent({
    userId: params.userId,
    email: params.email,
    eventType: "ACCOUNT_DELETION_REQUESTED",
    metadata: { coolingEnds },
  });
  return { coolingEnds };
}

export async function exportUserPersonalData(userId: string) {
  const [userRows, passkeys, events, memberships] = await Promise.all([
    sql`SELECT id, name, email, phone, preferred_language, number_format, timezone, recovery_email, created_at FROM "user" WHERE id = ${userId}`,
    sql`SELECT id, name, device_type, backed_up, created_at, last_used_at FROM user_passkey WHERE user_id = ${userId}`,
    sql`SELECT event_type, ip_address, created_at FROM user_security_event WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT company_id, role, is_active, created_at FROM membership WHERE user_id = ${userId}`,
  ]);
  return {
    exportedAt: new Date().toISOString(),
    user: userRows[0] ?? null,
    passkeys,
    memberships,
    securityEvents: events,
  };
}

const TOTP_BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += TOTP_BASE32[(value >>> (bits - 5)) & 31]!;
      bits -= 5;
    }
  }
  if (bits > 0) out += TOTP_BASE32[(value << (5 - bits)) & 31]!;
  return out;
}

function decodeBase32(input: string): Buffer {
  const cleaned = input.replace(/=+$/g, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = TOTP_BASE32.indexOf(ch);
    if (idx < 0) throw new Error("Invalid Base32 TOTP secret.");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpCode(secret: string, counter: number): string {
  const key = decodeBase32(secret);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter >>> 0, 4);
  const hmac = createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const bin =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

function verifyTotpCode(secret: string, code: string): boolean {
  const clean = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const step = Math.floor(Date.now() / 1000 / 30);
  const given = Buffer.from(clean, "utf8");
  for (let delta = -1; delta <= 1; delta++) {
    const expected = Buffer.from(
      generateTotpCode(secret, step + delta),
      "utf8",
    );
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      return true;
    }
  }
  return false;
}

export async function beginUserTotpSetup(params: {
  userId: string;
  email: string;
}) {
  const secret = encodeBase32(randomBytes(20));
  await sql`
    UPDATE "user"
    SET totp_secret = ${secret}, totp_enabled = false, updated_at = NOW()
    WHERE id = ${params.userId}
  `;
  const issuer = "Indisoftpro";
  const otpauthUrl = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(params.email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
  return { secret, otpauthUrl };
}

export async function confirmUserTotpSetup(params: {
  userId: string;
  email: string;
  code: string;
}) {
  const rows = await sql<{ totp_secret: string | null }[]>`
    SELECT totp_secret FROM "user" WHERE id = ${params.userId} LIMIT 1
  `;
  const secret = rows[0]?.totp_secret;
  if (!secret || !verifyTotpCode(secret, params.code)) {
    throw new Error("Invalid authenticator code.");
  }
  await sql`
    UPDATE "user"
    SET totp_enabled = true, updated_at = NOW()
    WHERE id = ${params.userId}
  `;
  await recordSecurityEvent({
    userId: params.userId,
    email: params.email,
    eventType: "TOTP_ENABLED",
  });
}

export async function disableUserTotp(params: {
  userId: string;
  email: string;
  sessionToken: string;
}) {
  await requireRecentStepUp(params.sessionToken);
  await sql`
    UPDATE "user"
    SET totp_enabled = false, totp_secret = NULL, updated_at = NOW()
    WHERE id = ${params.userId}
  `;
  await recordSecurityEvent({
    userId: params.userId,
    email: params.email,
    eventType: "TOTP_DISABLED",
  });
}

export async function verifySessionStepUp(params: {
  userId: string;
  email: string;
  sessionToken: string;
  password?: string;
  otpCode?: string;
  totpCode?: string;
}) {
  const rows = await sql<
    {
      password_hash: string | null;
      totp_secret: string | null;
      totp_enabled: boolean;
    }[]
  >`
    SELECT password_hash, totp_secret, totp_enabled FROM "user" WHERE id = ${params.userId} LIMIT 1
  `;
  const u = rows[0];
  if (!u) throw new Error("Account not found.");

  let ok = false;
  if (params.password && u.password_hash) {
    ok = verifyPasswordHash(params.password, u.password_hash);
  } else if (params.totpCode && u.totp_enabled && u.totp_secret) {
    ok = verifyTotpCode(u.totp_secret, params.totpCode);
  } else if (params.otpCode) {
    await verifyEmailOtp({
      email: params.email,
      code: params.otpCode,
      purpose: "step_up",
    });
    ok = true;
  }

  if (!ok) {
    throw new Error("Verification failed. Please check your credentials.");
  }

  await markSessionStepUp(params.sessionToken);
  await recordSecurityEvent({
    userId: params.userId,
    email: params.email,
    eventType: "STEP_UP_VERIFIED",
  });
}
