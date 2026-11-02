"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  PlusIcon,
  SalesIcon,
  PurchasesIcon,
  MoneyInIcon,
  MoneyOutIcon,
  UserIcon,
  BuildingIcon,
  PackageIcon,
  ReceiptIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface QuickAddMenuProps {
  onAddSale?: () => void;
  onAddPurchase?: () => void;
  onMoneyIn?: () => void;
  onMoneyOut?: () => void;
  onAddCustomer?: () => void;
  onAddSupplier?: () => void;
  onAddItem?: () => void;
  onAddExpense?: () => void;
  trigger?: React.ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
}

/**
 * QuickAddMenu per U12 & U15:
 * Dropdown menu for the persistent "+" action with 8 distinct actions, each with its own icon, one-line hint and shortcut.
 */
export function QuickAddMenu({
  onAddSale,
  onAddPurchase,
  onMoneyIn,
  onMoneyOut,
  onAddCustomer,
  onAddSupplier,
  onAddItem,
  onAddExpense,
  trigger,
  align = "start",
  className,
}: QuickAddMenuProps): React.ReactElement {
  return (
    <div
      data-slot="quick-add-menu"
      className={cn("inline-flex items-center", className)}
    >
      <Menu>
        <MenuTrigger
          aria-label="Quick create"
          render={
            trigger ? (
              (trigger as React.ReactElement)
            ) : (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Quick create"
                className="size-8"
              >
                <PlusIcon className="size-4" />
              </Button>
            )
          }
        />
        <MenuPopup align={align} sideOffset={6} className="w-56 p-1 z-50">
          <MenuItem
            onClick={onAddSale}
            className="flex items-center justify-between"
          >
            <div className="flex items-center gap-2">
              <SalesIcon className="size-4 text-primary" />
              <span>Add sale</span>
            </div>
            <kbd className="text-[10px] text-muted-foreground uppercase">
              Alt+S
            </kbd>
          </MenuItem>
          <MenuItem
            onClick={onAddPurchase}
            className="flex items-center justify-between"
          >
            <div className="flex items-center gap-2">
              <PurchasesIcon className="size-4 text-primary" />
              <span>Add purchase</span>
            </div>
            <kbd className="text-[10px] text-muted-foreground uppercase">
              Alt+P
            </kbd>
          </MenuItem>

          <MenuSeparator />

          <MenuItem
            onClick={onMoneyIn}
            className="flex items-center justify-between"
          >
            <div className="flex items-center gap-2">
              <MoneyInIcon className="size-4 text-success" />
              <span>Money in</span>
            </div>
            <kbd className="text-[10px] text-muted-foreground uppercase">
              Alt+I
            </kbd>
          </MenuItem>
          <MenuItem
            onClick={onMoneyOut}
            className="flex items-center justify-between"
          >
            <div className="flex items-center gap-2">
              <MoneyOutIcon className="size-4 text-warning" />
              <span>Money out</span>
            </div>
            <kbd className="text-[10px] text-muted-foreground uppercase">
              Alt+O
            </kbd>
          </MenuItem>

          <MenuSeparator />

          <MenuItem onClick={onAddCustomer} className="flex items-center gap-2">
            <UserIcon className="size-4 text-muted-foreground" />
            <span>Add customer</span>
          </MenuItem>
          <MenuItem onClick={onAddSupplier} className="flex items-center gap-2">
            <BuildingIcon className="size-4 text-muted-foreground" />
            <span>Add supplier</span>
          </MenuItem>
          <MenuItem onClick={onAddItem} className="flex items-center gap-2">
            <PackageIcon className="size-4 text-muted-foreground" />
            <span>Add item</span>
          </MenuItem>
          <MenuItem onClick={onAddExpense} className="flex items-center gap-2">
            <ReceiptIcon className="size-4 text-muted-foreground" />
            <span>Add expense</span>
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
}
