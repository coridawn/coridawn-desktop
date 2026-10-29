import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";

export default function VoucherDetailLoading() {
  return (
    <main aria-busy="true" className="flex flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-6 w-20" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-28" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card className="py-0" key={i}>
            <CardPanel className="flex flex-col gap-2 p-4">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-6 w-32" />
            </CardPanel>
          </Card>
        ))}
      </div>

      <Card className="py-0">
        <CardPanel className="flex flex-col gap-3 p-4">
          <Skeleton className="h-8 w-full" />
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton className="h-10 w-full" key={index} />
          ))}
        </CardPanel>
      </Card>
    </main>
  );
}
