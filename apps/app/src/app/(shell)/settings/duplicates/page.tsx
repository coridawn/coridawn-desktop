import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { getCompanyDuplicatesAction } from "./actions";
import { ResolveDuplicatesClient } from "./resolve-duplicates-client";

export const dynamic = "force-dynamic";

export default async function ResolveDuplicatesSettingsPage() {
  const res = await getCompanyDuplicatesAction();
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
      <ResolveDuplicatesClient initial={res.data} />
    </div>
  );
}
