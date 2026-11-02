import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type {
  APIRequestContext,
  Browser,
  BrowserContext,
} from "@playwright/test";
import { createDb, schema } from "@indisoftpro/db";
import { and, eq } from "drizzle-orm";
import {
  createQaSession,
  type QaMembershipRole,
  type QaSession,
} from "@indisoftpro/auth/testing/session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const evidenceDir = resolve(process.cwd(), "../../docs/QA/evidence/phase-1");
const phaseThreeEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-1",
);
const phaseThreeTwoEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-2",
);
const phaseThreeThreeEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-3",
);
const phaseThreeFourEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-4",
);
const phaseThreeFiveEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-5",
);
const phaseThreeSixEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-6",
);
const phaseThreeSevenEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-7",
);
const phaseThreeEightEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-8",
);
const phaseThreeElevenEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-11",
);
const phaseThreeTwelveEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-3-12",
);
const phaseFourOneEvidenceDir = resolve(
  process.cwd(),
  "../../docs/QA/evidence/phase-4-1",
);

export function assertQaDatabase(): void {
  if (process.env.QA_MODE !== "1" || !process.env.DATABASE_URL) {
    throw new Error("QA database access requires QA_MODE=1 and DATABASE_URL.");
  }
  const database = new URL(process.env.DATABASE_URL);
  const qaPort = process.env.QA_PORT ?? "54340";
  if (
    database.pathname.replace(/^\/+/, "") !== "hisab_qa" ||
    database.port !== qaPort ||
    !["localhost", "127.0.0.1", "::1"].includes(database.hostname)
  ) {
    throw new Error(
      "QA fixture writes only permit the isolated hisab_qa database.",
    );
  }
}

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
    headers: { origin: accountsUrl },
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
  assertQaDatabase();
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

export async function createQaCompanyMembership(
  userId: string,
  options: { legalName?: string; role?: QaMembershipRole } = {},
): Promise<{ companyId: string; legalName: string }> {
  assertQaDatabase();
  const db = createDb();
  const legalName = options.legalName ?? `QA Company ${randomUUID()}`;
  const [company] = await db
    .insert(schema.company)
    .values({ legalName, ownerUserId: userId })
    .returning({ id: schema.company.id });
  if (!company) throw new Error("QA company fixture insert returned no row.");

  const databaseRole: Record<QaMembershipRole, string> = {
    owner: "owner",
    accountant: "admin",
    staff: "member",
    viewer: "viewer",
  };
  await db.insert(schema.membership).values({
    companyId: company.id,
    userId,
    role: databaseRole[options.role ?? "owner"],
    isActive: true,
  });
  return { companyId: company.id, legalName };
}

export async function createQaPartyAccount(
  companyId: string,
  name: string,
): Promise<{ accountId: string }> {
  assertQaDatabase();
  const db = createDb();
  const [group] = await db
    .select({ id: schema.accountGroup.id })
    .from(schema.accountGroup)
    .where(eq(schema.accountGroup.companyId, companyId))
    .limit(1);
  if (!group) {
    throw new Error(
      `No account group exists for QA company ${companyId}; create its chart of accounts first.`,
    );
  }
  const [account] = await db
    .insert(schema.account)
    .values({
      companyId,
      accountGroupId: group.id,
      name,
      isParty: true,
      partyType: "debtor",
    })
    .returning({ id: schema.account.id });
  if (!account) throw new Error("QA party fixture insert returned no row.");
  return { accountId: account.id };
}

export async function createQaStockItem(
  companyId: string,
  name: string,
): Promise<{ itemId: string }> {
  assertQaDatabase();
  const db = createDb();
  const [item] = await db
    .insert(schema.stockItem)
    .values({ companyId, name })
    .returning({ id: schema.stockItem.id });
  if (!item) throw new Error("QA item fixture insert returned no row.");
  return { itemId: item.id };
}

export async function setQaMembershipActive(
  userId: string,
  companyId: string,
  isActive: boolean,
): Promise<void> {
  assertQaDatabase();
  const db = createDb();
  const updated = await db
    .update(schema.membership)
    .set({ isActive })
    .where(
      and(
        eq(schema.membership.userId, userId),
        eq(schema.membership.companyId, companyId),
      ),
    )
    .returning({ id: schema.membership.id });
  if (updated.length !== 1) {
    throw new Error(
      `Expected to update one QA membership; updated ${updated.length}.`,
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

export function accountsBaseUrl(): string {
  return accountsUrl;
}

export function ensurePhaseOneEvidenceDirectory(): string {
  mkdirSync(evidenceDir, { recursive: true });
  return evidenceDir;
}

export function ensurePhaseThreeEvidenceDirectory(): string {
  mkdirSync(phaseThreeEvidenceDir, { recursive: true });
  return phaseThreeEvidenceDir;
}

export function ensurePhaseThreeTwoEvidenceDirectory(): string {
  mkdirSync(phaseThreeTwoEvidenceDir, { recursive: true });
  return phaseThreeTwoEvidenceDir;
}

export function ensurePhaseThreeThreeEvidenceDirectory(): string {
  mkdirSync(phaseThreeThreeEvidenceDir, { recursive: true });
  return phaseThreeThreeEvidenceDir;
}

export function ensurePhaseThreeFourEvidenceDirectory(): string {
  mkdirSync(phaseThreeFourEvidenceDir, { recursive: true });
  return phaseThreeFourEvidenceDir;
}

export function ensurePhaseThreeFiveEvidenceDirectory(): string {
  mkdirSync(phaseThreeFiveEvidenceDir, { recursive: true });
  return phaseThreeFiveEvidenceDir;
}

export function ensurePhaseThreeSixEvidenceDirectory(): string {
  mkdirSync(phaseThreeSixEvidenceDir, { recursive: true });
  return phaseThreeSixEvidenceDir;
}

export function ensurePhaseThreeSevenEvidenceDirectory(): string {
  mkdirSync(phaseThreeSevenEvidenceDir, { recursive: true });
  return phaseThreeSevenEvidenceDir;
}

export function ensurePhaseThreeEightEvidenceDirectory(): string {
  mkdirSync(phaseThreeEightEvidenceDir, { recursive: true });
  return phaseThreeEightEvidenceDir;
}

export function ensurePhaseThreeElevenEvidenceDirectory(): string {
  mkdirSync(phaseThreeElevenEvidenceDir, { recursive: true });
  return phaseThreeElevenEvidenceDir;
}

export function ensurePhaseThreeTwelveEvidenceDirectory(): string {
  mkdirSync(phaseThreeTwelveEvidenceDir, { recursive: true });
  return phaseThreeTwelveEvidenceDir;
}

export function ensurePhaseFourOneEvidenceDirectory(): string {
  mkdirSync(phaseFourOneEvidenceDir, { recursive: true });
  return phaseFourOneEvidenceDir;
}
