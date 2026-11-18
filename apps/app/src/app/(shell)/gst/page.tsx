import type { Metadata } from "next";
import Link from "next/link";
import Decimal from "decimal.js";
import { systemClock } from "@indisoftpro/contracts";
import { formatDate, formatINR } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateField } from "@indisoftpro/ui/components/ui/date-field";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  AlertTriangleIcon,
  DownloadIcon,
  FileTextIcon,
  SettingsIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { TallyXmlDownloadButton } from "@/modules/gst/tally-xml-button";
import { getGstSummaryAction } from "./actions";

export const metadata = {
  title: "Tax summary — Indisoftpro",
} satisfies Metadata;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function monthWindow(): { from: string; to: string } {
  const today = systemClock.today();
  const from = `${today.slice(0, 7)}-01`;
  const last = new Date(
    Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0),
  );
  return { from, to: last.toISOString().slice(0, 10) };
}

function windowOf(params: { from?: string; to?: string }) {
  const fallback = monthWindow();
  const from =
    params.from && DATE.test(params.from) ? params.from : fallback.from;
  const to = params.to && DATE.test(params.to) ? params.to : fallback.to;
  return from <= to ? { from, to } : fallback;
}

function exportHref(
  kind: "csv" | "xls",
  section: string,
  from: string,
  to: string,
) {
  return `/gst/export?${new URLSearchParams({ kind, section, from, to }).toString()}`;
}

function DownloadButtons({
  section,
  from,
  to,
}: {
  section: string;
  from: string;
  to: string;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        render={<a href={exportHref("csv", section, from, to)} />}
      >
        <DownloadIcon aria-hidden="true" className="size-3.5" />
        CSV
      </Button>
      <Button
        variant="ghost"
        size="sm"
        render={<a href={exportHref("xls", section, from, to)} />}
      >
        <DownloadIcon aria-hidden="true" className="size-3.5" />
        Excel
      </Button>
    </div>
  );
}

function headTotal(rows: Array<Record<string, string>>, key: string) {
  return rows
    .reduce((sum, row) => sum.plus(new Decimal(row[key] ?? 0)), new Decimal(0))
    .toFixed(2);
}

type RateRows = Array<{
  rate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
}>;

function RateTable({
  title,
  description,
  rows,
  from,
  to,
  section,
  empty,
}: {
  title: string;
  description: string;
  rows: RateRows;
  from: string;
  to: string;
  section: string;
  empty: string;
}) {
  return (
    <section className="rounded-lg border bg-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-muted/40 border-b">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            {title}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
        </div>
        {rows.length > 0 && (
          <DownloadButtons section={section} from={from} to={to} />
        )}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-xs text-muted-foreground">{empty}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Rate</TableHead>
              <TableHead className="text-right">Taxable value</TableHead>
              <TableHead className="text-right">CGST</TableHead>
              <TableHead className="text-right">SGST</TableHead>
              <TableHead className="text-right">IGST</TableHead>
              <TableHead className="text-right">Cess</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.rate}>
                <TableCell className="tabular-nums text-xs">
                  {row.rate}%
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {formatINR(row.taxable, { symbol: false })}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {formatINR(row.cgst, { symbol: false })}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {formatINR(row.sgst, { symbol: false })}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {formatINR(row.igst, { symbol: false })}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {formatINR(row.cess, { symbol: false })}
                </TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell className="text-xs font-medium">Total</TableCell>
              <TableCell className="text-right tabular-nums text-xs font-medium">
                {formatINR(headTotal(rows, "taxable"), { symbol: false })}
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs font-medium">
                {formatINR(headTotal(rows, "cgst"), { symbol: false })}
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs font-medium">
                {formatINR(headTotal(rows, "sgst"), { symbol: false })}
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs font-medium">
                {formatINR(headTotal(rows, "igst"), { symbol: false })}
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs font-medium">
                {formatINR(headTotal(rows, "cess"), { symbol: false })}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      )}
    </section>
  );
}

interface GstPageProps {
  searchParams: Promise<{ from?: string; to?: string }>;
}

