"use client";

import * as React from "react";
import { getPrintPaperSpec, type PrintPaperId } from "@coridawn/ui/print";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { DownloadIcon, PrinterIcon } from "@coridawn/ui/components/ui/icons";
import {
  readDocumentPrintPreference,
  saveDocumentPrintPreference,
  type PrintableDocType,
  type PrintSectionToggles,
  type VoucherPrintTemplateId,
} from "@/lib/print/print-settings";
import { printElementInIsolatedIframe } from "@/lib/print/print-orchestrator";
import {
  encodeVoucherToEscPos,
  getEscPosCapabilities,
  printRawEscPosViaSerial,
  type EscPosVoucherDoc,
} from "@/lib/print/escpos-printer";

export interface PrintPreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  docType: PrintableDocType;
  title: string;
  pdfUrl?: string | null;
  escPosDoc?: EscPosVoucherDoc | null;
  renderPreview: (opts: {
    paperId: PrintPaperId;
    templateId: VoucherPrintTemplateId;
    sections: PrintSectionToggles;
  }) => React.ReactNode;
}

const PAPER_OPTIONS: ReadonlyArray<{ id: PrintPaperId; label: string }> = [
  { id: "a4-portrait", label: "A4 Portrait" },
  { id: "a4-landscape", label: "A4 Landscape" },
  { id: "a5-portrait", label: "A5 Portrait" },
  { id: "a5-landscape", label: "A5 Landscape" },
  { id: "letter-portrait", label: "US Letter" },
  { id: "thermal-80", label: "80mm Thermal" },
  { id: "thermal-58", label: "58mm Thermal" },
];

const TEMPLATE_OPTIONS: ReadonlyArray<{
  id: VoucherPrintTemplateId;
  label: string;
}> = [
  { id: "modern-chalkhill", label: "Modern Chalkhill" },
  { id: "gst-classic", label: "GST Classic" },
  { id: "compact-business", label: "Compact Business" },
  { id: "thermal-80", label: "Thermal 80mm" },
  { id: "thermal-58", label: "Thermal 58mm" },
];

/**
 * Centralized Coridawn Print Preview & Settings Modal:
 * - True-to-scale preview with physical paper dimensions badge.
 * - Quick format switcher (`A4`, `A4 Landscape`, `A5`, `80mm`, `58mm`).
 * - Dynamic hidden-iframe printing (suppresses browser headers/footers via `@page { margin: 0 }`).
 * - Exact-MediaBox Vector PDF download/print button.
 * - Direct ESC/POS Thermal Printing (WebSerial) with graceful fallback.
 * - Per-document-type "Set as default" persistence.
 */
