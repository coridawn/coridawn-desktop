"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@coridawn/ui/components/ui/field";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  HierarchicalCombobox,
  type HierarchicalLeafContext,
  type HierarchicalLeafLayout,
  type HierarchicalOption,
} from "@coridawn/ui/components/ui/hierarchical-combobox";
import {
  BuildingIcon,
  FileTextIcon,
  ListTreeIcon,
  RefreshCwIcon,
  SlidersIcon,
  TagIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
  type SelectDotTone,
  type SelectIconMode,
} from "@coridawn/ui/components/ui/select";
import { Separator } from "@coridawn/ui/components/ui/separator";
import { Switch } from "@coridawn/ui/components/ui/switch";
import type {
  ControlSize,
  ControlVariant,
} from "@coridawn/ui/lib/control-styles";
import { STOCK_GROUP_TREE } from "./sections/workbench-data";

type DatasetKey = "categories" | "coa" | "stock" | "empty";

const SHOPIFY_CATEGORY_TREE: HierarchicalOption[] = [
  {
    id: "cat-furniture",
    label: "Furniture",
    keywords: ["home", "living"],
    children: [
      {
        id: "cat-benches",
        label: "Benches",
        children: [
          {
            id: "cat-kitchen-benches",
            label: "Kitchen & Dining Benches",
            children: [
              {
                id: "cat-solid-wood-dining-bench",
                label: "Solid Wood Dining Bench",
              },
              {
                id: "cat-upholstered-dining-bench",
                label: "Upholstered Dining Bench",
              },
            ],
          },
          {
            id: "cat-storage-benches",
            label: "Storage & Entryway Benches",
            children: [
              {
                id: "cat-shoe-rack-bench",
                label: "Shoe Rack Entryway Bench",
              },
              {
                id: "cat-mudroom-bench",
                label: "Mudroom Storage Bench",
              },
            ],
          },
          {
            id: "cat-vanity-benches",
            label: "Vanity Benches",
          },
          {
            id: "cat-bedroom-benches",
            label: "Bedroom Benches",
          },
        ],
      },
      {
        id: "cat-chair",
        label: "Chair",
      },
      {
        id: "cat-tables",
        label: "Tables",
        children: [
          { id: "cat-coffee-table", label: "Coffee Table" },
          { id: "cat-dining-table", label: "Dining Table" },
          { id: "cat-side-table", label: "Side Table" },
        ],
      },
    ],
  },
  {
    id: "cat-lighting",
    label: "Lighting",
    children: [
      { id: "cat-floor-lamp", label: "Floor Lamp" },
      { id: "cat-table-lamp", label: "Table Lamp" },
      { id: "cat-pendant-light", label: "Pendant Light" },
    ],
  },
  {
    id: "cat-decor",
    label: "Home Decor",
    children: [
      { id: "cat-wall-mirror", label: "Wall Mirror" },
      { id: "cat-ceramic-vase", label: "Ceramic Vase" },
    ],
  },
];

