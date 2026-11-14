import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { createSql } from "@indisoftpro/db";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckCircle2Icon,
  LockIcon,
  CreditCardIcon,
  PrinterIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { PayStatusPoller } from "./PayStatusPoller";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Secure Invoice Payment | Indisoftpro",
  robots: {
    index: false,
    follow: false,
  },
};

const pgSql = createSql();

interface PayPageProps {
  params: Promise<{ token: string }>;
}

export default async function PayPage({ params }: PayPageProps) {
  const { token } = await params;

  const rows = await pgSql<
    Array<{
      id: string;
      companyId: string;
      voucherNumber: string;
      amount: string;
      status: string;
      paymentUrl: string;
      allowUpi: boolean;
      allowCards: boolean;
      allowNetbanking: boolean;
      paidAt: string | null;
      companyName: string;
      companyGstin: string | null;
      companyLogo: string | null;
      companyUpiId: string | null;
    }>
  >`
    SELECT
      l.id::text AS "id",
      l.company_id::text AS "companyId",
      l.voucher_number AS "voucherNumber",
      COALESCE(v.total_amount::text, l.amount::text) AS "amount",
      l.status,
      l.payment_url AS "paymentUrl",
      l.allow_upi AS "allowUpi",
      l.allow_cards AS "allowCards",
      l.allow_netbanking AS "allowNetbanking",
      l.paid_at::text AS "paidAt",
      c.legal_name AS "companyName",
      c.gstin AS "companyGstin",
      c.logo_url AS "companyLogo",
      c.upi_id AS "companyUpiId"
    FROM voucher_payment_link l
    JOIN company c ON c.id = l.company_id
    LEFT JOIN voucher v ON (v.id = l.voucher_id OR (l.voucher_id IS NULL AND v.company_id = l.company_id AND v.voucher_number = l.voucher_number))
    WHERE l.external_link_id = ${token}
       OR l.id::text = ${token}
    LIMIT 1
  `;

  const record = rows[0];
  if (!record) {
    notFound();
  }

  const formattedAmount = Number(record.amount).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const isPaid = record.status === "paid";

  // Real merchant UPI: strictly sourced from verified company settings, never hardcoded fake data
  const merchantUpiVpa = record.companyUpiId || null;
  const upiUri = merchantUpiVpa
    ? `upi://pay?pa=${encodeURIComponent(merchantUpiVpa)}&pn=${encodeURIComponent(
        record.companyName,
      )}&am=${record.amount}&cu=INR&tn=${encodeURIComponent(
        `Invoice ${record.voucherNumber}`,
      )}`
    : null;

  const qrTargetUri = upiUri || record.paymentUrl || null;

  let qrDataUrl: string | null = null;
  if (qrTargetUri) {
    try {
      qrDataUrl = await QRCode.toDataURL(qrTargetUri, {
        margin: 1,
        width: 168,
        color: {
          dark: "#0f172a",
          light: "#ffffff",
        },
      });
    } catch {
      qrDataUrl = null;
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 py-12 px-4 dark:bg-zinc-950">
      <PayStatusPoller token={token} initialPaid={isPaid} />

      <div className="mx-auto max-w-md">
        {/* Merchant Branding */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80 dark:bg-zinc-900 dark:ring-zinc-800">
            {record.companyLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={record.companyLogo}
                alt={record.companyName}
                className="size-10 object-contain"
              />
            ) : (
              <span className="text-xl font-bold text-zinc-800 dark:text-zinc-200">
                {record.companyName.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {record.companyName}
          </h1>
          {record.companyGstin && (
            <p className="text-xs text-zinc-500 tabular-nums mt-0.5">
              GSTIN: {record.companyGstin}
            </p>
          )}
        </div>

        {/* Invoice Payment Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-zinc-800">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                Invoice Number
              </span>
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                {record.voucherNumber}
              </p>
            </div>
            <Badge variant={isPaid ? "success-light" : "secondary"}>
              {isPaid ? "PAID" : "AWAITING PAYMENT"}
            </Badge>
          </div>

          {/* Amount Callout */}
          <div className="py-6 text-center">
            <span className="text-xs font-medium text-zinc-500">
              Amount to Pay
            </span>
            <div className="mt-1 flex items-baseline justify-center gap-1">
              <span className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                ₹
              </span>
              <span className="text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100">
                {formattedAmount}
              </span>
            </div>
          </div>

          {isPaid ? (
            <div className="flex flex-col items-center gap-3 rounded-xl bg-emerald-50/80 p-6 text-center dark:bg-emerald-950/20">
              <CheckCircle2Icon className="size-10 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-300">
                  Payment Settled Successfully
                </p>
                {record.paidAt && (
                  <p className="text-xs text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
                    Paid on {new Date(record.paidAt).toLocaleString("en-IN")}
                  </p>
                )}
              </div>

              <a
                href={`/api/vouchers/receipt?token=${token}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full mt-2"
              >
                <Button
                  type="button"
                  variant="outline"
                  className="w-full h-9 gap-1.5 text-xs font-medium"
                >
                  <PrinterIcon className="size-3.5" />
                  <span>Download Payment Receipt</span>
                </Button>
              </a>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {/* Dynamic QR Code (UPI or Direct payment link) */}
              {qrDataUrl && (
                <div className="flex flex-col items-center gap-3 rounded-xl bg-slate-50/80 p-5 ring-1 ring-slate-200/60 dark:bg-zinc-800/50 dark:ring-zinc-700/60">
                  <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    {upiUri ? "Scan with any UPI App" : "Scan to Pay Online"}
                  </span>
                  <div className="rounded-lg bg-white p-2.5 shadow-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={upiUri ? "UPI QR Code" : "Payment QR Code"}
                      className="size-42 object-contain"
                    />
                  </div>
                  {upiUri ? (
                    <>
                      <div className="flex items-center gap-2 text-[11px] text-zinc-500 font-medium">
                        <span>GPay</span>
                        <span>•</span>
                        <span>PhonePe</span>
                        <span>•</span>
                        <span>Paytm</span>
                        <span>•</span>
                        <span>BHIM</span>
                      </div>

                      <a
                        href={upiUri}
                        className="w-full mt-1"
                      >
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full text-xs font-semibold h-9"
                        >
                          Open in UPI App
                        </Button>
                      </a>
                    </>
                  ) : null}
                </div>
              )}

              {/* Cards / Netbanking Button */}
              {(record.allowCards || record.allowNetbanking) && record.paymentUrl && (
                <a
                  href={record.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full"
                >
                  <Button
                    type="button"
                    className="w-full h-11 gap-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    <CreditCardIcon className="size-4" />
                    <span>Pay Online (Cards / Netbanking / UPI)</span>
                  </Button>
                </a>
              )}
            </div>
          )}
        </div>

        {/* Security & Verification Footer */}
        <div className="mt-6 flex flex-col items-center gap-2 text-center text-xs text-zinc-400">
          <div className="flex items-center gap-1.5 font-medium">
            <LockIcon className="size-3.5 text-emerald-500" />
            <span>Direct Merchant Invoicing</span>
          </div>
          <p className="text-[11px] text-zinc-400">
            Official tax document settlement
          </p>
        </div>
      </div>
    </main>
  );
}
