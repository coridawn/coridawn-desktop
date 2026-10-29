const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const ROOT = "D:/indisoftpro";
const PNPM_DIR = path.join(ROOT, "node_modules/.pnpm");

const WORKSPACE_MAP = {
  "@indisoftpro/db": path.join(ROOT, "packages/db/src/index.ts"),
  "@indisoftpro/tax": path.join(ROOT, "packages/tax/src/index.ts"),
  "@indisoftpro/kernel": path.join(ROOT, "packages/kernel/src/index.ts"),
  "@indisoftpro/config": path.join(ROOT, "packages/config/src/index.ts"),
  "@indisoftpro/auth": path.join(ROOT, "packages/auth/src/index.ts"),
  "@indisoftpro/i18n": path.join(ROOT, "packages/i18n/src/index.ts"),
  "@indisoftpro/identicon": path.join(ROOT, "packages/identicon/src/index.ts"),
};

const packageCache = new Map();

function findPnpmPackage(pkgName) {
  if (packageCache.has(pkgName)) return packageCache.get(pkgName);
  if (!fs.existsSync(PNPM_DIR)) return null;

  const pattern = pkgName.replace("/", "+") + "@";

  try {
    const entries = fs.readdirSync(PNPM_DIR);
    for (const entry of entries) {
      if (entry.startsWith(pattern)) {
        const candidate = path.join(PNPM_DIR, entry, "node_modules", pkgName);
        if (fs.existsSync(candidate)) {
          packageCache.set(pkgName, candidate);
          return candidate;
        }
      }
    }
  } catch {
    // ignore
  }

  return null;
}

function resolveCjsEntry(pkgJson, subPath) {
  const exportsField = pkgJson.exports;
  const key = subPath ? `./${subPath}` : ".";

  if (exportsField) {
    const target = exportsField[key] || exportsField[key.replace(/\.js$/, "")];
    if (typeof target === "string") return target;
    if (target?.require) {
      return typeof target.require === "string" ? target.require : target.require.default;
    }
    if (target?.default) {
      return typeof target.default === "string" ? target.default : target.default.require;
    }
    if (target?.import) {
      return typeof target.import === "string" ? target.import : target.import.default;
    }
  }

  if (!subPath) {
    return pkgJson.main || "index.js";
  }

  return subPath;
}

const origResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (WORKSPACE_MAP[request]) {
    return WORKSPACE_MAP[request];
  }

  // Check direct package
  const pkgDir = findPnpmPackage(request);
  if (pkgDir) {
    const pkgJsonPath = path.join(pkgDir, "package.json");
    if (fs.existsSync(pkgJsonPath)) {
      const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8"));
      const entry = resolveCjsEntry(pkgJson, "");
      return path.resolve(pkgDir, entry);
    }
    return pkgDir;
  }

  // Check package with subpath
  const parts = request.split("/");
  let pkgName = parts[0];
  let sub = parts.slice(1).join("/");
  if (request.startsWith("@") && parts.length > 1) {
    pkgName = `${parts[0]}/${parts[1]}`;
    sub = parts.slice(2).join("/");
  }

  const baseDir = findPnpmPackage(pkgName);
  if (baseDir) {
    const pkgJsonPath = path.join(baseDir, "package.json");
    if (fs.existsSync(pkgJsonPath)) {
      const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8"));
      const entry = resolveCjsEntry(pkgJson, sub);
      const target = path.resolve(baseDir, entry);
      if (fs.existsSync(target) || fs.existsSync(target + ".js") || fs.existsSync(target + ".json")) {
        return target;
      }
    }
    const directTarget = path.resolve(baseDir, sub);
    if (fs.existsSync(directTarget) || fs.existsSync(directTarget + ".js") || fs.existsSync(directTarget + ".json")) {
      return directTarget;
    }
  }

  return origResolveFilename.call(this, request, parent, isMain, options);
};
