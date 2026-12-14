import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import {
  assertCustomDocumentTypesEntitled,
  checkCustomDocumentTypesEntitlement,
  EntitlementError,
} from "../billing/entitlements";
import {
  createCustomDocumentType,
  CustomDocumentTypeValidationError,
  deleteCustomDocumentType,
  getCustomDocumentTypeById,
  listCustomDocumentTypes,
  postCustomDocumentVoucher,
  STARTER_TEMPLATES,
} from "../custom-document-types";
import { createTransactionService, ENTRY_FLOWS } from "../transactions";

const sql = createSql();
const txService = createTransactionService();

describe("Wave 4 (wh-u4): Paid-Plan Custom Document Types, RLS & Balanced Posting", () => {
  let trialCompanyId: string;
  let proCompanyId: string;
  const userId = `user_u4_${randomUUID().slice(0, 8)}`;
  let cashAccId: string;
  let expenseAccId: string;
  const origBilling = process.env.BILLING_ENABLED;

  const proScope = (): ReportScope => ({
    companyId: proCompanyId,
    userId,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  const trialScope = (): ReportScope => ({
    companyId: trialCompanyId,
    userId,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    process.env.BILLING_ENABLED = "true";

    const [trialCo] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, is_demo)
      VALUES ('Wave4 Trial Co', ${userId}, '27', '2026-04-01', false)
      RETURNING id
    `;
    trialCompanyId = trialCo!.id;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${trialCompanyId}, ${userId}, 'owner', true)`;

    const [proCo] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, is_demo)
      VALUES ('Wave4 Paid Pro Co', ${userId}, '27', '2026-04-01', false)
      RETURNING id
    `;
    proCompanyId = proCo!.id;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${proCompanyId}, ${userId}, 'owner', true)`;

    await withTenantTx(sql, proCompanyId, userId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId: proCompanyId, userId });
    });

    // Ensure a paid active 'pro' subscription row exists for proCompanyId and a trialing row for trialCompanyId
    const [starterPlan] =
      await sql`SELECT id FROM plan WHERE name = 'starter' LIMIT 1`;
    const [proPlan] = await sql`SELECT id FROM plan WHERE name = 'pro' LIMIT 1`;
    if (!starterPlan || !proPlan) {
      await sql`
        INSERT INTO plan (name, display_name, sort_order)
        VALUES ('starter', 'Starter', 1), ('pro', 'Pro', 3)
        ON CONFLICT (name) DO NOTHING
      `;
    }
    const [starterRow] =
      await sql`SELECT id FROM plan WHERE name = 'starter' LIMIT 1`;
    const [proRow] = await sql`SELECT id FROM plan WHERE name = 'pro' LIMIT 1`;

    await sql`
      INSERT INTO subscription (company_id, plan_id, interval, status, trial_ends_at)
      VALUES (${trialCompanyId}::uuid, ${starterRow!.id}::uuid, 'monthly', 'trialing', NOW() + interval '10 days')
    `;
    await sql`
      INSERT INTO subscription (company_id, plan_id, interval, status, current_period_start, current_period_end)
      VALUES (${proCompanyId}::uuid, ${proRow!.id}::uuid, 'monthly', 'active', NOW() - interval '1 day', NOW() + interval '29 days')
    `;

    const accounts = await txService.listAccounts(proScope());
    cashAccId = accounts.find((a) => a.name === "Cash")!.id;
    expenseAccId = accounts.find((a) => a.nature === "expense")!.id;
  });

  afterAll(async () => {
    if (origBilling === undefined) {
      delete process.env.BILLING_ENABLED;
    } else {
      process.env.BILLING_ENABLED = origBilling;
    }
    if (trialCompanyId) {
      await sql`DELETE FROM subscription WHERE company_id = ${trialCompanyId}::uuid`;
      await sql`DELETE FROM company WHERE id = ${trialCompanyId}::uuid`;
    }
    if (proCompanyId) {
      await sql`DELETE FROM subscription WHERE company_id = ${proCompanyId}::uuid`;
      await sql`DELETE FROM company WHERE id = ${proCompanyId}::uuid`;
    }
    await sql.end();
  });

  it("blocks free/trial workspaces with EntitlementError (HTTP 403) and allows active Pro", async () => {
    const trialCheck =
      await checkCustomDocumentTypesEntitlement(trialCompanyId);
    expect(trialCheck.allowed).toBe(false);
    expect(trialCheck.isTrial).toBe(true);

    await expect(
      assertCustomDocumentTypesEntitled(trialCompanyId),
    ).rejects.toThrow(EntitlementError);

    const pcv = STARTER_TEMPLATES[0]!;
    await expect(
      createCustomDocumentType(trialScope(), {
        code: pcv.code,
        name: pcv.name,
        description: pcv.description,
        category: pcv.category,
        baseVoucherType: pcv.baseVoucherType,
        prefix: pcv.prefix,
        numberingFormat: "{PREFIX}-{SEQ:4}",
        iconName: "file-text",
        layoutJson: pcv.layoutJson,
        postingRulesJson: pcv.postingRulesJson,
        status: "active",
      }),
    ).rejects.toMatchObject({ status: 403, code: "PLAN_UPGRADE_REQUIRED" });

    const proCheck = await checkCustomDocumentTypesEntitlement(proCompanyId);
    expect(proCheck.allowed).toBe(true);
    expect(proCheck.planName).toBe("pro");
  });

  it("enforces app-role RLS tenant isolation and Zod validation on custom document types", async () => {
    const pcv = STARTER_TEMPLATES[0]!;
    const created = await createCustomDocumentType(proScope(), {
      code: pcv.code,
      name: pcv.name,
      description: pcv.description,
      category: pcv.category,
      baseVoucherType: pcv.baseVoucherType,
      prefix: pcv.prefix,
      numberingFormat: "{PREFIX}-{SEQ:4}",
      iconName: "file-text",
      layoutJson: pcv.layoutJson,
      postingRulesJson: {
        ...pcv.postingRulesJson,
        defaultDebitAccountId: expenseAccId,
        defaultCreditAccountId: cashAccId,
      },
      status: "active",
    });

    expect(created.code).toBe("petty-cash-voucher");

    // Cross-tenant read/delete blocked under withTenantTx (app RLS role)
    const crossList = await listCustomDocumentTypes(trialScope());
    expect(crossList.some((d) => d.id === created.id)).toBe(false);

    const crossGet = await getCustomDocumentTypeById(trialScope(), created.id);
    expect(crossGet).toBeNull();

    // Missing required runtime field rejected before posting
    await expect(
      postCustomDocumentVoucher(proScope(), {
        documentTypeId: created.id,
        date: "2026-06-15",
        debitAccountId: expenseAccId,
        creditAccountId: cashAccId,
        amount: "450.00",
        customFields: {
          payee_name: "", // required
          expense_purpose: "Conveyance",
          amount: "450.00",
        },
      }),
    ).rejects.toThrow(CustomDocumentTypeValidationError);

    // Post balanced Petty Cash Voucher
    const posted = await postCustomDocumentVoucher(proScope(), {
      documentTypeId: created.id,
      date: "2026-06-15",
      debitAccountId: expenseAccId,
      creditAccountId: cashAccId,
      amount: "450.00",
      narration: "Local courier charges paid in petty cash",
      referenceNo: "SLIP-99",
      customFields: {
        payee_name: "Ramesh Kumar",
        expense_purpose: "Courier & Postage",
        amount: "450.00",
        receipt_ref: "SLIP-99",
        approved_by: "Anita",
        remarks: "Urgent documents dispatch",
      },
    });

    expect(posted.voucherNumber).toMatch(/^PCV-0001$/);

    const [vRow] = await sql`
      SELECT status, custom_document_type_id::text, custom_fields_json
      FROM voucher
      WHERE id = ${posted.id}::uuid AND company_id = ${proCompanyId}::uuid
    `;
    expect(vRow?.status).toBe("posted");
    expect(vRow?.custom_document_type_id).toBe(created.id);
    const cf = vRow?.custom_fields_json as {
      values: Record<string, unknown>;
    };
    expect(cf.values.payee_name).toBe("Ramesh Kumar");

    const lineRows = await sql`
      SELECT debit::text, credit::text
      FROM voucher_line
      WHERE voucher_id = ${posted.id}::uuid AND company_id = ${proCompanyId}::uuid
    `;
    let sumDr = new Decimal(0);
    let sumCr = new Decimal(0);
    for (const l of lineRows) {
      sumDr = sumDr.plus(l.debit);
      sumCr = sumCr.plus(l.credit);
    }
    expect(sumDr.toFixed(2)).toBe("450.00");
    expect(sumCr.toFixed(2)).toBe("450.00");

    // Amending a posted custom-document voucher via amendFlow must preserve custom_document_type_id, custom_fields_json & voucher_type_name
    const paymentFlow = ENTRY_FLOWS.find((f) => f.id === "money-out")!;
    const amended = await txService.amendFlow(proScope(), posted.id, {
      flow: paymentFlow,
      partyAccountId: expenseAccId,
      cashAccountId: cashAccId,
      toAccountId: "",
      date: "2026-06-16" as IsoDate,
      dueDate: null,
      creditPeriodDays: null,
      narration: "Amended courier charges",
      reference: "SLIP-99",
      items: [],
      journal: [],
      amount: "500.00",
      allocations: [],
      stock: [],
    });
    const [amendedRow] = await sql`
      SELECT status, custom_document_type_id::text, voucher_type_name, custom_fields_json
      FROM voucher
      WHERE id = ${amended.voucherId}::uuid AND company_id = ${proCompanyId}::uuid
    `;
    expect(amendedRow?.status).toBe("posted");
    expect(amendedRow?.custom_document_type_id).toBe(created.id);
    expect(amendedRow?.voucher_type_name).toBe("Petty Cash Voucher");
    expect(
      (amendedRow?.custom_fields_json as { values: Record<string, unknown> })
        .values.payee_name,
    ).toBe("Ramesh Kumar");

    // Verify cannot delete without entitlement
    await expect(
      deleteCustomDocumentType(trialScope(), created.id),
    ).rejects.toThrow(EntitlementError);
  });
});
