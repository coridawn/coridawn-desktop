"use client";

import React, { useState } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";
import { useItemEditor } from "../../context/item-context";

export function AdditionalTab() {
  const { state, dispatch } = useItemEditor();
  const { data } = state;

  const [newTag, setNewTag] = useState("");
  const [newAttachment, setNewAttachment] = useState("");
  const [newMedia, setNewMedia] = useState("");

  const customFields = data.customFields || [];

  const [cfKey, setCfKey] = useState("");
  const [cfVal, setCfVal] = useState("");

  const handleAddCustomField = () => {
    if (!cfKey.trim()) return;
    const next = [
      ...customFields,
      { key: cfKey.trim(), value: cfVal.trim(), type: "text" as const },
    ];
    dispatch({
      type: "SET_FIELD",
      field: "customFields",
      value: next,
    });
    setCfKey("");
    setCfVal("");
  };

  const handleRemoveCustomField = (idx: number) => {
    const next = customFields.filter((_, i) => i !== idx);
    dispatch({
      type: "SET_FIELD",
      field: "customFields",
      value: next,
    });
  };

  const handleAddTag = () => {
    if (!newTag.trim() || data.tags?.includes(newTag.trim())) return;
    dispatch({
      type: "SET_FIELD",
      field: "tags",
      value: [...(data.tags || []), newTag.trim()],
    });
    setNewTag("");
  };

  const handleRemoveTag = (tag: string) => {
    dispatch({
      type: "SET_FIELD",
      field: "tags",
      value: (data.tags || []).filter((t) => t !== tag),
    });
  };

  const handleAddAttachment = () => {
    if (!newAttachment.trim()) return;
    dispatch({
      type: "SET_FIELD",
      field: "attachments",
      value: [...(data.attachments || []), newAttachment.trim()],
    });
    setNewAttachment("");
  };

  const handleRemoveAttachment = (idx: number) => {
    dispatch({
      type: "SET_FIELD",
      field: "attachments",
      value: (data.attachments || []).filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Attachments & Files */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Attachments & Document Links
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="flex gap-2">
            <Input
              placeholder="Paste document / specification PDF URL..."
              value={newAttachment}
              onChange={(e) => setNewAttachment(e.target.value)}
              className="h-8 text-xs font-mono"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddAttachment}
              disabled={!newAttachment.trim()}
              className="h-8 shrink-0 text-xs"
            >
              Add file
            </Button>
          </div>

          <div className="flex flex-col gap-1.5">
            {(!data.attachments || data.attachments.length === 0) ? (
              <span className="text-xs text-muted-foreground">No documents attached.</span>
            ) : (
              data.attachments.map((att, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs font-mono"
                >
                  <span className="truncate">{att}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveAttachment(idx)}
                    className="size-6 p-0 text-muted-foreground hover:text-destructive"
                  >
                    <TrashIcon className="size-3.5" />
                  </Button>
                </div>
              ))
            )}
          </div>

          {/* Tags */}
          <div className="flex flex-col gap-1.5 pt-2 border-t border-border/40">
            <Label className="text-xs font-medium">Categorization tags</Label>
            <div className="flex gap-2">
              <Input
                placeholder="e.g. Fast-moving, Fragile, Import..."
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                className="h-7 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddTag}
                disabled={!newTag.trim()}
                className="h-7 shrink-0 text-xs"
              >
                Add
              </Button>
            </div>
            <div className="flex flex-wrap gap-1 pt-1">
              {data.tags?.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs text-foreground"
                >
                  <span>{t}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(t)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Custom Fields & Notes */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Custom Specification Attributes & Notes
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          {/* Custom Fields Table */}
          <div className="flex flex-col gap-2">
            <Label className="text-xs font-medium">Custom attributes</Label>
            <div className="flex gap-2">
              <Input
                placeholder="Attribute (e.g. Voltage)"
                value={cfKey}
                onChange={(e) => setCfKey(e.target.value)}
                className="h-7 text-xs"
              />
              <Input
                placeholder="Value (e.g. 230V AC)"
                value={cfVal}
                onChange={(e) => setCfVal(e.target.value)}
                className="h-7 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddCustomField}
                disabled={!cfKey.trim()}
                className="h-7 shrink-0 text-xs"
              >
                Add
              </Button>
            </div>

            <div className="flex flex-col gap-1 pt-1">
              {customFields.map((cf, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-md bg-muted/40 px-2 py-1 text-xs"
                >
                  <div>
                    <span className="font-semibold text-foreground">{cf.key}:</span>{" "}
                    <span className="text-muted-foreground">{cf.value}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveCustomField(idx)}
                    className="size-6 p-0 text-muted-foreground hover:text-destructive"
                  >
                    <TrashIcon className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {/* Internal Accounting Notes */}
          <div className="flex flex-col gap-1 pt-2 border-t border-border/40">
            <Label htmlFor="item-internal-notes" className="text-xs font-medium">
              Internal accounting notes
            </Label>
            <Textarea
              id="item-internal-notes"
              placeholder="Private notes visible only to accounting staff..."
              value={data.notes || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "notes",
                  value: e.target.value || null,
                })
              }
              rows={3}
              className="resize-none text-xs"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
