"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatINR } from "@indisoftpro/i18n";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Tabs, TabsList, TabsTab } from "@indisoftpro/ui/components/ui/tabs";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectPopup,
  SelectItem,
} from "@indisoftpro/ui/components/ui/select";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  MenuSeparator,
} from "@indisoftpro/ui/components/ui/menu";
import {
  PlusIcon,
  SearchIcon,
  ReceiptIcon,
  MoreHorizontalIcon,
  FileTextIcon,
  CopyIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";

interface VoucherRow {
  id: string;
  voucherNumber: string;
  voucherType: string;
  date: string;
  narration: string | null;
  status: string;
  partyName: string | null;
  totalAmount: string;
  createdAt?: string | Date;
}

interface VouchersListClientProps {
  initialVouchers: VoucherRow[];
  totalCount: number;
}

const TAB_OPTIONS = [
  { value: "all", label: "All vouchers" },
  { value: "sales_receipt", label: "Sales & Receipts" },
  { value: "purchase_payment", label: "Purchases & Payments" },
  { value: "journal_contra", label: "Journals & Contras" },
  { value: "drafts", label: "Drafts" },
];

const VOUCHER_TYPE_MAP: Record<
  string,
  { label: string; badgeVariant: "default" | "secondary" | "info" | "outline" }
> = {
  sales: { label: "Sales", badgeVariant: "info" },
  purchase: { label: "Purchase", badgeVariant: "secondary" },
  payment: { label: "Payment", badgeVariant: "outline" },
  receipt: { label: "Receipt", badgeVariant: "default" },
  journal: { label: "Journal", badgeVariant: "secondary" },
  contra: { label: "Contra", badgeVariant: "outline" },
  credit_note: { label: "Credit Note", badgeVariant: "info" },
  debit_note: { label: "Debit Note", badgeVariant: "secondary" },
  delivery_note: { label: "Delivery Note", badgeVariant: "outline" },
  receipt_note: { label: "Receipt Note", badgeVariant: "outline" },
  stock_journal: { label: "Stock Journal", badgeVariant: "outline" },
  memorandum: { label: "Memorandum", badgeVariant: "outline" },
};

function formatRelativeTime(dateStr?: string | Date) {
  if (!dateStr) return "recently";
  const date = new Date(dateStr);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins} min ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
}

