"use client";

import * as React from "react";
import {
  renderInvitationEmail,
  renderOtpEmail,
  renderPaymentFailedEmail,
  renderSecurityAlertEmail,
  renderTrialReminderEmail,
  renderWelcomeEmail,
  type BrandedEmailOutput,
} from "@indisoftpro/auth/email-templates";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import { MailIcon } from "@indisoftpro/ui/components/ui/icons";

type EmailTemplateId =
  | "otp"
  | "welcome"
  | "passkey"
  | "team-invite"
  | "ca-invite"
  | "trial-reminder"
  | "payment-failed";

const TEMPLATE_CATALOG: Array<{
  id: EmailTemplateId;
  label: string;
  render: () => BrandedEmailOutput;
}> = [
  {
    id: "otp",
    label: "OTP Sign-in",
    render: () => renderOtpEmail({ code: "482915", expiryMinutes: 10 }),
  },
  {
    id: "welcome",
    label: "Welcome",
    render: () =>
      renderWelcomeEmail({
        name: "Arjun Mehta",
        appUrl: "https://app.indisoftpro.example",
      }),
  },
  {
    id: "passkey",
    label: "Passkey Added",
    render: () =>
      renderSecurityAlertEmail({
        headline: "New passkey added to your account",
        detail:
          "A biometric passkey (Windows Hello / Touch ID) was registered from Chrome on Windows.",
        accountUrl: "https://accounts.indisoftpro.example/account",
      }),
  },
  {
    id: "team-invite",
    label: "Team Invite",
    render: () =>
      renderInvitationEmail({
        companyName: "Aranya Crafts & Gifting Pvt Ltd",
        inviterName: "Arjun Mehta",
        role: "Senior Accountant",
        isExternalAccountant: false,
        acceptUrl: "https://app.indisoftpro.example/invite/sample-token",
      }),
  },
  {
    id: "ca-invite",
    label: "External CA Invite",
    render: () =>
      renderInvitationEmail({
        companyName: "Aranya Crafts & Gifting Pvt Ltd",
        inviterName: "Arjun Mehta",
        role: "ca_auditor",
        isExternalAccountant: true,
        acceptUrl: "https://app.indisoftpro.example/invite/ca-sample-token",
      }),
  },
  {
    id: "trial-reminder",
    label: "Trial Reminder",
    render: () =>
      renderTrialReminderEmail({
        companyName: "Aranya Crafts & Gifting Pvt Ltd",
        planName: "Pro",
        daysLeft: 3,
        billingUrl: "https://app.indisoftpro.example/c/aranya-crafts/billing",
      }),
  },
  {
    id: "payment-failed",
    label: "Payment Failed",
    render: () =>
      renderPaymentFailedEmail({
        companyName: "Aranya Crafts & Gifting Pvt Ltd",
        graceDaysRemaining: 7,
        billingUrl: "https://app.indisoftpro.example/c/aranya-crafts/billing",
      }),
  },
];

export function EmailPreviewStudio() {
  const [selectedId, setSelectedId] = React.useState<EmailTemplateId>("otp");
  const [viewport, setViewport] = React.useState<"desktop" | "mobile">(
    "desktop",
  );
  const [viewMode, setViewMode] = React.useState<"rendered" | "text">(
    "rendered",
  );

  const selected = React.useMemo(
    () =>
      TEMPLATE_CATALOG.find((t) => t.id === selectedId) ?? TEMPLATE_CATALOG[0]!,
    [selectedId],
  );
  const rendered = React.useMemo(() => selected.render(), [selected]);

  return (
    <Frame>
      <FrameHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <FrameTitle>Branded Email Preview</FrameTitle>
            <FrameDescription>
              Live sandboxed preview of every transactional template from{" "}
              <code>@indisoftpro/auth/email-templates</code>.
            </FrameDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={viewport === "desktop" ? "primary" : "secondary"}
              onClick={() => setViewport("desktop")}
            >
              Desktop
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewport === "mobile" ? "primary" : "secondary"}
              onClick={() => setViewport("mobile")}
            >
              Mobile
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewMode === "rendered" ? "primary" : "secondary"}
              onClick={() =>
                setViewMode((m) => (m === "rendered" ? "text" : "rendered"))
              }
            >
              {viewMode === "rendered" ? "View Plain Text" : "View HTML"}
            </Button>
          </div>
        </div>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {TEMPLATE_CATALOG.map((tmpl) => (
            <Button
              key={tmpl.id}
              type="button"
              size="sm"
              variant={selectedId === tmpl.id ? "primary" : "secondary"}
              onClick={() => setSelectedId(tmpl.id)}
            >
              <MailIcon className="size-3.5" aria-hidden="true" />
              {tmpl.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
          <Badge variant="secondary">Subject</Badge>
          <span className="font-medium text-foreground">
            {rendered.subject}
          </span>
        </div>

        {viewMode === "rendered" ? (
          <div className="flex justify-center overflow-x-auto rounded-xl border border-border bg-muted/30 p-4">
            <iframe
              title={`Email preview: ${selected.label}`}
              sandbox=""
              srcDoc={rendered.html}
              className={
                viewport === "mobile"
                  ? "h-120 w-sm rounded-lg border border-border bg-card"
                  : "h-120 w-full max-w-2xl rounded-lg border border-border bg-card"
              }
            />
          </div>
        ) : (
          <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 p-4 text-xs whitespace-pre-wrap text-foreground">
            {rendered.text}
          </pre>
        )}
      </FramePanel>
    </Frame>
  );
}
