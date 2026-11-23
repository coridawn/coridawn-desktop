"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  SetupTemplateId,
  SetupTemplateNode,
} from "@indisoftpro/services/cpc";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card } from "@indisoftpro/ui/components/ui/card";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Stepper, type StepItem } from "@indisoftpro/ui/components/ui/stepper";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";
import { runCpcSetupWizardAction } from "@/app/(shell)/accounting/cpc-actions";

const WIZARD_STEPS: StepItem[] = [
  { id: "track", title: "What to track" },
  { id: "template", title: "Pick a starter tree" },
  { id: "rules", title: "Make it automatic" },
];

const TEMPLATE_PRESETS: Array<{
  id: SetupTemplateId;
  title: string;
  description: string;
  nodes: SetupTemplateNode[];
}> = [
  {
    id: "trading",
    title: "Trading",
    description:
      "Sales, Purchase, Admin cost centres + Store & Wholesale profit centres.",
    nodes: [
      {
        tempKey: "cc_sales",
        parentKey: null,
        code: "SALES",
        name: "Sales & Marketing",
        type: "selling",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_pur",
        parentKey: null,
        code: "PURCHASE",
        name: "Purchase & Procurement",
        type: "service",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_admin",
        parentKey: null,
        code: "ADMIN",
        name: "Administration",
        type: "administration",
        kind: "cost_centre",
      },
      {
        tempKey: "pc_retail",
        parentKey: null,
        code: "MAIN-ST",
        name: "Main Store",
        kind: "profit_centre",
      },
      {
        tempKey: "pc_b2b",
        parentKey: null,
        code: "WHOLESALE",
        name: "Wholesale B2B",
        kind: "profit_centre",
      },
    ],
  },
  {
    id: "manufacturing",
    title: "Manufacturing",
    description:
      "Production (Machining, Assembly), Quality, Stores, Selling & Admin.",
    nodes: [
      {
        tempKey: "cc_prod",
        parentKey: null,
        code: "PROD",
        name: "Production",
        type: "production",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_mach",
        parentKey: "cc_prod",
        code: "PROD-MACH",
        name: "Machining",
        type: "production",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_assy",
        parentKey: "cc_prod",
        code: "PROD-ASSY",
        name: "Assembly",
        type: "production",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_qc",
        parentKey: null,
        code: "QC",
        name: "Quality Control",
        type: "service",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_stores",
        parentKey: null,
        code: "STORES",
        name: "Stores & Warehouse",
        type: "service",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_sell",
        parentKey: null,
        code: "SELL",
        name: "Selling & Distribution",
        type: "selling",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_admin",
        parentKey: null,
        code: "ADMIN",
        name: "Administration",
        type: "administration",
        kind: "cost_centre",
      },
      {
        tempKey: "pc_mfg",
        parentKey: null,
        code: "MFG-1",
        name: "Manufacturing Plant 1",
        kind: "profit_centre",
      },
      {
        tempKey: "pc_spares",
        parentKey: null,
        code: "SPARES",
        name: "Trading & Spares",
        kind: "profit_centre",
      },
    ],
  },
  {
    id: "services",
    title: "Services & Agency",
    description:
      "Client Projects, Delivery, Admin + Managed Retainers & Consulting.",
    nodes: [
      {
        tempKey: "cc_proj",
        parentKey: null,
        code: "PROJECTS",
        name: "Client Projects",
        type: "project",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_deliv",
        parentKey: null,
        code: "DELIVERY",
        name: "Delivery & Ops",
        type: "service",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_admin",
        parentKey: null,
        code: "ADMIN",
        name: "Administration",
        type: "administration",
        kind: "cost_centre",
      },
      {
        tempKey: "pc_retainer",
        parentKey: null,
        code: "RETAINER",
        name: "Managed Retainers",
        kind: "profit_centre",
      },
      {
        tempKey: "pc_consult",
        parentKey: null,
        code: "CONSULT",
        name: "Consulting Projects",
        kind: "profit_centre",
      },
    ],
  },
  {
    id: "retail_d2c",
    title: "Retail & D2C",
    description:
      "Store Ops, Warehouse, Marketing, Admin + Retail Stores & Online D2C.",
    nodes: [
      {
        tempKey: "cc_store",
        parentKey: null,
        code: "STORES",
        name: "Store Operations",
        type: "selling",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_wh",
        parentKey: null,
        code: "WAREHOUSE",
        name: "Fulfilment & Warehouse",
        type: "service",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_mkt",
        parentKey: null,
        code: "MKT",
        name: "Marketing",
        type: "selling",
        kind: "cost_centre",
      },
      {
        tempKey: "cc_admin",
        parentKey: null,
        code: "ADMIN",
        name: "Administration",
        type: "administration",
        kind: "cost_centre",
      },
      {
        tempKey: "pc_flagship",
        parentKey: null,
        code: "RETAIL",
        name: "Retail Stores",
        kind: "profit_centre",
      },
      {
        tempKey: "pc_d2c",
        parentKey: null,
        code: "ONLINE",
        name: "Online D2C",
        kind: "profit_centre",
      },
    ],
  },
  {
    id: "blank",
    title: "Start blank",
    description:
      "Turn on tracking with no preset centres so you can add your own.",
    nodes: [],
  },
];

