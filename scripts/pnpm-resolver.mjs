import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Module from "node:module";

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

function resolveExports(exportsField, subPath) {
  if (!exportsField) return null;
  const key = subPath ? `./${subPath}` : ".";

  const target = exportsField[key] || exportsField[key.replace(/\.js$/, "")];
  if (!target) return null;

  if (typeof target === "string") return target;
  if (target.import) {
    return typeof target.import === "string"
      ? target.import
      : target.import.default;
  }
  if (target.require) {
    return typeof target.require === "string"
      ? target.require
      : target.require.default;
  }
  if (target.default) return target.default;
  return null;
}

// Hook CommonJS require resolution as well!
const origResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (WORKSPACE_MAP[request]) {
    return WORKSPACE_MAP[request];
  }

  const pkgDir = findPnpmPackage(request);
  if (pkgDir) {
    const pkgJsonPath = path.join(pkgDir, "package.json");
    if (fs.existsSync(pkgJsonPath)) {
      const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8"));
      const entry =
        pkgJson.main || pkgJson.exports?.["."]?.require || "index.js";
      return path.resolve(
        pkgDir,
        typeof entry === "string" ? entry : "index.js",
      );
    }
    return pkgDir;
  }

  try {
    return origResolveFilename.call(this, request, parent, isMain, options);
  } catch (err) {
    // If request has a subpath
    const parts = request.split("/");
    let pkgName = parts[0];
    let sub = parts.slice(1).join("/");
    if (request.startsWith("@")) {
      pkgName = `${parts[0]}/${parts[1]}`;
      sub = parts.slice(2).join("/");
    }
    const baseDir = findPnpmPackage(pkgName);
    if (baseDir) {
      return path.resolve(baseDir, sub);
    }
    throw err;
  }
};

export async function resolve(specifier, context, nextResolve) {
  // Check if specifier is a file URL or path traversing a node_modules junction
  let normalizedPath = specifier;
  if (normalizedPath.startsWith("file:///")) {
    try {
      normalizedPath = decodeURIComponent(new URL(specifier).pathname);
      if (/^\/[a-zA-Z]:/.test(normalizedPath)) {
        normalizedPath = normalizedPath.slice(1);
      }
    } catch {}
  }
  const idx = Math.max(
    normalizedPath.lastIndexOf("node_modules/"),
    normalizedPath.lastIndexOf("node_modules\\"),
  );
  if (idx !== -1 && !normalizedPath.includes(".pnpm")) {
    const afterNm = normalizedPath
      .slice(idx + "node_modules/".length)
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
      const canonicalFile = path.resolve(baseDir, sub);
      return {
        url: pathToFileURL(canonicalFile).href,
        shortCircuit: true,
      };
    }
  }

  if (WORKSPACE_MAP[specifier]) {
    return {
      url: pathToFileURL(WORKSPACE_MAP[specifier]).href,
      shortCircuit: true,
    };
  }

  for (const [prefix, target] of Object.entries(WORKSPACE_MAP)) {
    if (specifier.startsWith(prefix + "/")) {
      const sub = specifier.slice(prefix.length + 1);
      const pkgDir = path.dirname(target);
      const candidate = path.join(pkgDir, sub);
      const resolved =
        candidate.endsWith(".ts") || candidate.endsWith(".js")
          ? candidate
          : candidate + ".ts";
      return {
        url: pathToFileURL(resolved).href,
        shortCircuit: true,
      };
    }
  }

  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    const parts = specifier.split("/");
    let pkgName = parts[0];
    let subPath = parts.slice(1).join("/");

    if (specifier.startsWith("@")) {
      pkgName = `${parts[0]}/${parts[1]}`;
      subPath = parts.slice(2).join("/");
    }

    const pkgDir = findPnpmPackage(pkgName);
    if (pkgDir) {
      const pkgJsonPath = path.join(pkgDir, "package.json");
      if (fs.existsSync(pkgJsonPath)) {
        const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8"));
        let entryPoint = resolveExports(pkgJson.exports, subPath);

        if (!entryPoint) {
          if (!subPath) {
            entryPoint = pkgJson.module || pkgJson.main || "index.js";
          } else {
            entryPoint = subPath;
          }
        }

        const fullPath = path.resolve(pkgDir, entryPoint);
        return {
          url: pathToFileURL(fullPath).href,
          shortCircuit: true,
        };
      }
    }

    throw err;
  }
}
