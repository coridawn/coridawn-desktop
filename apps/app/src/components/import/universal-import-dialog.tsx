"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type {
  MappableEntityType,
  MappingConfidenceTier,
} from "@indisoftpro/importers";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { FileUpload } from "@indisoftpro/ui/components/ui/file-upload";
import {
  CheckCircle2Icon,
  DownloadIcon,
  RefreshCwIcon,
  SpreadsheetIcon,
  UploadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import {
  commitUniversalImportAction,
  downloadImportTemplateAction,
  downloadSmartXlsxTemplateAction,
  previewUniversalImportAction,
  type UniversalImportPreviewData,
} from "@/app/(shell)/import/actions";
import { EmptyScene } from "@/components/patterns/empty-scene";

export interface UniversalImportDialogProps {
  entityType: MappableEntityType;
  triggerLabel?: string;
  disabled?: boolean;
  onSuccess?: () => void;
}

const ENTITY_LABELS: Record<MappableEntityType, string> = {
  parties: "Parties (Customers & Suppliers)",
  items: "Stock Items & Services",
  opening_balances: "Ledger Opening Balances",
  vouchers: "Vouchers & Entries",
};

function tierBadgeVariant(
  tier: MappingConfidenceTier,
): "success-light" | "info-light" | "warning-light" | "outline" {
  switch (tier) {
    case "exact":
      return "success-light";
    case "high":
      return "info-light";
    case "suggested":
      return "warning-light";
    default:
      return "outline";
  }
}

function tierLabel(tier: MappingConfidenceTier): string {
  switch (tier) {
    case "exact":
      return "Exact match";
    case "high":
      return "High confidence";
    case "suggested":
      return "Pattern match";
    default:
      return "Unmapped";
  }
}

function downloadBase64File(filename: string, base64: string, mimeType: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function fileToBase64(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function UniversalImportDialog({
  entityType,
  triggerLabel = "Import",
  disabled = false,
  onSuccess,
}: UniversalImportDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [sourceMode, setSourceMode] = React.useState<"file" | "gsheet">("file");
  const [file, setFile] = React.useState<File | null>(null);
  const [fileBase64, setFileBase64] = React.useState<string>("");
  const [googleSheetUrl, setGoogleSheetUrl] = React.useState("");
  const [selectedSheet, setSelectedSheet] = React.useState<string>("");
  const [selectedPresetId, setSelectedPresetId] = React.useState<string>("");
  const [savePresetName, setSavePresetName] = React.useState<string>("");
  const [duplicateMode, setDuplicateMode] = React.useState<
    "skip" | "update" | "create"
  >("update");

  const [preview, setPreview] =
    React.useState<UniversalImportPreviewData | null>(null);
  const [columnMap, setColumnMap] = React.useState<Record<string, number>>({});
  const [busy, setBusy] = React.useState(false);
  const [committing, setCommitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [commitResult, setCommitResult] = React.useState<{
    created: number;
    updated: number;
    skipped: number;
    warnings: string[];
  } | null>(null);

  const runPreview = React.useCallback(
    async (opts?: {
      nextFile?: File | null;
      nextBase64?: string;
      nextSheet?: string;
      nextPresetId?: string;
      nextUrl?: string;
    }) => {
      const activeFile = opts?.nextFile !== undefined ? opts.nextFile : file;
      const activeBase64 =
        opts?.nextBase64 !== undefined ? opts.nextBase64 : fileBase64;
      const activeUrl =
        opts?.nextUrl !== undefined ? opts.nextUrl : googleSheetUrl;

      if (sourceMode === "file" && !activeFile && !activeBase64) return;
      if (sourceMode === "gsheet" && !activeUrl.trim()) return;

      setBusy(true);
      setError(null);
      setCommitResult(null);

      try {
        let b64 = activeBase64;
        if (sourceMode === "file" && activeFile && !b64) {
          b64 = await fileToBase64(activeFile);
          setFileBase64(b64);
        }

        const res = await previewUniversalImportAction({
          entityType,
          filename: activeFile?.name,
          base64: sourceMode === "file" ? b64 : undefined,
          googleSheetUrl: sourceMode === "gsheet" ? activeUrl.trim() : undefined,
          selectedSheet: opts?.nextSheet ?? (selectedSheet || undefined),
          presetId: opts?.nextPresetId ?? (selectedPresetId || undefined),
        });

        if (!res.ok) {
          setError(res.error);
          setPreview(null);
          return;
        }

        setPreview(res.data);
        setSelectedSheet(res.data.selectedSheet);
        setColumnMap(res.data.mapping.columnMap);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not preview import file.",
        );
      } finally {
        setBusy(false);
      }
    },
    [
      entityType,
      file,
      fileBase64,
      googleSheetUrl,
      selectedPresetId,
      selectedSheet,
      sourceMode,
    ],
  );

  async function handleDownloadSmartXlsx() {
    const res = await downloadSmartXlsxTemplateAction(entityType);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    downloadBase64File(
      res.data.filename,
      res.data.base64,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  }

  async function handleDownloadCsvTemplate() {
    const csvKind = entityType === "vouchers" ? "parties" : entityType;
    const res = await downloadImportTemplateAction(csvKind);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    downloadTextFile(res.data.filename, res.data.csv, "text/csv;charset=utf-8");
  }

  async function handleCommit() {
    if (!preview) return;
    setCommitting(true);
    setError(null);

    try {
      const res = await commitUniversalImportAction({
        entityType,
        filename: file?.name,
        base64: sourceMode === "file" ? fileBase64 : undefined,
        googleSheetUrl:
          sourceMode === "gsheet" ? googleSheetUrl.trim() : undefined,
        selectedSheet,
        columnMap,
        duplicateMode,
        savePresetName: savePresetName.trim() || undefined,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setCommitResult(res.data);
      toastManager.add({
        type: "success",
        title: "Import complete",
        description: `Imported ${res.data.created} new, updated ${res.data.updated}, skipped ${res.data.skipped}.`,
      });
      router.refresh();
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not commit imported rows.",
      );
    } finally {
      setCommitting(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <UploadIcon aria-hidden="true" className="size-3.5" />
        {triggerLabel}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Import {ENTITY_LABELS[entityType]}</DialogTitle>
            <DialogDescription>
              Upload any Excel (.xlsx, .xls), CSV, TSV, or Tally/BUSY XML file
              — or paste a shared Google Sheets link. Columns are matched
              automatically.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-2 max-h-96 overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
              <span className="text-xs text-muted-foreground">
                Optional: start with a pre-formatted template with live dropdown
                lists
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadSmartXlsx}
                >
                  <DownloadIcon aria-hidden="true" className="size-3.5" />
                  Smart Excel (.xlsx)
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleDownloadCsvTemplate}
                >
                  <DownloadIcon aria-hidden="true" className="size-3.5" />
                  Plain CSV
                </Button>
              </div>
            </div>

            <Tabs
              value={sourceMode}
              onValueChange={(v) => {
                setSourceMode(v as "file" | "gsheet");
                setError(null);
              }}
              className="flex flex-col gap-3"
            >
              <TabsList>
                <TabsTrigger value="file">
                  Upload File (.xlsx / .xls / .csv / .xml)
                </TabsTrigger>
                <TabsTrigger value="gsheet">Google Sheets URL</TabsTrigger>
              </TabsList>

              <TabsContent value="file" className="flex flex-col gap-3">
                <FileUpload
                  accept=".xlsx,.xls,.csv,.tsv,.xml,.txt"
                  disabled={busy || committing}
                  label="Drop any Excel (.xlsx/.xls), CSV, TSV, or XML file here"
                  helperText="No special template required — Tally, BUSY, Vyapar, Zoho, and custom CA spreadsheets are auto-mapped."
                  onFilesChange={async (files) => {
                    const picked = files[0] ?? null;
                    setFile(picked);
                    setPreview(null);
                    setCommitResult(null);
                    if (picked) {
                      const b64 = await fileToBase64(picked);
                      setFileBase64(b64);
                      await runPreview({ nextFile: picked, nextBase64: b64 });
                    }
                  }}
                />
              </TabsContent>

              <TabsContent value="gsheet" className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="universal-gsheet-url">
                    Shared Google Sheets URL (Anyone with the link &rarr;
                    Viewer)
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="universal-gsheet-url"
                      placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0"
                      value={googleSheetUrl}
                      onChange={(e) => setGoogleSheetUrl(e.target.value)}
                      disabled={busy || committing}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy || committing || !googleSheetUrl.trim()}
                      onClick={() =>
                        void runPreview({ nextUrl: googleSheetUrl })
                      }
                    >
                      Fetch Sheet
                    </Button>
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            {busy && (
              <div className="flex flex-col gap-2" role="status">
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-24 w-full" />
              </div>
            )}

            {error && (
              <Alert variant="error">
                <AlertTitle>Import error</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>{error}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void runPreview()}
                  >
                    <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {commitResult && (
              <Alert variant="success">
                <AlertTitle className="flex items-center gap-2">
                  <CheckCircle2Icon aria-hidden="true" className="size-4" />
                  Import complete
                </AlertTitle>
                <AlertDescription className="text-xs">
                  Created <strong>{commitResult.created}</strong> · Updated{" "}
                  <strong>{commitResult.updated}</strong> · Skipped{" "}
                  <strong>{commitResult.skipped}</strong>.
                </AlertDescription>
              </Alert>
            )}

            {!preview && !busy && (
              <EmptyScene
                icon={SpreadsheetIcon}
                title="Ready to map your columns"
                description="Choose a spreadsheet or paste a Google Sheets link above to inspect automatic column matching and sample rows."
              />
            )}

            {preview && !busy && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="info-light">
                      Format: {preview.format.toUpperCase()}
                    </Badge>
                    <Badge variant="outline">
                      {preview.totalRows} data row
                      {preview.totalRows === 1 ? "" : "s"}
                    </Badge>
                    <Badge
                      variant={
                        preview.mapping.overallConfidence >= 0.85
                          ? "success-light"
                          : "warning-light"
                      }
                    >
                      Auto-map confidence:{" "}
                      {Math.round(preview.mapping.overallConfidence * 100)}%
                    </Badge>
                  </div>

                  {preview.sheets.length > 1 && (
                    <div className="flex items-center gap-2">
                      <Label
                        htmlFor="universal-sheet-picker"
                        className="text-xs"
                      >
                        Worksheet Tab
                      </Label>
                      <Select
                        value={selectedSheet}
                        items={preview.sheets.map((s) => ({
                          value: s,
                          label: s,
                        }))}
                        onValueChange={(val) => {
                          if (typeof val === "string") {
                            setSelectedSheet(val);
                            void runPreview({ nextSheet: val });
                          }
                        }}
                      >
                        <SelectTrigger
                          id="universal-sheet-picker"
                          className="w-44"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {preview.sheets.map((s) => (
                            <SelectItem key={s} value={s}>
                              {s}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                {preview.presets.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Label htmlFor="universal-preset-select" className="text-xs">
                      Saved Mapping Preset
                    </Label>
                    <Select
                      value={selectedPresetId}
                      items={preview.presets.map((p) => ({
                        value: p.id,
                        label: p.presetName,
                      }))}
                      onValueChange={(val) => {
                        if (typeof val === "string") {
                          setSelectedPresetId(val);
                          void runPreview({ nextPresetId: val });
                        }
                      }}
                    >
                      <SelectTrigger
                        id="universal-preset-select"
                        className="w-56"
                      >
                        <SelectValue placeholder="Choose saved preset" />
                      </SelectTrigger>
                      <SelectContent>
                        {preview.presets.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.presetName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="rounded-lg border border-border overflow-hidden">
                  <div className="bg-muted/40 px-3 py-2 text-xs font-semibold text-foreground flex items-center justify-between">
                    <span>Field Mapping</span>
                    <span className="text-muted-foreground font-normal">
                      Adjust any column assignment before importing
                    </span>
                  </div>
                  <div className="divide-y divide-border">
                    {preview.mapping.targetFields.map((field) => {
                      const mappedColIdx = columnMap[field.key];
                      const suggestion = preview.mapping.suggestions.find(
                        (s) => s.sourceColumnIndex === mappedColIdx,
                      );
                      const sampleVal =
                        mappedColIdx !== undefined && mappedColIdx >= 0
                          ? (preview.sampleRows[0]?.[mappedColIdx] ?? "")
                          : "";

                      const headerOptions = [
                        { value: "__none__", label: "— Do not import —" },
                        ...preview.headers.map((h, idx) => ({
                          value: String(idx),
                          label: h || `Column ${idx + 1}`,
                        })),
                      ];

                      return (
                        <div
                          key={field.key}
                          className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 px-3 py-2 text-sm"
                        >
                          <div className="sm:col-span-4 flex items-center gap-1.5">
                            <span className="font-medium text-foreground">
                              {field.label}
                            </span>
                            {field.required && (
                              <Badge variant="destructive-light">
                                Required
                              </Badge>
                            )}
                          </div>
                          <div className="sm:col-span-5">
                            <Select
                              value={
                                mappedColIdx !== undefined && mappedColIdx >= 0
                                  ? String(mappedColIdx)
                                  : "__none__"
                              }
                              items={headerOptions}
                              onValueChange={(val) => {
                                setColumnMap((prev) => {
                                  const next = { ...prev };
                                  if (val === "__none__" || val === null) {
                                    delete next[field.key];
                                  } else {
                                    next[field.key] = Number(val);
                                  }
                                  return next;
                                });
                              }}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {headerOptions.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="sm:col-span-3 flex flex-col items-end gap-0.5">
                            {suggestion ? (
                              <Badge variant={tierBadgeVariant(suggestion.tier)}>
                                {tierLabel(suggestion.tier)}
                              </Badge>
                            ) : (
                              <Badge variant="outline">Unmapped</Badge>
                            )}
                            {sampleVal && (
                              <span className="text-xs text-muted-foreground truncate max-w-40">
                                e.g. {sampleVal}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="universal-dup-mode" className="text-xs">
                      When a record with the same name already exists
                    </Label>
                    <Select
                      value={duplicateMode}
                      items={[
                        {
                          value: "update",
                          label: "Update existing master record",
                        },
                        { value: "skip", label: "Skip duplicate rows" },
                        {
                          value: "create",
                          label: "Create new with row suffix",
                        },
                      ]}
                      onValueChange={(val) => {
                        if (
                          val === "skip" ||
                          val === "update" ||
                          val === "create"
                        ) {
                          setDuplicateMode(val);
                        }
                      }}
                    >
                      <SelectTrigger id="universal-dup-mode">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="update">
                          Update existing master record
                        </SelectItem>
                        <SelectItem value="skip">
                          Skip duplicate rows
                        </SelectItem>
                        <SelectItem value="create">
                          Create new with row suffix
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="universal-preset-name" className="text-xs">
                      Save mapping preset for future imports (optional)
                    </Label>
                    <Input
                      id="universal-preset-name"
                      placeholder="e.g. CA Tally Export Format"
                      value={savePresetName}
                      onChange={(e) => setSavePresetName(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Close
            </Button>
            <Button
              type="button"
              disabled={!preview || busy || committing}
              loading={committing}
              onClick={() => void handleCommit()}
            >
              <UploadIcon aria-hidden="true" className="size-3.5" />
              {committing
                ? "Importing rows..."
                : `Import ${preview?.totalRows ?? 0} Row${preview?.totalRows === 1 ? "" : "s"}`}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
