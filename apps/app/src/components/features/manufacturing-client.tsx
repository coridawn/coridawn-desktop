"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { PlusIcon, TrashIcon } from "@coridawn/ui/components/ui/icons";

interface BomRow {
  id: string;
  component: string;
  qtyPerUnit: string;
  scrapPct: string;
  unitRate: string;
}

const INITIAL_ROWS: BomRow[] = [
  {
    id: "raw-1",
    component: "CRCA Steel Sheet (1.2mm)",
    qtyPerUnit: "2.5",
    scrapPct: "4",
    unitRate: "86.00",
  },
  {
    id: "raw-2",
    component: "Powder Coating Compound",
    qtyPerUnit: "0.35",
    scrapPct: "2",
    unitRate: "320.00",
  },
  {
    id: "raw-3",
    component: "SS Fasteners Kit",
    qtyPerUnit: "1",
    scrapPct: "0",
    unitRate: "45.00",
  },
];

export function ManufacturingClient() {
  const [outputQty, setOutputQty] = React.useState("100");
  const [overheadCost, setOverheadCost] = React.useState("2500.00");
  const [rows, setRows] = React.useState<BomRow[]>(INITIAL_ROWS);
  const [draftNote, setDraftNote] = React.useState<string | null>(null);

  const summary = React.useMemo(() => {
    const qty = (() => {
      try {
        const d = new Decimal(outputQty || "0");
        return d.gt(0) ? d : new Decimal(0);
      } catch {
        return new Decimal(0);
      }
    })();

    let materialTotal = new Decimal(0);
    const lines = rows.map((row) => {
      try {
        const perUnit = new Decimal(row.qtyPerUnit || "0");
        const scrap = new Decimal(row.scrapPct || "0").div(100);
        const rate = new Decimal(row.unitRate || "0");
        const requiredQty = qty
          .times(perUnit)
          .times(new Decimal(1).plus(scrap));
        const lineCost = requiredQty.times(rate);
        materialTotal = materialTotal.plus(lineCost);
        return {
          id: row.id,
          requiredQty: requiredQty
            .toDecimalPlaces(3, Decimal.ROUND_HALF_UP)
            .toString(),
          lineCost: lineCost
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            .toString(),
        };
      } catch {
        return { id: row.id, requiredQty: "0", lineCost: "0.00" };
      }
    });

    const overhead = (() => {
      try {
        return new Decimal(overheadCost || "0");
      } catch {
        return new Decimal(0);
      }
    })();

    const grandTotal = materialTotal.plus(overhead);
    const unitCost = qty.gt(0)
      ? grandTotal.div(qty).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString()
      : "0.00";

    return {
      lines,
      materialTotal: materialTotal
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toString(),
      grandTotal: grandTotal
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toString(),
      unitCost,
    };
  }, [outputQty, overheadCost, rows]);

  const updateRow = (id: string, patch: Partial<BomRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-title font-semibold tracking-tight text-foreground">
              Manufacturing &amp; BOM
            </h1>
            <Badge variant="success-light">Decimal.js exact</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Calculate raw-material consumption, scrap allowance, overheads, and
            finished-goods unit cost before staging a draft stock journal.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="primary"
          onClick={() =>
            setDraftNote(
              `Draft stock journal staged for ${outputQty} units (Total ₹${summary.grandTotal}, Unit ₹${summary.unitCost}). Review inside Vouchers before posting.`,
            )
          }
        >
          Stage Draft Stock Journal
        </Button>
      </div>

      {draftNote ? (
        <Alert variant="success">
          <AlertDescription>{draftNote}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription className="text-xs">Material Cost</CardDescription>
            <CardTitle className="text-lg font-semibold tabular-nums">
              ₹{summary.materialTotal}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="text-xs">
              Total Batch Cost
            </CardDescription>
            <CardTitle className="text-lg font-semibold tabular-nums">
              ₹{summary.grandTotal}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="text-xs">
              Finished Unit Cost
            </CardDescription>
            <CardTitle className="text-lg font-semibold tabular-nums">
              ₹{summary.unitCost}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">
            Production Run
          </CardTitle>
          <CardDescription className="text-xs">
            Adjust output quantity and overhead allocation.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bom-output-qty">Finished output qty</Label>
            <Input
              id="bom-output-qty"
              value={outputQty}
              onChange={(e) => setOutputQty(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bom-overhead">Additional overheads (₹)</Label>
            <Input
              id="bom-overhead"
              value={overheadCost}
              onChange={(e) => setOverheadCost(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <CardTitle className="text-sm font-semibold">
              BOM Components
            </CardTitle>
            <CardDescription className="text-xs">
              Qty per unit + scrap % × output qty × rate.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="gap-1"
            onClick={() =>
              setRows((prev) => [
                ...prev,
                {
                  id: `raw-${Date.now()}`,
                  component: "New component",
                  qtyPerUnit: "1",
                  scrapPct: "0",
                  unitRate: "0.00",
                },
              ])
            }
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            <span>Add row</span>
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {rows.map((row) => {
            const calc = summary.lines.find((l) => l.id === row.id);
            return (
              <div
                key={row.id}
                className="grid grid-cols-1 items-end gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-12"
              >
                <div className="flex flex-col gap-1 sm:col-span-4">
                  <Label className="text-xs">Component</Label>
                  <Input
                    value={row.component}
                    onChange={(e) =>
                      updateRow(row.id, { component: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <Label className="text-xs">Qty / unit</Label>
                  <Input
                    value={row.qtyPerUnit}
                    onChange={(e) =>
                      updateRow(row.id, { qtyPerUnit: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-1">
                  <Label className="text-xs">Scrap %</Label>
                  <Input
                    value={row.scrapPct}
                    onChange={(e) =>
                      updateRow(row.id, { scrapPct: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <Label className="text-xs">Rate (₹)</Label>
                  <Input
                    value={row.unitRate}
                    onChange={(e) =>
                      updateRow(row.id, { unitRate: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs text-muted-foreground">
                    Req {calc?.requiredQty}
                  </span>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    ₹{calc?.lineCost}
                  </span>
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="tertiary"
                    aria-label={`Remove ${row.component}`}
                    onClick={() =>
                      setRows((prev) => prev.filter((r) => r.id !== row.id))
                    }
                  >
                    <TrashIcon className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </main>
  );
}
