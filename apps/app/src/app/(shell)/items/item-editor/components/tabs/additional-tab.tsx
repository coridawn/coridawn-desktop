"use client";

import React, { useState } from "react";
import { FileDrop } from "@coridawn/ui/components/patterns/file-drop";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { FormField } from "@coridawn/ui/components/ui/field";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import { TrashIcon, XIcon } from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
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
    <div className="grid grid-cols-1 gap-5 @3xl/main:grid-cols-2">
      <FormCard id="card-media-gallery" className="@3xl/main:col-span-2">
        <FormCardHeader
          title="Product Images & Media"
          description="Upload product photos or paste an image URL. Supports PNG, JPG, WebP, GIF, SVG, and AVIF."
        />
        <FormCardBody className="flex flex-col gap-4">
          <FileDrop
            accept={ACCEPTED_IMAGE_TYPES}
            maxFiles={10}
            onFilesChange={handleImagesSelected}
            className="w-full"
          />

          <FormField id="item-media-url" label="Image URL">
            <div className="flex gap-2">
              <Input
                id="item-media-url"
                size="sm"
                placeholder="https://cdn.example.com/item.webp"
                value={newMediaUrl}
                onChange={(e) => setNewMediaUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddMediaUrl();
                  }
                }}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddMediaUrl}
                disabled={!newMediaUrl.trim()}
                className="shrink-0"
              >
                Add URL
              </Button>
            </div>
          </FormField>

          {data.media && data.media.length > 0 && (
            <div className="grid grid-cols-2 gap-3 border-t border-border-subdued pt-4 sm:grid-cols-4 md:grid-cols-6">
              {data.media.map((imgUrl, idx) => (
                <div
                  key={idx}
                  className="group relative flex aspect-square flex-col items-center justify-center overflow-hidden rounded-xl bg-surface-secondary/70 p-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imgUrl}
                    alt={`Product item ${idx + 1}`}
                    className="h-full w-full rounded-lg object-contain"
                  />
                  {idx === 0 && (
                    <Badge
                      variant="secondary"
                      size="xs"
                      className="absolute top-2 left-2"
                    >
                      Cover
                    </Badge>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-sm"
                    onClick={() => handleRemoveMedia(idx)}
                    aria-label={`Remove image ${idx + 1}`}
                    className="absolute top-2 right-2 rounded-full opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 text-destructive hover:text-destructive"
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </FormCardBody>
      </FormCard>

      <FormCard id="card-attachments-tags">
        <FormCardHeader
          title="Documents & Tags"
          description="Attach specification links and tags for quick filtering."
        />
        <FormCardBody className="flex flex-col gap-4">
          <FormField id="item-attachment-url" label="Document link">
            <div className="flex gap-2">
              <Input
                id="item-attachment-url"
                size="sm"
                placeholder="Paste specification or PDF URL..."
                value={newAttachment}
                onChange={(e) => setNewAttachment(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddAttachment();
                  }
                }}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddAttachment}
                disabled={!newAttachment.trim()}
                className="shrink-0"
              >
                Add file
              </Button>
            </div>
          </FormField>

          {data.attachments && data.attachments.length > 0 ? (
            <div className="flex flex-col divide-y divide-border-subdued rounded-xl bg-surface-secondary/50 px-3">
              {data.attachments.map((att, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 py-2 text-xs"
                >
                  <span className="truncate text-foreground">{att}</span>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon-sm"
                    aria-label={`Remove attachment ${idx + 1}`}
                    onClick={() => handleRemoveAttachment(idx)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">
              No documents attached yet.
            </span>
          )}

          <div className="border-t border-border-subdued pt-4">
            <FormField id="item-new-tag" label="Categorization tags">
              <div className="flex gap-2">
                <Input
                  id="item-new-tag"
                  size="sm"
                  placeholder="e.g. Fast-moving, Fragile, Import..."
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleAddTag}
                  disabled={!newTag.trim()}
                  className="shrink-0"
                >
                  Add
                </Button>
              </div>
            </FormField>
            {data.tags && data.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-2.5">
                {data.tags.map((t) => (
                  <Badge key={t} variant="secondary" className="gap-1 pr-1">
                    <span>{t}</span>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon-sm"
                      onClick={() => handleRemoveTag(t)}
                      aria-label={`Remove tag ${t}`}
                      className="size-4 p-0 text-muted-foreground hover:bg-transparent hover:text-destructive"
                    >
                      <XIcon className="size-3" aria-hidden="true" />
                    </Button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </FormCardBody>
      </FormCard>

      <FormCard id="card-custom-attributes">
        <FormCardHeader
          title="Custom Attributes & Notes"
          description="Add custom item specs and private accounting notes."
        />
        <FormCardBody className="flex flex-col gap-4">
          <FormField id="item-cf-key" label="Custom attributes">
            <div className="flex gap-2">
              <Input
                id="item-cf-key"
                size="sm"
                placeholder="Attribute (e.g. Voltage)"
                value={cfKey}
                onChange={(e) => setCfKey(e.target.value)}
              />
              <Input
                id="item-cf-val"
                aria-label="Attribute value"
                size="sm"
                placeholder="Value (e.g. 230V AC)"
                value={cfVal}
                onChange={(e) => setCfVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCustomField();
                  }
                }}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddCustomField}
                disabled={!cfKey.trim()}
                className="shrink-0"
              >
                Add
              </Button>
            </div>
          </FormField>

          {customFields.length > 0 && (
            <div className="flex flex-col divide-y divide-border-subdued rounded-xl bg-surface-secondary/50 px-3">
              {customFields.map((cf, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-foreground">
                      {cf.key}:
                    </span>{" "}
                    <span className="text-muted-foreground">{cf.value}</span>
                  </div>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon-sm"
                    aria-label={`Remove attribute ${cf.key}`}
                    onClick={() => handleRemoveCustomField(idx)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-border-subdued pt-4">
            <FormField
              id="item-internal-notes"
              label="Internal accounting notes"
              hint="Private notes visible only to your internal accounting team."
            >
              <Textarea
                id="item-internal-notes"
                placeholder="Notes for internal review..."
                value={data.notes || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "notes",
                    value: e.target.value || null,
                  })
                }
                rows={3}
                className="resize-none"
              />
            </FormField>
          </div>
        </FormCardBody>
      </FormCard>
    </div>
  );
}
