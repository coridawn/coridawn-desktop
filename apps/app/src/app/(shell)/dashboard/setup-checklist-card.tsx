import Link from "next/link";
import type { ChecklistItem } from "@indisoftpro/services/automation";
import {
  CheckCircle2Icon,
  CircleIcon,
  RocketIcon,
} from "@indisoftpro/ui/components/ui/icons";

/** Shows real setup progress and disappears once every step is done. */
export function SetupChecklistCard({ items }: { items: ChecklistItem[] }) {
  if (items.length === 0 || items.every((item) => item.done)) return null;
  const done = items.filter((item) => item.done).length;

  return (
    <section className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
          <RocketIcon aria-hidden="true" className="size-3.5" />
          Set up your books
        </h2>
        <span className="text-xs text-muted-foreground">
          {done} of {items.length} done
        </span>
      </div>
      <ul className="divide-y">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent"
              href={item.link}
            >
              {item.done ? (
                <CheckCircle2Icon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-success"
                />
              ) : (
                <CircleIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              )}
              <span className="flex min-w-0 flex-col">
                <span
                  className={
                    item.done ? "text-muted-foreground line-through" : ""
                  }
                >
                  {item.label}
                </span>
                <span className="text-xs text-muted-foreground">
                  {item.hint}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
