import { getPoReleaseStrategyAction } from "@/app/(shell)/purchases/actions";
import { PoReleaseStrategyBuilder } from "@/modules/procurement/po-release-strategy-builder";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";

export const dynamic = "force-dynamic";

export default async function PoReleaseStrategySettingsPage() {
  const res = await getPoReleaseStrategyAction();
  if (!res.ok) {
    return (
      <div className="p-6">
        <Alert variant="error">
          <AlertDescription>{res.error}</AlertDescription>
        </Alert>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-5xl p-6">
      <PoReleaseStrategyBuilder initial={res.data} />
    </div>
  );
}
