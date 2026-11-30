/* eslint-disable indisoftpro/no-raw-design-tokens */
import { getDefaultFromEmail } from "@indisoftpro/config/urls";
import {
  isDemoCommunicationSinkTarget,
  recordDemoCommunication,
} from "./demo-sink";

export interface InvoiceEmailPayload {
  toEmail: string;
  customerName: string;
  companyName: string;
  companyGstin?: string | null;
  voucherNumber: string;
  date: string;
  dueDate: string | null;
  totalAmount: string;
  paymentUrl?: string | null;
  pdfAttachment?: {
    filename: string;
    contentBase64: string;
  };
}

export interface SendEmailResult {
  ok: boolean;
  emailId?: string;
  error?: string;
  isSandboxMock?: boolean;
}

/**
 * Generates branded responsive HTML email template for invoices and reminders.
 */
export function generateInvoiceEmailHtml(params: InvoiceEmailPayload): string {
  const paymentBtnHtml = params.paymentUrl
    ? `
      <div style="margin: 24px 0; text-align: center;">
        <a href="${params.paymentUrl}" style="background-color: #0f172a; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px; display: inline-block;">
          Pay ₹${params.totalAmount} Instantly Online →
        </a>
      </div>
    `
    : "";

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Invoice ${params.voucherNumber}</title>
</head>
<body style="margin: 0; padding: 24px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #0f172a;">
  <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
    <div style="border-bottom: 1px solid #f1f5f9; padding-bottom: 20px; margin-bottom: 24px;">
      <h2 style="margin: 0 0 4px 0; font-size: 20px; font-weight: 700; color: #0f172a;">${params.companyName}</h2>
      ${params.companyGstin ? `<p style="margin: 0; font-size: 12px; color: #64748b;">GSTIN: ${params.companyGstin}</p>` : ""}
    </div>

    <p style="font-size: 14px; line-height: 1.6; margin: 0 0 16px 0;">
      Dear <strong>${params.customerName}</strong>,
    </p>

    <p style="font-size: 14px; line-height: 1.6; margin: 0 0 20px 0; color: #334155;">
      Please find attached Tax Invoice <strong>${params.voucherNumber}</strong> dated ${params.date} for <strong>₹${params.totalAmount}</strong>.
    </p>

    <div style="background-color: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; padding: 16px; margin-bottom: 20px;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <tr>
          <td style="color: #64748b; padding: 4px 0;">Invoice Number:</td>
          <td style="text-align: right; font-weight: 600; padding: 4px 0;">${params.voucherNumber}</td>
        </tr>
        <tr>
          <td style="color: #64748b; padding: 4px 0;">Issue Date:</td>
          <td style="text-align: right; font-weight: 600; padding: 4px 0;">${params.date}</td>
        </tr>
        ${
          params.dueDate
            ? `
        <tr>
          <td style="color: #64748b; padding: 4px 0;">Payment Due Date:</td>
          <td style="text-align: right; font-weight: 600; padding: 4px 0; color: #b45309;">${params.dueDate}</td>
        </tr>
        `
            : ""
        }
        <tr style="border-top: 1px solid #cbd5e1;">
          <td style="color: #0f172a; font-weight: 700; padding: 10px 0 4px 0;">Total Amount Due:</td>
          <td style="text-align: right; font-weight: 700; font-size: 16px; padding: 10px 0 4px 0; color: #0f172a;">₹${params.totalAmount}</td>
        </tr>
      </table>
    </div>

    ${paymentBtnHtml}

    <p style="font-size: 12px; color: #94a3b8; text-align: center; margin: 24px 0 0 0; line-height: 1.5;">
      If you have already settled this invoice, please disregard this reminder.<br>
      Thank you for your business!
    </p>
  </div>
</body>
</html>
  `.trim();
}

/**
 * Sends an email via Resend API with sandbox mock fallback.
 */
export async function sendInvoiceEmail(
  payload: InvoiceEmailPayload,
  config?: { apiKey?: string; fromDomain?: string },
): Promise<SendEmailResult> {
  const apiKey = config?.apiKey ?? process.env.RESEND_API_KEY;
  const fromDomain =
    config?.fromDomain ?? getDefaultFromEmail(process.env, "billing");

  if (isDemoCommunicationSinkTarget(payload.toEmail)) {
    const entry = recordDemoCommunication({
      channel: "email",
      recipient: payload.toEmail,
      subject: `Invoice ${payload.voucherNumber} from ${payload.companyName}`,
      voucherNumber: payload.voucherNumber,
      companyName: payload.companyName,
      summary: `Invoice ${payload.voucherNumber} (₹${payload.totalAmount}) recorded in demo sink`,
    });
    return {
      ok: true,
      emailId: entry.id,
      isSandboxMock: true,
    };
  }

  if (!apiKey) {
    return {
      ok: true,
      emailId: `mock_email_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      isSandboxMock: true,
    };
  }

  try {
    const html = generateInvoiceEmailHtml(payload);
    const body: Record<string, unknown> = {
      from: `${payload.companyName} <${fromDomain}>`,
      to: [payload.toEmail],
      subject: `Invoice ${payload.voucherNumber} from ${payload.companyName}`,
      html,
    };

    if (payload.pdfAttachment) {
      body.attachments = [
        {
          filename: payload.pdfAttachment.filename,
          content: payload.pdfAttachment.contentBase64,
        },
      ];
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return {
        ok: false,
        error: `Resend API error: ${res.status} ${JSON.stringify(err)}`,
      };
    }

    const data = (await res.json()) as { id?: string };
    return {
      ok: true,
      emailId: data.id ?? `email_${Date.now()}`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to send email via Resend",
    };
  }
}
