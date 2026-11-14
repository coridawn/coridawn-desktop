"use client";

import { formatINR } from "@indisoftpro/i18n";
import {
  Badge as PolarisBadge,
  Banner as PolarisBanner,
  DataTable,
  LegacyCard,
} from "@shopify/polaris";
import {
  useTable,
  type ColumnDef,
  type RowSelectionState,
} from "@tanstack/react-table";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import {
  Autocomplete,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
} from "@indisoftpro/ui/components/ui/autocomplete";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import {
  DataGridTable,
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Code } from "@indisoftpro/ui/components/ui/code";
import { Money, MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { Qty, QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import { PillSelect } from "@indisoftpro/ui/components/ui/pill-select";
import { MultiSelect } from "@indisoftpro/ui/components/ui/multi-select";
import {
  Percent,
  PercentInput,
} from "@indisoftpro/ui/components/ui/percent-text";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  PageHeader,
  Section as PatternSection,
  StatStrip,
  DetailSheet,
  QuickDialog,
  EntryLayout,
  DataToolbar,
  SavedViewTabs,
  DateField,
  GstinField,
  PhoneInput,
  PartyPicker,
  ItemPicker,
  FileDrop,
  EmptyState,
  ErrorState,
  ForbiddenState,
  SkeletonTable,
  SkeletonStatStrip,
  SkeletonForm,
  SkeletonChart,
  ChartPanel,
  TooltipHelp,
  QuickAddMenu,
  RightPanel,
  IspBanner,
  IspCard,
  IspComboboxField,
  IspDataTable,
  IspSelectField,
  IspTextField,
} from "@indisoftpro/ui/components/patterns";
import { SubscribeModal } from "@/modules/billing/subscribe-modal";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@indisoftpro/ui/components/ui/combobox";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandDialogTrigger,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
  CommandShortcut,
} from "@indisoftpro/ui/components/ui/command";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
} from "@indisoftpro/ui/components/ui/drawer";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@indisoftpro/ui/components/ui/empty";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@indisoftpro/ui/components/ui/field";
import { Form } from "@indisoftpro/ui/components/ui/form";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Kbd, KbdGroup } from "@indisoftpro/ui/components/ui/kbd";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from "@indisoftpro/ui/components/ui/meter";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "@indisoftpro/ui/components/ui/number-field";
import {
  Popover,
  PopoverDescription,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { ScrollArea } from "@indisoftpro/ui/components/ui/scroll-area";
import { SectionLabel } from "@indisoftpro/ui/components/ui/section-label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "@indisoftpro/ui/components/ui/sheet";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@indisoftpro/ui/components/ui/tabs";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  Toolbar,
  ToolbarButton,
  ToolbarGroup,
  ToolbarSeparator,
} from "@indisoftpro/ui/components/ui/toolbar";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  BarChart3Icon,
  BoldIcon,
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  FilterIcon,
  InfoIcon,
  ItalicIcon,
  MoreHorizontalIcon,
  PlusIcon,
  ReceiptIcon,
  SearchIcon,
  SparklesIcon,
  UnderlineIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useState } from "react";

const ledgers = [
  { label: "Cash in hand", value: "cash" },
  { label: "HDFC Bank current a/c", value: "hdfc" },
  { label: "Sundry debtors", value: "debtors" },
  { label: "Sales account", value: "sales" },
  { label: "Office rent", value: "rent" },
];
const periods = [
  { label: "Last 7 days", value: "7d" },
  { label: "Last 30 days", value: "30d" },
  { label: "Last 90 days", value: "90d" },
  { label: "This financial year", value: "fy" },
];
const commands = [
  { label: "New sales invoice", shortcut: "S", value: "sales" },
  { label: "New purchase bill", shortcut: "P", value: "purchase" },
  { label: "Record receipt", shortcut: "R", value: "receipt" },
  { label: "Open day book", shortcut: "D", value: "daybook" },
];
const vouchers = [
  {
    no: "SI-0001",
    party: "Sharma Traders",
    type: "Sales",
    date: "2 days ago",
    amount: "125000.00",
    status: "Posted",
  },
  {
    no: "PB-0007",
    party: "Gupta Steel",
    type: "Purchase",
    date: "5 days ago",
    amount: "48250.50",
    status: "Draft",
  },
  {
    no: "RC-0012",
    party: "Mehta & Sons",
    type: "Receipt",
    date: "a week ago",
    amount: "2550000.00",
    status: "Posted",
  },
  {
    no: "JV-0003",
    party: "—",
    type: "Journal",
    date: "a month ago",
    amount: "999.99",
    status: "Needs review",
  },
];
function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <SectionLabel id={id} render={<h2 />}>
        {title}
      </SectionLabel>
      {children}
    </section>
  );
}

function statusBadge(status: string) {
  if (status === "Posted") return <Badge variant="success">{status}</Badge>;
  if (status === "Draft") return <Badge variant="outline">{status}</Badge>;
  return <Badge variant="outline">{status}</Badge>;
}

