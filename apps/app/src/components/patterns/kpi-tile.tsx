import { formatINRCompact } from "@indisoftpro/i18n";
import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";

export function KpiTile({
  label,
  value,
  prior,
}: {
  label: string;
  value: string;
  prior?: string;
}) {
  return (
    <Card className="py-0">
      <CardPanel className="flex flex-col gap-1 p-4">
        <span className="font-medium text-sm">{label}</span>
        <span className="font-semibold text-3xl tabular-nums">
          {formatINRCompact(value)}
        </span>
        {prior && (
          <span className="text-muted-foreground text-sm">
            vs. {formatINRCompact(prior)} prior
          </span>
        )}
      </CardPanel>
    </Card>
  );
}
