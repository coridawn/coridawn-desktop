import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./qa-target.mjs";

interface GateResult {
  gate: string;
  pass: boolean;
  detail: string;
}

function runCommandGate(
  gate: string,
  program: string,
  args: string[],
): GateResult {
  const executable =
    program === "pnpm" &&
    process.platform === "win32" &&
    process.env.npm_execpath
      ? process.env.npm_execpath
      : program;
  const started = performance.now();
  const res = spawnSync(executable, args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: "pipe",
    env: process.env,
  });
  const elapsed = ((performance.now() - started) / 1000).toFixed(1);
  if (res.status !== 0) {
    const tail = `${res.stdout ?? ""}\n${res.stderr ?? ""}`
      .trim()
      .split(/\r?\n/)
      .slice(-8)
      .join(" | ");
    return {
      gate,
      pass: false,
      detail: `FAILED (${elapsed}s): ${tail}`,
    };
  }
  return {
    gate,
    pass: true,
    detail: `PASS (${elapsed}s)`,
  };
}

function checkGitSecretHygiene(): GateResult {
  const gitignorePath = resolve(ROOT, ".gitignore");
  const gitignore = existsSync(gitignorePath)
    ? readFileSync(gitignorePath, "utf8")
    : "";
  const ignoresEnv = /\.env/.test(gitignore);

  const tracked = execFileSync("git", ["ls-files"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split(/\r?\n/)
    .filter(Boolean);
  const trackedSecrets = tracked.filter(
    (f) =>
      (/^\.env(\.|$)/.test(f) && f !== ".env.example") ||
      /\.(pem|key|p12)$/i.test(f) ||
      /service[-_]?account.*\.json$/i.test(f),
  );

  const pass = ignoresEnv && trackedSecrets.length === 0;
  return {
    gate: "Git secret & .env hygiene",
    pass,
    detail: pass
      ? "0 tracked secrets; .env ignored"
      : `ignoresEnv=${ignoresEnv}; trackedSecrets=${trackedSecrets.join(",")}`,
  };
}

function checkEnvContract(): GateResult {
  const examplePath = resolve(ROOT, ".env.example");
  if (!existsSync(examplePath)) {
    return {
      gate: ".env.example completeness",
      pass: false,
      detail: "missing .env.example",
    };
  }
  const body = readFileSync(examplePath, "utf8");
  const requiredNames = [
    "DATABASE_URL",
    "APP_URL",
    "ACCOUNTS_URL",
    "BETTER_AUTH_SECRET",
    "INDI_GSTIN_PROVIDER",
    "SANDBOX_API_KEY",
    "SANDBOX_API_SECRET",
    "SANDBOX_BASE_URL",
    "GSP_CLIENT_ID",
    "NIC_EINV_CLIENT_ID",
    "META_WHATSAPP_TOKEN",
    "BILLING_ENABLED",
    "RESEND_API_KEY",
    "QSTASH_TOKEN",
  ];
  const missing = requiredNames.filter(
    (k) => !new RegExp(`^${k}=`, "m").test(body),
  );
  return {
    gate: ".env.example completeness",
    pass: missing.length === 0,
    detail:
      missing.length === 0
        ? `${requiredNames.length}/${requiredNames.length} required env names documented`
        : `missing: ${missing.join(", ")}`,
  };
}

function checkIntegrationReadinessSummary(): GateResult {
  const optionalIntegrations = [
    {
      name: "Sandbox.co.in Statutory & GSP",
      keys: ["SANDBOX_API_KEY", "SANDBOX_API_SECRET"],
    },
    {
      name: "GSP e-Invoice/e-Way",
      keys: ["GSP_CLIENT_ID", "GSP_CLIENT_SECRET"],
    },
    { name: "GSTIN Live Sandbox", keys: ["GSP_BASE_URL"] },
    {
      name: "WhatsApp Cloud API",
      keys: ["META_WHATSAPP_TOKEN", "META_WHATSAPP_PHONE_ID"],
    },
    { name: "Resend Email", keys: ["RESEND_API_KEY"] },
    {
      name: "QStash Jobs",
      keys: ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY"],
    },
    {
      name: "Cashfree Billing",
      keys: ["CASHFREE_APP_ID", "CASHFREE_SECRET_KEY"],
    },
  ];
  const statuses = optionalIntegrations.map((i) => {
    const configured = i.keys.every((k) => Boolean(process.env[k]?.trim()));
    return `${i.name}: ${configured ? "configured" : "gated (Connect UI)"}`;
  });
  return {
    gate: "External credential adapters",
    pass: true,
    detail: statuses.join(" | "),
  };
}

async function run() {
  const results: GateResult[] = [];
  results.push(checkGitSecretHygiene());
  results.push(checkEnvContract());
  results.push(checkIntegrationReadinessSummary());
  results.push(
    runCommandGate("Database schema & RLS (db:check)", "pnpm", [
      "exec",
      "tsx",
      "scripts/db-check.ts",
    ]),
  );
  results.push(
    runCommandGate("Help & route atlas (help:verify)", "pnpm", [
      "exec",
      "tsx",
      "scripts/verify-help.ts",
    ]),
  );
  results.push(
    runCommandGate("Typecheck (pnpm typecheck)", "pnpm", ["typecheck"]),
  );
  results.push(
    runCommandGate("Lint + token rules (pnpm lint)", "pnpm", ["lint"]),
  );

  console.table(results);
  const failed = results.filter((r) => !r.pass);
  if (failed.length > 0) {
    console.error(`\nProduction readiness FAILED (${failed.length} gate(s)).`);
    process.exitCode = 1;
  } else {
    console.log("\nProduction readiness PASS (all deterministic gates green).");
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
