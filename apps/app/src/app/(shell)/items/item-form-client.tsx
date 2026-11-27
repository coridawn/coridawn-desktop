"use client";

import React from "react";
import type { GodownOpeningBalanceRow, StockItemRow } from "@indisoftpro/services/stock";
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
}

export function ItemFormClient({
  bundle,
  item = null,
  openingBalances,
  isNew,
  initialType = "stock",
  initialHsn,
  initialName,
}: ItemFormClientProps) {
  return (
    <ItemContextProvider
      bundle={bundle}
      initialHsn={initialHsn}
      initialName={initialName}
      item={item}
      openingBalances={openingBalances}
      isNew={isNew}
      initialType={initialType}
    >
      <ItemEditorMain />
    </ItemContextProvider>
  );
}
