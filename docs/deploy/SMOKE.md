# Live Deployment Smoke Checklist

Run after deploying `web`, `accounts`, and `app` to your live domain `<ROOT_DOMAIN>`.

## 1. Automated Read-Only Smoke Script

```bash
node scripts/smoke-live.mjs --root <ROOT_DOMAIN>
```

What `smoke-live.mjs` verifies (strictly read-only):

1. `GET https://www.<ROOT_DOMAIN>/api/health` -> `200`, `{ ok: true, service: "web" }`
2. `GET https://accounts.<ROOT_DOMAIN>/api/health` -> `200`, `{ ok: true, service: "accounts" }`
3. `GET https://app.<ROOT_DOMAIN>/api/health` -> `200`, `{ ok: true, service: "app" }`
4. `GET https://accounts.<ROOT_DOMAIN>/api/health/ready` -> `200`, `db: "connected"`, `migrations.count > 0`
5. `GET https://app.<ROOT_DOMAIN>/api/health/ready` -> `200`, `db: "connected"`, `migrations.count > 0`
6. `robots.txt` on `app` & `accounts` disallows `/`; `www` disallows `/` while `SITE_INDEXING=off`
7. Security headers present (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Content-Security-Policy-Report-Only`, HSTS `Strict-Transport-Security`)
8. Unauthenticated `GET https://app.<ROOT_DOMAIN>/dashboard` redirects (`307`/`302`) to `https://accounts.<ROOT_DOMAIN>/sign-in?...`

## 2. Manual Post-Deploy Checks (Owner Browser)

1. **Unknown Host Check (expects HTTP `421`):**
   ```bash
   curl -i --resolve invalid.<ROOT_DOMAIN>:443:<APP_VERCEL_IP> https://invalid.<ROOT_DOMAIN>/
   ```
2. **Invite-only enforcement:** Try OTP sign-in on `accounts.<ROOT_DOMAIN>` with a non-allowlisted test email -> must reject with invite-only error.
3. **Allowlisted beta flow:** Sign in with an allowlisted email via Email OTP (and Google OAuth), create test company, visit `https://app.<ROOT_DOMAIN>/dashboard`, verify `/capture/inbox` and `/s` camera pairing QR load, then click **Sign out** and confirm both `app` and `accounts` prompt for sign-in again.
4. **Protected cron tick check:** Verify `POST https://app.<ROOT_DOMAIN>/api/internal/jobs/tick` without auth returns `401`, and with `Authorization: Bearer $CRON_SECRET` returns `200 { ok: true }`.
