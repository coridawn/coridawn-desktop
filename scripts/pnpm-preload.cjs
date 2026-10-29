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
  "@indisoftpro/ui": path.join(ROOT, "packages/ui/src/index.ts"),
};

const packageCache = new Map();

const origExistsSync = fs.existsSync;
const origReaddirSync = fs.readdirSync;
const origStatSync = fs.statSync;
const origLstatSync = fs.lstatSync;
const origReadFileSync = fs.readFileSync;
const origOpenSync = fs.openSync;
const origRealpathSync = fs.realpathSync;

function findPnpmPackage(pkgName) {
  if (packageCache.has(pkgName)) return packageCache.get(pkgName);
  if (!origExistsSync(PNPM_DIR)) return null;

  const pattern = pkgName.replace("/", "+") + "@";

  try {
    const entries = origReaddirSync(PNPM_DIR);
    for (const entry of entries) {
      if (entry.startsWith(pattern)) {
        const candidate = path.join(PNPM_DIR, entry, "node_modules", pkgName);
        if (origExistsSync(candidate)) {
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

function canonicalize(p) {
  if (typeof p !== "string") return p;
  const idx = Math.max(
    p.lastIndexOf("node_modules/"),
    p.lastIndexOf("node_modules\\"),
  );
  if (idx === -1 || p.includes(".pnpm")) return p;

  const afterNm = p.slice(idx + "node_modules/".length).replace(/\\/g, "/");
  const parts = afterNm.split("/");
  let pkgName = parts[0];
  let sub = parts.slice(1).join("/");
  if (afterNm.startsWith("@") && parts.length > 1) {
    pkgName = `${parts[0]}/${parts[1]}`;
    sub = parts.slice(2).join("/");
  }

  if (pkgName.startsWith("@indisoftpro/")) {
    const wsName = pkgName.slice("@indisoftpro/".length);
    const candidate = path.join(ROOT, "packages", wsName);
    if (origExistsSync(candidate)) {
      return path.resolve(candidate, sub);
    }
  }

  const baseDir = findPnpmPackage(pkgName);
  if (baseDir) {
    return path.resolve(baseDir, sub);
  }
  return p;
}

fs.statSync = function (p, options) {
  return origStatSync.call(this, canonicalize(p), options);
};

fs.lstatSync = function (p, options) {
  return origLstatSync.call(this, canonicalize(p), options);
};

fs.existsSync = function (p) {
  return origExistsSync.call(this, canonicalize(p));
};

fs.readdirSync = function (p, options) {
  return origReaddirSync.call(this, canonicalize(p), options);
};

fs.readFileSync = function (p, options) {
  return origReadFileSync.call(this, canonicalize(p), options);
};

fs.openSync = function (p, flags, mode) {
  return origOpenSync.call(this, canonicalize(p), flags, mode);
};

fs.realpathSync = function (p, options) {
  return origRealpathSync.call(this, canonicalize(p), options);
};
if (origRealpathSync.native) {
  const origNative = origRealpathSync.native;
  fs.realpathSync.native = function (p, options) {
    return origNative.call(this, canonicalize(p), options);
  };
}

const origStat = fs.stat;
fs.stat = function (p, ...args) {
  return origStat.call(this, canonicalize(p), ...args);
};
const origLstat = fs.lstat;
fs.lstat = function (p, ...args) {
  return origLstat.call(this, canonicalize(p), ...args);
};
const origReadFile = fs.readFile;
fs.readFile = function (p, ...args) {
  return origReadFile.call(this, canonicalize(p), ...args);
};
const origReaddir = fs.readdir;
fs.readdir = function (p, ...args) {
  return origReaddir.call(this, canonicalize(p), ...args);
};
const origRealpath = fs.realpath;
fs.realpath = function (p, ...args) {
  return origRealpath.call(this, canonicalize(p), ...args);
};
if (origRealpath.native) {
  const origRealpathNative = origRealpath.native;
  fs.realpath.native = function (p, ...args) {
    return origRealpathNative.call(this, canonicalize(p), ...args);
  };
}

function resolveCjsEntry(pkgJson, subPath) {
  const exportsField = pkgJson.exports;
  const key = subPath ? `./${subPath}` : ".";

  if (exportsField) {
    const target = exportsField[key] || exportsField[key.replace(/\.js$/, "")];
    if (typeof target === "string") return target;
    if (target?.require) {
      return typeof target.require === "string"
        ? target.require
        : target.require.default;
    }
    if (target?.default) {
      return typeof target.default === "string"
        ? target.default
        : target.default.require;
    }
    if (target?.import) {
      return typeof target.import === "string"
        ? target.import
        : target.import.default;
    }
  }

  if (!subPath) {
    return pkgJson.main || "index.js";
  }

  return subPath;
}

const origResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  const nmIndex = Math.max(
    request.lastIndexOf("node_modules/"),
    request.lastIndexOf("node_modules\\"),
  );
  if (nmIndex !== -1 && !request.includes(".pnpm")) {
    const afterNm = request
      .slice(nmIndex + "node_modules/".length)
      .replace(/\\/g, "/");
    const parts = afterNm.split("/");
    let pkgName = parts[0];
    let sub = parts.slice(1).join("/");
    if (afterNm.startsWith("@") && parts.length > 1) {
      pkgName = `${parts[0]}/${parts[1]}`;
      sub = parts.slice(2).join("/");
    }
    const baseDir = findPnpmPackage(pkgName);
    if (baseDir) {
      return path.resolve(baseDir, sub);
    }
  }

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
      if (
        fs.existsSync(target) ||
        fs.existsSync(target + ".js") ||
        fs.existsSync(target + ".json")
      ) {
        return target;
      }
    }
    const directTarget = path.resolve(baseDir, sub);
    if (
      fs.existsSync(directTarget) ||
      fs.existsSync(directTarget + ".js") ||
      fs.existsSync(directTarget + ".json")
    ) {
      return directTarget;
    }
  }

  return origResolveFilename.call(this, request, parent, isMain, options);
};
