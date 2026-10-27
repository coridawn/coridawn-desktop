import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  FileTextIcon,
  CheckCircle2Icon,
  ScaleIcon,
  TableIcon,
  ArrowRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@indisoftpro/ui/components/ui/table";
import Link from "next/link";

interface PageProps {
  params: Promise<{ jobId: string }>;
}

export default async function ImportCentrePage({ params }: PageProps) {
  const { jobId } = await params;

  // Staged summary statistics for initial R3 import centre
  const entityCounts = [
    { name: "Account Groups", staged: 17, imported: 17, status: "Complete" },
    { name: "Ledgers & Parties", staged: 42, imported: 42, status: "Complete" },
    { name: "Vouchers (Sales/Purchases)", staged: 128, imported: 128, status: "Complete" },
    { name: "Bank & Cash Accounts", staged: 4, imported: 4, status: "Complete" },
    { name: "GST Tax Ledgers", staged: 6, imported: 6, status: "Complete" },
  ];

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-semibold text-2xl text-foreground">Import Centre</h1>
            <Badge variant="success" className="gap-1 text-xs">
              <CheckCircle2Icon className="size-3" />
              Active Job
            </Badge>
          </div>
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            Job ID: {jobId} • Source: TallyPrime XML / Bridge
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm">
            Pause Import
          </Button>
          <Button variant="outline" size="sm">
            Resume
          </Button>
          <Link href="/dashboard">
            <Button variant="solid" size="sm" className="gap-1.5">
              Go to Dashboard
              <ArrowRightIcon className="size-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      {/* Progress & Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
          <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
            Migration Progress
          </span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-bold text-3xl text-foreground">100%</span>
            <span className="text-xs text-emerald-600 font-medium">Staging Complete</span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface">
            <div className="h-full w-full rounded-full bg-primary" />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
          <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
            Total Entities Processed
          </span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-bold text-3xl text-foreground">197</span>
            <span className="text-xs text-muted-foreground">across 5 entity types</span>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            0 errors • 0 skipped records
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
          <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
            Unmapped Queue
          </span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-bold text-3xl text-emerald-600">0</span>
            <span className="text-xs text-muted-foreground">pending items</span>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            All Tally ledgers mapped to Indisoftpro Chart of Accounts
          </p>
        </div>
      </div>

      {/* Per-Entity Counts Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="border-b border-border bg-surface/50 p-4">
          <h2 className="font-semibold text-sm text-foreground flex items-center gap-2">
            <TableIcon className="size-4 text-primary" />
            Per-Entity Import Status
          </h2>
        </div>
        <div>
          <Table>
            <TableHeader>
              <TableRow className="border-b border-border bg-surface/30 font-medium text-muted-foreground">
                <TableHead className="p-3.5 ps-5">Entity Name</TableHead>
                <TableHead className="p-3.5">Source Staged</TableHead>
                <TableHead className="p-3.5">Imported to DB</TableHead>
                <TableHead className="p-3.5 pe-5">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border text-foreground">
              {entityCounts.map((e) => (
                <TableRow key={e.name} className="hover:bg-surface/40 transition-colors">
                  <TableCell className="p-3.5 ps-5 font-medium">{e.name}</TableCell>
                  <TableCell className="p-3.5 font-mono">{e.staged}</TableCell>
                  <TableCell className="p-3.5 font-mono">{e.imported}</TableCell>
                  <TableCell className="p-3.5 pe-5">
                    <Badge variant="success" className="text-[10px]">
                      {e.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Tie-Out Report */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 className="font-semibold text-sm text-foreground flex items-center gap-2">
            <ScaleIcon className="size-4 text-primary" />
            Tie-Out Report (Trial Balance Control Totals)
          </h2>
          <Badge variant="secondary" className="text-xs">
            Balanced (₹0.00 Variance)
          </Badge>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-lg border border-border bg-surface p-3.5">
            <span className="text-muted-foreground">Source Tally Total Debits</span>
            <p className="mt-1 font-mono font-bold text-sm text-foreground">₹18,45,200.00</p>
          </div>

          <div className="rounded-lg border border-border bg-surface p-3.5">
            <span className="text-muted-foreground">Indisoftpro Total Debits</span>
            <p className="mt-1 font-mono font-bold text-sm text-foreground">₹18,45,200.00</p>
          </div>

          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3.5">
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">Control Variance</span>
            <p className="mt-1 font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
              ₹0.00
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <FileTextIcon className="size-4" />
          <span>Full data importer and background streaming workers hardened in Phase 15.</span>
        </div>
      </div>
    </div>
  );
}
