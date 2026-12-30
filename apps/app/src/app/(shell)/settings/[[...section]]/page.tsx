import {
  MailIcon,
  MessageSquareIcon,
  CreditCardIcon,
} from "@coridawn/ui/components/ui/icons";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { notFound, redirect } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing-flag";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import { scopeFor } from "@/lib/ai-context";
import {
  computeDerivedBusinessProfile,
  createAiNotesStore,
} from "@coridawn/services/ai";
import { createStockValuation } from "@coridawn/services/stock";
import { getProcurementSettings } from "@coridawn/services/procurement";
import { getBillWiseSettings } from "@coridawn/services/billwise";
import { BillWiseSettingsCard } from "@/components/billwise/billwise-settings-card";
import { AssistantNotesSettings } from "@/modules/settings/assistant-notes-settings";
import { FiscalYearSettings } from "@/modules/settings/fiscal-year-settings";
import { AiSettings } from "@/modules/settings/ai-settings";
import { AppearanceSettingsPanel } from "@/modules/settings/appearance-settings";
import { AccessibilitySettingsPanel } from "@/modules/settings/accessibility-settings";
import { VisualEffectsSettingsCard } from "@/components/settings/visual-effects-settings-card";
import {
  getAiSettingsAction,
  getBooksHealthAction,
  getFiscalYearsAction,
  getSecuritySettingsAction,
  getSettingsBundleAction,
  getSetupChecklistAction,
} from "./actions";
import { authorize } from "@coridawn/services/security";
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
import { CompanySecuritySettingsPanel } from "@/modules/settings/company-security-settings";
import { resolveSettingsEntry } from "@/config/nav-manifest";
import { companyHref } from "@coridawn/config/handles";
import { ImportHubScreen } from "@/modules/import/import-hub-screen";
import { SceneHeader } from "@/components/shell/scene-header";
import { listRecentImportJobsAction } from "@/app/(shell)/import/actions";
import { headers } from "next/headers";
import { getActiveSessionFromHeaders } from "@coridawn/auth";
import { ACCOUNTS_URL } from "@coridawn/config/urls";
import { getAccountPersonalProfile } from "@coridawn/services";
import { AccountProfilePanel } from "@/modules/settings/account-profile-panel";
import { BillingTiersClient } from "@/components/features/billing-tiers-client";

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

  if (item.id === "account") {
    const session = await getActiveSessionFromHeaders(await headers());
    if (!session?.userId) {
      return <TenantBlocked block="signed-out" />;
    }
    const [personalProfile, maybeTenant] = await Promise.all([
      getAccountPersonalProfile(session.userId),
      resolveTenant(),
    ]);
    const companyProfileHref = maybeTenant.ok
      ? companyHref(maybeTenant.tenant.handle, "/settings/company")
      : undefined;
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-8 pb-24 md:pb-12">
        <div className="flex flex-1 flex-col gap-6">
          <SceneHeader
            variant="index"
            title="Profile"
            description="Your personal name, phone, role, workspace mode, and account links."
          />
          {personalProfile && (
            <AccountProfilePanel
              profile={personalProfile}
              accountsUrl={ACCOUNTS_URL}
              companyProfileHref={companyProfileHref}
            />
          )}
        </div>
      </main>
    );
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    if (
      resolution.block === "no-company" ||
      resolution.block === "not-a-member"
    ) {
      redirect("/welcome");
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
    }
    return <BillingTiersClient />;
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
    item.id === "team" || item.id === "security"
      ? getSecuritySettingsAction()
      : Promise.resolve(null),
    item.id === "books"
      ? getProcurementSettings(scopeFor(tenant))
      : Promise.resolve(null),
    item.id === "profile" ? getSetupChecklistAction() : Promise.resolve(null),
    item.id === "cpc" ? getCpcBootstrapAction() : Promise.resolve(null),
    item.id === "books"
      ? getBillWiseSettings(scopeFor(tenant))
      : Promise.resolve(null),
  ]);
  const bundle = bundleRes.ok ? bundleRes.data : null;
  const booksHealth = booksHealthRes?.ok ? booksHealthRes.data : null;
  const securitySettings = securityRes?.ok ? securityRes.data : null;
  const setupChecklist = checklistRes?.ok ? checklistRes.data : null;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-5">
      <div className="flex flex-1 flex-col gap-6">
        <SceneHeader
          variant="index"
          title={`Settings - ${item.label}`}
          description={item.description}
        />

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
          />
        )}

        {item.id === "security" && (
          <CompanySecuritySettingsPanel
            initial={securitySettings}
            initialError={
              securityRes && !securityRes.ok ? securityRes.error : undefined
            }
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

        {item.id === "appearance" && (
          <div className="flex flex-col gap-6">
            <VisualEffectsSettingsCard />
            <AppearanceSettingsPanel />
          </div>
        )}

        {item.id === "accessibility" && <AccessibilitySettingsPanel />}

        {item.id === "backup" && bundle && (
          <BackupSettingsPanel bundle={bundle} />
        )}

        {item.id === "migration" && (
          <ImportHubScreen
            canWrite={tenant.role !== "viewer"}
            companyName={tenant.tradeName || tenant.legalName || "Your Company"}
            recentJobs={
              (await listRecentImportJobsAction().then((r) =>
                r.ok ? r.data : [],
              )) ?? []
            }
          />
        )}

        {item.id === "messaging" && (
          <div className="flex flex-col gap-6">
            <Alert variant="info">
              <AlertTitle>
                Customer Messaging Strategy (Zero DLT Barrier)
              </AlertTitle>
              <AlertDescription>
                Indian government regulations require commercial SMS senders to
                pay one-time DLT registration and template fees. Coridawn
                provides a complete <strong>No-DLT communication stack</strong>{" "}
                on day one using your browser/phone WhatsApp, verified Resend
                Email, and Cashfree automated payment notifications.
              </AlertDescription>
            </Alert>

            <div className="grid gap-4">
              {/* Channel 1: Click-to-send WhatsApp */}
              <div className="rounded-2xl bg-card p-5 shadow-container flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-badge-success text-badge-success-foreground">
                      <MessageSquareIcon
                        className="size-4"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="flex flex-col gap-0.5">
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
                <div className="pt-2 border-t border-border-subdued text-xs text-muted-foreground flex items-center justify-between gap-3">
                  <span>
                    Uses your personal/business WhatsApp. Supports mobile Web
                    Share API for 1-tap PDF sharing.
                  </span>
                  <span className="font-medium text-foreground shrink-0">
                    Ready to use
                  </span>
                </div>
              </div>

              {/* Channel 2: Email via Resend */}
              <div className="rounded-2xl bg-card p-5 shadow-container flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-badge-info text-badge-info-foreground">
                      <MailIcon className="size-4" aria-hidden="true" />
                    </div>
                    <div className="flex flex-col gap-0.5">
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
                <div className="pt-2 border-t border-border-subdued text-xs text-muted-foreground flex items-center justify-between gap-3">
                  <span>
                    Domain verification status derived from server
                    configuration.
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground shrink-0">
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
                  <div className="rounded-2xl bg-card p-5 shadow-container flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-badge-info text-badge-info-foreground">
                          <CreditCardIcon
                            className="size-4"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="flex flex-col gap-0.5">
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
                    <div className="pt-2 border-t border-border-subdued text-xs text-muted-foreground flex items-center justify-between gap-3">
                      <span>
                        Cashfree delivers payment reminder alerts when your
                        merchant gateway is configured.
                      </span>
                      <span className="text-xs font-medium text-muted-foreground shrink-0">
                        {cashfreeConnected
                          ? "Gateway configured"
                          : "Requires Cashfree credentials"}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Channel 4: Automated WhatsApp Cloud API */}
              <div className="rounded-2xl bg-card p-5 shadow-container flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-badge-success text-badge-success-foreground">
                      <MessageSquareIcon
                        className="size-4"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="flex flex-col gap-0.5">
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
                <div className="pt-2 border-t border-border-subdued text-xs text-muted-foreground flex items-center justify-between gap-3">
                  <span>
                    Requires Meta Business verification and WHATSAPP_API_TOKEN.
                    Consent logged per recipient.
                  </span>
                  <span className="text-xs font-medium text-muted-foreground shrink-0">
                    Unverified
                  </span>
                </div>
              </div>

              {/* Channel 5: Direct SMS (DLT) */}
              <div className="rounded-2xl bg-card p-5 shadow-container flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-subdued text-muted-foreground">
                      <MessageSquareIcon
                        className="size-4"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="flex flex-col gap-0.5">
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
                <div className="pt-2 border-t border-border-subdued text-xs text-muted-foreground flex items-center justify-between gap-3">
                  <span className="font-medium text-foreground">
                    Optional. Needs DLT registration (one-time
                    government-mandated fee). Not required to use the app.
                  </span>
                  <span className="text-xs text-muted-foreground shrink-0">
                    Disabled
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {item.id === "cpc" &&
          (cpcRes?.ok ? (
            <CpcSettingsPanel
              initialSettings={cpcRes.data.settings}
              profitCentres={cpcRes.data.profitCentres}
              groups={cpcRes.data.groups}
              canManage={cpcRes.data.canManageCostCentres}
            />
          ) : (
            <Alert variant="error">
              <AlertTitle>
                Unable to load Cost &amp; profit centre settings
              </AlertTitle>
              <AlertDescription>
                {cpcRes?.error ??
                  "Please refresh the page or check database migrations."}
              </AlertDescription>
            </Alert>
          ))}
      </div>
    </main>
  );
}
