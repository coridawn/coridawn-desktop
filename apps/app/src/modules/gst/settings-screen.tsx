"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { GstSettings } from "@indisoftpro/services/gst";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { CheckCircle2Icon } from "@indisoftpro/ui/components/ui/icons";
import { saveGstSettingsAction } from "@/app/(shell)/gst/actions";

const AMOUNT = /^\d+(\.\d{1,2})?$/;

function clean(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function SettingsScreen({
  settings,
  canWrite,
}: {
  settings: GstSettings;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({
    einvoiceApplicable: settings.einvoiceApplicable,
    einvoiceThreshold: settings.einvoiceThreshold ?? "",
    ewayApplicable: settings.ewayApplicable,
    ewayThreshold: settings.ewayThreshold ?? "",
    thresholdSource: settings.thresholdSource ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function invalid(value: string) {
    return value.trim() !== "" && !AMOUNT.test(value.trim());
  }

  function save() {
    setError(null);
    setSaved(false);
    if (invalid(form.einvoiceThreshold) || invalid(form.ewayThreshold)) {
      setError("A threshold must be an amount such as 500000 or 500000.00.");
      return;
    }
    startTransition(async () => {
      const result = await saveGstSettingsAction({
        einvoiceApplicable: form.einvoiceApplicable,
        einvoiceThreshold: clean(form.einvoiceThreshold),
        ewayApplicable: form.ewayApplicable,
        ewayThreshold: clean(form.ewayThreshold),
        thresholdSource: clean(form.thresholdSource),
      });
      if (result.ok) {
        setSaved(true);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <section className="rounded-lg border bg-card">
        <div className="px-4 py-2.5 bg-muted/40 border-b">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            E-invoice
          </h2>
        </div>
        <div className="flex flex-col gap-4 p-4">
          <Label className="flex items-center justify-between gap-4 text-sm font-normal">
            <span className="flex flex-col gap-0.5">
              <span className="font-medium text-foreground">
                Generate e-invoices for sales
              </span>
              <span className="text-xs text-muted-foreground">
                Shows the e-invoice panel on sales. You still approve each one.
              </span>
            </span>
            <Switch
              checked={form.einvoiceApplicable}
              disabled={!canWrite}
              onCheckedChange={(checked) =>
                setForm({ ...form, einvoiceApplicable: checked })
              }
            />
          </Label>
          <div className="grid gap-1.5">
            <Label htmlFor="einvoice-threshold">Turnover threshold</Label>
            <Input
              disabled={!canWrite}
              id="einvoice-threshold"
              inputMode="decimal"
              onChange={(event) =>
                setForm({ ...form, einvoiceThreshold: event.target.value })
              }
              placeholder="Enter the threshold that applies to you"
              value={form.einvoiceThreshold}
            />
            <p className="text-xs text-muted-foreground">
              Not filled in for you. The threshold and its date are UNRESOLVED
              in docs/ca-signoff.md until a professional confirms them.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-lg border bg-card">
        <div className="px-4 py-2.5 bg-muted/40 border-b">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            E-way bill
          </h2>
        </div>
        <div className="flex flex-col gap-4 p-4">
          <Label className="flex items-center justify-between gap-4 text-sm font-normal">
            <span className="flex flex-col gap-0.5">
              <span className="font-medium text-foreground">
                Generate e-way bills
              </span>
              <span className="text-xs text-muted-foreground">
                Shows the transporter form on sales. You still approve each one.
              </span>
            </span>
            <Switch
              checked={form.ewayApplicable}
              disabled={!canWrite}
              onCheckedChange={(checked) =>
                setForm({ ...form, ewayApplicable: checked })
              }
            />
          </Label>
          <div className="grid gap-1.5">
            <Label htmlFor="eway-threshold">Value threshold</Label>
            <Input
              disabled={!canWrite}
              id="eway-threshold"
              inputMode="decimal"
              onChange={(event) =>
                setForm({ ...form, ewayThreshold: event.target.value })
              }
              placeholder="Enter the threshold that applies to you"
              value={form.ewayThreshold}
            />
          </div>
        </div>
      </section>

      <section className="rounded-lg border bg-card">
        <div className="px-4 py-2.5 bg-muted/40 border-b">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            Where the thresholds came from
          </h2>
        </div>
        <div className="grid gap-1.5 p-4">
          <Label htmlFor="threshold-source">Source or note</Label>
          <Input
            disabled={!canWrite}
            id="threshold-source"
            onChange={(event) =>
              setForm({ ...form, thresholdSource: event.target.value })
            }
            placeholder="Notification number, link, or who confirmed it"
            value={form.thresholdSource}
          />
        </div>
      </section>

      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2Icon aria-hidden="true" className="size-4" />
          Saved.
        </p>
      )}

      {canWrite && (
        <div>
          <Button disabled={pending} onClick={save}>
            Save settings
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        These switches decide what the app offers. They do not decide what the
        law requires, so check both against your registration.
      </p>
    </div>
  );
}
