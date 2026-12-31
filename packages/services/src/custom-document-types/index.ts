import Decimal from "decimal.js";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@coridawn/db";
import {
  compileAndVerifyBlueprint,
  compileBlueprintToKernelInput,
  createAndPostVoucher,
  type DocumentTypeBlueprint,
  type VoucherType,
} from "@coridawn/kernel";
import {
  assertCompanyWriteAllowed,
  assertCustomDocumentTypesEntitled,
} from "../billing/entitlements";
import {
  buildCustomFieldValuesValidator,
  CreateCustomDocumentTypeSchema,
  UpdateCustomDocumentTypeSchema,
  type CreateCustomDocumentTypeInput,
  type CustomBaseVoucherType,
  type CustomDocCategory,
  type CustomDocumentLayout,
  type CustomDocumentTypeRecord,
  type CustomPostingRules,
  type UpdateCustomDocumentTypeInput,
} from "./schema";

const pgClient = createSql();

export class CustomDocumentTypeNotFoundError extends Error {
  readonly status = 404;
  constructor(message = "Custom document type not found.") {
    super(message);
    this.name = "CustomDocumentTypeNotFoundError";
  }
}

export class CustomDocumentTypeValidationError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = "CustomDocumentTypeValidationError";
  }
}

export class CustomDocumentTypeConflictError extends Error {
  readonly status = 409;
  constructor(message: string) {
    super(message);
    this.name = "CustomDocumentTypeConflictError";
  }
}

function toRecord(
  row: typeof schema.customDocumentType.$inferSelect,
): CustomDocumentTypeRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    code: row.code,
    name: row.name,
    description: row.description,
    category: row.category as CustomDocCategory,
    baseVoucherType: row.baseVoucherType as CustomBaseVoucherType,
    prefix: row.prefix,
    numberingFormat: row.numberingFormat,
    iconName: row.iconName,
    layoutJson: row.layoutJson as CustomDocumentLayout,
    postingRulesJson: row.postingRulesJson as CustomPostingRules,
    blueprintJson: (row.blueprintJson as DocumentTypeBlueprint | null) ?? null,
    postingGraphJson:
      (row.postingGraphJson as { nodes: unknown[]; edges: unknown[] } | null) ??
      null,
    isSystem: row.isSystem ?? false,
    schemaVersion: row.schemaVersion ?? 1,
    aiGenerated: row.aiGenerated ?? false,
    sourceTemplateCode: row.sourceTemplateCode ?? null,
    status: row.status as "draft" | "active" | "archived",
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listCustomDocumentTypes(
  scope: Pick<ReportScope, "companyId" | "userId">,
  options?: {
    status?: "draft" | "active" | "archived" | "all";
    requireEntitled?: boolean;
  },
): Promise<CustomDocumentTypeRecord[]> {
  if (options?.requireEntitled) {
    await assertCustomDocumentTypesEntitled(scope.companyId);
  }
  const statusFilter = options?.status ?? "all";
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const cond =
      statusFilter === "all"
        ? eq(schema.customDocumentType.companyId, scope.companyId)
        : and(
            eq(schema.customDocumentType.companyId, scope.companyId),
            eq(schema.customDocumentType.status, statusFilter),
          );
    const rows = await tx
      .select()
      .from(schema.customDocumentType)
      .where(cond)
      .orderBy(asc(schema.customDocumentType.name));
    return rows.map(toRecord);
  });
}

export async function getCustomDocumentTypeById(
  scope: Pick<ReportScope, "companyId" | "userId">,
  id: string,
  options?: { requireEntitled?: boolean },
): Promise<CustomDocumentTypeRecord | null> {
  if (options?.requireEntitled) {
    await assertCustomDocumentTypesEntitled(scope.companyId);
  }
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [row] = await tx
      .select()
      .from(schema.customDocumentType)
      .where(
        and(
          eq(schema.customDocumentType.companyId, scope.companyId),
          eq(schema.customDocumentType.id, id),
        ),
      )
      .limit(1);
    return row ? toRecord(row) : null;
  });
}

