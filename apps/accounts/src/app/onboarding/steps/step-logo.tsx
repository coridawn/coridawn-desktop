"use client";

import * as React from "react";
import Image from "next/image";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  RefreshCwIcon,
  Loader2Icon,
  ChevronLeftIcon,
  ArrowRightIcon,
  BuildingIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface StepLogoProps {
  companyName: string;
  logoDataUri?: string;
  logoSeed?: string;
  onChange: (update: { logoDataUri: string; logoSeed?: string }) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function StepLogo({
  companyName,
  logoDataUri,
  logoSeed,
  onChange,
  onBack,
  onContinue,
}: StepLogoProps) {
  const [loadingIdenticon, setLoadingIdenticon] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleGenerateIdenticon = React.useCallback(
    async (seedString?: string) => {
      setLoadingIdenticon(true);
      setError(null);
      const seed =
        seedString ||
        `seed_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      try {
        const res = await fetch("/api/onboarding/logo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ seed }),
        });
        const data = await res.json();
        if (!res.ok)
          throw new Error(data.error || "Failed to generate identicon");

        onChange({
          logoDataUri: data.dataUri,
          logoSeed: seed,
        });
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : "Error generating identicon",
        );
      } finally {
        setLoadingIdenticon(false);
      }
    },
    [onChange],
  );

  const initialGenerated = React.useRef(false);
  React.useEffect(() => {
    if (!logoDataUri && !initialGenerated.current) {
      initialGenerated.current = true;
      const seed = logoSeed || companyName || "company";
      void (async () => {
        try {
          const res = await fetch("/api/onboarding/logo", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ seed }),
          });
          const data = await res.json();
          if (data.dataUri) {
            onChange({
              logoDataUri: data.dataUri,
              logoSeed: seed,
            });
          }
        } catch {
          // Fallback to manual click
        }
      })();
    }
  }, [logoDataUri, logoSeed, companyName, onChange]);

  const handleFileUpload = async (file: File) => {
    setError(null);
    if (file.size > 1024 * 1024) {
      setError("Image file exceeds 1 MB limit. Please select a smaller image.");
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/onboarding/logo", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to process logo");

      onChange({
        logoDataUri: data.dataUri,
        logoSeed: undefined, // Custom logo uploaded
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error uploading logo");
    } finally {
      setUploading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onContinue();
    }
  };

  return (
    <div className="flex h-full flex-col gap-6" onKeyDown={handleKeyDown}>
      <div>
        <h1 className="font-semibold text-2xl text-foreground">
          Company Logo & Branding
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload your official company emblem, or use our geometric identicon
          generator.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-destructive/8 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Main card */}
      <div className="flex flex-col gap-6">
        {/* Active logo preview */}
        <div className="flex items-center gap-5 border-b border-border pb-6">
          <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-b-2 border-border bg-white">
            {logoDataUri ? (
              <Image
                src={logoDataUri}
                alt="Selected logo"
                width={80}
                height={80}
                unoptimized
                className="size-full object-contain"
              />
            ) : (
              <BuildingIcon className="size-10 text-muted-foreground" />
            )}
          </div>

          <div className="flex flex-col">
            <span className="font-semibold text-sm text-foreground">
              {logoSeed ? "Brand Icon" : "Custom Brand Logo"}
            </span>
            <p className="text-xs text-muted-foreground mt-0.5">
              {logoSeed
                ? "Generated deterministically from your company name (GitHub-style identicon). Stable and regeneratable with one click."
                : "Optimized raster image (512px WebP, metadata stripped)."}
            </p>
            {logoSeed && (
              <div className="mt-2.5 flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleGenerateIdenticon()}
                  disabled={loadingIdenticon}
                  className="gap-1.5 text-xs h-7"
                >
                  <RefreshCwIcon
                    className={cn(
                      "size-3.5",
                      loadingIdenticon && "animate-spin",
                    )}
                  />
                  Regenerate icon
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Upload Custom Logo Section */}
        <div>
          <span className="text-xs font-medium text-foreground">
            Or upload your company logo
          </span>
          <p className="text-xs text-muted-foreground mt-0.5">
            PNG, JPG, WebP, or clean SVG • Max size 1 MB
          </p>

          <Input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileUpload(f);
            }}
            className="hidden"
          />

          <div className="mt-3 flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="gap-2 text-xs"
            >
              {uploading ? (
                <Loader2Icon className="size-4 animate-spin" />
              ) : (
                <BuildingIcon className="size-4" />
              )}
              {uploading ? "Processing Image..." : "Upload Logo Image"}
            </Button>

            {!logoSeed && logoDataUri && (
              <span className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckIcon className="size-3.5" />
                Custom logo uploaded
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between mt-auto">
        <Button
          onClick={onBack}
          size="lg"
          variant="outline"
          className="gap-1.5"
        >
          <ChevronLeftIcon className="size-4" strokeWidth={2} />
          Back
        </Button>

        <Button
          onClick={onContinue}
          size="lg"
          variant="solid"
          className="gap-1.5"
        >
          Review & Finish
          <ArrowRightIcon className="size-4" strokeWidth={2} />
        </Button>
      </div>
    </div>
  );
}
