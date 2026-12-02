#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".turbo",
  ".git",
  ".qa",
  ".gate",
  "dist",
  "build",
  "coverage",
  "playwright-report",
  "test-results",
]);

const TARGET_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".go",
  ".xml",
  ".json",
  ".csv",
  ".md",
]);

function sha16(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

// Frozen SHA-256 hash allowlist of pre-existing synthetic test constants present
// outside Bridge v2 before Phase B0b. Do NOT add real client identifiers here;
// new fixtures must use explicit SYNTH0000A / DUMMY0000A / example.com placeholders.
const LEGACY_SYNTHETIC_GSTIN_HASHES = new Set([
  "023d8801caa53e15",
  "066c100dc83147bd",
  "07d5369fe305bf5f",
  "0fc8f7d50d5f93bf",
  "10ff9c6e85966a35",
  "13f36d544f08328e",
  "17c089a964da063b",
  "18967bc4d27d586e",
  "1be3ecfd02944fa3",
  "1cbbe7d39278cf2c",
  "20f64393f5b3cbcc",
  "238d931929f7efee",
  "25a8502a2c6e149a",
  "289489dd77eb10ed",
  "2a655e7b57ec22e1",
  "2c46d5a8f12ec6c3",
  "2e00e5139f0ee3a8",
  "3120feed2a68cf68",
  "35cd9db36f1c1d18",
  "3aa2b2eb817a8c4e",
  "417d9a71a43f91b7",
  "42e2f233ec5fab06",
  "443f96d8eec9817d",
  "449aa491fba6853a",
  "45b2576b4c4edfb2",
  "4669e91f122791de",
  "4ab4718e8d4179d3",
  "4d9e0037709b13d1",
  "4f5ed3aa1bf6c7f6",
  "500150e432c26f2f",
  "53e903d48ed37cae",
  "5b44cbf83197c00f",
  "5c03aa39437f7db0",
  "5e66eb262a0e5e1f",
  "5f7b95f409916bd4",
  "62572ba5407eecfd",
  "62742f91c6c3e2e4",
  "63dc58fc02985d87",
  "65b6c1ff46b7d42c",
  "69c6043f485455c8",
  "6d3b9dd7a6db01c3",
  "73d652b5aeaafb84",
  "746da39c88fa4643",
  "7c7f02df1ef67b26",
  "7dbfb6f7d1b86483",
  "7fb2b44457780f81",
  "83275a3c1c2b92e7",
  "84a7628d7bf612e9",
  "88bfa02db658bf68",
  "8b9a399878e9bc3a",
  "8cf3d968311ec93d",
  "8e239b71f69cbfac",
  "8e5f95f988aa45a5",
  "9082b7137b11c0c5",
  "94ff5af76667fa8c",
  "994dc2c34e73cad5",
  "9966ce18f0c5ca44",
  "a1daea0335236e00",
  "a5ad35db0c432625",
  "a61d7f8b56420430",
  "ab3efb237e3d77ae",
  "add7485706c0b4cb",
  "af00d75b0d742525",
  "b10aa5829fb4e9fc",
  "b851fa632d3c3755",
  "ba9553e56d57380f",
  "bac2919d71475255",
  "be67164720d9c8e9",
  "c0c12fc301d5a847",
  "c29206128a1d78dd",
  "c5948084759567bd",
  "c600b0f773d2846a",
  "c7aa1cf497305941",
  "cbfa718e3b70c748",
  "ce0ff0c1c838dc4d",
  "cea9f655ab7cbcf2",
  "d034fcdf98a47c32",
  "d166f9efad909e13",
  "d356340928378f9f",
  "d7553f3b3455ebe3",
  "da565ff561f61233",
  "db60c4821bee205b",
  "df27191e4e9cec94",
  "e156d03156f7d7ea",
  "e382962f096fb48e",
  "e524ab43dbee0392",
  "e681743a3da81ae5",
  "e7099632103b1f61",
  "eafe9ab968304fe0",
  "eb46fbcd57be160d",
  "ef0969ae61feb588",
  "fb63f383f5e0c21c",
]);

const LEGACY_SYNTHETIC_PAN_HASHES = new Set([
  "0a0c2faf3c1feba9",
  "0b74d9954f65d5fe",
  "116f0ea3baba3bf2",
  "139f501312daace9",
  "181d02afb5f9d72b",
  "18946d0cf93bd453",
  "20b9bc9a96f1c969",
  "2370793df48cf0b4",
  "27e8d6df3dc3b42a",
  "2b99408653830e2a",
  "2f40fc08820f0c57",
  "344f1a06233540a5",
  "3cfb7c7c42cee051",
  "4d83e5e5e7ca249c",
  "5088f274aa1f7d13",
  "52104aacf60bfcb0",
  "580a74e0927d3d85",
  "58a987b901649a7c",
  "5bf961fa40445e98",
  "5e8c3fa7f4283766",
  "62080a5e9a3d8d59",
  "6442fd73a940c118",
  "6bd30dd911203837",
  "6ed5bb6729bf3105",
  "70e73da29c2e5d52",
  "772b8d9a6ec1ea1b",
  "7d36c6b52e90137d",
  "8e858c6e7dfec472",
  "90f8acb3ca021e5d",
  "915f8919b82a56e8",
  "a5f32d1230f2703a",
  "b21342c594f9890d",
  "b2c99736b59d3733",
  "b582d065e1cd563c",
  "b63b81eb26b8c4e3",
  "b70af582be6c4b57",
  "b8120c2c9566e0c7",
  "bdec495a00a86ffd",
  "c3b8e93fb87e1b1e",
  "ca9d596d96a6210e",
  "d3be2a9174397e6e",
  "d91f644be9793548",
  "dd29252d0a1a52be",
  "e092f3ecbd3682e4",
  "e209dc936bc74258",
  "e2e89d1fb6c440f9",
  "f14841f81708e95f",
  "f481c9779630f3dc",
  "fa5a28c92fc9133a",
  "fc97f0cd4a5f2f42",
]);

const REAL_COMPANY_NAME_RE =
  /\b(?:nav\s*bharat(?:\s+trading(?:\s+corporation)?)?|nbt\s*group|2k\s*design)\b/gi;

// Frozen list of historical pre-B0b docs & non-bridge legacy tests already on main.
const ALLOWLISTED_NAME_FILES = new Set([
  "docs/bridge-v2/RECON.md",
  "docs/bridge-v2/BRIDGE_V2_PLAN.md",
  "docs/bridge-v2/ROADMAP.md",
  "docs/bridge-v2/OPEN_QUESTIONS.md",
  "docs/bridge-v2/QUICKFIX_PLAN.md",
  "docs/bridge-v2/COPILOT_LEARNING_PLAN.md",
  "docs/import-tally.md",
  "docs/STATE.md",
  "apps/app/e2e/qa/erp-bridge-upload-live.spec.ts",
  "packages/kernel/src/__tests__/tally-json.test.ts",
  "packages/importers/src/__tests__/wave4-universal-importer.test.ts",
  "packages/services/src/__tests__/tally-mock-import.test.ts",
]);

const GSTIN_RE = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/g;
const PAN_RE = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
const PHONE_RE =
  /(?:\+91[\s-]?|<PHONE>|<LEDGERMOBILE>|<MOBILE>)([6-9]\d{9})\b/gi;

const SAFE_EMAIL_DOMAIN_RE =
  /(?:^|\.)(?:example\.com|example\.in|example\.org|example\.net|example\.test|example|test\.local|localhost|coridawn\.com|indisoftpro\.in|indisoftpro\.com|users\.noreply\.github\.com)$/i;
const SAFE_PHONE_NUMBERS = new Set([
  "9000000000",
  "9999900000",
  "9876543210",
  "9123456789",
]);

const BASE36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function isValidGstinChecksum(gstin) {
  if (gstin.length !== 15) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const val = BASE36.indexOf(gstin[i]);
    if (val < 0) return false;
    const weight = i % 2 === 0 ? 1 : 2;
    const prod = val * weight;
    sum += Math.floor(prod / 36) + (prod % 36);
  }
  const checkIdx = (36 - (sum % 36)) % 36;
  return gstin[14] === BASE36[checkIdx];
}