export async function getCustomDocumentTypeByCode(
  scope: Pick<ReportScope, "companyId" | "userId">,
  code: string,
  options?: { requireEntitled?: boolean },
): Promise<CustomDocumentTypeRecord | null> {
  if (options?.requireEntitled) {
    await assertCustomDocumentTypesEntitled(scope.companyId);
  }
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [row] = await tx
      .select()
      .from(schema.customDocumentType)
      .where(
        and(
          eq(schema.customDocumentType.companyId, scope.companyId),
          eq(schema.customDocumentType.code, code.trim().toLowerCase()),
        ),
      )
      .limit(1);
    return row ? toRecord(row) : null;
  });
}

function formatZodIssues(err: {
  issues: Array<{ path: (string | number | symbol)[]; message: string }>;
}): string {
  return err.issues
    .map((issue) =>
      issue.path.length > 0
        ? `${issue.path.join(".")}: ${issue.message}`
        : issue.message,
    )
    .join("; ");
}

export async function createCustomDocumentType(
  scope: Pick<ReportScope, "companyId" | "userId">,
  rawInput: CreateCustomDocumentTypeInput,
): Promise<CustomDocumentTypeRecord> {
  await assertCustomDocumentTypesEntitled(scope.companyId);
  await assertCompanyWriteAllowed(scope.companyId);

  const parsed = CreateCustomDocumentTypeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new CustomDocumentTypeValidationError(formatZodIssues(parsed.error));
  }
  const input = parsed.data;

  // Guard duplicate field keys inside layout
  const seenKeys = new Set<string>();
  for (const field of input.layoutJson.fields) {
    if (seenKeys.has(field.key)) {
      throw new CustomDocumentTypeValidationError(
        `Duplicate field key '${field.key}' in layout.`,
      );
    }
    seenKeys.add(field.key);
  }

  // Verify DAG acyclicity and zero-sum balance before publishing active v2 blueprints
  if (input.status === "active" && input.blueprintJson) {
    const compiled = compileAndVerifyBlueprint(input.blueprintJson, {
      sampleValues: input.blueprintJson.sampleValues,
      verifyAllBranches: true,
    });
    if (!compiled.ok) {
      throw new CustomDocumentTypeValidationError(
        compiled.errors[0]?.message ??
          "Document blueprint failed zero-sum verification.",
      );
    }
  }

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [existing] = await tx
      .select({ id: schema.customDocumentType.id })
      .from(schema.customDocumentType)
      .where(
        and(
          eq(schema.customDocumentType.companyId, scope.companyId),
          eq(schema.customDocumentType.code, input.code),
        ),
      )
      .limit(1);
    if (existing) {
      throw new CustomDocumentTypeConflictError(
        `A custom document type with code '${input.code}' already exists.`,
      );
    }

    const [created] = await tx
      .insert(schema.customDocumentType)
      .values({
        companyId: scope.companyId,
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        category: input.category,
        baseVoucherType: input.baseVoucherType,
        prefix: input.prefix,
        numberingFormat: input.numberingFormat,
        iconName: input.iconName,
        layoutJson: input.layoutJson,
        postingRulesJson: input.postingRulesJson,
        blueprintJson: input.blueprintJson ?? null,
        postingGraphJson:
          input.postingGraphJson ??
          (input.blueprintJson
            ? {
                nodes: input.blueprintJson.nodes,
                edges: input.blueprintJson.edges,
              }
            : null),
        isSystem: false,
        schemaVersion: input.schemaVersion ?? (input.blueprintJson ? 2 : 1),
        aiGenerated: input.aiGenerated ?? false,
        sourceTemplateCode: input.sourceTemplateCode ?? null,
        status: input.status,
        createdBy: scope.userId,
      })
      .returning();

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "custom_document_type.create",
      entityType: "custom_document_type",
      entityId: created!.id,
      changes: { code: created!.code, name: created!.name },
    });

    return toRecord(created!);
  });
}

