import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { auth, assertEntitlement, setActiveCompany } from "@indisoftpro/auth";
import { createDb, createSql, withUserTx, schema } from "@indisoftpro/db";
import {
  ACCOUNTS_URL,
  appUrl,
  isAllowedOrigin,
} from "@indisoftpro/config/urls";
import { validateGstin, derivePanFromGstin } from "@indisoftpro/tax";
import { seedDefaultChartOfAccounts } from "@/lib/seed-coa";

const optionalString = z
  .string()
  .transform((val) => (val.trim() === "" ? undefined : val.trim()))
  .optional();

const finishSchema = z.object({
  idempotencyKey: z.string().min(1),
  legalName: z.string().min(1, "Legal name is required"),
  tradeName: optionalString,
  businessType: optionalString,
  address: optionalString,
  stateCode: z
    .string()
    .transform((val) => (val.trim() === "" ? undefined : val.trim()))
    .refine((val) => !val || val.length === 2, "State code must be 2 digits")
    .optional(),
  gstin: optionalString,
  pan: optionalString,
  email: z
    .string()
    .transform((val) => (val.trim() === "" ? undefined : val.trim()))
    .pipe(z.string().email())
    .optional(),
  phone: optionalString,
  fyStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date (YYYY-MM-DD)")
    .default("2026-04-01"),
  booksBeginDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date (YYYY-MM-DD)")
    .default("2026-04-01"),
  currency: z.string().default("INR"),
  numberFormat: z.enum(["indian", "international"]).default("indian"),
  logoUrl: optionalString,
  logoSeed: optionalString,
  importSource: z
    .enum(["fresh", "tally_bridge", "tally_xml", "csv"])
    .optional()
    .default("fresh"),
  importJobId: optionalString,
});

