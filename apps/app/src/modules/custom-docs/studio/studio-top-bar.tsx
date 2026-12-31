"use client";

import * as React from "react";
import Link from "next/link";
import {
  STUDIO_BASE_VOUCHER_TYPES,
  STUDIO_DOC_CATEGORIES,
  type CompiledBlueprintResult,
  type DocumentTypeBlueprint,
  type StudioBaseVoucherType,
  type StudioDocCategory,
} from "@coridawn/kernel/document-type-compiler";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  RedoIcon,
  SettingsIcon,
  SparklesIcon,
  UndoIcon,
} from "@coridawn/ui/components/ui/icons";
import { Spinner } from "@coridawn/ui/components/ui/spinner";

import { useOptionalShell } from "@/components/shell/shell-context";

export function StudioTopBar({
  blueprint,
  compiled,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onPatchBlueprint,
  onJumpToIssue,
  aiPrompt,
  onAiPromptChange,
  onRunAi,
  aiRunning,
  aiInputRef,
  saving,
  onSaveDraft,
  onPublish,
}: {
  blueprint: DocumentTypeBlueprint;
  compiled: CompiledBlueprintResult;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onPatchBlueprint: (patch: Partial<DocumentTypeBlueprint>) => void;
  onJumpToIssue: (target: { fieldKey?: string; nodeId?: string }) => void;
  aiPrompt: string;
  onAiPromptChange: (val: string) => void;
  onRunAi: () => void;
  aiRunning: boolean;
  aiInputRef?: React.RefObject<HTMLInputElement | null>;
  saving: boolean;
  onSaveDraft: () => void;
  onPublish: () => void;
}) {
  const shell = useOptionalShell();
  const hrefFor = shell?.hrefFor ?? ((p: string) => p);

  return (
    <header
      data-print-hide
      className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border-subdued bg-card px-3 print:hidden"
    >
      {/* Left: Back + Inline Name + Prefix + Identity Popover */}
      <div className="flex min-w-0 items-center gap-2">
        <Button
          size="icon"
          variant="tertiary"
          aria-label="Back to document types"
          render={<Link href={hrefFor("/settings/document-types")} />}
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
        </Button>

        <Input
          size="sm"
          aria-label="Document type name"
          value={blueprint.name}
          onChange={(e) => onPatchBlueprint({ name: e.target.value })}
          className="w-40 font-semibold sm:w-52"
        />

        <Badge variant="outline" className="hidden sm:inline-flex">
          {blueprint.prefix}
        </Badge>

        <Popover>
          <PopoverTrigger
            render={
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label="Identity and numbering settings"
              />
            }
          >
            <SettingsIcon aria-hidden="true" className="size-4" />
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="flex w-80 max-w-80 flex-col gap-3 rounded-popover border-0 bg-popover p-4 shadow-popover"
          >
            <span className="text-xs font-semibold text-foreground">
              Identity &amp; Numbering
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="st-prefix" className="text-xs">
                  Prefix
                </Label>
                <Input
                  id="st-prefix"
                  size="sm"
                  className="uppercase"
                  value={blueprint.prefix}
                  onChange={(e) =>
                    onPatchBlueprint({
                      prefix: e.target.value.toUpperCase().slice(0, 10),
                    })
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="st-code" className="text-xs">
                  URL code
                </Label>
                <Input
                  id="st-code"
                  size="sm"
                  value={blueprint.code}
                  onChange={(e) =>
                    onPatchBlueprint({
                      code: e.target.value.toLowerCase(),
                    })
                  }
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="st-fmt" className="text-xs">
                Numbering format
              </Label>
              <Input
                id="st-fmt"
                size="sm"
                value={blueprint.numbering.format}
                onChange={(e) =>
                  onPatchBlueprint({
                    numbering: {
                      ...blueprint.numbering,
                      format: e.target.value,
                    },
                  })
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Category</Label>
                <Select
                  value={blueprint.category}
                  onValueChange={(v) => {
                    if (v)
                      onPatchBlueprint({
                        category: v as StudioDocCategory,
                      });
                  }}
                >
                  <SelectTrigger size="sm" aria-label="Category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {STUDIO_DOC_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Kernel type</Label>
                <Select
                  value={blueprint.baseVoucherType}
                  onValueChange={(v) => {
                    if (v)
                      onPatchBlueprint({
                        baseVoucherType: v as StudioBaseVoucherType,
                      });
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Base kernel voucher type"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {STUDIO_BASE_VOUCHER_TYPES.map((vt) => (
                      <SelectItem key={vt} value={vt}>
                        {vt}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="st-fy" className="text-xs">
                Reset sequence every FY
              </Label>
              <Switch
                id="st-fy"
                checked={blueprint.numbering.fyReset}
                onCheckedChange={(checked) =>
                  onPatchBlueprint({
                    numbering: { ...blueprint.numbering, fyReset: checked },
                  })
                }
              />
            </div>
          </PopoverContent>
        </Popover>

        <div className="hidden items-center gap-0.5 md:flex">
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Undo (Ctrl+Z)"
            disabled={!canUndo}
            onClick={onUndo}
          >
            <UndoIcon aria-hidden="true" className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Redo (Ctrl+Shift+Z)"
            disabled={!canRedo}
            onClick={onRedo}
          >
            <RedoIcon aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>

      {/* Center: Inline AI Architect Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onRunAi();
        }}
        className="hidden min-w-0 max-w-md flex-1 items-center gap-1.5 lg:flex"
      >
        <Input
          ref={aiInputRef}
          size="sm"
          aria-label="AI Document Architect prompt"
          placeholder="Describe a change or generate from scratch..."
          value={aiPrompt}
          onChange={(e) => onAiPromptChange(e.target.value)}
        />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          disabled={aiRunning || aiPrompt.trim().length < 3}
        >
          {aiRunning ? (
            <Spinner aria-hidden="true" className="size-3.5" />
          ) : (
            <SparklesIcon
              aria-hidden="true"
              className="size-3.5 text-primary"
            />
          )}
          <span>{aiRunning ? "Building" : "AI"}</span>
        </Button>
      </form>

      {/* Right: Real-Time Validation Pill + Save Draft + Publish */}
      <div className="flex shrink-0 items-center gap-2">
        <Popover>
          <PopoverTrigger
            render={
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                className="gap-1 px-1"
              />
            }
          >
            <Badge
              variant={compiled.ok ? "success-light" : "destructive-light"}
              className="gap-1"
            >
              {compiled.ok ? (
                <CheckCircle2Icon aria-hidden="true" className="size-3" />
              ) : (
                <AlertTriangleIcon aria-hidden="true" className="size-3" />
              )}
              <span className="hidden sm:inline">
                {compiled.ok
                  ? "Balanced (Dr = Cr)"
                  : `${compiled.errors.length} issue${compiled.errors.length === 1 ? "" : "s"}`}
              </span>
            </Badge>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="flex w-80 max-w-80 flex-col gap-2 p-3"
          >
            <span className="text-xs font-semibold text-foreground">
              {compiled.ok ? "Verification passed" : "Compiler diagnostics"}
            </span>
            {compiled.ok ? (
              <p className="text-xs text-muted-foreground tabular-nums">
                Acyclic DAG · Dr ₹{compiled.totalDebit} = Cr ₹
                {compiled.totalCredit}
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {compiled.errors.map((err, i) => (
                  <Button
                    key={`${err.code}-${i}`}
                    type="button"
                    size="sm"
                    variant="secondary"
                    tone="critical"
                    onClick={() =>
                      onJumpToIssue({
                        fieldKey: err.fieldKey,
                        nodeId: err.nodeId,
                      })
                    }
                    className="h-auto justify-start whitespace-normal py-1.5 text-left text-xs"
                  >
                    {err.message}
                  </Button>
                ))}
              </div>
            )}
          </PopoverContent>
        </Popover>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={saving}
          onClick={onSaveDraft}
          className="hidden sm:inline-flex"
        >
          Save Draft
        </Button>

        <Button
          type="button"
          size="sm"
          variant="primary"
          disabled={saving || !compiled.ok}
          onClick={onPublish}
        >
          {saving ? "Saving..." : "Publish"}
        </Button>
      </div>
    </header>
  );
}
