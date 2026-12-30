# DNS, Domain Split & Cloudflare Architecture

Replace placeholder `example.test` with your primary registrable domain (`ROOT_DOMAIN`).

## 1. Domain Split Policy (D-1 / D-2)

- **Primary Auth Domain (`ROOT_DOMAIN`):** Your `.com` domain owns all cookies and auth sessions:
  - `www.<ROOT_DOMAIN>` -> Vercel project `indisoftpro-web` (`apps/web`)
  - `accounts.<ROOT_DOMAIN>` -> Vercel project `indisoftpro-accounts` (`apps/accounts`)
  - `app.<ROOT_DOMAIN>` -> Vercel project `indisoftpro-app` (`apps/app`)
  - `<ROOT_DOMAIN>` (apex) -> `301` redirect to `https://www.<ROOT_DOMAIN>`
- **Secondary `.in` Domain:** Must be configured at Cloudflare as a **Bulk Redirect / Single Redirect `301`** to `https://www.<ROOT_DOMAIN>/$1`. Never host login or cookies on a second domain.

## 2. DNS Records at Cloudflare

1. Add `A` record `@` -> Vercel apex IP (`76.76.21.21` or Vercel project-assigned IP), plus Cloudflare Redirect Rule:
   `https://<ROOT_DOMAIN>/*` -> `301` `https://www.<ROOT_DOMAIN>/$1` (preserving path/query if desired).
2. Add `CNAME` records (or Vercel per-project CNAME targets shown in Vercel -> Domains):
   - `www` -> `cname.vercel-dns.com` (or project-specific `.vercel-dns-017.com` target)
   - `accounts` -> project-specific Vercel DNS target
   - `app` -> project-specific Vercel DNS target
3. **Recommended for Vercel + Private Beta (DNS-only first):**
   - Keep Cloudflare proxy **DNS-only (Grey cloud)** initially so Vercel issues/renews Let's Encrypt certificates cleanly with zero double-TLS redirect loops or SSE response buffering, and set `TRUST_CLOUDFLARE_PROXY=0`.
   - If later enabling **Cloudflare Proxy (Orange cloud)**:
     - Set Cloudflare SSL/TLS encryption mode strictly to **Full (strict)** (never Flexible, which causes infinite HTTPS redirect loops).
     - Exclude `/.well-known/acme-challenge/*` from HTTPS redirects so Vercel cert renewal succeeds.
     - Set `TRUST_CLOUDFLARE_PROXY=1` on Vercel `accounts` and `app` so rate-limit & audit logs read `CF-Connecting-IP`.
     - Verify SSE streams (`/api/assistant/stream`, `/api/capture/sessions/*/stream`, `/api/notifications/stream`) do not stall behind Cloudflare response buffering.

## 3. Resend Email Authentication Records (Cloudflare DNS)

In Resend -> Domains, add `ROOT_DOMAIN` (or `mail.<ROOT_DOMAIN>`) and copy the generated DNS records (DNS-only / Unproxied):

- **SPF** `TXT` record (`v=spf1 include:... ~all`)
- **DKIM** `TXT` / `CNAME` records (`resend._domainkey...`)
- **DMARC** `TXT` record (`_dmarc.<ROOT_DOMAIN>` -> `v=DMARC1; p=none; ...` during beta, tighten to `p=quarantine` post-beta).

## 4. Shared `.ROOT_DOMAIN` Cookie Risk & Controls (D-8)

- Setting `COOKIE_DOMAIN=.<ROOT_DOMAIN>` shares the `indisoftpro.session_token` cookie across sibling subdomains (`accounts` and `app`).
- **Risks & Mitigations:**
  1. Never point any untrusted third-party CNAME (marketing blog, helpdesk vendor, docs SaaS) at a subdomain of `ROOT_DOMAIN` — host third-party SaaS on a separate domain!
  2. Companion capture `/s` stays on `app.<ROOT_DOMAIN>` (`/s/[token]`) and enforces `no-store`, `Referrer-Policy: no-referrer`, and single-use bearer auth without leaking user cookies to external origins.
  3. All hosts enforce `421 Misdirected Request` (`isAllowedHost`), `HttpOnly; Secure; SameSite=Lax`, and strict CSRF `Origin` validation.
