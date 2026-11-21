"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatDate, formatINR } from "@indisoftpro/i18n";
import { TDS_TCS_RULES } from "@indisoftpro/tax";
import type {
  ChargeMasterRow,
  TdsTcsRegisterSummary,
} from "@indisoftpro/services/charges";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import type { ColumnDef } from "@tanstack/react-table";
import type { DataGridFeatures } from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import {
  AlertTriangleIcon,
  FileTextIcon,
  PlusIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  createChargeMasterAction,
  updateChargeMasterAction,
} from "@/app/(shell)/charges/actions";
import { verifyPanAction } from "@/app/(shell)/gst/actions";
import type { PanVerificationResult } from "@indisoftpro/services/gst";
import { DuplicateNameWarning } from "@/components/patterns/duplicate-name-warning";

export interface TdsTcsScreenProps {
  register: TdsTcsRegisterSummary;
  charges: ChargeMasterRow[];
  ledgers: Array<{ id: string; name: string }>;
  canWrite: boolean;
}

export function TdsTcsScreen({
  register,
  charges,
  ledgers,
  canWrite,
}: TdsTcsScreenProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [accountId, setAccountId] = useState(ledgers[0]?.id ?? "");
  const [direction, setDirection] = useState<"sale" | "purchase" | "both">(
    "both",
  );
  const [gstHandling, setGstHandling] = useState<
    "follow_principal" | "sac_rate" | "none"
  >("follow_principal");
  const [sacCode, setSacCode] = useState("996511");
  const [gstRate, setGstRate] = useState("18.00");
  const [affectsLandedCost, setAffectsLandedCost] = useState(true);
  const [landedCostBasis, setLandedCostBasis] = useState<
    "value" | "qty" | "weight"
  >("value");
  const [panInput, setPanInput] = useState("");
  const [panResult, setPanResult] = useState<PanVerificationResult | null>(
    null,
  );
  const [panError, setPanError] = useState<string | null>(null);
  const [panPending, startPanTransition] = useTransition();

  function saveCharge() {
    setError(null);
    startTransition(async () => {
      const res = await createChargeMasterAction({
        name: name.trim(),
        direction,
        accountId: accountId || ledgers[0]?.id || "",
        gstHandling,
        sacCode: sacCode.trim() || null,
        gstRate: gstRate.trim() || "0.00",
        affectsLandedCost,
        landedCostBasis,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setName("");
      setDialogOpen(false);
      router.refresh();
    });
  }

  function toggleChargeActive(charge: ChargeMasterRow) {
    setError(null);
    startTransition(async () => {
      const res = await updateChargeMasterAction(charge.id, {
        isActive: !charge.isActive,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <Alert variant="error">
          <AlertTriangleIcon aria-hidden="true" className="size-4" />
          <AlertTitle>Could not update charges</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {register.totals.panMissingCount > 0 && (
        <Alert variant="warning">
          <AlertTriangleIcon aria-hidden="true" className="size-4" />
          <AlertTitle>
            PAN missing on {register.totals.panMissingCount} statutory entries
          </AlertTitle>
          <AlertDescription>
            Higher Sec. 206AA / ITA 2025 rate (20% / 5%) was automatically
            applied where the party lacked a valid PAN. Add party PAN on
            Customers &amp; Suppliers before future deductions.
          </AlertDescription>
        </Alert>
      )}

      {/* Summary metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">
            TDS Payable (Purchases)
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums">
            {formatINR(register.totals.tdsPayable)}
          </p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">
            TDS Receivable (Sales)
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums">
            {formatINR(register.totals.tdsReceivable)}
          </p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">TCS Payable (Sales)</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">
            {formatINR(register.totals.tcsPayable)}
          </p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">
            TCS Receivable (Purchases)
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums">
            {formatINR(register.totals.tcsReceivable)}
          </p>
        </div>
      </div>

      {/* TDS / TCS Register */}
      <section className="rounded-lg border bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-muted/40 border-b">
          <div>
            <h2 className="text-sm font-semibold">
              TDS &amp; TCS Transaction Register
            </h2>
            <p className="text-xs text-muted-foreground">
              Every posted voucher with statutory withholding under Income-tax
              Act, 2025 Sec. 393 &amp; Sec. 394.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            render={<Link href="/vouchers/new?flow=purchase" />}
          >
            New purchase entry
          </Button>
        </div>
        {register.rows.length === 0 ? (
          <div className="p-6">
            <EmptyScene
              icon={FileTextIcon}
              title="No TDS or TCS entries yet"
              description="Select a TDS or TCS section inside Totals on any Sale or Purchase entry to record statutory deductions."
              action="Create Purchase Bill"
              actionHref="/vouchers/new?flow=purchase"
            />
          </div>
        ) : (
          <RecordDataGrid
            data={register.rows}
            getRowId={(r) => r.id}
            paginate
            emptyMessage="No TDS or TCS entries yet."
            columns={
              [
                {
                  id: "voucherDate",
                  accessorFn: (r) => r.voucherDate,
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Date" />
                  ),
                  meta: { cellClassName: "text-xs tabular-nums" },
                  cell: ({ row }) => formatDate(row.original.voucherDate),
                },
                {
                  id: "voucherNumber",
                  accessorFn: (r) => r.voucherNumber,
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Voucher #" />
                  ),
                  meta: { cellClassName: "text-xs font-medium" },
                  cell: ({ row }) => (
                    <Link
                      href={`/vouchers/${row.original.voucherId}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {row.original.voucherNumber}
                    </Link>
                  ),
                },
                {
                  id: "partyName",
                  accessorFn: (r) => r.partyName || "",
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Party & PAN" />
                  ),
                  meta: { cellClassName: "text-xs" },
                  cell: ({ row }) => {
                    const r = row.original;
                    return (
                      <div className="flex items-center gap-1.5">
                        <span>{r.partyName || "—"}</span>
                        {r.panMissing ? (
                          <Badge variant="warning-light">
                            No PAN (Higher Rate)
                          </Badge>
                        ) : r.partyPan ? (
                          <Badge variant="outline">{r.partyPan}</Badge>
                        ) : null}
                      </div>
                    );
                  },
                },
                {
                  id: "sectionCode",
                  accessorFn: (r) => r.sectionCode,
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Section" />
                  ),
                  meta: { cellClassName: "text-xs" },
                  cell: ({ row }) => (
                    <div className="flex flex-col">
                      <span className="font-medium">
                        {row.original.sectionCode}
                      </span>
                      <span className="text-muted-foreground">
                        {row.original.statutoryRef}
                      </span>
                    </div>
                  ),
                },
                {
                  id: "ledgerName",
                  accessorFn: (r) => r.ledgerName,
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Ledger" />
                  ),
                  meta: { cellClassName: "text-xs" },
                  cell: ({ row }) => (
                    <Badge
                      variant={
                        row.original.direction === "payable"
                          ? "info-light"
                          : "success-light"
                      }
                    >
                      {row.original.ledgerName}
                    </Badge>
                  ),
                },
                {
                  id: "baseAmount",
                  accessorFn: (r) => Number(r.baseAmount),
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Base" />
                  ),
                  meta: {
                    headerClassName: "text-right",
                    cellClassName: "text-right text-xs tabular-nums",
                  },
                  cell: ({ row }) => formatINR(row.original.baseAmount),
                },
                {
                  id: "rate",
                  accessorFn: (r) => Number(r.rate),
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Rate" />
                  ),
                  meta: {
                    headerClassName: "text-right",
                    cellClassName: "text-right text-xs tabular-nums",
                  },
                  cell: ({ row }) => `${row.original.rate}%`,
                },
                {
                  id: "taxAmount",
                  accessorFn: (r) => Number(r.taxAmount),
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Tax" />
                  ),
                  meta: {
                    headerClassName: "text-right",
                    cellClassName:
                      "text-right text-xs font-medium tabular-nums",
                  },
                  cell: ({ row }) => formatINR(row.original.taxAmount),
                },
              ] satisfies ColumnDef<
                DataGridFeatures,
                TdsTcsRegisterSummary["rows"][number],
                unknown
              >[]
            }
          />
        )}
      </section>

      {/* Deductee PAN Verification & Sec. 206AA Guard */}
      <section className="rounded-lg border bg-card p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">
              Deductee PAN Check (Sec. 194C / Sec. 206AA)
            </h2>
            <p className="text-xs text-muted-foreground">
              Verify deductee PAN status, Aadhaar seeding, and exact TDS rate
              (1% Individual/HUF, 2% Company/Firm, or 20% Sec. 206AA if
              inoperative).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Input
              aria-label="Deductee PAN"
              maxLength={10}
              className="w-40 uppercase tabular-nums"
              placeholder="ABCDE1234F"
              value={panInput}
              onChange={(e) => setPanInput(e.target.value.toUpperCase())}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={panPending || panInput.trim().length !== 10}
              onClick={() => {
                setPanError(null);
                startPanTransition(async () => {
                  const res = await verifyPanAction({
                    pan: panInput.trim(),
                    forceRefresh: true,
                  });
                  if (!res.ok) setPanError(res.error);
                  else setPanResult(res.data);
                });
              }}
            >
              {panPending ? "Checking..." : "Verify PAN"}
            </Button>
          </div>
        </div>
        {panError && (
          <p className="text-xs text-destructive" role="alert">
            {panError}
          </p>
        )}
        {panResult && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge
              variant={
                panResult.isInoperative ? "destructive-light" : "success-light"
              }
            >
              {panResult.category} · {panResult.status}
            </Badge>
            <Badge variant="outline">
              Aadhaar Seeding: {panResult.aadhaarSeedingStatus}
            </Badge>
            <Badge
              variant={panResult.isInoperative ? "destructive" : "info-light"}
            >
              Suggested TDS:{" "}
              {panResult.tdsSectionSuggestion === "206AA_20%"
                ? "Sec. 206AA (20%)"
                : panResult.tdsSectionSuggestion === "194C_1%"
                  ? "Sec. 194C Individual/HUF (1%)"
                  : "Sec. 194C Company/Firm (2%)"}
            </Badge>
            {panResult.tdsWarning && (
              <span className="text-destructive font-medium">
                {panResult.tdsWarning}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Ledger-Backed Additional Charges Master */}
      <section className="rounded-lg border bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-muted/40 border-b">
          <div>
            <h2 className="text-sm font-semibold">
              Ledger-Backed Additional Charges Master
            </h2>
            <p className="text-xs text-muted-foreground">
              Freight, packing, handling, and insurance mapped directly to real
              ledgers, GST composite/SAC rules, and Purchase Landed Cost
              allocation.
            </p>
          </div>
          {canWrite && (
            <Button size="sm" onClick={() => setDialogOpen(true)}>
              <PlusIcon aria-hidden="true" className="size-3.5" />
              New charge
            </Button>
          )}
        </div>
        {charges.length === 0 ? (
          <div className="p-6">
            <EmptyScene
              icon={FileTextIcon}
              title="No charges configured"
              description="Add ledger-backed charges like Freight or Packing to use across Sales & Purchases."
            />
          </div>
        ) : (
          <RecordDataGrid
            data={charges}
            getRowId={(ch) => ch.id}
            emptyMessage="No charges configured."
            columns={
              [
                {
                  id: "name",
                  accessorFn: (ch) => ch.name,
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Charge" />
                  ),
                  meta: { cellClassName: "text-xs font-medium" },
                  cell: ({ row }) => row.original.name,
                },
                {
                  id: "accountName",
                  accessorFn: (ch) => ch.accountName,
                  header: ({ column }) => (
                    <DataGridColumnHeader
                      column={column}
                      title="Linked Ledger"
                    />
                  ),
                  meta: { cellClassName: "text-xs" },
                  cell: ({ row }) => row.original.accountName,
                },
                {
                  id: "direction",
                  accessorFn: (ch) => ch.direction,
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Applies To" />
                  ),
                  meta: { cellClassName: "text-xs capitalize" },
                  cell: ({ row }) => row.original.direction,
                },
                {
                  id: "gstTreatment",
                  accessorFn: (ch) => ch.gstHandling,
                  header: "GST Treatment",
                  meta: { cellClassName: "text-xs" },
                  cell: ({ row }) => {
                    const ch = row.original;
                    return ch.gstHandling === "follow_principal"
                      ? "Composite (Follow Principal)"
                      : ch.gstHandling === "sac_rate"
                        ? `SAC ${ch.sacCode || "—"} (${ch.gstRate}%)`
                        : "No GST";
                  },
                },
                {
                  id: "landedCost",
                  accessorFn: (ch) => ch.affectsLandedCost,
                  header: "Landed Cost",
                  meta: { cellClassName: "text-xs" },
                  cell: ({ row }) => {
                    const ch = row.original;
                    return ch.affectsLandedCost ? (
                      <Badge variant="info-light">
                        Capitalized ({ch.landedCostBasis})
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">
                        Expense / Income
                      </span>
                    );
                  },
                },
                {
                  id: "isActive",
                  accessorFn: (ch) => ch.isActive,
                  header: "Active",
                  enableSorting: false,
                  meta: {
                    headerClassName: "text-right",
                    cellClassName: "text-right",
                  },
                  cell: ({ row }) => (
                    <Switch
                      aria-label={`Toggle ${row.original.name}`}
                      checked={row.original.isActive}
                      disabled={!canWrite || pending}
                      onCheckedChange={() => toggleChargeActive(row.original)}
                    />
                  ),
                },
              ] satisfies ColumnDef<
                DataGridFeatures,
                ChargeMasterRow,
                unknown
              >[]
            }
          />
        )}
      </section>

      {/* Statutory Reference Rate Table */}
      <section className="rounded-lg border bg-card overflow-hidden">
        <div className="px-4 py-3 bg-muted/40 border-b">
          <h2 className="text-sm font-semibold">
            FY 2026–27 TDS / TCS Rate Schedule (Income-tax Act, 2025 Sec. 393
            &amp; 394)
          </h2>
          <p className="text-xs text-muted-foreground">
            Check with your accountant. Verified against official
            incometax.gov.in / tdscpc.gov.in guidance (prod transmission off).
          </p>
        </div>
        <RecordDataGrid
          data={[...TDS_TCS_RULES]}
          getRowId={(r) => r.code}
          columns={
            [
              {
                id: "code",
                accessorFn: (r) => r.code,
                header: ({ column }) => (
                  <DataGridColumnHeader column={column} title="Code" />
                ),
                meta: { cellClassName: "text-xs font-medium" },
                cell: ({ row }) => row.original.code,
              },
              {
                id: "label",
                accessorFn: (r) => r.label,
                header: ({ column }) => (
                  <DataGridColumnHeader
                    column={column}
                    title="Nature & ITA 2025 Reference"
                  />
                ),
                meta: { cellClassName: "text-xs" },
                cell: ({ row }) => (
                  <div className="flex flex-col">
                    <span>{row.original.label}</span>
                    <span className="text-muted-foreground">
                      {row.original.newActRef}
                    </span>
                  </div>
                ),
              },
              {
                id: "ratePercent",
                accessorFn: (r) => r.ratePercent,
                header: ({ column }) => (
                  <DataGridColumnHeader column={column} title="With PAN" />
                ),
                meta: {
                  headerClassName: "text-right",
                  cellClassName: "text-right text-xs tabular-nums",
                },
                cell: ({ row }) => `${row.original.ratePercent}%`,
              },
              {
                id: "noPanRatePercent",
                accessorFn: (r) => r.noPanRatePercent,
                header: ({ column }) => (
                  <DataGridColumnHeader column={column} title="No PAN" />
                ),
                meta: {
                  headerClassName: "text-right",
                  cellClassName: "text-right text-xs tabular-nums",
                },
                cell: ({ row }) => `${row.original.noPanRatePercent}%`,
              },
              {
                id: "annualThreshold",
                accessorFn: (r) => Number(r.annualThreshold),
                header: ({ column }) => (
                  <DataGridColumnHeader
                    column={column}
                    title="Annual Threshold"
                  />
                ),
                meta: {
                  headerClassName: "text-right",
                  cellClassName: "text-right text-xs tabular-nums",
                },
                cell: ({ row }) =>
                  Number(row.original.annualThreshold) > 0
                    ? formatINR(row.original.annualThreshold)
                    : "—",
              },
              {
                id: "status",
                accessorFn: (r) => r.status,
                header: "Status",
                meta: { cellClassName: "text-xs" },
                cell: ({ row }) =>
                  row.original.isRepealed ? (
                    <Badge variant="warning-light">
                      Withdrawn (01-04-2025)
                    </Badge>
                  ) : (
                    <Badge variant="success-light">{row.original.status}</Badge>
                  ),
              },
            ] satisfies ColumnDef<
              DataGridFeatures,
              (typeof TDS_TCS_RULES)[number],
              unknown
            >[]
          }
        />
      </section>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>New ledger-backed charge</DialogTitle>
            <DialogDescription>
              Create a standardized freight, packing, or handling charge linked
              to an accounting ledger.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 p-6 pt-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="master-charge-name">Charge name</Label>
              <Input
                id="master-charge-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Transit Insurance"
              />
              <DuplicateNameWarning entity="charge" name={name} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Linked ledger</Label>
              <Select
                items={ledgers.map((l) => ({ value: l.id, label: l.name }))}
                value={accountId}
                onValueChange={(v) => v && setAccountId(v)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose ledger" />
                </SelectTrigger>
                <SelectContent>
                  {ledgers.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label>Applies to</Label>
                <Select
                  value={direction}
                  onValueChange={(v) =>
                    v && setDirection(v as "sale" | "purchase" | "both")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="both">Sales &amp; Purchases</SelectItem>
                    <SelectItem value="purchase">Purchases only</SelectItem>
                    <SelectItem value="sale">Sales only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>GST rule</Label>
                <Select
                  value={gstHandling}
                  onValueChange={(v) =>
                    v &&
                    setGstHandling(
                      v as "follow_principal" | "sac_rate" | "none",
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="follow_principal">
                      Follow Principal (Composite)
                    </SelectItem>
                    <SelectItem value="sac_rate">Explicit SAC Rate</SelectItem>
                    <SelectItem value="none">No GST</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {gstHandling === "sac_rate" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="master-charge-sac">SAC code</Label>
                  <Input
                    id="master-charge-sac"
                    value={sacCode}
                    onChange={(e) => setSacCode(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="master-charge-rate">GST rate (%)</Label>
                  <Input
                    id="master-charge-rate"
                    value={gstRate}
                    onChange={(e) => setGstRate(e.target.value)}
                  />
                </div>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="master-charge-landed">
                Capitalize into Purchase Landed Cost
              </Label>
              <Switch
                id="master-charge-landed"
                checked={affectsLandedCost}
                onCheckedChange={setAffectsLandedCost}
              />
            </div>
            {affectsLandedCost && (
              <div className="flex flex-col gap-1.5">
                <Label>Landed cost allocation basis</Label>
                <Select
                  value={landedCostBasis}
                  onValueChange={(v) =>
                    v && setLandedCostBasis(v as "value" | "qty" | "weight")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="value">Item Value (₹)</SelectItem>
                    <SelectItem value="qty">Item Quantity</SelectItem>
                    <SelectItem value="weight">Item Weight</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button size="sm" disabled={pending} onClick={saveCharge}>
              {pending ? "Saving..." : "Save charge"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
