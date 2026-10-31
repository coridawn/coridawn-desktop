import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type {
  APIRequestContext,
  Browser,
  BrowserContext,
} from "@playwright/test";
import { createDb, schema } from "@indisoftpro/db";
import { eq } from "drizzle-orm";
import {
  createQaSession,
  type QaMembershipRole,
  type QaSession,
} from "@indisoftpro/auth/testing/session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const evidenceDir = resolve(process.cwd(), "../../docs/QA/evidence/phase-1");

function sessionSecret(): string {
  const secret = process.env.QA_SESSION_SECRET;
  if (!secret) {
    throw new Error("QA_SESSION_SECRET is required for browser test sessions.");
  }
  return secret;
}

export async function signInAs(
  context: BrowserContext,
  options: {
    role?: QaMembershipRole;
    companyId?: string;
    name?: string;
  } = {},
): Promise<QaSession> {
  const session = await createQaSession(
    {
      companyId: options.companyId,
      name: options.name,
      role: options.role,
    },
    sessionSecret(),
  );
  await context.addCookies([
    {
      name: session.cookieName,
      value: session.cookieValue,
      url: accountsUrl,
      httpOnly: true,
      secure: session.cookieName.startsWith("__Secure-"),
      sameSite: "Lax",
    },
  ]);
  return session;
}

export interface CompanyInput {
  legalName?: string;
  gstin?: string;
  state?: string;
  businessType?: string;
  withDemo?: boolean;
}

export async function submitCompany(
  request: APIRequestContext,
  input: CompanyInput = {},
) {
  return request.post(`${accountsUrl}/api/onboarding/finish`, {
    data: {
      idempotencyKey: randomUUID(),
      legalName: input.legalName ?? `QA Company ${randomUUID()}`,
      businessType: input.businessType ?? "sole_proprietorship",
      stateCode: input.state,
      gstin: input.gstin,
      importSource: "fresh",
      fyStart: "2026-04-01",
      booksBeginDate: "2026-04-01",
    },
  });
}

export async function createCompany(
  request: APIRequestContext,
  input: CompanyInput = {},
): Promise<{ companyId: string; redirectUrl: string }> {
  const response = await submitCompany(request, input);
  const body: unknown = await response.json();
  if (!response.ok()) {
    throw new Error(
      `QA company onboarding failed (${response.status()}): ${JSON.stringify(body)}`,
    );
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("companyId" in body) ||
    typeof body.companyId !== "string" ||
    !("redirectUrl" in body) ||
    typeof body.redirectUrl !== "string"
  ) {
    throw new Error("QA company onboarding returned an invalid response.");
  }
  return { companyId: body.companyId, redirectUrl: body.redirectUrl };
}

export async function resetCompany(companyId: string): Promise<void> {
  if (process.env.QA_MODE !== "1" || !process.env.DATABASE_URL) {
    throw new Error("Company cleanup is restricted to QA_MODE=1.");
  }
  const database = new URL(process.env.DATABASE_URL);
  if (
    database.pathname.replace(/^\/+/, "") !== "hisab_qa" ||
    database.port !== "54340" ||
    !["localhost", "127.0.0.1", "::1"].includes(database.hostname)
  ) {
    throw new Error(
      "Company cleanup only permits the isolated hisab_qa database.",
    );
  }
  const db = createDb();
  const deleted = await db
    .delete(schema.company)
    .where(eq(schema.company.id, companyId))
    .returning({ id: schema.company.id });
  if (deleted.length !== 1) {
    throw new Error(
      `Expected to delete company ${companyId}; deleted ${deleted.length}.`,
    );
  }
}

export async function createTwoCompanyFixture(browser: Browser) {
  const firstContext = await browser.newContext();
  const secondContext = await browser.newContext();
  try {
    const firstOwner = await signInAs(firstContext, { role: "owner" });
    const firstCompany = await createCompany(firstContext.request);
    const secondOwner = await signInAs(secondContext, { role: "owner" });
    const secondCompany = await createCompany(secondContext.request);
    return {
      firstContext,
      firstOwner,
      firstCompany,
      secondContext,
      secondOwner,
      secondCompany,
      close: async () => {
        await Promise.all([firstContext.close(), secondContext.close()]);
      },
    };
  } catch (error) {
    await Promise.all([firstContext.close(), secondContext.close()]);
    throw error;
  }
}

export function appBaseUrl(): string {
  return appUrl;
}

export function ensurePhaseOneEvidenceDirectory(): string {
  mkdirSync(evidenceDir, { recursive: true });
  return evidenceDir;
}
