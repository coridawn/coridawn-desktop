"use client";

import React from "react";
import type { StockItemRow } from "@indisoftpro/services/stock";
import type { MastersBundle } from "./actions";
import { ItemContextProvider } from "./item-editor/context/item-context";
import { ItemEditorMain } from "./item-editor/item-editor-main";

export interface ItemFormClientProps {
  bundle: MastersBundle;
  item?: StockItemRow | null;
  isNew: boolean;
  initialType?: string;
}

export function ItemFormClient({
  bundle,
  item = null,
  isNew,
  initialType = "stock",
}: ItemFormClientProps) {
  return (
    <ItemContextProvider
      bundle={bundle}
      item={item}
      isNew={isNew}
      initialType={initialType}
    >
      <ItemEditorMain />
    </ItemContextProvider>
  );
}
