"use client";

import * as React from "react";
import {
  STUDIO_AUDIENCES,
  type RepeaterColumnDef,
  type StudioAudience,
  type StudioColSpan,
  type StudioFieldDef,
} from "@coridawn/kernel/document-type-compiler";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import {
  ArrowLeftIcon,
  PlusIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";

export function FieldInspector({
  field,
  onChange,
  onClose,
  onRemove,
}: {
  field: StudioFieldDef;
  onChange: (patch: Partial<StudioFieldDef>) => void;
  onClose: () => void;
  onRemove: () => void;
}) {
  const optionsText = (field.options ?? []).join("\n");

  const handleAddColumn = () => {
    const existing = field.columns ?? [];
    const nextKey = `col_${existing.length + 1}`;
    const col: RepeaterColumnDef = {
      key: nextKey,
      label: `Column ${existing.length + 1}`,
      type: "text",
      width: "md",
    };
    onChange({ columns: [...existing, col] });
  };

  const handleUpdateColumn = (
    idx: number,
    patch: Partial<RepeaterColumnDef>,
  ) => {
    const next = (field.columns ?? []).map((c, i) =>
      i === idx ? { ...c, ...patch } : c,
    );
    onChange({ columns: next });
  };

  const handleRemoveColumn = (idx: number) => {
    onChange({
      columns: (field.columns ?? []).filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-surface p-3">
      <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
        <Button
          type="button"
          size="sm"
          variant="tertiary"
          onClick={onClose}
          className="gap-1 px-1.5"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-3.5" />
          <span>Fields</span>
        </Button>
        <span className="truncate text-xs font-semibold text-muted-foreground">
          {field.type}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="fi-label" className="text-xs">
          Label
        </Label>
        <Input
          id="fi-label"
          size="sm"
          value={field.label}
          onChange={(e) => onChange({ label: e.target.value })}
        />
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="fi-key" className="text-xs">
          Field key
        </Label>
        <Input
          id="fi-key"
          size="sm"
          value={field.key}
          onChange={(e) =>
            onChange({
              key: e.target.value
                .toLowerCase()
                .replace(/[^a-z0-9_]/g, "_"),
            })
          }
        />
      </div>

      <div className="flex flex-col gap-1">
        <Label className="text-xs">Width</Label>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-secondary p-0.5">
          {(
            [
              { span: 4, label: "1/3" },
              { span: 6, label: "1/2" },
              { span: 12, label: "Full" },
            ] as Array<{ span: StudioColSpan; label: string }>
          ).map(({ span, label }) => (
            <Button
              key={span}
              type="button"
              size="sm"
              variant={field.colSpan === span ? "secondary" : "tertiary"}
              onClick={() => onChange({ colSpan: span })}
              className="h-7 text-xs"
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {field.type !== "divider" && (
        <div className="flex items-center justify-between gap-2 py-1">
          <Label htmlFor="fi-req" className="text-xs">
            Required field
          </Label>
          <Switch
            id="fi-req"
            checked={field.required}
            onCheckedChange={(checked) => onChange({ required: checked })}
          />
        </div>
      )}

      <div className="flex flex-col gap-1">
        <Label className="text-xs">Visibility audience</Label>
        <Select
          value={field.audience ?? "both"}
          onValueChange={(val) => {
            if (val) onChange({ audience: val as StudioAudience });
          }}
        >
          <SelectTrigger size="sm" aria-label="Field visibility audience">
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {STUDIO_AUDIENCES.map((aud) => (
              <SelectItem key={aud} value={aud}>
                {aud === "both"
                  ? "Both Founder & CA Pro"
                  : aud === "founder"
                    ? "Founder only"
                    : "CA Pro only"}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>

      {field.type !== "divider" && field.type !== "item_table" && (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor="fi-placeholder" className="text-xs">
              Placeholder
            </Label>
            <Input
              id="fi-placeholder"
              size="sm"
              value={field.placeholder ?? ""}
              onChange={(e) => onChange({ placeholder: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="fi-default" className="text-xs">
              Default value
            </Label>
            <Input
              id="fi-default"
              size="sm"
              value={field.defaultValue ?? ""}
              onChange={(e) => onChange({ defaultValue: e.target.value })}
            />
          </div>
        </>
      )}

      {field.type === "select" && (
        <div className="flex flex-col gap-1">
          <Label htmlFor="fi-options" className="text-xs">
            Dropdown options
          </Label>
          <Textarea
            id="fi-options"
            size="sm"
            rows={4}
            placeholder="One option per line"
            value={optionsText}
            onChange={(e) =>
              onChange({
                options: e.target.value
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </div>
      )}

      {field.type === "computed" && (
        <div className="flex flex-col gap-1">
          <Label htmlFor="fi-formula" className="text-xs">
            Decimal.js formula
          </Label>
          <Textarea
            id="fi-formula"
            size="sm"
            rows={2}
            placeholder="e.g. SUM(items.amount) * 0.18"
            value={field.formula ?? ""}
            onChange={(e) => onChange({ formula: e.target.value })}
          />
        </div>
      )}

      {field.type === "item_table" && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs">Table columns</Label>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleAddColumn}
            >
              <PlusIcon aria-hidden="true" className="size-3" />
              <span>Column</span>
            </Button>
          </div>
          {(field.columns ?? []).map((col, idx) => (
            <div
              key={`${col.key}-${idx}`}
              className="flex items-center gap-1.5"
            >
              <Input
                size="sm"
                value={col.label}
                aria-label={`Column ${idx + 1} label`}
                onChange={(e) =>
                  handleUpdateColumn(idx, { label: e.target.value })
                }
              />
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Remove ${col.label}`}
                onClick={() => handleRemoveColumn(idx)}
              >
                <TrashIcon aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <Label htmlFor="fi-vis" className="text-xs">
          Show condition
        </Label>
        <Input
          id="fi-vis"
          size="sm"
          placeholder="e.g. amount > 5000"
          value={field.visibilityExpr ?? ""}
          onChange={(e) => onChange({ visibilityExpr: e.target.value })}
        />
      </div>

      <div className="mt-auto border-t border-border pt-3">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          tone="critical"
          className="w-full"
          onClick={onRemove}
        >
          <TrashIcon aria-hidden="true" className="size-3.5" />
          <span>Delete field</span>
        </Button>
      </div>
    </div>
  );
}
