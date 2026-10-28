import { createTranslator, isLocale, type Locale } from "@indisoftpro/i18n";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
import { SectionLabel } from "@indisoftpro/ui/components/ui/section-label";
import {
  BarChart3Icon,
  BookOpenIcon,
  GaugeIcon,
  LandmarkIcon,
  PinIcon,
  ReceiptIcon,
  ScaleIcon,
  ShoppingCartIcon,
  SparklesIcon,
  WalletIcon,
} from "@indisoftpro/ui/components/ui/icons";
import Link from "next/link";
import { InfoBanner } from "@/components/patterns/info-banner";
import { SampleBadge } from "@/components/patterns/sample-badge";
import { mockUser } from "@/lib/mock";
import { cn } from "@indisoftpro/ui/lib/utils";

const accountsUrl =
  process.env.NEXT_PUBLIC_ACCOUNTS_URL ?? "http://localhost:3001";

const chips = [
  { label: "Sales invoice", icon: ReceiptIcon, cls: "text-chart-1" },
  { label: "Purchase bill", icon: ShoppingCartIcon, cls: "text-warning" },
  { label: "Receipt", icon: WalletIcon, cls: "text-success" },
  { label: "Bank reconciliation", icon: LandmarkIcon, cls: "text-chart-2" },
  { label: "Day book", icon: BookOpenIcon, cls: "text-chart-3" },
  { label: "Trial balance", icon: ScaleIcon, cls: "text-primary" },
];

const asks = [
  {
    title: "Who owes me the most?",
    sub: "Outstanding receivables by party and age",
    icon: BarChart3Icon,
    cls: "text-chart-1",
  },
  {
    title: "Draft a sales invoice",
    sub: "Describe it in plain words; you review before posting",
    icon: ReceiptIcon,
    cls: "text-warning",
  },
  {
    title: "Explain this month's profit",
    sub: "What moved income and expenses",
    icon: ScaleIcon,
    cls: "text-chart-2",
  },
];

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const { lang } = await searchParams;
  const locale: Locale = isLocale(lang) ? lang : "en";
  const t = createTranslator(locale);
  return (
    <main className="flex flex-col gap-8 p-4" lang={locale}>
      <InfoBanner
        action={
          <Button
            render={<a href={`${accountsUrl}/onboarding`} />}
            size="sm"
            variant="chunky"
          >
            Go to onboarding
          </Button>
        }
      >
        Your books have no vouchers yet. Finish onboarding or import your Tally
        masters to get things moving.
      </InfoBanner>
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-5">
        <WalletIcon aria-hidden="true" className="size-10 text-primary" />
        <h1 className="font-semibold text-3xl">
          {t("common.hello")} {mockUser.name}
        </h1>
        <div className="flex w-full items-start gap-3 rounded-lg border border-ai/40 bg-ai-surface px-4 py-3 text-sm">
          <SparklesIcon
            aria-hidden="true"
            weight="fill"
            className="mt-0.5 size-4 shrink-0 text-ai"
          />
          <p>
            AI suggestions are drafts. Nothing is posted to your books until you
            review and approve it.
          </p>
        </div>
        <div className="relative w-full">
          <Input
            aria-label="Ask or search"
            className="h-11 pe-28"
            placeholder="What can I help you with?  / for commands"
          />
          <span className="pointer-events-none absolute inset-e-3 top-1/2 flex -translate-y-1/2 items-center gap-1 text-muted-foreground text-xs">
            <Kbd>Tab</Kbd> to search
          </span>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {chips.map(({ label, icon: Icon, cls }) => (
            <Button key={label} size="sm" variant="chunky">
              <Icon aria-hidden="true" className={cls} />
              {label}
            </Button>
          ))}
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-4xl gap-8 md:grid-cols-2">
        <section className="flex flex-col gap-3">
          <SectionLabel className="flex items-center gap-1.5">
            <SparklesIcon
              aria-hidden="true"
              weight="fill"
              className="size-3.5"
            />{" "}
            Ask AI
          </SectionLabel>
          <ul className="flex flex-col gap-3">
            {asks.map(({ title, sub, icon: Icon, cls }) => (
              <li className="flex gap-3" key={title}>
                <Icon
                  aria-hidden="true"
                  className={cn("mt-0.5 size-5 shrink-0", cls)}
                />
                <div>
                  <p className="font-semibold text-sm">{title}</p>
                  <p className="text-muted-foreground text-sm">{sub}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="flex flex-col gap-3">
          <SectionLabel className="flex items-center gap-1.5">
            <PinIcon aria-hidden="true" className="size-3.5" /> Pinned
            dashboards
            <SampleBadge />
          </SectionLabel>
          <Link
            className="flex items-center gap-2 text-sm hover:underline"
            href="/dashboard"
          >
            <GaugeIcon aria-hidden="true" className="size-4 text-primary" />
            {t("nav.dashboard")}: Business overview
          </Link>
        </section>
      </div>
    </main>
  );
}
