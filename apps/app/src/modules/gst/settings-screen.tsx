"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { GstSettings } from "@coridawn/services/gst";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { CheckCircle2Icon } from "@coridawn/ui/components/ui/icons";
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
    sandboxMode: settings.sandboxMode ?? "auto",
    irpGstin: settings.irpGstin ?? "",
    irpUsername: settings.irpUsername ?? "",
    irpPassword: "",
    ewayUsername: settings.ewayUsername ?? "",
    ewayPassword: "",
    tdsDeductorTan: settings.tdsDeductorTan ?? "",
    tcsCollectorPan: settings.tcsCollectorPan ?? "",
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
    const tan = form.tdsDeductorTan.trim().toUpperCase();
    if (tan && !/^[A-Z]{4}[0-9]{5}[A-Z]$/.test(tan)) {
      setError(
        "TDS Deductor TAN must follow the 10-character AAAA99999A format.",
      );
      return;
    }
    const pan = form.tcsCollectorPan.trim().toUpperCase();
    if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
      setError(
        "TCS Collector PAN must follow the 10-character AAAAA9999A format.",
      );
      return;
    }
    startTransition(async () => {
      const result = await saveGstSettingsAction({
        einvoiceApplicable: form.einvoiceApplicable,
        einvoiceThreshold: clean(form.einvoiceThreshold),
        ewayApplicable: form.ewayApplicable,
        ewayThreshold: clean(form.ewayThreshold),
        thresholdSource: clean(form.thresholdSource),
        sandboxMode: form.sandboxMode,
        irpGstin: clean(form.irpGstin),
        irpUsername: clean(form.irpUsername),
        irpPassword: form.irpPassword.trim() || undefined,
        ewayUsername: clean(form.ewayUsername),
        ewayPassword: form.ewayPassword.trim() || undefined,
        tdsDeductorTan: tan || null,
        tcsCollectorPan: pan || null,
      });
      if (result.ok) {
        setSaved(true);
        setForm((prev) => ({ ...prev, irpPassword: "", ewayPassword: "" }));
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

      <section className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-muted/40 border-b">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            gstinapi.in GSP &amp; NIC IRP Credentials
          </h2>
          <Badge
            variant={
              settings.sandboxPlatformConfigured
                ? "success-light"
                : "warning-light"
            }
          >
            {settings.sandboxPlatformConfigured
              ? "gstinapi.in Keys Active"
              : "gstinapi.in Env Keys Not Set"}
          </Badge>
        </div>
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="gsp-mode">GSP Execution Mode</Label>
            <Select
              disabled={!canWrite}
              onValueChange={(value) =>
                value &&
                setForm({
                  ...form,
                  sandboxMode: value as "auto" | "sandbox" | "mock",
                })
              }
              value={form.sandboxMode}
            >
              <SelectTrigger id="gsp-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="auto">
                  Auto (Live gstinapi.in IRP when keys &amp; IRP credentials
                  exist)
                </SelectItem>
                <SelectItem value="sandbox">
                  Live NIC IRP (gstinapi.in)
                </SelectItem>
                <SelectItem value="mock">Offline Deterministic Mock</SelectItem>
              </SelectPopup>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="irp-gstin">NIC IRP GSTIN (optional override)</Label>
            <Input
              disabled={!canWrite}
              id="irp-gstin"
              maxLength={15}
              className="uppercase tabular-nums"
              placeholder="Defaults to company GSTIN"
              onChange={(event) =>
                setForm({ ...form, irpGstin: event.target.value.toUpperCase() })
              }
              value={form.irpGstin}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="irp-username">NIC IRP API Username</Label>
            <Input
              disabled={!canWrite}
              id="irp-username"
              placeholder="e-Invoice NIC API sub-user"
              onChange={(event) =>
                setForm({ ...form, irpUsername: event.target.value })
              }
              value={form.irpUsername}
            />
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="irp-password">NIC IRP API Password</Label>
              {settings.irpPasswordSet && (
                <Badge variant="success-light">Saved</Badge>
              )}
            </div>
            <Input
              disabled={!canWrite}
              id="irp-password"
              type="password"
              autoComplete="new-password"
              placeholder={
                settings.irpPasswordSet
                  ? "•••••••• (leave blank to keep)"
                  : "NIC IRP API password"
              }
              onChange={(event) =>
                setForm({ ...form, irpPassword: event.target.value })
              }
              value={form.irpPassword}
            />
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="eway-username">
                E-Way API Username (optional)
              </Label>
              {settings.ewayPasswordSet && (
                <Badge variant="success-light">Saved</Badge>
              )}
            </div>
            <Input
              disabled={!canWrite}
              id="eway-username"
              placeholder="Reuses IRP credentials if blank"
              onChange={(event) =>
                setForm({ ...form, ewayUsername: event.target.value })
              }
              value={form.ewayUsername}
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="eway-password">E-Way API Password (optional)</Label>
            <Input
              disabled={!canWrite}
              id="eway-password"
              type="password"
              autoComplete="new-password"
              placeholder={
                settings.ewayPasswordSet
                  ? "•••••••• (leave blank to keep)"
                  : "Optional E-Way portal password"
              }
              onChange={(event) =>
                setForm({ ...form, ewayPassword: event.target.value })
              }
              value={form.ewayPassword}
            />
          </div>
        </div>
      </section>

      <section className="rounded-lg border bg-card">
        <div className="px-4 py-2.5 bg-muted/40 border-b">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            TDS &amp; TCS Statutory Numbers
          </h2>
        </div>
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="gst-tds-tan">TDS Deductor TAN</Label>
            <Input
              disabled={!canWrite}
              id="gst-tds-tan"
              maxLength={10}
              className="uppercase tabular-nums"
              placeholder="e.g. MUMA12345B"
              value={form.tdsDeductorTan}
              onChange={(event) =>
                setForm({
                  ...form,
                  tdsDeductorTan: event.target.value.toUpperCase(),
                })
              }
            />
            <span className="text-xs text-muted-foreground">
              10-character TAN for Form 26Q/27Q filings and certificates.
            </span>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="gst-tcs-pan">TCS Collector PAN</Label>
            <Input
              disabled={!canWrite}
              id="gst-tcs-pan"
              maxLength={10}
              className="uppercase tabular-nums"
              placeholder="e.g. AAAAA0000A"
              value={form.tcsCollectorPan}
              onChange={(event) =>
                setForm({
                  ...form,
                  tcsCollectorPan: event.target.value.toUpperCase(),
                })
              }
            />
            <span className="text-xs text-muted-foreground">
              Collector PAN printed on TCS returns and statements.
            </span>
          </div>
        </div>
      </section>

      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2Icon aria-hidden="true" />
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
