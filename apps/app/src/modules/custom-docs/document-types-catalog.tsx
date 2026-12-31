"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  compileAndVerifyBlueprint,
  synthesizeDefaultGraphForFields,
  type DocumentTypeBlueprint,
} from "@coridawn/kernel/document-type-compiler";
import type {
  CustomDocumentTypeRecord,
  SystemDocumentCatalogItem,
} from "@coridawn/services/custom-document-types/schema";
import type { FlowAccount } from "@coridawn/services/transactions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@coridawn/ui/components/ui/alert-dialog";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import { Input } from "@coridawn/ui/components/ui/input";
import { Tabs, TabsList, TabsTab } from "@coridawn/ui/components/ui/tabs";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import {
  CopyIcon,
  EyeIcon,
  FileTextIcon,
  PlusIcon,
  SearchIcon,
  SlidersIcon,
  SparklesIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { SceneHeader } from "@/components/shell/scene-header";
import { useOptionalShell } from "@/components/shell/shell-context";
import { DocTypeIcon } from "./studio/doc-icon-map";
import { LivePreviewPane } from "./studio/live-preview-pane";

type SourceFilter = "all" | "system" | "custom" | "ai" | "archived";
type DomainFilter =
  | "all"
  | "sales"
  | "purchases"
  | "banking"
  | "accounting"
  | "inventory"
  | "internal";

interface CatalogCardModel {
  key: string;
  id?: string;
  code: string;
  name: string;
  prefix: string;
  description: string;
  category: string;
  baseVoucherType: string;
  iconName: string;
  postingSignature: string;
  badges: string[];
  isSystem: boolean;
  aiGenerated: boolean;
  status: "system" | "draft" | "active" | "archived";
  voucherCount: number;
  createHref: string;
  blueprint: DocumentTypeBlueprint;
  customRecord?: CustomDocumentTypeRecord;
}

const DOMAIN_TABS: Array<{ value: DomainFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "sales", label: "Sales & Billing" },
  { value: "purchases", label: "Purchases & Payables" },
  { value: "banking", label: "Banking & Cash" },
  { value: "accounting", label: "Accounting" },
  { value: "inventory", label: "Inventory & Logistics" },
  { value: "internal", label: "Approvals & Internal" },
];

function customRecordToBlueprint(
  item: CustomDocumentTypeRecord,
): DocumentTypeBlueprint {
  if (item.blueprintJson) return item.blueprintJson;
  const fields = item.layoutJson.fields.map((f, i) => ({
    id: f.id,
    key: f.key,
    label: f.label,
    type: f.type,
    colSpan: (f.colSpan === 3 ||
    f.colSpan === 4 ||
    f.colSpan === 6 ||
    f.colSpan === 8 ||
    f.colSpan === 12
      ? f.colSpan
      : 6) as 3 | 4 | 6 | 8 | 12,
    required: f.required,
    placeholder: f.placeholder,
    helpText: f.helpText,
    defaultValue: f.defaultValue,
    options: f.options,
    order: i,
    audience: f.audience ?? "both",
  }));
  const graph = synthesizeDefaultGraphForFields(fields, {
    preset: "simple_double_entry",
    amountFieldKey: item.postingRulesJson.amountFieldKey,
    debitAccountId: item.postingRulesJson.defaultDebitAccountId,
    creditAccountId: item.postingRulesJson.defaultCreditAccountId,
  });
  return {
    schemaVersion: item.schemaVersion ?? 1,
    code: item.code,
    name: item.name,
    description: item.description,
    category: item.category,
    baseVoucherType: item.baseVoucherType,
    prefix: item.prefix,
    iconName: item.iconName,
    numbering: {
      format: item.numberingFormat,
      fyReset: true,
      padding: 4,
      startFrom: 1,
    },
    allowedRoles: ["owner", "admin", "accountant"],
    fields,
    nodes: graph.nodes,
    edges: graph.edges,
    sampleValues: {},
    postingSignature: `Dr: Default Debit → Cr: Default Credit`,
    badges: item.aiGenerated ? ["AI-Drafted", "Custom"] : ["Custom"],
    suggestedNewLedgers: [],
  };
}