export function PrintPreviewModal({
  open,
  onOpenChange,
  docType,
  title,
  pdfUrl,
  escPosDoc,
  renderPreview,
}: PrintPreviewModalProps) {
  const previewRef = React.useRef<HTMLDivElement | null>(null);
  const [paperId, setPaperId] = React.useState<PrintPaperId>("a4-portrait");
  const [templateId, setTemplateId] =
    React.useState<VoucherPrintTemplateId>("modern-chalkhill");
  const [copies, setCopies] = React.useState<number>(1);
  const [saveAsDefault, setSaveAsDefault] = React.useState<boolean>(false);
  const [sections, setSections] = React.useState<PrintSectionToggles>({
    showLogo: true,
    showBankAndQr: true,
    showHsnSummary: true,
    showSignature: true,
  });
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const saved = readDocumentPrintPreference(docType);
    setPaperId(saved.paperId);
    setTemplateId(saved.templateId);
    setCopies(saved.copies);
    setSections(saved.sections);
    setSaveAsDefault(false);
    setStatusMsg(null);
  }, [open, docType]);

  const spec = getPrintPaperSpec(paperId);
  const caps = getEscPosCapabilities();

  const maybePersistDefault = () => {
    if (saveAsDefault) {
      saveDocumentPrintPreference(docType, {
        paperId,
        templateId,
        copies,
        sections,
      });
    }
  };

  const handleDynamicPrint = async () => {
    if (!previewRef.current) return;
    maybePersistDefault();
    const res = await printElementInIsolatedIframe(previewRef.current, {
      paperId,
      title,
      copies,
    });
    if (!res.ok) {
      setStatusMsg(res.error ?? "Print could not start.");
    }
  };

  const handleThermalPrint = async () => {
    if (!escPosDoc) return;
    maybePersistDefault();
    const widthMm = paperId === "thermal-58" ? 58 : 80;
    const bytes = encodeVoucherToEscPos(escPosDoc, { widthMm });
    const res = await printRawEscPosViaSerial(bytes);
    if (res.ok) {
      setStatusMsg(
        `Sent ${bytes.length} bytes to ${widthMm}mm thermal printer.`,
      );
    } else {
      setStatusMsg(res.error ?? "Thermal print failed.");
    }
  };

  const pdfFormatParam =
    paperId === "a4-portrait"
      ? "a4"
      : paperId === "a5-portrait"
        ? "a5"
        : paperId === "letter-portrait"
          ? "letter"
          : paperId;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl p-0 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] max-h-[88vh]">
          {/* Preview Canvas */}
          <div className="flex flex-col bg-surface-secondary overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-card px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <DialogHeader className="space-y-0">
                  <DialogTitle className="text-sm font-semibold truncate">
                    {title}
                  </DialogTitle>
                  <DialogDescription className="sr-only">
                    Configure paper size, template, and print output.
                  </DialogDescription>
                </DialogHeader>
                <Badge variant="info-light" className="shrink-0 tabular-nums">
                  {spec.shortLabel} · {spec.widthMm} ×{" "}
                  {spec.heightMm ? `${spec.heightMm} mm` : "auto"}
                </Badge>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-6 flex justify-center items-start">
              <div
                ref={previewRef}
                className="bg-paper shadow-container origin-top"
              >
                {renderPreview({ paperId, templateId, sections })}
              </div>
            </div>
          </div>

          {/* Right Settings Panel */}
          <div className="flex flex-col gap-4 border-l border-border bg-card p-4 overflow-y-auto">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Paper size</Label>
              <Select
                value={paperId}
                onValueChange={(val) => {
                  if (!val) return;
                  const next = val as PrintPaperId;
                  setPaperId(next);
                  if (next === "thermal-80") setTemplateId("thermal-80");
                  else if (next === "thermal-58") setTemplateId("thermal-58");
                  else if (
                    templateId === "thermal-80" ||
                    templateId === "thermal-58"
                  ) {
                    setTemplateId("modern-chalkhill");
                  }
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAPER_OPTIONS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Template</Label>
              <Select
                value={templateId}
                onValueChange={(val) => {
                  if (val) setTemplateId(val as VoucherPrintTemplateId);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TEMPLATE_OPTIONS.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="print-copies" className="text-xs font-medium">
                Copies
              </Label>
              <Input
                id="print-copies"
                type="text"
                inputMode="numeric"
                value={String(copies)}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "");
                  const parsed = digits ? Number(digits) : 1;
                  setCopies(Math.max(1, Math.min(parsed, 10)));
                }}
              />
            </div>

            <div className="space-y-2 border-t border-border-subdued pt-3">
              <span className="text-xs font-medium text-foreground">
                Sections
              </span>
              {(
                [
                  { key: "showLogo", label: "Business logo" },
                  { key: "showBankAndQr", label: "Bank details & UPI QR" },
                  { key: "showHsnSummary", label: "HSN / SAC tax summary" },
                  { key: "showSignature", label: "Authorised signatory" },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 text-xs text-foreground cursor-pointer"
                >
                  <Checkbox
                    checked={sections[item.key]}
                    onCheckedChange={(checked) =>
                      setSections((prev) => ({
                        ...prev,
                        [item.key]: Boolean(checked),
                      }))
                    }
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground border-t border-border-subdued pt-3 cursor-pointer">
              <Checkbox
                checked={saveAsDefault}
                onCheckedChange={(c) => setSaveAsDefault(Boolean(c))}
              />
              <span>Set as default for this document type</span>
            </label>

            {spec.isThermal && (
              <p className="rounded-md bg-surface-secondary p-2 text-xs text-muted-foreground leading-relaxed">
                Tip: Pair a USB/Serial thermal printer for 1-click auto-cut
                printing, or keep <strong>Scale = 100%</strong> in the browser
                print dialog.
              </p>
            )}

            {statusMsg && (
              <p className="text-xs text-muted-foreground" role="status">
                {statusMsg}
              </p>
            )}

            <div className="mt-auto flex flex-col gap-2 pt-2">
              <Button
                type="button"
                variant="primary"
                className="w-full"
                onClick={handleDynamicPrint}
              >
                <PrinterIcon className="size-4" aria-hidden="true" />
                Print ({spec.shortLabel})
              </Button>

              {pdfUrl && (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  render={
                    <a
                      href={`${pdfUrl}?format=${pdfFormatParam}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={maybePersistDefault}
                    />
                  }
                >
                  <DownloadIcon className="size-4" aria-hidden="true" />
                  Print / Download Exact PDF
                </Button>
              )}

              {escPosDoc && spec.isThermal && caps.webSerial && (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={handleThermalPrint}
                >
                  Direct Thermal (USB / Serial)
                </Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
