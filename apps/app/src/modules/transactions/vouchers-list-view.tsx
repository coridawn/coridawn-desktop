import { Suspense } from "react";
import { listAccountGroupOptions } from "@coridawn/services/accounts";
import { resolveTenant } from "@/lib/tenant-context";
import { getVouchersAction } from "@/app/(shell)/vouchers/actions";
import VouchersListLoading from "@/app/(shell)/vouchers/vouchers-list-loading";
import {
  EntriesGrid,
  type EntryRow,
} from "@/modules/transactions/entries-grid";

export interface VouchersListPageSearchParams {
  type?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  q?: string;
}

export interface VouchersListViewProps {
  navId: string;
  lockedVoucherType?:
    "sales" | "receipt" | "credit_note" | "purchase" | "payment" | "debit_note";
  detailBasePath?: string;
  searchParams: Promise<VouchersListPageSearchParams>;
}

async function VouchersListContent({
  navId,
  lockedVoucherType,
  detailBasePath,
  searchParams,
}: VouchersListViewProps) {
  const [params, resolvedTenant] = await Promise.all([
    searchParams,
    resolveTenant(),
  ]);
  const effectiveType = lockedVoucherType ?? params.type;

  const [res, accountGroups] = await Promise.all([
    getVouchersAction({
      voucherType: effectiveType,
      status: params.status,
      fromDate: params.fromDate,
      toDate: params.toDate,
      page: 1,
      pageSize: 100,
    }),
    resolvedTenant.ok
      ? listAccountGroupOptions({
          companyId: resolvedTenant.tenant.companyId,
          userId: resolvedTenant.tenant.userId,
        }).catch(() => [])
      : Promise.resolve([]),
  ]);

  if (!res.ok) {
    return (
      <main className="p-6 max-w-7xl mx-auto w-full">
        <EntriesGrid
          rows={[]}
          error={res.error}
          navId={navId}
          lockedVoucherType={lockedVoucherType}
          detailBasePath={detailBasePath}
        />
      </main>
    );
  }

  const rows: EntryRow[] = res.data.vouchers.map((v) => ({
    id: v.id,
    voucherNumber: v.voucherNumber,
    date: v.date,
    voucherType: v.voucherType,
    partyName: v.partyName,
    narration: v.narration,
    referenceNo: v.referenceNo,
    status: v.status,
    totalAmount: v.totalAmount,
    groupIds: res.data.voucherGroupIds[v.id] ?? [],
  }));

  return (
    <main className="p-6 max-w-7xl mx-auto w-full">
      <EntriesGrid
        rows={rows}
        accountGroups={accountGroups}
        navId={navId}
        lockedVoucherType={lockedVoucherType}
        detailBasePath={detailBasePath}
      />
    </main>
  );
}

export function VouchersListView(props: VouchersListViewProps) {
  return (
    <Suspense fallback={<VouchersListLoading navId={props.navId} />}>
      <VouchersListContent {...props} />
    </Suspense>
  );
}