export function CpcSetupWizard({ groups }: { groups: AccountGroupRow[] }) {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [trackDepartments, setTrackDepartments] = React.useState(true);
  const [trackProjects, setTrackProjects] = React.useState(false);
  const [trackBranches, setTrackBranches] = React.useState(true);
  const [trackChannels, setTrackChannels] = React.useState(false);
  const [templateId, setTemplateId] =
    React.useState<SetupTemplateId>("trading");
  const [nodes, setNodes] = React.useState<SetupTemplateNode[]>(
    TEMPLATE_PRESETS[0]!.nodes,
  );
  const [mandatoryGroupIds, setMandatoryGroupIds] = React.useState<string[]>(
    () => groups.filter((g) => g.nature === "expense").map((g) => g.id),
  );
  const [defaultSalesPcCode, setDefaultSalesPcCode] =
    React.useState<string>("");
  const [submitting, setSubmitting] = React.useState(false);

  const selectTemplate = (id: SetupTemplateId) => {
    setTemplateId(id);
    const preset = TEMPLATE_PRESETS.find((t) => t.id === id);
    setNodes(preset ? [...preset.nodes] : []);
  };

  const profitCentreNodes = nodes.filter((n) => n.kind === "profit_centre");
  const expenseGroups = groups.filter((g) => g.nature === "expense");

  const addCustomNode = (kind: "cost_centre" | "profit_centre") => {
    const idx = nodes.length + 1;
    setNodes((prev) => [
      ...prev,
      {
        tempKey: `custom_${kind}_${idx}`,
        parentKey: null,
        code: kind === "cost_centre" ? `CC-${idx}` : `PC-${idx}`,
        name: kind === "cost_centre" ? "New Cost Centre" : "New Profit Centre",
        type: "other",
        kind,
      },
    ]);
  };

  const handleFinish = async () => {
    setSubmitting(true);
    try {
      const res = await runCpcSetupWizardAction({
        trackDepartments,
        trackProjects,
        trackBranches,
        trackChannels,
        templateId,
        customNodes: nodes,
        mandatoryAccountGroupIds: mandatoryGroupIds,
        defaultSalesProfitCentreCode: defaultSalesPcCode || null,
      });
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      toastManager.add({
        title: `Enabled Cost & Profit Centres (${res.data.createdCostCentres} cost centres, ${res.data.createdProfitCentres} profit centres created).`,
        type: "success",
      });
      router.push("/accounting/cost-centres");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-title text-foreground">
            Cost & profit centres setup
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Set up departments, branches, and posting rules in 3 quick steps.
          </p>
        </div>
        <Button
          variant="tertiary"
          size="sm"
          render={<Link href="/settings/cost-profit-centres" />}
        >
          Skip to settings
        </Button>
      </div>

      <Card className="p-6 flex flex-col gap-6">
        <Stepper
          steps={WIZARD_STEPS}
          currentStep={step}
          onStepClick={(i) => setStep(i)}
        />

        {step === 0 && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Choose what you want to measure alongside your regular accounting
              books:
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                {
                  id: "dept",
                  checked: trackDepartments,
                  onChange: setTrackDepartments,
                  title: "Departments",
                  desc: "Where money is spent: Production, Admin, Marketing.",
                },
                {
                  id: "proj",
                  checked: trackProjects,
                  onChange: setTrackProjects,
                  title: "Projects or jobs",
                  desc: "Track client jobs or contracts across expense lines.",
                },
                {
                  id: "branch",
                  checked: trackBranches,
                  onChange: setTrackBranches,
                  title: "Branches or stores",
                  desc: "Compare store, warehouse, or regional P&L.",
                },
                {
                  id: "channel",
                  checked: trackChannels,
                  onChange: setTrackChannels,
                  title: "Product lines or channels",
                  desc: "Judge margin across Retail vs Wholesale vs Online.",
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className="flex cursor-pointer items-start gap-3 rounded-card border border-border p-3.5 transition-colors hover:bg-muted/40"
                >
                  <Checkbox
                    checked={opt.checked}
                    onCheckedChange={(v) => opt.onChange(Boolean(v))}
                    className="mt-0.5"
                  />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">
                      {opt.title}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {opt.desc}
                    </span>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TEMPLATE_PRESETS.map((t) => (
                <Button
                  key={t.id}
                  type="button"
                  variant={templateId === t.id ? "secondary" : "secondary"}
                  onClick={() => selectTemplate(t.id)}
                  className="flex h-auto flex-col items-start gap-1 whitespace-normal p-3 text-left"
                >
                  <span className="text-sm font-semibold text-foreground">
                    {t.title}
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {t.description}
                  </span>
                </Button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-sm font-medium text-foreground">
                Centres to create ({nodes.length})
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => addCustomNode("cost_centre")}
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  Cost centre
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => addCustomNode("profit_centre")}
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  Profit centre
                </Button>
              </div>
            </div>

            {nodes.length === 0 ? (
              <p className="rounded-control border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                No starter centres — add one above or create them later.
              </p>
            ) : (
              <div className="flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
                {nodes.map((node, idx) => (
                  <div
                    key={node.tempKey}
                    className="grid grid-cols-12 items-center gap-2 rounded-control border border-border/70 p-2"
                  >
                    <div className="col-span-3">
                      <Input
                        value={node.code}
                        onChange={(e) =>
                          setNodes((prev) =>
                            prev.map((n, i) =>
                              i === idx ? { ...n, code: e.target.value } : n,
                            ),
                          )
                        }
                        placeholder="Code"
                      />
                    </div>
                    <div className="col-span-5">
                      <Input
                        value={node.name}
                        onChange={(e) =>
                          setNodes((prev) =>
                            prev.map((n, i) =>
                              i === idx ? { ...n, name: e.target.value } : n,
                            ),
                          )
                        }
                        placeholder="Name"
                      />
                    </div>
                    <div className="col-span-3 text-xs text-muted-foreground">
                      {node.kind === "cost_centre"
                        ? node.parentKey
                          ? "Sub cost centre"
                          : "Cost centre"
                        : "Profit centre"}
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        aria-label={`Remove ${node.name}`}
                        onClick={() =>
                          setNodes((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <TrashIcon className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label>
                Require a cost centre when posting to these expense groups:
              </Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {expenseGroups.map((g) => {
                  const checked = mandatoryGroupIds.includes(g.id);
                  return (
                    <label
                      key={g.id}
                      className="flex cursor-pointer items-center gap-2 rounded-control border border-border px-3 py-2 text-sm"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) =>
                          setMandatoryGroupIds((prev) =>
                            v
                              ? [...prev, g.id]
                              : prev.filter((id) => id !== g.id),
                          )
                        }
                      />
                      <span className="truncate">{g.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {profitCentreNodes.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <Label>Default profit centre for Sales ledgers</Label>
                <Select
                  value={defaultSalesPcCode || "__unassigned__"}
                  onValueChange={(v) =>
                    setDefaultSalesPcCode(
                      v === "__unassigned__" ? "" : (v ?? ""),
                    )
                  }
                >
                  <SelectTrigger size="sm">
                    <SelectValue placeholder="Unassigned (choose per invoice)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__unassigned__">
                      Unassigned (choose per invoice)
                    </SelectItem>
                    {profitCentreNodes.map((pc) => (
                      <SelectItem key={pc.tempKey} value={pc.code}>
                        {pc.name} ({pc.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-4">
          <Button
            type="button"
            variant="secondary"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            Back
          </Button>
          {step < 2 ? (
            <Button type="button" onClick={() => setStep((s) => s + 1)}>
              Next
            </Button>
          ) : (
            <Button
              type="button"
              disabled={submitting}
              onClick={handleFinish}
              loading={submitting}
            >
              Finish & enable
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
