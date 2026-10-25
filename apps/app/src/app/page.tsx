import { createTranslator, formatINR, formatINRCompact, getMessages, isLocale, type Locale } from "@indisoftpro/i18n";
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from "@indisoftpro/ui/components/ui/card";
import { SectionLabel } from "@indisoftpro/ui/components/ui/section-label";
import { BookOpenIcon } from "lucide-react";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await searchParams;
  const locale: Locale = isLocale(lang) ? lang : "en";
  const t = createTranslator(locale);
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6" lang={locale}>
      <div className="flex items-center gap-2">
        <BookOpenIcon className="size-5 text-primary" aria-hidden="true" />
        <h1 className="font-semibold text-xl">{t("common.appName")}</h1>
      </div>
      <Card>
        <CardHeader>
          <SectionLabel>{t("nav.home")}</SectionLabel>
          <CardTitle className="text-2xl tabular-nums">{formatINR("1234567.50")}</CardTitle>
          <CardDescription>{formatINRCompact("25000000", getMessages(locale).money)}</CardDescription>
        </CardHeader>
        <CardPanel className="text-muted-foreground text-sm">{t("common.empty")}</CardPanel>
      </Card>
    </main>
  );
}
