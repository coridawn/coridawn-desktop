import { randomUUID, timingSafeEqual } from "node:crypto";
import { serializeSignedCookie } from "better-call";
import { createDb, schema } from "@indisoftpro/db";
import { auth } from "../auth";

export type QaMembershipRole = "owner" | "accountant" | "staff" | "viewer";

export interface QaSessionInput {
  email?: string;
  name?: string;
  companyId?: string;
  role?: QaMembershipRole;
}

export interface QaSession {
  userId: string;
  email: string;
  name: string;
  sessionToken: string;
  cookieName: string;
  cookieValue: string;
  setCookie: string;
}

function assertQaSessionAccess(providedSecret: string): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("The QA session harness is disabled in production.");
  }
  if (process.env.QA_MODE !== "1") {
    throw new Error("The QA session harness requires QA_MODE=1.");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("The QA session harness requires DATABASE_URL.");
  }

  let database: URL;
  try {
    database = new URL(databaseUrl);
  } catch {
    throw new Error("The QA session harness requires a valid DATABASE_URL.");
  }
  const qaPort = process.env.QA_PORT ?? "54340";
  if (
    database.pathname.replace(/^\/+/, "") !== "hisab_qa" ||
    database.port !== qaPort ||
    !["localhost", "127.0.0.1", "::1"].includes(database.hostname)
  ) {
    throw new Error(
      "The QA session harness only permits this checkout's isolated hisab_qa database.",
    );
  }

  const expectedSecret = process.env.QA_SESSION_SECRET;
  if (!expectedSecret || !providedSecret) {
    throw new Error("A valid QA session secret is required.");
  }
  const expected = Buffer.from(expectedSecret);
  const provided = Buffer.from(providedSecret);
  if (
    expected.length !== provided.length ||
    !timingSafeEqual(expected, provided)
  ) {
    throw new Error("A valid QA session secret is required.");
  }
}

const databaseRole: Record<QaMembershipRole, string> = {
  owner: "owner",
  accountant: "admin",
  staff: "member",
  viewer: "viewer",
};

export async function createQaSession(
  input: QaSessionInput,
  providedSecret: string,
): Promise<QaSession> {
  assertQaSessionAccess(providedSecret);

  const id = randomUUID();
  const email = input.email ?? `qa-${id}@example.test`;
  const name = input.name ?? "QA Test User";
  const role = input.role ?? "owner";
  const db = createDb();

  await db.insert(schema.user).values({ id, email, name });
  await db.insert(schema.authAccount).values({
    id: randomUUID(),
    userId: id,
    accountId: id,
    providerId: "qa",
  });

  if (input.companyId) {
    await db.insert(schema.membership).values({
      companyId: input.companyId,
      userId: id,
      role: databaseRole[role],
      isActive: true,
    });
  }

  const context = await auth.$context;
  const session = await context.internalAdapter.createSession(
    id,
    false,
    input.companyId ? { activeCompanyId: input.companyId } : {},
  );
  if (!session) {
    throw new Error("Better Auth did not create a QA session.");
  }

  const cookie = await serializeSignedCookie(
    context.authCookies.sessionToken.name,
    session.token,
    context.secret,
    context.authCookies.sessionToken.attributes,
  );
  const pair = cookie.split(";", 1)[0];
  if (!pair) {
    throw new Error("Better Auth returned an empty session cookie.");
  }
  const separator = pair.indexOf("=");
  if (separator <= 0) {
    throw new Error("Better Auth returned an invalid session cookie.");
  }

  return {
    userId: id,
    email,
    name,
    sessionToken: session.token,
    cookieName: pair.slice(0, separator),
    cookieValue: pair.slice(separator + 1),
    setCookie: cookie,
  };
}

export async function createQaSessionForExistingUser(
  input: { userId: string; companyId: string },
  providedSecret: string,
): Promise<{ cookieName: string; cookieValue: string; setCookie: string }> {
  assertQaSessionAccess(providedSecret);
  const context = await auth.$context;
  const session = await context.internalAdapter.createSession(
    input.userId,
    false,
    { activeCompanyId: input.companyId },
  );
  if (!session) {
    throw new Error("Better Auth did not create a QA session.");
  }
  const cookie = await serializeSignedCookie(
    context.authCookies.sessionToken.name,
    session.token,
    context.secret,
    context.authCookies.sessionToken.attributes,
  );
  const pair = cookie.split(";", 1)[0];
  if (!pair) {
    throw new Error("Better Auth returned an empty session cookie.");
  }
  const separator = pair.indexOf("=");
  if (separator <= 0) {
    throw new Error("Better Auth returned an invalid session cookie.");
  }
  return {
    cookieName: pair.slice(0, separator),
    cookieValue: pair.slice(separator + 1),
    setCookie: cookie,
  };
}
