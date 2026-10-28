import { Input } from "@indisoftpro/ui/components/ui/input";
import { ChevronDownIcon } from "@indisoftpro/ui/components/ui/icons";
import Link from "next/link";

// Company-level settings only (app.*)
export const settingsSections = [
  {
    label: "Company",
    items: [
      { id: "general", label: "General" },
      { id: "branding", label: "Branding" },
    ],
  },
  {
    label: "Accounting",
    items: [
      { id: "books", label: "Books & periods" },
      { id: "numbering", label: "Voucher numbering" },
      { id: "tax", label: "Tax" },
    ],
  },
  { label: "AI", items: [{ id: "ai", label: "AI assistant" }] },
  {
    label: "Team",
    items: [
      { id: "members", label: "Members" },
      { id: "roles", label: "Roles" },
    ],
  },
  { label: "Danger Zone", items: [{ id: "danger", label: "Danger zone" }] },
];

export function SettingsTree({ active }: { active: string }) {
  return (
    <nav
      aria-label="Settings"
      className="flex w-full shrink-0 flex-col gap-3 rounded-lg border bg-card p-3 lg:w-64"
    >
      <Input aria-label="Search settings" placeholder="Search settings…" />
      {settingsSections.map((g) => (
        <div className="flex flex-col gap-0.5" key={g.label}>
          <span className="flex items-center gap-1.5 px-2 py-1 font-semibold text-sm">
            <ChevronDownIcon aria-hidden="true" className="size-3.5" />
            {g.label}
          </span>
          {g.items.map((i) => (
            <Link
              aria-current={i.id === active ? "page" : undefined}
              className="rounded-md py-1 ps-7 pe-2 text-sm hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:font-medium"
              href={`/settings/${i.id}`}
              key={i.id}
            >
              {i.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
