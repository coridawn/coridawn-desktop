import assert from "node:assert/strict";
import crypto from "node:crypto";
import { before, beforeEach, describe, it, mock } from "node:test";
import { NextRequest } from "next/server";

const mockState = {
  tenantRole: "viewer",
  linkRows: [] as Array<Record<string, unknown>>,
  recordPaymentCalls: [] as Array<Record<string, unknown>>,
  txExecutedSql: [] as string[],
};

function signedWebhookRequest(
  bodyObj: unknown,
  secretKey: string,
): NextRequest {
  const rawBody = JSON.stringify(bodyObj);
  const timestamp = `${Date.now()}`;
  const sig = crypto
    .createHmac("sha256", secretKey)
    .update(`${timestamp}${rawBody}`)
    .digest("base64");
  return new NextRequest(
    "http://localhost:3000/api/vouchers/webhook/cashfree",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-timestamp": timestamp,
        "x-webhook-signature": sig,
      },
      body: rawBody,
    },
  );
}

describe("Wave 1A app security & Cashfree webhook guards", () => {
  let writeGateFn: typeof import("../../../lib/tenant-gate").writeGate;
  let cashfreeWebhookPost: typeof import("../vouchers/webhook/cashfree/route").POST;
  let verifyCashfreeSig: typeof import("../vouchers/webhook/cashfree/route").verifyCashfreeSignature;
  let invitationsPost: typeof import("../invitations/route").POST;
  let invitationsDelete: typeof import("../invitations/route").DELETE;
  let receiptGet: typeof import("../vouchers/receipt/route").GET;

  before(async () => {
    process.env.CASHFREE_SECRET_KEY = "cf_secret_wave1a_test";

    const actualDb = await import("@coridawn/db");
    const actualServices = await import("@coridawn/services");
    const actualTx = await import("@coridawn/services/transactions");

    const resolveTenantMock = async () => ({
      ok: true as const,
      tenant: {
        companyId: "00000000-0000-0000-0000-000000000001",
        userId: "user-1",
        role: mockState.tenantRole,
        legalName: "Test Co",
        tradeName: "Test Co",
        handle: "test-co",
        gstin: null,
        stateCode: "27",
        booksBeginDate: "2026-04-01",
        cpcEnabled: false,
      },
    });
    const reportScopeMock = (
      tenant: { companyId: string; userId: string },
      period: unknown,
    ) => ({
      companyId: tenant.companyId,
      userId: tenant.userId,
      period,
    });

    mock.module("../../../lib/tenant-context", {
      namedExports: {
        resolveTenant: resolveTenantMock,
        reportScope: reportScopeMock,
      },
    });
    mock.module("../../../lib/request-security", {
      namedExports: {
        isTrustedAppOrigin: () => true,
      },
    });
    mock.module("../../../lib/vouchers/document-viewmodel", {
      namedExports: {
        loadVoucherDocumentViewModel: async () => null,
        renderVoucherPdfBuffer: () => Buffer.from("%PDF-1.4"),
      },
    });

    const executeMock = async (queryObj: unknown) => {
      mockState.txExecutedSql.push(String(queryObj));
      return [{ id: "22222222-2222-2222-2222-222222222222" }];
    };
    const sqlClient = Object.assign(async () => mockState.linkRows, {});
    mock.module("@coridawn/db", {
      namedExports: {
        ...actualDb,
        createSql: () => sqlClient,
        withTenantTx: async (
          _sql: unknown,
          _cid: string,
          _uid: string,
          fn: (tx: { execute: typeof executeMock }) => Promise<unknown>,
        ) => fn({ execute: executeMock }),
      },
    });

    mock.module("@coridawn/services", {
      namedExports: {
        ...actualServices,
        assertCompanyWriteAllowed: async () => undefined,
        assertPlanFeature: async () => undefined,
      },
    });

    mock.module("@coridawn/services/transactions", {
      namedExports: {
        ...actualTx,
        recordVoucherPaymentInTx: async (
          _tx: unknown,
          input: Record<string, unknown>,
        ) => {
          mockState.recordPaymentCalls.push(input);
          return {
            receiptVoucherId: "rcpt-1",
            receiptVoucherNumber: "RCPT-0001",
            voucherType: "receipt" as const,
            paidAmount: String(input.amount),
            linkStatus: "partially_paid" as const,
            totalPaidOnLink: String(input.amount),
          };
        },
      },
    });

    ({ writeGate: writeGateFn } = await import("../../../lib/tenant-gate"));
    ({ POST: cashfreeWebhookPost, verifyCashfreeSignature: verifyCashfreeSig } =
      await import("../vouchers/webhook/cashfree/route"));
    ({ POST: invitationsPost, DELETE: invitationsDelete } =
      await import("../invitations/route"));
    ({ GET: receiptGet } = await import("../vouchers/receipt/route"));
  });

  beforeEach(() => {
    mockState.tenantRole = "viewer";
    mockState.linkRows = [];
    mockState.recordPaymentCalls = [];
    mockState.txExecutedSql = [];
  });

  it("SEC-01: invitations POST & DELETE return 403 for viewer, staff, and ca_auditor", async () => {
    for (const role of ["viewer", "staff", "ca_auditor"]) {
      mockState.tenantRole = role;
      const postRes = await invitationsPost(
        new Request("http://localhost:3000/api/invitations", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: "x@example.com", role: "owner" }),
        }),
      );
      assert.equal(postRes.status, 403, `POST should deny ${role}`);

      const delRes = await invitationsDelete(
        new Request("http://localhost:3000/api/invitations?id=inv-1", {
          method: "DELETE",
        }),
      );
      assert.equal(delRes.status, 403, `DELETE should deny ${role}`);
    }
  });

  it("SEC-02: writeGate blocks ca_auditor and viewer, and enforces voucher:reverse & settings:manage on staff", async () => {
    mockState.tenantRole = "ca_auditor";
    const caRes = await writeGateFn("voucher:post");
    assert.equal(caRes.ok, false);
    if (!caRes.ok) assert.equal(caRes.code, "ROLE_FORBIDDEN");

    mockState.tenantRole = "viewer";
    const viewerRes = await writeGateFn();
    assert.equal(viewerRes.ok, false);
    if (!viewerRes.ok) assert.equal(viewerRes.code, "ROLE_FORBIDDEN");

    mockState.tenantRole = "staff";
    assert.equal((await writeGateFn("voucher:post")).ok, true);
    const staffReverse = await writeGateFn("voucher:reverse");
    assert.equal(staffReverse.ok, false);
    if (!staffReverse.ok) assert.equal(staffReverse.code, "ROLE_FORBIDDEN");

    const staffSettings = await writeGateFn("settings:manage");
    assert.equal(staffSettings.ok, false);
    if (!staffSettings.ok) assert.equal(staffSettings.code, "ROLE_FORBIDDEN");
  });

  it("SEC-03: Cashfree webhook ignores non-PAID status, handles EXPIRED, and posts kernel receipt only on PAID", async () => {
    const secret = process.env.CASHFREE_SECRET_KEY!;
    assert.equal(verifyCashfreeSig("{}", "123", "bad", secret), false);

    mockState.linkRows = [
      {
        id: "11111111-1111-1111-1111-111111111111",
        company_id: "00000000-0000-0000-0000-000000000001",
        status: "active",
        voucher_id: "22222222-2222-2222-2222-222222222222",
        voucher_number: "INV-001",
        amount: "1000.00",
        paid_amount: "0.00",
      },
    ];

    const failedRes = await cashfreeWebhookPost(
      signedWebhookRequest(
        {
          type: "PAYMENT_LINK_EVENT",
          data: {
            link_id: "cf_test_1",
            link_status: "ACTIVE",
            link_amount: 1000,
          },
        },
        secret,
      ),
    );
    assert.equal(failedRes.status, 200);
    assert.deepEqual(await failedRes.json(), { ok: true, ignored: true });
    assert.equal(mockState.recordPaymentCalls.length, 0);

    const expiredRes = await cashfreeWebhookPost(
      signedWebhookRequest(
        {
          type: "PAYMENT_LINK_EVENT",
          data: { link_id: "cf_test_1", link_status: "EXPIRED" },
        },
        secret,
      ),
    );
    assert.equal(expiredRes.status, 200);
    assert.deepEqual(await expiredRes.json(), { ok: true, status: "expired" });
    assert.equal(mockState.recordPaymentCalls.length, 0);

    const paidRes = await cashfreeWebhookPost(
      signedWebhookRequest(
        {
          type: "PAYMENT_LINK_EVENT",
          data: { link_id: "cf_test_1", link_status: "PAID", link_amount: 200 },
        },
        secret,
      ),
    );
    assert.equal(paidRes.status, 200);
    assert.deepEqual(await paidRes.json(), {
      ok: true,
      status: "partially_paid",
      receiptVoucherId: "rcpt-1",
    });
    assert.equal(mockState.recordPaymentCalls.length, 1);
    assert.equal(mockState.recordPaymentCalls[0]!.amount, "200.00");
    assert.equal(mockState.recordPaymentCalls[0]!.mode, "cashfree");
  });

  it("SEC-03: receipt route returns 403 when payment link is not fully paid", async () => {
    mockState.linkRows = [
      {
        companyId: "00000000-0000-0000-0000-000000000001",
        createdBy: "user-1",
        voucherId: "22222222-2222-2222-2222-222222222222",
        voucherNumber: "INV-001",
        status: "partially_paid",
      },
    ];
    const res = await receiptGet(
      new NextRequest(
        "http://localhost:3000/api/vouchers/receipt?token=cf_test_1",
      ),
    );
    assert.equal(res.status, 403);
  });
});
