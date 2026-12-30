"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  FileTextIcon,
  LoaderIcon,
  ChevronLeftIcon,
  AlertTriangleIcon,
} from "@coridawn/ui/components/ui/icons";
import type { ImportCompanyProfile } from "@/lib/import/adapter";
import { cn } from "@coridawn/ui/lib/utils";

export interface StepFileUploadProps {
  onBack: () => void;
  onProfileExtracted: (profile: ImportCompanyProfile, jobId: string) => void;
}

export function StepFileUpload({
  onBack,
  onProfileExtracted,
}: StepFileUploadProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setError(null);

    // Client-side quick check for Tally native data folder / proprietary files
    const lowerName = file.name.toLowerCase();
    if (
      lowerName.endsWith(".900") ||
      lowerName.endsWith(".tsf") ||
      lowerName.endsWith(".sav") ||
      lowerName.includes("company.900") ||
      lowerName.includes("tally.sav")
    ) {
      setError(
        "Tally's native data folder or backup cannot be read directly. Please use the TallyPrime Bridge agent, or export your company data to XML from Tally (Alt+E > Masters/Transactions > XML).",
      );
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setError("File exceeds the maximum size limit of 50 MB.");
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/onboarding/import/file", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to process import file");
      }

      onProfileExtracted(data.profile, data.jobId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error uploading file");
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  return (
    <div className="flex flex-col h-full gap-6">
      <div>
        <h1 className="font-semibold text-2xl text-foreground">
          Upload Company File
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Import company profile and opening books from an official Tally XML
          export or CSV template.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-lg bg-destructive/8 p-3 text-xs text-destructive leading-relaxed">
          <AlertTriangleIcon className="size-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Drag & Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={cn(
          "flex flex-col items-center justify-center rounded-xl border-2 border-solid p-8 text-center cursor-pointer transition-colors",
          isDragging
            ? "border-primary bg-primary/5"
            : "border-border bg-card hover:border-primary/50 hover:bg-surface/50",
        )}
      >
        <Input
          ref={fileInputRef}
          type="file"
          accept=".xml,.csv,.txt"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
          className="hidden"
        />

        <div className="flex size-12 items-center justify-center rounded-full border border-border bg-surface text-primary">
          {uploading ? (
            <LoaderIcon className="size-6 animate-spin" />
          ) : (
            <FileTextIcon className="size-6 text-muted-foreground" />
          )}
        </div>

        <p className="mt-3 font-medium text-sm text-foreground">
          {uploading
            ? "Analyzing and extracting profile..."
            : "Drop your file here, or browse"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Supports Tally XML (.xml) and Coridawn CSV templates (.csv) • Up to 50
          MB
        </p>
      </div>

      {/* Tally Export Instructions */}
      <div className="rounded-xl border border-border bg-surface/50 p-4 text-xs text-muted-foreground leading-relaxed">
        <span className="font-semibold text-foreground">
          How to export from TallyPrime:
        </span>
        <ol className="mt-2 flex flex-col gap-1.5 list-decimal list-inside">
          <li>
            Open your company in TallyPrime and press{" "}
            <strong className="text-foreground">Alt+E (Export)</strong>.
          </li>
          <li>
            Select <strong className="text-foreground">Masters</strong> or{" "}
            <strong className="text-foreground">Transactions</strong>.
          </li>
          <li>
            Configure format to{" "}
            <strong className="text-foreground">XML (Data Interchange)</strong>.
          </li>
          <li>Export and drag the generated .xml file above.</li>
        </ol>
        <p className="mt-2 text-xs text-muted-foreground/80">
          Note: Proprietary desktop database folders (Tally backup folders, Busy
          MDB, Vyapar dat) cannot be parsed without export. Use the Tally Bridge
          agent for live synchronization.
        </p>
      </div>

      <div className="flex items-center justify-between mt-auto">
        <Button
          onClick={onBack}
          size="md"
          variant="secondary"
          className="gap-2"
        >
          <ChevronLeftIcon className="size-4" />
          Back
        </Button>
      </div>
    </div>
  );
}
