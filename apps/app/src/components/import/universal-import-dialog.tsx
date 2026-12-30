"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { MappableEntityType } from "@coridawn/importers";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  FileTextIcon,
  SpreadsheetIcon,
  TaxesIcon,
  UploadIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  ChoiceCard,
  ChoiceCardGroup,
} from "@coridawn/ui/components/ui/progressive-well";
import { GuidedImportWizard } from "@/components/import/guided-import-wizard";

const ERP_SOURCES = [
  {
    id: "tally",
    title: "TallyPrime XML",
    desc: "Masters, groups & vouchers export",
  },
  { id: "busy", title: "BUSY ERP", desc: "Item, party & ledger Excel export" },
  { id: "zoho", title: "Zoho Books", desc: "Standard CSV migration export" },
  {
    id: "marg",
    title: "Marg ERP",
    desc: "Pharmacy & retail stock/party export",
  },
  {
    id: "excel",
    title: "Excel / CSV",
    desc: "Upload .xlsx, .xls, or .csv sheets",
  },
  {
    id: "gstr2b",
    title: "GSTR-2B JSON",
    desc: "Reconcile portal purchase credits",
  },
] as const;

export interface UniversalImportDialogProps {
  entityType: MappableEntityType;
  triggerLabel?: string;
  disabled?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  size?: "sm" | "md";
  onSuccess?: () => void;
}

const ENTITY_LABELS: Record<MappableEntityType, string> = {
  parties: "Parties (Customers & Suppliers)",
  items: "Stock Items & Services",
  goods: "Stock Items (Physical Goods)",
  services: "Services (SAC Master)",
  units: "Units of Measurement",
  stock_groups: "Stock Groups",
  stock_categories: "Stock Categories",
  godowns: "Godowns & Warehouses",
  account_groups: "Account Groups",
  ledgers: "Ledgers / Chart of Accounts",
  opening_balances: "Ledger Opening Balances",
  tax_hsn: "Tax / HSN & SAC Masters",
  price_lists: "Price Lists",
  cost_centres: "Cost Centres",
  profit_centres: "Profit Centres",
  opening_stock: "Opening Stock Balances",
  vouchers: "Vouchers & Entries",
};

export function UniversalImportDialog({
  entityType,
  triggerLabel = "Import",
  disabled = false,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  size = "md",
  onSuccess,
}: UniversalImportDialogProps) {
  const router = useRouter();
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const [selectedSource, setSelectedSource] =
    React.useState<(typeof ERP_SOURCES)[number]["id"]>("excel");
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = React.useCallback(
    (next: boolean) => {
      onOpenChange?.(next);
      if (controlledOpen === undefined) {
        setUncontrolledOpen(next);
      }
    },
    [controlledOpen, onOpenChange],
  );

  return (
    <>
      {!hideTrigger && (
        <Button
          type="button"
          variant="secondary"
          shape="control"
          size={size}
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          <UploadIcon aria-hidden="true" />
          <span>{triggerLabel}</span>
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-4xl max-h-dvh flex flex-col">
          <DialogHeader>
            <DialogTitle>Import {ENTITY_LABELS[entityType]}</DialogTitle>
            <DialogDescription>
              Upload your spreadsheet or ERP export, verify mapped columns, fix
              flagged rows inline, and undo any batch safely.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 pb-6 pt-2">
            <GuidedImportWizard
              embedded
              lockedEntity={entityType}
              initialEntityType={entityType}
              canWrite={!disabled}
              companyName="Your Company"
              onComplete={() => {
                onSuccess?.();
                router.refresh();
              }}
              onClose={() => setOpen(false)}
            />

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-border-subdued" />
              <span className="text-caption text-muted-foreground">or</span>
              <div className="h-px flex-1 bg-border-subdued" />
            </div>

            <div className="flex flex-col gap-2.5">
              <span className="text-caption font-medium text-muted-foreground">
                Migrate from another accounting platform
              </span>
              <ChoiceCardGroup columns={2} aria-label="Import source format">
                {ERP_SOURCES.map((src) => {
                  const Icon =
                    src.id === "excel"
                      ? SpreadsheetIcon
                      : src.id === "tally" || src.id === "gstr2b"
                        ? TaxesIcon
                        : FileTextIcon;
                  return (
                    <ChoiceCard
                      key={src.id}
                      selected={selectedSource === src.id}
                      onSelect={() => setSelectedSource(src.id)}
                      icon={<Icon className="size-4" />}
                      title={src.title}
                      description={src.desc}
                    />
                  );
                })}
              </ChoiceCardGroup>
            </div>
          </div>
        </DialogPopup>
      </Dialog>
    </>
  );
}
