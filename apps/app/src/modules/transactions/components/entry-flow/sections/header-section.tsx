"use client";

import { useEffect, useState, useTransition } from "react";
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  BuildingIcon,
  CheckCircle2Icon,
  EditIcon,
  ImageAdd02Icon,
  Loader2Icon,
  TriangleAlertIcon,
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
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  checkVoucherNumberAction,
  saveCompanyInvoiceProfileAction,
} from "@/app/(shell)/vouchers/flow-actions";
import {
  formatStateLabel,
  INDIAN_STATES,
  validateGstinChecksum,
} from "../indian-states";
import type { CompanyInvoiceProfile, InvoiceStyleConfig } from "../types";

export interface HeaderSectionProps {
  flow: EntryFlow;
  companyProfile: CompanyInvoiceProfile;
  onCompanyProfileUpdated: (next: CompanyInvoiceProfile) => void;
  styleConfig: InvoiceStyleConfig;
  documentTitle: string;
  onDocumentTitleChange: (title: string) => void;
  voucherNumber: string;
  onVoucherNumberChange: (num: string) => void;
  savedVoucherId: string | null;
  onVoucherNumberStatusChange?: (unique: boolean, message: string | null) => void;
}

export function HeaderSection({
  flow,
  companyProfile,
  onCompanyProfileUpdated,
  styleConfig,
  documentTitle,
  onDocumentTitleChange,
  voucherNumber,
  onVoucherNumberChange,
  savedVoucherId,
  onVoucherNumberStatusChange,
}: HeaderSectionProps) {
  const [editBusinessOpen, setEditBusinessOpen] = useState(false);
  const [numberChecking, setNumberChecking] = useState(false);
  const [numberUnique, setNumberUnique] = useState(true);
  const [suggestedNext, setSuggestedNext] = useState<string>("");
  const [numberMessage, setNumberMessage] = useState<string | null>(null);

  // Business dialog form state
  const [legalName, setLegalName] = useState(companyProfile.legalName);
  const [tradeName, setTradeName] = useState(companyProfile.tradeName ?? "");
  const [gstin, setGstin] = useState(companyProfile.gstin ?? "");
  const [pan, setPan] = useState(companyProfile.pan ?? "");
  const [stateCode, setStateCode] = useState(companyProfile.stateCode ?? "27");
  const [address, setAddress] = useState(companyProfile.address ?? "");
  const [email, setEmail] = useState(companyProfile.email ?? "");
  const [phone, setPhone] = useState(companyProfile.phone ?? "");
  const [logoUrl, setLogoUrl] = useState(companyProfile.logoUrl ?? "");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [savingBusiness, startSaveBusiness] = useTransition();

  const openEditBusinessDialog = () => {
    setLegalName(companyProfile.legalName);
    setTradeName(companyProfile.tradeName ?? "");
    setGstin(companyProfile.gstin ?? "");
    setPan(companyProfile.pan ?? "");
    setStateCode(companyProfile.stateCode ?? "27");
    setAddress(companyProfile.address ?? "");
    setEmail(companyProfile.email ?? "");
    setPhone(companyProfile.phone ?? "");
    setLogoUrl(companyProfile.logoUrl ?? "");
    setDialogError(null);
    setEditBusinessOpen(true);
  };

  // Suggest initial voucher number on mount
  useEffect(() => {
    let active = true;
    checkVoucherNumberAction(flow.id, voucherNumber, savedVoucherId).then(
      (res) => {
        if (!active || !res.ok) return;
        setSuggestedNext(res.data.suggestedNext);
        if (!voucherNumber && res.data.suggestedNext) {
          onVoucherNumberChange(res.data.suggestedNext);
        }
      },
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.id]);

  const verifyVoucherNumber = async (candidate: string) => {
    setNumberChecking(true);
    const res = await checkVoucherNumberAction(
      flow.id,
      candidate,
      savedVoucherId,
    );
    setNumberChecking(false);
    if (!res.ok) return;
    setSuggestedNext(res.data.suggestedNext);
    setNumberUnique(res.data.unique);
    const msg = res.data.unique
      ? null
      : `Number "${candidate}" is already used on another ${flow.noun.toLowerCase()}.`;
    setNumberMessage(msg);
    onVoucherNumberStatusChange?.(res.data.unique, msg);
  };

  const gstinValidation = validateGstinChecksum(gstin);

  const handleGstinChange = (raw: string) => {
    const upper = raw.toUpperCase();
    setGstin(upper);
    const check = validateGstinChecksum(upper);
    if (check.stateCode) {
      setStateCode(check.stateCode);
    }
    if (check.pan) {
      setPan(check.pan);
    }
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setDialogError("Logo file must be 512 KB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogoUrl(reader.result);
        setDialogError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBusiness = () => {
    if (!legalName.trim()) {
      setDialogError("Enter your legal business name.");
      return;
    }
    if (gstin.trim() && !gstinValidation.valid) {
      setDialogError(gstinValidation.error ?? "Invalid GSTIN.");
      return;
    }
    setDialogError(null);
    startSaveBusiness(async () => {
      const res = await saveCompanyInvoiceProfileAction({
        legalName: legalName.trim(),
        tradeName: tradeName.trim() || null,
        gstin: gstin.trim() || null,
        pan: pan.trim() || null,
        stateCode: stateCode.trim() || null,
        address: address.trim() || null,
        email: email.trim() || null,
        phone: phone.trim() || null,
        logoUrl: logoUrl.trim() || null,
      });
      if (!res.ok) {
        setDialogError(res.error);
        return;
      }
      onCompanyProfileUpdated(res.data);
      setEditBusinessOpen(false);
    });
  };

  const missingFields: string[] = [];
  if (!companyProfile.legalName) missingFields.push("Legal name");
  if (!companyProfile.stateCode) missingFields.push("State");
  if (flow.hasItems && !companyProfile.gstin) missingFields.push("GSTIN");
  if (!companyProfile.address) missingFields.push("Address");

  const initials = (companyProfile.legalName || "IN")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="flex flex-col gap-4">
      {missingFields.length > 0 && (
        <div
          role="status"
          className="voucher-no-print flex flex-wrap items-center justify-between gap-3 rounded-sm border border-zinc-200 bg-zinc-50 px-3.5 py-2.5"
        >
          <div className="flex items-center gap-2 text-xs text-zinc-700">
            <TriangleAlertIcon
              className="size-4 shrink-0 text-zinc-600"
              aria-hidden="true"
            />
            <span>
              Complete your business details ({missingFields.join(", ")}) for a
              GST-compliant tax document.
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openEditBusinessDialog}
          >
            Complete business profile
          </Button>
        </div>
      )}

      <div
        className={`flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between ${
          styleConfig.logoPosition === "right" ? "sm:flex-row-reverse" : ""
        }`}
      >
        {/* Left / Right: Logo & Business Identity */}
        <div className="flex items-start gap-4">
          {styleConfig.logoPosition !== "hidden" && (
            <Button
              type="button"
              variant="outline"
              onClick={openEditBusinessDialog}
              aria-label="Edit business logo and details"
              className="size-16 shrink-0 overflow-hidden p-1"
            >
              {companyProfile.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={companyProfile.logoUrl}
                  alt={companyProfile.legalName || "Company logo"}
                  className="size-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-0.5">
                  <span className="text-base font-semibold tracking-tight text-zinc-800">
                    {initials}
                  </span>
                  <span className="text-xs text-zinc-500 print:hidden">
                    Logo
                  </span>
                </div>
              )}
            </Button>
          )}

          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight text-zinc-900">
                {companyProfile.legalName || "Your Business Name"}
              </h2>
              {companyProfile.stateCode && (
                <Badge variant="outline">
                  {formatStateLabel(companyProfile.stateCode)}
                </Badge>
              )}
            </div>

            {companyProfile.address ? (
              <p className="text-xs text-zinc-600 max-w-sm whitespace-pre-line">
                {companyProfile.address}
              </p>
            ) : (
              <p className="text-xs text-zinc-400 italic print:hidden">
                No registered business address set
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 tabular-nums">
              {companyProfile.gstin && (
                <span>
                  <strong className="font-medium text-zinc-800">GSTIN:</strong>{" "}
                  {companyProfile.gstin}
                </span>
              )}
              {companyProfile.pan && (
                <span>
                  <strong className="font-medium text-zinc-800">PAN:</strong>{" "}
                  {companyProfile.pan}
                </span>
              )}
              {companyProfile.phone && <span>{companyProfile.phone}</span>}
              {companyProfile.email && <span>{companyProfile.email}</span>}
            </div>

            <div className="voucher-no-print pt-0.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={openEditBusinessDialog}
              >
                <EditIcon className="size-3.5" aria-hidden="true" />
                <span>Edit business information</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Right: Document Title & Voucher Number */}
        <div className="flex flex-col gap-2 sm:items-end sm:text-right">
          <div className="flex flex-col gap-1 sm:items-end">
            <Label
              htmlFor="voucher-doc-title"
              className="text-xs uppercase tracking-wider text-zinc-500 print:hidden"
            >
              Document title
            </Label>
            <Input
              id="voucher-doc-title"
              value={documentTitle}
              onChange={(e) => onDocumentTitleChange(e.target.value)}
              className="font-semibold uppercase tracking-tight text-zinc-900 sm:text-right max-w-[220px]"
              aria-label="Document title"
            />
          </div>

          <div className="flex flex-col gap-1 sm:items-end">
            <div className="flex items-center gap-1.5">
              <Label
                htmlFor="voucher-number-input"
                className="text-xs font-medium text-zinc-600"
              >
                {flow.noun} #
              </Label>
              {numberChecking ? (
                <Loader2Icon
                  className="size-3 animate-spin text-zinc-500"
                  aria-hidden="true"
                />
              ) : numberUnique && voucherNumber ? (
                <Badge variant="success-light">Unique</Badge>
              ) : !numberUnique ? (
                <Badge variant="destructive-light">Duplicate</Badge>
              ) : null}
            </div>

            <Input
              id="voucher-number-input"
              value={voucherNumber}
              onChange={(e) => {
                onVoucherNumberChange(e.target.value);
                setNumberUnique(true);
                setNumberMessage(null);
              }}
              onBlur={(e) => void verifyVoucherNumber(e.target.value)}
              placeholder={suggestedNext || "INV-0001"}
              className="font-mono text-sm tabular-nums sm:text-right max-w-[220px]"
            />

            {!numberUnique && numberMessage && (
              <div
                role="alert"
                className="voucher-no-print flex flex-col items-end gap-1 text-xs text-destructive max-w-[240px]"
              >
                <span>{numberMessage}</span>
                {suggestedNext && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onVoucherNumberChange(suggestedNext);
                      void verifyVoucherNumber(suggestedNext);
                    }}
                  >
                    Use {suggestedNext}
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit Business Information Dialog */}
      <Dialog open={editBusinessOpen} onOpenChange={setEditBusinessOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BuildingIcon className="size-4" aria-hidden="true" />
              <span>Edit Business Information</span>
            </DialogTitle>
            <DialogDescription>
              Saved directly to your company profile and used on all printed GST
              invoices.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2">
            <div className="flex items-center gap-3">
              <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-muted/40">
                {logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logoUrl}
                    alt="Logo preview"
                    className="size-full object-contain p-1"
                  />
                ) : (
                  <ImageAdd02Icon
                    className="size-5 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="company-logo-upload" className="text-xs">
                  Company logo (PNG/JPG/SVG up to 512 KB)
                </Label>
                <Input
                  id="company-logo-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleLogoFileChange}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="company-legal-name" className="text-xs">
                  Legal business name *
                </Label>
                <Input
                  id="company-legal-name"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Acme Industrial Supplies Pvt Ltd"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="company-trade-name" className="text-xs">
                  Trade / brand name
                </Label>
                <Input
                  id="company-trade-name"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  placeholder="Acme Supplies"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-1">
                  <Label htmlFor="company-gstin" className="text-xs">
                    GSTIN (15 characters)
                  </Label>
                  {gstin.trim() && (
                    <Badge
                      variant={
                        gstinValidation.valid
                          ? "success-light"
                          : "destructive-light"
                      }
                    >
                      {gstinValidation.valid ? "Checksum valid" : "Invalid"}
                    </Badge>
                  )}
                </div>
                <Input
                  id="company-gstin"
                  value={gstin}
                  maxLength={15}
                  onChange={(e) => handleGstinChange(e.target.value)}
                  placeholder="27AABCU9603R1ZM"
                  className="font-mono uppercase"
                />
                {gstin.trim() && !gstinValidation.valid && (
                  <p className="text-xs text-destructive">
                    {gstinValidation.error}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="company-state" className="text-xs">
                  Registered state (GST code)
                </Label>
                <Select
                  value={stateCode}
                  onValueChange={(val) => {
                    if (val) setStateCode(val);
                  }}
                >
                  <SelectTrigger id="company-state">
                    <SelectValue placeholder="Select state" />
                  </SelectTrigger>
                  <SelectContent>
                    {INDIAN_STATES.map((st) => (
                      <SelectItem key={st.code} value={st.code}>
                        {st.code} — {st.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="company-pan" className="text-xs">
                  PAN
                </Label>
                <Input
                  id="company-pan"
                  value={pan}
                  maxLength={10}
                  onChange={(e) => setPan(e.target.value.toUpperCase())}
                  placeholder="AABCU9603R"
                  className="font-mono uppercase"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="company-phone" className="text-xs">
                  Phone
                </Label>
                <Input
                  id="company-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="company-email" className="text-xs">
                  Email
                </Label>
                <Input
                  id="company-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="accounts@company.in"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="company-address" className="text-xs">
                Registered address
              </Label>
              <Textarea
                id="company-address"
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Building, street, city, state and PIN code"
              />
            </div>

            {dialogError && (
              <p role="alert" className="text-xs text-destructive">
                {dialogError}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditBusinessOpen(false)}
              disabled={savingBusiness}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveBusiness}
              disabled={savingBusiness}
            >
              {savingBusiness ? (
                <>
                  <Loader2Icon
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Saving…</span>
                </>
              ) : (
                <>
                  <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
                  <span>Save business details</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
