import { SceneHeader } from "@/components/shell/scene-header";
import { WalletIcon } from "@indisoftpro/ui/components/ui/icons";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return (
    <main className="flex flex-col gap-6 p-6">
      <SceneHeader
        description="Plan and usage information for your account."
        icon={<WalletIcon aria-hidden="true" className="size-5" />}
        title="Billing"
      />
      {reason === "company_limit" && (
        <section
          aria-live="polite"
          className="max-w-2xl rounded-lg border border-border bg-card p-5"
        >
          <h2 className="font-semibold text-base">Company limit reached</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Your current plan does not include another company. Billing options
            are not available here yet.
          </p>
        </section>
      )}
    </main>
  );
}
