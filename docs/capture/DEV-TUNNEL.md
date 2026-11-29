# Local HTTPS Tunnel for Phone Companion Camera Testing

Browsers require a secure origin (`https://`) for `navigator.mediaDevices.getUserMedia` on non-localhost devices such as a physical phone on LAN.

## Option A — Cloudflare Tunnel (zero account / zero secrets)

```bash
# Start apps/app locally on :3000
pnpm --filter @indisoftpro/app dev

# In a second terminal, expose :3000 over ephemeral HTTPS
cloudflared tunnel --url http://localhost:3000
```

Set `NEXT_PUBLIC_APP_URL` and `APP_URL` in your local `.env` (never commit `.env`) to the printed `https://<random>.trycloudflare.com` URL so desktop QR codes point directly to the tunnel.

## Option B — ngrok

```bash
ngrok http 3000
```

> Never commit tunnel URLs, tokens, or `.env` files to the repository.
