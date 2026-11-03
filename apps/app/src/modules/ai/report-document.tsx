import type { Fact, InsightBlock } from "@indisoftpro/ai";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import type { SavedReport, SavedReportBlock } from "@indisoftpro/services/ai";

function FactValue({ fact }: { fact: Fact }) {
  if (fact.kind === "money") return <Money tabular value={fact.value} />;
  if (fact.kind === "quantity") return <Quantity tabular value={fact.value} />;
  return <span>{fact.value}</span>;
}

function Insight({ block }: { block: InsightBlock }) {
  if (block.kind === "figures") {
    return (
      <div className="rounded-lg border bg-card">
        <div className="rounded-lg border bg-card">
          <p className="font-medium text-sm">{block.caption}</p>
          <dl className="grid gap-2 sm:grid-cols-2">
            {block.facts.map((fact) => (
              <div
                className="flex items-baseline justify-between gap-3"
                key={fact.key}
              >
                <dt className="text-muted-foreground text-xs">{fact.label}</dt>
                <dd className="text-sm">
                  <FactValue fact={fact} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    );
  }
  if (block.kind === "chart") {
    return (
      <div className="rounded-lg border bg-card p-4">
        <p className="font-medium text-sm mb-2">{block.caption}</p>
        <dl className="grid gap-1.5">
          {block.points.map((pt) => (
            <div key={pt.label} className="flex items-center justify-between text-xs">
              <dt className="text-muted-foreground">{pt.label}</dt>
              <dd className="font-medium tabular-nums">
                {block.unit === "money" ? <Money tabular value={pt.value} /> : pt.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }
  if (block.kind === "table") {
    return (
      <Table>
        <TableCaption>{block.caption}</TableCaption>
        <TableHeader>
          <TableRow>
            {block.columns.map((column) => (
              <TableHead key={column}>{column}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {block.rows.map((row, index) => (
            <TableRow key={row.cells[0]?.value ?? index}>
              {row.cells.map((cell, cellIndex) => (
                <TableCell key={`${cell.key}-${cellIndex}`}>
                  <FactValue fact={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }
  return null;
}

function Block({ block }: { block: SavedReportBlock }) {
  switch (block.kind) {
    case "heading":
      return <h2 className="font-semibold text-lg">{block.text}</h2>;
    case "text":
      return <p className="text-muted-foreground text-sm">{block.text}</p>;
    case "takeaways": {
      const lines = (block.text ?? "").split("\n").filter(Boolean);
      if (lines.length === 0) return null;
      return (
        <div className="rounded-lg border bg-card">
          <div className="rounded-lg border bg-card">
            <p className="font-medium text-sm">What this means</p>
            <ul className="list-disc ps-5 text-sm">
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      );
    }
    case "insight": {
      const blocks = block.output?.blocks ?? [];
      if (blocks.length === 0) return null;
      return (
        <div className="flex flex-col gap-3">
          {blocks.map((entry, index) => (
            <Insight block={entry} key={`${entry.kind}-${index}`} />
          ))}
        </div>
      );
    }
  }
}

export function ReportDocument({
  report,
  shared = false,
}: {
  report: SavedReport;
  shared?: boolean;
}) {
  return (
    <article className="flex flex-col gap-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="font-semibold text-xl">{report.name}</h1>
          <p className="text-muted-foreground text-xs">
            {report.periodFrom} to {report.periodTo} · Updated{" "}
            {report.updatedAt.slice(0, 16)}
          </p>
        </div>
        {shared ? (
          <span className="text-muted-foreground text-xs">
            Read-only shared view
          </span>
        ) : null}
      </header>

      <div className="flex flex-col gap-4">
        {report.blocks.map((block) => (
          <Block block={block} key={block.id} />
        ))}
      </div>
    </article>
  );
}
