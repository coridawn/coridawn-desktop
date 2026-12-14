"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@coridawn/ui/components/ui/dialog";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  BuildingIcon,
  CheckIcon,
  CreditCardIcon,
  QrCodeIcon,
  EditIcon,
  UploadIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { IndianStateCombobox } from "@/components/patterns/indian-state-combobox";
import { INDIAN_STATES } from "../../indian-states";
import type { CompanyInvoiceProfile } from "../../types";
import { saveCompanyInvoiceProfileAction } from "@/app/(shell)/vouchers/flow-actions";
import {
  normalizeGstinInput,
  useGstinAutofill,
} from "@/hooks/use-gstin-autofill";
import { normalizeIfscInput, useIfscAutofill } from "@/hooks/use-ifsc-autofill";
import { DigitalSignatureDialog } from "./DigitalSignatureDialog";

export interface BusinessProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: CompanyInvoiceProfile;
  onProfileUpdated: (updated: CompanyInvoiceProfile) => void;
}

export function BusinessProfileDialog({
  open,
  onOpenChange,
  profile,
  onProfileUpdated,
}: BusinessProfileDialogProps) {
  // General Info
  const [logoUrl, setLogoUrl] = React.useState<string | null>(
    profile.logoUrl || null,
  );
  const logoInputRef = React.useRef<HTMLInputElement>(null);
  const [legalName, setLegalName] = React.useState(profile.legalName || "");
  const [tradeName, setTradeName] = React.useState(profile.tradeName || "");
  const [gstin, setGstin] = React.useState(profile.gstin || "");
  const [stateCode, setStateCode] = React.useState(profile.stateCode || "27");
  const [address, setAddress] = React.useState(profile.address || "");
  const [pan, setPan] = React.useState(profile.pan || "");
  const [phone, setPhone] = React.useState(profile.phone || "");
  const [email, setEmail] = React.useState(profile.email || "");

  // Banking & UPI
  const [bankName, setBankName] = React.useState(profile.bankName || "");
  const [bankAccountNumber, setBankAccountNumber] = React.useState(
    profile.bankAccountNumber || "",
  );
  const [bankIfsc, setBankIfsc] = React.useState(profile.bankIfsc || "");
  const [bankBranch, setBankBranch] = React.useState(profile.bankBranch || "");
  const [upiId, setUpiId] = React.useState(profile.upiId || "");

  // Signatory & Notes
  const [signatoryName, setSignatoryName] = React.useState(
    profile.signatoryName || "",
  );
  const [signatoryImageUrl, setSignatoryImageUrl] = React.useState(
    profile.signatoryImageUrl || "",
  );
  const [defaultTerms, setDefaultTerms] = React.useState(
    profile.defaultTerms || "",
  );
  const [defaultNotes, setDefaultNotes] = React.useState(
    profile.defaultNotes || "",
  );

  const [signatureModalOpen, setSignatureModalOpen] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Sync with prop when opened
  React.useEffect(() => {
    if (open) {
      setLogoUrl(profile.logoUrl || null);
      setLegalName(profile.legalName || "");
      setTradeName(profile.tradeName || "");
      setGstin(profile.gstin || "");
      setStateCode(profile.stateCode || "27");
      setAddress(profile.address || "");
      setPan(profile.pan || "");
      setPhone(profile.phone || "");
      setEmail(profile.email || "");
      setBankName(profile.bankName || "");
      setBankAccountNumber(profile.bankAccountNumber || "");
      setBankIfsc(profile.bankIfsc || "");
      setBankBranch(profile.bankBranch || "");
      setUpiId(profile.upiId || "");
      setSignatoryName(profile.signatoryName || "");
      setSignatoryImageUrl(profile.signatoryImageUrl || "");
      setDefaultTerms(
        profile.defaultTerms ||
          "Payment is due within the agreed credit period.",
      );
      setDefaultNotes(profile.defaultNotes || "Thank you for your business.");
      setError(null);
    }
  }, [open, profile]);

  const [bpAiFields, setBpAiFields] = React.useState<Set<string>>(
    () => new Set(),
  );
  const bpEditedRef = React.useRef<Set<string>>(new Set());
  const markBpEdited = (field: string) => {
    bpEditedRef.current.add(field);
    setBpAiFields((prev) => {
      if (!prev.has(field)) return prev;
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
  };

  const bpGstinAutofill = useGstinAutofill({
    value: gstin,
    disabled: !open,
    onResolved: (d) => {
      const nextAi = new Set(bpAiFields);
      const applyEmpty = (
        field: string,
        current: string,
        next: string | null | undefined,
        setter: (v: string) => void,
      ) => {
        if (
          next &&
          !bpEditedRef.current.has(field) &&
          (!current.trim() || nextAi.has(field))
        ) {
          setter(next);
          nextAi.add(field);
        }
      };
      applyEmpty(
        "legalName",
        legalName,
        d.displayLegalName || d.legalName,
        setLegalName,
      );
      applyEmpty(
        "tradeName",
        tradeName,
        d.displayTradeName || d.tradeName,
        setTradeName,
      );
      applyEmpty("address", address, d.address, setAddress);
      applyEmpty("pan", pan, d.pan, setPan);
      applyEmpty("stateCode", stateCode, d.stateCode, setStateCode);
      setBpAiFields(nextAi);
    },
  });

  const ifscAutofill = useIfscAutofill({
    value: bankIfsc,
    disabled: !open,
    onResolved: (res) => {
      const nextAi = new Set(bpAiFields);
      if (
        res.bank &&
        !bpEditedRef.current.has("bankName") &&
        (!bankName.trim() || nextAi.has("bankName"))
      ) {
        setBankName(res.bank);
        nextAi.add("bankName");
      }
      const br = [res.branch, res.city].filter(Boolean).join(", ");
      if (
        br &&
        !bpEditedRef.current.has("bankBranch") &&
        (!bankBranch.trim() || nextAi.has("bankBranch"))
      ) {
        setBankBranch(br);
        nextAi.add("bankBranch");
      }
      setBpAiFields(nextAi);
    },
  });

  // Auto-derive state code and PAN from GSTIN if 15 chars
  const handleGstinChange = (value: string) => {
    const upper = normalizeGstinInput(value);
    setGstin(upper);
    if (upper.length >= 2) {
      const derivedState = upper.slice(0, 2);
      if (
        INDIAN_STATES.some(
          (s: { code: string; name: string }) => s.code === derivedState,
        ) &&
        !bpEditedRef.current.has("stateCode")
      ) {
        setStateCode(derivedState);
      }
    }
    if (upper.length >= 12 && !bpEditedRef.current.has("pan")) {
      const derivedPan = upper.slice(2, 12);
      setPan(derivedPan);
    }
  };

  // Normalize IFSC on type (useIfscAutofill runs zero-click lookup on 11 chars)
  const handleIfscChange = (value: string) => {
    setBankIfsc(normalizeIfscInput(value));
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setError("Logo image must be smaller than 512 KB.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogoUrl(reader.result);
        setError(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!legalName.trim()) {
      setError("Legal or trade name is required.");
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const res = await saveCompanyInvoiceProfileAction({
        legalName: legalName.trim(),
        tradeName: tradeName.trim() || null,
        gstin: gstin.trim() || null,
        stateCode: stateCode.trim() || null,
        address: address.trim() || null,
        pan: pan.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        logoUrl,
        bankName: bankName.trim() || null,
        bankAccountNumber: bankAccountNumber.trim() || null,
        bankIfsc: bankIfsc.trim() || null,
        bankBranch: bankBranch.trim() || null,
        upiId: upiId.trim() || null,
        signatoryName: signatoryName.trim() || legalName.trim(),
        signatoryImageUrl: signatoryImageUrl || null,
        defaultTerms: defaultTerms.trim() || null,
        defaultNotes: defaultNotes.trim() || null,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onProfileUpdated({
        ...profile,
        legalName: legalName.trim(),
        tradeName: tradeName.trim() || null,
        gstin: gstin.trim() || null,
        stateCode: stateCode.trim() || null,
        address: address.trim() || null,
        pan: pan.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        logoUrl,
        bankName: bankName.trim() || null,
        bankAccountNumber: bankAccountNumber.trim() || null,
        bankIfsc: bankIfsc.trim() || null,
        bankBranch: bankBranch.trim() || null,
        upiId: upiId.trim() || null,
        signatoryName: signatoryName.trim() || legalName.trim(),
        signatoryImageUrl: signatoryImageUrl || null,
        defaultTerms: defaultTerms.trim() || null,
        defaultNotes: defaultNotes.trim() || null,
      });

      onOpenChange(false);
    } catch {
      setError("An unexpected error occurred while saving profile.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-xl max-h-[90vh]">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <div className="flex size-9 items-center justify-center rounded-lg border border-border/80 bg-muted/30">
                <BuildingIcon className="size-4 text-foreground" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold">
                  Business Profile & Document Header
                </DialogTitle>
                <p className="text-xs text-muted-foreground">
                  Appears on your GST Tax Invoices, Bills, Receipts, and payment
                  QR codes.
                </p>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleSubmit}>
            <div className="p-4 space-y-4 max-h-[65vh] overflow-y-auto">
              {error && (
                <div className="rounded-md border border-destructive/20 bg-destructive/10 p-2.5 text-xs text-destructive">
                  {error}
                </div>
              )}

              {/* Section 1: Legal Identity & GST */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Company Identity & GST
                </h4>

                {/* Logo slot */}
                <div className="flex items-center justify-between gap-4 rounded-lg border border-solid border-border/80 bg-muted/20 p-3">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-md border border-border/80 bg-background text-muted-foreground overflow-hidden">
                      {logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={logoUrl}
                          alt="Logo"
                          className="max-h-12 max-w-12 object-contain"
                        />
                      ) : (
                        <BuildingIcon className="size-6 text-muted-foreground/60" />
                      )}
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-xs font-medium text-foreground">
                        Company Brand Logo
                      </span>
                      <p className="text-xs text-muted-foreground">
                        Printed at the top of tax invoices. PNG, SVG, WEBP or
                        JPG up to 512 KB.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Input
                      id="bp-logo-file"
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={handleLogoFileChange}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => logoInputRef.current?.click()}
                      className="gap-1.5"
                    >
                      <UploadIcon className="size-3.5" />
                      <span>{logoUrl ? "Replace" : "Upload Logo"}</span>
                    </Button>
                    {logoUrl && (
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        aria-label="Remove logo"
                        onClick={() => setLogoUrl(null)}
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <TrashIcon className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label
                      htmlFor="bp-legal-name"
                      className="text-xs font-medium"
                    >
                      Legal Name *
                    </Label>
                    <Input
                      size="sm"
                      id="bp-legal-name"
                      ai={bpAiFields.has("legalName")}
                      value={legalName}
                      onChange={(e) => {
                        markBpEdited("legalName");
                        setLegalName(e.target.value);
                      }}
                      placeholder="e.g. Coridawn Technologies Pvt Ltd"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <Label
                      htmlFor="bp-trade-name"
                      className="text-xs font-medium"
                    >
                      Trade / Brand Name
                    </Label>
                    <Input
                      size="sm"
                      id="bp-trade-name"
                      ai={bpAiFields.has("tradeName")}
                      value={tradeName}
                      onChange={(e) => {
                        markBpEdited("tradeName");
                        setTradeName(e.target.value);
                      }}
                      placeholder="e.g. Coridawn Solutions"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="bp-gstin" className="text-xs font-medium">
                      GSTIN
                    </Label>
                    <Input
                      size="sm"
                      id="bp-gstin"
                      loading={bpGstinAutofill.loading}
                      invalid={bpGstinAutofill.status === "invalid"}
                      value={gstin}
                      maxLength={15}
                      onChange={(e) => handleGstinChange(e.target.value)}
                      placeholder="22AAAAA0000A1Z5"
                      className="tabular-nums lining-nums uppercase"
                    />
                    {bpGstinAutofill.status === "verified" && (
                      <p className="text-xs text-success">
                        Verified
                        {bpGstinAutofill.lookupResult?.stateName
                          ? ` · ${bpGstinAutofill.lookupResult.stateName}`
                          : ""}
                      </p>
                    )}
                    {bpGstinAutofill.status === "invalid" &&
                      bpGstinAutofill.validation?.reason && (
                        <p className="text-xs text-destructive">
                          {bpGstinAutofill.validation.reason}
                        </p>
                      )}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="bp-state" className="text-xs font-medium">
                      State / Place of Supply
                    </Label>
                    <IndianStateCombobox
                      id="bp-state"
                      value={stateCode}
                      aiSuggested={bpAiFields.has("stateCode")}
                      onValueChange={(val) => {
                        markBpEdited("stateCode");
                        setStateCode(val || "27");
                      }}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="bp-pan" className="text-xs font-medium">
                      PAN
                    </Label>
                    <Input
                      size="sm"
                      id="bp-pan"
                      ai={bpAiFields.has("pan")}
                      value={pan}
                      maxLength={10}
                      onChange={(e) => {
                        markBpEdited("pan");
                        setPan(e.target.value.toUpperCase());
                      }}
                      placeholder="AABCU9603R"
                      className="tabular-nums lining-nums uppercase"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="bp-address" className="text-xs font-medium">
                    Registered Office Address
                  </Label>
                  <Input
                    size="sm"
                    id="bp-address"
                    ai={bpAiFields.has("address")}
                    value={address}
                    onChange={(e) => {
                      markBpEdited("address");
                      setAddress(e.target.value);
                    }}
                    placeholder="Building, street, area, city, PIN code…"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="bp-phone" className="text-xs font-medium">
                      Contact Phone
                    </Label>
                    <Input
                      size="sm"
                      id="bp-phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="tabular-nums lining-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="bp-email" className="text-xs font-medium">
                      Invoice / Billing Email
                    </Label>
                    <Input
                      size="sm"
                      id="bp-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="billing@company.com"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Bank Settlement Details & UPI QR */}
              <div className="space-y-3 pt-3 border-t border-border/80">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <CreditCardIcon className="size-3.5" />
                  <span>Bank & Settlement Accounts</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label
                      htmlFor="bp-bank-name"
                      className="text-xs font-medium"
                    >
                      Bank Name
                    </Label>
                    <Input
                      size="sm"
                      id="bp-bank-name"
                      ai={bpAiFields.has("bankName")}
                      value={bankName}
                      onChange={(e) => {
                        bpEditedRef.current.add("bankName");
                        setBpAiFields((prev) => {
                          if (!prev.has("bankName")) return prev;
                          const next = new Set(prev);
                          next.delete("bankName");
                          return next;
                        });
                        setBankName(e.target.value);
                      }}
                      placeholder="Bank Name"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label
                      htmlFor="bp-account-num"
                      className="text-xs font-medium"
                    >
                      Account Number
                    </Label>
                    <Input
                      size="sm"
                      id="bp-account-num"
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                      placeholder="Account Number"
                      className="tabular-nums lining-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="bp-ifsc" className="text-xs font-medium">
                      IFSC Code
                    </Label>
                    <Input
                      size="sm"
                      id="bp-ifsc"
                      loading={ifscAutofill.loading}
                      invalid={ifscAutofill.validFormat === false}
                      value={bankIfsc}
                      maxLength={11}
                      onChange={(e) => handleIfscChange(e.target.value)}
                      placeholder="SBIN0000001"
                      className="tabular-nums lining-nums uppercase"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="bp-branch" className="text-xs font-medium">
                      Branch Name
                    </Label>
                    <Input
                      size="sm"
                      id="bp-branch"
                      ai={bpAiFields.has("bankBranch")}
                      value={bankBranch}
                      onChange={(e) => {
                        bpEditedRef.current.add("bankBranch");
                        setBpAiFields((prev) => {
                          if (!prev.has("bankBranch")) return prev;
                          const next = new Set(prev);
                          next.delete("bankBranch");
                          return next;
                        });
                        setBankBranch(e.target.value);
                      }}
                      placeholder="Branch Name, City"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-1">
                      <QrCodeIcon className="size-3 text-info-foreground" />
                      <Label htmlFor="bp-upi" className="text-xs font-medium">
                        UPI VPA (QR Code)
                      </Label>
                    </div>
                    <Input
                      size="sm"
                      id="bp-upi"
                      value={upiId}
                      onChange={(e) =>
                        setUpiId(e.target.value.toLowerCase().trim())
                      }
                      placeholder="business@upi / vpa"
                      className="tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Authorised Signatory & Signature */}
              <div className="space-y-3 pt-3 border-t border-border/80">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <EditIcon className="size-3.5" />
                    <span>Authorised Signatory & Stamp</span>
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setSignatureModalOpen(true)}
                    className="gap-2 text-xs h-7 text-info-foreground hover:text-info"
                  >
                    <EditIcon className="size-3" />
                    <span>
                      {signatoryImageUrl ? "Change Signature" : "Add Signature"}
                    </span>
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div className="space-y-1">
                    <Label
                      htmlFor="bp-signatory-name"
                      className="text-xs font-medium"
                    >
                      Signatory Name
                    </Label>
                    <Input
                      size="sm"
                      id="bp-signatory-name"
                      value={signatoryName}
                      onChange={(e) => setSignatoryName(e.target.value)}
                      placeholder="Name appearing under Authorised Signatory"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label
                      htmlFor="bp-signatory-designation"
                      className="text-xs font-medium"
                    >
                      Signatory Designation
                    </Label>
                    <Input
                      size="sm"
                      id="bp-signatory-designation"
                      defaultValue="Authorised Signatory"
                      placeholder="e.g. Partner, Director, Authorised Signatory"
                    />
                  </div>
                </div>

                <div className="pt-1">
                  {signatoryImageUrl ? (
                    <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/70 p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={signatoryImageUrl}
                        alt="Current Signature"
                        className="h-10 max-w-[120px] object-contain bg-surface rounded p-0.5 border"
                      />
                      <span className="text-caption text-muted-foreground">
                        Signature active on documents
                      </span>
                    </div>
                  ) : (
                    <span className="text-caption text-muted-foreground italic">
                      No signature image attached yet
                    </span>
                  )}
                </div>
              </div>

              {/* Section 4: Default Terms & Notes */}
              <div className="space-y-3 pt-3 border-t border-border/80">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Default Terms & Notes
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="bp-terms" className="text-xs font-medium">
                      Default Terms & Conditions
                    </Label>
                    <Textarea
                      id="bp-terms"
                      rows={2}
                      value={defaultTerms}
                      onChange={(e) => setDefaultTerms(e.target.value)}
                      size="sm"
                      className="w-full [&_textarea]:resize-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="bp-notes" className="text-xs font-medium">
                      Default Notes / Footnote
                    </Label>
                    <Textarea
                      id="bp-notes"
                      rows={2}
                      value={defaultNotes}
                      onChange={(e) => setDefaultNotes(e.target.value)}
                      size="sm"
                      className="w-full [&_textarea]:resize-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={isSaving}
              >
                <CheckIcon className="size-3.5" />
                <span>Save Business Profile</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <DigitalSignatureDialog
        open={signatureModalOpen}
        onOpenChange={setSignatureModalOpen}
        profile={{
          ...profile,
          signatoryName,
          signatoryImageUrl,
        }}
        onProfileUpdated={(updated) => {
          setSignatoryName(updated.signatoryName || "");
          setSignatoryImageUrl(updated.signatoryImageUrl || "");
          onProfileUpdated(updated);
        }}
      />
    </>
  );
}
