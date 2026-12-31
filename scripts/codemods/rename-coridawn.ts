import fs from "node:fs";
import path from "node:path";

type CategoryBReason =
  | "B1_MIGRATIONS_AND_DB"
  | "B2_ENV_VARS"
  | "B3_STORAGE_AND_COOKIES"
  | "B4_CRYPTO_PROTOCOL_PAIRING_JWT"
  | "B5_THIRD_PARTY_AND_DOMAINS"
  | "B6_GIT_REMOTES";

interface MatchHit {
  file: string;
  line: number;
  column: number;
  matchedText: string;
  lineText: string;
  category: "A" | "B";
  aKind?: string;
  bReason?: CategoryBReason;
  migrationPlan?: string;
  replacement?: string;
}

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  ".turbo",
  "coverage",
  "out",
  "playwright-report",
  "test-results",
]);
const BINARY_EXT_RE =
  /\.(?:exe|dll|png|jpg|jpeg|gif|webp|ico|woff2?|ttf|eot|otf|pdf|zip|gz|tar|db|sqlite|bin)$/i;
const SKIP_FILES = new Set([
  "pnpm-lock.yaml",
  "docs/audit/rename-inventory.md",
  "docs/audit/RENAME-DEFERRED.md",
  "scripts/codemods/rename-coridawn.ts",
  "docs/DECISIONS.md",
]);

const TARGET_RE = /indi-?soft(?:pro)?/gi;

function toRepoRel(absPath: string): string {
  return path.relative(REPO_ROOT, absPath).replaceAll("\\", "/");
}

function collectFiles(dirAbs: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".next")) continue;
    const full = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full));
    } else if (entry.isFile()) {
      if (BINARY_EXT_RE.test(entry.name)) continue;
      const rel = toRepoRel(full);
      if (SKIP_FILES.has(rel)) continue;
      out.push(full);
    }
  }
  return out;
}

function isSurroundingIdentifierUpperEnv(
  line: string,
  idx: number,
  len: number,
): boolean {
  const before = line.slice(0, idx);
  const after = line.slice(idx + len);
  const tokenStartMatch = /[A-Z0-9_]*$/.exec(before);
  const tokenEndMatch = /^[A-Z0-9_]*/.exec(after);
  const fullToken = `${tokenStartMatch?.[0] ?? ""}${line.slice(idx, idx + len)}${tokenEndMatch?.[0] ?? ""}`;
  return /^[A-Z][A-Z0-9_]+$/.test(fullToken) && fullToken.includes("_");
}

function getSurroundingToken(line: string, idx: number, len: number): string {
  let s = idx;
  while (s > 0 && /[A-Za-z0-9_./:@\\-]/.test(line[s - 1]!)) s -= 1;
  let e = idx + len;
  while (e < line.length && /[A-Za-z0-9_./:@\\-]/.test(line[e]!)) e += 1;
  return line.slice(s, e).replace(/[.:-]+$/, "");
}

function computeCaseReplacement(matchedText: string): string {
  if (matchedText === matchedText.toUpperCase()) return "CORIDAWN";
  if (matchedText === matchedText.toLowerCase()) return "coridawn";
  if (/^[A-Z]/.test(matchedText)) return "Coridawn";
  return "coridawn";
}

