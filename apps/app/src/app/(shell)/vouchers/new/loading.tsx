import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";

export default function NewVoucherLoading() {
  return (
    <main aria-busy="true" className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-6 w-24" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-24" />
        </div>
      </div>

      <div className="flex items-center gap-2 py-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton className="h-8 w-24" key={i} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>

      <Card className="py-0">
        <CardPanel className="flex flex-col gap-3 p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </CardPanel>
      </Card>
    </main>
  );
}
