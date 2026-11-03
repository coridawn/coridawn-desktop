"use client";

import * as React from "react";
import {
  PlusIcon,
  XIcon,
  StarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { cn } from "@indisoftpro/ui/lib/utils";

interface MediaUploaderProps {
  media: string[];
  onChange: (media: string[]) => void;
  className?: string;
}

export function MediaUploader({ media, onChange, className }: MediaUploaderProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = React.useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const newMedia: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file) {
        const url = URL.createObjectURL(file);
        newMedia.push(url);
      }
    }
    onChange([...media, ...newMedia]);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleRemove = (index: number) => {
    const updated = media.filter((_, idx) => idx !== index);
    onChange(updated);
  };

  const handleMove = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= media.length) return;
    const updated = [...media];
    const item = updated.splice(fromIndex, 1)[0];
    if (item) {
      updated.splice(toIndex, 0, item);
      onChange(updated);
    }
  };

  const setAsPrimary = (index: number) => {
    if (index === 0) return;
    const updated = [...media];
    const item = updated.splice(index, 1)[0];
    if (item) {
      updated.unshift(item);
      onChange(updated);
    }
  };

  return (
    <div className={cn("space-y-3", className)}>
      {/* Hero Empty Dropzone Card (Matching Shopify) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={cn(
          "group relative rounded-xl border border-dashed p-8 transition-all cursor-pointer flex flex-col items-center justify-center text-center",
          isDragOver
            ? "border-primary bg-primary/5"
            : "border-border bg-surface-secondary/70 hover:bg-surface-secondary hover:border-border/80",
        )}
      >
        <Input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.pdf,.glb,.gltf"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />

        {/* Decorative 3D-style Product Illustration in Center (Tasteful SVG Shapes) */}
        <div className="relative mb-3 flex items-center justify-center pointer-events-none">
          <svg
            width="120"
            height="80"
            viewBox="0 0 120 80"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="transition-transform group-hover:scale-105 duration-300"
          >
            {/* Soft shadow base */}
            <ellipse cx="60" cy="68" rx="42" ry="7" fill="currentColor" className="text-muted/40" />

            {/* Left geometric pillar/prism */}
            <path
              d="M32 30 L48 22 L48 54 L32 62 Z"
              fill="currentColor"
              className="text-muted/60"
            />
            <path
              d="M48 22 L64 30 L64 62 L48 54 Z"
              fill="currentColor"
              className="text-muted/80"
            />
            <path
              d="M32 30 L48 22 L64 30 L48 38 Z"
              fill="currentColor"
              className="text-muted/40"
            />

            {/* Center soft cylinder / 3D pedestal */}
            <ellipse cx="60" cy="40" rx="20" ry="8" fill="currentColor" className="text-primary/30" />
            <path
              d="M40 40 V56 C40 60 80 60 80 56 V40 Z"
              fill="currentColor"
              className="text-primary/20"
            />
            <ellipse cx="60" cy="40" rx="16" ry="6" fill="currentColor" className="text-primary/40" />

            {/* Floating stylish sphere */}
            <circle cx="78" cy="24" r="10" fill="currentColor" className="text-chart-2/40" />
            <circle cx="76" cy="22" r="3" fill="currentColor" className="text-white/60" />
          </svg>

          {/* Centered '+' Icon Pill button */}
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-8 items-center justify-center rounded-full bg-card border border-border shadow-xs text-foreground group-hover:scale-110 transition-transform">
              <PlusIcon className="size-4" />
            </span>
          </div>
        </div>

        <p className="text-xs font-semibold text-foreground">
          Upload images, spec sheets or 3D models
        </p>
        <p className="text-[11px] text-text-secondary mt-0.5">
          Drag and drop media files or click to browse (PNG, JPG, WebP, PDF)
        </p>
      </div>

      {/* Thumbnails Row if media exists */}
      {media.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
            <span>Uploaded Media ({media.length})</span>
            <span className="text-2xs text-muted-foreground">First image is primary</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {media.map((url, idx) => {
              const isPrimary = idx === 0;
              return (
                <div
                  key={`${url}-${idx}`}
                  className={cn(
                    "group relative aspect-square rounded-lg border overflow-hidden bg-card transition-all",
                    isPrimary ? "border-primary ring-2 ring-primary/20" : "border-border hover:border-border/80",
                  )}
                >
                  {/* Image Preview */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={`Product item media ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />

                  {/* Primary Badge */}
                  {isPrimary && (
                    <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-neutral-900/85 px-1.5 py-0.5 text-[9px] font-semibold text-white shadow-xs backdrop-blur-xs">
                      <StarIcon className="size-2.5 text-amber-400 fill-amber-400" />
                      Primary
                    </span>
                  )}

                  {/* Hover Controls Overlay */}
                  <div className="absolute inset-0 bg-neutral-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-1.5 text-white">
                    <div className="flex items-center justify-between">
                      {!isPrimary && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAsPrimary(idx);
                          }}
                          className="size-6 text-white hover:text-amber-300"
                          title="Set as primary"
                        >
                          <StarIcon className="size-3.5" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemove(idx);
                        }}
                        className="size-6 ml-auto text-white hover:text-destructive"
                        title="Delete image"
                      >
                        <XIcon className="size-3.5" />
                      </Button>
                    </div>

                    {/* Move Left / Right controls */}
                    <div className="flex items-center justify-between">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMove(idx, idx - 1);
                        }}
                        className="size-6 text-white hover:bg-white/20 disabled:opacity-30"
                        title="Move left"
                      >
                        <ChevronLeftIcon className="size-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={idx === media.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMove(idx, idx + 1);
                        }}
                        className="size-6 text-white hover:bg-white/20 disabled:opacity-30"
                        title="Move right"
                      >
                        <ChevronRightIcon className="size-3" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