export async function POST(req: Request) {
  const requestId = randomUUID();
  if (!isAllowedOrigin(req.headers.get("origin"), ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN", requestId },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json(
      { error: "Unauthorized", code: "UNAUTHORIZED", requestId },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body", code: "BAD_REQUEST", requestId },
      { status: 400 },
    );
  }

  const parsed = finishSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || "Validation failed",
        code: "VALIDATION_ERROR",
        details: parsed.error.format(),
        requestId,
      },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const db = createDb();

  // 1. Check idempotency key: if already processed, return previous response
  const [existingKey] = await db
    .select()
    .from(schema.idempotencyKey)
    .where(eq(schema.idempotencyKey.key, data.idempotencyKey))
    .limit(1);

  if (existingKey) {
    try {
      const cached = JSON.parse(existingKey.response);
      return NextResponse.json(cached);
    } catch {
      // If cached response was invalid JSON, continue
    }
  }

  // 2. Validate GSTIN if present
  let derivedPan = data.pan;
  if (data.gstin && data.gstin.trim().length > 0) {
    const gstinValidation = validateGstin(data.gstin.trim());
    if (!gstinValidation.valid) {
      return NextResponse.json(
        {
          error: `Invalid GSTIN: ${gstinValidation.reason}`,
          code: "INVALID_GSTIN",
          requestId,
        },
        { status: 400 },
      );
    }
    // Check state code consistency
    if (data.stateCode && gstinValidation.stateCode !== data.stateCode) {
      return NextResponse.json(
        {
          error: `GSTIN state code (${gstinValidation.stateCode}) does not match selected state (${data.stateCode})`,
          code: "GSTIN_STATE_MISMATCH",
          requestId,
        },
        { status: 400 },
      );
    }
    if (!derivedPan) {
      derivedPan = derivePanFromGstin(data.gstin.trim()) || undefined;
    }
  }

  // 3. Plan & Entitlement check
  try {
    await assertEntitlement(session.user.id);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Plan limit reached";
    const companyLimitReached =
      message.startsWith("Company limit reached.") &&
      process.env.NODE_ENV === "production";
    return NextResponse.json(
      {
        error: message,
        code: "ENTITLEMENT_LIMIT_EXCEEDED",
        requestId,
        ...(companyLimitReached && {
          redirectUrl: appUrl("/billing?reason=company_limit"),
        }),
      },
      { status: 403 },
    );
  }

  // 4. Create company in a single transaction
  try {
    // Calculate FY end date (typically March 31 of next year if starts April 1)
    const startYear = parseInt(data.fyStart.split("-")[0] || "2026", 10);
    const endYear = startYear + 1;
    const fyEndDate = `${endYear}-03-31`;

    let companyId = "";

    // Execute transaction using withUserTx to set app.user_id for RLS compliance
    await withUserTx(createSql(), session.user.id, async (tx) => {
      // 4a. Insert company
      const [newCompany] = await tx
        .insert(schema.company)
        .values({
          legalName: data.legalName.trim(),
          tradeName: data.tradeName || null,
          ownerUserId: session.user.id,
          businessType: data.businessType || null,
          gstin: data.gstin || null,
          pan: derivedPan || null,
          stateCode: data.stateCode || null,
          address: data.address || null,
          email: data.email || null,
          phone: data.phone || null,
          currency: data.currency,
          numberFormat: data.numberFormat,
          booksBeginDate: data.booksBeginDate,
          logoUrl: data.logoUrl || null,
          logoSeed: data.logoSeed || null,
          importSource:
            !data.importSource || data.importSource === "fresh"
              ? null
              : data.importSource,
        })
        .returning();

      if (!newCompany) {
        throw new Error("Failed to insert company record");
      }

      companyId = newCompany.id;

      // 4b. Insert owner membership
      await tx.insert(schema.membership).values({
        companyId,
        userId: session.user.id,
        role: "owner",
        isActive: true,
      });

      // 4c. Insert fiscal year
      await tx.insert(schema.fiscalYear).values({
        companyId,
        name: `FY ${startYear}-${endYear.toString().slice(-2)}`,
        startDate: data.fyStart,
        endDate: fyEndDate,
        isClosed: false,
      });

      // 4d. If fresh start, seed default Chart of Accounts and sequences
      if (data.importSource === "fresh") {
        await seedDefaultChartOfAccounts({ tx, companyId });
      }

      // 4e. If import job exists, link to new company
      if (data.importJobId) {
        await tx
          .update(schema.importJob)
          .set({
            companyId,
            status: "company_linked",
            updatedAt: new Date(),
          })
          .where(eq(schema.importJob.id, data.importJobId));
      }

      // 4f. Insert audit log
      await tx.insert(schema.auditLog).values({
        companyId,
        userId: session.user.id,
        action: "COMPANY_CREATED",
        entityType: "company",
        entityId: companyId,
        changes: {
          legalName: data.legalName,
          importSource: data.importSource,
          gstin: data.gstin,
        },
      });
    });

    // 5. Update session's active company if session token available
    const sessionToken = (session.session as { token?: string })?.token;
    if (sessionToken) {
      await setActiveCompany(sessionToken, companyId);
    }

    // 6. Delete onboarding draft so returning doesn't show previous wizard
    await db
      .delete(schema.onboardingDraft)
      .where(eq(schema.onboardingDraft.userId, session.user.id));

    // Determine target redirect URL
    const redirectUrl =
      data.importSource !== "fresh" && data.importJobId
        ? appUrl(`/import/${data.importJobId}`)
        : appUrl("/dashboard");

    const responsePayload = {
      success: true,
      companyId,
      redirectUrl,
    };

    // 7. Record idempotency key response with 24h TTL
    await db.insert(schema.idempotencyKey).values({
      key: data.idempotencyKey,
      response: JSON.stringify(responsePayload),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    return NextResponse.json(responsePayload);
  } catch (err: unknown) {
    console.error("Company creation error details:", err);
    const errorMsg =
      err instanceof Error ? err.message : "Failed to create company";
    return NextResponse.json(
      {
        error: errorMsg,
        code: "FINISH_ERROR",
        requestId,
      },
      { status: 500 },
    );
  }
}
