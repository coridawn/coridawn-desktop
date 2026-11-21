import { getAllowedOrigins } from "@indisoftpro/config/urls";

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
  const isLocalhost =
    app.hostname === "localhost" ||
    app.hostname === "127.0.0.1" ||
    accounts.hostname === "localhost" ||
    accounts.hostname === "127.0.0.1";

  const useSecureCookies =
    env.NODE_ENV === "production" && env.QA_MODE !== "1" && !isLocalhost;
  if (!useSecureCookies) {
    return {
      secret,
      useSecureCookies: false,
      crossSubDomainCookies: { enabled: false },
    };
  }

  if (app.protocol !== "https:" || accounts.protocol !== "https:") {
    throw new Error(
      "APP_URL and ACCOUNTS_URL must use HTTPS when production auth cookies are enabled.",
    );
  }

  const configuredDomain = env.COOKIE_DOMAIN?.trim().toLowerCase();
  const domain = configuredDomain?.replace(/^\.+/, "");
  if (
    !domain ||
    !isWithinCookieDomain(app.hostname.toLowerCase(), domain) ||
    !isWithinCookieDomain(accounts.hostname.toLowerCase(), domain)
  ) {
    throw new Error(
      "COOKIE_DOMAIN must be configured as a shared parent domain of APP_URL and ACCOUNTS_URL.",
    );
  }

  return {
    secret,
    useSecureCookies: true,
    crossSubDomainCookies: { enabled: true, domain },
  };
}