const COA_TREE: HierarchicalOption[] = [
  {
    id: "coa-assets",
    label: "Assets",
    description: "Balance sheet debit groups",
    keywords: ["1000", "asset"],
    icon: <BuildingIcon className="size-4 shrink-0 text-muted-foreground" />,
    children: [
      {
        id: "coa-current-assets",
        label: "Current Assets",
        description: "Cash, bank, and receivables",
        keywords: ["1100"],
        children: [
          {
            id: "coa-bank-accounts",
            label: "Bank Accounts",
            description: "Operating & OD accounts",
            keywords: ["1110", "bank"],
            children: [
              {
                id: "coa-hdfc-current",
                label: "HDFC Bank — Current A/c (4821)",
                description: "Primary operating account",
                keywords: ["1111", "hdfc", "ifsc"],
                icon: (
                  <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                ),
              },
              {
                id: "coa-icici-od",
                label: "ICICI Bank — Overdraft A/c",
                description: "Working capital facility",
                keywords: ["1112", "icici", "od"],
                icon: (
                  <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                ),
              },
            ],
          },
          {
            id: "coa-sundry-debtors",
            label: "Sundry Debtors",
            description: "Trade receivables (B2B & retail)",
            keywords: ["1120", "ar", "customers"],
          },
        ],
      },
      {
        id: "coa-fixed-assets",
        label: "Fixed Assets",
        description: "Plant, machinery & office equipment",
        keywords: ["1200", "capex"],
      },
    ],
  },
  {
    id: "coa-liabilities",
    label: "Liabilities",
    description: "Payables, loans, and statutory duties",
    keywords: ["2000", "liability"],
    icon: <TagIcon className="size-4 shrink-0 text-muted-foreground" />,
    children: [
      {
        id: "coa-duties-taxes",
        label: "Duties & Taxes",
        description: "GST, TDS, and TCS ledgers",
        keywords: ["2100", "tax", "gst"],
        children: [
          {
            id: "coa-output-cgst",
            label: "Output CGST @ 9%",
            keywords: ["2101", "cgst"],
          },
          {
            id: "coa-output-sgst",
            label: "Output SGST @ 9%",
            keywords: ["2102", "sgst"],
          },
          {
            id: "coa-suspense-locked",
            label: "Legacy GST Suspense (Locked)",
            description: "Disabled node example",
            disabled: true,
          },
        ],
      },
      {
        id: "coa-sundry-creditors",
        label: "Sundry Creditors",
        description: "Vendor payables",
        keywords: ["2200", "ap", "suppliers"],
      },
    ],
  },
  {
    id: "coa-expenses",
    label: "Indirect Expenses",
    description: "Overheads, rent, and utilities",
    keywords: ["5000", "opex"],
    children: [
      {
        id: "coa-rent",
        label: "Warehouse & Office Rent",
        keywords: ["5101", "lease"],
      },
      {
        id: "coa-freight",
        label: "Freight & Forwarding",
        keywords: ["5102", "logistics"],
      },
    ],
  },
];

function stripIcons(nodes: HierarchicalOption[]): HierarchicalOption[] {
  return nodes.map(({ icon: _icon, children, ...rest }) => ({
    ...rest,
    ...(children ? { children: stripIcons(children) } : {}),
  }));
}

interface LogEntry {
  id: number;
  kind: "select" | "clear" | "create";
  summary: string;
}

