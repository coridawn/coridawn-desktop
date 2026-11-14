"use client";

import React, { useState } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  FileTextIcon,
  TrashIcon,
  ImageAdd02Icon,
} from "@indisoftpro/ui/components/ui/icons";
import { FileDrop } from "@indisoftpro/ui/components/patterns/file-drop";
import { useItemEditor } from "../../context/item-context";

const ACCEPTED_IMAGE_TYPES =
  "image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif,.png,.jpg,.jpeg,.webp,.gif,.svg,.avif";

export function AdditionalTab() {
  const { state, dispatch } = useItemEditor();
  const { data } = state;

  const [newTag, setNewTag] = useState("");
  const [newAttachment, setNewAttachment] = useState("");
  const [newMediaUrl, setNewMediaUrl] = useState("");

  const customFields = data.customFields || [];
  const [cfKey, setCfKey] = useState("");
  const [cfVal, setCfVal] = useState("");

  // Media files handling (drag & drop)
  const handleImagesSelected = (files: File[]) => {
    files.forEach((file) => {
      if (file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = (e) => {
          const result = e.target?.result as string;
          if (result) {
            dispatch({
              type: "SET_FIELD",
              field: "media",
              value: [...(data.media || []), result],
            });
          }
        };
        reader.readAsDataURL(file);
      }
    });
  };

  const handleAddMediaUrl = () => {
    if (!newMediaUrl.trim()) return;
    dispatch({
      type: "SET_FIELD",
      field: "media",
      value: [...(data.media || []), newMediaUrl.trim()],
    });
    setNewMediaUrl("");
  };

  const handleRemoveMedia = (idx: number) => {
    dispatch({
      type: "SET_FIELD",
      field: "media",
      value: (data.media || []).filter((_, i) => i !== idx),
    });
  };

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
      {/* ------------------------------------------------------------------ */}
      {/* Product Images & Media (Drag & Drop)                               */}
      {/* ------------------------------------------------------------------ */}
      <Card className="border-border/80 shadow-(--p-shadow-100) lg:col-span-2">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <ImageAdd02Icon className="size-3.5 text-foreground" />
            <span>Product Images & Media Gallery</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <p className="text-xs text-muted-foreground">
            Drag and drop item photos for catalog, sales orders, and
            customer-facing catalogs. Supports PNG, JPG, WebP, GIF, SVG, and
            AVIF.
          </p>

          <FileDrop
            accept={ACCEPTED_IMAGE_TYPES}
            maxFiles={10}
            onFilesChange={handleImagesSelected}
            className="w-full"
          />

          {/* Quick URL entry for remote images */}
          <div className="flex gap-2 pt-1">
            <Input
              placeholder="Or paste remote image URL (e.g. https://cdn.example.com/item.webp)..."
              value={newMediaUrl}
              onChange={(e) => setNewMediaUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddMediaUrl();
                }
              }}
              className="h-8 text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddMediaUrl}
              disabled={!newMediaUrl.trim()}
              className="h-8 shrink-0 text-xs"
            >
              Add URL
            </Button>
          </div>

          {/* Media previews grid */}
          {data.media && data.media.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3 pt-2 border-t border-border/40">
              {data.media.map((imgUrl, idx) => (
                <div
                  key={idx}
                  className="group relative flex flex-col items-center justify-center rounded-xl border border-border/80 bg-muted/30 p-1.5 aspect-square overflow-hidden"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imgUrl}
                    alt={`Product item ${idx + 1}`}
                    className="h-full w-full object-contain rounded-lg"
                  />
                  {idx === 0 && (
                    <span className="absolute left-2 top-2 rounded bg-foreground/80 px-1.5 py-0.5 text-xs font-semibold text-background">
                      Cover
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => handleRemoveMedia(idx)}
                    title="Remove image"
                    className="absolute right-2 top-2 rounded-full bg-background/90 text-destructive shadow-(--p-shadow-100) opacity-0 transition-opacity group-hover:opacity-100 hover:bg-destructive hover:text-destructive-foreground"
                  >
                    <TrashIcon className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Attachments & Files                                                */}
      {/* ------------------------------------------------------------------ */}
      <Card className="border-border/80 shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <FileTextIcon className="size-3.5 text-foreground" />
            <span>Attachments & Document Links</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="flex gap-2">
            <Input
              placeholder="Paste document / specification PDF URL..."
              value={newAttachment}
              onChange={(e) => setNewAttachment(e.target.value)}
              className="h-8 text-xs"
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
            {!data.attachments || data.attachments.length === 0 ? (
              <span className="text-xs text-muted-foreground">
                No documents attached.
              </span>
            ) : (
              data.attachments.map((att, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs"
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
            <Label className="text-xs font-medium text-foreground">
              Categorization tags
            </Label>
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
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => handleRemoveTag(t)}
                    aria-label={`Remove tag ${t}`}
                    className="size-4 p-0 text-muted-foreground hover:bg-transparent hover:text-destructive"
                  >
                    ×
                  </Button>
                </span>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Custom Specification Attributes & Notes                            */}
      {/* ------------------------------------------------------------------ */}
      <Card className="border-border/80 shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Custom Attributes & Internal Notes
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          {/* Custom Fields Table */}
          <div className="flex flex-col gap-2">
            <Label className="text-xs font-medium text-foreground">
              Custom attributes
            </Label>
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
                    <span className="font-semibold text-foreground">
                      {cf.key}:
                    </span>{" "}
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
            <Label
              htmlFor="item-internal-notes"
              className="text-xs font-medium text-foreground"
            >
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
