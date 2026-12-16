import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { createDb, schema } from "@coridawn/db";
import { authHooks } from "./hooks";
import { APP_URL, ACCOUNTS_URL } from "@coridawn/config/urls";
import { getAuthRuntimeConfig, getTrustedAuthOrigins } from "./config";

const db = createDb();

export function isGoogleAuthConfigured(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "false") {
    return false;
  }
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const hasRealCreds =
    Boolean(clientId && clientSecret) &&
    clientId !== "replace-before-use" &&
    clientSecret !== "replace-before-use";

  if (hasRealCreds) return true;
  if (env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "true") return true;
  // Allow E2E/QA route tests that intercept `/api/auth/sign-in/social` when not in strict prod
  return env.NODE_ENV !== "production" || env.QA_MODE === "1";
}

function createAuthInstance() {
  const authRuntimeConfig = getAuthRuntimeConfig(
    process.env,
    APP_URL,
    ACCOUNTS_URL,
  );
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const hasGoogle = Boolean(googleClientId && googleClientSecret);

  return betterAuth({
    secret: authRuntimeConfig.secret,
    baseURL: ACCOUNTS_URL,
    basePath: "/api/auth",
    trustedOrigins: getTrustedAuthOrigins(process.env),
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.authAccount,
        verification: schema.verification,
        rateLimit: schema.rateLimit,
      },
    }),
    rateLimit: {
      storage: "database",
    },
    databaseHooks: authHooks,
    emailAndPassword: {
      enabled: false, // We use Google + email OTP + passkeys
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
        allowDifferentEmails: false,
      },
    },
    socialProviders: hasGoogle
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        }
      : undefined,
    session: {
      cookieCache: {
        enabled: false,
      },
      additionalFields: {
        activeCompanyId: {
          type: "string",
          required: false,
        },
      },
    },
    advanced: {
      cookiePrefix: "indisoftpro",
      useSecureCookies: authRuntimeConfig.useSecureCookies,
      crossSubDomainCookies: authRuntimeConfig.crossSubDomainCookies,
    },
  });
}

type AuthInstance = ReturnType<typeof createAuthInstance>;
let cachedAuth: AuthInstance | undefined;

/** Returns the singleton Better Auth instance, initializing lazily on first runtime call. */
export function getAuth(): AuthInstance {
  if (!cachedAuth) {
    cachedAuth = createAuthInstance();
  }
  return cachedAuth;
}

export const auth: AuthInstance = new Proxy({} as AuthInstance, {
  get(_target, prop) {
    if (prop === "then") return undefined;
    const real = getAuth() as unknown as Record<PropertyKey, unknown>;
    const val = Reflect.get(real, prop, real);
    return typeof val === "function" ? val.bind(real) : val;
  },
  has(_target, prop) {
    return Reflect.has(getAuth() as unknown as object, prop);
  },
});

export type Session = AuthInstance["$Infer"]["Session"];
