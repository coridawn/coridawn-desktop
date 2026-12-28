import type { Metadata } from "next";
import { BuildingIcon } from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { InfoBanner } from "@/components/patterns/info-banner";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { portfolioOverview } from "@coridawn/services/ai";
import { resolveUser } from "@/lib/tenant-context";
import { thisFy } from "@/lib/tenant-gate";
import { CompanyCard } from "@/modules/ai/company-card";

export const metadata: Metadata = { title: "All companies — Coridawn" };

const header = (
  <SceneHeader
    description="Every company you belong to, side by side. Each card reads that company's own books."
    icon={<BuildingIcon aria-hidden="true" className="size-5 text-chart-1" />}
    title="All companies"
  />
);

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-col gap-1 p-4">
        <span className="text-muted-foreground text-xs">{label}</span>
        <Money className="font-semibold text-2xl" compact value={value} />
      </div>
    </div>
  );
}

export default async function PortfolioPage() {
  const user = await resolveUser();
  if (!user) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block="signed-out" />
      </main>
    );
  }

  const fy = thisFy();
  const overview = await portfolioOverview(user.id, fy.from, fy.to);
  const { companies, totals, overlaps } = overview;

  if (companies.length === 0) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          illustration="onboarding-setup"
          illustrationSize="lg"
          description="Create a company or accept an invitation, and its figures will appear here."
          icon={BuildingIcon}
          title="No companies yet"
        />
      </main>
    );
  }

  const limitedCompanies = companies.filter(
    (c) => c.company.role !== "owner" && c.company.role !== "admin",
  );

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <p className="text-muted-foreground text-sm">
        {fy.from} to {fy.to}
      </p>
      {limitedCompanies.length > 0 && (
        <InfoBanner>
          Note: {limitedCompanies.length}{" "}
          {limitedCompanies.length === 1 ? "business is" : "businesses are"} in
          view-only or staff scope (
          {limitedCompanies.map((c) => c.company.name).join(", ")}).
          Consolidated totals only reflect companies where you hold active
          membership.
        </InfoBanner>
      )}

      <section className="grid gap-3 @md/main:grid-cols-2 @4xl/main:grid-cols-4">
        <Total label="Sales" value={totals.sales} />
        <Total label="Profit" value={totals.profit} />
        <Total label="Owed to you" value={totals.receivable} />
        <Total label="You owe" value={totals.payable} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold text-lg">Companies</h2>
        <div className="grid gap-3 @2xl/main:grid-cols-2 @5xl/main:grid-cols-3">
          {companies.map((row) => (
            <CompanyCard
              company={{
                id: row.company.companyId,
                name: row.company.name,
                role: row.company.role,
                isDemo: row.company.isDemo,
                gstin: row.company.gstin,
                sales: row.sales,
                profit: row.profit,
                receivable: row.receivable,
                payable: row.payable,
              }}
              key={row.company.companyId}
            />
          ))}
        </div>
      </section>

      {overlaps.interCompany.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold text-lg">Between your companies</h2>
          <div className="rounded-lg border bg-card">
            <div className="flex flex-col gap-2 p-4 text-sm">
              {overlaps.interCompany.map((row) => (
                <p key={`${row.owedTo.companyId}-${row.owedBy.companyId}`}>
                  {row.owedBy.name} owes {row.owedTo.name}{" "}
                  <Money tabular value={row.amount} />.
                </p>
              ))}
            </div>
          </div>
        </section>
      )}

      {overlaps.sharedParties.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold text-lg">
            Same parties in more than one company
          </h2>
          <div className="rounded-lg border bg-card">
            <div className="flex flex-col gap-2 p-4 text-sm">
              {overlaps.sharedParties.map((party) => (
                <p key={`${party.kind}-${party.key}`}>
                  {party.names.join(", ")} appears in{" "}
                  {party.companyNames.join(", ")}.
                </p>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
