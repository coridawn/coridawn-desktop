import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";

export default function VouchersListLoading() {
  return (
    <main aria-busy="true" className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-32" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-9 w-28" />
      </div>

      <Card className="py-0">
        <CardPanel className="flex flex-col gap-3 p-4">
          <Skeleton className="h-8 w-full" />
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton className="h-10 w-full" key={index} />
          ))}
        </CardPanel>
      </Card>
    </main>
  );
}
