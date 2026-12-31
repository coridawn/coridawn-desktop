"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Button } from "@coridawn/ui/components/ui/button";
import { ArrowRightIcon } from "@coridawn/ui/components/ui/icons";

export interface DetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  tabs?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

/**
 * DetailSheet per U14 & STEP 2:
 * 560px right sheet with underline tabs, scrollable content panel, and white footer.
 */
export function DetailSheet({
  open,
  onOpenChange,
  title,
  description,
  tabs,
  children,
  footer,
  className,
}: DetailSheetProps): React.ReactElement {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetPopup className={cn("sm:max-w-[560px]", className)}>
        <SheetHeader className="border-b border-border pb-3">
          <SheetTitle className="text-title text-foreground">
            {title}
          </SheetTitle>
          {description && (
            <SheetDescription className="text-meta text-muted-foreground">
              {description}
            </SheetDescription>
          )}
          {tabs && <div className="mt-2 -mb-3">{tabs}</div>}
        </SheetHeader>

        <SheetPanel className="p-6">{children}</SheetPanel>

        {footer && (
          <SheetFooter className="border-t border-border bg-popover py-3 px-6">
            {footer}
          </SheetFooter>
        )}
      </SheetPopup>
    </Sheet>
  );
}

export interface QuickDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  primaryAction?: React.ReactNode;
  onMoreDetails?: () => void;
  className?: string;
}

/**
 * QuickDialog per U14 & STEP 2:
 * Short forms (8 fields or fewer) in a modal dialog with an "Add more details" link.
 */
export function QuickDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  primaryAction,
  onMoreDetails,
  className,
}: QuickDialogProps): React.ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className={cn("max-w-md", className)}>
        <DialogHeader className="border-b border-border pb-3">
          <DialogTitle className="text-title text-foreground">
            {title}
          </DialogTitle>
          {description && (
            <DialogDescription className="text-meta text-muted-foreground">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>

        <DialogPanel className="p-6">{children}</DialogPanel>

        <DialogFooter className="flex items-center justify-between border-t border-border bg-popover py-3 px-6 sm:justify-between">
          <div>
            {onMoreDetails && (
              <Button
                variant="tertiary"
                size="sm"
                className="gap-1 p-0 text-primary text-xs"
                onClick={() => {
                  onOpenChange(false);
                  onMoreDetails();
                }}
              >
                <span>Add more details</span>
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <DialogClose render={<Button variant="tertiary" size="sm" />}>
              Cancel
            </DialogClose>
            {primaryAction}
          </div>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
