import { betterAuth } from "better-auth";
import { authHooks } from "./hooks";

export const auth = betterAuth({
  database: new URL(process.env.DATABASE_URL!),
  databaseHooks: authHooks,
  emailAndPassword: {
    enabled: false, // We use Google + email OTP only
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    },
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 60 * 60 * 24 * 7, // 7 days
    },
  },
  advanced: {
    cookiePrefix: "indisoftpro",
    crossSubDomainCookies: {
      enabled: true,
    },
  },
});

export type Session = typeof auth.$Infer.Session;
