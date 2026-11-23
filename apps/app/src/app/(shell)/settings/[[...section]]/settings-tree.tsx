import Link from "next/link";
import { isBillingEnabled } from "@/lib/billing-flag";
import {
  BuildingIcon,
  DownloadIcon,
  SalesIcon,
  PrinterIcon,
  MessageSquareIcon,
  SlidersIcon,
  SparklesIcon,
  UploadIcon,
  UsersIcon,
  WalletIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface SettingsSectionDef {
  id: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  aliases?: string[];
}

export const settingsSections: SettingsSectionDef[] = [
  {
    id: "profile",
    label: "Business profile",
    description: "Company identity, contact info, and legal registration",
    icon: BuildingIcon,
    aliases: ["general"],
  },
  {
    id: "books",
    label: "Books & periods",
    description: "Financial years, numbering series, and GST defaults",
    icon: SalesIcon,
    aliases: ["invoicing", "numbering", "tax"],
  },
  {
    id: "templates",
    label: "Print & PDF templates",
    description: "Document header, branding, bank details, and footer notes",
    icon: PrinterIcon,
    aliases: ["branding"],
  },
  {
    id: "messaging",
    label: "Messaging & Reminders",
    description:
      "WhatsApp, Email (Resend), SMS DLT status, and payment notifications",
    icon: MessageSquareIcon,
    aliases: ["communication", "reminders", "channels"],
  },
  {
    id: "team",
    label: "Users & roles",
    description: "Team members, role permissions, and user invites",
    icon: UsersIcon,
    aliases: ["members", "roles"],
  },
  {
    id: "billing",
    label: "Plans & billing",
    description:
      "Subscription tier, usage quotas, payment methods, and receipts",
    icon: WalletIcon,
    aliases: ["subscription", "plans"],
  },
  {
    id: "backup",
    label: "Connected accounts & backup",
    description:
      "Portable data backups, custom domain, DPDP exports & company lifecycle",
    icon: DownloadIcon,
    aliases: ["danger", "domain"],
  },
  {
    id: "migration",
    label: "Data Import & Migration",
    description:
      "TallyPrime live bridge, Tally/BUSY XML, Excel (.xlsx/.xls), CSV, and Google Sheets import",
    icon: UploadIcon,
    aliases: ["import", "imports", "tally"],
  },
  {
    id: "assistant",
    label: "AI assistant",
    description:
      "Hosted model consent, quotas, confirmed business notes, and derived profile",
    icon: SparklesIcon,
    aliases: ["ai", "what-the-assistant-knows"],
  },
  {
    id: "appearance",
    label: "Appearance & Accessibility",
    description: "Density, reduced motion, and contrast display preferences",
    icon: SlidersIcon,
    aliases: ["theme", "accessibility"],
  },
];

export function getSettingsSections(): SettingsSectionDef[] {
  const billingOn = isBillingEnabled();
  return settingsSections.filter((s) => s.id !== "billing" || billingOn);
}

export function resolveSectionId(
  rawId: string | undefined,
): SettingsSectionDef {
  const sections = getSettingsSections();
  const fallback = sections[0] as SettingsSectionDef;
  if (!rawId) return fallback;
  const exact = sections.find((s) => s.id === rawId);
  if (exact) return exact;
  const alias = sections.find((s) => s.aliases?.includes(rawId));
  return alias ?? fallback;
}

export function SettingsTree({ active }: { active: string }) {
  const current = resolveSectionId(active);
  const sections = getSettingsSections();

  return (
    <nav
      aria-label="Settings navigation"
      className="flex w-full shrink-0 flex-col gap-1 overflow-y-auto rounded-card border-0 bg-card p-2 pt-2.5 shadow-container md:hidden"
    >
      <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Settings
      </div>
      {sections.map((item) => {
        const Icon = item.icon;
        const isActive = current.id === item.id;
        return (
          <Link
            aria-current={isActive ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-lg px-3 h-9 text-xs font-medium transition-colors ${
              isActive
                ? "bg-surface-subdued text-foreground font-semibold"
                : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
            }`}
            href={`/settings/${item.id}`}
            key={item.id}
          >
            <Icon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
