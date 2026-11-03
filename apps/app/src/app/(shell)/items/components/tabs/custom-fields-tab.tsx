"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";

export interface CustomFieldRow {
  id: string;
  key: string;
  value: string;
}

interface CustomFieldsTabProps {
  customFields: CustomFieldRow[];
  onCustomFieldsChange: (fields: CustomFieldRow[]) => void;
}

export function CustomFieldsTab({
  customFields,
  onCustomFieldsChange,
}: CustomFieldsTabProps) {
  const addField = () => {
    onCustomFieldsChange([
      ...customFields,
      { id: `cf-${Date.now()}`, key: "", value: "" },
    ]);
  };

  const removeField = (id: string) => {
    onCustomFieldsChange(customFields.filter((f) => f.id !== id));
  };

  const updateField = (id: string, field: "key" | "value", text: string) => {
    onCustomFieldsChange(
      customFields.map((f) => (f.id === id ? { ...f, [field]: text } : f)),
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Custom Item Attributes</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Define arbitrary metadata properties specific to your trade or industry.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={addField} className="h-8 text-xs gap-1.5">
            <PlusIcon className="size-3.5" />
            Add Field
          </Button>
        </div>

        {customFields.length === 0 ? (
          <div className="rounded-lg border border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground">
            No custom fields configured. Click "Add Field" to attach custom attributes (e.g. Color, Gauge, Warranty).
          </div>
        ) : (
          <div className="space-y-2">
            {customFields.map((f) => (
              <div key={f.id} className="flex items-center gap-3">
                <Input
                  value={f.key}
                  onChange={(e) => updateField(f.id, "key", e.target.value)}
                  placeholder="Attribute Name (e.g. Material)"
                  className="w-1/3 text-xs font-medium"
                />
                <Input
                  value={f.value}
                  onChange={(e) => updateField(f.id, "value", e.target.value)}
                  placeholder="Attribute Value (e.g. Stainless Steel 304)"
                  className="flex-1 text-xs"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removeField(f.id)}
                  className="size-8 text-muted-foreground hover:text-destructive"
                >
                  <TrashIcon className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
