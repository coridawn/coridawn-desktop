"use client";

import * as React from "react";
import {
  PlusIcon,
  UploadIcon,
  XIcon,
  StarIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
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
        // Create local object URL for preview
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
    handleMove(index, 0);
  };

  return (
    <div className={cn("space-y-3", className)}>
      {/* Soft rounded media hero box (matching Shopify reference) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={cn(
          "group relative overflow-hidden rounded-2xl border transition-all duration-200 cursor-pointer select-none",
          "bg-[#f6f6f7] dark:bg-muted/30 border-border/70 hover:border-border hover:bg-[#f1f1f3] dark:hover:bg-muted/40",
          isDragOver && "border-primary ring-2 ring-primary/20 bg-primary/5",
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.pdf,.glb,.gltf"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />

        {/* Decorative 3D Product Illustrations framing the card (Shopify-authentic artistic background) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-between px-6 opacity-80 dark:opacity-40 overflow-hidden">
          {/* Left Decorative Shape: Modern Minimal Chair & Geometric Stairs */}
          <svg className="w-28 h-28 text-muted-foreground/30 -ml-4 transform -rotate-6 transition-transform group-hover:scale-105" viewBox="0 0 120 120" fill="none">
            <rect x="20" y="50" width="35" height="35" rx="6" fill="url(#grad1)" />
            <path d="M25 50 C25 30 50 30 50 50" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
            <path d="M55 40 L85 40 L85 70 L55 70 Z" fill="url(#grad2)" />
            <rect x="70" y="25" width="25" height="25" rx="4" fill="url(#grad3)" />
            <defs>
              <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.7" />
                <stop offset="100%" stopColor="#ec4899" stopOpacity="0.7" />
              </linearGradient>
              <linearGradient id="grad2" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#6366f1" stopOpacity="0.7" />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.7" />
              </linearGradient>
              <linearGradient id="grad3" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.7" />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.7" />
              </linearGradient>
            </defs>
          </svg>

          {/* Right Decorative Shape: Soft 3D Curved Cylinder & Armchair */}
          <svg className="w-32 h-32 text-muted-foreground/30 -mr-4 transform rotate-12 transition-transform group-hover:scale-105" viewBox="0 0 120 120" fill="none">
            <ellipse cx="60" cy="40" rx="25" ry="12" fill="url(#grad4)" />
            <path d="M35 40 C35 60 85 60 85 40 L85 75 C85 95 35 95 35 75 Z" fill="url(#grad5)" />
            <path d="M75 55 C90 55 105 65 105 80 L75 80 Z" fill="url(#grad6)" />
            <defs>
              <linearGradient id="grad4" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.8" />
              </linearGradient>
              <linearGradient id="grad5" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#ec4899" stopOpacity="0.6" />
              </linearGradient>
              <linearGradient id="grad6" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#f97316" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#eab308" stopOpacity="0.8" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Center Prompt & Action */}
        <div className="relative z-10 flex flex-col items-center justify-center py-10 px-4 text-center">
          <div className="mb-2.5 flex size-8 items-center justify-center rounded-full bg-card border border-border shadow-xs text-foreground group-hover:scale-110 transition-transform">
            <PlusIcon className="size-4 text-muted-foreground group-hover:text-foreground" />
          </div>
          <p className="text-xs font-semibold text-foreground tracking-tight">
            Upload images, spec sheets or 3D models
          </p>
          <p className="text-2xs text-text-secondary mt-0.5">
            Drag and drop files here, or click to browse
          </p>
        </div>
      </div>

      {/* Uploaded Media Thumbnails Grid */}
      {media.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5 pt-1">
          {media.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className={cn(
                "group relative aspect-square rounded-xl border overflow-hidden bg-card shadow-2xs transition-all",
                idx === 0 ? "border-primary ring-1 ring-primary/40" : "border-border",
              )}
            >
              {/* Image preview */}
              <img
                src={url}
                alt={`Product media ${idx + 1}`}
                className="size-full object-cover"
              />

              {/* Primary tag for first image */}
              {idx === 0 && (
                <span className="absolute top-1 left-1 rounded bg-black/75 text-white px-1.5 py-0.5 text-3xs font-semibold tracking-wider uppercase">
                  Primary
                </span>
              )}

              {/* Overlay hover actions */}
              <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-1">
                <div className="flex items-center justify-between">
                  {idx !== 0 ? (
                    <button
                      type="button"
                      title="Set as primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAsPrimary(idx);
                      }}
                      className="size-5 rounded bg-black/60 text-white flex items-center justify-center hover:bg-black/90 cursor-pointer"
                    >
                      <StarIcon className="size-3" />
                    </button>
                  ) : <div />}
                  <button
                    type="button"
                    title="Remove media"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemove(idx);
                    }}
                    className="size-5 rounded bg-black/60 text-white flex items-center justify-center hover:bg-critical/80 cursor-pointer"
                  >
                    <XIcon className="size-3" />
                  </button>
                </div>

                {/* Move Left / Right controls */}
                <div className="flex items-center justify-between">
                  {idx > 0 && (
                    <button
                      type="button"
                      title="Move left"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMove(idx, idx - 1);
                      }}
                      className="size-5 rounded bg-black/60 text-white flex items-center justify-center hover:bg-black/90 cursor-pointer"
                    >
                      <ChevronLeftIcon className="size-3" />
                    </button>
                  )}
                  {idx < media.length - 1 && (
                    <button
                      type="button"
                      title="Move right"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMove(idx, idx + 1);
                      }}
                      className="ml-auto size-5 rounded bg-black/60 text-white flex items-center justify-center hover:bg-black/90 cursor-pointer"
                    >
                      <ChevronRightIcon className="size-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