function isSyntheticPlaceholder(token) {
  return /^(?:[0-9]{2})?(?:SYNTH|DUMMY|AAAAA)0000[A-Z]/.test(token);
}

function isBridgeScopedFile(norm) {
  return (
    norm.startsWith("apps/tally-bridge/") ||
    norm.startsWith("docs/bridge-v2/") ||
    /(?:^|\/)bridge[^/]*\.(?:test|spec)\.[jt]sx?$/.test(norm) ||
    norm.endsWith(".xml")
  );
}

function isTargetScanFile(relPath) {
  const norm = relPath.replaceAll("\\", "/");
  if (norm.startsWith("apps/tally-bridge/")) return true;
  if (norm.startsWith("docs/bridge-v2/")) return true;
  if (
    /(?:^|\/)(?:__tests__|fixtures|e2e|testdata|seeds|seed)\//.test(norm) ||
    /\.(?:test|spec)\.[jt]sx?$/.test(norm) ||
    norm.endsWith(".xml")
  ) {
    return true;
  }
  return false;
}

export function scanContentForPrivacyViolations(relPath, content) {
  const norm = relPath.replaceAll("\\", "/");
  const violations = [];

  if (norm.endsWith(".900")) {
    violations.push({ file: norm, kind: "RAW_TALLY_900_FILE", match: norm });
  }

  if (!ALLOWLISTED_NAME_FILES.has(norm)) {
    for (const m of content.matchAll(REAL_COMPANY_NAME_RE)) {
      violations.push({
        file: norm,
        kind: "REAL_COMPANY_NAME",
        match: m[0],
      });
    }
  }

  const isLegacyFile =
    !isBridgeScopedFile(norm) &&
    norm !== "packages/config/__tests__/check-privacy.test.mjs";

  for (const m of content.matchAll(GSTIN_RE)) {
    const gstin = m[1];
    if (isSyntheticPlaceholder(gstin)) continue;
    if (isLegacyFile && LEGACY_SYNTHETIC_GSTIN_HASHES.has(sha16(gstin)))
      continue;
    if (isValidGstinChecksum(gstin) || !isSyntheticPlaceholder(gstin)) {
      violations.push({
        file: norm,
        kind: "UNAPPROVED_GSTIN",
        match: gstin,
      });
    }
  }

  for (const m of content.matchAll(PAN_RE)) {
    const pan = m[1];
    if (isSyntheticPlaceholder(pan)) continue;
    if (isLegacyFile && LEGACY_SYNTHETIC_PAN_HASHES.has(sha16(pan))) continue;
    const start = m.index ?? 0;
    const surrounding = content.slice(Math.max(0, start - 2), start + 13);
    if (isSyntheticPlaceholder(surrounding)) continue;
    if (isLegacyFile && LEGACY_SYNTHETIC_GSTIN_HASHES.has(sha16(surrounding)))
      continue;
    violations.push({
      file: norm,
      kind: "UNAPPROVED_PAN",
      match: pan,
    });
  }

  if (isBridgeScopedFile(norm)) {
    for (const m of content.matchAll(EMAIL_RE)) {
      const domain = m[1].toLowerCase();
      if (SAFE_EMAIL_DOMAIN_RE.test(domain)) continue;
      violations.push({
        file: norm,
        kind: "UNAPPROVED_EMAIL",
        match: domain,
      });
    }
    for (const m of content.matchAll(PHONE_RE)) {
      const digits = m[1];
      if (SAFE_PHONE_NUMBERS.has(digits) || digits.endsWith("0000")) continue;
      violations.push({
        file: norm,
        kind: "UNAPPROVED_PHONE",
        match: digits,
      });
    }
  }

  return violations;
}

