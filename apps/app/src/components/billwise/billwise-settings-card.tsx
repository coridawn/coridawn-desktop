"use client";

import * as React from "react";
import {
  type BillWiseSettingsDto,
  paiseToDecimalString,
  parseIndianAmountToPaise,
} from "@indisoftpro/services/billwise/types";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import { CheckIcon } from "@indisoftpro/ui/components/ui/icons";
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
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { updateBillWiseSettingsAction } from "@/app/(shell)/billwise/actions";

export interface BillWiseSettingsCardProps {
  initialSettings: BillWiseSettingsDto;
  canEdit: boolean;
}

export function BillWiseSettingsCard({
  initialSettings,
  canEdit,
}: BillWiseSettingsCardProps) {
  const [form, setForm] = React.useState<BillWiseSettingsDto>(initialSettings);
  const [toleranceInput, setToleranceInput] = React.useState(
    paiseToDecimalString(initialSettings.writeOffTolerancePaise),
  );
  const [saving, setSaving] = React.useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const tolPaise =
        parseIndianAmountToPaise(toleranceInput) ?? form.writeOffTolerancePaise;
      const res = await updateBillWiseSettingsAction({
        defaultCreditDays: form.defaultCreditDays,
        strictMode: form.strictMode,
        overpaymentRouting: form.overpaymentRouting,
        autoAllocateOldestFirst: form.autoAllocateOldestFirst,
        writeOffTolerancePaise: Math.max(0, tolPaise),
        creditControlMode: form.creditControlMode,
        msmeChecksEnabled: form.msmeChecksEnabled,
        msmeMaxDaysWritten: form.msmeMaxDaysWritten,
        msmeMaxDaysNoAgreement: form.msmeMaxDaysNoAgreement,
        reminderEnabled: form.reminderEnabled,
        reminderDaysBeforeDue: form.reminderDaysBeforeDue,
      });
      if (!res.ok) {
        toastManager.add({
          title: "Save failed",
          description: res.error,
          type: "error",
        });
        return;
      }
      setForm(res.data);
      toastManager.add({
        title: "Bill-wise settings saved",
        description: "Updated company bill-wise tracking rules.",
        type: "success",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Frame data-testid="billwise-settings-card">
      <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <FrameTitle>Bill-wise tracking</FrameTitle>
          <FrameDescription>
            Default credit days, strict allocation, overpayment routing,
            write-off tolerance, credit control, and MSME Sec 43B(h) alerts.
          </FrameDescription>
        </div>
        {canEdit && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={saving}
            onClick={() => void handleSave()}
            loading={saving}
          >
            <CheckIcon className="size-3.5" aria-hidden="true" />
            Save rules
          </Button>
        )}
      </FrameHeader>

      <FramePanel className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="bw-default-credit-days">Default credit days</Label>
          <Input
            id="bw-default-credit-days"
            type="number"
            min={0}
            max={365}
            value={String(form.defaultCreditDays)}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                defaultCreditDays: Math.max(0, Number(e.target.value) || 0),
              }))
            }
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="bw-overpayment-routing">Overpayment routing</Label>
          <Select
            value={form.overpaymentRouting}
            onValueChange={(v) =>
              v &&
              setForm((prev) => ({
                ...prev,
                overpaymentRouting: v as "advance" | "on_account",
              }))
            }
          >
            <SelectTrigger id="bw-overpayment-routing">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="advance">
                Create Advance reference (recommended)
              </SelectItem>
              <SelectItem value="on_account">Keep On Account</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="bw-credit-control">Customer credit control</Label>
          <Select
            value={form.creditControlMode}
            onValueChange={(v) =>
              v &&
              setForm((prev) => ({
                ...prev,
                creditControlMode: v as "off" | "warn" | "block",
              }))
            }
          >
            <SelectTrigger id="bw-credit-control">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="off">Off</SelectItem>
              <SelectItem value="warn">Warn on limit / overdue</SelectItem>
              <SelectItem value="block">Block unless overridden</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="bw-writeoff-tol">
            Small balance write-off tolerance (₹)
          </Label>
          <Input
            id="bw-writeoff-tol"
            value={toleranceInput}
            onChange={(e) => setToleranceInput(e.target.value)}
            className="tabular-nums"
          />
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border border-border p-3">
          <Label htmlFor="bw-strict-mode" className="cursor-pointer">
            Strict mode (require bill / advance / on-account selection)
          </Label>
          <Switch
            id="bw-strict-mode"
            checked={form.strictMode}
            onCheckedChange={(chk) =>
              setForm((prev) => ({ ...prev, strictMode: chk }))
            }
          />
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border border-border p-3">
          <Label htmlFor="bw-msme-checks" className="cursor-pointer">
            MSME Sec 43B(h) payment-day warnings (45d / 15d)
          </Label>
          <Switch
            id="bw-msme-checks"
            checked={form.msmeChecksEnabled}
            onCheckedChange={(chk) =>
              setForm((prev) => ({ ...prev, msmeChecksEnabled: chk }))
            }
          />
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 sm:col-span-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="bw-reminder-enabled" className="cursor-pointer">
              Payment due reminders
            </Label>
            <span className="text-xs text-muted-foreground">
              Prepare reminder drafts for upcoming or overdue invoices.
            </span>
          </div>
          <div className="flex items-center gap-3">
            {form.reminderEnabled && (
              <div className="flex items-center gap-1.5">
                <Label
                  htmlFor="bw-reminder-days"
                  className="text-xs text-muted-foreground whitespace-nowrap"
                >
                  Days before due
                </Label>
                <Input
                  id="bw-reminder-days"
                  type="number"
                  min={0}
                  max={60}
                  className="w-20 tabular-nums"
                  value={String(form.reminderDaysBeforeDue)}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      reminderDaysBeforeDue: Math.max(
                        0,
                        Number(e.target.value) || 0,
                      ),
                    }))
                  }
                />
              </div>
            )}
            <Switch
              id="bw-reminder-enabled"
              checked={form.reminderEnabled}
              onCheckedChange={(chk) =>
                setForm((prev) => ({ ...prev, reminderEnabled: chk }))
              }
            />
          </div>
        </div>
      </FramePanel>
    </Frame>
  );
}
