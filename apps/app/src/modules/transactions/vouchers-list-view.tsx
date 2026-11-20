import { Suspense } from "react";
import { listAccountMasters } from "@indisoftpro/services/accounts";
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
    | "sales"
    | "receipt"
    | "credit_note"
    | "purchase"
    | "payment"
    | "debit_note";
  detailBasePath?: string;
  searchParams: Promise<VouchersListPageSearchParams>;
}

async function VouchersListContent({
  navId,
  lockedVoucherType,
  detailBasePath,
  searchParams,
}: VouchersListViewProps) {
  const params = await searchParams;
  const effectiveType = lockedVoucherType ?? params.type;

  const [res, resolvedTenant] = await Promise.all([
    getVouchersAction({
      voucherType: effectiveType,
      status: params.status,
      fromDate: params.fromDate,
      toDate: params.toDate,
      page: 1,
      pageSize: 100,
    }),
    resolveTenant(),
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

  const accountGroups = resolvedTenant.ok
    ? await listAccountMasters({
        companyId: resolvedTenant.tenant.companyId,
        userId: resolvedTenant.tenant.userId,
        period: { key: "custom", from: "2000-01-01", to: "2099-12-31" },
      }).catch(() => [])
    : [];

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
