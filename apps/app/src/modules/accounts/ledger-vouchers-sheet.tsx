"use client";
"use no memo";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import { formatVoucherType } from "@coridawn/contracts";
import type {
  LedgerRow,
  LedgerVoucherEntryRow,
} from "@coridawn/services/accounts";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  DataTable,
  type DataTableColumn,
} from "@coridawn/ui/components/ui/data-table";
import { ReferenceCell } from "@coridawn/ui/components/ui/reference-cell";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  BookOpenIcon,
  EditIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Sheet,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { getLedgerVouchersAction } from "@/app/(shell)/accounts/actions";

export type LedgerDrillTarget = {
  ledger: LedgerRow;
  groupName: string;
};

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="truncate text-sm font-medium text-foreground tabular-nums">
        {children}
      </span>
    </div>
  );
}

export function LedgerVouchersSheet({
  target,
  onOpenChange,
  canWrite = false,
  onEditLedger,
  onEditOpeningBalance,
}: {
  target: LedgerDrillTarget | null;
  onOpenChange: (open: boolean) => void;
  canWrite?: boolean;
  onEditLedger?: (ledger: LedgerRow, groupId: string) => void;
  onEditOpeningBalance?: (ledger: LedgerRow) => void;
}) {
  const [entries, setEntries] = useState<LedgerVoucherEntryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (accountId: string) => {
    setLoading(true);
    setError(null);
    const res = await getLedgerVouchersAction(accountId);
    if (!res.ok) {
      setError(res.error);
      setEntries([]);
    } else {
      setEntries(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (target?.ledger.id) {
      void load(target.ledger.id);
    } else {
      setEntries([]);
      setError(null);
    }
  }, [target, load]);

  const totals = useMemo(() => {
    let debit = new Decimal(0);
    let credit = new Decimal(0);
    for (const entry of entries) {
      debit = debit.plus(entry.debit || "0");
      credit = credit.plus(entry.credit || "0");
    }
    return {
      debit: debit.toFixed(2),
      credit: credit.toFixed(2),
    };
  }, [entries]);

  const columns = useMemo<DataTableColumn<LedgerVoucherEntryRow>[]>(
    () => [
      {
        id: "date",
        header: "Date",
        dataType: "date",
        sortable: true,
        sortValue: (row) => row.date,
        width: 112,
        cell: (row) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            {row.date}
          </span>
        ),
        footer: (
          <span className="text-xs font-medium text-foreground">
            {entries.length} posted
          </span>
        ),
      },
      {
        id: "voucher",
        header: "Voucher",
        dataType: "reference",
        sortable: true,
        sortValue: (row) => row.voucherNumber,
        cell: (row) => (
          <div className="flex flex-col gap-0.5">
            <ReferenceCell
              href={`/vouchers/${row.voucherId}`}
              variant="inline"
              label={`Open voucher ${row.voucherNumber}`}
            >
              {row.voucherNumber}
            </ReferenceCell>
            <div className="flex items-center gap-1.5">
              <Badge variant="outline">
                {formatVoucherType(row.voucherType, "founder")}
              </Badge>
              {row.narration && (
                <span className="truncate text-xs text-muted-foreground">
                  {row.narration}
                </span>
              )}
            </div>
          </div>
        ),
      },
      {
        id: "debit",
        header: "Debit",
        dataType: "currency",
        align: "right",
        sortable: true,
        sortValue: (row) => row.debit,
        width: 118,
        cell: (row) => <Money value={row.debit} zeroAsDash />,
        footer: <Money value={totals.debit} />,
      },
      {
        id: "credit",
        header: "Credit",
        dataType: "currency",
        align: "right",
        sortable: true,
        sortValue: (row) => row.credit,
        width: 118,
        cell: (row) => <Money value={row.credit} zeroAsDash />,
        footer: <Money value={totals.credit} />,
      },
    ],
    [entries.length, totals.debit, totals.credit],
  );

  return (
    <Sheet open={Boolean(target)} onOpenChange={onOpenChange}>
      <SheetPopup side="right" className="max-w-2xl">
        <SheetHeader>
          <SheetTitle>{target?.ledger.name ?? "Ledger vouchers"}</SheetTitle>
          <SheetDescription>
            {target
              ? `${target.groupName} · Net balance ${target.ledger.netBalance ?? target.ledger.openingBalance} ${target.ledger.netBalanceType ?? target.ledger.openingBalanceType}`
              : "Posted voucher entries for this ledger"}
          </SheetDescription>
        </SheetHeader>
        <SheetPanel className="flex flex-col gap-4">
          {target && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline">
                  {target.ledger.ledgerKind === "customer"
                    ? "Customer"
                    : target.ledger.ledgerKind === "supplier"
                      ? "Supplier"
                      : "Ledger"}
                </Badge>
                {target.ledger.isArchived && (
                  <Badge variant="warning-light">Archived</Badge>
                )}
                {(target.ledger.isSystem || target.ledger.isPredefined) && (
                  <Badge variant="outline">Built in</Badge>
                )}
                {target.ledger.billWiseEnabled && (
                  <Badge variant="info-light">Bill-wise</Badge>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Fact label="Opening balance">
                  <Money
                    value={target.ledger.openingBalance}
                    alignRight={false}
                  />{" "}
                  {target.ledger.openingBalanceType}
                </Fact>
                <Fact label="Net balance">
                  <Money
                    value={
                      target.ledger.netBalance ?? target.ledger.openingBalance
                    }
                    alignRight={false}
                  />{" "}
                  {target.ledger.netBalanceType ??
                    target.ledger.openingBalanceType}
                </Fact>
                <Fact label="Account group">
                  {target.groupName || target.ledger.groupName || "—"}
                </Fact>
                <Fact label="Last entry">
                  {target.ledger.lastEntryDate ?? "—"}
                </Fact>
                {target.ledger.code && (
                  <Fact label="Code">{target.ledger.code}</Fact>
                )}
                {target.ledger.scheduleIiiHead && (
                  <Fact label="Schedule III">
                    {target.ledger.scheduleIiiHead}
                  </Fact>
                )}
                {target.ledger.gstType && (
                  <Fact label="GST type">{target.ledger.gstType}</Fact>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  render={
                    <Link
                      href={`/reports/ledger?account=${target.ledger.id}`}
                    />
                  }
                >
                  <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
                  Ledger report
                </Button>
                {canWrite &&
                  !target.ledger.isSystem &&
                  !target.ledger.isPredefined &&
                  onEditLedger && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        onEditLedger(target.ledger, target.ledger.groupId)
                      }
                    >
                      <EditIcon aria-hidden="true" className="size-3.5" />
                      Edit account
                    </Button>
                  )}
                {canWrite && !target.ledger.isParty && onEditOpeningBalance && (
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => onEditOpeningBalance(target.ledger)}
                  >
                    Opening balance
                  </Button>
                )}
              </div>
              <div aria-hidden="true" className="h-px bg-border" />
            </div>
          )}
          {error && (
            <Alert variant="error">
              <AlertTitle>Could not load ledger vouchers</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
              {target && (
                <AlertAction>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void load(target.ledger.id)}
                  >
                    <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                    Retry
                  </Button>
                </AlertAction>
              )}
            </Alert>
          )}

          {loading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : entries.length === 0 && !error ? (
            <Empty>
              <EmptyHeader>
                <Illustration
                  name="accounting-ledgers-empty"
                  size="sm"
                  fallback={
                    <EmptyMedia variant="icon">
                      <BookOpenIcon />
                    </EmptyMedia>
                  }
                />
                <EmptyTitle>No posted vouchers yet</EmptyTitle>
                <EmptyDescription>
                  Opening balance is carried forward; posted transactions for
                  this ledger will appear here.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : entries.length > 0 ? (
            <FramePanel className="p-0 overflow-hidden">
              <DataTable
                embedded
                density="compact"
                data={entries}
                columns={columns}
                getRowId={(row, idx) => `${row.voucherId}-${idx}`}
              />
            </FramePanel>
          ) : null}
        </SheetPanel>
      </SheetPopup>
    </Sheet>
  );
}
