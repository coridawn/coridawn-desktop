import { FilterPillBar } from "@indisoftpro/ui/components/patterns/filter-pill-bar";

export function FilterBar({
  start,
  end,
}: {
  start?: React.ReactNode;
  end?: React.ReactNode;
}) {
  return <FilterPillBar start={start} end={end} />;
}