export function DocumentTypesCatalog({
  systemCatalog,
  customItems,
  customCounts,
  systemCounts,
  accounts,
  costCentres,
  companyStateCode,
  canEdit,
  entitled,
  planName,
}: {
  systemCatalog: readonly SystemDocumentCatalogItem[];
  customItems: CustomDocumentTypeRecord[];
  customCounts: Record<string, number>;
  systemCounts: Record<string, number>;
  accounts: FlowAccount[];
  costCentres: Array<{ id: string; name: string }>;
  companyStateCode?: string;
  canEdit: boolean;
  entitled: boolean;
  planName?: string;
}) {
  const router = useRouter();
  const shell = useOptionalShell();
  const isCaPro = shell?.workspaceMode === "ca_pro";
  const hrefFor = shell?.hrefFor ?? ((p: string) => p);
  const [search, setSearch] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState<SourceFilter>("all");
  const [domainFilter, setDomainFilter] = React.useState<DomainFilter>("all");
  const [previewCard, setPreviewCard] = React.useState<CatalogCardModel | null>(
    null,
  );
  const [previewValues, setPreviewValues] = React.useState<
    Record<string, unknown>
  >({});
  const [deleteTarget, setDeleteTarget] =
    React.useState<CustomDocumentTypeRecord | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const cards = React.useMemo<CatalogCardModel[]>(() => {
    const sysCards: CatalogCardModel[] = systemCatalog.map((sys) => ({
      key: `sys:${sys.code}`,
      code: sys.code,
      name: sys.name,
      prefix: sys.prefix,
      description: sys.description,
      category: sys.category,
      baseVoucherType: sys.baseVoucherType,
      iconName: sys.iconName,
      postingSignature: sys.postingSignature,
      badges: sys.badges,
      isSystem: true,
      aiGenerated: false,
      status: "system",
      voucherCount: systemCounts[sys.baseVoucherType] ?? 0,
      createHref: sys.createHref,
      blueprint: sys.blueprint,
    }));

    const custCards: CatalogCardModel[] = customItems.map((item) => {
      const bp = customRecordToBlueprint(item);
      return {
        key: `cust:${item.id}`,
        id: item.id,
        code: item.code,
        name: item.name,
        prefix: item.prefix,
        description:
          item.description ??
          `Custom ${item.baseVoucherType} voucher with ${item.layoutJson.fields.length} fields.`,
        category: item.category,
        baseVoucherType: item.baseVoucherType,
        iconName: item.iconName,
        postingSignature:
          bp.postingSignature ?? `Dr: Configured Legs → Cr: Balanced GL`,
        badges: [
          ...(bp.badges ?? []),
          ...(item.aiGenerated ? ["AI-Drafted"] : []),
        ].filter((v, i, arr) => arr.indexOf(v) === i),
        isSystem: false,
        aiGenerated: Boolean(item.aiGenerated),
        status: item.status,
        voucherCount: customCounts[item.id] ?? 0,
        createHref: `/vouchers/custom/${item.code}/new`,
        blueprint: bp,
        customRecord: item,
      };
    });

    return [...custCards, ...sysCards];
  }, [customCounts, customItems, systemCatalog, systemCounts]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((card) => {
      if (sourceFilter === "system" && !card.isSystem) return false;
      if (
        sourceFilter === "custom" &&
        (card.isSystem || card.status === "archived")
      )
        return false;
      if (sourceFilter === "ai" && !card.aiGenerated) return false;
      if (sourceFilter === "archived" && card.status !== "archived")
        return false;
      if (sourceFilter === "all" && card.status === "archived") return false;

      if (domainFilter !== "all" && card.category !== domainFilter) {
        if (!(domainFilter === "internal" && card.category === "memo")) {
          return false;
        }
      }

      if (q) {
        const hay =
          `${card.name} ${card.prefix} ${card.code} ${card.description} ${card.postingSignature}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cards, domainFilter, search, sourceFilter]);

  const compiledPreview = React.useMemo(() => {
    if (!previewCard) return null;
    return compileAndVerifyBlueprint(previewCard.blueprint, {
      sampleValues: previewValues,
      companyStateCode,
      verifyAllBranches: false,
    });
  }, [companyStateCode, previewCard, previewValues]);

  const openPreview = (card: CatalogCardModel) => {
    setPreviewCard(card);
    setPreviewValues({ ...(card.blueprint.sampleValues ?? {}) });
  };

  const handleToggleActive = async (item: CustomDocumentTypeRecord) => {
    setBusyId(item.id);
    try {
      const nextStatus = item.status === "active" ? "archived" : "active";
      const res = await fetch(`/api/custom-document-types/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        toastManager.add({
          type: "error",
          title: "Could not update status",
          description: body.error ?? "Please try again.",
        });
        return;
      }
      toastManager.add({
        type: "success",
        title:
          nextStatus === "active"
            ? `Activated "${item.name}"`
            : `Archived "${item.name}"`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/custom-document-types/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        toastManager.add({
          type: "error",
          title: "Could not delete document type",
          description: body.error ?? "Please try again.",
        });
        return;
      }
      toastManager.add({
        type: "success",
        title: `Removed "${deleteTarget.name}"`,
      });
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 p-6 pb-28">
      <SceneHeader
        variant="index"
        title="Document Types Studio"
        description="Manage all built-in Indian accounting documents and build custom multi-leg workflows."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && entitled && (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  tone="ai"
                  render={
                    <Link href={hrefFor("/settings/document-types/new?ai=1")} />
                  }
                >
                  <SparklesIcon aria-hidden="true" className="size-3.5" />
                  <span>Create with AI</span>
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  render={
                    <Link href={hrefFor("/settings/document-types/new")} />
                  }
                >
                  <PlusIcon aria-hidden="true" className="size-3.5" />
                  <span>New Document Type</span>
                </Button>
              </>
            )}
            {!entitled && (
              <Button
                size="sm"
                variant="primary"
                render={<Link href={hrefFor("/billing/plans")} />}
              >
                <SparklesIcon aria-hidden="true" className="size-3.5" />
                <span>Upgrade to customize ({planName ?? "Starter"})</span>
              </Button>
            )}
          </div>
        }
      />

      {/* Shopify Online Store–style Quick-Start Hero Banner */}
      {canEdit && entitled && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-card p-5 shadow-100">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center gap-2">
              <Badge variant="info-light">Visual Studio</Badge>
              <span className="text-xs text-muted-foreground">
                Live preview · Double-entry checked · GST &amp; TDS ready
              </span>
            </div>
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Design custom vouchers with live accounting preview
            </h2>
            <p className="max-w-2xl text-xs text-muted-foreground">
              Build Petty Cash vouchers, Job Work challans, Expense claims, or
              approval-gated memos directly on a live interactive document —
              with automatic balanced Dr/Cr posting rules.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              render={
                <Link href={hrefFor("/settings/document-types/new?ai=1")} />
              }
            >
              <SparklesIcon aria-hidden="true" className="size-3.5 text-ai" />
              <span>Generate with AI</span>
            </Button>
            <Button
              size="sm"
              variant="primary"
              render={<Link href={hrefFor("/settings/document-types/new")} />}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              <span>Open Studio</span>
            </Button>
          </div>
        </section>
      )}

      {/* Search & Source Filter Strip */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              size="sm"
              aria-label="Search document types"
              placeholder="Search name, prefix, or rule..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: "All" },
                { key: "system", label: "Built-in (System)" },
                { key: "custom", label: "Custom" },
                { key: "ai", label: "AI-Drafted" },
                { key: "archived", label: "Archived" },
              ] as const
            ).map((pill) => (
              <Button
                key={pill.key}
                type="button"
                size="sm"
                variant={sourceFilter === pill.key ? "primary" : "tertiary"}
                onClick={() => setSourceFilter(pill.key)}
              >
                {pill.label}
              </Button>
            ))}
          </div>
        </div>

        <Tabs
          value={domainFilter}
          onValueChange={(v) => setDomainFilter(v as DomainFilter)}
        >
          <TabsList className="flex-wrap">
            {DOMAIN_TABS.map((t) => (
              <TabsTab key={t.value} value={t.value}>
                {t.label}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* 3-Column Responsive Catalog Grid */}
      {filtered.length === 0 ? (
        <FramePanel className="flex flex-col items-center justify-center gap-3 p-10 text-center">
          <div className="flex size-10 items-center justify-center rounded-full bg-surface-secondary text-muted-foreground">
            <FileTextIcon aria-hidden="true" className="size-5" />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-foreground">
              No document types match your filters
            </span>
            <p className="max-w-md text-xs text-muted-foreground">
              Clear your search or filter pills to see all built-in Indian
              accounting documents and custom templates.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setSearch("");
              setSourceFilter("all");
              setDomainFilter("all");
            }}
          >
            Reset filters
          </Button>
        </FramePanel>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((card) => (
            <FramePanel
              key={card.key}
              className="flex flex-col justify-between gap-3 p-4"
            >
              <div className="flex flex-col gap-2.5">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-secondary text-foreground">
                      <DocTypeIcon
                        iconName={card.iconName}
                        className="size-4"
                      />
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="wrap-break-word text-sm font-semibold leading-snug text-foreground">
                        {card.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{card.prefix}</Badge>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {card.voucherCount} voucher
                          {card.voucherCount === 1 ? "" : "s"}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Badge
                    variant={
                      card.status === "system"
                        ? "info-light"
                        : card.status === "active"
                          ? "success-light"
                          : card.status === "draft"
                            ? "warning-light"
                            : "outline"
                    }
                  >
                    {card.status === "system" ? "System" : card.status}
                  </Badge>
                </div>

                {/* Accounting Signature — shown in CA Pro Mode to keep Founder cards calm */}
                {isCaPro && (
                  <div className="rounded-md bg-surface-secondary px-2.5 py-1.5 text-xs font-medium text-foreground">
                    {card.postingSignature}
                  </div>
                )}

                <p className="text-xs text-muted-foreground">
                  {card.description}
                </p>

                {/* Capability Badges */}
                <div className="flex flex-wrap items-center gap-1">
                  {card.badges.slice(0, 4).map((b) => (
                    <Badge key={b} variant="outline">
                      {b}
                    </Badge>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {card.isSystem ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      render={
                        <Link
                          href={hrefFor(
                            entitled
                              ? `/settings/document-types/new?template=${card.code}`
                              : "/billing/plans",
                          )}
                        />
                      }
                    >
                      <CopyIcon aria-hidden="true" className="size-3.5" />
                      <span>Duplicate &amp; Customize</span>
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="primary"
                        render={<Link href={hrefFor(card.createHref)} />}
                      >
                        <PlusIcon aria-hidden="true" className="size-3.5" />
                        <span>New Entry</span>
                      </Button>
                      {canEdit && card.id && (
                        <Button
                          size="sm"
                          variant="secondary"
                          render={
                            <Link
                              href={hrefFor(
                                `/settings/document-types/${card.id}/edit`,
                              )}
                            />
                          }
                        >
                          <SlidersIcon
                            aria-hidden="true"
                            className="size-3.5"
                          />
                          <span>Edit in Studio</span>
                        </Button>
                      )}
                    </>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    aria-label={`Test preview ${card.name}`}
                    onClick={() => openPreview(card)}
                  >
                    <EyeIcon aria-hidden="true" className="size-3.5" />
                    <span>Preview</span>
                  </Button>
                </div>

                {!card.isSystem && canEdit && card.customRecord && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      disabled={busyId === card.id}
                      onClick={() =>
                        void handleToggleActive(card.customRecord!)
                      }
                    >
                      {card.status === "active" ? "Archive" : "Activate"}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={`Delete ${card.name}`}
                      disabled={busyId === card.id}
                      onClick={() => setDeleteTarget(card.customRecord!)}
                    >
                      <TrashIcon aria-hidden="true" className="size-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            </FramePanel>
          ))}
        </div>
      )}

      {/* Interactive Live Preview Dialog */}
      <Dialog
        open={Boolean(previewCard)}
        onOpenChange={(open) => {
          if (!open) setPreviewCard(null);
        }}
      >
        <DialogPopup
          size="xl"
          padding="none"
          className="max-h-screen overflow-hidden"
        >
          <DialogHeader className="border-b border-border px-5 py-3">
            <DialogTitle>{previewCard?.name} — Live Test Preview</DialogTitle>
          </DialogHeader>
          {previewCard && compiledPreview && (
            <div className="h-96 overflow-hidden">
              <LivePreviewPane
                blueprint={previewCard.blueprint}
                compiled={compiledPreview}
                previewValues={previewValues}
                onPreviewValuesChange={setPreviewValues}
                onFillSample={() =>
                  setPreviewValues({
                    ...(previewCard.blueprint.sampleValues ?? {}),
                  })
                }
                accounts={accounts}
                costCentres={costCentres}
                defaultAudience={isCaPro ? "ca_pro" : "founder"}
                compact
              />
            </div>
          )}
        </DialogPopup>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete custom document type?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{deleteTarget?.name}&rdquo;.
              Previously posted vouchers will remain safely in your books.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="secondary" size="sm" />}>
              Cancel
            </AlertDialogClose>
            <Button
              type="button"
              size="sm"
              variant="primary"
              tone="critical"
              disabled={Boolean(busyId)}
              onClick={() => void handleConfirmDelete()}
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </main>
  );
}
