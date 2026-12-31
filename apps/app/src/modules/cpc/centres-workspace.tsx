"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { D, formatMoney } from "@coridawn/contracts/money";
import type {
  BudgetControlMode,
  CentreAuditLogEntry,
  CentreImpactPreview,
  CentreStatus,
  CentreWhereUsedReport,
  CompanyMemberForAccessDto,
  CostCategoryRow,
  CostCentreRow,
  CostCentreType,
  CpcSettings,
  CpcTimelineCategory,
  CpcTimelineEventDto,
  MastersDryRunResult,
  ProfitCentreRow,
} from "@coridawn/services/cpc";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@coridawn/ui/components/ui/alert-dialog";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { StatStrip } from "@coridawn/ui/components/patterns/stat-strip";
import { Button } from "@coridawn/ui/components/ui/button";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  Frame,
  FrameHeader,
  FramePanel,
} from "@coridawn/ui/components/ui/frame";
import {
  BarChart3Icon,
  BuildingIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  EditIcon,
  ExternalLinkIcon,
  FileTextIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SlidersIcon,
  StoreIcon,
  TrashIcon,
  UploadIcon,
} from "@coridawn/ui/components/ui/icons";
import { Separator } from "@coridawn/ui/components/ui/separator";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  HierarchicalCombobox,
  buildHierarchicalOptions,
} from "@coridawn/ui/components/ui/hierarchical-combobox";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import { Progress } from "@coridawn/ui/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import type { DataGridColumnDef } from "@coridawn/ui/components/data-grid";
import { EntityCell } from "@coridawn/ui/components/patterns/entity-cell";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@coridawn/ui/components/ui/tabs";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { formatInr } from "@/modules/transactions/components/entry-flow/indian-states";
import { ProfitCentrePicker } from "@/components/patterns/centre-picker";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import { useShell } from "@/components/shell/shell-context";
import { CpcTimelineFeed } from "./cpc-timeline-feed";
import {
  bulkUpdateCostCentresAction,
  commitImportCpcMastersAction,
  createCostCategoryAction,
  createCostCentreAction,
  createProfitCentreAction,
  deleteOrArchiveCostCentreAction,
  deleteOrArchiveProfitCentreAction,
  dryRunImportCpcMastersAction,
  exportCpcMastersAction,
  exportTallyCostCentresXmlAction,
  getCentreImpactPreviewAction,
  getCentreTimelineAction,
  getCentreWhereUsedAction,
  getCpcCsvTemplateAction,
  importTallyCostCentresXmlAction,
  listCentreAuditLogAction,
  listCompanyMembersForAccessAction,
  listUserAnalysisAccessAction,
  setUserAnalysisAccessAction,
  updateCentreGovernanceAction,
  updateCostCentreAction,
  updateProfitCentreAction,
} from "@/app/(shell)/accounting/cpc-actions";

type Dimension = "cost_centre" | "profit_centre";

interface UnifiedRow {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  categoryId?: string;
  categoryName?: string;
  type?: CostCentreType;
  ownerUserId: string | null;
  ownerUserName?: string | null;
  ownerUserEmail?: string | null;
  defaultProfitCentreId?: string | null;
  defaultProfitCentreName?: string | null;
  gstin?: string | null;
  validFrom: string | null;
  validTo: string | null;
  status: CentreStatus;
  isSystem?: boolean;
  depth: number;
  mtdActual: string;
  budgetAmount: string;
  budgetUsedPct: number | null;
  budgetControlMode: BudgetControlMode | null;
  notes: string | null;
  fullPathLabel: string;
  transactionCount: number;
  periodRevenue: string;
  periodExpense: string;
  netMargin: string;
  linkedCostCentreCount?: number;
}

type ColumnKey =
  | "code"
  | "name"
  | "type"
  | "owner"
  | "profitCentre"
  | "mtd"
  | "budgetUsed"
  | "txns"
  | "status";

const STATUS_BADGE: Record<
  CentreStatus,
  "success-light" | "warning-light" | "secondary"
> = {
  active: "success-light",
  blocked: "warning-light",
  closed: "secondary",
};

const DEPTH_PAD: Record<number, string> = {
  1: "pl-0",
  2: "pl-5",
  3: "pl-10",
  4: "pl-14",
  5: "pl-18",
  6: "pl-22",
};

