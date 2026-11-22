"use client";

import * as React from "react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  CheckIcon,
  InfoIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";

export interface UnsavedDraftBarProps {
  isDirty: boolean;
  canEdit: boolean;
  onDiscard: () => void;
  onOpenSave: () => void;
  draftPendingRestore: string | null;
  onRestoreDraft: () => void;
  onDismissDraft: () => void;
}

export function UnsavedDraftBar({
  isDirty,
  canEdit,
  onDiscard,
  onOpenSave,
  draftPendingRestore,
  onRestoreDraft,
  onDismissDraft,
}: UnsavedDraftBarProps) {
  React.useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  return (
    <>
      {draftPendingRestore !== null && (
        <Alert variant="info" data-testid="sql-draft-restore-banner">
          <InfoIcon className="size-4" aria-hidden="true" />
          <AlertTitle>Restore unsaved query?</AlertTitle>
          <AlertDescription>
            A local draft from your previous session was found in this browser.
          </AlertDescription>
          <AlertAction className="flex items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="sql-draft-dismiss"
              onClick={onDismissDraft}
            >
              Dismiss
            </Button>
            <Button
              type="button"
              size="xs"
              variant="primary"
              data-testid="sql-draft-restore"
              onClick={onRestoreDraft}
            >
              Restore
            </Button>
          </AlertAction>
        </Alert>
      )}

      {isDirty && (
        <div
          data-testid="sql-unsaved-bar"
          className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-sm shadow-lg"
        >
          <span className="font-medium">Unsaved changes</span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="sql-unsaved-discard"
              onClick={onDiscard}
            >
              <XIcon className="size-3" aria-hidden="true" />
              Discard
            </Button>
            {canEdit && (
              <Button
                type="button"
                size="xs"
                variant="primary"
                data-testid="sql-unsaved-save"
                onClick={onOpenSave}
              >
                <CheckIcon className="size-3" aria-hidden="true" />
                Save
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export interface SaveSqlReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  onNameChange: (v: string) => void;
  description: string;
  onDescriptionChange: (v: string) => void;
  isShared: boolean;
  onIsSharedChange: (v: boolean) => void;
  addToHome: boolean;
  onAddToHomeChange: (v: boolean) => void;
  saving: boolean;
  onConfirm: () => void;
}

export function SaveSqlReportDialog({
  open,
  onOpenChange,
  name,
  onNameChange,
  description,
  onDescriptionChange,
  isShared,
  onIsSharedChange,
  addToHome,
  onAddToHomeChange,
  saving,
  onConfirm,
}: SaveSqlReportDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save report to Studio</DialogTitle>
          <DialogDescription>
            Saved reports stay strictly scoped to this company and can be pinned
            to your Home workspace.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 py-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rs-save-name">Report name</Label>
            <Input
              id="rs-save-name"
              data-testid="studio-save-name"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="e.g. Monthly top customers by GST sales"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rs-save-desc">Description (optional)</Label>
            <Textarea
              id="rs-save-desc"
              rows={2}
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              placeholder="Summary of what this report tracks"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="rs-save-shared" className="cursor-pointer">
              Share with all company members
            </Label>
            <Switch
              id="rs-save-shared"
              checked={isShared}
              onCheckedChange={onIsSharedChange}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="rs-save-home" className="cursor-pointer">
              Add to Home
            </Label>
            <Switch
              id="rs-save-home"
              data-testid="studio-save-add-home"
              checked={addToHome}
              onCheckedChange={onAddToHomeChange}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            data-testid="studio-save-confirm"
            disabled={saving || !name.trim()}
            onClick={onConfirm}
          >
            {saving ? "Saving…" : "Save report"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
