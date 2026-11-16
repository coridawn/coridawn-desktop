"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  EditIcon,
  UploadIcon,
  FileTextIcon,
  TrashIcon,
  CheckIcon,
  LoaderIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import type { CompanyInvoiceProfile } from "../../types";
import { saveCompanyInvoiceProfileAction } from "@/app/(shell)/vouchers/flow-actions";

export interface DigitalSignatureDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: CompanyInvoiceProfile;
  onProfileUpdated: (updated: CompanyInvoiceProfile) => void;
}

type TabMode = "draw" | "type" | "upload";

export function DigitalSignatureDialog({
  open,
  onOpenChange,
  profile,
  onProfileUpdated,
}: DigitalSignatureDialogProps) {
  const [activeTab, setActiveTab] = React.useState<TabMode>("draw");
  const [signatoryName, setSignatoryName] = React.useState(
    profile.signatoryName || profile.legalName || "",
  );
  const [designation, setDesignation] = React.useState("Authorised Signatory");
  const [inkColor, setInkColor] = React.useState<"slate" | "navy">("navy");
  const [typedFont, setTypedFont] = React.useState<
    "script" | "formal" | "handwriting"
  >("script");
  const [signaturePreview, setSignaturePreview] = React.useState<string | null>(
    profile.signatoryImageUrl || null,
  );
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const resolveCanvasInk = React.useCallback(
    (tone: "slate" | "navy"): string => {
      if (typeof window === "undefined") return "currentColor";
      const probe = document.createElement("span");
      probe.className =
        tone === "navy" ? "text-info-foreground" : "text-foreground";
      document.body.appendChild(probe);
      const resolved = window.getComputedStyle(probe).color || "currentColor";
      probe.remove();
      return resolved;
    },
    [],
  );

  // Canvas drawing state
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = React.useState(false);
  const [hasDrawn, setHasDrawn] = React.useState(false);

  // Initialize state when dialog opens
  React.useEffect(() => {
    if (open) {
      setSignatoryName(profile.signatoryName || profile.legalName || "");
      setSignaturePreview(profile.signatoryImageUrl || null);
      setError(null);
      setHasDrawn(false);
    }
  }, [open, profile]);

  // Setup canvas
  React.useEffect(() => {
    if (open && activeTab === "draw" && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.strokeStyle = resolveCanvasInk(inkColor);
        ctx.lineWidth = 2.5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
      }
    }
  }, [open, activeTab, inkColor, resolveCanvasInk]);

  const startDrawing = (
    e:
      React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x =
      "touches" in e && e.touches[0]
        ? e.touches[0].clientX - rect.left
        : (e as React.MouseEvent).clientX - rect.left;
    const y =
      "touches" in e && e.touches[0]
        ? e.touches[0].clientY - rect.top
        : (e as React.MouseEvent).clientY - rect.top;

    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setHasDrawn(true);
  };

  const draw = (
    e:
      React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x =
      "touches" in e && e.touches[0]
        ? e.touches[0].clientX - rect.left
        : (e as React.MouseEvent).clientX - rect.left;
    const y =
      "touches" in e && e.touches[0]
        ? e.touches[0].clientY - rect.top
        : (e as React.MouseEvent).clientY - rect.top;

    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    if (canvasRef.current) {
      setSignaturePreview(canvasRef.current.toDataURL("image/png"));
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
    setSignaturePreview(null);
  };

  // Convert typed name to canvas signature
  const generateTypedSignature = React.useCallback(() => {
    if (!signatoryName.trim()) return;
    const offscreen = document.createElement("canvas");
    offscreen.width = 400;
    offscreen.height = 120;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, offscreen.width, offscreen.height);
    ctx.fillStyle = resolveCanvasInk(inkColor);

    if (typedFont === "script") {
      ctx.font =
        "italic 36px 'Brush Script MT', 'Segoe Script', cursive, sans-serif";
    } else if (typedFont === "formal") {
      ctx.font = "italic bold 30px Georgia, serif";
    } else {
      ctx.font = "italic 32px 'Comic Sans MS', cursive, sans-serif";
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      signatoryName.trim(),
      offscreen.width / 2,
      offscreen.height / 2,
    );
    setSignaturePreview(offscreen.toDataURL("image/png"));
  }, [signatoryName, inkColor, typedFont, resolveCanvasInk]);

  React.useEffect(() => {
    if (activeTab === "type") {
      generateTypedSignature();
    }
  }, [activeTab, generateTypedSignature]);

  // Handle image upload with auto-transparency (removes white background)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please upload an image file (PNG, JPG, or SVG).");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError("Signature image file must be under 2MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const offscreen = document.createElement("canvas");
        offscreen.width = img.width;
        offscreen.height = img.height;
        const ctx = offscreen.getContext("2d");
        if (!ctx) return;

        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(
          0,
          0,
          offscreen.width,
          offscreen.height,
        );
        const data = imgData.data;

        // Auto make pure white or near-white pixels transparent
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i]!;
          const g = data[i + 1]!;
          const b = data[i + 2]!;
          if (r > 230 && g > 230 && b > 230) {
            data[i + 3] = 0; // Alpha 0 (transparent)
          }
        }
        ctx.putImageData(imgData, 0, 0);
        setSignaturePreview(offscreen.toDataURL("image/png"));
        setError(null);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!signaturePreview) {
      setError("Please draw, type, or upload a signature image first.");
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const res = await saveCompanyInvoiceProfileAction({
        legalName: profile.legalName,
        tradeName: profile.tradeName,
        gstin: profile.gstin,
        pan: profile.pan,
        stateCode: profile.stateCode,
        address: profile.address,
        phone: profile.phone,
        email: profile.email,
        logoUrl: profile.logoUrl,
        bankName: profile.bankName,
        bankAccountNumber: profile.bankAccountNumber,
        bankIfsc: profile.bankIfsc,
        bankBranch: profile.bankBranch,
        upiId: profile.upiId,
        signatoryName: signatoryName.trim() || profile.legalName,
        signatoryImageUrl: signaturePreview,
        defaultTerms: profile.defaultTerms,
        defaultNotes: profile.defaultNotes,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onProfileUpdated({
        ...profile,
        signatoryName: signatoryName.trim() || profile.legalName,
        signatoryImageUrl: signaturePreview,
      });
      onOpenChange(false);
    } catch {
      setError("Could not save digital signature.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveSignature = async () => {
    setIsSaving(true);
    try {
      await saveCompanyInvoiceProfileAction({
        legalName: profile.legalName,
        signatoryName: signatoryName.trim() || profile.legalName,
        signatoryImageUrl: null,
      });
      onProfileUpdated({
        ...profile,
        signatoryImageUrl: null,
      });
      setSignaturePreview(null);
      onOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex size-9 items-center justify-center rounded-lg border border-border/80 bg-info/10 text-info-foreground">
              <EditIcon className="size-4.5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold">
                Authorised Signature
              </DialogTitle>
              <p className="text-xs text-muted-foreground">
                Appears on your printed invoices and PDFs above &apos;Authorised
                Signatory&apos;.
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {error && (
            <div className="rounded-md border border-destructive/20 bg-destructive/10 p-2 text-xs text-destructive">
              {error}
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted p-1 text-caption">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setActiveTab("draw")}
              className={cn(
                "flex h-7 items-center justify-center gap-1.5 rounded-md font-medium",
                activeTab === "draw"
                  ? "bg-surface text-foreground shadow-2xs hover:bg-surface"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <EditIcon className="size-3.5" />
              <span>Draw</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setActiveTab("type")}
              className={cn(
                "flex h-7 items-center justify-center gap-1.5 rounded-md font-medium",
                activeTab === "type"
                  ? "bg-surface text-foreground shadow-2xs hover:bg-surface"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <FileTextIcon className="size-3.5" />
              <span>Type</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setActiveTab("upload")}
              className={cn(
                "flex h-7 items-center justify-center gap-1.5 rounded-md font-medium",
                activeTab === "upload"
                  ? "bg-surface text-foreground shadow-2xs hover:bg-surface"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <UploadIcon className="size-3.5" />
              <span>Upload</span>
            </Button>
          </div>

          {/* Color & Font Customization Toolbar */}
          <div className="flex items-center justify-between text-caption text-muted-foreground">
            <span className="font-medium">Ink Colour:</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setInkColor("navy")}
                className={cn(
                  "flex size-6 items-center justify-center rounded-full bg-info-foreground p-0 ring-offset-1 hover:bg-info-foreground",
                  inkColor === "navy" && "ring-2 ring-focus",
                )}
                title="Navy Blue Ink"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setInkColor("slate")}
                className={cn(
                  "flex size-6 items-center justify-center rounded-full bg-foreground p-0 ring-offset-1 hover:bg-foreground",
                  inkColor === "slate" && "ring-2 ring-focus",
                )}
                title="Black Ink"
              />
            </div>
          </div>

          {/* Tab 1: Draw on Canvas */}
          {activeTab === "draw" && (
            <div className="space-y-2">
              <div className="relative rounded-lg bg-surface shadow-inner">
                <canvas
                  ref={canvasRef}
                  width={380}
                  height={130}
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                  className="w-full h-32 cursor-crosshair touch-none"
                />
                {!hasDrawn && !signaturePreview && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-caption text-muted-foreground">
                    Sign with your mouse or stylus here
                  </div>
                )}
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={clearCanvas}
                  className="inline-flex h-6 items-center gap-1 px-2 text-caption text-muted-foreground hover:text-foreground"
                >
                  <TrashIcon className="size-3" />
                  <span>Clear pad</span>
                </Button>
              </div>
            </div>
          )}

          {/* Tab 2: Type in Calligraphy Script */}
          {activeTab === "type" && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="sig-type-name" className="text-xs font-medium">
                  Name
                </Label>
                <Input
                  size="sm"
                  id="sig-type-name"
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                  placeholder="Enter full name"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Style:</span>
                {(["script", "formal", "handwriting"] as const).map((f) => (
                  <Button
                    key={f}
                    type="button"
                    size="xs"
                    variant={typedFont === f ? "default" : "outline"}
                    onClick={() => setTypedFont(f)}
                    className="capitalize text-caption h-7"
                  >
                    {f}
                  </Button>
                ))}
              </div>

              {/* Rendered Preview Canvas */}
              {signaturePreview && (
                <div className="flex h-24 items-center justify-center rounded-lg bg-surface p-2 shadow-2xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={signaturePreview}
                    alt="Signature Preview"
                    className="max-h-20 max-w-full object-contain"
                  />
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Upload Image */}
          {activeTab === "upload" && (
            <div className="space-y-3">
              <div className="flex flex-col items-center justify-center rounded-lg border-2 border-solid border-border bg-muted/50 p-4 text-center hover:bg-muted transition-colors">
                <UploadIcon className="size-6 text-muted-foreground mb-1" />
                <Label
                  htmlFor="sig-file"
                  className="cursor-pointer text-xs font-semibold text-info-foreground hover:underline"
                >
                  Choose signature image file
                </Label>
                <span className="text-caption text-muted-foreground mt-0.5">
                  PNG, JPG, or SVG (white background auto-removed)
                </span>
                <Input
                  id="sig-file"
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>

              {signaturePreview && (
                <div className="flex h-24 items-center justify-center rounded-lg bg-surface p-2 shadow-2xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={signaturePreview}
                    alt="Uploaded Signature"
                    className="max-h-20 max-w-full object-contain"
                  />
                </div>
              )}
            </div>
          )}

          {/* Signatory Name & Designation Fields */}
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border">
            <div className="space-y-1">
              <Label htmlFor="sig-name" className="text-xs font-medium">
                Signatory Name
              </Label>
              <Input
                size="sm"
                id="sig-name"
                value={signatoryName}
                onChange={(e) => setSignatoryName(e.target.value)}
                placeholder="e.g. Rajesh Sharma"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sig-desig" className="text-xs font-medium">
                Designation
              </Label>
              <Input
                size="sm"
                id="sig-desig"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Authorised Signatory"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/30 px-3 py-2">
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-foreground">
                DSC / eSign (USB Token)
              </p>
              <p className="text-xs text-muted-foreground">
                Class-3 cryptographic hardware token signing
              </p>
            </div>
            <Badge variant="outline">Not connected</Badge>
          </div>
        </div>

        <DialogFooter className="pt-2 border-t border-border flex items-center justify-between sm:justify-between">
          {profile.signatoryImageUrl ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRemoveSignature}
              disabled={isSaving}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              Remove
            </Button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={isSaving}
              className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isSaving ? (
                <>
                  <LoaderIcon className="size-3.5 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <>
                  <CheckIcon className="size-3.5" />
                  <span>Apply Signature</span>
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
