import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UsersIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { PartyProfileView } from "@/modules/parties/party-profile";
import { getPartiesAction, getPartyViewAction } from "../actions";
import { getAccountMastersAction } from "@/app/(shell)/accounts/actions";

export const metadata: Metadata = { title: "Party — Indisoftpro" };

export default async function PartyPage({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;
  const header = (
    <SceneHeader
      description="Entries, payments, ageing and contact details for this party."
      icon={<UsersIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Party"
    />
  );

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const result = await getPartyViewAction(accountId);
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={result.error}
          icon={UsersIcon}
          title="This party could not be read"
        />
      </main>
    );
  }

  const party = result.data.profile.party;
  if (!party) notFound();

  const [peers, accountsResult] = await Promise.all([
    getPartiesAction(party.side),
    getAccountMastersAction(),
  ]);
  const others = peers.ok
    ? peers.data.rows.filter((row) => row.accountId !== party.accountId)
    : [];

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      <PartyProfileView
        accountGroups={accountsResult.ok ? accountsResult.data : []}
        canWrite={resolution.tenant.role !== "viewer"}
        drafts={result.data.drafts}
        others={others}
        profile={result.data.profile}
      />
    </main>
  );
}