export function CentresWorkspace({
  dimension,
  settings,
  categories,
  costCentres,
  profitCentres,
  unallocatedCount = 0,
  canManage,
}: {
  dimension: Dimension;
  settings: CpcSettings;
  categories: CostCategoryRow[];
  costCentres: CostCentreRow[];
  profitCentres: ProfitCentreRow[];
  unallocatedCount?: number;
  canManage: boolean;
}) {
  const router = useRouter();
  const { hideAdvanced } = useShell();
  const rows: UnifiedRow[] = React.useMemo(
    () =>
      dimension === "cost_centre"
        ? costCentres.map((c) => ({
            id: c.id,
            parentId: c.parentId,
            code: c.code,
            name: c.name,
            categoryId: c.categoryId,
            categoryName: c.categoryName,
            type: c.type,
            ownerUserId: c.ownerUserId,
            ownerUserName: c.ownerUserName ?? null,
            ownerUserEmail: c.ownerUserEmail ?? null,
            defaultProfitCentreId: c.defaultProfitCentreId,
            defaultProfitCentreName: c.defaultProfitCentreName,
            validFrom: c.validFrom,
            validTo: c.validTo,
            status: c.status,
            depth: c.depth,
            mtdActual: c.mtdActual,
            budgetAmount: c.budgetAmount,
            budgetUsedPct: c.budgetUsedPct,
            budgetControlMode: c.budgetControlMode,
            notes: c.notes,
            fullPathLabel: c.fullPathLabel,
            transactionCount: c.transactionCount ?? 0,
            periodRevenue: c.periodRevenue ?? "0.00",
            periodExpense: c.periodExpense ?? "0.00",
            netMargin: c.netMargin ?? "0.00",
          }))
        : profitCentres.map((p) => ({
            id: p.id,
            parentId: p.parentId,
            code: p.code,
            name: p.name,
            ownerUserId: p.ownerUserId,
            ownerUserName: p.ownerUserName ?? null,
            ownerUserEmail: p.ownerUserEmail ?? null,
            gstin: p.gstin,
            validFrom: p.validFrom,
            validTo: p.validTo,
            status: p.status,
            isSystem: p.isSystem,
            depth: p.depth,
            mtdActual: p.mtdActual,
            budgetAmount: p.budgetAmount,
            budgetUsedPct: p.budgetUsedPct,
            budgetControlMode: p.budgetControlMode,
            notes: p.notes,
            fullPathLabel: p.fullPathLabel,
            transactionCount: p.transactionCount ?? 0,
            periodRevenue: p.periodRevenue ?? "0.00",
            periodExpense: p.periodExpense ?? "0.00",
            netMargin: p.netMargin ?? "0.00",
            linkedCostCentreCount: p.linkedCostCentreCount ?? 0,
          })),
    [dimension, costCentres, profitCentres],
  );

  const [proMode, setProMode] = React.useState(false);
  const [excelImportOpen, setExcelImportOpen] = React.useState(false);

  const kpiSummary = React.useMemo(() => {
    const nonSystem = rows.filter((r) => !r.isSystem);
    const activeCount = nonSystem.filter((r) => r.status === "active").length;
    let revTotal = D(0);
    let expTotal = D(0);
    for (const r of nonSystem) {
      revTotal = revTotal.plus(D(r.periodRevenue || "0"));
      expTotal = expTotal.plus(D(r.periodExpense || "0"));
    }
    const netMargin = revTotal.minus(expTotal);
    return {
      activeCount,
      totalCount: nonSystem.length,
      allocatedRevenue: formatMoney(revTotal),
      allocatedCost: formatMoney(expTotal),
      netMargin: formatMoney(netMargin),
      netMarginNegative: netMargin.lt(0),
    };
  }, [rows]);

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [typeFilter, setTypeFilter] = React.useState<string>("all");
  const [categoryIdFilter, setCategoryIdFilter] = React.useState<string>("all");
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(
    () => new Set(rows.map((r) => r.id)),
  );
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [visibleCols, setVisibleCols] = React.useState<
    Record<ColumnKey, boolean>
  >(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = window.localStorage.getItem(`isp_cpc_cols_${dimension}`);
        if (saved) return JSON.parse(saved);
      } catch {
        // ignore
      }
    }
    return {
      code: true,
      name: true,
      type: true,
      owner: true,
      profitCentre: true,
      mtd: true,
      budgetUsed: true,
      txns: true,
      status: true,
    };
  });

  const toggleCol = (col: ColumnKey) => {
    setVisibleCols((prev) => {
      const next = { ...prev, [col]: !prev[col] };
      try {
        window.localStorage.setItem(
          `isp_cpc_cols_${dimension}`,
          JSON.stringify(next),
        );
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Detail & Create/Edit sheets
  const [detailRow, setDetailRow] = React.useState<UnifiedRow | null>(null);
  const [impact, setImpact] = React.useState<CentreImpactPreview | null>(null);
  const [whereUsed, setWhereUsed] =
    React.useState<CentreWhereUsedReport | null>(null);
  const [auditEntries, setAuditEntries] = React.useState<CentreAuditLogEntry[]>(
    [],
  );
  const [timelineEvents, setTimelineEvents] = React.useState<
    CpcTimelineEventDto[]
  >([]);
  const [timelineLoading, setTimelineLoading] = React.useState(false);
  const [timelineError, setTimelineError] = React.useState<string | null>(null);
  const [timelineCategory, setTimelineCategory] = React.useState<
    CpcTimelineCategory | "all"
  >("all");
  const [editOpen, setEditOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formCode, setFormCode] = React.useState("");
  const [formName, setFormName] = React.useState("");
  const [formParentId, setFormParentId] = React.useState<string>("");
  const [formCategoryId, setFormCategoryId] = React.useState<string>(
    categories.find((c) => c.isPrimary)?.id ?? "",
  );
  const [formType, setFormType] = React.useState<CostCentreType>("other");
  const [formPcId, setFormPcId] = React.useState<string | null>(null);
  const [formValidFrom, setFormValidFrom] = React.useState("");
  const [formValidTo, setFormValidTo] = React.useState("");
  const [formStatus, setFormStatus] = React.useState<CentreStatus>("active");
  const [formGstin, setFormGstin] = React.useState("");
  const [formBudgetControl, setFormBudgetControl] =
    React.useState<string>("inherit");
  const [formNotes, setFormNotes] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Archive / delete confirm dialog
  const [archiveTarget, setArchiveTarget] = React.useState<UnifiedRow | null>(
    null,
  );

  // Centre Access Control dialog (per-user view/post scoping)
  const [accessOpen, setAccessOpen] = React.useState(false);
  const [accessMembers, setAccessMembers] = React.useState<
    CompanyMemberForAccessDto[]
  >([]);
  const [accessUserId, setAccessUserId] = React.useState("");
  const [accessMap, setAccessMap] = React.useState<
    Record<string, { canView: boolean; canPost: boolean }>
  >({});
  const [accessSaving, setAccessSaving] = React.useState(false);

  const loadAccessForUser = React.useCallback(async (uid: string) => {
    const res = await listUserAnalysisAccessAction(uid);
    if (!res.ok) return;
    const next: Record<string, { canView: boolean; canPost: boolean }> = {};
    for (const r of res.data) {
      next[`${r.dimension}:${r.centreId}`] = {
        canView: r.canView,
        canPost: r.canPost,
      };
    }
    setAccessMap(next);
  }, []);

  const openAccessControl = async () => {
    setAccessOpen(true);
    const memRes = await listCompanyMembersForAccessAction();
    if (!memRes.ok) {
      toastManager.add({ title: memRes.error, type: "error" });
      return;
    }
    setAccessMembers(memRes.data);
    const firstNonOwner =
      memRes.data.find((m) => m.role !== "owner")?.userId ??
      memRes.data[0]?.userId ??
      "";
    setAccessUserId(firstNonOwner);
    if (firstNonOwner) {
      await loadAccessForUser(firstNonOwner);
    }
  };

  // Bulk move dialog
  const [moveOpen, setMoveOpen] = React.useState(false);
  const [moveTargetParentId, setMoveTargetParentId] =
    React.useState<string>("");

  // Import/Export & New Category dialogs
  const [importOpen, setImportOpen] = React.useState(false);
  const [csvText, setCsvText] = React.useState("");
  const [dryRun, setDryRun] = React.useState<MastersDryRunResult | null>(null);
  const [xmlText, setXmlText] = React.useState("");
  const [newCatOpen, setNewCatOpen] = React.useState(false);
  const [newCatCode, setNewCatCode] = React.useState("");
  const [newCatName, setNewCatName] = React.useState("");

  // Build ordered tree rows
  const childMap = React.useMemo(() => {
    const map = new Map<string | null, UnifiedRow[]>();
    for (const r of rows) {
      const list = map.get(r.parentId) ?? [];
      list.push(r);
      map.set(r.parentId, list);
    }
    return map;
  }, [rows]);

  const orderedTreeRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const isFiltering =
      Boolean(q) ||
      statusFilter !== "all" ||
      typeFilter !== "all" ||
      categoryIdFilter !== "all";

    if (isFiltering) {
      return rows.filter((r) => {
        if (q) {
          const hit =
            r.name.toLowerCase().includes(q) ||
            r.code.toLowerCase().includes(q) ||
            r.fullPathLabel.toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (statusFilter !== "all" && r.status !== statusFilter) return false;
        if (
          dimension === "cost_centre" &&
          typeFilter !== "all" &&
          r.type !== typeFilter
        ) {
          return false;
        }
        if (
          dimension === "cost_centre" &&
          categoryIdFilter !== "all" &&
          r.categoryId !== categoryIdFilter
        ) {
          return false;
        }
        return true;
      });
    }

    const out: UnifiedRow[] = [];
    const visit = (parentId: string | null) => {
      const kids = childMap.get(parentId) ?? [];
      for (const k of kids) {
        out.push(k);
        if (expandedIds.has(k.id)) {
          visit(k.id);
        }
      }
    };
    visit(null);
    return out;
  }, [
    rows,
    childMap,
    expandedIds,
    search,
    statusFilter,
    typeFilter,
    categoryIdFilter,
    dimension,
  ]);

  const loadDetailTimeline = React.useCallback(
    async (centreId: string, cat: CpcTimelineCategory | "all") => {
      setTimelineLoading(true);
      setTimelineError(null);
      try {
        const res = await getCentreTimelineAction({
          dimension,
          centreId,
          category: cat,
          limit: 40,
        });
        if (res.ok) {
          setTimelineEvents(res.data.events);
        } else {
          setTimelineError(res.error);
        }
      } finally {
        setTimelineLoading(false);
      }
    },
    [dimension],
  );

  const openDetail = async (row: UnifiedRow) => {
    setDetailRow(row);
    setImpact(null);
    setWhereUsed(null);
    setAuditEntries([]);
    setTimelineEvents([]);
    setTimelineCategory("all");
    setTimelineLoading(true);
    setTimelineError(null);
    const [impRes, wuRes, auditRes, tlRes] = await Promise.all([
      getCentreImpactPreviewAction(dimension, row.id),
      getCentreWhereUsedAction(dimension, row.id),
      listCentreAuditLogAction(dimension, row.id),
      getCentreTimelineAction({
        dimension,
        centreId: row.id,
        category: "all",
        limit: 40,
      }),
    ]);
    if (impRes.ok) setImpact(impRes.data);
    if (wuRes.ok) setWhereUsed(wuRes.data);
    if (auditRes.ok) setAuditEntries(auditRes.data);
    if (tlRes.ok) setTimelineEvents(tlRes.data.events);
    else setTimelineError(tlRes.error);
    setTimelineLoading(false);
  };

  const generateCleanCode = (rawName: string): string => {
    const words = rawName
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9\s]+/g, " ")
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 0) return "";
    if (words.length === 1) return words[0]!.slice(0, 8);
    return words
      .slice(0, 3)
      .map((w) => w.slice(0, 4))
      .join("-")
      .slice(0, 16);
  };

  const openCreate = (parentId = "") => {
    setEditingId(null);
    setFormCode("");
    setFormName("");
    setFormParentId(parentId);
    setFormCategoryId(categories.find((c) => c.isPrimary)?.id ?? "");
    setFormType("other");
    setFormPcId(null);
    setFormValidFrom("");
    setFormValidTo("");
    setFormStatus("active");
    setFormGstin("");
    setFormBudgetControl("inherit");
    setFormNotes("");
    setFormError(null);
    setEditOpen(true);
  };

  const openEdit = (row: UnifiedRow) => {
    setEditingId(row.id);
    setFormCode(row.code);
    setFormName(row.name);
    setFormParentId(row.parentId ?? "");
    setFormCategoryId(row.categoryId ?? "");
    setFormType(row.type ?? "other");
    setFormPcId(row.defaultProfitCentreId ?? null);
    setFormValidFrom(row.validFrom ?? "");
    setFormValidTo(row.validTo ?? "");
    setFormStatus(row.status);
    setFormGstin(row.gstin ?? "");
    setFormBudgetControl(row.budgetControlMode ?? "inherit");
    setFormNotes(row.notes ?? "");
    setFormError(null);
    setEditOpen(true);
  };

  const validDateRangeError =
    formValidFrom && formValidTo && formValidTo < formValidFrom
      ? "Valid-to date cannot be earlier than valid-from date."
      : null;

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setFormError("Enter a name.");
      return;
    }
    if (validDateRangeError) {
      setFormError(validDateRangeError);
      return;
    }
    const nextBudgetControl =
      formBudgetControl === "inherit"
        ? null
        : (formBudgetControl as BudgetControlMode);
    setSaving(true);
    setFormError(null);
    try {
      if (dimension === "cost_centre") {
        const res = editingId
          ? await updateCostCentreAction(editingId, {
              parentId: formParentId || null,
              code: formCode.trim() || null,
              name: formName.trim(),
              type: formType,
              defaultProfitCentreId: formPcId,
              validFrom: formValidFrom || null,
              validTo: formValidTo || null,
              status: formStatus,
              budgetControlMode: nextBudgetControl,
              notes: formNotes || null,
            })
          : await createCostCentreAction({
              categoryId: formCategoryId || null,
              parentId: formParentId || null,
              code: formCode.trim() || null,
              name: formName.trim(),
              type: formType,
              defaultProfitCentreId: formPcId,
              validFrom: formValidFrom || null,
              validTo: formValidTo || null,
              status: formStatus,
              budgetControlMode: nextBudgetControl,
              notes: formNotes || null,
            });
        if (!res.ok) {
          setFormError(res.error);
          return;
        }
      } else {
        const res = editingId
          ? await updateProfitCentreAction(editingId, {
              parentId: formParentId || null,
              code: formCode.trim() || null,
              name: formName.trim(),
              gstin: formGstin.trim() || null,
              validFrom: formValidFrom || null,
              validTo: formValidTo || null,
              status: formStatus,
              budgetControlMode: nextBudgetControl,
              notes: formNotes || null,
            })
          : await createProfitCentreAction({
              parentId: formParentId || null,
              code: formCode.trim() || null,
              name: formName.trim(),
              gstin: formGstin.trim() || null,
              validFrom: formValidFrom || null,
              validTo: formValidTo || null,
              status: formStatus,
              budgetControlMode: nextBudgetControl,
              notes: formNotes || null,
            });
        if (!res.ok) {
          setFormError(res.error);
          return;
        }
      }
      toastManager.add({
        title: editingId ? "Updated successfully." : "Created successfully.",
        type: "success",
      });
      setEditOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const confirmArchiveOrDelete = async () => {
    if (!archiveTarget) return;
    setSaving(true);
    try {
      const res =
        dimension === "cost_centre"
          ? await deleteOrArchiveCostCentreAction(archiveTarget.id)
          : await deleteOrArchiveProfitCentreAction(archiveTarget.id);
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      toastManager.add({
        title:
          res.data.mode === "deleted"
            ? "Removed permanently."
            : "Marked closed so existing reports stay intact.",
        type: "success",
      });
      setArchiveTarget(null);
      setDetailRow(null);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAction = async (
    action: "block" | "close" | "activate" | "move",
    targetParentId?: string | null,
  ) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    if (dimension !== "cost_centre") return;
    const res = await bulkUpdateCostCentresAction({
      ids,
      action,
      targetParentId,
    });
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    toastManager.add({
      title: `Updated ${res.data.updated} cost centre(s).`,
      type: "success",
    });
    setSelectedIds(new Set());
    setMoveOpen(false);
    router.refresh();
  };

  const downloadTextFile = (
    filename: string,
    content: string,
    mime: string,
  ) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadTemplate = async () => {
    const res = await getCpcCsvTemplateAction(dimension);
    if (res.ok) {
      downloadTextFile(
        `${dimension}-template.csv`,
        res.data,
        "text/csv;charset=utf-8",
      );
    }
  };

  const handleExportCsv = async () => {
    const res = await exportCpcMastersAction(dimension);
    if (res.ok) {
      downloadTextFile(`${dimension}s.csv`, res.data, "text/csv;charset=utf-8");
    }
  };

  const handleDryRunCsv = async () => {
    const res = await dryRunImportCpcMastersAction(dimension, csvText);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setDryRun(res.data);
  };

  const handleCommitCsv = async () => {
    const res = await commitImportCpcMastersAction(dimension, csvText);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    toastManager.add({
      title: `Imported ${res.data.created} new and updated ${res.data.updated} existing.`,
      type: "success",
    });
    setImportOpen(false);
    setDryRun(null);
    setCsvText("");
    router.refresh();
  };

  const Icon = dimension === "cost_centre" ? BuildingIcon : StoreIcon;

  const gridColumns = React.useMemo<
    ColumnDef<DataGridFeatures, UnifiedRow, unknown>[]
  >(() => {
    const cols: ColumnDef<DataGridFeatures, UnifiedRow, unknown>[] = [];
    cols.push({
      id: "__row_number",
      accessorFn: (_row, idx) => idx + 1,
      header: () => (
        <span className="block w-full text-center text-xs text-muted-foreground/75">
          #
        </span>
      ),
      size: 44,
      minSize: 40,
      maxSize: 52,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      meta: {
        headerClassName: "w-11 text-center",
        cellClassName:
          "w-11 text-center text-xs text-muted-foreground/80 tabular-nums",
      },
      cell: ({ row, table }) => {
        const p = table.atoms.pagination?.get();
        const idx = (p?.pageIndex ?? 0) * (p?.pageSize ?? 0) + row.index + 1;
        return (
          <span className="block w-full text-center tabular-nums">{idx}</span>
        );
      },
    });
    if (dimension === "cost_centre" && canManage) {
      cols.push({
        id: "select",
        header: "",
        enableSorting: false,
        size: 40,
        cell: ({ row }) => (
          <div onClick={(e) => e.stopPropagation()}>
            <Checkbox
              aria-label={`Select ${row.original.name}`}
              checked={selectedIds.has(row.original.id)}
              onCheckedChange={(checked) =>
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (checked) next.add(row.original.id);
                  else next.delete(row.original.id);
                  return next;
                })
              }
            />
          </div>
        ),
      });
    }
    if (visibleCols.code) {
      cols.push({
        accessorKey: "code",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Code" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {row.original.code || "—"}
          </span>
        ),
      });
    }
    cols.push({
      accessorKey: "name",
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Name" />
      ),
      size: 240,
      cell: ({ row }) => {
        const hasChildren = (childMap.get(row.original.id) ?? []).length > 0;
        const isExpanded = expandedIds.has(row.original.id);
        return (
          <div
            className={`flex items-center gap-1.5 ${
              !search.trim() ? (DEPTH_PAD[row.original.depth] ?? "pl-0") : ""
            }`}
          >
            {hasChildren ? (
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                aria-label={isExpanded ? "Collapse" : "Expand"}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(row.original.id)) next.delete(row.original.id);
                    else next.add(row.original.id);
                    return next;
                  });
                }}
              >
                {isExpanded ? (
                  <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                ) : (
                  <ChevronRightIcon className="size-3.5" aria-hidden="true" />
                )}
              </Button>
            ) : (
              <Icon
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            )}
            <span className="font-medium text-foreground">
              {row.original.name}
            </span>
            {row.original.isSystem && <Badge variant="secondary">System</Badge>}
          </div>
        );
      },
    });
    if (dimension === "cost_centre" && visibleCols.type) {
      cols.push({
        accessorKey: "type",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Type" />
        ),
        cell: ({ row }) => (
          <span className="text-xs capitalize text-muted-foreground">
            {row.original.type ?? "—"}
          </span>
        ),
      });
    }
    if (visibleCols.owner) {
      cols.push({
        id: "owner",
        accessorFn: (row) => row.ownerUserName || "Unassigned",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Owner" />
        ),
        cell: ({ row }) => (
          <EntityCell
            name={row.original.ownerUserName}
            secondary={row.original.ownerUserEmail}
            fallback="Unassigned"
            showAvatar={Boolean(row.original.ownerUserName)}
          />
        ),
      });
    }
    if (dimension === "cost_centre" && visibleCols.profitCentre) {
      cols.push({
        accessorKey: "defaultProfitCentreName",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Profit centre" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.defaultProfitCentreName ?? "—"}
          </span>
        ),
      });
    }
    if (dimension === "profit_centre" && visibleCols.profitCentre) {
      cols.push({
        id: "linkedCostCentres",
        accessorFn: (row) => row.linkedCostCentreCount ?? 0,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Linked CCs" />
        ),
        meta: { headerClassName: "text-right tabular-nums" },
        cell: ({ row }) => (
          <div className="text-right text-xs text-muted-foreground tabular-nums">
            {row.original.isSystem
              ? "—"
              : String(row.original.linkedCostCentreCount ?? 0)}
          </div>
        ),
      });
    }
    if (visibleCols.mtd) {
      cols.push({
        id: "periodPerf",
        accessorFn: (row) =>
          dimension === "cost_centre"
            ? Number(row.periodExpense || 0)
            : Number(row.netMargin || 0),
        header: ({ column }) => (
          <DataGridColumnHeader
            column={column}
            title={dimension === "cost_centre" ? "Period spend" : "Net margin"}
          />
        ),
        meta: { headerClassName: "text-right tabular-nums" },
        cell: ({ row }) => (
          <div className="text-right font-medium tabular-nums">
            {dimension === "cost_centre"
              ? formatInr(row.original.periodExpense)
              : formatInr(row.original.netMargin)}
          </div>
        ),
      });
    }
    if (visibleCols.budgetUsed) {
      cols.push({
        accessorKey: "budgetUsedPct",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Budget used" />
        ),
        cell: ({ row }) =>
          row.original.budgetUsedPct !== null ? (
            <div className="flex items-center gap-2">
              <Progress
                value={Math.min(100, row.original.budgetUsedPct)}
                className="w-20"
              />
              <span className="text-xs text-muted-foreground tabular-nums">
                {row.original.budgetUsedPct}%
              </span>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">No budget</span>
          ),
      });
    }
    if (visibleCols.txns) {
      cols.push({
        accessorKey: "transactionCount",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Txns" />
        ),
        meta: { headerClassName: "text-right tabular-nums" },
        cell: ({ row }) => (
          <div className="text-right text-xs text-muted-foreground tabular-nums">
            {row.original.transactionCount}
          </div>
        ),
      });
    }
    if (visibleCols.status) {
      cols.push({
        accessorKey: "status",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => (
          <Badge variant={STATUS_BADGE[row.original.status]}>
            {row.original.status}
          </Badge>
        ),
      });
    }
    cols.push({
      id: "actions",
      header: "",
      enableSorting: false,
      size: 112,
      cell: ({ row }) => {
        const reportHref =
          dimension === "cost_centre"
            ? `/reports/cc-voucher-register?costCentreId=${row.original.id}`
            : `/reports/pc-breakup?profitCentreId=${row.original.id}`;
        return (
          <div
            className="flex items-center justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label={`View report for ${row.original.name}`}
              render={<Link href={reportHref} />}
            >
              <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
            </Button>
            {canManage && !row.original.isSystem && (
              <>
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label={`Edit ${row.original.name}`}
                  onClick={() => openEdit(row.original)}
                >
                  <EditIcon className="size-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label={`Archive or delete ${row.original.name}`}
                  onClick={async () => {
                    const res = await getCentreImpactPreviewAction(
                      dimension,
                      row.original.id,
                    );
                    if (res.ok) setImpact(res.data);
                    setArchiveTarget(row.original);
                  }}
                >
                  <TrashIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </>
            )}
          </div>
        );
      },
    });
    return cols;
  }, [
    dimension,
    canManage,
    visibleCols,
    selectedIds,
    childMap,
    expandedIds,
    search,
    Icon,
  ]);

  const centreTable = useTable({
    features: dataGridFeatures,
    data: orderedTreeRows,
    columns: gridColumns,
    getRowId: (row) => row.id,
  });

  const hasFilters =
    Boolean(search.trim()) ||
    statusFilter !== "all" ||
    typeFilter !== "all" ||
    categoryIdFilter !== "all";

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <SceneHeader
        variant="index"
        title={dimension === "cost_centre" ? "Cost centres" : "Profit centres"}
        description={
          dimension === "cost_centre"
            ? "Where did the money go? Track spending across departments, projects, or assets."
            : "Which part of the business makes money? Compare stores, branches, or product lines."
        }
        badge={
          <Link
            href="/reports/cost-profit-centres"
            className="inline-flex shrink-0 items-center transition-opacity hover:opacity-85"
          >
            <Badge variant="success-light">Reconciled to GL · ₹0.00 diff</Badge>
          </Link>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center gap-0.5 rounded-full bg-muted p-0.5"
              role="group"
              aria-label="Experience mode"
            >
              <Button
                type="button"
                size="sm"
                variant={!proMode ? "secondary" : "tertiary"}
                aria-pressed={!proMode}
                onClick={() => setProMode(false)}
                className="rounded-full whitespace-nowrap"
              >
                Standard
              </Button>
              <Button
                type="button"
                size="sm"
                variant={proMode ? "secondary" : "tertiary"}
                aria-pressed={proMode}
                onClick={() => setProMode(true)}
                className="rounded-full whitespace-nowrap"
              >
                Accountant
              </Button>
            </div>

            <Menu>
              <MenuTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="whitespace-nowrap shrink-0"
                  >
                    More actions
                    <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                }
              />
              <MenuPopup align="end" className="w-56">
                <MenuItem
                  onClick={() => router.push("/accounting/cost-centres/wizard")}
                >
                  <SettingsIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  Setup wizard
                </MenuItem>
                <MenuItem
                  onClick={() => router.push("/reports/cost-profit-centres")}
                >
                  <BarChart3Icon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  Financial reports
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  disabled={!canManage}
                  onClick={() => setExcelImportOpen(true)}
                >
                  <UploadIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  Import (.xlsx)
                </MenuItem>
                <MenuItem onClick={() => setImportOpen(true)}>
                  <FileTextIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  Import CSV / Tally XML
                </MenuItem>
                <MenuItem onClick={() => void handleDownloadTemplate()}>
                  <DownloadIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  Download template (.csv)
                </MenuItem>
                <MenuItem onClick={() => void handleExportCsv()}>
                  <DownloadIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  Export register (.csv)
                </MenuItem>
                {canManage && proMode && (
                  <>
                    <MenuSeparator />
                    <MenuItem onClick={() => void openAccessControl()}>
                      <SlidersIcon
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      Access control &amp; governance
                    </MenuItem>
                    {dimension === "cost_centre" &&
                      settings.trackCostCategories &&
                      !hideAdvanced && (
                        <MenuItem onClick={() => setNewCatOpen(true)}>
                          <PlusIcon
                            className="size-4 text-muted-foreground"
                            aria-hidden="true"
                          />
                          New cost category
                        </MenuItem>
                      )}
                  </>
                )}
              </MenuPopup>
            </Menu>

            {canManage && (
              <Button
                type="button"
                size="sm"
                variant="primary"
                className="shrink-0 whitespace-nowrap"
                onClick={() => openCreate("")}
              >
                <PlusIcon aria-hidden="true" />
                {dimension === "cost_centre"
                  ? "New cost centre"
                  : "New profit centre"}
              </Button>
            )}
          </div>
        }
      />

      <StatStrip
        aria-label={
          dimension === "cost_centre"
            ? "Cost centre summary metrics"
            : "Profit centre summary metrics"
        }
        columns={5}
        density="sm"
        variant="surface"
        items={[
          {
            id: "active-centres",
            label: "Active centres",
            dottedLabel: true,
            value: `${kpiSummary.activeCount} / ${kpiSummary.totalCount}`,
          },
          {
            id: "allocated-revenue",
            label: "Allocated revenue",
            dottedLabel: true,
            value: formatInr(kpiSummary.allocatedRevenue),
          },
          {
            id: "allocated-cost",
            label: "Allocated cost",
            dottedLabel: true,
            value: formatInr(kpiSummary.allocatedCost),
          },
          {
            id: "net-margin",
            label: "Net margin",
            dottedLabel: true,
            value: formatInr(kpiSummary.netMargin),
          },
          {
            id: "unallocated",
            label: "Unallocated",
            dottedLabel: true,
            value: unallocatedCount,
            ...(unallocatedCount > 0
              ? {
                  href: "/reports/cost-profit-centres?tab=audit",
                  sub: "Review audit",
                }
              : {
                  sub: "All mapped",
                }),
          },
        ]}
      />

      <Frame>
        <FramePanel>
          {(rows.length > 0 || hasFilters) && (
            <FrameHeader className="px-0 pt-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex items-center gap-0.5 rounded-full bg-muted p-0.5"
                    role="group"
                    aria-label="Filter by status"
                  >
                    {(
                      [
                        ["all", "All"],
                        ["active", "Active"],
                        ["blocked", "Locked"],
                        ["closed", "Archived"],
                      ] as const
                    ).map(([val, label]) => (
                      <Button
                        key={val}
                        type="button"
                        size="sm"
                        variant={
                          statusFilter === val ? "secondary" : "tertiary"
                        }
                        aria-pressed={statusFilter === val}
                        onClick={() => setStatusFilter(val)}
                        className="rounded-full"
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                  <div className="relative w-60">
                    <SearchIcon
                      className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name or code…"
                      className="pl-8"
                    />
                  </div>
                  {dimension === "cost_centre" && (
                    <Select
                      value={typeFilter}
                      onValueChange={(v) => setTypeFilter(v ?? "all")}
                    >
                      <SelectTrigger size="sm" className="w-36">
                        <SelectValue placeholder="Type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All types</SelectItem>
                        <SelectItem value="production">Production</SelectItem>
                        <SelectItem value="service">Service</SelectItem>
                        <SelectItem value="administration">
                          Administration
                        </SelectItem>
                        <SelectItem value="selling">Selling</SelectItem>
                        <SelectItem value="project">Project</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  {dimension === "cost_centre" &&
                    proMode &&
                    settings.trackCostCategories &&
                    !hideAdvanced && (
                      <Select
                        value={categoryIdFilter}
                        onValueChange={(v) => setCategoryIdFilter(v ?? "all")}
                      >
                        <SelectTrigger size="sm" className="w-44">
                          <SelectValue placeholder="Category" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All categories</SelectItem>
                          {categories.map((cat) => (
                            <SelectItem key={cat.id} value={cat.id}>
                              {cat.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={() =>
                      setExpandedIds(new Set(rows.map((r) => r.id)))
                    }
                  >
                    Expand all
                  </Button>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={() => setExpandedIds(new Set())}
                  >
                    Collapse all
                  </Button>
                  <Popover>
                    <PopoverTrigger
                      render={
                        <Button type="button" variant="secondary" size="sm" />
                      }
                    >
                      <SlidersIcon className="size-3.5" aria-hidden="true" />
                      Columns
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-48 p-2">
                      <div className="flex flex-col gap-1.5 text-sm">
                        {(
                          [
                            ["code", "Code"],
                            ...(dimension === "cost_centre"
                              ? ([
                                  ["type", "Type"],
                                  ["profitCentre", "Profit centre"],
                                ] as Array<[ColumnKey, string]>)
                              : []),
                            ["owner", "Owner"],
                            [
                              "mtd",
                              dimension === "cost_centre"
                                ? "Period spend"
                                : "Net margin",
                            ],
                            ["budgetUsed", "Budget used"],
                            ["txns", "Txns"],
                            ["status", "Status"],
                          ] as Array<[ColumnKey, string]>
                        ).map(([key, label]) => (
                          <label
                            key={key}
                            className="flex cursor-pointer items-center gap-2 px-1 py-0.5"
                          >
                            <Checkbox
                              checked={visibleCols[key]}
                              onCheckedChange={() => toggleCol(key)}
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              {selectedIds.size > 0 &&
                dimension === "cost_centre" &&
                canManage && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-control border border-border bg-muted/40 px-3 py-2 text-sm">
                    <span className="font-medium">
                      {selectedIds.size} selected
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => handleBulkAction("block")}
                    >
                      Block
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => handleBulkAction("close")}
                    >
                      Close
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setMoveOpen(true)}
                    >
                      Move under parent…
                    </Button>
                  </div>
                )}
            </FrameHeader>
          )}

          {rows.length === 0 && !hasFilters ? (
            <Empty className="py-12">
              <EmptyHeader>
                <Illustration
                  name="accounting-cost-centres-empty"
                  size="md"
                  fallback={
                    <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      {dimension === "cost_centre" ? (
                        <BuildingIcon className="size-5" aria-hidden="true" />
                      ) : (
                        <StoreIcon className="size-5" aria-hidden="true" />
                      )}
                    </div>
                  }
                />
                <EmptyTitle>
                  Set up your{" "}
                  {dimension === "cost_centre"
                    ? "cost centres"
                    : "profit centres"}
                </EmptyTitle>
                <EmptyDescription>
                  {dimension === "cost_centre"
                    ? "Track where money goes across departments, branches, or projects—start from an industry template or add your first centre manually."
                    : "Compare business verticals, branches, or sales channels—start from an industry template or add your first profit centre manually."}
                </EmptyDescription>
              </EmptyHeader>
              <div className="flex flex-col items-center gap-3">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {canManage && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => openCreate("")}
                    >
                      <PlusIcon aria-hidden="true" />
                      Create{" "}
                      {dimension === "cost_centre"
                        ? "cost centre"
                        : "profit centre"}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    render={<Link href="/accounting/cost-centres/wizard" />}
                  >
                    Run 3-step setup wizard
                  </Button>
                </div>
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => setExcelImportOpen(true)}
                  >
                    or import from Excel (.xlsx)
                  </Button>
                )}
              </div>
            </Empty>
          ) : orderedTreeRows.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <Illustration name="system-search-empty" size="sm" />
                <EmptyTitle>No matching centres</EmptyTitle>
                <EmptyDescription>
                  Try adjusting your search or status filter to view all{" "}
                  {dimension === "cost_centre"
                    ? "cost centres"
                    : "profit centres"}
                  .
                </EmptyDescription>
              </EmptyHeader>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setTypeFilter("all");
                  setCategoryIdFilter("all");
                }}
              >
                Clear filters
              </Button>
            </Empty>
          ) : (
            <DataGrid
              table={centreTable}
              recordCount={orderedTreeRows.length}
              onRowClick={(row) => openDetail(row)}
              emptyMessage="No matching centres."
              tableLayout={{
                ...RECORD_TABLE_LAYOUT,
                columnsResizable: true,
                columnsVisibility: false,
              }}
            >
              <DataGridContainer>
                <DataGridScrollArea>
                  <DataGridTable />
                </DataGridScrollArea>
              </DataGridContainer>
            </DataGrid>
          )}
        </FramePanel>
      </Frame>

      <UniversalImportDialog
        hideTrigger
        open={excelImportOpen}
        onOpenChange={setExcelImportOpen}
        disabled={!canManage}
        entityType={
          dimension === "cost_centre" ? "cost_centres" : "profit_centres"
        }
        onSuccess={() => router.refresh()}
      />

      {/* Detail Sheet */}
      <Sheet
        open={Boolean(detailRow)}
        onOpenChange={(open) => !open && setDetailRow(null)}
      >
        <SheetContent side="right" className="w-full sm:max-w-md">
          {detailRow && (
            <>
              <SheetHeader>
                <div className="flex items-center justify-between gap-2">
                  <SheetTitle>{detailRow.name}</SheetTitle>
                  <Badge variant={STATUS_BADGE[detailRow.status]}>
                    {detailRow.status}
                  </Badge>
                </div>
                <SheetDescription>{detailRow.fullPathLabel}</SheetDescription>
              </SheetHeader>

              <SheetPanel className="flex flex-col gap-5">
                <div className="grid grid-cols-2 gap-3 rounded-md bg-muted/40 p-3 text-sm">
                  <div>
                    <span className="text-xs text-muted-foreground">Code</span>
                    <div className="font-medium tabular-nums">
                      {detailRow.code}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">
                      Month-to-date actual
                    </span>
                    <div className="font-medium tabular-nums">
                      {formatInr(detailRow.mtdActual)}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">Owner</span>
                    <div className="mt-0.5">
                      <EntityCell
                        name={detailRow.ownerUserName}
                        secondary={detailRow.ownerUserEmail}
                        fallback="Unassigned"
                        showAvatar={Boolean(detailRow.ownerUserName)}
                      />
                    </div>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">
                      Transactions
                    </span>
                    <div className="font-medium tabular-nums">
                      {detailRow.transactionCount}
                    </div>
                  </div>
                  {dimension === "cost_centre" ? (
                    <>
                      <div>
                        <span className="text-xs text-muted-foreground">
                          Type
                        </span>
                        <div className="capitalize font-medium">
                          {detailRow.type}
                        </div>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground">
                          Default profit centre
                        </span>
                        <div className="font-medium">
                          {detailRow.defaultProfitCentreName ?? "None"}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div>
                      <span className="text-xs text-muted-foreground">
                        Linked cost centres
                      </span>
                      <div className="font-medium tabular-nums">
                        {detailRow.linkedCostCentreCount}
                      </div>
                    </div>
                  )}
                </div>

                {impact && (
                  <div className="rounded-md bg-muted/40 p-3 text-xs text-muted-foreground">
                    <div className="font-medium text-foreground mb-1">
                      Posting impact
                    </div>
                    <p>{impact.summary}</p>
                  </div>
                )}

                {whereUsed && (
                  <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-3 text-xs text-muted-foreground">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground">
                        Where-Used Inspector
                      </span>
                      <Badge
                        variant={
                          whereUsed.canHardDelete
                            ? "secondary"
                            : "warning-light"
                        }
                      >
                        {whereUsed.canHardDelete
                          ? "Safe to delete"
                          : "Locked — Use Archive/Lock"}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-1 tabular-nums">
                      <span>Vouchers: {whereUsed.vouchersCount}</span>
                      <span>Open POs: {whereUsed.openPoCount}</span>
                      <span>Budgets: {whereUsed.budgetsCount}</span>
                      <span>Stock items: {whereUsed.stockItemsCount}</span>
                      <span>Ledgers: {whereUsed.ledgersCount}</span>
                      <span>Rules: {whereUsed.derivationRulesCount}</span>
                    </div>
                    {whereUsed.linkedVouchers.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        <span className="text-muted-foreground">
                          Recent vouchers:
                        </span>
                        {whereUsed.linkedVouchers.slice(0, 4).map((v, idx) => (
                          <Badge
                            key={`${v.voucherNumber}-${idx}`}
                            variant="secondary"
                          >
                            {v.voucherNumber}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {whereUsed.linkedLedgers.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-muted-foreground">Ledgers:</span>
                        {whereUsed.linkedLedgers.slice(0, 4).map((l) => (
                          <Badge key={l} variant="secondary">
                            {l}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {whereUsed.linkedStockItems.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-muted-foreground">
                          Stock items:
                        </span>
                        {whereUsed.linkedStockItems.slice(0, 4).map((s) => (
                          <Badge key={s} variant="secondary">
                            {s}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {whereUsed.linkedRules.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-muted-foreground">Rules:</span>
                        {whereUsed.linkedRules.slice(0, 4).map((r) => (
                          <Badge key={r} variant="secondary">
                            {r}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {auditEntries.length > 0 && (
                  <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-3 text-xs">
                    <div className="font-medium text-foreground">
                      Master Audit Change Log
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {auditEntries.slice(0, 8).map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-col gap-0.5 text-muted-foreground"
                        >
                          <div className="flex items-center justify-between gap-2 text-foreground">
                            <span className="font-medium capitalize">
                              {entry.field_name.replace(/_/g, " ")}
                            </span>
                            <span className="tabular-nums text-xs text-muted-foreground">
                              {entry.effective_date ??
                                entry.changed_at.slice(0, 10)}
                            </span>
                          </div>
                          <div>
                            {entry.old_display_value} →{" "}
                            {entry.new_display_value} · By{" "}
                            {entry.changed_by_name}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {proMode && canManage && !detailRow.isSystem && (
                  <div className="rounded-md bg-muted/40 p-3 text-xs">
                    <div className="font-medium text-foreground mb-2">
                      Granular Posting Lock Controls
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          const r = await updateCentreGovernanceAction(
                            dimension,
                            detailRow.id,
                            { lockActualPrimaryCosts: true },
                          );
                          if (r.ok) {
                            toastManager.add({
                              title: "Primary costs locked",
                              type: "success",
                            });
                            void openDetail(detailRow);
                          }
                        }}
                      >
                        Lock primary costs
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          const r = await updateCentreGovernanceAction(
                            dimension,
                            detailRow.id,
                            { lockActualRevenues: true },
                          );
                          if (r.ok) {
                            toastManager.add({
                              title: "Revenues locked",
                              type: "success",
                            });
                            void openDetail(detailRow);
                          }
                        }}
                      >
                        Lock revenues
                      </Button>
                    </div>
                  </div>
                )}

                <Separator />

                <div className="flex flex-col gap-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    Activity &amp; Governance Timeline
                  </div>
                  <CpcTimelineFeed
                    events={timelineEvents}
                    loading={timelineLoading}
                    error={timelineError}
                    onRetry={() =>
                      void loadDetailTimeline(detailRow.id, timelineCategory)
                    }
                    category={timelineCategory}
                    onCategoryChange={(nextCat) => {
                      setTimelineCategory(nextCat);
                      void loadDetailTimeline(detailRow.id, nextCat);
                    }}
                    emptyTitle="No activity recorded yet"
                    emptyDescription="Vouchers, governance updates, budgets, and learned rules for this centre appear here."
                  />
                </div>

                {detailRow.notes && (
                  <div className="text-sm">
                    <span className="text-xs text-muted-foreground">Notes</span>
                    <p className="mt-0.5 text-foreground">{detailRow.notes}</p>
                  </div>
                )}
              </SheetPanel>

              <SheetFooter>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => router.push("/reports/cost-profit-centres")}
                >
                  <BarChart3Icon className="size-3.5" aria-hidden="true" />
                  View report
                </Button>
                {canManage && !detailRow.isSystem && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openEdit(detailRow)}
                    >
                      Edit
                    </Button>
                    {detailRow.depth < 6 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => openCreate(detailRow.id)}
                      >
                        Add child
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setArchiveTarget(detailRow)}
                    >
                      {impact?.canHardDelete ? "Delete" : "Close / Archive"}
                    </Button>
                  </>
                )}
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Create / Edit Sheet */}
      <Sheet open={editOpen} onOpenChange={setEditOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>
              {editingId
                ? `Edit ${dimension === "cost_centre" ? "cost centre" : "profit centre"}`
                : `New ${dimension === "cost_centre" ? "cost centre" : "profit centre"}`}
            </SheetTitle>
            <SheetDescription>
              Configure identity, hierarchy placement, validity dates, and
              budget behaviour.
            </SheetDescription>
          </SheetHeader>
          <form
            onSubmit={handleSaveForm}
            className="flex min-h-0 flex-1 flex-col"
          >
            <SheetPanel className="flex flex-col gap-5">
              {/* Section 1: Identity */}
              <div className="flex flex-col gap-3">
                <div className="text-xs font-medium text-muted-foreground">
                  Identity
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="cpc-form-name">Name</Label>
                  <Input
                    id="cpc-form-name"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder={
                      dimension === "cost_centre"
                        ? "e.g. Warehouse Operations"
                        : "e.g. Bengaluru Retail Branch"
                    }
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="cpc-form-code">Code</Label>
                      <Button
                        type="button"
                        variant="tertiary"
                        size="sm"
                        disabled={!formName.trim()}
                        onClick={() => setFormCode(generateCleanCode(formName))}
                      >
                        Auto-generate
                      </Button>
                    </div>
                    <Input
                      id="cpc-form-code"
                      value={formCode}
                      onChange={(e) => setFormCode(e.target.value)}
                      placeholder="Auto-suggested"
                    />
                  </div>
                  {dimension === "cost_centre" ? (
                    <div className="flex flex-col gap-1.5">
                      <Label>Type</Label>
                      <Select
                        value={formType}
                        onValueChange={(v) =>
                          setFormType((v as CostCentreType) ?? "other")
                        }
                      >
                        <SelectTrigger size="sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="production">Production</SelectItem>
                          <SelectItem value="service">Service</SelectItem>
                          <SelectItem value="administration">
                            Administration
                          </SelectItem>
                          <SelectItem value="selling">Selling</SelectItem>
                          <SelectItem value="project">Project</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="cpc-form-gstin">Branch GSTIN</Label>
                      <Input
                        id="cpc-form-gstin"
                        value={formGstin}
                        onChange={(e) =>
                          setFormGstin(e.target.value.toUpperCase())
                        }
                        placeholder="15-char GSTIN"
                      />
                    </div>
                  )}
                </div>
              </div>

              <Separator />

              {/* Section 2: Hierarchy & Linkage */}
              <div className="flex flex-col gap-3">
                <div className="text-xs font-medium text-muted-foreground">
                  Hierarchy &amp; linkage
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Parent</Label>
                  <HierarchicalCombobox
                    clearable
                    options={buildHierarchicalOptions(
                      rows
                        .filter(
                          (r) =>
                            !r.isSystem && r.id !== editingId && r.depth < 6,
                        )
                        .map((r) => ({
                          id: r.id,
                          name: r.name,
                          parentId: r.parentId,
                          code: r.code,
                          fullPath: r.fullPathLabel,
                        })),
                    )}
                    placeholder="Top level"
                    searchPlaceholder="Search parent centre…"
                    showPathInTrigger
                    size="sm"
                    value={formParentId || null}
                    fallbackLabel={
                      rows.find((r) => r.id === formParentId)?.name ??
                      (formParentId ? "Inactive parent centre" : null)
                    }
                    onValueChange={(nextId) => setFormParentId(nextId ?? "")}
                  />
                </div>

                {dimension === "cost_centre" && (
                  <div className="flex flex-col gap-1.5">
                    <Label>Default profit centre</Label>
                    <ProfitCentrePicker
                      profitCentres={profitCentres}
                      value={formPcId}
                      onChange={(id) => setFormPcId(id)}
                    />
                  </div>
                )}
              </div>

              <Separator />

              {/* Section 3: Validity & Status */}
              <div className="flex flex-col gap-3">
                <div className="text-xs font-medium text-muted-foreground">
                  Validity &amp; status
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cpc-valid-from">Valid from</Label>
                    <DateField
                      id="cpc-valid-from"
                      value={formValidFrom}
                      onChange={setFormValidFrom}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cpc-valid-to">Valid to</Label>
                    <DateField
                      id="cpc-valid-to"
                      value={formValidTo}
                      onChange={setFormValidTo}
                    />
                  </div>
                </div>
                {validDateRangeError && (
                  <p role="alert" className="text-xs text-destructive">
                    {validDateRangeError}
                  </p>
                )}

                <div className="flex flex-col gap-1.5">
                  <Label>Status</Label>
                  <Select
                    value={formStatus}
                    onValueChange={(v) =>
                      setFormStatus((v as CentreStatus) ?? "active")
                    }
                  >
                    <SelectTrigger size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="blocked">
                        Blocked (reporting only, no new postings)
                      </SelectItem>
                      <SelectItem value="closed">Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Separator />

              {/* Section 4: Budget & Notes */}
              <div className="flex flex-col gap-3">
                <div className="text-xs font-medium text-muted-foreground">
                  Budget &amp; notes
                </div>
                {dimension === "cost_centre" && (
                  <div className="flex flex-col gap-1.5">
                    <Label>Budget control</Label>
                    <Select
                      value={formBudgetControl}
                      onValueChange={(v) =>
                        setFormBudgetControl(v ?? "inherit")
                      }
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inherit">
                          Inherit company default
                        </SelectItem>
                        <SelectItem value="warn">
                          Warn when over budget
                        </SelectItem>
                        <SelectItem value="block">
                          Block posting when over budget
                        </SelectItem>
                        <SelectItem value="off">Off (tracking only)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="cpc-notes">Notes</Label>
                  <Textarea
                    id="cpc-notes"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Department scope, cost owner instructions, or budget notes"
                    rows={2}
                  />
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-xs text-destructive">
                  {formError}
                </p>
              )}
            </SheetPanel>

            <SheetFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving || Boolean(validDateRangeError)}
                loading={saving}
              >
                Save
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* Archive / Delete confirmation */}
      <AlertDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => !open && setArchiveTarget(null)}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {impact?.canHardDelete
                ? `Delete "${archiveTarget?.name}"?`
                : `Close "${archiveTarget?.name}"?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {impact?.summary ?? "Checking usage…"}
              {impact && !impact.canHardDelete
                ? " Because entries or budgets reference this centre, it will be marked Closed and excluded from new postings while keeping historical reports intact."
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={
                <Button type="button" variant="secondary" disabled={saving} />
              }
            >
              Cancel
            </AlertDialogClose>
            <Button
              type="button"
              variant="primary"
              tone="critical"
              disabled={saving}
              onClick={confirmArchiveOrDelete}
            >
              {saving
                ? "Processing…"
                : impact?.canHardDelete
                  ? "Delete"
                  : "Close centre"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      {/* Bulk move dialog */}
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogPopup className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Move selected cost centres</DialogTitle>
            <DialogDescription>
              Choose the new parent node (depth and cycle rules are validated).
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Select
              value={moveTargetParentId || "__none__"}
              onValueChange={(v) =>
                setMoveTargetParentId(v === "__none__" ? "" : (v ?? ""))
              }
            >
              <SelectTrigger size="sm">
                <SelectValue placeholder="Top level" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Top level</SelectItem>
                {rows
                  .filter((r) => !selectedIds.has(r.id) && r.depth < 6)
                  .map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.fullPathLabel}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </DialogPanel>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setMoveOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() =>
                handleBulkAction("move", moveTargetParentId || null)
              }
            >
              Move
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Import / Export Dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogPopup className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Import & export masters</DialogTitle>
            <DialogDescription>
              Download a template, dry-run validate CSV/Excel rows, or import
              Tally XML cost categories &amp; hierarchy.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Tabs defaultValue="csv">
              <TabsList>
                <TabsTrigger value="csv">CSV / Excel</TabsTrigger>
                {dimension === "cost_centre" && (
                  <TabsTrigger value="tally">Tally XML</TabsTrigger>
                )}
              </TabsList>
              <TabsContent value="csv" className="mt-3 flex flex-col gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleDownloadTemplate}
                  >
                    <DownloadIcon className="size-3.5" aria-hidden="true" />
                    Download template
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleExportCsv}
                  >
                    <DownloadIcon className="size-3.5" aria-hidden="true" />
                    Export existing CSV
                  </Button>
                </div>
                <Textarea
                  value={csvText}
                  onChange={(e) => {
                    setCsvText(e.target.value);
                    setDryRun(null);
                  }}
                  placeholder="Paste CSV rows here…"
                  rows={6}
                />
                {dryRun && (
                  <div className="rounded-control border border-border p-3 text-xs">
                    <div>
                      Checked {dryRun.totalRows} row(s):{" "}
                      <strong>{dryRun.validCount}</strong> valid,{" "}
                      <strong>{dryRun.errorCount}</strong> error(s).
                    </div>
                    {dryRun.errors.length > 0 && (
                      <div className="mt-2 flex flex-col gap-1">
                        {dryRun.errors.slice(0, 5).map((err) => (
                          <div
                            key={`${err.rowNumber}-${err.code}`}
                            className="text-destructive"
                          >
                            Row {err.rowNumber}: {err.error}
                          </div>
                        ))}
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            downloadTextFile(
                              "import-errors.csv",
                              dryRun.errorReportCsv,
                              "text/csv;charset=utf-8",
                            )
                          }
                        >
                          Download error report CSV
                        </Button>
                      </div>
                    )}
                  </div>
                )}
                <div className="flex justify-end gap-2 border-t border-border pt-3">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!csvText.trim()}
                    onClick={handleDryRunCsv}
                  >
                    Validate (Dry run)
                  </Button>
                  <Button
                    type="button"
                    disabled={!dryRun || dryRun.errorCount > 0 || !canManage}
                    onClick={handleCommitCsv}
                  >
                    Import rows
                  </Button>
                </div>
              </TabsContent>

              {dimension === "cost_centre" && (
                <TabsContent value="tally" className="mt-3 flex flex-col gap-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="self-start"
                    onClick={async () => {
                      const res = await exportTallyCostCentresXmlAction();
                      if (res.ok) {
                        downloadTextFile(
                          "tally-cost-centres.xml",
                          res.data,
                          "application/xml",
                        );
                      }
                    }}
                  >
                    <DownloadIcon className="size-3.5" aria-hidden="true" />
                    Export Tally XML
                  </Button>
                  <Textarea
                    value={xmlText}
                    onChange={(e) => setXmlText(e.target.value)}
                    placeholder="Paste Tally XML containing COSTCATEGORY / COSTCENTRE nodes…"
                    rows={6}
                  />
                  <div className="flex justify-end gap-2 border-t border-border pt-3">
                    <Button
                      type="button"
                      disabled={!xmlText.trim() || !canManage}
                      onClick={async () => {
                        const res =
                          await importTallyCostCentresXmlAction(xmlText);
                        if (!res.ok) {
                          toastManager.add({ title: res.error, type: "error" });
                          return;
                        }
                        toastManager.add({
                          title: `Imported ${res.data.categoriesCreated} categories & ${res.data.costCentresCreated} cost centres.`,
                          type: "success",
                        });
                        setImportOpen(false);
                        setXmlText("");
                        router.refresh();
                      }}
                    >
                      Import Tally XML
                    </Button>
                  </div>
                </TabsContent>
              )}
            </Tabs>
          </DialogPanel>
        </DialogPopup>
      </Dialog>

      {/* New Cost Category Dialog */}
      <Dialog open={newCatOpen} onOpenChange={setNewCatOpen}>
        <DialogPopup className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New cost category</DialogTitle>
            <DialogDescription>
              Add a parallel dimension (for example Project or Vehicle).
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cat-code">Code</Label>
                <Input
                  id="cat-code"
                  value={newCatCode}
                  onChange={(e) => setNewCatCode(e.target.value)}
                  placeholder="PROJECT"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cat-name">Name</Label>
                <Input
                  id="cat-name"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Project / Job"
                />
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setNewCatOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                const res = await createCostCategoryAction({
                  code: newCatCode,
                  name: newCatName,
                });
                if (!res.ok) {
                  toastManager.add({ title: res.error, type: "error" });
                  return;
                }
                toastManager.add({
                  title: `Category "${res.data.name}" created.`,
                  type: "success",
                });
                setNewCatOpen(false);
                setNewCatCode("");
                setNewCatName("");
                router.refresh();
              }}
            >
              Create
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Centre-Owner / User Access Control Dialog */}
      <Dialog open={accessOpen} onOpenChange={setAccessOpen}>
        <DialogPopup className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Centre access control</DialogTitle>
            <DialogDescription>
              Restrict which cost or profit centres a team member can view in
              reports or select on transactions. Leave unchecked to allow all
              centres.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label>Team member</Label>
                <Select
                  value={accessUserId}
                  onValueChange={(v) => {
                    const uid = v ?? "";
                    setAccessUserId(uid);
                    if (uid) void loadAccessForUser(uid);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose user" />
                  </SelectTrigger>
                  <SelectContent>
                    {accessMembers.map((m) => (
                      <SelectItem key={m.userId} value={m.userId}>
                        {m.name} ({m.role})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="max-h-72 overflow-y-auto">
                <RecordDataGrid
                  data={[
                    ...costCentres.map((c) => ({
                      dim: "cost_centre" as const,
                      id: c.id,
                      name: c.name,
                    })),
                    ...profitCentres
                      .filter((p) => !p.isSystem)
                      .map((p) => ({
                        dim: "profit_centre" as const,
                        id: p.id,
                        name: p.name,
                      })),
                  ]}
                  getRowId={(c) => `${c.dim}:${c.id}`}
                  emptyMessage="No centres available for permission assignment."
                  columns={
                    [
                      {
                        id: "name",
                        accessorFn: (c) => c.name,
                        header: "Centre",
                        meta: { cellClassName: "text-sm" },
                        cell: ({ row }) => row.original.name,
                      },
                      {
                        id: "dimension",
                        accessorFn: (c) => c.dim,
                        header: "Dimension",
                        meta: {
                          cellClassName: "text-xs text-muted-foreground",
                        },
                        cell: ({ row }) =>
                          row.original.dim === "cost_centre"
                            ? "Cost centre"
                            : "Profit centre",
                      },
                      {
                        id: "canView",
                        header: "View",
                        enableSorting: false,
                        meta: {
                          headerClassName: "text-center",
                          cellClassName: "text-center",
                        },
                        cell: ({ row }) => {
                          const key = `${row.original.dim}:${row.original.id}`;
                          const cur = accessMap[key] ?? {
                            canView: false,
                            canPost: false,
                          };
                          return (
                            <Checkbox
                              checked={cur.canView}
                              onCheckedChange={(chk) =>
                                setAccessMap((prev) => ({
                                  ...prev,
                                  [key]: { ...cur, canView: Boolean(chk) },
                                }))
                              }
                            />
                          );
                        },
                      },
                      {
                        id: "canPost",
                        header: "Post",
                        enableSorting: false,
                        meta: {
                          headerClassName: "text-center",
                          cellClassName: "text-center",
                        },
                        cell: ({ row }) => {
                          const key = `${row.original.dim}:${row.original.id}`;
                          const cur = accessMap[key] ?? {
                            canView: false,
                            canPost: false,
                          };
                          return (
                            <Checkbox
                              checked={cur.canPost}
                              onCheckedChange={(chk) =>
                                setAccessMap((prev) => ({
                                  ...prev,
                                  [key]: {
                                    canView: cur.canView || Boolean(chk),
                                    canPost: Boolean(chk),
                                  },
                                }))
                              }
                            />
                          );
                        },
                      },
                    ] satisfies DataGridColumnDef<{
                      dim: "cost_centre" | "profit_centre";
                      id: string;
                      name: string;
                    }>[]
                  }
                />
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setAccessOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={accessSaving || !accessUserId}
              onClick={async () => {
                setAccessSaving(true);
                const entries = Object.entries(accessMap)
                  .filter(([, val]) => val.canView || val.canPost)
                  .map(([key, val]) => {
                    const [dim, cid] = key.split(":");
                    return {
                      dimension: dim as "cost_centre" | "profit_centre",
                      centreId: cid!,
                      canView: val.canView,
                      canPost: val.canPost,
                    };
                  });
                const res = await setUserAnalysisAccessAction({
                  targetUserId: accessUserId,
                  entries,
                });
                setAccessSaving(false);
                if (!res.ok) {
                  toastManager.add({ title: res.error, type: "error" });
                  return;
                }
                toastManager.add({
                  title: "Centre access permissions saved.",
                  type: "success",
                });
                setAccessOpen(false);
              }}
            >
              Save access
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </main>
  );
}
