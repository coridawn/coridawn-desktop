"use client";

import React from "react";
import type {
  GodownOpeningBalanceRow,
  StockItemRow,
} from "@coridawn/services/stock";
import type { MastersBundle } from "./actions";
import { ItemContextProvider } from "./item-editor/context/item-context";
import { ItemEditorMain } from "./item-editor/item-editor-main";

export interface ItemFormClientProps {
  bundle: MastersBundle;
  item?: StockItemRow | null;
  openingBalances?: GodownOpeningBalanceRow[];
  isNew: boolean;
  initialType?: string;
  initialHsn?: string;
  initialName?: string;
  initialBarcode?: string;
  initialSuggestedCategory?: string;
  initialSuggestedGst?: string;
  initialSuggestedUnit?: string;
}

export function ItemFormClient({
  bundle,
  item = null,
  openingBalances,
  isNew,
  initialType = "stock",
  initialHsn,
  initialName,
  initialBarcode,
  initialSuggestedCategory,
  initialSuggestedGst,
  initialSuggestedUnit,
}: ItemFormClientProps) {
  return (
    <ItemContextProvider
      bundle={bundle}
      initialBarcode={initialBarcode}
      initialHsn={initialHsn}
      initialName={initialName}
      initialSuggestedCategory={initialSuggestedCategory}
      initialSuggestedGst={initialSuggestedGst}
      initialSuggestedUnit={initialSuggestedUnit}
      initialType={initialType}
      isNew={isNew}
      item={item}
      openingBalances={openingBalances}
    >
      <ItemEditorMain />
    </ItemContextProvider>
  );
}
