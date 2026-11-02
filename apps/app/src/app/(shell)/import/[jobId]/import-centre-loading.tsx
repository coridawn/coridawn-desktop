import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";

export default function ImportCentreLoading() {
  return (
    <main aria-busy="true" className="flex flex-col gap-4 px-5 py-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Card className="py-0" key={index}>
            <CardPanel className="flex flex-col gap-2 p-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-16" />
            </CardPanel>
          </Card>
        ))}
      </div>
      <Card className="py-0">
        <CardPanel className="flex flex-col gap-2 p-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-2 w-full" />
        </CardPanel>
      </Card>
      <Card className="py-0">
        <CardPanel className="flex flex-col gap-3 p-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton className="h-5 w-full" key={index} />
          ))}
        </CardPanel>
      </Card>
    </main>
  );
}
