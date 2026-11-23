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
  opening_balances: "Ledger Opening Balances",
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
        size="sm"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <UploadIcon aria-hidden="true" className="size-3.5" />
        <span>{triggerLabel}</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-5xl max-h-dvh flex flex-col">
          <DialogHeader>
            <DialogTitle>Import {ENTITY_LABELS[entityType]}</DialogTitle>
            <DialogDescription>
              Follow the 6-step guided import flow: download smart Excel
              templates, map columns automatically, fix flagged rows inline, and
              undo anytime.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4">
            <GuidedImportWizard
              embedded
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