export async function updateCustomDocumentType(
  scope: Pick<ReportScope, "companyId" | "userId">,
  id: string,
  rawInput: UpdateCustomDocumentTypeInput,
): Promise<CustomDocumentTypeRecord> {
  await assertCustomDocumentTypesEntitled(scope.companyId);
  await assertCompanyWriteAllowed(scope.companyId);

  const parsed = UpdateCustomDocumentTypeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new CustomDocumentTypeValidationError(formatZodIssues(parsed.error));
  }
  const input = parsed.data;

  if (input.layoutJson) {
    const seenKeys = new Set<string>();
    for (const field of input.layoutJson.fields) {
      if (seenKeys.has(field.key)) {
        throw new CustomDocumentTypeValidationError(
          `Duplicate field key '${field.key}' in layout.`,
        );
      }
      seenKeys.add(field.key);
    }
  }

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.customDocumentType)
      .where(
        and(
          eq(schema.customDocumentType.companyId, scope.companyId),
          eq(schema.customDocumentType.id, id),
        ),
      )
      .limit(1);
    if (!existing) {
      throw new CustomDocumentTypeNotFoundError();
    }

    if (input.code && input.code !== existing.code) {
      const [collision] = await tx
        .select({ id: schema.customDocumentType.id })
        .from(schema.customDocumentType)
        .where(
          and(
            eq(schema.customDocumentType.companyId, scope.companyId),
            eq(schema.customDocumentType.code, input.code),
          ),
        )
        .limit(1);
      if (collision) {
        throw new CustomDocumentTypeConflictError(
          `A custom document type with code '${input.code}' already exists.`,
        );
      }
    }

    if (
      (input.status === "active" ||
        (input.status === undefined && existing.status === "active")) &&
      input.blueprintJson
    ) {
      const compiled = compileAndVerifyBlueprint(input.blueprintJson, {
        sampleValues: input.blueprintJson.sampleValues,
        verifyAllBranches: true,
      });
      if (!compiled.ok) {
        throw new CustomDocumentTypeValidationError(
          compiled.errors[0]?.message ??
            "Document blueprint failed zero-sum verification.",
        );
      }
    }

    const [updated] = await tx
      .update(schema.customDocumentType)
      .set({
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.baseVoucherType !== undefined
          ? { baseVoucherType: input.baseVoucherType }
          : {}),
        ...(input.prefix !== undefined ? { prefix: input.prefix } : {}),
        ...(input.numberingFormat !== undefined
          ? { numberingFormat: input.numberingFormat }
          : {}),
        ...(input.iconName !== undefined ? { iconName: input.iconName } : {}),
        ...(input.layoutJson !== undefined
          ? { layoutJson: input.layoutJson }
          : {}),
        ...(input.postingRulesJson !== undefined
          ? { postingRulesJson: input.postingRulesJson }
          : {}),
        ...(input.blueprintJson !== undefined
          ? { blueprintJson: input.blueprintJson }
          : {}),
        ...(input.postingGraphJson !== undefined
          ? { postingGraphJson: input.postingGraphJson }
          : input.blueprintJson
            ? {
                postingGraphJson: {
                  nodes: input.blueprintJson.nodes,
                  edges: input.blueprintJson.edges,
                },
              }
            : {}),
        ...(input.schemaVersion !== undefined
          ? { schemaVersion: input.schemaVersion }
          : {}),
        ...(input.aiGenerated !== undefined
          ? { aiGenerated: input.aiGenerated }
          : {}),
        ...(input.sourceTemplateCode !== undefined
          ? { sourceTemplateCode: input.sourceTemplateCode }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.customDocumentType.companyId, scope.companyId),
          eq(schema.customDocumentType.id, id),
        ),
      )
      .returning();

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "custom_document_type.update",
      entityType: "custom_document_type",
      entityId: id,
      changes: { code: updated!.code, name: updated!.name },
    });

    return toRecord(updated!);
  });
}

export async function deleteCustomDocumentType(
  scope: Pick<ReportScope, "companyId" | "userId">,
  id: string,
): Promise<{ id: string }> {
  await assertCustomDocumentTypesEntitled(scope.companyId);
  await assertCompanyWriteAllowed(scope.companyId);

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [existing] = await tx
      .select({ id: schema.customDocumentType.id })
      .from(schema.customDocumentType)
      .where(
        and(
          eq(schema.customDocumentType.companyId, scope.companyId),
          eq(schema.customDocumentType.id, id),
        ),
      )
      .limit(1);
    if (!existing) {
      throw new CustomDocumentTypeNotFoundError();
    }

    await tx
      .delete(schema.customDocumentType)
      .where(
        and(
          eq(schema.customDocumentType.companyId, scope.companyId),
          eq(schema.customDocumentType.id, id),
        ),
      );

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "custom_document_type.delete",
      entityType: "custom_document_type",
      entityId: id,
      changes: { deleted: true },
    });

    return { id };
  });
}

