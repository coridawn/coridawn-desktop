"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@coridawn/ui/components/ui/alert-dialog";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ChevronLeftIcon,
  CheckIcon,
  ClockIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@coridawn/ui/components/ui/segmented-control";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  PageTopBarLeft,
  PageTopBarRight,
  useOptionalPageTopBar,
} from "@coridawn/ui/components/ui/page-top-bar";
import { useItemEditor } from "../context/item-context";

export function EditorHeader() {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const {
    state,
    dispatch,
    isNew,
    saveForm,
    autosaveStatus,
    lastSavedAt,
    duplicateCheck,
  } = useItemEditor();
  const topBar = useOptionalPageTopBar();

  const handleBackClick = (
    e: React.MouseEvent<HTMLButtonElement | HTMLAnchorElement>,
  ) => {
    if (state.dirty) {
      e.preventDefault();
      setDiscardOpen(true);
      return;
    }
    router.push("/items");
  };

  return (
    <>
      <PageTopBarLeft
        fallback={
          <div className="flex min-w-0 items-center gap-1.5">
            <Button
              aria-label="Back to items list"
              size="icon"
              variant="tertiary"
              onClick={handleBackClick}
              className="size-control-sm shadow-100"
            >
              <ChevronLeftIcon className="size-5" aria-hidden="true" />
            </Button>
            <Link
              href="/items"
              onClick={handleBackClick}
              className="truncate text-label font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:hidden"
            >
              Items
            </Link>
            <span
              aria-hidden="true"
              className="text-xs text-muted-foreground/60 select-none"
            >
              /
            </span>
            <span className="truncate text-sm font-semibold leading-none text-foreground">
              {state.data.name || (isNew ? "New item" : "Edit item")}
            </span>
          </div>
        }
      >
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-1.5"
        >
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Back to items list"
                  size="icon"
                  variant="tertiary"
                  onClick={handleBackClick}
                  className="size-control-sm shadow-100"
                />
              }
            >
              <ChevronLeftIcon className="size-5" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup>Back to Items</TooltipPopup>
          </Tooltip>

          <Link
            href="/items"
            onClick={handleBackClick}
            className="truncate text-label font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:hidden"
          >
            Items
          </Link>
          <span
            aria-hidden="true"
            className="text-xs text-muted-foreground/60 select-none"
          >
            /
          </span>
          <span
            data-breadcrumb-current=""
            className="truncate text-sm font-semibold leading-none text-foreground"
          >
            {state.data.name || (isNew ? "New item" : "Edit item")}
          </span>

          <Badge
            variant={
              state.data.status === "active"
                ? "success-light"
                : state.data.status === "draft"
                  ? "warning-light"
                  : "outline"
            }
            className="capitalize"
          >
            {state.data.status}
          </Badge>
        </nav>
      </PageTopBarLeft>

      <PageTopBarRight renderFallback={!topBar}>
        <div className="hidden items-center gap-1.5 text-muted-foreground text-xs md:flex">
          {/* Autosave status indicator */}
          {autosaveStatus === "saving" ? (
            <>
              <ClockIcon className="size-3.5 animate-spin text-chart-1" />
              <span>Saving draft...</span>
            </>
          ) : autosaveStatus === "saved" && lastSavedAt ? (
            <>
              <CheckIcon className="size-3.5 text-chart-2" />
              <span>Draft saved {lastSavedAt}</span>
            </>
          ) : state.dirty ? (
            <span className="text-muted-foreground">Unsaved edits</span>
          ) : null}
        </div>

        <div className="hidden sm:block">
          <SegmentedControl size="sm" className="h-7 text-xs">
            <SegmentedControlItem
              data-checked={state.data.itemType === "stock" ? "" : undefined}
              onClick={() =>
                dispatch({ type: "SET_ITEM_TYPE", itemType: "stock" })
              }
            >
              Stock item
            </SegmentedControlItem>
            <SegmentedControlItem
              data-checked={state.data.itemType === "service" ? "" : undefined}
              onClick={() =>
                dispatch({ type: "SET_ITEM_TYPE", itemType: "service" })
              }
            >
              Service
            </SegmentedControlItem>
            <SegmentedControlItem
              data-checked={
                state.data.itemType === "non-stock" ? "" : undefined
              }
              onClick={() =>
                dispatch({ type: "SET_ITEM_TYPE", itemType: "non-stock" })
              }
            >
              Non-stock
            </SegmentedControlItem>
          </SegmentedControl>
        </div>

        {isNew && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => saveForm({ addAnother: true })}
            disabled={state.isSaving || !duplicateCheck.canSubmit}
            className="hidden h-8 text-xs sm:inline-flex"
          >
            Save &amp; add another
          </Button>
        )}

        <Button
          type="button"
          onClick={() => saveForm()}
          disabled={state.isSaving || !duplicateCheck.canSubmit}
          loading={state.isSaving}
          size="sm"
          className="h-8 gap-1.5 px-4 text-xs font-medium"
        >
          Save item
        </Button>
      </PageTopBarRight>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              You have unsaved changes to this item. If you leave now, your
              changes will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="secondary" size="sm" />}>
              Keep editing
            </AlertDialogClose>
            <Button
              variant="primary"
              tone="critical"
              size="sm"
              onClick={() => {
                setDiscardOpen(false);
                router.push("/items");
              }}
            >
              Discard changes
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}
