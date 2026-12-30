# Coridawn Desktop Bridge — Local UAT Guide (Windows PowerShell)

Use this step-by-step guide to test the **Coridawn Desktop Bridge** on your Windows PC before merging to `main`.
During R1 UAT, the connector runs **read-only** against TallyPrime on port `9000` (`Export` XML only — no Tally entries are modified).

---

## Step 1: Open PowerShell in the Repository Folder

1. Press `Win + X`, choose **Terminal** or **PowerShell**.
2. Move to the repository root:

```powershell
cd D:\coridawn\coridawn-desktop
```

## Step 2: Start Local QA Postgres & Apply All Migrations

Start the isolated local QA Docker Postgres database and apply every Drizzle + lane migration cleanly:

```powershell
pnpm qa:up
$s = (node -e "import('./scripts/qa-target.mjs').then(m => console.log(JSON.stringify(m.readQaSettings())))") | ConvertFrom-Json
$env:DATABASE_URL = $s.databaseUrl
$env:QA_MODE = "1"
$env:QA_PORT = "$($s.port)"
$env:QA_SESSION_SECRET = $s.sessionSecret
$env:BETTER_AUTH_SECRET = $s.betterAuthSecret
pnpm db:migrate
```

_(Wait until you see `lane_migration` / reference seeding finish without errors.)_

## Step 3: Start the Local Web Apps (`localhost:3000` & `localhost:3001`)

Keep that PowerShell window open and set the local dev URLs, then launch both Next.js dev servers:

```powershell
$env:APP_URL = "http://localhost:3000"
$env:ACCOUNTS_URL = "http://localhost:3001"
$env:NEXT_PUBLIC_APP_URL = "http://localhost:3000"
$env:NEXT_PUBLIC_ACCOUNTS_URL = "http://localhost:3001"
$env:BRIDGE_V2_ENABLED = "true"
$env:BRIDGE_WRITEBACK_ENABLED = "false"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd D:\coridawn\coridawn-desktop; `$env:DATABASE_URL='$($s.databaseUrl)'; `$env:QA_MODE='1'; `$env:QA_PORT='$($s.port)'; `$env:QA_SESSION_SECRET='$($s.sessionSecret)'; `$env:BETTER_AUTH_SECRET='$($s.betterAuthSecret)'; `$env:APP_URL='http://localhost:3000'; `$env:ACCOUNTS_URL='http://localhost:3001'; `$env:NEXT_PUBLIC_APP_URL='http://localhost:3000'; `$env:NEXT_PUBLIC_ACCOUNTS_URL='http://localhost:3001'; `$env:BRIDGE_V2_ENABLED='true'; pnpm --filter @coridawn/accounts dev"
pnpm --filter @coridawn/app dev
```

_(Wait until `http://localhost:3000` and `http://localhost:3001` show `Ready`.)_

## Step 4: Create a Test User & Throwaway Company

1. Open your browser to `http://localhost:3001/sign-in` and sign up with any throwaway test email (for example `uat-bridge@example.test`) or email/OTP flow shown in local dev terminal logs.
2. Complete the onboarding wizard at `http://localhost:3001/onboarding` using **Start fresh** and a clearly named throwaway company (for example `UAT Throwaway Books Pvt Ltd`).
3. After landing in `http://localhost:3000`, open **Settings > Desktop Bridge** (`http://localhost:3000/settings/bridge`).
4. Click **Pair device** and leave the 8-character pairing code (for example `JD57-TGAJ`) visible on screen.

## Step 5: Open TallyPrime (Read-Only Port 9000)

1. Open TallyPrime on the same PC and open the company you want to test (read-only).
2. Press **F1 (Help) > Settings > Connectivity**, set **TallyPrime acts as** = `Both` (or `Server`), Port = `9000`, and save/restart if asked.

## Step 6: Build & Launch the Desktop Connector (`--dev`)

In a new PowerShell window:

```powershell
cd D:\coridawn\coridawn-desktop\apps\tally-bridge
$env:CGO_ENABLED = "0"
go build -o tally-bridge.exe .
.\tally-bridge.exe --dev
```

What happens:

- Passing `--dev` automatically defaults the connector to `http://localhost:3000` (shows a **Local Dev Mode** badge), while standard release runs without `--dev` remain locked to `https://app.coridawn.com`.
- A wide Coridawn desktop window (`860x620`) opens and **auto-detects TallyPrime every 3 seconds** (no manual Check click needed), while registering `coridawn-bridge://` 1-click links for this Windows user.

## Step 7: Pair (1-Click or Code), Sync, Approve & Test Undo

1. In the Desktop Connector window, verify **TallyPrime is connected and ready** turns green automatically.
2. In `http://localhost:3000/settings/bridge`, click **Pair device** and click **Open Desktop Connector (1-click connect)** — OR copy/paste the 8-character code (`JD57-TGAJ`) into the connector and click **Connect This Computer**.
3. Click **Sync Now** and watch the live stepper (`Connecting` → `Reading Masters` → `Reading Vouchers` → `Approval Inbox` → `Done`).
4. Click **Open Approval Inbox** (or refresh `http://localhost:3000/settings/bridge`).
5. Inspect the staged batch, apply any suggested inline fix if prompted, click **Approve & Post**, and verify your entries in Reports / Chart of Accounts.
6. Return to `http://localhost:3000/settings/bridge` and test **Undo** on the posted batch to verify atomic reversal and restored balances.

_(Clean up after testing: `Remove-Item D:\coridawn\coridawn-desktop\apps\tally-bridge\tally-bridge.exe` so no binary stays in the working tree.)_

---

## Troubleshooting: Top 5 Failures & Fixes

1. **"custom server URLs require --dev" or Server URL box is missing:**
   - Cause: `tally-bridge.exe` was launched without `--dev`.
   - Fix: Close the agent (`Quit Agent`) and start it with `.\tally-bridge.exe --dev`.
2. **"Start TallyPrime on port 9000 to connect" even though Tally is open:**
   - Cause: Tally's XML Client/Server listener is off or using another port.
   - Fix: In TallyPrime, press **F1 > Settings > Connectivity**, set **TallyPrime acts as** = `Both`, Port = `9000`, accept, and click **Check** in the connector.
3. **"Pairing code expired or invalid":**
   - Cause: The 8-character code is single-use and short-lived (10 minutes).
   - Fix: Click **Pair device** again in `http://localhost:3000/settings/bridge` for a fresh code.
4. **"Failed to acquire database / Unauthorized" when opening `localhost:3000`:**
   - Cause: `BETTER_AUTH_SECRET`, `QA_SESSION_SECRET`, or `DATABASE_URL` wasn't passed to both `apps/accounts` and `apps/app`.
   - Fix: Re-run Step 3 so both apps share the exact `qa-target.mjs` environment variables and `pnpm qa:up` container is running.
5. **Connector window did not pop up after closing or double-clicking again:**
   - Cause: An existing background instance already holds the single-instance lock or Windows Edge App window was closed while the tray agent kept running.
   - Fix: Double-click `tally-bridge.exe` again (it automatically focuses/re-opens the active UI window) or stop lingering `tally-bridge` processes in Task Manager / PowerShell (`Stop-Process -Name tally-bridge -Force`).
