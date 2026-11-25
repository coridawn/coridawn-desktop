"use client";

import * as React from "react";
import {
  QuickItemServiceDialog,
  type QuickGodownOption,
} from "@/components/masters/quick-item-service-dialog";
import type {
  QuickLedgerOption,
  QuickStockCategoryOption,
  QuickStockGroupOption,
  StockItemOption,
  UnitOption,
} from "@/app/(shell)/vouchers/actions";

export interface QuickCreateItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName?: string;
  defaultItemType?: "stock" | "service";
  godowns?: ReadonlyArray<QuickGodownOption>;
  units?: ReadonlyArray<UnitOption>;
  groups?: ReadonlyArray<QuickStockGroupOption>;
  categories?: ReadonlyArray<QuickStockCategoryOption>;
  incomeLedgers?: ReadonlyArray<QuickLedgerOption>;
  expenseLedgers?: ReadonlyArray<QuickLedgerOption>;
  multiGodownEnabled?: boolean;
  enableSaveAndAnother?: boolean;
  onItemCreated: (item: StockItemOption) => void;
}

export function QuickCreateItemDialog(
  props: QuickCreateItemDialogProps,
): React.ReactElement {
  return <QuickItemServiceDialog {...props} />;
}