export function HierarchicalComboboxStudio() {
  const [dataset, setDataset] = React.useState<DatasetKey>("categories");
  const [customNodes, setCustomNodes] = React.useState<HierarchicalOption[]>(
    [],
  );
  const [value, setValue] = React.useState<string | null>("cat-vanity-benches");
  const [selectedPath, setSelectedPath] = React.useState<string[]>([
    "Furniture",
    "Benches",
    "Vanity Benches",
  ]);

  // Configurable props
  const [size, setSize] = React.useState<ControlSize>("md");
  const [variant, setVariant] = React.useState<ControlVariant>("default");
  const [dot, setDot] = React.useState<SelectDotTone | "none">("none");
  const [iconMode, setIconMode] = React.useState<SelectIconMode>("always");
  const [indicatorPosition, setIndicatorPosition] = React.useState<
    "start" | "end"
  >("end");
  const [pathSeparator, setPathSeparator] = React.useState<string>(" › ");
  const [maxResults, setMaxResults] = React.useState<number>(100);

  // Hierarchy vs Leaf-only options
  const [leavesOnly, setLeavesOnly] = React.useState(false);
  const [leafContext, setLeafContext] =
    React.useState<HierarchicalLeafContext>("path");
  const [leafLayout, setLeafLayout] =
    React.useState<HierarchicalLeafLayout>("inline");
  const [leafContextPrefix, setLeafContextPrefix] = React.useState("in ");

  const [selectableBranches, setSelectableBranches] = React.useState(true);
  const [showPathInTrigger, setShowPathInTrigger] = React.useState(false);
  const [clearable, setClearable] = React.useState(true);
  const [enableCreate, setEnableCreate] = React.useState(true);
  const [showSuggestion, setShowSuggestion] = React.useState(true);
  const [showNodeIcons, setShowNodeIcons] = React.useState(true);
  const [disabled, setDisabled] = React.useState(false);
  const [invalid, setInvalid] = React.useState(false);
  const [ai, setAi] = React.useState(false);

  const [placeholder, setPlaceholder] = React.useState("Select category…");
  const [searchPlaceholder, setSearchPlaceholder] =
    React.useState("Search categories");
  const [rootLabel, setRootLabel] = React.useState("categories");
  const [logs, setLogs] = React.useState<LogEntry[]>([]);
  const logSeq = React.useRef(1);

  const appendLog = React.useCallback(
    (kind: LogEntry["kind"], summary: string) => {
      const entry: LogEntry = { id: logSeq.current++, kind, summary };
      setLogs((prev) => [entry, ...prev].slice(0, 6));
    },
    [],
  );

  const options = React.useMemo<HierarchicalOption[]>(() => {
    if (dataset === "empty") return customNodes;
    const base =
      dataset === "categories"
        ? SHOPIFY_CATEGORY_TREE
        : dataset === "coa"
          ? COA_TREE
          : STOCK_GROUP_TREE;
    const prepared = showNodeIcons ? base : stripIcons(base);
    return customNodes.length > 0 ? [...prepared, ...customNodes] : prepared;
  }, [dataset, customNodes, showNodeIcons]);

  const handleDatasetChange = (next: DatasetKey) => {
    setDataset(next);
    setCustomNodes([]);
    if (next === "categories") {
      setValue("cat-vanity-benches");
      setSelectedPath(["Furniture", "Benches", "Vanity Benches"]);
      setPlaceholder("Select category…");
      setSearchPlaceholder("Search categories");
      setRootLabel("categories");
    } else if (next === "coa") {
      setValue("coa-hdfc-current");
      setSelectedPath([
        "Assets",
        "Current Assets",
        "Bank Accounts",
        "HDFC Bank — Current A/c (4821)",
      ]);
      setPlaceholder("Select ledger or group…");
      setSearchPlaceholder("Search by name, code, or ancestor…");
      setRootLabel("all");
    } else if (next === "stock") {
      setValue("grp-decor");
      setSelectedPath(["Finished Goods", "Festive Decor"]);
      setPlaceholder("Select stock group…");
      setSearchPlaceholder("Search stock groups");
      setRootLabel("all");
    } else {
      setValue(null);
      setSelectedPath([]);
    }
  };

  const handleCreate = React.useCallback(
    (query: string) => {
      const slug = query
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const newId = `custom-${slug || "item"}-${logSeq.current}`;
      const created: HierarchicalOption = {
        id: newId,
        label: query,
        description: "Created inline from combobox",
      };
      setCustomNodes((prev) => [...prev, created]);
      setValue(newId);
      setSelectedPath([query]);
      appendLog("create", `Created "${query}" (${newId})`);
    },
    [appendLog],
  );

  const handleReset = () => {
    setSize("md");
    setVariant("default");
    setDot("none");
    setIconMode("always");
    setIndicatorPosition("end");
    setPathSeparator(" › ");
    setMaxResults(100);
    setLeavesOnly(false);
    setLeafContext("path");
    setLeafLayout("inline");
    setLeafContextPrefix("in ");
    setSelectableBranches(true);
    setShowPathInTrigger(false);
    setClearable(true);
    setEnableCreate(true);
    setShowSuggestion(true);
    setShowNodeIcons(true);
    setDisabled(false);
    setInvalid(false);
    setAi(false);
    setLogs([]);
    handleDatasetChange("categories");
  };

  return (
    <div className="flex flex-col gap-6">
      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <ListTreeIcon
                  aria-hidden="true"
                  className="size-4 text-primary"
                />
                <FrameTitle>Tree / Hierarchical Combobox Studio</FrameTitle>
                <Badge variant="info-light">Interactive Sandbox</Badge>
              </div>
              <FrameDescription>
                Live testbed for{" "}
                <code className="text-xs">
                  @coridawn/ui/components/ui/hierarchical-combobox
                </code>{" "}
                — Shopify-style drill-down navigation, flat leaf-only mode
                (&ldquo;Chair in Furniture&rdquo;), search, and trigger
                variants.
              </FrameDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleReset}
            >
              <RefreshCwIcon aria-hidden="true" className="size-3.5" />
              Reset defaults
            </Button>
          </div>
        </FrameHeader>

        <FramePanel className="p-0">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px]">
            {/* Left: Interactive Stage + State Inspector */}
            <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-6">
              <div className="flex flex-col gap-3 border border-border bg-surface-secondary/40 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Live Component Preview
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {dataset === "categories" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setValue("cat-vanity-benches");
                            setSelectedPath([
                              "Furniture",
                              "Benches",
                              "Vanity Benches",
                            ]);
                          }}
                        >
                          Select Vanity Benches
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setValue("cat-chair");
                            setSelectedPath(["Furniture", "Chair"]);
                          }}
                        >
                          Select Chair
                        </Button>
                      </>
                    )}
                    {dataset === "coa" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setValue("coa-hdfc-current");
                            setSelectedPath([
                              "Assets",
                              "Current Assets",
                              "Bank Accounts",
                              "HDFC Bank — Current A/c (4821)",
                            ]);
                          }}
                        >
                          Select Deep Leaf
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setValue("coa-current-assets");
                            setSelectedPath(["Assets", "Current Assets"]);
                          }}
                        >
                          Select Branch
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setValue(null);
                        setSelectedPath([]);
                        appendLog(
                          "clear",
                          "Cleared selection programmatically",
                        );
                      }}
                    >
                      Clear
                    </Button>
                  </div>
                </div>

                <Field invalid={invalid} className="max-w-md">
                  <FieldLabel>
                    {dataset === "categories"
                      ? "Product Category"
                      : dataset === "coa"
                        ? "Ledger / Account Group"
                        : dataset === "stock"
                          ? "Stock Group"
                          : "Empty Hierarchy"}
                  </FieldLabel>
                  <HierarchicalCombobox
                    ai={ai}
                    clearable={clearable}
                    disabled={disabled}
                    dot={dot === "none" ? undefined : dot}
                    emptyText="No matching items found."
                    icon={iconMode}
                    indicatorPosition={indicatorPosition}
                    invalid={invalid}
                    leafContext={leafContext}
                    leafContextPrefix={leafContextPrefix}
                    leafLayout={leafLayout}
                    leavesOnly={leavesOnly}
                    maxResults={maxResults}
                    onCreate={enableCreate ? handleCreate : undefined}
                    onValueChange={(nextId, option, path) => {
                      setValue(nextId);
                      setSelectedPath(path.map((o) => o.label));
                      if (nextId && option) {
                        appendLog(
                          "select",
                          `${option.label} (${nextId}) — depth ${path.length}`,
                        );
                      } else {
                        appendLog("clear", "Cleared via trigger button");
                      }
                    }}
                    options={options}
                    pathSeparator={pathSeparator}
                    placeholder={placeholder}
                    rootLabel={rootLabel}
                    searchPlaceholder={searchPlaceholder}
                    selectableBranches={selectableBranches}
                    showPathInTrigger={showPathInTrigger}
                    size={size}
                    suggestion={
                      showSuggestion
                        ? dataset === "categories"
                          ? {
                              id: "cat-chair",
                              badgeLabel: "94% match",
                              reason: "Matched from product title",
                            }
                          : dataset === "coa"
                            ? {
                                id: "coa-hdfc-current",
                                badgeLabel: "96% match",
                                reason: "Primary operating bank ledger",
                              }
                            : dataset === "stock"
                              ? {
                                  id: "grp-decor",
                                  badgeLabel: "91% match",
                                  reason: "Matched from SKU & HSN",
                                }
                              : null
                        : null
                    }
                    value={value}
                    variant={variant}
                  />
                  {invalid ? (
                    <FieldError>
                      Please select a valid category or group.
                    </FieldError>
                  ) : (
                    <FieldDescription>
                      {leavesOnly
                        ? "Leaf-only mode active: only lowest children are listed directly (e.g. Chair in Furniture)."
                        : "Tree mode: click a branch to drill in, use Back bar or ←/Backspace to go up, or search directly."}
                    </FieldDescription>
                  )}
                </Field>
              </div>

              {/* Selection & Event Inspector */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Selection & Path Inspector
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {value ? `id: ${value}` : "id: null"}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1 border border-border bg-background p-3">
                    <span className="text-xs text-muted-foreground">
                      Resolved Path ({selectedPath.length})
                    </span>
                    <span className="truncate text-sm font-medium text-foreground">
                      {selectedPath.length > 0
                        ? selectedPath.join(pathSeparator)
                        : "— None selected —"}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1 border border-border bg-background p-3">
                    <span className="text-xs text-muted-foreground">
                      Active Props Summary
                    </span>
                    <span className="truncate text-xs tabular-nums text-foreground">
                      {leavesOnly
                        ? `leavesOnly leafContext="${leafContext}" leafLayout="${leafLayout}"`
                        : `tree selectableBranches=${String(selectableBranches)}`}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 border border-border bg-background p-3">
                  <span className="text-xs font-medium text-muted-foreground">
                    Event Log (latest 6)
                  </span>
                  {logs.length === 0 ? (
                    <span className="text-xs text-muted-foreground">
                      Interact with the combobox above to inspect{" "}
                      <code className="text-xs">onValueChange</code> and{" "}
                      <code className="text-xs">onCreate</code> events.
                    </span>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {logs.map((entry) => (
                        <li
                          key={entry.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="truncate text-foreground">
                            {entry.summary}
                          </span>
                          <Badge
                            variant={
                              entry.kind === "create"
                                ? "success-light"
                                : entry.kind === "clear"
                                  ? "neutral"
                                  : "info-light"
                            }
                          >
                            {entry.kind}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Parameter Controls */}
            <div className="flex flex-col gap-4 border-t border-border bg-surface-secondary/20 p-4 lg:border-t-0 lg:border-s">
              <div className="flex items-center gap-2">
                <SlidersIcon
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
                <span className="text-sm font-semibold text-foreground">
                  Parameters & Features
                </span>
              </div>

              <div className="flex flex-col gap-3">
                <Field>
                  <FieldLabel>Dataset</FieldLabel>
                  <Select
                    value={dataset}
                    onValueChange={(v) => {
                      if (v) handleDatasetChange(v as DatasetKey);
                    }}
                  >
                    <SelectTrigger size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="categories">
                        Categories (Shopify Furniture tree)
                      </SelectItem>
                      <SelectItem value="coa">
                        Chart of Accounts (4-level + icons)
                      </SelectItem>
                      <SelectItem value="stock">
                        Stock Groups (2-level)
                      </SelectItem>
                      <SelectItem value="empty">
                        Empty Tree (emptyText)
                      </SelectItem>
                    </SelectPopup>
                  </Select>
                </Field>

                {/* Leaf-only mode controls */}
                <div className="flex flex-col gap-2.5 border border-border bg-background p-3">
                  <label className="flex items-center justify-between gap-2 text-sm font-medium">
                    <span>leavesOnly (lowest child only)</span>
                    <Switch
                      checked={leavesOnly}
                      onCheckedChange={setLeavesOnly}
                    />
                  </label>
                  {leavesOnly && (
                    <div className="grid grid-cols-2 gap-2">
                      <Field>
                        <FieldLabel>leafContext</FieldLabel>
                        <Select
                          value={leafContext}
                          onValueChange={(v) => {
                            if (v) setLeafContext(v as HierarchicalLeafContext);
                          }}
                        >
                          <SelectTrigger size="sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectPopup>
                            <SelectItem value="path">path (full)</SelectItem>
                            <SelectItem value="parent">parent</SelectItem>
                            <SelectItem value="root">root</SelectItem>
                            <SelectItem value="none">none</SelectItem>
                          </SelectPopup>
                        </Select>
                      </Field>
                      <Field>
                        <FieldLabel>leafLayout</FieldLabel>
                        <Select
                          value={leafLayout}
                          onValueChange={(v) => {
                            if (v) setLeafLayout(v as HierarchicalLeafLayout);
                          }}
                        >
                          <SelectTrigger size="sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectPopup>
                            <SelectItem value="inline">
                              inline (Chair in Furniture)
                            </SelectItem>
                            <SelectItem value="stacked">
                              stacked (2 lines)
                            </SelectItem>
                          </SelectPopup>
                        </Select>
                      </Field>
                    </div>
                  )}
                  {leavesOnly && (
                    <Field>
                      <FieldLabel>leafContextPrefix</FieldLabel>
                      <Input
                        size="sm"
                        value={leafContextPrefix}
                        onChange={(e) => setLeafContextPrefix(e.target.value)}
                      />
                    </Field>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <Field>
                    <FieldLabel>Size</FieldLabel>
                    <Select
                      value={size}
                      onValueChange={(v) => {
                        if (v) setSize(v as ControlSize);
                      }}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="xs">xs</SelectItem>
                        <SelectItem value="sm">sm</SelectItem>
                        <SelectItem value="md">md</SelectItem>
                        <SelectItem value="lg">lg</SelectItem>
                        <SelectItem value="xl">xl</SelectItem>
                      </SelectPopup>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>Variant</FieldLabel>
                    <Select
                      value={variant}
                      onValueChange={(v) => {
                        if (v) setVariant(v as ControlVariant);
                      }}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="default">default</SelectItem>
                        <SelectItem value="inline">inline</SelectItem>
                        <SelectItem value="pill">pill</SelectItem>
                        <SelectItem value="ghost">ghost</SelectItem>
                      </SelectPopup>
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <Field>
                    <FieldLabel>Status Dot</FieldLabel>
                    <Select
                      value={dot}
                      onValueChange={(v) => {
                        if (v) setDot(v as SelectDotTone | "none");
                      }}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="neutral">neutral</SelectItem>
                        <SelectItem value="success">success</SelectItem>
                        <SelectItem value="warning">warning</SelectItem>
                        <SelectItem value="danger">danger</SelectItem>
                        <SelectItem value="info">info</SelectItem>
                      </SelectPopup>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>Check Indicator</FieldLabel>
                    <Select
                      value={indicatorPosition}
                      onValueChange={(v) => {
                        if (v) setIndicatorPosition(v as "start" | "end");
                      }}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="end">end (Select match)</SelectItem>
                        <SelectItem value="start">start</SelectItem>
                      </SelectPopup>
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <Field>
                    <FieldLabel>Chevron Icon</FieldLabel>
                    <Select
                      value={iconMode}
                      onValueChange={(v) => {
                        if (v) setIconMode(v as SelectIconMode);
                      }}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="always">always</SelectItem>
                        <SelectItem value="hover">hover</SelectItem>
                        <SelectItem value="never">never</SelectItem>
                      </SelectPopup>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>Path Separator</FieldLabel>
                    <Select
                      value={pathSeparator}
                      onValueChange={(v) => {
                        if (v) setPathSeparator(v);
                      }}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value=" › ">› (chevron)</SelectItem>
                        <SelectItem value=" / ">/ (slash)</SelectItem>
                        <SelectItem value=" → ">→ (arrow)</SelectItem>
                        <SelectItem value=" · ">· (dot)</SelectItem>
                      </SelectPopup>
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <Field>
                    <FieldLabel>Max Results</FieldLabel>
                    <Select
                      value={String(maxResults)}
                      onValueChange={(v) => {
                        if (v) setMaxResults(Number(v));
                      }}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="100">100 (default)</SelectItem>
                        <SelectItem value="3">3 (test truncation)</SelectItem>
                      </SelectPopup>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>Root Back Label</FieldLabel>
                    <Input
                      size="sm"
                      value={rootLabel}
                      onChange={(e) => setRootLabel(e.target.value)}
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel>Placeholder</FieldLabel>
                  <Input
                    size="sm"
                    value={placeholder}
                    onChange={(e) => setPlaceholder(e.target.value)}
                  />
                </Field>
              </div>

              <Separator />

              <div className="flex flex-col gap-2.5">
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>selectableBranches</span>
                  <Switch
                    checked={selectableBranches}
                    onCheckedChange={setSelectableBranches}
                    disabled={leavesOnly}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>showPathInTrigger</span>
                  <Switch
                    checked={showPathInTrigger}
                    onCheckedChange={setShowPathInTrigger}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>clearable</span>
                  <Switch checked={clearable} onCheckedChange={setClearable} />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>onCreate (inline add)</span>
                  <Switch
                    checked={enableCreate}
                    onCheckedChange={setEnableCreate}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>AI suggestion row</span>
                  <Switch
                    checked={showSuggestion}
                    onCheckedChange={setShowSuggestion}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>Node icons</span>
                  <Switch
                    checked={showNodeIcons}
                    onCheckedChange={setShowNodeIcons}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>ai highlight</span>
                  <Switch checked={ai} onCheckedChange={setAi} />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>invalid state</span>
                  <Switch checked={invalid} onCheckedChange={setInvalid} />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>disabled</span>
                  <Switch checked={disabled} onCheckedChange={setDisabled} />
                </label>
              </div>
            </div>
          </div>
        </FramePanel>
      </Frame>

      {/* Variant & State Matrix */}
      <Frame>
        <FrameHeader>
          <FrameTitle>HierarchicalCombobox Mode & State Matrix</FrameTitle>
          <FrameDescription>
            Compare Shopify-style hierarchical drill-down vs flat leaf-only
            (&ldquo;Chair in Furniture&rdquo;) and trigger surfaces.
          </FrameDescription>
        </FrameHeader>
        <FramePanel className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field>
            <FieldLabel>Leaves Only (Chair in Furniture)</FieldLabel>
            <HierarchicalCombobox
              clearable
              defaultValue="cat-chair"
              leafContext="parent"
              leafLayout="inline"
              leavesOnly
              options={SHOPIFY_CATEGORY_TREE}
              searchPlaceholder="Search leaf options…"
            />
          </Field>
          <Field>
            <FieldLabel>Size sm + Path in Trigger</FieldLabel>
            <HierarchicalCombobox
              clearable
              defaultValue="cat-vanity-benches"
              options={SHOPIFY_CATEGORY_TREE}
              showPathInTrigger
              size="sm"
            />
          </Field>
          <Field>
            <FieldLabel>Pill Variant + Success Dot</FieldLabel>
            <HierarchicalCombobox
              defaultValue="coa-hdfc-current"
              dot="success"
              options={COA_TREE}
              variant="pill"
            />
          </Field>
          <Field invalid>
            <FieldLabel>Invalid State</FieldLabel>
            <HierarchicalCombobox
              invalid
              options={STOCK_GROUP_TREE}
              placeholder="Required group…"
            />
            <FieldError>Select a stock group.</FieldError>
          </Field>
        </FramePanel>
      </Frame>
    </div>
  );
}
