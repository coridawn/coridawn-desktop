import { getAllowedOrigins, normalizeRootDomain } from "@coridawn/config/urls";

export interface AuthRuntimeConfig {
  secret: string;
  useSecureCookies: boolean;
  crossSubDomainCookies: {
    enabled: boolean;
    domain?: string;
  };
}

export function getTrustedAuthOrigins(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  return Array.from(getAllowedOrigins(env));
}

function isWithinCookieDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function isLoopbackOrLocaltest(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "localtest.me" ||
    h.endsWith(".localtest.me")
  );
}

export function getAuthRuntimeConfig(
  env: NodeJS.ProcessEnv,
  appUrl: string,
  accountsUrl: string,
): AuthRuntimeConfig {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || secret.trim().length < 32) {
    throw new Error(
      "BETTER_AUTH_SECRET must be configured with at least 32 characters and shared by the app and accounts services.",
    );
  }

  const app = new URL(appUrl);
  const accounts = new URL(accountsUrl);
  const isStrictProduction =
    env.NODE_ENV === "production" &&
    env.QA_MODE !== "1" &&
    !isLoopbackOrLocaltest(app.hostname) &&
    !isLoopbackOrLocaltest(accounts.hostname);

  const explicitDomain = env.COOKIE_DOMAIN?.trim()
    .toLowerCase()
    .replace(/^\.+/, "");
  const rootDomain = normalizeRootDomain(
    env.ROOT_DOMAIN ?? env.NEXT_PUBLIC_ROOT_DOMAIN,
  );
  const candidateDomain = explicitDomain || rootDomain || undefined;
  const domainMatchesBoth = Boolean(
    candidateDomain &&
    candidateDomain !== "localhost" &&
    isWithinCookieDomain(app.hostname.toLowerCase(), candidateDomain) &&
    isWithinCookieDomain(accounts.hostname.toLowerCase(), candidateDomain),
  );

  if (!isStrictProduction) {
    return {
      secret,
      useSecureCookies: false,
      crossSubDomainCookies:
        domainMatchesBoth && candidateDomain
          ? { enabled: true, domain: candidateDomain }
          : { enabled: false },
    };
  }

  if (app.protocol !== "https:" || accounts.protocol !== "https:") {
    throw new Error(
      "APP_URL and ACCOUNTS_URL must use HTTPS when production auth cookies are enabled.",
    );
  }

  if (!candidateDomain || !domainMatchesBoth) {
    throw new Error(
      "COOKIE_DOMAIN (or ROOT_DOMAIN) must be configured as a shared parent domain of APP_URL and ACCOUNTS_URL.",
    );
  }

  return {
    secret,
    useSecureCookies: true,
    crossSubDomainCookies: { enabled: true, domain: candidateDomain },
  };
}
