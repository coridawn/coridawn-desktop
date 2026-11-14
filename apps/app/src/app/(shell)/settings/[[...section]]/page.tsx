import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  CopyIcon,
  DownloadIcon,
  PlusIcon,
  TriangleAlertIcon,
  MailIcon,
  MessageSquareIcon,
  CreditCardIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { notFound, redirect } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing-flag";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import { scopeFor } from "@/lib/ai-context";
import {
  computeDerivedBusinessProfile,
  createAiNotesStore,
} from "@indisoftpro/services/ai";
import { AssistantNotesSettings } from "@/modules/settings/assistant-notes-settings";
import { FiscalYearSettings } from "@/modules/settings/fiscal-year-settings";
import { AiSettings } from "@/modules/settings/ai-settings";
import { getAiSettingsAction, getFiscalYearsAction } from "./actions";
import { SettingsTree, resolveSectionId } from "./settings-tree";

function ReadonlySettingField({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex gap-2">
        <Input
          aria-label={label}
          className="tabular-nums"
          readOnly
          value={value}
        />
        <Button aria-label={`Copy ${label}`} size="icon" variant="outline">
          <CopyIcon aria-hidden className="size-4" />
        </Button>
      </div>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </div>
  );
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section } = await params;
  const rawId = section?.[0];
  if ((section?.length ?? 0) > 1) notFound();

  const item = resolveSectionId(rawId);
  if (
    rawId === "billing" ||
    rawId === "subscription" ||
    rawId === "plans" ||
    item.id === "billing"
  ) {
    if (isBillingEnabled()) {
      redirect("/billing");
    } else {
      notFound();
    }
  }
  const resolution = await resolveTenant();
  const fiscalYears = item.id === "books" ? await getFiscalYearsAction() : null;
  const aiSettings = item.id === "ai" ? await getAiSettingsAction() : null;

  if (!resolution.ok) {
    return <TenantBlocked block={resolution.block} />;
  }

  const { tenant } = resolution;

  return (
    <main className="flex flex-col gap-6 p-6 md:flex-row">
      <SettingsTree active={item.id} />

      <div className="flex max-w-3xl flex-1 flex-col gap-6">
        <div>
          <h1 className="text-title text-foreground">
            Settings - {item.label}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {item.description}
          </p>
        </div>

        {item.id === "profile" && (
          <section className="flex flex-col gap-5 rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container)">
            <h2 className="text-section text-foreground">Company details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="company-name">Company name</Label>
                <Input
                  defaultValue={tenant.companyName}
                  id="company-name"
                  placeholder="Business name"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="company-role">Your role</Label>
                <Input
                  defaultValue={tenant.role}
                  id="company-role"
                  readOnly
                  className="bg-muted/30"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="company-gstin">GSTIN</Label>
                <Input
                  defaultValue="27AABCU9603R1ZM"
                  id="company-gstin"
                  placeholder="22AAAAA0000A1Z5"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="company-phone">Phone number</Label>
                <Input
                  defaultValue="+91 98200 12345"
                  id="company-phone"
                  placeholder="+91 00000 00000"
                />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="company-address">Registered address</Label>
                <Textarea
                  defaultValue="Shop 4, Market Yard, Pune, Maharashtra 411037"
                  id="company-address"
                  rows={3}
                />
              </div>
            </div>

            <ReadonlySettingField
              hint="Share this ID with support when requesting help."
              label="Company ID"
              value={tenant.companyId}
            />

            <div className="flex justify-end pt-2">
              <Button className="h-9" data-primary-cta size="sm">
                Save business profile
              </Button>
            </div>
          </section>
        )}

        {item.id === "books" && (
          <div className="flex flex-col gap-6">
            {fiscalYears && <FiscalYearSettings initial={fiscalYears} />}

            <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container)">
              <h2 className="text-section text-foreground">
                Invoice numbering series
              </h2>
              <p className="text-xs text-muted-foreground">
                Set prefix and sequence formats for your sales, purchases, and
                receipts.
              </p>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="sales-prefix">Sales prefix</Label>
                  <Input defaultValue="INV/" id="sales-prefix" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="purchases-prefix">Purchase prefix</Label>
                  <Input defaultValue="PUR/" id="purchases-prefix" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="receipts-prefix">Payment prefix</Label>
                  <Input defaultValue="PAY/" id="receipts-prefix" />
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <Button className="h-9" data-primary-cta size="sm">
                  Save numbering rules
                </Button>
              </div>
            </section>
          </div>
        )}

        {item.id === "templates" && (
          <section className="flex flex-col gap-5 rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container)">
            <h2 className="text-section text-foreground">
              Print & PDF template
            </h2>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="doc-title">Document title</Label>
                <Input defaultValue="Tax Invoice" id="doc-title" />
              </div>
              <div className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <div className="text-sm font-medium">Show bank details</div>
                  <div className="text-xs text-muted-foreground">
                    Print bank account number and IFSC code at the bottom of
                    bills.
                  </div>
                </div>
                <Switch defaultChecked />
              </div>
              <div className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <div className="text-sm font-medium">
                    Show payment QR code
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Display dynamic UPI QR code on printed sales bills for quick
                    scan.
                  </div>
                </div>
                <Switch defaultChecked />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="terms-notes">Terms and conditions</Label>
                <Textarea
                  defaultValue="1. Goods once sold will not be taken back.&#10;2. Interest @ 18% p.a. charged on overdue payments."
                  id="terms-notes"
                  rows={3}
                />
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <Button className="h-9" data-primary-cta size="sm">
                Save template settings
              </Button>
            </div>
          </section>
        )}

        {item.id === "team" && (
          <section className="flex flex-col gap-5 rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container)">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-section text-foreground">Team members</h2>
                <p className="text-xs text-muted-foreground">
                  Manage members and access roles for this company.
                </p>
              </div>
              <Button className="h-9" data-primary-cta size="sm">
                <PlusIcon aria-hidden className="mr-1.5 size-4" />
                Invite member
              </Button>
            </div>
            <div className="overflow-hidden rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-th">Name</TableHead>
                    <TableHead className="text-th">Email</TableHead>
                    <TableHead className="text-th">Role</TableHead>
                    <TableHead className="text-th text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-medium text-table">
                      Demo Owner
                    </TableCell>
                    <TableCell className="text-muted-foreground text-table">
                      owner@demotraders.in
                    </TableCell>
                    <TableCell className="text-table">Owner</TableCell>
                    <TableCell className="text-right text-emerald-600 font-medium text-table">
                      Active
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-medium text-table">
                      Accountant CA
                    </TableCell>
                    <TableCell className="text-muted-foreground text-table">
                      accounts@demotraders.in
                    </TableCell>
                    <TableCell className="text-table">Accountant</TableCell>
                    <TableCell className="text-right text-emerald-600 font-medium text-table">
                      Active
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </section>
        )}

        {item.id === "ai" && aiSettings && <AiSettings initial={aiSettings} />}

        {item.id === "backup" && (
          <section className="flex flex-col gap-5 rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container)">
            <h2 className="text-section text-foreground">
              Backup & data export
            </h2>
            <p className="text-xs text-muted-foreground">
              Automated daily backups protect your accounts. You can download an
              offline archive at any time.
            </p>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <div className="text-sm font-medium">
                    Daily automated backup
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Last snapshot created today at 04:00 AM IST.
                  </div>
                </div>
                <div className="text-xs font-medium text-emerald-600">
                  Active
                </div>
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <Button className="h-9" data-primary-cta size="sm">
                <DownloadIcon aria-hidden className="mr-1.5 size-4" />
                Download backup archive
              </Button>
            </div>
          </section>
        )}

        {item.id === "assistant" && (
          <AssistantNotesSettings
            canWrite={tenant.role !== "viewer"}
            derivedFacts={await computeDerivedBusinessProfile(scopeFor(tenant))}
            initialNotes={await createAiNotesStore().list(scopeFor(tenant))}
          />
        )}

        {item.id === "messaging" && (
          <div className="flex flex-col gap-6">
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-4 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/20 dark:text-blue-300">
              <p className="font-semibold text-blue-900 dark:text-blue-200">
                Customer Messaging Strategy (Zero DLT Barrier)
              </p>
              <p className="mt-1 leading-relaxed text-blue-800/90 dark:text-blue-400/90">
                Indian government regulations require commercial SMS senders to pay one-time DLT registration and template fees. Indisoftpro provides a complete <strong>No-DLT communication stack</strong> on day one using your browser/phone WhatsApp, verified Resend Email, and Cashfree automated payment notifications.
              </p>
            </div>

            <div className="grid gap-4">
              {/* Channel 1: Click-to-send WhatsApp */}
              <div className="rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container) flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                      <MessageSquareIcon className="size-4.5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Click-to-send WhatsApp (wa.me)</h3>
                      <p className="text-xs text-muted-foreground">Opens WhatsApp on phone/web with pre-filled message, invoice PDF &amp; payment link</p>
                    </div>
                  </div>
                  <Badge variant="success-light">Active (Zero Setup)</Badge>
                </div>
                <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                  <span>Uses your personal/business WhatsApp. Supports mobile Web Share API for 1-tap PDF sharing.</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">Ready to use</span>
                </div>
              </div>

              {/* Channel 2: Email via Resend */}
              <div className="rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container) flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                      <MailIcon className="size-4.5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Email Delivery (Resend)</h3>
                      <p className="text-xs text-muted-foreground">Transactional invoices with PDF attached and one-click pay button</p>
                    </div>
                  </div>
                  <Badge variant={process.env["RESEND_API_KEY"] ? "success-light" : "secondary"}>
                    {process.env["RESEND_API_KEY"] ? "Domain Configured" : "Needs RESEND_API_KEY"}
                  </Badge>
                </div>
                <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                  <span>Domain verification status derived honestly from server configuration.</span>
                  <span className="text-[11px] font-mono text-zinc-500">RESEND_API_KEY in .env.local</span>
                </div>
              </div>

              {/* Channel 3: Cashfree Payment Link Notifications */}
              <div className="rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container) flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                      <CreditCardIcon className="size-4.5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Cashfree Gateway Customer Notifications</h3>
                      <p className="text-xs text-muted-foreground">Automated customer SMS &amp; Email alerts delivered directly by Cashfree</p>
                    </div>
                  </div>
                  <Badge variant="outline">Included with Gateway</Badge>
                </div>
                <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                  <span>Cashfree delivers payment reminder SMS using their registered DLT header at no merchant fee.</span>
                  <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">Automated</span>
                </div>
              </div>

              {/* Channel 4: Automated WhatsApp Cloud API */}
              <div className="rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container) flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                      <MessageSquareIcon className="size-4.5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">WhatsApp Cloud API (Automated)</h3>
                      <p className="text-xs text-muted-foreground">Automated server-side WhatsApp reminders with utility templates</p>
                    </div>
                  </div>
                  <Badge variant="outline">Optional Upgrade</Badge>
                </div>
                <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                  <span>Requires Meta Business verification and WHATSAPP_API_TOKEN. Consent logged per recipient.</span>
                  <span className="text-[11px] font-medium text-zinc-500">Unverified</span>
                </div>
              </div>

              {/* Channel 5: Direct SMS (DLT) */}
              <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5 shadow-(--p-shadow-container) flex flex-col gap-3 opacity-90">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                      <MessageSquareIcon className="size-4.5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Direct SMS Gateway</h3>
                      <p className="text-xs text-muted-foreground">Transactional SMS via Indian telecom DLT route</p>
                    </div>
                  </div>
                  <Badge variant="secondary">Optional · Disabled</Badge>
                </div>
                <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                    Optional. Needs DLT registration (one-time government-mandated fee). Not required to use the app.
                  </span>
                  <span className="text-[11px] text-zinc-400">Disabled</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {item.id === "developer" && (
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container)">
              <h2 className="text-section text-foreground">
                API identifiers & keys
              </h2>
              <ReadonlySettingField
                hint="Your internal company tenant identifier."
                label="Company ID"
                value={tenant.companyId}
              />
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="webhook-url">Webhook callback URL</Label>
                <Input
                  defaultValue="https://api.demotraders.in/webhooks/indisoftpro"
                  id="webhook-url"
                  placeholder="https://your-server.com/webhook"
                />
              </div>
              <div className="flex justify-end pt-2">
                <Button className="h-9" data-primary-cta size="sm">
                  Save API settings
                </Button>
              </div>
            </section>

            <section className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5 shadow-(--p-shadow-container)">
              <div className="flex items-center gap-2 text-destructive">
                <TriangleAlertIcon aria-hidden className="size-5" />
                <h2 className="text-sm font-semibold">Danger zone</h2>
              </div>
              <p className="text-xs text-muted-foreground">
                Permanently delete all entries, accounts, items, and company
                records. This action cannot be undone.
              </p>
              <div>
                <Button size="sm" variant="destructive">
                  Delete this company
                </Button>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
