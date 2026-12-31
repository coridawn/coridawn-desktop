import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { systemClock } from "@coridawn/contracts";
import {
  checkCustomDocumentTypesEntitlement,
  resolvePeriod,
} from "@coridawn/services";
import {
  listCustomDocumentTypes,
  type CustomDocumentTypeRecord,
} from "@coridawn/services/custom-document-types";
import {
  resolveEntryFlow,
  ENTRY_FLOWS,
} from "@coridawn/services/transactions/flows";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  getFlowAccountsAction,
  getCompanyInvoiceProfileAction,
  getInitialNumberingAction,
} from "../flow-actions";
import { getVoucherByIdAction, getInventoryMastersAction } from "../actions";
import { getTaxRatesAction } from "../../gst/actions";
import { EntryFlowForm } from "@/modules/transactions/entry-flow-form";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ArrowRightIcon,
  FileTextIcon,
  ReceiptIcon,
  SlidersIcon,
} from "@coridawn/ui/components/ui/icons";
import { SceneHeader } from "@/components/shell/scene-header";

export const metadata: Metadata = {
  title: "Add entry — Coridawn",
};

interface NewVoucherPageProps {
  searchParams: Promise<{
    flow?: string;
    type?: string;
    poId?: string;
    grnId?: string;
    soId?: string;
    deliveryNoteId?: string;
    cloneFromId?: string;
    sourceVoucherId?: string;
    itemId?: string;
    partyId?: string;
    amount?: string;
    reference?: string;
    narration?: string;
    scannedBarcode?: string;
    suggestedName?: string;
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
    let customDocs: CustomDocumentTypeRecord[] = [];
    let isCustomEntitled = false;
    const tenantRes = await resolveTenant();
    if (tenantRes.ok) {
      const ent = await checkCustomDocumentTypesEntitlement(
        tenantRes.tenant.companyId,
      );
      isCustomEntitled = ent.allowed;
      if (isCustomEntitled) {
        const scope = reportScope(
          tenantRes.tenant,
          resolvePeriod(systemClock, "this_fy"),
        );
        customDocs = await listCustomDocumentTypes(scope, {
          status: "active",
          requireEntitled: true,
        });
      }
    }

    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6">
        <SceneHeader
          variant="index"
          title="What happened?"
          description="Pick the event. Each one asks a few plain questions and posts the double entry for you."
        />
        <ul className="grid gap-3 sm:grid-cols-2">
          {ENTRY_FLOWS.map((choice) => (
            <li key={choice.id}>
              <Button
                variant="secondary"
                className="h-14! [&>span]:gap-2.5! [&>span]:w-full w-full justify-start text-left"
                render={<Link href={`/vouchers/new?flow=${choice.id}`} />}
              >
                <ReceiptIcon
                  className="size-5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="flex flex-col">
                  <span className="text-base font-medium text-foreground">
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

        <section className="flex flex-col gap-3 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Custom document types
            </h2>
            <Button
              size="sm"
              variant="tertiary"
              render={<Link href="/settings/document-types" />}
            >
              <SlidersIcon aria-hidden="true" className="size-3.5" />
              <span className="truncate">Manage document types</span>
            </Button>
          </div>
          {customDocs.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {customDocs.map((doc) => (
                <li key={doc.id}>
                  <Button
                    variant="secondary"
                    className="h-14! [&>span]:gap-2.5! [&>span]:w-full w-full justify-start text-left"
                    render={<Link href={`/vouchers/custom/${doc.code}/new`} />}
                  >
                    <FileTextIcon
                      className="size-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-base font-medium text-foreground">
                          {doc.name}
                        </span>
                        <Badge variant="outline" size="xs">
                          {doc.prefix}
                        </Badge>
                      </span>
                      <span className="truncate text-xs font-normal text-muted-foreground">
                        {doc.description || `Posts as ${doc.baseVoucherType}`}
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
          ) : (
            <p className="text-xs text-muted-foreground">
              {isCustomEntitled
                ? "Create your first custom document type in Settings → Document types."
                : "Custom document types are available on paid Pro and Scale plans."}
            </p>
          )}
        </section>
      </main>
    );
  }

  const refVoucherId = params.cloneFromId ?? params.sourceVoucherId ?? null;
  const [
    accountsRes,
    inventoryRes,
    ratesRes,
    companyRes,
    numberingRes,
    refVoucherRes,
  ] = await Promise.all([
    getFlowAccountsAction(),
    getInventoryMastersAction({ includeInactive: true }),
    getTaxRatesAction(),
    getCompanyInvoiceProfileAction(),
    getInitialNumberingAction(flow.voucherType),
    refVoucherId ? getVoucherByIdAction(refVoucherId) : Promise.resolve(null),
  ]);

  const initialMode: "create" | "clone" | "credit-note-ref" | "debit-note-ref" =
    refVoucherRes && refVoucherRes.ok
      ? params.cloneFromId
        ? "clone"
        : flow.id === "sale-return"
          ? "credit-note-ref"
          : flow.id === "purchase-return"
            ? "debit-note-ref"
            : "create"
      : "create";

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
      stockGroups={inventoryRes.ok ? (inventoryRes.data.stockGroups ?? []) : []}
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
      mode={initialMode}
      initialVoucher={
        refVoucherRes && refVoucherRes.ok ? refVoucherRes.data : undefined
      }
      initialPoId={params.poId ?? null}
      initialGrnId={params.grnId ?? null}
      initialSoId={params.soId ?? null}
      initialDeliveryNoteId={params.deliveryNoteId ?? null}
      initialItemId={params.itemId ?? null}
      initialPartyId={params.partyId ?? null}
      initialAmount={params.amount ?? null}
      initialReference={params.reference ?? null}
      initialNarration={params.narration ?? null}
      initialScannedBarcode={params.scannedBarcode ?? null}
      initialSuggestedName={params.suggestedName ?? null}
    />
  );
}
