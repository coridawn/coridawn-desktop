"use client";

import * as React from "react";
import {
  createVoucherPaymentLinkAction,
  getMessagingCapabilitiesAction,
} from "@/app/(shell)/vouchers/flow-actions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  BellIcon,
  CreditCardIcon,
  PlusIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { formatInr } from "../indian-states";
import type {
  OnlinePaymentConfig,
  ReminderChannel,
  ReminderScheduleState,
} from "../types";

export interface RemindersSectionProps {
  reminders: ReminderScheduleState;
  onRemindersChange: (next: ReminderScheduleState) => void;
  onlinePayment: OnlinePaymentConfig;
  onOnlinePaymentChange: (next: OnlinePaymentConfig) => void;
  voucherId: string | null;
  voucherNumber: string;
  partyAccountId: string;
  partyName: string | null;
  grandTotal: string;
}

export function RemindersSection({
  reminders,
  onRemindersChange,
  onlinePayment,
  onOnlinePaymentChange,
  voucherId,
  voucherNumber,
  partyAccountId,
  partyName,
  grandTotal,
}: RemindersSectionProps) {
  const [capabilities, setCapabilities] = React.useState<{
    emailConfigured: boolean;
    whatsappConfigured: boolean;
    cashfreeConfigured: boolean;
  }>({
    emailConfigured: false,
    whatsappConfigured: false,
    cashfreeConfigured: false,
  });
  const [creatingLink, setCreatingLink] = React.useState(false);
  const [linkError, setLinkError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    getMessagingCapabilitiesAction().then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setCapabilities(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleRule = (ruleId: string, enabled: boolean) => {
    onRemindersChange({
      ...reminders,
      rules: reminders.rules.map((r) =>
        r.id === ruleId ? { ...r, enabled } : r,
      ),
    });
  };

  const handleUpdateRuleChannel = (
    ruleId: string,
    channel: ReminderChannel,
  ) => {
    onRemindersChange({
      ...reminders,
      rules: reminders.rules.map((r) =>
        r.id === ruleId ? { ...r, channel } : r,
      ),
    });
  };

  const handleAddRule = () => {
    const newId = `rem-custom-${Date.now()}`;
    onRemindersChange({
      ...reminders,
      rules: [
        ...reminders.rules,
        {
          id: newId,
          label: "15 days after due date",
          offsetDays: 15,
          enabled: true,
          channel: "email",
          subject: "Second overdue notice: Invoice {{invoice}}",
          body: "Dear {{party}}, invoice {{invoice}} for {{amount}} remains unpaid 15 days past due.",
        },
      ],
    });
  };

  const handleRemoveRule = (ruleId: string) => {
    onRemindersChange({
      ...reminders,
      rules: reminders.rules.filter((r) => r.id !== ruleId),
    });
  };

  const handleGeneratePaymentLink = async () => {
    setCreatingLink(true);
    setLinkError(null);
    const res = await createVoucherPaymentLinkAction({
      voucherId,
      voucherNumber: voucherNumber || "DRAFT-INV",
      partyAccountId: partyAccountId || null,
      amount: grandTotal || "0.00",
      allowUpi: onlinePayment.allowUpi,
      allowCards: onlinePayment.allowCards,
      allowNetbanking: onlinePayment.allowNetbanking,
    });
    setCreatingLink(false);
    if (!res.ok) {
      setLinkError(res.error);
      return;
    }
    onOnlinePaymentChange({
      ...onlinePayment,
      enabled: true,
      paymentLinkId: res.data.linkId,
      paymentLinkUrl: res.data.paymentUrl,
      paymentStatus: res.data.status === "paid" ? "paid" : "active",
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Online Payment Link Card (Cashfree) */}
      <div className="flex flex-col gap-3 rounded-lg border border-border/70 bg-muted/15 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CreditCardIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-foreground">
              Accept Online Payment (Cashfree UPI / Cards / Netbanking)
            </span>
            <Badge
              variant={
                capabilities.cashfreeConfigured ? "success-light" : "secondary"
              }
            >
              {capabilities.cashfreeConfigured
                ? "Cashfree Ready"
                : "Credentials Not Set"}
            </Badge>
          </div>
          <Switch
            checked={onlinePayment.enabled}
            onCheckedChange={(checked) =>
              onOnlinePaymentChange({
                ...onlinePayment,
                enabled: Boolean(checked),
              })
            }
          />
        </div>

        {onlinePayment.enabled && (
          <div className="flex flex-col gap-2.5 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <Checkbox
                  checked={onlinePayment.allowUpi}
                  onCheckedChange={(c) =>
                    onOnlinePaymentChange({
                      ...onlinePayment,
                      allowUpi: Boolean(c),
                    })
                  }
                />
                <span>UPI (GPay, PhonePe, BHIM)</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <Checkbox
                  checked={onlinePayment.allowCards}
                  onCheckedChange={(c) =>
                    onOnlinePaymentChange({
                      ...onlinePayment,
                      allowCards: Boolean(c),
                    })
                  }
                />
                <span>Debit / Credit Cards</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <Checkbox
                  checked={onlinePayment.allowNetbanking}
                  onCheckedChange={(c) =>
                    onOnlinePaymentChange({
                      ...onlinePayment,
                      allowNetbanking: Boolean(c),
                    })
                  }
                />
                <span>Netbanking</span>
              </label>
            </div>

            {onlinePayment.paymentLinkUrl ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-card px-3 py-2">
                <div className="flex flex-col gap-0.5">
                  <span className="tabular-nums text-xs text-foreground">
                    {onlinePayment.paymentLinkUrl}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Link ID: {onlinePayment.paymentLinkId} · Amount{" "}
                    {formatInr(grandTotal)}
                  </span>
                </div>
                <Badge
                  variant={
                    onlinePayment.paymentStatus === "paid"
                      ? "success-light"
                      : "info-light"
                  }
                >
                  {onlinePayment.paymentStatus === "paid"
                    ? "Paid ✓"
                    : "Active Link"}
                </Badge>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  {capabilities.cashfreeConfigured
                    ? `Generate a payable link for ${formatInr(grandTotal)} that auto-reconciles via webhook.`
                    : "Payment gateway not connected. Configure your gateway in Workspace Settings to issue live payment links."}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={!capabilities.cashfreeConfigured || creatingLink}
                  onClick={handleGeneratePaymentLink}
                >
                  {creatingLink
                    ? "Creating link…"
                    : capabilities.cashfreeConfigured
                      ? "Generate Cashfree Link"
                      : "Not connected"}
                </Button>
              </div>
            )}

            {linkError && (
              <div className="text-xs text-destructive">{linkError}</div>
            )}
          </div>
        )}
      </div>

      {/* Automated Payment Reminders Card */}
      <div className="flex flex-col gap-3 rounded-lg border border-border/70 bg-muted/15 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-foreground">
              Automated Payment Reminders{" "}
              {partyName ? `for ${partyName}` : ""}
            </span>
            <Badge
              variant={
                capabilities.emailConfigured ? "success-light" : "secondary"
              }
            >
              {capabilities.emailConfigured
                ? "Email Ready"
                : "Email Provider Unconfigured"}
            </Badge>
          </div>
          <Switch
            checked={reminders.enabled}
            onCheckedChange={(checked) =>
              onRemindersChange({
                ...reminders,
                enabled: Boolean(checked),
              })
            }
          />
        </div>

        {reminders.enabled && (
          <div className="flex flex-col gap-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={reminders.autoEmailPdfOnPost}
                  onCheckedChange={(c) =>
                    onRemindersChange({
                      ...reminders,
                      autoEmailPdfOnPost: Boolean(c),
                    })
                  }
                />
                <span>
                  Automatically email PDF invoice upon posting entry
                </span>
              </label>

              <div className="flex items-center gap-2">
                <Label
                  htmlFor="reminder-repeat-days"
                  className="text-xs text-muted-foreground"
                >
                  Repeat overdue every (days):
                </Label>
                <Input
                  id="reminder-repeat-days"
                  type="number"
                  min={0}
                  max={60}
                  value={reminders.repeatEveryDays ?? ""}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    onRemindersChange({
                      ...reminders,
                      repeatEveryDays: num > 0 ? num : null,
                    });
                  }}
                  placeholder="Off"
                  className="w-20 tabular-nums text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {reminders.rules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-card px-3 py-2 text-xs"
                >
                  <label className="flex items-center gap-2 cursor-pointer font-medium text-foreground">
                    <Checkbox
                      checked={rule.enabled}
                      onCheckedChange={(c) =>
                        handleToggleRule(rule.id, Boolean(c))
                      }
                    />
                    <span>{rule.label}</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <Select
                      items={[
                        {
                          value: "email",
                          label: `Email${capabilities.emailConfigured ? "" : " (Set up)"}`,
                        },
                        {
                          value: "whatsapp",
                          label: `WhatsApp${capabilities.whatsappConfigured ? "" : " (Set up)"}`,
                        },
                      ]}
                      value={rule.channel}
                      onValueChange={(val) => {
                        if (val === "email" || val === "whatsapp") {
                          handleUpdateRuleChannel(rule.id, val);
                        }
                      }}
                    >
                      <SelectTrigger className="w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="email">
                          Email{" "}
                          {capabilities.emailConfigured ? "" : "(Set up)"}
                        </SelectItem>
                        <SelectItem value="whatsapp">
                          WhatsApp{" "}
                          {capabilities.whatsappConfigured ? "" : "(Set up)"}
                        </SelectItem>
                      </SelectContent>
                    </Select>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove reminder rule ${rule.label}`}
                      onClick={() => handleRemoveRule(rule.id)}
                    >
                      <TrashIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleAddRule}
              >
                <PlusIcon className="size-3.5" aria-hidden="true" />
                <span>Add reminder step</span>
              </Button>
              <span className="text-xs text-muted-foreground">
                Variables: <code>{"{{party}}"}</code>,{" "}
                <code>{"{{invoice}}"}</code>, <code>{"{{amount}}"}</code>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