export function VouchersListClient({
  initialVouchers,
  totalCount,
}: VouchersListClientProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());

  // Filter vouchers locally for instantaneous UI responsiveness
  const filteredVouchers = useMemo(() => {
    return initialVouchers.filter((v) => {
      // Tab filter
      if (activeTab === "sales_receipt") {
        if (
          v.voucherType !== "sales" &&
          v.voucherType !== "receipt" &&
          v.voucherType !== "credit_note"
        ) {
          return false;
        }
      } else if (activeTab === "purchase_payment") {
        if (
          v.voucherType !== "purchase" &&
          v.voucherType !== "payment" &&
          v.voucherType !== "debit_note"
        ) {
          return false;
        }
      } else if (activeTab === "journal_contra") {
        if (
          v.voucherType !== "journal" &&
          v.voucherType !== "contra" &&
          v.voucherType !== "stock_journal"
        ) {
          return false;
        }
      } else if (activeTab === "drafts") {
        if (v.status !== "draft") return false;
      }

      // Type filter
      if (selectedType !== "all" && v.voucherType !== selectedType) {
        return false;
      }

      // Status filter
      if (selectedStatus !== "all" && v.status !== selectedStatus) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchNum = v.voucherNumber?.toLowerCase().includes(q);
        const matchParty = v.partyName?.toLowerCase().includes(q);
        const matchNarration = v.narration?.toLowerCase().includes(q);
        if (!matchNum && !matchParty && !matchNarration) return false;
      }

      return true;
    });
  }, [initialVouchers, activeTab, selectedType, selectedStatus, searchQuery]);

  // Checkbox handlers
  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedRowIds(new Set(filteredVouchers.map((v) => v.id)));
    } else {
      setSelectedRowIds(new Set());
    }
  };

  const handleToggleRow = (id: string) => {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Grand totals of filtered vouchers
  let totalAmountSum = 0;
  for (const v of filteredVouchers) {
    totalAmountSum += parseFloat(v.totalAmount || "0");
  }

  return (
    <div className="flex flex-col gap-4 px-5 py-4">
      {/* Top Header Bar (PostHog Style) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ReceiptIcon className="size-5" />

            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Vouchers
            </h1>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Track, analyze, and manage accounting vouchers and sequential day
            book registers.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link href="/vouchers/new">
            {/* PostHog CTA Button with Amber Edge */}
            <Button
              size="sm"
              className="border-b-3 border-b-button-edge border-button-border gap-1.5 font-medium shadow-xs"
            >
              <PlusIcon className="size-4" />
              <span>+ New voucher</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Tabs with PostHog Orange Underline */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => val && setActiveTab(val)}
        className="w-full"
      >
        <TabsList
          variant="underline"
          className="w-full justify-start border-b border-border"
        >
          {TAB_OPTIONS.map((tab) => (
            <TabsTab
              key={tab.value}
              value={tab.value}
              className="text-xs font-medium px-4 py-2"
            >
              {tab.label}
            </TabsTab>
          ))}
        </TabsList>
      </Tabs>

      {/* Filter & Search Toolbar (PostHog Image 1 Style) */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
          {/* Search Input */}
          <div className="relative w-72">
            <SearchIcon className="absolute left-2.5 top-2.5 size-4 text-muted-foreground pointer-events-none" />
            <Input
              size="sm"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search vouchers, numbers, or parties..."
              className="pl-9 h-9 bg-card"
            />
          </div>

          {/* Type Dropdown */}
          <div className="w-40">
            <Select
              value={selectedType}
              onValueChange={(val) => val && setSelectedType(val)}
            >
              <SelectTrigger size="sm" className="h-9 bg-card">
                <SelectValue placeholder="All types" />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="sales">Sales</SelectItem>
                <SelectItem value="purchase">Purchase</SelectItem>
                <SelectItem value="payment">Payment</SelectItem>
                <SelectItem value="receipt">Receipt</SelectItem>
                <SelectItem value="journal">Journal</SelectItem>
                <SelectItem value="contra">Contra</SelectItem>
                <SelectItem value="credit_note">Credit Note</SelectItem>
                <SelectItem value="debit_note">Debit Note</SelectItem>
              </SelectPopup>
            </Select>
          </div>

          {/* Status Dropdown */}
          <div className="w-36">
            <Select
              value={selectedStatus}
              onValueChange={(val) => val && setSelectedStatus(val)}
            >
              <SelectTrigger size="sm" className="h-9 bg-card">
                <SelectValue placeholder="All status" />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="all">All status</SelectItem>
                <SelectItem value="posted">Posted</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="reversed">Reversed</SelectItem>
                <SelectItem value="amended">Amended</SelectItem>
              </SelectPopup>
            </Select>
          </div>
        </div>

        {/* Selected count info */}
        {selectedRowIds.size > 0 && (
          <div className="flex items-center gap-2">
            <Badge variant="outline" size="sm" className="font-mono text-xs">
              {selectedRowIds.size} selected
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedRowIds(new Set())}
              className="text-xs h-7"
            >
              Deselect
            </Button>
          </div>
        )}
      </div>

      {/* Spreadsheet Data Table (PostHog Image 1 + Image 2) */}
      <div className="rounded-lg border border-border bg-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-border bg-surface text-left">
                {/* Select All Checkbox */}
                <th className="py-2.5 px-3 w-10 border-r border-border/60 text-center">
                  <Checkbox
                    checked={
                      filteredVouchers.length > 0 &&
                      selectedRowIds.size === filteredVouchers.length
                    }
                    onCheckedChange={(checked) =>
                      handleToggleSelectAll(Boolean(checked))
                    }
                    aria-label="Select all vouchers"
                  />
                </th>

                {/* Voucher Number & Name */}
                <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wide text-[11px] border-r border-border/60">
                  <span className="flex items-center gap-1.5">
                    Voucher Number & Party
                    <span className="rounded bg-muted px-1 py-0.5 text-[9px] font-mono text-muted-foreground">
                      String
                    </span>
                  </span>
                </th>

                {/* Type */}
                <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wide text-[11px] w-28 border-r border-border/60">
                  <span className="flex items-center gap-1.5">
                    Type
                    <span className="rounded bg-muted px-1 py-0.5 text-[9px] font-mono text-muted-foreground">
                      Option
                    </span>
                  </span>
                </th>

                {/* Date */}
                <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wide text-[11px] w-32 border-r border-border/60">
                  <span className="flex items-center gap-1.5">
                    Date
                    <span className="rounded bg-muted px-1 py-0.5 text-[9px] font-mono text-muted-foreground">
                      Date
                    </span>
                  </span>
                </th>

                {/* Particulars / Narration */}
                <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wide text-[11px] border-r border-border/60">
                  <span className="flex items-center gap-1.5">
                    Particulars / Narration
                    <span className="rounded bg-muted px-1 py-0.5 text-[9px] font-mono text-muted-foreground">
                      Text
                    </span>
                  </span>
                </th>

                {/* Total Amount */}
                <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wide text-[11px] w-36 border-r border-border/60 text-right">
                  <span className="flex items-center justify-end gap-1.5">
                    Amount (₹)
                    <span className="rounded bg-muted px-1 py-0.5 text-[9px] font-mono text-muted-foreground">
                      Currency
                    </span>
                  </span>
                </th>

                {/* Status */}
                <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wide text-[11px] w-28 border-r border-border/60 text-center">
                  <span className="flex items-center justify-center gap-1.5">
                    Status
                    <span className="rounded bg-muted px-1 py-0.5 text-[9px] font-mono text-muted-foreground">
                      Badge
                    </span>
                  </span>
                </th>

                {/* Actions */}
                <th className="py-2.5 px-2 w-10 text-center"></th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border/60 bg-background">
              {filteredVouchers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <EmptyScene
                      icon={SearchIcon}
                      title="No vouchers found"
                      description="No transactions match your search and filter criteria. Record a new voucher or reset filters."
                      action="Record Voucher"
                      actionHref="/vouchers/new"
                    />
                  </td>
                </tr>
              ) : (
                filteredVouchers.map((v) => {
                  const isSelected = selectedRowIds.has(v.id);
                  const isDraft = v.status === "draft";
                  const typeMeta = VOUCHER_TYPE_MAP[v.voucherType] || {
                    label: v.voucherType,
                    badgeVariant: "outline",
                  };

                  return (
                    <tr
                      key={v.id}
                      className={`transition-colors ${
                        isDraft
                          ? "bg-amber-500/5 hover:bg-amber-500/10 dark:bg-amber-500/10"
                          : isSelected
                            ? "bg-accent/40 hover:bg-accent/50"
                            : "hover:bg-muted/30"
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-2 px-3 border-r border-border/60 text-center">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => handleToggleRow(v.id)}
                          aria-label={`Select ${v.voucherNumber}`}
                        />
                      </td>

                      {/* Number & Party Name */}
                      <td className="py-2 px-3 border-r border-border/60">
                        <Link
                          href={`/vouchers/${v.id}`}
                          className="flex items-center gap-2 group"
                        >
                          <FileTextIcon className="size-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-semibold text-foreground group-hover:text-primary transition-colors text-xs">
                                {v.voucherNumber}
                              </span>
                              {isDraft && (
                                <span className="rounded bg-amber-500/20 text-amber-700 dark:text-amber-400 font-semibold px-1 py-0.2 text-[9px]">
                                  Draft
                                </span>
                              )}
                            </div>
                            {v.partyName && (
                              <span className="text-[11px] text-muted-foreground truncate">
                                {v.partyName}
                              </span>
                            )}
                          </div>
                        </Link>
                      </td>

                      {/* Type Badge */}
                      <td className="py-2 px-3 border-r border-border/60">
                        <Badge
                          variant={typeMeta.badgeVariant}
                          size="sm"
                          className="capitalize text-[11px] font-medium"
                        >
                          {typeMeta.label}
                        </Badge>
                      </td>

                      {/* Date */}
                      <td className="py-2 px-3 border-r border-border/60">
                        <div className="flex flex-col">
                          <span className="font-mono text-xs text-foreground">
                            {v.date}
                          </span>
                          {v.createdAt && (
                            <span className="text-[10px] text-muted-foreground">
                              {formatRelativeTime(v.createdAt)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Particulars / Narration */}
                      <td className="py-2 px-3 border-r border-border/60">
                        <span className="text-xs text-muted-foreground truncate max-w-xs block">
                          {v.narration || "No narration"}
                        </span>
                      </td>

                      {/* Amount */}
                      <td className="py-2 px-3 border-r border-border/60 text-right">
                        <span className="font-mono font-semibold text-foreground text-xs tabular-nums">
                          ₹{formatINR(v.totalAmount || "0.00")}
                        </span>
                      </td>

                      {/* Status Badge */}
                      <td className="py-2 px-3 border-r border-border/60 text-center">
                        {v.status === "posted" && (
                          <Badge
                            variant="success"
                            size="sm"
                            className="capitalize"
                          >
                            Posted
                          </Badge>
                        )}
                        {v.status === "draft" && (
                          <Badge
                            variant="warning"
                            size="sm"
                            className="capitalize"
                          >
                            Draft
                          </Badge>
                        )}
                        {v.status === "reversed" && (
                          <Badge
                            variant="destructive"
                            size="sm"
                            className="capitalize"
                          >
                            Reversed
                          </Badge>
                        )}
                        {v.status === "amended" && (
                          <Badge
                            variant="info"
                            size="sm"
                            className="capitalize"
                          >
                            Amended
                          </Badge>
                        )}
                      </td>

                      {/* Row Action Menu */}
                      <td className="py-2 px-2 text-center">
                        <Menu>
                          <MenuTrigger
                            render={
                              <button
                                type="button"
                                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                              >
                                <MoreHorizontalIcon className="size-4" />
                              </button>
                            }
                          />
                          <MenuPopup align="end" className="text-xs w-44">
                            <MenuItem
                              onClick={() => router.push(`/vouchers/${v.id}`)}
                            >
                              <span>View voucher details</span>
                            </MenuItem>
                            {isDraft && (
                              <MenuItem
                                onClick={() => router.push(`/vouchers/${v.id}`)}
                              >
                                <span>Edit draft voucher</span>
                              </MenuItem>
                            )}
                            <MenuSeparator />
                            <MenuItem
                              onClick={() => {
                                navigator.clipboard.writeText(v.voucherNumber);
                              }}
                            >
                              <CopyIcon className="size-3.5 mr-1.5" />
                              <span>Copy voucher #</span>
                            </MenuItem>
                          </MenuPopup>
                        </Menu>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Summary Footer */}
        <div className="border-t border-border bg-surface px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            <span>
              Showing <strong>{filteredVouchers.length}</strong> of{" "}
              <strong>{totalCount}</strong> vouchers
            </span>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-muted-foreground">Filtered Total:</span>
            <span className="font-mono font-bold text-foreground text-sm tabular-nums">
              ₹{formatINR(totalAmountSum.toFixed(2))}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
