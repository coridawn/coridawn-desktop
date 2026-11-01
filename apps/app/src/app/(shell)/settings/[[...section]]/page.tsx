import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  CopyIcon,
  LinkIcon,
  SettingsIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { notFound } from "next/navigation";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import { FiscalYearSettings } from "@/modules/settings/fiscal-year-settings";
import { AiSettings } from "@/modules/settings/ai-settings";
import { getAiSettingsAction, getFiscalYearsAction } from "./actions";
import { SettingsTree, settingsSections } from "./settings-tree";

function ReadonlyField({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <Card className="py-0">
      <CardPanel className="flex flex-col gap-2 p-4">
        <span className="font-semibold text-sm">{label}</span>
        <div className="flex gap-2">
          <Input
            aria-label={label}
            className="font-mono"
            readOnly
            value={value}
          />
          <Button aria-label={`Copy ${label}`} size="icon" variant="ghost">
            <CopyIcon aria-hidden="true" />
          </Button>
        </div>
        <span className="text-muted-foreground text-xs">{hint}</span>
      </CardPanel>
    </Card>
  );
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section } = await params;
  const id = section?.[0] ?? "general";
  const item = settingsSections
    .flatMap((g) => g.items)
    .find((i) => i.id === id);
  if (!item || (section?.length ?? 0) > 1) notFound();
  const resolution = id === "general" ? await resolveTenant() : null;
  const fiscalYears = id === "books" ? await getFiscalYearsAction() : null;
  const aiSettings = id === "ai" ? await getAiSettingsAction() : null;
  return (
    <main className="flex flex-col gap-6 p-6 lg:flex-row">
      <SettingsTree active={id} />
      <div className="flex max-w-3xl flex-1 flex-col gap-6">
        <h1 className="font-semibold text-2xl">Settings - {item.label}</h1>
        {id === "books" && fiscalYears ? (
          <FiscalYearSettings initial={fiscalYears} />
        ) : id === "ai" && aiSettings ? (
          <AiSettings initial={aiSettings} />
        ) : id === "general" ? (
          resolution?.ok ? (
            <section className="flex flex-col gap-3">
              <h2 className="flex items-center gap-2 font-semibold text-lg">
                Company ID{" "}
                <LinkIcon
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
              </h2>
              <p className="text-sm">
                Identifiers used by integrations and support for this company.
              </p>
              <ReadonlyField
                hint="Share this with support when asking for help."
                label="Company ID"
                value={resolution.tenant.companyId}
              />
              <div className="grid gap-3 md:grid-cols-2">
                <ReadonlyField
                  hint="Shown on invoices and reports."
                  label="Company name"
                  value={resolution.tenant.companyName}
                />
                <ReadonlyField
                  hint="What you are allowed to do in this company."
                  label="Your role"
                  value={resolution.tenant.role}
                />
              </div>
            </section>
          ) : (
            <TenantBlocked block={resolution?.block ?? "signed-out"} />
          )
        ) : (
          <EmptyScene
            description="These settings arrive in a later phase."
            icon={SettingsIcon}
            title={`${item.label} settings`}
          />
        )}
      </div>
    </main>
  );
}