export default async function GstPage({ searchParams }: GstPageProps) {
  const { from, to } = windowOf(await searchParams);
  const header = (
    <SceneHeader
      description="What you collected, what you can claim back, and what is left to pay for the period."
      icon={<FileTextIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Tax summary"
      actions={
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            render={<a href={`/gst/export?${new URLSearchParams({ kind: "json", section: "gstr1", from, to }).toString()}`} />}
          >
            <DownloadIcon aria-hidden="true" className="size-3.5" />
            GSTR-1 JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            render={<a href={`/gst/export?${new URLSearchParams({ kind: "json", section: "gstr3b", from, to }).toString()}`} />}
          >
            <DownloadIcon aria-hidden="true" className="size-3.5" />
            GSTR-3B JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/gst/rates" />}
          >
            Rates
          </Button>
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/gst/tds-tcs" />}
          >
            TDS &amp; TCS
          </Button>
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/gst/compliance" />}
          >
            Compliance &amp; MSME
          </Button>
          <TallyXmlDownloadButton fromDate={from} toDate={to} />
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/gst/e-invoices" />}
          >
            E-invoices
          </Button>
          <Button
            variant="ghost"
            size="sm"
            render={<Link href="/gst/settings" />}
          >
            <SettingsIcon aria-hidden="true" className="size-3.5" />
            Settings
          </Button>
        </div>
      }
    />
  );

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const result = await getGstSummaryAction(from, to);
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={result.error}
          icon={FileTextIcon}
          title="The tax summary could not be read"
        />
      </main>
    );
  }
  const summary = result.data;

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}

      <form className="flex flex-wrap items-end gap-3" method="get">
        <div className="grid gap-1.5">
          <Label htmlFor="from">From</Label>
          <DateField defaultValue={from} id="from" name="from" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="to">To</Label>
          <DateField defaultValue={to} id="to" name="to" />
        </div>
        <Button size="sm" type="submit" variant="outline">
          Show
        </Button>
        <p className="text-xs text-muted-foreground ms-auto">
          {formatDate(from)} to {formatDate(to)}
        </p>
      </form>

      {summary.hasUnverifiedRates && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangleIcon aria-hidden="true" className="size-4 shrink-0" />
          <span>
            Rates not verified. Some documents used placeholder rates, so these
            numbers are for checking only.{" "}
            <Link className="underline" href="/gst/rates">
              Review the rates
            </Link>
            .
          </span>
        </div>
      )}

      <div className="grid gap-3 @md/main:grid-cols-2 @4xl/main:grid-cols-5">
        {[
          ["CGST", summary.net.cgst],
          ["SGST", summary.net.sgst],
          ["IGST", summary.net.igst],
          ["Cess", summary.net.cess],
          ["Net payable", summary.net.payable],
        ].map(([label, value]) => (
          <div className="rounded-lg border bg-card p-4" key={label}>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="tabular-nums text-lg font-semibold mt-1">
              {formatINR(value as string)}
            </p>
          </div>
        ))}
      </div>

      <RateTable
        description="Sales you made in the period, grouped by the rate on each line."
        empty="No sales were recorded in this period."
        from={from}
        rows={summary.outward}
        section="outward"
        title="Sales by rate"
        to={to}
      />

      <RateTable
        description="Purchases you made, with the tax you can claim back."
        empty="No purchases were recorded in this period."
        from={from}
        rows={summary.inward}
        section="inward"
        title="Purchases and input credit"
        to={to}
      />

      <RateTable
        description="Sale returns, which reduce the tax you collected."
        empty="No sale returns in this period."
        from={from}
        rows={summary.creditNotes}
        section="credit-notes"
        title="Credit notes"
        to={to}
      />

      <RateTable
        description="Purchase returns, which reduce the credit you can claim."
        empty="No purchase returns in this period."
        from={from}
        rows={summary.debitNotes}
        section="debit-notes"
        title="Debit notes"
        to={to}
      />

      <section className="rounded-lg border bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-muted/40 border-b">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider">
              By HSN or SAC
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Outward supplies grouped by the code on each item.
            </p>
          </div>
          {summary.hsn.length > 0 && (
            <DownloadButtons section="hsn" from={from} to={to} />
          )}
        </div>
        {summary.hsn.length === 0 ? (
          <p className="px-4 py-6 text-xs text-muted-foreground">
            No outward supplies in this period.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>HSN/SAC</TableHead>
                <TableHead>Rate</TableHead>
                <TableHead className="text-right">Taxable value</TableHead>
                <TableHead className="text-right">CGST</TableHead>
                <TableHead className="text-right">SGST</TableHead>
                <TableHead className="text-right">IGST</TableHead>
                <TableHead className="text-right">Cess</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {summary.hsn.map((row) => (
                <TableRow key={`${row.hsnSac}-${row.rate}`}>
                  <TableCell className="tabular-nums text-xs">
                    {row.hsnSac}
                  </TableCell>
                  <TableCell className="tabular-nums text-xs">
                    {row.rate}%
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatINR(row.taxable, { symbol: false })}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatINR(row.cgst, { symbol: false })}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatINR(row.sgst, { symbol: false })}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatINR(row.igst, { symbol: false })}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatINR(row.cess, { symbol: false })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="rounded-lg border bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-muted/40 border-b">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider">
              Registered and walk-in customers
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Sales split by whether the customer gave a GSTIN.
            </p>
          </div>
          {(summary.b2b.count > 0 || summary.b2c.count > 0) && (
            <DownloadButtons section="sections" from={from} to={to} />
          )}
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Section</TableHead>
              <TableHead className="text-right">Invoices</TableHead>
              <TableHead className="text-right">Taxable value</TableHead>
              <TableHead className="text-right">Tax</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="text-xs">
                <Badge variant="outline">B2B</Badge> Registered customer
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs">
                {summary.b2b.count}
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs">
                {formatINR(summary.b2b.taxable, { symbol: false })}
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs">
                {formatINR(summary.b2b.tax, { symbol: false })}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="text-xs">
                <Badge variant="secondary">B2C</Badge> Walk-in customer
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs">
                {summary.b2c.count}
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs">
                {formatINR(summary.b2c.taxable, { symbol: false })}
              </TableCell>
              <TableCell className="text-right tabular-nums text-xs">
                {formatINR(summary.b2c.tax, { symbol: false })}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </section>

      {summary.unresolved.length > 0 && (
        <section className="rounded-lg border bg-card p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            Needs a decision
          </h2>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {summary.unresolved.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        Net payable is what you collected minus the credit you can claim, head
        by head. Nothing here is filed with the government.
      </p>
    </main>
  );
}