export interface PostCustomDocumentVoucherInput {
  documentTypeId: string;
  date: string;
  debitAccountId?: string | null;
  creditAccountId?: string | null;
  amount: string;
  narration?: string | null;
  referenceNo?: string | null;
  customFields: Record<string, unknown>;
}

export interface CustomVoucherPayload {
  documentTypeId: string;
  documentTypeCode: string;
  documentTypeName: string;
  prefix: string;
  values: Record<string, unknown>;
  fieldsMeta: Array<{
    key: string;
    label: string;
    type: string;
  }>;
}

export async function postCustomDocumentVoucher(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: PostCustomDocumentVoucherInput,
): Promise<{ id: string; voucherNumber: string }> {
  await assertCustomDocumentTypesEntitled(scope.companyId);
  await assertCompanyWriteAllowed(scope.companyId);

  let amountDec: Decimal;
  try {
    amountDec = new Decimal((input.amount ?? "").toString().trim() || "0");
  } catch {
    throw new CustomDocumentTypeValidationError(
      "Amount must be a valid decimal string.",
    );
  }
  if (!amountDec.isFinite() || amountDec.lte(0)) {
    throw new CustomDocumentTypeValidationError(
      "Amount must be greater than 0.00.",
    );
  }
  const amountStr = amountDec.toFixed(2);

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [docTypeRow] = await tx
      .select()
      .from(schema.customDocumentType)
      .where(
        and(
          eq(schema.customDocumentType.companyId, scope.companyId),
          eq(schema.customDocumentType.id, input.documentTypeId),
        ),
      )
      .limit(1);

    if (!docTypeRow) {
      throw new CustomDocumentTypeNotFoundError();
    }
    const docType = toRecord(docTypeRow);
    if (docType.status === "archived") {
      throw new CustomDocumentTypeValidationError(
        "Archived custom document types cannot post new vouchers.",
      );
    }

    const validator = buildCustomFieldValuesValidator(docType.layoutJson);
    const validatedFields = validator.safeParse(input.customFields ?? {});
    if (!validatedFields.success) {
      throw new CustomDocumentTypeValidationError(
        formatZodIssues(validatedFields.error),
      );
    }

    const rules = docType.postingRulesJson;
    const debitAccountId = rules.allowAccountOverride
      ? (input.debitAccountId ?? rules.defaultDebitAccountId)
      : (rules.defaultDebitAccountId ?? input.debitAccountId);
    const creditAccountId = rules.allowAccountOverride
      ? (input.creditAccountId ?? rules.defaultCreditAccountId)
      : (rules.defaultCreditAccountId ?? input.creditAccountId);

    const hasCompoundBlueprint =
      Boolean(docType.blueprintJson?.nodes?.length) &&
      (docType.blueprintJson?.nodes.filter(
        (n) => n.type === "debit_leg" || n.type === "credit_leg",
      ).length ?? 0) > 2;

    if (!hasCompoundBlueprint) {
      if (!debitAccountId || !creditAccountId) {
        throw new CustomDocumentTypeValidationError(
          "Both Debit and Credit accounts are required to post this document.",
        );
      }
      if (debitAccountId === creditAccountId) {
        throw new CustomDocumentTypeValidationError(
          "Debit and Credit accounts must be different.",
        );
      }
    }

    // Generate next unique <= 16-char GST-safe custom document voucher number inside tx
    const countRows = await tx.execute<{ cnt: number }>(sql`
      SELECT COUNT(*)::int AS cnt
      FROM voucher
      WHERE company_id = ${scope.companyId}::uuid
        AND custom_document_type_id = ${docType.id}::uuid
    `);
    let seq = (countRows[0]?.cnt ?? 0) + 1;
    const safePrefix =
      docType.prefix.replace(/[^A-Z0-9]/g, "").slice(0, 8) || "CDOC";
    let voucherNumber = `${safePrefix}-${String(seq).padStart(4, "0")}`;
    // Guarantee no collision within voucherType
    while (true) {
      const collision = await tx.execute<{ id: string }>(sql`
        SELECT id::text
        FROM voucher
        WHERE company_id = ${scope.companyId}::uuid
          AND voucher_type = ${docType.baseVoucherType}
          AND voucher_number = ${voucherNumber}
          AND status = 'posted'
          AND is_cancelled = false
        LIMIT 1
      `);
      if (collision.length === 0) break;
      seq += 1;
      voucherNumber = `${safePrefix}-${String(seq).padStart(4, "0")}`;
    }

    const derivedNarration =
      (input.narration ?? "").trim() ||
      (rules.narrationFieldKey &&
      typeof validatedFields.data[rules.narrationFieldKey] === "string"
        ? String(validatedFields.data[rules.narrationFieldKey]).trim()
        : "") ||
      `${docType.name} (${voucherNumber})`;

    let linesToPost = [
      {
        accountId: debitAccountId!,
        debit: amountStr,
        credit: "0.00",
        narration: `${docType.name}: ${voucherNumber}`,
      },
      {
        accountId: creditAccountId!,
        debit: "0.00",
        credit: amountStr,
        narration: `${docType.name}: ${voucherNumber}`,
      },
    ];
    let stockLinesToPost: Array<{
      stockItemId?: string | null;
      stockItemName: string;
      godownId?: string | null;
      quantity: string;
      rate: string;
      amount: string;
      isDeemedPositive: boolean;
    }> = [];

    if (hasCompoundBlueprint && docType.blueprintJson) {
      try {
        const compiled = compileBlueprintToKernelInput(docType.blueprintJson, {
          values: validatedFields.data,
          fallbackDebitAccountId: debitAccountId,
          fallbackCreditAccountId: creditAccountId,
        });
        if (compiled.lines.length >= 2) {
          linesToPost = compiled.lines;
        }
        stockLinesToPost = compiled.stockLines;
      } catch (err) {
        throw new CustomDocumentTypeValidationError(
          err instanceof Error
            ? err.message
            : "Failed to compile document blueprint for posting.",
        );
      }
    }

    const posted = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: docType.baseVoucherType as VoucherType,
      voucherNumber,
      customVoucherNumber: true,
      date: input.date,
      narration: derivedNarration,
      referenceNo: input.referenceNo ?? null,
      lines: linesToPost,
      stockLines: stockLinesToPost,
    });

    const customPayload: CustomVoucherPayload = {
      documentTypeId: docType.id,
      documentTypeCode: docType.code,
      documentTypeName: docType.name,
      prefix: docType.prefix,
      values: validatedFields.data,
      fieldsMeta: docType.layoutJson.fields
        .filter((f) => f.type !== "divider")
        .map((f) => ({ key: f.key, label: f.label, type: f.type })),
    };

    await tx
      .update(schema.voucher)
      .set({
        customDocumentTypeId: docType.id,
        customFieldsJson: customPayload,
        voucherTypeName: docType.name,
      })
      .where(
        and(
          eq(schema.voucher.companyId, scope.companyId),
          eq(schema.voucher.id, posted.id),
        ),
      );

    return { id: posted.id, voucherNumber: posted.voucherNumber };
  });
}

export async function listCustomDocumentVoucherCounts(
  scope: Pick<ReportScope, "companyId" | "userId">,
): Promise<Record<string, number>> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx
      .select({
        docId: schema.voucher.customDocumentTypeId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, scope.companyId),
          sql`${schema.voucher.customDocumentTypeId} IS NOT NULL`,
        ),
      )
      .groupBy(schema.voucher.customDocumentTypeId)
      .orderBy(desc(sql`count(*)`));
    const map: Record<string, number> = {};
    for (const r of rows) {
      if (r.docId) map[r.docId] = r.cnt;
    }
    return map;
  });
}

export async function listSystemVoucherCounts(
  scope: Pick<ReportScope, "companyId" | "userId">,
): Promise<Record<string, number>> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx
      .select({
        voucherType: schema.voucher.voucherType,
        cnt: sql<number>`count(*)::int`,
      })
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, scope.companyId),
          sql`${schema.voucher.customDocumentTypeId} IS NULL`,
        ),
      )
      .groupBy(schema.voucher.voucherType);
    const map: Record<string, number> = {};
    for (const r of rows) {
      if (r.voucherType) map[r.voucherType] = r.cnt;
    }
    return map;
  });
}

export * from "./schema";