export function Gallery() {
  const [commandOpen, setCommandOpen] = useState(false);
  const [pressed, setPressed] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [subscribeModalOpen, setSubscribeModalOpen] = useState(false);
  const [tableSearch, setTableSearch] = useState("");
  const [tableTab, setTableTab] = useState("all");
  const [density, setDensity] = useState<"comfortable" | "compact">(
    "comfortable",
  );
  const [selectedVouchers, setSelectedVouchers] = useState<string[]>([]);
  const [pickerParty, setPickerParty] = useState("sharma");
  const [pickerItem, setPickerItem] = useState("spacer");
  const [gstinValue, setGstinValue] = useState("27AABCU9603R1ZM");
  const [phoneValue, setPhoneValue] = useState("9820012345");
  const [dateFieldValue, setDateFieldValue] = useState("2026-11-01");
  const [moneyInputValue, setMoneyInputValue] = useState("145000.00");
  const [qtyInputValue, setQtyInputValue] = useState("25");
  const [qtyUnitValue, setQtyUnitValue] = useState("PCS");
  const [percentInputValue, setPercentInputValue] = useState("18.00");
  const [pillTypeValue, setPillTypeValue] = useState("Finished Goods");
  const [selectedTags, setSelectedTags] = useState<string[]>([
    "taxable",
    "fast-moving",
  ]);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<"assistant" | "activity">(
    "assistant",
  );
  const [ispPartyName, setIspPartyName] = useState("Sharma Traders");
  const [ispStateCode, setIspStateCode] = useState("27");
  const [ispAccountCode, setIspAccountCode] = useState("sales-gst");
  const [ispBannerVisible, setIspBannerVisible] = useState(true);
  const filteredVouchers = vouchers.filter((v) => {
    if (tableTab === "sales" && v.type !== "Sales") return false;
    if (tableTab === "purchases" && v.type !== "Purchase") return false;
    if (tableTab === "drafts" && v.status !== "Draft") return false;
    if (!tableSearch) return true;
    const q = tableSearch.toLowerCase();
    return (
      v.no.toLowerCase().includes(q) ||
      v.party.toLowerCase().includes(q) ||
      v.type.toLowerCase().includes(q)
    );
  });
  const voucherColumns = [
    {
      id: "__select",
      header: () => <DataGridTableRowSelectAll />,
      cell: ({ row }) => <DataGridTableRowSelect row={row} />,
      enableSorting: false,
      enableHiding: false,
      enablePinning: false,
      size: 40,
    },
    {
      id: "no",
      accessorFn: (voucher) => voucher.no,
      header: ({ column }) => <DataGridColumnHeader column={column} title="Entry number" visibility />,
      cell: ({ row }) => (
        <span className="font-semibold text-foreground">{row.original.no}</span>
      ),
      sortFn: "alphanumeric",
      meta: { headerTitle: "Entry number" },
    },
    {
      id: "party",
      accessorFn: (voucher) => voucher.party,
      header: ({ column }) => <DataGridColumnHeader column={column} title="Customer / supplier" visibility />,
      cell: ({ row }) => <span>{row.original.party}</span>,
      sortFn: "alphanumeric",
      meta: { headerTitle: "Customer / supplier" },
    },
    {
      id: "type",
      accessorFn: (voucher) => voucher.type,
      header: ({ column }) => <DataGridColumnHeader column={column} title="Type" visibility />,
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.type}</span>
      ),
      sortFn: "alphanumeric",
      meta: { headerTitle: "Type" },
    },
    {
      id: "date",
      accessorFn: (voucher) => voucher.date,
      header: ({ column }) => <DataGridColumnHeader column={column} title="Date" visibility />,
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.date}</span>
      ),
      sortFn: "alphanumeric",
      meta: { headerTitle: "Date" },
    },
    {
      id: "status",
      accessorFn: (voucher) => voucher.status,
      header: ({ column }) => <DataGridColumnHeader column={column} title="Status" visibility />,
      cell: ({ row }) => statusBadge(row.original.status),
      sortFn: "alphanumeric",
      meta: { headerTitle: "Status" },
    },
    {
      id: "amount",
      accessorFn: (voucher) => voucher.amount,
      header: ({ column }) => <DataGridColumnHeader column={column} title="Amount" visibility />,
      cell: ({ row }) => <Money value={row.original.amount} />,
      sortFn: "alphanumeric",
      meta: {
        headerTitle: "Amount",
        headerClassName: "text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
      },
    },
    {
      id: "actions",
      header: () => null,
      cell: () => (
        <Menu>
          <MenuTrigger
            render={
              <Button
                aria-label="Row actions"
                size="icon-xs"
                variant="ghost"
                onClick={(event) => event.stopPropagation()}
              />
            }
          >
            <MoreHorizontalIcon aria-hidden="true" />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem>Open</MenuItem>
            <MenuItem>Duplicate</MenuItem>
            <MenuSeparator />
            <MenuItem variant="destructive">Cancel</MenuItem>
          </MenuPopup>
        </Menu>
      ),
      enableSorting: false,
      enableHiding: false,
      enablePinning: false,
      size: 40,
      meta: { headerTitle: "Actions" },
    },
  ] satisfies ColumnDef<DataGridFeatures, (typeof vouchers)[number], unknown>[];
  const voucherSelection: RowSelectionState = Object.fromEntries(
    selectedVouchers.map((id) => [id, true]),
  );
  const voucherTable = useTable({
    features: dataGridFeatures,
    data: filteredVouchers,
    columns: voucherColumns,
    getRowId: (voucher) => voucher.no,
    enableRowSelection: true,
    state: { rowSelection: voucherSelection },
    onRowSelectionChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(voucherSelection) : updater;
      const visibleIds = new Set(filteredVouchers.map((voucher) => voucher.no));
      const retainedIds = selectedVouchers.filter((id) => !visibleIds.has(id));
      setSelectedVouchers([
        ...retainedIds,
        ...Object.keys(next).filter((id) => next[id]),
      ]);
    },
  });
  return (
            <main className="flex flex-col gap-8 p-4 sm:p-6 overflow-x-hidden min-w-0">
              <PageHeader
                icon={BarChart3Icon}
                iconBg="bg-chart-1/10"
                iconColor="text-chart-1"
                title="UI gallery"
                description="Design system & interactive primitives for Indisoftpro"
                breadcrumbs={<span>Developers / Design system</span>}
                primaryAction={
                  <Button primaryCta>
                    <PlusIcon aria-hidden="true" />
                    New entry
                  </Button>
                }
                secondaryActions={
                  <>
                    <Button variant="chunky" onClick={() => setSheetOpen(true)}>
                      Open sheet
                    </Button>
                    <Button variant="chunky" onClick={() => setDialogOpen(true)}>
                      Quick dialog
                    </Button>
                  </>
                }
                onAskAiClick={() => {}}
                onSearchClick={() => setCommandOpen(true)}
              />

              <Alert>
                <InfoIcon aria-hidden="true" />
                <AlertTitle>No entries yet</AlertTitle>
                <AlertDescription>
                  Import your opening records or record your first sales invoice
                  to get things moving.
                </AlertDescription>
                <AlertAction>
                  <Button size="sm" variant="chunky">
                    Go to setup
                  </Button>
                </AlertAction>
              </Alert>

              <Section id="buttons" title="Buttons">
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="solid">Solid</Button>
                  <Button variant="outline">Outline</Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="destructive">Delete</Button>
                  <Button variant="link">Link</Button>
                  <Button loading>Saving</Button>
                  <Button disabled disabledReason="Select at least one customer first" variant="chunky">
                    Disabled
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="pill">
                    <CalendarIcon aria-hidden="true" />
                    Last 90 days
                    <ChevronDownIcon aria-hidden="true" />
                  </Button>
                  <Button
                    aria-pressed={pressed}
                    onClick={() => setPressed((p) => !p)}
                    size="sm"
                    variant="pill"
                  >
                    <FilterIcon aria-hidden="true" />
                    Unpaid only
                  </Button>
                  <Button size="sm" variant="pill">
                    <PlusIcon aria-hidden="true" />
                    Add filter
                  </Button>
                </div>
              </Section>

              <Section id="polaris-admin" title="Polaris Admin components">
                <div className="flex flex-col gap-4">
                  <PolarisBanner
                    title="Polaris Admin runtime active"
                    tone="info"
                  />
                  <LegacyCard>
                    <DataTable
                      columnContentTypes={["text", "text", "numeric", "text"]}
                      headings={["Invoice #", "GSTIN", "Amount (INR)", "Status"]}
                      rows={[
                        [
                          "INV-2026-001",
                          "27AABCU9603R1ZM",
                          "₹45,000.00",
                          <PolarisBadge key="1" tone="success">
                            Paid
                          </PolarisBadge>,
                        ],
                        [
                          "INV-2026-002",
                          "06AAKCS1234F1Z5",
                          "₹18,500.00",
                          <PolarisBadge key="2" tone="attention">
                            Pending
                          </PolarisBadge>,
                        ],
                      ]}
                    />
                  </LegacyCard>
                </div>
              </Section>

              <Section id="tabs" title="Tabs">
                <Tabs defaultValue="results">
                  <TabsList variant="underline">
                    <TabsTab value="results">Results</TabsTab>
                    <TabsTab value="overview">Overview</TabsTab>
                    <TabsTab value="history">History</TabsTab>
                  </TabsList>
                  <TabsPanel
                    className="text-muted-foreground text-sm"
                    value="results"
                  >
                    Underline tabs use the high-contrast foreground indicator on the light page frame.
                  </TabsPanel>
                  <TabsPanel
                    className="text-muted-foreground text-sm"
                    value="overview"
                  >
                    Overview
                  </TabsPanel>
                  <TabsPanel
                    className="text-muted-foreground text-sm"
                    value="history"
                  >
                    History
                  </TabsPanel>
                </Tabs>
                <Tabs defaultValue="all">
                  <TabsList>
                    <TabsTab value="all">All entries</TabsTab>
                    <TabsTab value="mine">My entries</TabsTab>
                  </TabsList>
                </Tabs>
              </Section>

              <Section id="kpis" title="KPI tiles">
                <StatStrip
                  items={[
                    {
                      id: "receivables",
                      label: "Receivables",
                      value: <Money value="1234567.50" />,
                      delta: { value: "+12.4%", isPositive: true, period: "vs last month" },
                      onExplain: () => {},
                    },
                    {
                      id: "payables",
                      label: "Payables",
                      value: <Money value="48250.50" />,
                      delta: { value: "-4.2%", isPositive: false, period: "vs last month" },
                      onExplain: () => {},
                    },
                    {
                      id: "cash-bank",
                      label: "Cash & bank",
                      value: <Money value="25000000.00" />,
                      sub: "across 3 accounts",
                      onExplain: () => {},
                    },
                    {
                      id: "profit",
                      label: "Did I make money?",
                      value: <Money value="384210.00" />,
                      delta: { value: "+8.1%", isPositive: true },
                      onExplain: () => {},
                    },
                  ]}
                />
                <div className="rounded-xl border border-border bg-card p-4 space-y-4">
                    <div
                      aria-hidden="true"
                      className="flex h-6 overflow-hidden rounded-md font-medium text-white text-xs"
                    >
                      <div
                        className="flex items-center justify-center bg-success"
                        style={{ flexGrow: 76 }}
                      >
                        76
                      </div>
                      <div
                        className="flex items-center justify-center bg-chart-4"
                        style={{ flexGrow: 488 }}
                      >
                        488
                      </div>
                      <div
                        className="flex items-center justify-center bg-chart-1"
                        style={{ flexGrow: 504 }}
                      >
                        504
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 text-muted-foreground text-xs">
                      {[
                        "bg-chart-1",
                        "bg-chart-2",
                        "bg-chart-3",
                        "bg-chart-4",
                        "bg-chart-5",
                      ].map((c, i) => (
                        <span className="flex items-center gap-1.5" key={c}>
                          <span className={cn("size-2.5 rounded-full", c)} />
                          Series {i + 1}
                        </span>
                      ))}
                    </div>
                    <Meter value={62}>
                      <div className="flex items-center justify-between gap-2">
                        <MeterLabel>GST returns filed this year</MeterLabel>
                        <MeterValue />
                      </div>
                      <MeterTrack>
                        <MeterIndicator />
                      </MeterTrack>
                    </Meter>
                </div>
              </Section>

              <Section id="table" title="Table & data toolbar (U13)">
                <div className="space-y-3">
                  <SavedViewTabs
                    value={tableTab}
                    onValueChange={setTableTab}
                    tabs={[
                      { id: "all", label: "All entries" },
                      { id: "sales", label: "Sales", count: 1 },
                      { id: "purchases", label: "Purchases", count: 1 },
                      { id: "drafts", label: "Drafts", count: 1 },
                    ]}
                  />

                  <DataToolbar
                    search={tableSearch}
                    onSearchChange={setTableSearch}
                    searchPlaceholder="Search entries by party or number..."
                    density={density}
                    onDensityChange={setDensity}
                    onExportCsv={() => {}}
                    onExportExcel={() => {}}
                  />

                  {selectedVouchers.length > 0 && (
                    <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/40 px-4 py-2">
                      <span className="text-xs font-medium text-foreground">
                        {selectedVouchers.length} selected
                      </span>
                      <Button size="sm" variant="chunky">
                        Export selected
                      </Button>
                    </div>
                  )}
                  <DataGridContainer>
                    <DataGrid
                      table={voucherTable}
                      recordCount={filteredVouchers.length}
                      onRowClick={() => setSheetOpen(true)}
                      emptyMessage="No entries match this view."
                      tableLayout={{
                        dense: density === "compact",
                        rowBorder: true,
                        headerBackground: true,
                        headerBorder: true,
                        headerSticky: true,
                        columnsVisibility: true,
                        columnsResizable: true,
                        columnsPinnable: true,
                        columnsMovable: true,
                      }}
                    >
                      <DataGridTable />
                    </DataGrid>
                  </DataGridContainer>
                </div>
              </Section>

              <Section id="pickers-inputs" title="Pickers & statutory inputs (U15)">
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-4 rounded-md border border-border bg-card p-4">
                    <div className="text-section">Customer / supplier picker</div>
                    <PartyPicker
                      parties={[
                        { id: "walkin", name: "Walk-in customer (cash sale)" },
                        { id: "sharma", name: "Sharma Traders", type: "customer", balance: "12,500.00", gstin: "27AABCU9603R1ZM", state: "Maharashtra" },
                        { id: "gupta", name: "Gupta Steel Works", type: "supplier", balance: "48,250.50", gstin: "24AAACG1234A1Z5", state: "Gujarat" },
                      ]}
                      value={pickerParty}
                      onValueChange={setPickerParty}
                      onNewPartyClick={() => setDialogOpen(true)}
                    />

                    <div className="text-section pt-2">Item picker</div>
                    <ItemPicker
                      items={[
                        { id: "spacer", name: "Tile Spacer 2mm", sku: "TS-2MM", stock: 120, unit: "Box", salePrice: "450.00" },
                        { id: "cement", name: "Tile Adhesive Ultra 20kg", sku: "TA-20KG", stock: 45, unit: "Bag", salePrice: "680.00" },
                        { id: "grout", name: "Epoxy Grout Grey 5kg", sku: "EG-5KG", stock: 18, unit: "Pack", salePrice: "1,250.00" },
                      ]}
                      value={pickerItem}
                      onValueChange={setPickerItem}
                      onNewItemClick={() => setDialogOpen(true)}
                    />
                  </div>

                  <div className="space-y-4 rounded-md border border-border bg-card p-4">
                    <div className="text-section">Date, GSTIN & phone inputs</div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground">Entry date (dd/mm/yyyy)</label>
                      <DateField value={dateFieldValue} onChange={setDateFieldValue} />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground">GSTIN with state detection</label>
                      <GstinField value={gstinValue} onChange={setGstinValue} />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground">Phone number</label>
                      <PhoneInput value={phoneValue} onChange={setPhoneValue} />
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded-md border border-border bg-card p-4">
                  <div className="text-section mb-3">Attachment & invoice upload</div>
                </div>

                <div className="mt-4 rounded-md border border-border bg-card p-4 space-y-4">
                  <div className="text-section">Monetary, Quantity & Tag Controls</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground">Money Input (Shorthand: 5k, 2.5L, 1cr)</label>
                      <MoneyInput value={moneyInputValue} onChange={setMoneyInputValue} />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground">Quantity with Attached Unit Selector</label>
                      <QuantityInput
                        value={qtyInputValue}
                        onChange={setQtyInputValue}
                        unit={qtyUnitValue}
                        onUnitChange={setQtyUnitValue}
                        units={["PCS", "BOX", "KG", "MTR", "NOS"]}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground">GST Rate %</label>
                      <PercentInput value={percentInputValue} onChange={setPercentInputValue} />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground">Property Pill Select (Right Column)</label>
                      <PillSelect
                        label="Type"
                        value={pillTypeValue}
                        onChange={setPillTypeValue}
                        options={[
                          { value: "Raw Materials", label: "Raw Materials" },
                          { value: "Finished Goods", label: "Finished Goods" },
                          { value: "Services", label: "Services" },
                        ]}
                      />
                    </div>

                    <div className="space-y-1 md:col-span-2">
                      <label className="text-xs font-medium text-foreground">Multi-select Tags</label>
                      <MultiSelect
                        value={selectedTags}
                        onChange={setSelectedTags}
                        options={[
                          { value: "taxable", label: "Taxable" },
                          { value: "fast-moving", label: "Fast moving" },
                          { value: "featured", label: "Featured" },
                          { value: "discounted", label: "Discounted" },
                          { value: "seasonal", label: "Seasonal" },
                        ]}
                        placeholder="Select tags..."
                      />
                    </div>

                    <div className="space-y-1 md:col-span-2 flex items-center gap-3 pt-2">
                      <Button variant="default">Primary Action (Black Capsule)</Button>
                      <Button variant="secondary">Secondary Action</Button>
                    </div>
                  </div>
                  <FileDrop />
                </div>
              </Section>

              <Section id="states-feedback" title="States, feedback & auxiliary patterns (U9, U11)">
                {/* 1. Status badges */}
                <div className="rounded-md border border-border bg-card p-4 space-y-3">
                  <div className="text-section">Status badges (ReUI)</div>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="secondary">Draft</Badge>
                    <Badge variant="success-light">Posted</Badge>
                    <Badge variant="warning-light">Unpaid</Badge>
                    <Badge variant="info-light">Partly paid</Badge>
                    <Badge variant="success-light">Paid</Badge>
                    <Badge variant="warning-light">Overdue</Badge>
                    <Badge variant="destructive-light">Cancelled</Badge>
                    <Badge variant="success-light">In stock</Badge>
                    <Badge variant="warning-light">Low stock</Badge>
                    <Badge variant="destructive-light">Out of stock</Badge>
                    <Badge variant="success-light">Active</Badge>
                    <Badge variant="secondary">Inactive</Badge>
                  </div>
                </div>

                {/* 2. States */}
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-md border border-border bg-card">
                    <EmptyState
                      icon={ReceiptIcon}
                      title="No entries recorded"
                      description="Create your first entry to track sales, purchases and taxes."
                      primaryAction={<Button size="sm" variant="chunky">Add entry</Button>}
                    />
                  </div>
                  <div className="rounded-md border border-border bg-card">
                    <ErrorState
                      title="Could not load records"
                      description="A network timeout occurred while fetching GST returns."
                      details="Error: 504 Gateway Timeout at /api/gst/returns"
                      onRetry={() => {}}
                    />
                  </div>
                  <div className="rounded-md border border-border bg-card">
                    <ForbiddenState
                      title="Restricted area"
                      description="Only business owners and accountants can view the Audit Trail."
                      action={<Button size="sm" variant="ghost">Return to overview</Button>}
                    />
                  </div>
                </div>

                {/* 3. Skeleton Loading Presets */}
                <div className="space-y-4">
                  <div className="text-section">Skeleton loading presets (U9 zero layout shift)</div>
                  <SkeletonStatStrip count={3} />
                  <div className="grid gap-4 md:grid-cols-2">
                    <SkeletonTable rows={3} columns={4} />
                    <SkeletonForm fields={3} />
                  </div>
                </div>

                {/* 4. Chart Panel & Tooltip Help */}
                <div className="grid gap-4 md:grid-cols-2">
                  <ChartPanel
                    title="Monthly sales trend"
                    description="Gross revenue before tax for FY 2026-27"
                    kpi={<Money value="1845000.00" />}
                    kpiLabel="vs last month +12%"
                    action={
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span>ITC eligible</span>
                        <TooltipHelp term="Input Tax Credit" statutoryRef="CGST Act Sec 16">
                          Tax paid on business purchases that you can deduct from the tax you collect on sales.
                        </TooltipHelp>
                      </div>
                    }
                  >
                    <SkeletonChart />
                  </ChartPanel>

                  <ChartPanel
                    title="Purchases by vendor"
                    description="Top raw materials and stock suppliers"
                    isEmpty
                    emptyTitle="No purchases recorded yet"
                    emptyDescription="Record your first vendor bill or purchase entry to analyze vendor spend."
                    emptyAction={
                      <Button size="sm" variant="chunky">
                        Record purchase
                      </Button>
                    }
                  />
                </div>

                {/* 5. Quick Add Menu & Right Assistant Panel */}
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-card p-4">
                  <div className="flex items-center gap-3">
                    <div className="text-sm font-semibold">Quick create action:</div>
                    <QuickAddMenu />
                  </div>
                  <Button
                    variant="chunky"
                    onClick={() => setRightPanelOpen(true)}
                    className="gap-2"
                  >
                    <SparklesIcon className="size-4 text-accent-purple" />
                    <span>Open assistant panel</span>
                  </Button>
                </div>

                <RightPanel
                  open={rightPanelOpen}
                  onOpenChange={setRightPanelOpen}
                  activeTab={rightPanelTab}
                  onTabChange={setRightPanelTab}
                >
                  <div className="space-y-4 text-sm">
                    <div className="rounded-md border border-border bg-tint/40 p-3 space-y-1">
                      <div className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                        <SparklesIcon className="size-3.5 text-accent-purple" />
                        <span>Hinglish Accounting Assistant</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Ask questions in plain English or Hinglish: "Total kitna tax banta hai?", "Show unpaid invoices".
                      </p>
                    </div>
                    <div className="flex flex-col gap-2">
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Suggested queries
                      </div>
                      <Button
                        variant="ghost"
                        className="justify-start text-left h-auto p-2 border border-border bg-card hover:border-primary/50 text-xs font-normal"
                        onClick={() => {}}
                      >
                        Which customers have overdue payments above ₹50,000?
                      </Button>
                      <Button
                        variant="ghost"
                        className="justify-start text-left h-auto p-2 border border-border bg-card hover:border-primary/50 text-xs font-normal"
                        onClick={() => {}}
                      >
                        Check if any purchase is missing supplier GSTIN
                      </Button>
                    </div>
                  </div>
                </RightPanel>
              </Section>

              <Section id="forms" title="Form controls">
                <div className="rounded-xl border border-border bg-card p-6">
                    <Form
                      className="grid gap-4 md:grid-cols-2"
                      onSubmit={(e) => e.preventDefault()}
                    >
                      <Field name="party">
                        <FieldLabel>Party name</FieldLabel>
                        <Input placeholder="Sharma Traders" required />
                        <FieldDescription>
                          As printed on the invoice.
                        </FieldDescription>
                        <FieldError>Party name is required.</FieldError>
                      </Field>
                      <Field>
                        <FieldLabel>Period</FieldLabel>
                        <Select defaultValue="90d" items={periods}>
                          <SelectTrigger aria-label="Period">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectPopup>
                            {periods.map((p) => (
                              <SelectItem key={p.value} value={p.value}>
                                {p.label}
                              </SelectItem>
                            ))}
                          </SelectPopup>
                        </Select>
                      </Field>
                      <Field>
                        <FieldLabel>Account (combobox)</FieldLabel>
                        <Combobox items={ledgers}>
                          <ComboboxInput
                            aria-label="Account"
                            placeholder="Select an account…"
                          />
                          <ComboboxPopup>
                            <ComboboxEmpty>No accounts found.</ComboboxEmpty>
                            <ComboboxList>
                              {(item: (typeof ledgers)[number]) => (
                                <ComboboxItem key={item.value} value={item}>
                                  {item.label}
                                </ComboboxItem>
                              )}
                            </ComboboxList>
                          </ComboboxPopup>
                        </Combobox>
                      </Field>
                      <Field>
                        <FieldLabel>Search (autocomplete)</FieldLabel>
                        <Autocomplete items={ledgers}>
                          <AutocompleteInput
                            aria-label="Search accounts"
                            placeholder="Search accounts…"
                          />
                          <AutocompletePopup>
                            <AutocompleteEmpty>
                              No accounts found.
                            </AutocompleteEmpty>
                            <AutocompleteList>
                              {(item: (typeof ledgers)[number]) => (
                                <AutocompleteItem key={item.value} value={item}>
                                  {item.label}
                                </AutocompleteItem>
                              )}
                            </AutocompleteList>
                          </AutocompletePopup>
                        </Autocomplete>
                      </Field>
                      <Field>
                        <FieldLabel>Quantity</FieldLabel>
                        <NumberField defaultValue={1} min={0}>
                          <NumberFieldGroup>
                            <NumberFieldDecrement />
                            <NumberFieldInput aria-label="Quantity" />
                            <NumberFieldIncrement />
                          </NumberFieldGroup>
                        </NumberField>
                      </Field>
                      <div className="flex flex-col justify-end gap-3">
                        <label className="flex items-center gap-2 text-sm">
                          <Switch defaultChecked />
                          Count each party once
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                          <Checkbox defaultChecked />
                          Include drafts
                        </label>
                      </div>
                      <div className="flex gap-2 md:col-span-2">
                        <Button type="submit">Save</Button>
                        <Button type="reset" variant="ghost">
                          Reset
                        </Button>
                      </div>
                    </Form>
                </div>
              </Section>

              <Section id="overlays" title="Overlays">
                <div className="flex flex-wrap gap-2">
                  <Dialog>
                    <DialogTrigger render={<Button variant="chunky" />}>
                      Dialog
                    </DialogTrigger>
                    <DialogPopup className="sm:max-w-sm">
                      <DialogHeader>
                        <DialogTitle>Rename company</DialogTitle>
                        <DialogDescription>
                          This changes the name shown on reports.
                        </DialogDescription>
                      </DialogHeader>
                      <DialogPanel>
                        <Field>
                          <FieldLabel>Company name</FieldLabel>
                          <Input defaultValue="Sharma Traders" />
                        </Field>
                      </DialogPanel>
                      <DialogFooter>
                        <DialogClose render={<Button variant="ghost" />}>
                          Cancel
                        </DialogClose>
                        <DialogClose render={<Button />}>Save</DialogClose>
                      </DialogFooter>
                    </DialogPopup>
                  </Dialog>
                  <Sheet>
                    <SheetTrigger render={<Button variant="outline" />}>
                      Sheet
                    </SheetTrigger>
                    <SheetPopup>
                      <SheetHeader>
                        <SheetTitle>Entry details</SheetTitle>
                        <SheetDescription>
                          SI-0001 · Sharma Traders
                        </SheetDescription>
                      </SheetHeader>
                      <SheetPanel className="text-sm">
                        Amount {formatINR("125000")}
                      </SheetPanel>
                      <SheetFooter>
                        <SheetClose render={<Button variant="ghost" />}>
                          Close
                        </SheetClose>
                      </SheetFooter>
                    </SheetPopup>
                  </Sheet>
                  <Drawer>
                    <DrawerTrigger render={<Button variant="outline" />}>
                      Drawer
                    </DrawerTrigger>
                    <DrawerPopup showBar>
                      <DrawerHeader className="text-center">
                        <DrawerTitle>Notifications</DrawerTitle>
                        <DrawerDescription>
                          You are all caught up.
                        </DrawerDescription>
                      </DrawerHeader>
                      <DrawerFooter
                        className="justify-center sm:justify-center"
                        variant="bare"
                      >
                        <DrawerClose render={<Button variant="outline" />}>
                          Close
                        </DrawerClose>
                      </DrawerFooter>
                    </DrawerPopup>
                  </Drawer>
                  <Popover>
                    <PopoverTrigger render={<Button variant="outline" />}>
                      Popover
                    </PopoverTrigger>
                    <PopoverPopup className="w-72">
                      <PopoverTitle className="text-base">
                        Setup checklist
                      </PopoverTitle>
                      <PopoverDescription>
                        1 of 6 steps complete.
                      </PopoverDescription>
                    </PopoverPopup>
                  </Popover>
                  <Menu>
                    <MenuTrigger render={<Button variant="outline" />}>
                      Menu
                      <ChevronDownIcon aria-hidden="true" />
                    </MenuTrigger>
                    <MenuPopup>
                      <MenuGroup>
                        <MenuGroupLabel>Create</MenuGroupLabel>
                        <MenuItem>
                          Sales invoice
                          <MenuShortcut>S</MenuShortcut>
                        </MenuItem>
                        <MenuItem>
                          Purchase bill
                          <MenuShortcut>P</MenuShortcut>
                        </MenuItem>
                      </MenuGroup>
                    </MenuPopup>
                  </Menu>
                  <Tooltip>
                    <TooltipTrigger render={<Button variant="outline" />}>
                      Tooltip
                    </TooltipTrigger>
                    <TooltipPopup>Amounts are in INR</TooltipPopup>
                  </Tooltip>
                  <Button
                    onClick={() =>
                      toastManager.add({
                        title: "Entry saved",
                        description: "SI-0001 posted to the day book.",
                      })
                    }
                    variant="outline"
                  >
                    Toast
                  </Button>
                  <CommandDialog
                    onOpenChange={setCommandOpen}
                    open={commandOpen}
                  >
                    <CommandDialogTrigger render={<Button variant="outline" />}>
                      <SearchIcon aria-hidden="true" />
                      Command
                      <KbdGroup>
                        <Kbd>Ctrl</Kbd>
                        <Kbd>K</Kbd>
                      </KbdGroup>
                    </CommandDialogTrigger>
                    <CommandDialogPopup>
                      <Command items={commands}>
                        <CommandInput placeholder="Search actions…" />
                        <CommandPanel>
                          <CommandEmpty>No results.</CommandEmpty>
                          <CommandList>
                            {(item: (typeof commands)[number]) => (
                              <CommandItem
                                key={item.value}
                                onClick={() => setCommandOpen(false)}
                                value={item.value}
                              >
                                {item.label}
                                <CommandShortcut>
                                  {item.shortcut}
                                </CommandShortcut>
                              </CommandItem>
                            )}
                          </CommandList>
                        </CommandPanel>
                      </Command>
                    </CommandDialogPopup>
                  </CommandDialog>
                </div>
              </Section>

              <Section id="misc" title="Toolbar, scroll area, skeleton, empty">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                      <Toolbar>
                        <ToolbarGroup>
                          <ToolbarButton
                            aria-label="Bold"
                            render={<Button size="icon-sm" variant="ghost" />}
                          >
                            <BoldIcon aria-hidden="true" />
                          </ToolbarButton>
                          <ToolbarButton
                            aria-label="Italic"
                            render={<Button size="icon-sm" variant="ghost" />}
                          >
                            <ItalicIcon aria-hidden="true" />
                          </ToolbarButton>
                          <ToolbarButton
                            aria-label="Underline"
                            render={<Button size="icon-sm" variant="ghost" />}
                          >
                            <UnderlineIcon aria-hidden="true" />
                          </ToolbarButton>
                        </ToolbarGroup>
                        <ToolbarSeparator />
                        <ToolbarGroup>
                          <ToolbarButton
                            render={<Button size="sm" variant="ghost" />}
                          >
                            Notes
                          </ToolbarButton>
                        </ToolbarGroup>
                      </Toolbar>
                      <ScrollArea className="h-32 rounded-lg border">
                        <ul className="flex flex-col gap-2 p-3 text-sm">
                          {Array.from({ length: 12 }, (_, i) => (
                            <li className="flex justify-between" key={i}>
                              <span>Day book entry {i + 1}</span>
                              <span className="tabular-nums">
                                {formatINR(`${(i + 1) * 1250}.00`)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </ScrollArea>
                      <div className="flex flex-col gap-2">
                        <Skeleton className="h-4 w-1/2" />
                        <Skeleton className="h-4 w-3/4" />
                        <Skeleton className="h-4 w-2/3" />
                      </div>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-4">
                    <Empty>
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <ReceiptIcon aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>No invoices yet</EmptyTitle>
                        <EmptyDescription>
                          Create your first sales invoice to see it here.
                        </EmptyDescription>
                      </EmptyHeader>
                      <EmptyContent>
                        <Button size="sm" variant="chunky">
                          <PlusIcon aria-hidden="true" />
                          New invoice
                        </Button>
                      </EmptyContent>
                    </Empty>
                  </div>
                </div>
              </Section>
              <Section id="typography-numerals" title="Typography scale & Indian numerals (U2, U8)">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-4">
                    <div className="text-title">Page title (20/28 semibold)</div>
                    <div className="text-section">Section heading (16/24 semibold)</div>
                    <div className="text-body">Body copy (14/20 regular) ? plain English, verbs first.</div>
                    <div className="text-table">Table cell text (13/20 regular)</div>
                    <div className="text-meta">Meta helper text (12/16 muted)</div>
                    <div className="text-th">TABLE HEADER (11/16 UPPERCASE)</div>
                    <div className="text-kpi"><Money value="1234567.50" /></div>
                  </div>
                  <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 text-sm">
                    <div className="flex justify-between"><span>Indian grouping:</span><Money value="1234567.50" /></div>
                    <div className="flex justify-between"><span>Compact Lakh/Crore:</span><Money value="4825050" compact /></div>
                    <div className="flex justify-between"><span>Negative loss/owed:</span><Money value="-18450.25" /></div>
                    <div className="flex justify-between"><span>Opening value guard (no negative):</span><Money value="-500.00" allowNegative={false} /></div>
                    <div className="flex justify-between"><span>Quantity with expanded unit:</span><Qty value="1250" unit="PCS" expandUnit decimals={0} /></div>
                    <div className="flex justify-between"><span>GST rate percent:</span><Percent value="18" /></div>
                    <div className="flex justify-between"><span>Date (dd/mm/yyyy):</span><DateText value="2026-11-01" /></div>
                  </div>
                </div>
              </Section>
              <Section id="layers" title="3-Layer system & Code">
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-md border border-border bg-background p-4 text-sm">
                    <div className="font-semibold">L0 Canvas (--background)</div>
                    <p className="text-muted-foreground text-xs">Warm stone shell behind sidebar and 4px frame gutter.</p>
                  </div>
                  <div className="rounded-md border border-border bg-surface p-4 text-sm">
                    <div className="font-semibold">L1 Frame (--surface)</div>
                    <p className="text-muted-foreground text-xs">Crisp white work surface. No nested bordered containers.</p>
                  </div>
                  <div className="rounded-md border border-border bg-tint p-4 text-sm">
                    <div className="font-semibold">L2 Tint (--tint)</div>
                    <p className="text-muted-foreground text-xs">Table headers, active nav, and <Code>IRN-8f92a1c4</Code> chips.</p>
                  </div>
                </div>
              </Section>

                <Section id="extended-controls" title="Additional input patterns">
                  <div className="mt-4 rounded-md border border-border bg-card p-4">
                    <div className="text-section mb-3">
                      Attachment & invoice upload
                    </div>
                  </div>

                  <div className="mt-4 rounded-md border border-border bg-card p-4 space-y-4">
                    <div className="text-section">
                      Indisoftpro Admin Controls & Form System
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-foreground">
                          Money Input (Shorthand: 5k, 2.5L, 1cr)
                        </label>
                        <MoneyInput
                          value={moneyInputValue}
                          onChange={setMoneyInputValue}
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-medium text-foreground">
                          Quantity with Attached Unit Selector
                        </label>
                        <QuantityInput
                          value={qtyInputValue}
                          onChange={setQtyInputValue}
                          unit={qtyUnitValue}
                          onUnitChange={setQtyUnitValue}
                          units={["PCS", "BOX", "KG", "MTR", "NOS"]}
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-medium text-foreground">
                          GST Rate %
                        </label>
                        <PercentInput
                          value={percentInputValue}
                          onChange={setPercentInputValue}
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-medium text-foreground">
                          Property Pill Select (Right Column)
                        </label>
                        <PillSelect
                          label="Type"
                          value={pillTypeValue}
                          onChange={setPillTypeValue}
                          options={[
                            { value: "Raw Materials", label: "Raw Materials" },
                            {
                              value: "Finished Goods",
                              label: "Finished Goods",
                            },
                            { value: "Services", label: "Services" },
                          ]}
                        />
                      </div>

                      <div className="space-y-1 md:col-span-2">
                        <label className="text-xs font-medium text-foreground">
                          Multi-select Tags
                        </label>
                        <MultiSelect
                          value={selectedTags}
                          onChange={setSelectedTags}
                          options={[
                            { value: "taxable", label: "Taxable" },
                            { value: "fast-moving", label: "Fast moving" },
                            { value: "featured", label: "Featured" },
                            { value: "discounted", label: "Discounted" },
                            { value: "seasonal", label: "Seasonal" },
                          ]}
                          placeholder="Select tags..."
                        />
                      </div>

                      <div className="space-y-1 md:col-span-2 flex items-center gap-3 pt-2">
                        <Button variant="primary">
                          Primary Action
                        </Button>
                        <Button variant="secondary">Secondary Action</Button>
                      </div>
                    </div>

                    <div className="space-y-4 border-t border-border pt-4">
                      {ispBannerVisible && (
                        <IspBanner
                          tone="info"
                          title="E-Invoice Filing Window Open"
                          onDismiss={() => setIspBannerVisible(false)}
                        >
                          Generate IRN references for B2B sales above the
                          threshold before monthly GSTR-1 reconciliation.
                        </IspBanner>
                      )}

                      <IspCard
                        title="Tax Registration & Supply Defaults"
                        description="Self-hosted admin card, field controls, and dense data table"
                        footer={
                          <span>
                            Updates apply immediately to newly created tax
                            invoices.
                          </span>
                        }
                      >
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                          <IspTextField
                            label="Registered Trade Name"
                            value={ispPartyName}
                            onChange={setIspPartyName}
                            required
                            helpText="Printed on B2B tax invoices."
                          />
                          <IspSelectField
                            label="Place of Supply"
                            value={ispStateCode}
                            onChange={setIspStateCode}
                            options={[
                              { value: "27", label: "27 - Maharashtra" },
                              { value: "07", label: "07 - Delhi" },
                              { value: "29", label: "29 - Karnataka" },
                              { value: "33", label: "33 - Tamil Nadu" },
                            ]}
                            helpText="Determines CGST/SGST vs IGST split."
                          />
                          <IspComboboxField
                            label="Default Sales Category"
                            value={ispAccountCode}
                            onChange={setIspAccountCode}
                            options={[
                              {
                                value: "sales-gst",
                                label: "Local Taxable Sales",
                                meta: "Output CGST + SGST",
                              },
                              {
                                value: "sales-igst",
                                label: "Interstate Taxable Sales",
                                meta: "Output IGST",
                              },
                              {
                                value: "export-zero",
                                label: "Zero-Rated Exports",
                                meta: "Without payment of tax",
                              },
                            ]}
                            helpText="Maps taxable value during filing."
                          />
                        </div>
                      </IspCard>

                      <IspDataTable
                        rowKey={(row) => String(row.invoice)}
                        columns={[
                          { key: "invoice", header: "Invoice #" },
                          { key: "gstin", header: "Customer GSTIN" },
                          {
                            key: "amount",
                            header: "Amount",
                            numeric: true,
                            render: (row) => (
                              <Money value={String(row.amount)} tabular />
                            ),
                          },
                          {
                            key: "status",
                            header: "Status",
                            render: (row) => (
                              <Badge
                                variant={
                                  row.status === "Paid"
                                    ? "success-light"
                                    : "warning-light"
                                }
                              >
                                {String(row.status)}
                              </Badge>
                            ),
                          },
                        ]}
                        rows={[
                          {
                            invoice: "INV-2026-001",
                            gstin: "27AABCU9603R1ZM",
                            amount: "45000.00",
                            status: "Paid",
                          },
                          {
                            invoice: "INV-2026-002",
                            gstin: "06AAKCS1234F1Z5",
                            amount: "18500.00",
                            status: "Pending",
                          },
                        ]}
                      />
                    </div>
                    <FileDrop />
                  </div>
                </Section>

                <Section id="patterns" title="Page & layout patterns (STEP 2)">
                  <PatternSection
                    id="entry-layout-preview"
                    title="Transaction entry layout"
                    description="880px main column + 320px summary rail"
                  >
                    <EntryLayout
                      rail={
                        <div className="rounded-md border border-border bg-card p-4 space-y-3">
                          <div className="text-section">Summary</div>
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">
                              Subtotal:
                            </span>
                            <Money value="50000.00" />
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">
                              GST (18%):
                            </span>
                            <Money value="9000.00" />
                          </div>
                          <div className="border-t border-border pt-2 flex justify-between font-semibold">
                            <span>Total:</span>
                            <Money value="59000.00" />
                          </div>
                          <Button className="w-full" variant="chunky">
                            Save draft
                          </Button>
                        </div>
                      }
                    >
                      <div className="rounded-md border border-border bg-card p-6 space-y-4">
                        <div className="text-section">Sales invoice fields</div>
                        <p className="text-meta text-muted-foreground">
                          Customer, date, payment terms, and line items table
                          sit directly on the form without nested containers.
                        </p>
                      </div>
                    </EntryLayout>
                  </PatternSection>

                  <DetailSheet
                    open={sheetOpen}
                    onOpenChange={setSheetOpen}
                    title="Invoice SI-0001 details"
                    description="Created 2 days ago for Sharma Traders"
                    footer={
                      <div className="flex justify-end gap-2 w-full">
                        <Button
                          variant="ghost"
                          onClick={() => setSheetOpen(false)}
                        >
                          Close
                        </Button>
                        <Button variant="chunky">Print PDF</Button>
                      </div>
                    }
                  >
                    <div className="space-y-4 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Status:</span>
                        <Badge variant="success">Posted</Badge>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Amount:</span>
                        <Money value="125000.00" />
                      </div>
                    </div>
                  </DetailSheet>

                {/* Plans & Subscription Fixtures (Twins 07 & 09) */}
                <PatternSection
                  id="plans-fixture"
                  title="Plans & Subscription (Twin 07 & 09 Fixtures)"
                  description="Reference-twinned 4-tier plan cards, feature comparison table, and two-pane subscribe modal (gated behind BILLING_ENABLED in production routes)."
                >
                  <div className="space-y-8">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="text-xl font-semibold tracking-tight text-foreground">
                          Choose the plan for your business
                        </h2>
                        <p className="text-sm text-muted-foreground mt-0.5">
                          Switch plans anytime. Every plan includes a 14-day risk-free trial.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setSubscribeModalOpen(true)}
                        className="rounded-md h-8 px-5 font-medium border border-border"
                      >
                        Open Subscribe Modal
                      </Button>
                    </div>

                    {/* 4-Card Plan Grid (Twin 07) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
                      {/* Card 1: Basic */}
                      <div className="rounded-xl border border-border bg-card p-6 flex flex-col justify-between space-y-6">
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-foreground">Basic</h3>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-2xs font-medium bg-surface-secondary border border-border text-foreground">
                              14-day trial
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground min-h-[32px]">
                            Everything you need to create invoices, track stock and file GST.
                          </p>
                          <div className="space-y-1">
                            <div className="text-3xl font-bold tracking-tight text-foreground">₹999</div>
                            <div className="text-2xs text-muted-foreground uppercase font-medium">INR / month</div>
                          </div>
                        </div>

                        <div className="space-y-6">
                          <Button
                            type="button"
                            className="w-full h-8 rounded-md bg-primary text-primary-foreground font-semibold shadow-(--p-shadow-100) hover:opacity-90"
                            onClick={() => setSubscribeModalOpen(true)}
                          >
                            Try Basic
                          </Button>

                          <div className="border-t border-border pt-4 space-y-2.5">
                            <div className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">Features:</div>
                            <ul className="space-y-2 text-xs text-foreground">
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>1 user license</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Unlimited entries</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Standard GST returns</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Bank statement import</span>
                              </li>
                            </ul>
                          </div>
                        </div>
                      </div>

                      {/* Card 2: Grow (Popular) */}
                      <div className="rounded-xl border-2 border-foreground bg-card p-6 flex flex-col justify-between space-y-6 relative shadow-(--p-shadow-100)">
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-foreground">Grow</h3>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-2xs font-semibold bg-foreground text-background">
                              Most popular
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground min-h-[32px]">
                            For growing retail and wholesale businesses needing collaboration.
                          </p>
                          <div className="space-y-1">
                            <div className="text-3xl font-bold tracking-tight text-foreground">₹1,999</div>
                            <div className="text-2xs text-muted-foreground uppercase font-medium">INR / month</div>
                          </div>
                        </div>

                        <div className="space-y-6">
                          <Button
                            type="button"
                            className="w-full h-8 rounded-md bg-primary text-primary-foreground font-semibold shadow-(--p-shadow-100) hover:opacity-90"
                            onClick={() => setSubscribeModalOpen(true)}
                          >
                            Try Grow
                          </Button>

                          <div className="border-t border-border pt-4 space-y-2.5">
                            <div className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">Everything in Basic, plus:</div>
                            <ul className="space-y-2 text-xs text-foreground">
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>3 team members</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>E-invoicing & E-way bills</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Multi-godown inventory</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Automated reconciliation</span>
                              </li>
                            </ul>
                          </div>
                        </div>
                      </div>

                      {/* Card 3: Advanced */}
                      <div className="rounded-xl border border-border bg-card p-6 flex flex-col justify-between space-y-6">
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-foreground">Advanced</h3>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-2xs font-medium bg-surface-secondary border border-border text-foreground">
                              14-day trial
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground min-h-[32px]">
                            For high-volume retail chains and multi-branch operations.
                          </p>
                          <div className="space-y-1">
                            <div className="text-3xl font-bold tracking-tight text-foreground">₹3,999</div>
                            <div className="text-2xs text-muted-foreground uppercase font-medium">INR / month</div>
                          </div>
                        </div>

                        <div className="space-y-6">
                          <Button
                            type="button"
                            className="w-full h-8 rounded-md bg-primary text-primary-foreground font-semibold shadow-(--p-shadow-100) hover:opacity-90"
                            onClick={() => setSubscribeModalOpen(true)}
                          >
                            Try Advanced
                          </Button>

                          <div className="border-t border-border pt-4 space-y-2.5">
                            <div className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">Everything in Grow, plus:</div>
                            <ul className="space-y-2 text-xs text-foreground">
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>10 team members</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Audit trail & history</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Custom role permissions</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Priority email support</span>
                              </li>
                            </ul>
                          </div>
                        </div>
                      </div>

                      {/* Card 4: Plus */}
                      <div className="rounded-xl border border-border bg-card p-6 flex flex-col justify-between space-y-6">
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-foreground">Plus</h3>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-2xs font-medium bg-surface-secondary border border-border text-foreground">
                              Enterprise
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground min-h-[32px]">
                            Custom multi-branch enterprise setup with dedicated account managers.
                          </p>
                          <div className="space-y-1">
                            <div className="text-3xl font-bold tracking-tight text-foreground">₹7,999</div>
                            <div className="text-2xs text-muted-foreground uppercase font-medium">INR / month</div>
                          </div>
                        </div>

                        <div className="space-y-6">
                          <Button
                            type="button"
                            className="w-full h-8 rounded-md bg-primary text-primary-foreground font-semibold shadow-(--p-shadow-100) hover:opacity-90"
                            onClick={() => setSubscribeModalOpen(true)}
                          >
                            Contact sales
                          </Button>

                          <div className="border-t border-border pt-4 space-y-2.5">
                            <div className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">Enterprise features:</div>
                            <ul className="space-y-2 text-xs text-foreground">
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Unlimited team members</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Multi-branch consolidation</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Direct accountant portal</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <CheckIcon className="size-4 text-foreground shrink-0 mt-0.5" />
                                <span>Dedicated phone support</span>
                              </li>
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Compare Plans Table Header & Rows */}
                    <div className="rounded-xl border border-border bg-card overflow-hidden">
                      <div className="p-5 border-b border-border bg-surface-secondary">
                        <h3 className="text-base font-semibold text-foreground">Compare all features</h3>
                      </div>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow className="border-b border-border text-muted-foreground">
                              <TableHead className="p-4 font-medium">Capability</TableHead>
                              <TableHead className="p-4 font-medium text-center">Basic</TableHead>
                              <TableHead className="p-4 font-medium text-center">Grow</TableHead>
                              <TableHead className="p-4 font-medium text-center">Advanced</TableHead>
                              <TableHead className="p-4 font-medium text-center">Plus</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody className="divide-y divide-border">
                            <TableRow>
                              <TableCell className="p-4 font-medium text-foreground">Included users</TableCell>
                              <TableCell className="p-4 text-center text-muted-foreground">1</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">3</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">10</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Unlimited</TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="p-4 font-medium text-foreground">E-invoicing & E-way bills</TableCell>
                              <TableCell className="p-4 text-center text-muted-foreground">—</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Included</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Included</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Included</TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="p-4 font-medium text-foreground">Multi-godown stock</TableCell>
                              <TableCell className="p-4 text-center text-muted-foreground">—</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Included</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Included</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Included</TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="p-4 font-medium text-foreground">Bank auto-reconciliation</TableCell>
                              <TableCell className="p-4 text-center text-muted-foreground">Manual</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Automated</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Automated</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">Dedicated sync</TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="p-4 font-medium text-foreground">Support response SLA</TableCell>
                              <TableCell className="p-4 text-center text-muted-foreground">48 hours</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">24 hours</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">4 hours</TableCell>
                              <TableCell className="p-4 text-center text-foreground font-medium">1 hour / Dedicated</TableCell>
                            </TableRow>
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  </div>
                </PatternSection>

                {/* Two-Pane Subscribe Modal (Twin 09 Fixture) */}
                <SubscribeModal open={subscribeModalOpen} onOpenChange={setSubscribeModalOpen} />

                <DetailSheet
                  open={sheetOpen}
                  onOpenChange={setSheetOpen}
                  title="Invoice SI-0001 details"
                  description="Created 2 days ago for Sharma Traders"
                  footer={
                    <div className="flex justify-end gap-2 w-full">
                      <Button variant="ghost" onClick={() => setSheetOpen(false)}>
                        Close
                      </Button>
                    </div>
                  }
                >
                  <div className="space-y-4 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Status:</span>
                      <Badge variant="success">Posted</Badge>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Amount:</span>
                      <Money value="125000.00" />
                    </div>
                  </div>
                </DetailSheet>

                <QuickDialog
                  open={dialogOpen}
                  onOpenChange={setDialogOpen}
                  title="Quick add customer"
                  description="Add basic contact info to keep moving."
                  onMoreDetails={() => {
                    setSheetOpen(true);
                  }}
                  primaryAction={
                    <Button variant="chunky" onClick={() => setDialogOpen(false)}>
                      Save customer
                    </Button>
                  }
                >
                  <div className="space-y-3 text-sm">
                    <Input placeholder="Business or person name" />
                    <Input placeholder="Phone number (10 digits)" />
                  </div>
                </QuickDialog>
              </Section>
            </main>
  );
}
