export interface BrandedEmailOutput {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatIstTimestamp(date = new Date()): string {
  try {
    return `${new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(date)} IST`;
  } catch {
    return date.toISOString();
  }
}

function renderEmailShell(params: {
  preheader: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const safePreheader = escapeHtml(params.preheader);
  const safeTitle = escapeHtml(params.title);
  const safeFooter = escapeHtml(
    params.footerNote ??
      "Indisoftpro — GST accounting & business operations for Indian teams.",
  );
  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<tr>
          <td style="padding:20px 28px 8px 28px;">
            <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background-color:#111215;color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;font-weight:600;line-height:1;padding:13px 22px;border-radius:8px;text-decoration:none;border-bottom:2px solid #84cc16;">
              ${escapeHtml(params.ctaLabel)}
            </a>
          </td>
        </tr>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111215;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f5;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e4e4e7;">
          <tr>
            <td style="background-color:#111215;padding:18px 28px;border-bottom:3px solid #84cc16;">
              <span style="display:inline-block;vertical-align:middle;width:24px;height:24px;line-height:24px;text-align:center;border-radius:6px;background-color:#84cc16;color:#111215;font-weight:800;font-size:13px;">₹</span>
              <span style="display:inline-block;vertical-align:middle;margin-left:10px;color:#ffffff;font-size:16px;font-weight:700;letter-spacing:-0.01em;">Indisoftpro</span>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px 6px 28px;">
              <h1 style="margin:0;font-size:20px;line-height:28px;font-weight:700;color:#111215;">${safeTitle}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 28px 0 28px;font-size:14px;line-height:22px;color:#3f3f46;">
              ${params.bodyHtml}
            </td>
          </tr>
          ${ctaBlock}
          <tr>
            <td style="padding:24px 28px 22px 28px;">
              <hr style="border:none;border-top:1px solid #e4e4e7;margin:0 0 14px 0;" />
              <p style="margin:0;font-size:12px;line-height:18px;color:#71717a;">${safeFooter}</p>
              <p style="margin:4px 0 0 0;font-size:11px;line-height:16px;color:#a1a1aa;">Sent ${escapeHtml(formatIstTimestamp())}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderOtpEmail(params: {
  code: string;
  expiryMinutes?: number;
}): BrandedEmailOutput {
  const expiry = params.expiryMinutes ?? 10;
  const safeCode = escapeHtml(params.code);
  return {
    subject: `${params.code} is your Indisoftpro sign-in code`,
    text: `Your 6-digit Indisoftpro verification code is ${params.code}. It expires in ${expiry} minutes. If you did not request this code, you can safely ignore this email.`,
    html: renderEmailShell({
      preheader: `Your Indisoftpro verification code is ${params.code}`,
      title: "Verify your email address",
      bodyHtml: `<p style="margin:0 0 14px 0;">Enter this 6-digit verification code to continue to Indisoftpro:</p>
        <div style="display:inline-block;padding:12px 20px;background-color:#f4f4f5;border:1px solid #d4d4d8;border-radius:8px;font-family:'SFMono-Regular',Consolas,monospace;font-size:26px;font-weight:700;letter-spacing:6px;color:#111215;">${safeCode}</div>
        <p style="margin:14px 0 0 0;font-size:13px;color:#52525b;">This code expires in ${expiry} minutes. Never share verification codes with anyone.</p>`,
    }),
  };
}

export function renderWelcomeEmail(params: {
  name: string;
  appUrl: string;
}): BrandedEmailOutput {
  const first = escapeHtml(params.name.trim() || "there");
  return {
    subject: "Welcome to Indisoftpro",
    text: `Hi ${params.name || "there"}, welcome to Indisoftpro. Set up your Indian GST workspace at ${params.appUrl}`,
    html: renderEmailShell({
      preheader: "Your Indisoftpro account is ready",
      title: `Welcome, ${first}`,
      bodyHtml: `<p style="margin:0 0 12px 0;">Your Indisoftpro account has been verified. You can create your company workspace, invite your CA or team, and start issuing GST invoices immediately.</p>`,
      ctaLabel: "Open Indisoftpro",
      ctaUrl: params.appUrl,
    }),
  };
}

export function renderSecurityAlertEmail(params: {
  headline: string;
  detail: string;
  accountUrl?: string;
}): BrandedEmailOutput {
  return {
    subject: params.headline,
    text: `${params.headline}\n\n${params.detail}${params.accountUrl ? `\nReview account security: ${params.accountUrl}` : ""}`,
    html: renderEmailShell({
      preheader: params.headline,
      title: params.headline,
      bodyHtml: `<p style="margin:0 0 12px 0;">${escapeHtml(params.detail)}</p>
        <p style="margin:0;font-size:13px;color:#52525b;">If this was not you, review your signed-in devices immediately.</p>`,
      ctaLabel: params.accountUrl ? "Review Account Security" : undefined,
      ctaUrl: params.accountUrl,
    }),
  };
}

export function renderInvitationEmail(params: {
  companyName: string;
  inviterName: string;
  role: string;
  isExternalAccountant: boolean;
  acceptUrl: string;
}): BrandedEmailOutput {
  const roleLabel = params.isExternalAccountant
    ? "External CA / Accountant"
    : params.role;
  return {
    subject: `${params.inviterName} invited you to ${params.companyName} on Indisoftpro`,
    text: `${params.inviterName} invited you to join ${params.companyName} as ${roleLabel}.\n\nAccept invitation (valid for 7 days): ${params.acceptUrl}`,
    html: renderEmailShell({
      preheader: `Join ${params.companyName} as ${roleLabel}`,
      title: `Join ${params.companyName}`,
      bodyHtml: `<p style="margin:0 0 12px 0;"><strong>${escapeHtml(params.inviterName)}</strong> invited you to collaborate in <strong>${escapeHtml(params.companyName)}</strong> with role <strong>${escapeHtml(roleLabel)}</strong>.</p>
        <p style="margin:0;font-size:13px;color:#52525b;">This invitation link expires in 7 days.</p>`,
      ctaLabel: "Accept invitation",
      ctaUrl: params.acceptUrl,
    }),
  };
}

export function renderTrialReminderEmail(params: {
  companyName: string;
  planName: string;
  daysLeft: number;
  billingUrl: string;
}): BrandedEmailOutput {
  return {
    subject: `${params.daysLeft} day${params.daysLeft === 1 ? "" : "s"} left on your ${params.companyName} trial`,
    text: `Your ${params.planName} trial for ${params.companyName} ends in ${params.daysLeft} day(s). Manage your subscription at ${params.billingUrl}`,
    html: renderEmailShell({
      preheader: `Trial reminder for ${params.companyName}`,
      title: `${params.daysLeft} day${params.daysLeft === 1 ? "" : "s"} left in trial`,
      bodyHtml: `<p style="margin:0 0 12px 0;">Your <strong>${escapeHtml(params.planName)}</strong> trial for <strong>${escapeHtml(params.companyName)}</strong> ends in ${params.daysLeft} day(s). Your accounting books, GST returns, and invoices stay safely preserved.</p>`,
      ctaLabel: "Choose plan",
      ctaUrl: params.billingUrl,
    }),
  };
}

export function renderPaymentFailedEmail(params: {
  companyName: string;
  graceDaysRemaining: number;
  billingUrl: string;
}): BrandedEmailOutput {
  return {
    subject: `Action needed: subscription renewal failed for ${params.companyName}`,
    text: `Your recent payment for ${params.companyName} could not be processed. Update your payment method within ${params.graceDaysRemaining} days at ${params.billingUrl}`,
    html: renderEmailShell({
      preheader: "Update your billing method to keep writing entries",
      title: "Subscription payment needs attention",
      bodyHtml: `<p style="margin:0 0 12px 0;">We could not complete your subscription payment for <strong>${escapeHtml(params.companyName)}</strong>. You have ${params.graceDaysRemaining} day(s) of grace period to update your payment method.</p>`,
      ctaLabel: "Update billing",
      ctaUrl: params.billingUrl,
    }),
  };
}
