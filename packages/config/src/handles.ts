export const RESERVED_COMPANY_HANDLES = new Set([
  "new",
  "choose",
  "onboarding",
  "settings",
  "account",
  "api",
  "admin",
  "dev",
  "auth",
  "invite",
  "pay",
  "share",
  "billing",
  "support",
  "sign-in",
  "sign-up",
  "logout",
  "c",
]);

const HANDLE_REGEX = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;

export function isValidCompanyHandle(handle: string): boolean {
  const clean = handle.trim().toLowerCase();
  if (!HANDLE_REGEX.test(clean)) return false;
  if (RESERVED_COMPANY_HANDLES.has(clean)) return false;
  return true;
}

export function slugifyCompanyHandle(rawName: string): string {
  const stripped = rawName
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

  let base = stripped.slice(0, 50).replace(/-+$/, "");
  if (base.length < 3) {
    base = `${base || "co"}-biz`;
  }
  if (RESERVED_COMPANY_HANDLES.has(base)) {
    base = `${base}-co`;
  }
  return base;
}

const NON_COMPANY_ROOT_PREFIXES = [
  "/c/",
  "/choose",
  "/onboarding",
  "/pay/",
  "/share/",
  "/invite/",
  "/dev/",
  "/api/",
  "/_next/",
];

export function stripCompanyPrefix(pathname: string): {
  handle: string | null;
  path: string;
} {
  if (!pathname) return { handle: null, path: "/" };
  const match = pathname.match(/^\/c\/([a-z0-9-]+)(\/.*)?$/i);
  if (!match) {
    return { handle: null, path: pathname };
  }
  const handle = match[1]?.toLowerCase() ?? null;
  const rest = match[2] && match[2].length > 0 ? match[2] : "/";
  return { handle, path: rest };
}

export function extractCompanyHandleFromUrlOrReferer(
  urlOrReferer: string | null | undefined,
): string | null {
  if (!urlOrReferer) return null;
  try {
    const parsed = urlOrReferer.startsWith("/")
      ? new URL(urlOrReferer, "http://localhost")
      : new URL(urlOrReferer);
    const { handle } = stripCompanyPrefix(parsed.pathname);
    return handle && HANDLE_REGEX.test(handle) ? handle : null;
  } catch {
    return null;
  }
}

export function companyHref(
  handle: string | null | undefined,
  path: string,
): string {
  if (/^https?:\/\//i.test(path) || path.startsWith("#")) {
    return path;
  }
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  if (!handle) return cleanPath;
  if (
    NON_COMPANY_ROOT_PREFIXES.some(
      (prefix) =>
        cleanPath === prefix.slice(0, -1) || cleanPath.startsWith(prefix),
    )
  ) {
    return cleanPath;
  }
  if (cleanPath === "/") {
    return `/c/${handle}`;
  }
  return `/c/${handle}${cleanPath}`;
}
