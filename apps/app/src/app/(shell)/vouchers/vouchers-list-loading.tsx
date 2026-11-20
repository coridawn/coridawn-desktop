import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { getNavEntryMeta } from "@/config/nav-manifest";

function resolveLoadingTitle(navId: string): string {
  try {
    return getNavEntryMeta(navId).title;
  } catch {
    return "All transactions";
  }
}

export default function VouchersListLoading({
  navId = "accounting.entries",
}: {
  navId?: string;
}) {
  const title = resolveLoadingTitle(navId);

  return (
    <main aria-busy="true" className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-title font-semibold tracking-tight text-foreground">
            {title}
          </h1>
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

      <div className="rounded-lg border bg-card">
        <div className="rounded-lg border bg-card">
          <Skeleton className="h-8 w-full" />
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton className="h-10 w-full" key={index} />
          ))}
        </div>
      </div>
    </main>
  );
}
