import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ENTRY_FLOWS,
  resolveEntryFlow,
} from "@indisoftpro/services/transactions/flows";
import {
  getFlowAccountsAction,
  getCompanyInvoiceProfileAction,
  getInitialNumberingAction,
} from "../flow-actions";
import { getInventoryMastersAction } from "../actions";
import { getTaxRatesAction } from "../../gst/actions";
import { EntryFlowForm } from "@/modules/transactions/entry-flow-form";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ArrowRightIcon,
  ReceiptIcon,
} from "@indisoftpro/ui/components/ui/icons";

export const metadata: Metadata = {
  title: "Add entry — Indisoftpro",
};

interface NewVoucherPageProps {
  searchParams: Promise<{
    flow?: string;
    type?: string;
    poId?: string;
    grnId?: string;
  }>;
}

export default async function NewVoucherPage({
  searchParams,
}: NewVoucherPageProps) {
  const params = await searchParams;

  const rawTypeOrFlow = params.flow ?? params.type;
  if (rawTypeOrFlow && !resolveEntryFlow(rawTypeOrFlow)) notFound();

  const flow = resolveEntryFlow(rawTypeOrFlow);

  if (!flow) {
    return (
      <main className="flex flex-col gap-5 p-6 max-w-5xl mx-auto w-full">
        <div>
          <h1 className="text-title font-semibold tracking-tight text-foreground">
            What happened?
          </h1>
          <p className="text-meta text-muted-foreground mt-1">
            Pick the event. Each one asks a few plain questions and posts the
            double entry for you.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {ENTRY_FLOWS.map((choice) => (
            <li key={choice.id}>
              <Button
                variant="secondary"
                className="h-auto w-full justify-start gap-3 p-4 text-left"
                render={<Link href={`/vouchers/new?flow=${choice.id}`} />}
              >
                <ReceiptIcon
                  className="size-5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="flex flex-col gap-1">
                  <span className="text-sm font-semibold text-foreground">
                    {choice.label}
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {choice.hint}
                  </span>
                </span>
                <ArrowRightIcon
                  className="ml-auto size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Button>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const [accountsRes, inventoryRes, ratesRes, companyRes, numberingRes] =
    await Promise.all([
      getFlowAccountsAction(),
      getInventoryMastersAction({ includeInactive: true }),
      getTaxRatesAction(),
      getCompanyInvoiceProfileAction(),
      getInitialNumberingAction(flow.voucherType),
    ]);

  if (!accountsRes.ok) {
    return (
      <main className="p-8">
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-6 max-w-md mx-auto">
          <h2 className="text-sm font-semibold text-destructive">
            Your accounts could not be loaded
          </h2>
          <p className="text-xs text-muted-foreground mt-2">
            {accountsRes.error}
          </p>
        </div>
      </main>
    );
  }

  return (
    <EntryFlowForm
      flow={flow}
      accounts={accountsRes.data}
      stockItems={inventoryRes.ok ? inventoryRes.data.stockItems : []}
      godowns={inventoryRes.ok ? inventoryRes.data.godowns : []}
      units={inventoryRes.ok ? (inventoryRes.data.units ?? []) : []}
      multiGodownEnabled={
        inventoryRes.ok ? inventoryRes.data.multiGodownEnabled : undefined
      }
      stockItemsError={inventoryRes.ok ? undefined : inventoryRes.error}
      taxRates={ratesRes.ok ? ratesRes.data : []}
      companyProfile={companyRes.ok ? companyRes.data : undefined}
      initialNextNumber={
        numberingRes.ok ? numberingRes.data.nextNumber : undefined
      }
      activeSeriesPrefix={
        numberingRes.ok ? numberingRes.data.seriesPrefix : undefined
      }
      initialPoId={params.poId ?? null}
      initialGrnId={params.grnId ?? null}
    />
  );
}