function classifyMatch(
  relPath: string,
  line: string,
  idx: number,
  matchedText: string,
): {
  category: "A" | "B";
  aKind?: string;
  bReason?: CategoryBReason;
  migrationPlan?: string;
  replacement?: string;
} {
  const lowerRel = relPath.toLowerCase();
  const lowerLine = line.toLowerCase();
  const token = getSurroundingToken(line, idx, matchedText.length);
  const lowerToken = token.toLowerCase();

  // Historical migration files and QA evidence snapshots stay immutable (Category B1)
  if (
    lowerRel.startsWith("packages/db/drizzle/") ||
    lowerRel.startsWith("packages/db/migrations/") ||
    lowerRel.startsWith("docs/qa/evidence/")
  ) {
    return {
      category: "B",
      bReason: "B1_MIGRATIONS_AND_DB",
      migrationPlan:
        "Keep historical SQL migrations and evidence snapshots immutable; apply additive migration if renaming DB objects.",
    };
  }

  // Explicit Category A: scoped npm package names/imports & turbo filters (@indisoftpro/*)
  if (
    lowerToken.includes("@indisoftpro/") ||
    lowerToken === "@indisoftpro" ||
    /^"@indisoftpro/.test(lowerToken) ||
    /^'@indisoftpro/.test(lowerToken)
  ) {
    return {
      category: "A",
      aKind: "package-scope-or-import",
      replacement: computeCaseReplacement(matchedText),
    };
  }

  // Explicit Category A: ESLint plugin namespace & rule ids
  if (
    /^indisoftpro\/[a-z0-9-]+$/.test(lowerToken) ||
    lowerToken.includes("indisoftpro/no-") ||
    lowerToken.includes("indisoftproplugin") ||
    (lowerRel.includes("eslint") &&
      /"indisoftpro"|indisoftpro:\s*\{/.test(line))
  ) {
    return {
      category: "A",
      aKind: "eslint-plugin-or-rule",
      replacement: computeCaseReplacement(matchedText),
    };
  }

  // Explicit Category A: Go module path inside apps/tally-bridge
  if (
    lowerToken.includes("github.com/indisoftpro/tally-bridge") &&
    lowerRel.startsWith("apps/tally-bridge/")
  ) {
    return {
      category: "A",
      aKind: "go-module-path",
      replacement: computeCaseReplacement(matchedText),
    };
  }

  // Explicit Category A: root & package.json "name": "indisoftpro" or description
  if (
    lowerRel === "package.json" &&
    (lowerLine.includes('"name"') || lowerLine.includes('"description"'))
  ) {
    return {
      category: "A",
      aKind: "package-manifest",
      replacement: computeCaseReplacement(matchedText),
    };
  }

  // B1: Postgres roles, DB names, connection strings, docker-compose DB credentials
  if (
    lowerRel === "docker-compose.yml" ||
    lowerToken.includes("indisoftpro_app") ||
    lowerToken.includes("indisoftpro_test") ||
    /\.sql$/i.test(lowerToken) ||
    /postgres(?:ql)?:\/\/[^\s"'`]*indisoftpro/i.test(line) ||
    /\b(?:set\s+(?:local\s+)?role|grant\s+.*\s+to|alter\s+role|create\s+role|pg_roles|rolname)\b/i.test(
      line,
    ) ||
    /\/\/\s*superuser\s*\(indisoftpro\)/i.test(line)
  ) {
    return {
      category: "B",
      bReason: "B1_MIGRATIONS_AND_DB",
      migrationPlan:
        "Preserve existing Postgres role/DB/test DSN identifiers until coordinated DB role & DSN cutover.",
    };
  }

  // B2: Environment variable names & .env key assignments
  if (
    isSurroundingIdentifierUpperEnv(line, idx, matchedText.length) ||
    (lowerRel.startsWith(".env") && /^[A-Z0-9_]+=/.test(line.trim())) ||
    /process\.env\.indisoftpro/i.test(lowerToken)
  ) {
    return {
      category: "B",
      bReason: "B2_ENV_VARS",
      migrationPlan:
        "Keep existing env var names and Vercel/local .env assignments until dual-read deprecation rollout.",
    };
  }

  // B3: Cookies, localStorage, sessionStorage, IndexedDB, service-worker cache, CustomEvent, globalThis keys
  if (
    lowerToken.includes("session_token") ||
    lowerToken.includes("session-token") ||
    lowerToken.includes("__indisoftpro") ||
    lowerToken.startsWith("indisoftpro:") ||
    lowerToken.startsWith("indisoftpro_") ||
    lowerToken.startsWith("indisoftpro.") ||
    /indisoftpro-capture-(?:sw|queue)/i.test(lowerToken) ||
    (/cookieprefix|cookie_prefix|localstorage|sessionstorage|indexeddb|symbol\.for\(/i.test(
      line,
    ) &&
      !lowerRel.endsWith(".md"))
  ) {
    return {
      category: "B",
      bReason: "B3_STORAGE_AND_COOKIES",
      migrationPlan:
        "Keep browser storage, cookie prefix, IndexedDB, CustomEvent, and runtime global keys stable (or add dual-read migration).",
    };
  }

  // B4: Cryptographic domain separation, vault fallback keys, DNS TXT prefix, export schema id,
  //     Tally-bridge wire-protocol/XML report & collection names, tray class, TOTP issuer, HTTP User-Agent
  if (
    /dpapientropy|indisoftpro-bridge-v2|indisoftpro-default-secure-vault-key|indisoftpro-local-dev-.*secret|indisoftpro-verify|_indisoftpro\.|indisoftpro-dpdp-export|catalog_meta_signature|indisoftpro:company:/i.test(
      line,
    ) ||
    lowerToken.includes("indisoftpro-tally-bridge/") ||
    lowerToken.includes("indisoftpro-accounting/") ||
    lowerToken.includes("indisoftproledgersinc") ||
    lowerToken.includes("indisoftprostockitemsinc") ||
    lowerToken.includes("indisoftprobridgetrayclass") ||
    /\bconst\s+issuer\s*=/.test(lowerLine) ||
    (lowerRel.startsWith("apps/tally-bridge/") &&
      /(?:report:\s*"indisoftpro|vouchercollectionname\s*=\s*"indisoftpro)/i.test(
        line,
      ))
  ) {
    return {
      category: "B",
      bReason: "B4_CRYPTO_PROTOCOL_PAIRING_JWT",
      migrationPlan:
        "Freeze crypto secrets/DPAPI entropy, DNS TXT prefix, Tally XML report/collection identifiers, User-Agent, and TOTP issuer.",
    };
  }

  // B6: Git remote URLs (excluding Go module path inside apps/tally-bridge)
  if (/git@github\.com:|https:\/\/github\.com\/indisoftpro\//i.test(line)) {
    return {
      category: "B",
      bReason: "B6_GIT_REMOTES",
      migrationPlan:
        "Update repository remote URLs only when GitHub org/repo slug is renamed.",
    };
  }

  // B5: Third-party IDs (GCP Vertex project `indisoftpro-erp`, Vercel project slugs, QA label, domains/emails, legacy root path)
  if (
    lowerToken.includes("indisoftpro-erp") ||
    lowerToken.includes("com.indisoftpro.") ||
    /indisoftpro-(?:web|accounts|app|pr-)\b/i.test(lowerToken) ||
    /\b[a-z0-9.-]*indisoftpro\.(?:com|in|app|co|io|dev|org|example|test|localhost)\b/i.test(
      lowerToken,
    ) ||
    line.includes('"D:/indisoftpro"') ||
    line.includes("D:\\indisoftpro")
  ) {
    return {
      category: "B",
      bReason: "B5_THIRD_PARTY_AND_DOMAINS",
      migrationPlan:
        "Preserve GCP/Vercel project IDs, domains, email domains, and legacy local-root references until infra/DNS cutover.",
    };
  }

  // Remaining hits -> Category A
  let aKind = "code-comment-or-identifier";
  if (lowerRel.endsWith("package.json")) aKind = "package-manifest";
  else if (lowerRel.endsWith(".md") || lowerRel.endsWith(".txt"))
    aKind = "documentation";
  else if (lowerRel.includes("eslint")) aKind = "eslint-config";
  else if (lowerRel.startsWith("apps/tally-bridge/")) aKind = "go-code-or-ui";
  else if (
    lowerRel.includes("email") ||
    lowerRel.includes("pdf") ||
    lowerRel.includes("seed") ||
    lowerRel.includes("onboarding") ||
    lowerRel.includes("billing") ||
    lowerRel.includes("security-service") ||
    lowerRel.includes("ai")
  ) {
    aKind = "ui-email-pdf-seed";
  }

  return {
    category: "A",
    aKind,
    replacement: computeCaseReplacement(matchedText),
  };
}

function scanAndOptionallyApply(apply: boolean): void {
  const files = collectFiles(REPO_ROOT);
  const hitsA: MatchHit[] = [];
  const hitsB: MatchHit[] = [];
  let modifiedFiles = 0;

  for (const absPath of files) {
    const rel = toRepoRel(absPath);
    const original = fs.readFileSync(absPath, "utf8");
    if (!TARGET_RE.test(original)) continue;
    TARGET_RE.lastIndex = 0;

    const eol = original.includes("\r\n") ? "\r\n" : "\n";
    const lines = original.split(/\r?\n/);
    let fileChanged = false;

    const updatedLines = lines.map((line, lineIdx) => {
      TARGET_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      let rebuilt = "";
      let cursor = 0;

      while ((match = TARGET_RE.exec(line)) !== null) {
        const matchedText = match[0];
        const col = match.index + 1;
        const cls = classifyMatch(rel, line, match.index, matchedText);

        const hit: MatchHit = {
          file: rel,
          line: lineIdx + 1,
          column: col,
          matchedText,
          lineText: line.trim().slice(0, 140),
          category: cls.category,
          aKind: cls.aKind,
          bReason: cls.bReason,
          migrationPlan: cls.migrationPlan,
          replacement: cls.replacement,
        };

        if (cls.category === "A") {
          hitsA.push(hit);
          if (apply && cls.replacement) {
            rebuilt += line.slice(cursor, match.index) + cls.replacement;
            cursor = match.index + matchedText.length;
            fileChanged = true;
          }
        } else {
          hitsB.push(hit);
        }
      }

      if (apply && cursor > 0) {
        rebuilt += line.slice(cursor);
        return rebuilt;
      }
      return line;
    });

    if (apply && fileChanged) {
      fs.writeFileSync(absPath, updatedLines.join(eol), "utf8");
      modifiedFiles += 1;
    }
  }

  writeReports(files.length, hitsA, hitsB);
  console.log(
    `[rename-coridawn:${apply ? "apply" : "inventory"}] Scanned ${String(files.length)} files | Category A=${String(hitsA.length)} hits (${String(new Set(hitsA.map((h) => h.file)).size)} files) | Category B=${String(hitsB.length)} hits (${String(new Set(hitsB.map((h) => h.file)).size)} files)${apply ? ` | Modified files=${String(modifiedFiles)}` : ""}`,
  );
}

function writeReports(
  scannedFiles: number,
  hitsA: MatchHit[],
  hitsB: MatchHit[],
): void {
  const auditDir = path.join(REPO_ROOT, "docs/audit");
  fs.mkdirSync(auditDir, { recursive: true });

  const aByKind = new Map<string, number>();
  const aByFile = new Map<string, number>();
  for (const h of hitsA) {
    const k = h.aKind ?? "other";
    aByKind.set(k, (aByKind.get(k) ?? 0) + 1);
    aByFile.set(h.file, (aByFile.get(h.file) ?? 0) + 1);
  }

  const bByReason = new Map<CategoryBReason, number>();
  for (const h of hitsB) {
    const r = h.bReason!;
    bByReason.set(r, (bByReason.get(r) ?? 0) + 1);
  }

  const invLines: string[] = [
    "# Coridawn Rename Inventory (`scripts/codemods/rename-coridawn.ts`)",
    "",
    `- **Scanned files:** ${String(scannedFiles)}`,
    `- **Category A (RENAME) hits:** ${String(hitsA.length)} across ${String(aByFile.size)} files`,
    `- **Category B (DEFERRED — DO NOT CHANGE) hits:** ${String(hitsB.length)} across ${String(new Set(hitsB.map((h) => h.file)).size)} files`,
    "",
    "## Category A Breakdown",
    "",
    "| Kind | Hit Count |",
    "| --- | ---: |",
    ...[...aByKind.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([kind, count]) => `| \`${kind}\` | ${String(count)} |`),
    "",
    "### Category A Non-Import Samples (`file:line`)",
    "",
    ...hitsA
      .filter((h) => h.aKind !== "package-scope-or-import")
      .slice(0, 120)
      .map(
        (h) =>
          `- [${h.aKind}] \`${h.file}:${String(h.line)}\`: \`${h.lineText.replaceAll("`", "'")}\``,
      ),
    "",
    "### Category A Top 30 Files by Hit Count",
    "",
    "| File | Hits |",
    "| --- | ---: |",
    ...[...aByFile.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([file, count]) => `| \`${file}\` | ${String(count)} |`),
    "",
    "## Category B Summary (See [RENAME-DEFERRED.md](./RENAME-DEFERRED.md) for all line entries)",
    "",
    "| Reason | Hit Count |",
    "| --- | ---: |",
    ...[...bByReason.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count]) => `| \`${reason}\` | ${String(count)} |`),
    "",
  ];

  fs.writeFileSync(
    path.join(auditDir, "rename-inventory.md"),
    `${invLines.join("\n")}\n`,
    "utf8",
  );

  const defLines: string[] = [
    "# Coridawn Rename — Deferred / Do Not Change (`Category B`)",
    "",
    "Identifiers intentionally preserved in `R1` to avoid breaking migrations, DB roles, env vars, browser sessions, crypto/wire protocols, or DNS/vendor integrations.",
    "",
    `- **Total deferred hits:** ${String(hitsB.length)} across ${String(new Set(hitsB.map((h) => h.file)).size)} files`,
    "",
    "## Exact Deferred Entries (`file:line` + Migration Plan)",
    "",
    "| Reason | Location | Line Excerpt | Migration Plan |",
    "| --- | --- | --- | --- |",
    ...hitsB.map((h) => {
      const safeExcerpt = h.lineText
        .replaceAll("|", "\\|")
        .replaceAll("`", "'");
      return `| \`${h.bReason}\` | \`${h.file}:${String(h.line)}\` | \`${safeExcerpt}\` | ${h.migrationPlan} |`;
    }),
    "",
  ];

  fs.writeFileSync(
    path.join(auditDir, "RENAME-DEFERRED.md"),
    `${defLines.join("\n")}\n`,
    "utf8",
  );
}

const args = new Set(process.argv.slice(2));
if (args.has("--apply")) {
  scanAndOptionallyApply(true);
} else {
  scanAndOptionallyApply(false);
}
