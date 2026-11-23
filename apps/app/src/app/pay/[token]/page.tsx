import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import QRCode from "qrcode";
import { createSql } from "@indisoftpro/db";
import { buildUpiUri } from "@indisoftpro/services/transactions/document-viewmodel";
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
      paidAmount: string;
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
      id::text AS "id",
      company_id::text AS "companyId",
      voucher_number AS "voucherNumber",
      COALESCE(voucher_total_amount::text, amount::text) AS "amount",
      paid_amount::text AS "paidAmount",
      status,
      payment_url AS "paymentUrl",
      allow_upi AS "allowUpi",
      allow_cards AS "allowCards",
      allow_netbanking AS "allowNetbanking",
      paid_at::text AS "paidAt",
      company_name AS "companyName",
      company_gstin AS "companyGstin",
      company_logo AS "companyLogo",
      company_upi_id AS "companyUpiId"
    FROM resolve_payment_link_by_token(${token}::text)
  `;

  const record = rows[0];
  if (!record) {
    notFound();
  }

  const isPaid = record.status === "paid";
  const isPartiallyPaid = record.status === "partially_paid";
  const totalDec = new Decimal(record.amount || "0");
  const paidDec = new Decimal(record.paidAmount || "0");
  const remainingDec = Decimal.max(0, totalDec.minus(paidDec));
  const payableStr = (isPaid ? totalDec : remainingDec).toFixed(2);
  const formattedAmount = Number(payableStr).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  // Real merchant UPI: strictly validated VPA from verified company settings
  const upiUri = !isPaid
    ? buildUpiUri({
        upiId: record.companyUpiId,
        merchantName: record.companyName,
        outstandingAmount: remainingDec.toFixed(2),
        voucherNumber: `Invoice ${record.voucherNumber}`,
      })
    : null;

  const qrTargetUri = upiUri || record.paymentUrl || null;

  let qrDataUrl: string | null = null;
  if (qrTargetUri) {
    try {
      qrDataUrl = await QRCode.toDataURL(qrTargetUri, {
        margin: 1,
        width: 168,
      });
    } catch {
      qrDataUrl = null;
    }
  }

  return (
    <main className="min-h-screen bg-background py-12 px-4">
      <PayStatusPoller token={token} initialPaid={isPaid} />

      <div className="mx-auto max-w-md">
        {/* Merchant Branding */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex size-14 items-center justify-center rounded-card border-0 bg-card shadow-container">
            {record.companyLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={record.companyLogo}
                alt={record.companyName}
                className="size-10 object-contain"
              />
            ) : (
              <span className="text-xl font-bold text-foreground">
                {record.companyName.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
          <h1 className="text-lg font-semibold text-foreground">
            {record.companyName}
          </h1>
          {record.companyGstin && (
            <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
              GSTIN: {record.companyGstin}
            </p>
          )}
        </div>

        {/* Invoice Payment Card */}
        <div className="rounded-card border-0 bg-card p-gutter shadow-container">
          <div className="flex items-center justify-between pb-4 border-b border-border">
            <div>
              <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                Invoice Number
              </span>
              <p className="text-sm font-semibold text-foreground tabular-nums">
                {record.voucherNumber}
              </p>
            </div>
            <Badge variant={isPaid ? "success-light" : "secondary"}>
              {isPaid
                ? "PAID"
                : isPartiallyPaid
                  ? "PARTIALLY PAID"
                  : "AWAITING PAYMENT"}
            </Badge>
          </div>

          {/* Amount Callout */}
          <div className="py-6 text-center">
            <span className="text-xs font-medium text-muted-foreground">
              {isPaid
                ? "Amount Paid"
                : isPartiallyPaid
                  ? `Balance Due (₹${paidDec.toFixed(2)} paid)`
                  : "Amount to Pay"}
            </span>
            <div className="mt-1 flex items-baseline justify-center gap-1">
              <span className="text-2xl font-bold text-foreground">₹</span>
              <span className="text-4xl font-extrabold tracking-tight text-foreground">
                {formattedAmount}
              </span>
            </div>
          </div>

          {isPaid ? (
            <div className="flex flex-col items-center gap-3 rounded-xl bg-success/10 p-6 text-center">
              <CheckCircle2Icon className="size-10 text-success-foreground" />
              <div>
                <p className="text-sm font-semibold text-success-foreground">
                  Payment Settled Successfully
                </p>
                {record.paidAt && (
                  <p className="text-xs text-success-foreground/80 mt-0.5">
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
                  variant="secondary"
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
                <div className="flex flex-col items-center gap-3 rounded-xl bg-muted/50 p-5 ring-1 ring-border">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {upiUri ? "Scan with any UPI App" : "Scan to Pay Online"}
                  </span>
                  <div className="rounded-card border-0 bg-card p-2.5 shadow-container">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={upiUri ? "UPI QR Code" : "Payment QR Code"}
                      className="size-42 object-contain"
                    />
                  </div>
                  {upiUri ? (
                    <>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
                        <span>GPay</span>
                        <span>•</span>
                        <span>PhonePe</span>
                        <span>•</span>
                        <span>Paytm</span>
                        <span>•</span>
                        <span>BHIM</span>
                      </div>

                      <a href={upiUri} className="w-full mt-1">
                        <Button
                          type="button"
                          variant="secondary"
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
              {(record.allowCards || record.allowNetbanking) &&
                record.paymentUrl && (
                  <a
                    href={record.paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full"
                  >
                    <Button
                      type="button"
                      variant="primary"
                      className="w-full h-11 gap-2 text-sm font-semibold"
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
        <div className="mt-6 flex flex-col items-center gap-2 text-center text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5 font-medium">
            <LockIcon className="size-3.5 text-success-foreground" />
            <span>Direct Merchant Invoicing</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Official tax document settlement
          </p>
        </div>
      </div>
    </main>
  );
}
