"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { MappableEntityType } from "@indisoftpro/importers";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { UploadIcon } from "@indisoftpro/ui/components/ui/icons";
import { GuidedImportWizard } from "@/components/import/guided-import-wizard";

export interface UniversalImportDialogProps {
  entityType: MappableEntityType;
  triggerLabel?: string;
  disabled?: boolean;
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
  onSuccess,
}: UniversalImportDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <UploadIcon aria-hidden="true" />
        <span>{triggerLabel}</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-4xl max-h-dvh flex flex-col">
          <DialogHeader>
            <DialogTitle>Import {ENTITY_LABELS[entityType]}</DialogTitle>
            <DialogDescription>
              Upload your spreadsheet or Google Sheet, verify mapped columns,
              fix flagged rows inline, and undo any batch safely.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4">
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
          </div>
        </DialogPopup>
      </Dialog>
    </>
  );
}
