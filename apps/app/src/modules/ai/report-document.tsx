import type { Fact, InsightBlock } from "@indisoftpro/ai";
import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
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
      <Card>
        <CardPanel className="flex flex-col gap-2 p-4">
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
        </CardPanel>
      </Card>
    );
  }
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
        <Card>
          <CardPanel className="flex flex-col gap-1.5 p-4">
            <p className="font-medium text-sm">What this means</p>
            <ul className="list-disc ps-5 text-sm">
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </CardPanel>
        </Card>
      );
    }
    case "insight": {
      const output = block.output;
      if (!output) {
        return (
          <p className="text-muted-foreground text-sm">
            This figure was not available when the report was built.
          </p>
        );
      }
      return (
        <div className="flex flex-col gap-3">
          {output.blocks.map((insight, index) => (
            <Insight block={insight} key={`${block.id}-${index}`} />
          ))}
          {output.blocks.length === 0 && output.facts.length > 0 && (
            <Insight
              block={{
                kind: "figures",
                caption: block.tool ?? "Figures",
                facts: output.facts,
              }}
            />
          )}
        </div>
      );
    }
    default:
      return null;
  }
}

/**
 * The saved report itself. It renders only what the tools stored, so a shared
 * link shows the same numbers the owner saw and re-running it is explicit.
 */
export function ReportDocument({ report }: { report: SavedReport }) {
  const sources = new Map<string, string>();
  for (const block of report.blocks) {
    for (const source of block.output?.sources ?? []) {
      sources.set(
        `${source.report}|${source.from}|${source.to}`,
        source.report,
      );
    }
  }

  return (
    <article className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">{report.name}</h1>
        <p className="text-muted-foreground text-sm">
          {report.periodFrom} to {report.periodTo}
        </p>
      </header>
      {report.blocks.map((block) => (
        <Block block={block} key={block.id} />
      ))}
      {sources.size > 0 && (
        <footer className="border-t pt-3 text-muted-foreground text-xs">
          Built from: {[...sources.values()].join(", ")}. Figures come from your
          books; the assistant does not calculate them.
        </footer>
      )}
    </article>
  );
}
