# Domains, Subdomains, Cookies & Security Architecture

## 1. Two-Origin Split (`accounts` + `app`)

Indisoftpro runs authentication and identity management (`apps/accounts`) on a dedicated origin separate from the main accounting workspace (`apps/app`):

| Environment                     | `ACCOUNTS_ORIGIN` / `ACCOUNTS_URL` | `APP_ORIGIN` / `APP_URL` | `COOKIE_DOMAIN`                        | `useSecureCookies`                           |
| :------------------------------ | :--------------------------------- | :----------------------- | :------------------------------------- | :------------------------------------------- |
| **Local Dev (`pnpm dev`)**      | `http://localhost:3001`            | `http://localhost:3000`  | _(unset — host-only cookies)_          | `false`                                      |
| **QA (`playwright.config.ts`)** | `http://localhost:3301`            | `http://localhost:3300`  | _(unset — host-only cookies)_          | `false`                                      |
| **Production**                  | `https://accounts.<domain>`        | `https://app.<domain>`   | `.<domain>` (normalized to `<domain>`) | `true` (`__Secure-` + `Secure` + `HttpOnly`) |

> **Why host-only cookies on localhost:** Browsers share `localhost` cookies across ports (`:3000` and `:3001`), whereas setting `Domain=localhost` or `.localhost` is rejected by Chromium/WebKit per RFC 6265. Production deployments MUST use HTTPS on both origins and set `COOKIE_DOMAIN=<domain>` so `accounts.<domain>` and `app.<domain>` share the Better Auth session cookie seamlessly.

---

## 2. DNS, TLS & Hosting Setup Checklist

1. **DNS CNAME / A Records**:
   - `accounts.<domain>` -> `apps/accounts` Next.js deployment
   - `app.<domain>` -> `apps/app` Next.js deployment
   - Enforce TLS 1.2+ with HSTS (`Strict-Transport-Security: max-age=31536000; includeSubDomains`).
2. **Environment Variables (no secrets committed)**:
   - `BETTER_AUTH_SECRET`: >= 32-character CSPRNG secret, identical on both `apps/accounts` and `apps/app`.
   - `ACCOUNTS_ORIGIN` / `ACCOUNTS_URL`: `https://accounts.<domain>`
   - `APP_ORIGIN` / `APP_URL`: `https://app.<domain>`
   - `COOKIE_DOMAIN`: `<domain>`
   - `TRUSTED_ORIGINS`: comma-separated list of permitted origins (`https://accounts.<domain>,https://app.<domain>`).
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: Google OAuth Web client with authorized redirect URI `https://accounts.<domain>/api/auth/callback/google`.
3. **Optional Feature Flags (off by default)**:
   - `NEXT_PUBLIC_AUTH_APPLE_ENABLED=false`
   - `NEXT_PUBLIC_AUTH_PHONE_OTP_ENABLED=false` (Requires TRAI DLT Entity ID + Principal Template ID registration before enabling production SMS OTP in India, or Meta Cloud API approved template for WhatsApp OTP).

---

## 3. Cookie, Header, CSRF & Open-Redirect Controls

- **Session Cookies**: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` + `__Secure-` prefix in production, plus explicit DB-backed session revocation (`session.revoked_at`).
- **Cache-Control & Bfcache**: All authenticated routes in `apps/app/src/proxy.ts` and `/api/auth/session-status` emit `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate` and `Pragma: no-cache`. Client `<AuthSessionSyncGuard />` revalidates on `pageshow` (`event.persisted`), `focus`, `visibilitychange`, and subscribes to `BroadcastChannel("isp_auth_channel")` + `storage` logout events so logging out in one tab immediately signs out sibling tabs and prevents Back-button exposure.
- **CSRF**: State-changing custom auth/account API routes verify `assertSameOriginRequest` against `getAllowedOrigins()`.
- **Open-Redirect Protection**: `validateReturnTo()` / `safeRedirect()` accept only single-slash relative paths (rejecting `//`, `/\`, `\`, `@`, control characters) or HTTPS/HTTP URLs whose origin matches `getAllowedOrigins()`.
- **CORS**: Strict default (no wildcard CORS headers emitted on authenticated endpoints).
- **Security Headers**: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, CSP baseline (`base-uri 'self'; object-src 'none'; frame-ancestors 'none'`).

---

## 4. Compliance & Legal Review Notes (Not Legal Advice)

- **India DPDP Act, 2023**: Account deletion requests schedule a 14-day cooling-off window and allow JSON personal-data export on `/account`. Legal counsel must confirm retention period wording where statutory GST / Income Tax accounting retention (minimum 6–8 financial years under GST Section 36 / Income Tax Section 149) supersedes personal data erasure for posted company ledgers.
- **India DLT / WhatsApp Business**: When enabling `NEXT_PUBLIC_AUTH_PHONE_OTP_ENABLED=true`, SMS OTP headers/templates require active DLT PE ID + template approval; local development defaults to the console/sink provider.
