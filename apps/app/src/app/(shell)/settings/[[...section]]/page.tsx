import {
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
import { createStockValuation } from "@indisoftpro/services/stock";
import { getProcurementSettings } from "@indisoftpro/services/procurement";
import { getBillWiseSettings } from "@indisoftpro/services/billwise";
import { BillWiseSettingsCard } from "@/components/billwise/billwise-settings-card";
import { AssistantNotesSettings } from "@/modules/settings/assistant-notes-settings";
import { FiscalYearSettings } from "@/modules/settings/fiscal-year-settings";
import { AiSettings } from "@/modules/settings/ai-settings";
import { AppearanceSettingsPanel } from "@/modules/settings/appearance-settings";
import {
  getAiSettingsAction,
  getBooksHealthAction,
  getFiscalYearsAction,
  getSecuritySettingsAction,
  getSettingsBundleAction,
  getSetupChecklistAction,
  listActiveSessionsAction,
} from "./actions";
import { authorize } from "@indisoftpro/services/security";
import { getCpcBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
import { CpcSettingsPanel } from "@/modules/cpc/cpc-settings-panel";
import {
  BackupSettingsPanel,
  BooksHealthPanel,
  NegativeStockSettingsPanel,
  NumberingSettingsPanel,
  ProcurementSettingsPanel,
  ProfileSettingsPanel,
  TeamSettingsPanel,
  TemplateSettingsPanel,
} from "@/modules/settings/company-settings-panels";
import { resolveSettingsEntry } from "@/config/nav-manifest";
import { companyHref } from "@indisoftpro/config/handles";
import { ImportHubScreen } from "@/modules/import/import-hub-screen";
import { listRecentImportJobsAction } from "@/app/(shell)/import/actions";

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section } = await params;
  const rawId = section?.[0];
  if ((section?.length ?? 0) > 1) notFound();
  if (rawId === "developer" || rawId === "api" || rawId === "webhooks") {
    notFound();
  }

  const resolved = resolveSettingsEntry(rawId);
  const item = {
    id: resolved.id.replace(/^settings\./, ""),
    label: resolved.title,
    description: resolved.description,
  };
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    if (
      resolution.block === "no-company" ||
      resolution.block === "not-a-member"
    ) {
      redirect("/onboarding");
    }
    return <TenantBlocked block={resolution.block} />;
  }

  const { tenant } = resolution;

  if (
    rawId === "billing" ||
    rawId === "subscription" ||
    rawId === "plans" ||
    item.id === "billing"
  ) {
    if (isBillingEnabled()) {
      redirect(companyHref(tenant.handle, "/billing"));
    } else {
      notFound();
    }
  }
  const [
    fiscalYears,
    aiSettings,
    bundleRes,
    stockConfig,
    booksHealthRes,
    securityRes,
    procSettings,
    checklistRes,
    sessionsRes,
    cpcRes,
    billWiseSettings,
  ] = await Promise.all([
    item.id === "books" ? getFiscalYearsAction() : Promise.resolve(null),
    item.id === "assistant" ? getAiSettingsAction() : Promise.resolve(null),
    getSettingsBundleAction(),
    item.id === "books"
      ? createStockValuation().getConfig(scopeFor(tenant))
      : Promise.resolve(null),
    item.id === "books" ? getBooksHealthAction() : Promise.resolve(null),
    item.id === "team" ? getSecuritySettingsAction() : Promise.resolve(null),
    item.id === "books"
      ? getProcurementSettings(scopeFor(tenant))
      : Promise.resolve(null),
    item.id === "profile" ? getSetupChecklistAction() : Promise.resolve(null),
    item.id === "team" ? listActiveSessionsAction() : Promise.resolve(null),
    item.id === "cpc" ? getCpcBootstrapAction() : Promise.resolve(null),
    item.id === "books"
      ? getBillWiseSettings(scopeFor(tenant))
      : Promise.resolve(null),
  ]);
  const bundle = bundleRes.ok ? bundleRes.data : null;
  const booksHealth = booksHealthRes?.ok ? booksHealthRes.data : null;
  const securitySettings = securityRes?.ok ? securityRes.data : null;
  const setupChecklist = checklistRes?.ok ? checklistRes.data : null;
  const activeSessions = sessionsRes?.ok ? sessionsRes.data : [];

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6">
      <div className="flex flex-1 flex-col gap-6">
        <div>
          <h1 className="text-title text-foreground">
            Settings - {item.label}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {item.description}
          </p>
        </div>

        {item.id === "profile" && bundle && (
          <ProfileSettingsPanel
            bundle={bundle}
            role={tenant.role}
            checklist={setupChecklist}
          />
        )}

        {item.id === "books" && (
          <div className="flex flex-col gap-6">
            {booksHealth && (
              <BooksHealthPanel
                initialReport={booksHealth}
                canManage={bundle?.canManage ?? false}
              />
            )}
            {fiscalYears && <FiscalYearSettings initial={fiscalYears} />}
            {bundle && <NumberingSettingsPanel bundle={bundle} />}
            {bundle && stockConfig && (
              <NegativeStockSettingsPanel
                initialPolicy={stockConfig.negativeStock}
                canManage={bundle.canManage}
              />
            )}
            {bundle && procSettings && (
              <ProcurementSettingsPanel
                initial={procSettings}
                canManage={bundle.canManage}
              />
            )}
            {billWiseSettings && (
              <BillWiseSettingsCard
                initialSettings={billWiseSettings}
                canEdit={bundle?.canManage ?? false}
              />
            )}
          </div>
        )}

        {item.id === "templates" && bundle && (
          <TemplateSettingsPanel bundle={bundle} />
        )}

        {item.id === "team" && bundle && (
          <TeamSettingsPanel
            bundle={bundle}
            initialSecurity={securitySettings}
            initialSessions={activeSessions}
          />
        )}

        {item.id === "assistant" && (
          <div className="flex flex-col gap-6">
            {aiSettings && <AiSettings initial={aiSettings} />}
            <AssistantNotesSettings
              canWrite={authorize(tenant.role, "settings:manage").allowed}
              derivedFacts={await computeDerivedBusinessProfile(
                scopeFor(tenant),
              )}
              initialNotes={await createAiNotesStore().list(scopeFor(tenant))}
            />
          </div>
        )}

        {item.id === "appearance" && <AppearanceSettingsPanel />}

        {item.id === "backup" && bundle && (
          <BackupSettingsPanel bundle={bundle} />
        )}

        {item.id === "migration" && (
          <ImportHubScreen
            canWrite={tenant.role !== "viewer"}
            companyName={
              tenant.tradeName || tenant.legalName || "Your Company"
            }
            recentJobs={
              (await listRecentImportJobsAction().then((r) =>
                r.ok ? r.data : [],
              )) ?? []
            }
          />
        )}

        {item.id === "messaging" && (
          <div className="flex flex-col gap-6">
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-4 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/20 dark:text-blue-300">
              <p className="font-semibold text-blue-900 dark:text-blue-200">
                Customer Messaging Strategy (Zero DLT Barrier)
              </p>
              <p className="mt-1 leading-relaxed text-blue-800/90 dark:text-blue-400/90">
                Indian government regulations require commercial SMS senders to
                pay one-time DLT registration and template fees. Indisoftpro
                provides a complete <strong>No-DLT communication stack</strong>{" "}
                on day one using your browser/phone WhatsApp, verified Resend
                Email, and Cashfree automated payment notifications.
              </p>
            </div>

            <div className="grid gap-4">
              {/* Channel 1: Click-to-send WhatsApp */}
              <div className="rounded-xl bg-card p-5 shadow-(--p-shadow-container) flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                      <MessageSquareIcon className="size-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        Click-to-send WhatsApp (wa.me)
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Opens WhatsApp on phone/web with pre-filled message,
                        invoice PDF &amp; payment link
                      </p>
                    </div>
                  </div>
                  <Badge variant="success-light">Active (Zero Setup)</Badge>
                </div>
                <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                  <span>
                    Uses your personal/business WhatsApp. Supports mobile Web
                    Share API for 1-tap PDF sharing.
                  </span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    Ready to use
                  </span>
                </div>
              </div>

              {/* Channel 2: Email via Resend */}
              <div className="rounded-xl bg-card p-5 shadow-(--p-shadow-container) flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                      <MailIcon className="size-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        Email Delivery (Resend)
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Transactional invoices with PDF attached and one-click
                        pay button
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant={
                      process.env["RESEND_API_KEY"]
                        ? "success-light"
                        : "secondary"
                    }
                  >
                    {process.env["RESEND_API_KEY"]
                      ? "Domain Configured"
                      : "Not connected"}
                  </Badge>
                </div>
                <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                  <span>
                    Domain verification status derived from server
                    configuration.
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {process.env["RESEND_API_KEY"]
                      ? "Email provider active"
                      : "Configure email provider in workspace environment"}
                  </span>
                </div>
              </div>

              {/* Channel 3: Cashfree Payment Link Notifications */}
              {(() => {
                const cashfreeConnected = Boolean(
                  process.env["CASHFREE_APP_ID"] &&
                  process.env["CASHFREE_SECRET_KEY"],
                );
                return (
                  <div className="rounded-xl bg-card p-5 shadow-(--p-shadow-container) flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="flex size-9 items-center justify-center rounded-lg bg-info text-info-foreground">
                          <CreditCardIcon className="size-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-foreground">
                            Cashfree Gateway Customer Notifications
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            Customer SMS &amp; Email payment link alerts via
                            Cashfree
                          </p>
                        </div>
                      </div>
                      <Badge
                        variant={
                          cashfreeConnected ? "success-light" : "secondary"
                        }
                      >
                        {cashfreeConnected ? "Configured" : "Not connected"}
                      </Badge>
                    </div>
                    <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                      <span>
                        Cashfree delivers payment reminder alerts when your
                        merchant gateway is configured.
                      </span>
                      <span className="text-xs font-medium text-muted-foreground">
                        {cashfreeConnected
                          ? "Gateway configured"
                          : "Requires Cashfree credentials"}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Channel 4: Automated WhatsApp Cloud API */}
              <div className="rounded-xl bg-card p-5 shadow-(--p-shadow-container) flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-success text-success-foreground">
                      <MessageSquareIcon className="size-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        WhatsApp Cloud API (Automated)
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Automated server-side WhatsApp reminders with utility
                        templates
                      </p>
                    </div>
                  </div>
                  <Badge variant="outline">Optional Upgrade</Badge>
                </div>
                <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                  <span>
                    Requires Meta Business verification and WHATSAPP_API_TOKEN.
                    Consent logged per recipient.
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    Unverified
                  </span>
                </div>
              </div>

              {/* Channel 5: Direct SMS (DLT) */}
              <div className="rounded-xl bg-muted/20 p-5 shadow-(--p-shadow-container) flex flex-col gap-3 opacity-90">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <MessageSquareIcon className="size-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        Direct SMS Gateway
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Transactional SMS via Indian telecom DLT route
                      </p>
                    </div>
                  </div>
                  <Badge variant="secondary">Optional · Disabled</Badge>
                </div>
                <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground flex items-center justify-between">
                  <span className="text-warning-foreground font-medium">
                    Optional. Needs DLT registration (one-time
                    government-mandated fee). Not required to use the app.
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Disabled
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {item.id === "cpc" && cpcRes?.ok && (
          <CpcSettingsPanel
            initialSettings={cpcRes.data.settings}
            profitCentres={cpcRes.data.profitCentres}
            groups={cpcRes.data.groups}
            canManage={cpcRes.data.canManageCostCentres}
          />
        )}
      </div>
    </main>
  );
}
