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
} from "@indisoftpro/ui/components/ui/alert-dialog";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ChevronLeftIcon,
  CheckIcon,
  ClockIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@indisoftpro/ui/components/ui/segmented-control";
import { useItemEditor } from "../context/item-context";

export function EditorHeader() {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const { state, dispatch, isNew, saveForm, autosaveStatus, lastSavedAt } =
    useItemEditor();

  const handleBackClick = (e: React.MouseEvent) => {
    if (state.dirty) {
      e.preventDefault();
      setDiscardOpen(true);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background/95 px-4 py-2.5 backdrop-blur">
        {/* Left section: Back, breadcrumb, type toggle, status */}
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/items"
            onClick={handleBackClick}
            className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Back to items list"
          >
            <ChevronLeftIcon className="size-4" />
          </Link>

          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-xs font-medium">
              Items
            </span>
            <span className="text-muted-foreground text-xs">/</span>
            <span className="max-w-[180px] truncate font-semibold text-sm text-foreground sm:max-w-[280px]">
              {state.data.name || (isNew ? "New item" : "Edit item")}
            </span>
          </div>

          <Badge
            variant={
              state.data.status === "active"
                ? "success-light"
                : state.data.status === "draft"
                  ? "secondary"
                  : "outline"
            }
            className="capitalize text-xs font-normal"
          >
            {state.data.status}
          </Badge>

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
                data-checked={
                  state.data.itemType === "service" ? "" : undefined
                }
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
        </div>

        {/* Right section: Autosave indicator, assistant toggle, primary actions */}
        <div className="flex items-center gap-2">
          {/* Autosave status indicator */}
          <div className="hidden items-center gap-1.5 text-muted-foreground text-xs md:flex">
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

          {/* Toggle Assistant Sidebar */}
          <Button
            type="button"
            variant={state.assistantOpen ? "secondary" : "ghost"}
            size="sm"
            onClick={() => dispatch({ type: "TOGGLE_ASSISTANT" })}
            className="h-8 gap-1.5 px-2.5 text-xs"
            title="Toggle Assistant Panel"
          >
            <SparklesIcon className="size-3.5 text-ai" />
            <span className="hidden lg:inline">Assistant</span>
          </Button>

          {isNew && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => saveForm({ addAnother: true })}
              disabled={state.isSaving}
              className="hidden h-8 text-xs sm:inline-flex"
            >
              Save & add another
            </Button>
          )}

          <Button
            type="button"
            onClick={() => saveForm()}
            disabled={state.isSaving}
            size="sm"
            className="h-8 gap-1.5 px-4 text-xs font-medium"
          >
            {state.isSaving ? (
              <>
                <ClockIcon className="size-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <span>Save item</span>
            )}
          </Button>
        </div>
      </header>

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
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              Keep editing
            </AlertDialogClose>
            <Button
              variant="destructive"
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
