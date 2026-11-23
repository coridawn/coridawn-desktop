import { NextResponse, type NextRequest } from "next/server";
import { createSql } from "@indisoftpro/db";

const pgSql = createSql();

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Missing token" },
      { status: 400 },
    );
  }

  try {
    const rows = await pgSql<
      Array<{
        status: string;
        paidAt: string | null;
        amount: string;
        paidAmount: string;
        voucherNumber: string;
      }>
    >`
      SELECT
        status,
        paid_at::text AS "paidAt",
        amount::text AS "amount",
        paid_amount::text AS "paidAmount",
        voucher_number AS "voucherNumber"
      FROM resolve_payment_link_by_token(${token}::text)
    `;

    const row = rows[0];
    if (!row) {
      return NextResponse.json(
        { ok: false, error: "Link not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      status: row.status,
      paidAt: row.paidAt,
      amount: row.amount,
      paidAmount: row.paidAmount,
      voucherNumber: row.voucherNumber,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Database lookup failed",
      },
      { status: 500 },
    );
  }
}