function walk(dir, results = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full, results);
      continue;
    }
    const rel = relative(ROOT, full);
    if (entry.endsWith(".900")) {
      results.push({ full, rel, binaryOnly: true });
      continue;
    }
    const dot = entry.lastIndexOf(".");
    if (dot < 0) continue;
    const ext = entry.slice(dot);
    if (!TARGET_EXTENSIONS.has(ext)) continue;
    if (isTargetScanFile(rel)) {
      results.push({ full, rel, binaryOnly: false });
    }
  }
  return results;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const files = [
    ...walk(resolve(ROOT, "apps")),
    ...walk(resolve(ROOT, "packages")),
    ...walk(resolve(ROOT, "docs")),
  ];
  const allViolations = [];
  for (const { full, rel, binaryOnly } of files) {
    if (binaryOnly) {
      allViolations.push({
        file: rel.replaceAll("\\", "/"),
        kind: "RAW_TALLY_900_FILE",
        match: rel,
      });
      continue;
    }
    const content = readFileSync(full, "utf8");
    allViolations.push(...scanContentForPrivacyViolations(rel, content));
  }

  if (allViolations.length > 0) {
    console.error(
      `check-privacy: FAILED (${allViolations.length} violation(s) across ${files.length} files):`,
    );
    for (const v of allViolations.slice(0, 30)) {
      console.error(`  - ${v.file}: ${v.kind} (${v.match.slice(0, 4)}***)`);
    }
    process.exit(1);
  }
  console.log(
    `check-privacy: OK (${files.length} files scanned, 0 violations)`,
  );
}
