"use client";

import React, { useMemo, useState, useTransition } from "react";
import Decimal from "decimal.js";
import type {
  ApproverRole,
  PoReleaseStrategyConfig,
  ReleaseStrategySlab,
} from "@coridawn/services/procurement";
import { savePoReleaseStrategyAction } from "@/app/(shell)/purchases/actions";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/patterns";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { ArrowRightIcon } from "@coridawn/ui/components/ui/icons";
import { Table } from "@coridawn/ui/components/ui/table";
import {
  CheckIcon,
  PlusIcon,
  RefreshCwIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";

const ROLE_OPTIONS: Array<{ value: ApproverRole; label: string }> = [
  { value: "accountant", label: "Assistant Manager (Accountant)" },
  { value: "admin", label: "Senior Manager (Admin)" },
  { value: "owner", label: "Managing Director (Owner)" },
];

const DEFAULT_PRESET: ReleaseStrategySlab[] = [
  {
    id: "slab-auto",
    label: "Up to ₹5,000 (Auto-approved)",
    minAmount: "0.00",
    maxAmount: "5000.00",
    steps: [],
  },
  {
    id: "slab-l1",
    label: "₹5,000.01 – ₹25,000",
    minAmount: "5000.01",
    maxAmount: "25000.00",
    steps: [
      { stepOrder: 1, label: "Assistant Manager", approverRole: "accountant" },
    ],
  },
  {
    id: "slab-l2",
    label: "₹25,000.01 – ₹1,00,000",
    minAmount: "25000.01",
    maxAmount: "100000.00",
    steps: [
      { stepOrder: 1, label: "Assistant Manager", approverRole: "accountant" },
      { stepOrder: 2, label: "Senior Manager", approverRole: "admin" },
    ],
  },
  {
    id: "slab-l3",
    label: "Above ₹1,00,000",
    minAmount: "100000.01",
    maxAmount: null,
    steps: [
      { stepOrder: 1, label: "Assistant Manager", approverRole: "accountant" },
      { stepOrder: 2, label: "Senior Manager", approverRole: "admin" },
      { stepOrder: 3, label: "Managing Director", approverRole: "owner" },
    ],
  },
];

function simulateRoute(
  amountStr: string,
  slabs: ReleaseStrategySlab[],
): ReleaseStrategySlab | null {
  let amt: Decimal;
  try {
    amt = new Decimal((amountStr || "").trim() || "0");
  } catch {
    return null;
  }
  const sorted = [...slabs].sort((a, b) =>
    new Decimal(a.minAmount || "0").comparedTo(new Decimal(b.minAmount || "0")),
  );
  for (const s of sorted) {
    const min = new Decimal(s.minAmount || "0");
    const max =
      s.maxAmount !== null && s.maxAmount !== ""
        ? new Decimal(s.maxAmount)
        : null;
    if (amt.gte(min) && (max === null || amt.lte(max))) {
      return s;
    }
  }
  return null;
}

export function PoReleaseStrategyBuilder({
  initial,
}: {
  initial: PoReleaseStrategyConfig;
}) {
  const [isPending, startTransition] = useTransition();
  const [version, setVersion] = useState(initial.version);
  const [isActive, setIsActive] = useState(initial.isActive);
  const [allowSelfApproval, setAllowSelfApproval] = useState(
    initial.allowSelfApproval,
  );
  const [slabs, setSlabs] = useState<ReleaseStrategySlab[]>(initial.slabs);
  const [simAmount, setSimAmount] = useState("35000.00");
  const [error, setError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const simulatedSlab = useMemo(
    () => simulateRoute(simAmount, slabs),
    [simAmount, slabs],
  );

  const addSlab = () => {
    setSlabs((prev) => [
      ...prev,
      {
        id: `slab-${crypto.randomUUID().slice(0, 8)}`,
        label: `Slab ${prev.length + 1}`,
        minAmount: "0.00",
        maxAmount: null,
        steps: [
          {
            stepOrder: 1,
            label: "Assistant Manager",
            approverRole: "accountant",
          },
        ],
      },
    ]);
  };

  const removeSlab = (idx: number) => {
    setSlabs((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateSlab = (idx: number, patch: Partial<ReleaseStrategySlab>) => {
    setSlabs((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    );
  };

  const addStepToSlab = (slabIdx: number) => {
    setSlabs((prev) =>
      prev.map((s, i) => {
        if (i !== slabIdx) return s;
        const nextOrder = s.steps.length + 1;
        const role: ApproverRole =
          nextOrder === 1 ? "accountant" : nextOrder === 2 ? "admin" : "owner";
        const label =
          role === "accountant"
            ? "Assistant Manager"
            : role === "admin"
              ? "Senior Manager"
              : "Managing Director";
        return {
          ...s,
          steps: [
            ...s.steps,
            { stepOrder: nextOrder, label, approverRole: role },
          ],
        };
      }),
    );
  };

  const removeStepFromSlab = (slabIdx: number, stepIdx: number) => {
    setSlabs((prev) =>
      prev.map((s, i) => {
        if (i !== slabIdx) return s;
        const next = s.steps
          .filter((_, si) => si !== stepIdx)
          .map((st, idx) => ({ ...st, stepOrder: idx + 1 }));
        return { ...s, steps: next };
      }),
    );
  };

  const handleSave = () => {
    setError(null);
    setSavedBanner(null);
    startTransition(async () => {
      const res = await savePoReleaseStrategyAction({
        isActive,
        allowSelfApproval,
        slabs,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setVersion(res.data.version);
      setSavedBanner(
        `Saved as Release Strategy v${res.data.version}. In-flight POs remain pinned to their submission version.`,
      );
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-foreground">
              PO Release Strategy &amp; Approval Workflow
            </h1>
            <Badge variant={isActive ? "success-light" : "neutral"} size="xs">
              {isActive ? `Active · v${version || 1}` : "Disabled"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Route Purchase Orders through sequential approvers based on order
            value. Changes create a new immutable version without disrupting
            pending POs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setSlabs(DEFAULT_PRESET)}
          >
            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
            Default preset
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={isPending}
            onClick={handleSave}
          >
            <CheckIcon className="size-3.5" aria-hidden="true" />
            Save strategy
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {savedBanner && (
        <Alert variant="success">
          <AlertDescription>{savedBanner}</AlertDescription>
        </Alert>
      )}

      {/* Controls Card */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <Label className="text-sm font-medium">
                Enable PO release strategy
              </Label>
              <span className="text-xs text-muted-foreground">
                Require multi-level approval before POs can be received via GRN.
              </span>
            </div>
            <Switch checked={isActive} onCheckedChange={setIsActive} />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <Label className="text-sm font-medium">
                Allow self-approval (disable segregation of duties)
              </Label>
              <span className="text-xs text-muted-foreground">
                Recommended OFF: prevents the PO creator from approving their
                own order.
              </span>
            </div>
            <Switch
              checked={allowSelfApproval}
              onCheckedChange={setAllowSelfApproval}
            />
          </div>
        </CardContent>
      </Card>

      {/* Slabs Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Approval slabs (Table view)</CardTitle>
          <Button type="button" size="sm" variant="secondary" onClick={addSlab}>
            <PlusIcon className="size-3.5" aria-hidden="true" />
            Add slab
          </Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="px-2 py-2 text-left font-medium">Slab label</th>
                <th className="px-2 py-2 text-right font-medium w-32">
                  Min (₹)
                </th>
                <th className="px-2 py-2 text-right font-medium w-32">
                  Max (₹)
                </th>
                <th className="px-2 py-2 text-left font-medium">
                  Approval chain
                </th>
                <th className="px-2 py-2 text-right font-medium w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {slabs.map((slab, sIdx) => (
                <tr key={slab.id} className="align-top">
                  <td className="px-2 py-2.5">
                    <Input
                      size="sm"
                      value={slab.label}
                      onChange={(e) =>
                        updateSlab(sIdx, { label: e.target.value })
                      }
                    />
                  </td>
                  <td className="px-2 py-2.5">
                    <Input
                      size="sm"
                      inputMode="decimal"
                      className="text-right tabular-nums"
                      value={slab.minAmount}
                      onChange={(e) =>
                        updateSlab(sIdx, { minAmount: e.target.value })
                      }
                    />
                  </td>
                  <td className="px-2 py-2.5">
                    <Input
                      size="sm"
                      inputMode="decimal"
                      className="text-right tabular-nums"
                      placeholder="Unlimited"
                      value={slab.maxAmount ?? ""}
                      onChange={(e) =>
                        updateSlab(sIdx, {
                          maxAmount: e.target.value.trim() || null,
                        })
                      }
                    />
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex flex-col gap-1.5">
                      {slab.steps.length === 0 ? (
                        <Badge variant="success-light" size="xs">
                          Auto-approved (no manual sign-off)
                        </Badge>
                      ) : (
                        slab.steps.map((st, stIdx) => (
                          <div
                            key={`${slab.id}-st-${stIdx}`}
                            className="flex items-center gap-1.5"
                          >
                            <Badge variant="neutral" size="xs">
                              L{st.stepOrder}
                            </Badge>
                            <Select
                              items={ROLE_OPTIONS}
                              value={st.approverRole}
                              onValueChange={(val) => {
                                if (!val) return;
                                const role = val as ApproverRole;
                                const label =
                                  role === "accountant"
                                    ? "Assistant Manager"
                                    : role === "admin"
                                      ? "Senior Manager"
                                      : "Managing Director";
                                updateSlab(sIdx, {
                                  steps: slab.steps.map((x, xi) =>
                                    xi === stIdx
                                      ? { ...x, approverRole: role, label }
                                      : x,
                                  ),
                                });
                              }}
                            >
                              <SelectTrigger size="sm" className="w-56">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {ROLE_OPTIONS.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              type="button"
                              size="sm"
                              variant="tertiary"
                              onClick={() => removeStepFromSlab(sIdx, stIdx)}
                              aria-label="Remove step"
                            >
                              <TrashIcon className="size-3.5" />
                            </Button>
                          </div>
                        ))
                      )}
                      <div>
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          onClick={() => addStepToSlab(sIdx)}
                        >
                          <PlusIcon className="size-3" />
                          Add step
                        </Button>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right">
                    {slabs.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        aria-label={`Remove ${slab.label}`}
                        onClick={() => removeSlab(sIdx)}
                      >
                        <TrashIcon className="size-3.5" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardContent>
      </Card>

      {/* Live Test-Route Simulator */}
      <Card>
        <CardHeader>
          <CardTitle>Test-route simulator</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="sim-po-amount" className="text-xs font-medium">
              Test PO amount (₹)
            </Label>
            <Input
              id="sim-po-amount"
              size="sm"
              inputMode="decimal"
              className="w-44 text-right tabular-nums"
              value={simAmount}
              onChange={(e) => setSimAmount(e.target.value)}
            />
            <span className="text-xs text-muted-foreground">
              Previewing route for <Money value={simAmount || "0"} tabular />
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/30 p-3 text-xs">
            {!isActive ? (
              <Badge variant="neutral" size="xs">
                Strategy disabled — all POs auto-approve
              </Badge>
            ) : !simulatedSlab ? (
              <Badge variant="warning-light" size="xs">
                No matching slab — will auto-approve
              </Badge>
            ) : simulatedSlab.steps.length === 0 ? (
              <Badge variant="success-light" size="xs">
                {simulatedSlab.label} → Auto-approved
              </Badge>
            ) : (
              <>
                <span className="font-medium text-foreground">
                  {simulatedSlab.label}:
                </span>
                {simulatedSlab.steps.map((st, idx) => (
                  <React.Fragment key={st.stepOrder}>
                    {idx > 0 && (
                      <ArrowRightIcon
                        className="size-3 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <Badge variant="info-light" size="xs">
                      L{st.stepOrder}: {st.label}
                    </Badge>
                  </React.Fragment>
                ))}
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
