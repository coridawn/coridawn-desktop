"use client";

import * as React from "react";
import Image from "next/image";
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";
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
  CheckCircle2Icon,
  EditIcon,
  ImageAdd02Icon,
  LoaderIcon,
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
import {
  normalizeGstinInput,
  useGstinAutofill,
} from "@/hooks/use-gstin-autofill";
import { InlineEditable } from "../inline-editable";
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
  onVoucherNumberStatusChange?: (
    unique: boolean,
    message: string | null,
  ) => void;
}

/**
 * HeaderSection — Document-first header at the top of the A4 paper.
 * Left: 48-56px company logo + business details + inline profile completion link.
 * Right: Large editable document title ("Tax Invoice") + editable invoice number with unique check.
 */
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
  const [editBusinessOpen, setEditBusinessOpen] = React.useState(false);
  const [numberChecking, setNumberChecking] = React.useState(false);
  const [asyncNumberError, setAsyncNumberError] = React.useState<string | null>(
    null,
  );

  const numberError = React.useMemo(() => {
    const trimmed = voucherNumber.trim();
    if (!trimmed) return "Voucher number is required";
    return asyncNumberError;
  }, [voucherNumber, asyncNumberError]);

  // Debounced voucher number uniqueness verification
  React.useEffect(() => {
    const trimmed = voucherNumber.trim();
    if (!trimmed) {
      onVoucherNumberStatusChange?.(false, "Voucher number is required");
      return;
    }

    const timer = setTimeout(async () => {
      setNumberChecking(true);
      try {
        const res = await checkVoucherNumberAction(
          flow.id,
          trimmed,
          savedVoucherId ?? undefined,
        );
        if (res.ok) {
          if (res.data.unique) {
            setAsyncNumberError(null);
            onVoucherNumberStatusChange?.(true, null);
          } else {
            const msg = `Number already in use (suggested: ${res.data.suggestedNext})`;
            setAsyncNumberError(msg);
            onVoucherNumberStatusChange?.(false, msg);
          }
        } else {
          setAsyncNumberError(null);
          onVoucherNumberStatusChange?.(true, null);
        }
      } catch {
        setAsyncNumberError(null);
        onVoucherNumberStatusChange?.(true, null);
      } finally {
        setNumberChecking(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [voucherNumber, savedVoucherId, onVoucherNumberStatusChange, flow.id]);

  // Profile modal state
  const [draftName, setDraftName] = React.useState(companyProfile.legalName);
  const [draftGstin, setDraftGstin] = React.useState(
    companyProfile.gstin ?? "",
  );
  const [draftState, setDraftState] = React.useState(
    companyProfile.stateCode ?? "",
  );
  const [draftAddress, setDraftAddress] = React.useState(
    companyProfile.address ?? "",
  );
  const [profileAiFields, setProfileAiFields] = React.useState<Set<string>>(
    () => new Set(),
  );
  const profileEditedRef = React.useRef<Set<string>>(new Set());
  const markProfileEdited = (field: string) => {
    profileEditedRef.current.add(field);
    setProfileAiFields((prev) => {
      if (!prev.has(field)) return prev;
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
  };
  const gstinAutofill = useGstinAutofill({
    value: draftGstin,
    disabled: !editBusinessOpen,
    onResolved: (d) => {
      const nextAi = new Set(profileAiFields);
      if (
        d.legalName &&
        !profileEditedRef.current.has("legalName") &&
        (!draftName.trim() || nextAi.has("legalName"))
      ) {
        setDraftName(d.legalName);
        nextAi.add("legalName");
      }
      if (
        d.stateCode &&
        !profileEditedRef.current.has("stateCode") &&
        (!draftState || nextAi.has("stateCode"))
      ) {
        setDraftState(d.stateCode);
        nextAi.add("stateCode");
      }
      if (
        d.address &&
        !profileEditedRef.current.has("address") &&
        (!draftAddress.trim() || nextAi.has("address"))
      ) {
        setDraftAddress(d.address);
        nextAi.add("address");
      }
      setProfileAiFields(nextAi);
    },
  });
  const [savingProfile, startSavingProfile] = React.useTransition();
  const [profileSaveError, setProfileSaveError] = React.useState<string | null>(
    null,
  );

  const isProfileIncomplete = !companyProfile.address || !companyProfile.gstin;

  const handleSaveProfile = () => {
    setProfileSaveError(null);
    startSavingProfile(async () => {
      const res = await saveCompanyInvoiceProfileAction({
        legalName: draftName,
        gstin: draftGstin || null,
        stateCode: draftState || null,
        address: draftAddress || null,
      });

      if (!res.ok) {
        setProfileSaveError(res.error);
        return;
      }

      onCompanyProfileUpdated({
        ...companyProfile,
        legalName: draftName,
        gstin: draftGstin || null,
        stateCode: draftState || null,
        address: draftAddress || null,
      });
      setEditBusinessOpen(false);
    });
  };

  return (
    <div className="relative pb-6 border-b border-border/60">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        {/* Left: Company Logo & Business Identity */}
        <div className="flex items-start gap-3.5">
          {styleConfig.logoPosition !== "hidden" && (
            <div className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-border/70 bg-muted/20 flex items-center justify-center">
              {companyProfile.logoUrl ? (
                <Image
                  src={companyProfile.logoUrl}
                  alt={companyProfile.legalName || "Company logo"}
                  width={56}
                  height={56}
                  className="size-full object-contain p-1"
                />
              ) : (
                <div
                  onClick={() => setEditBusinessOpen(true)}
                  className="group flex size-full cursor-pointer flex-col items-center justify-center text-muted-foreground/60 hover:text-foreground transition-colors"
                >
                  <ImageAdd02Icon className="size-5" />
                  <span className="text-caption uppercase tracking-wider font-semibold opacity-70">
                    Logo
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-foreground">
                {companyProfile.legalName || "Your Business Name"}
              </span>

              <Button
                type="button"
                variant="tertiary"
                size="icon"
                onClick={() => setEditBusinessOpen(true)}
                className="size-5 text-muted-foreground hover:text-foreground print:hidden"
                aria-label="Edit business profile"
              >
                <EditIcon className="size-3" />
              </Button>
            </div>

            {companyProfile.address ? (
              <p className="line-clamp-2 max-w-sm text-caption leading-tight">
                {companyProfile.address}
              </p>
            ) : null}

            <div className="flex items-center gap-2 text-caption">
              {companyProfile.gstin ? (
                <span>
                  GSTIN:{" "}
                  <strong className="tabular-nums text-foreground">
                    {companyProfile.gstin}
                  </strong>
                </span>
              ) : null}

              {companyProfile.stateCode ? (
                <span>State: {formatStateLabel(companyProfile.stateCode)}</span>
              ) : null}

              {isProfileIncomplete && (
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => setEditBusinessOpen(true)}
                  className="h-auto p-0 text-caption font-normal text-muted-foreground hover:text-foreground underline print:hidden"
                >
                  Add address & GSTIN
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Editable Document Title & Document Number */}
        <div className="flex flex-col sm:items-end text-left sm:text-right gap-1">
          <div className="group relative inline-flex items-center sm:justify-end">
            <InlineEditable
              value={documentTitle}
              onChange={onDocumentTitleChange}
              placeholder="Tax Invoice"
              className="text-xl sm:text-2xl font-light tracking-tight text-foreground sm:text-right"
              inputClassName="sm:text-right font-light"
              aria-label="Document title"
            />
          </div>

          <div className="flex items-center sm:justify-end gap-1.5 text-xs">
            <span className="text-muted-foreground font-medium">No.</span>
            <InlineEditable
              value={voucherNumber}
              onChange={onVoucherNumberChange}
              placeholder="INV-0001"
              className="w-28 tabular-nums text-xs font-semibold text-foreground"
              aria-label="Invoice number"
            />

            {numberChecking ? (
              <LoaderIcon className="size-3 animate-spin text-muted-foreground print:hidden" />
            ) : numberError ? (
              <span
                title={numberError}
                className="flex items-center gap-1 text-caption text-destructive print:hidden"
              >
                <TriangleAlertIcon className="size-3 shrink-0" />
                <span className="hidden md:inline truncate max-w-[120px]">
                  {numberError}
                </span>
              </span>
            ) : (
              <span
                title="Number is unique"
                className="flex items-center text-success-foreground print:hidden"
              >
                <CheckCircle2Icon className="size-3.5" />
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Edit Business Profile Dialog */}
      <Dialog open={editBusinessOpen} onOpenChange={setEditBusinessOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit business information</DialogTitle>
            <DialogDescription>
              Updates printed on invoices for {flow.label.toLowerCase()}{" "}
              documents.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            {profileSaveError && (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-destructive">
                {profileSaveError}
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="biz-name">Legal business name</Label>
              <Input
                id="biz-name"
                ai={profileAiFields.has("legalName")}
                value={draftName}
                onChange={(e) => {
                  markProfileEdited("legalName");
                  setDraftName(e.target.value);
                }}
                placeholder="e.g. Acme Enterprises"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="biz-gstin">GSTIN (15 characters)</Label>
                <Input
                  id="biz-gstin"
                  maxLength={15}
                  loading={gstinAutofill.loading}
                  invalid={gstinAutofill.status === "invalid"}
                  value={draftGstin}
                  onChange={(e) => {
                    const up = normalizeGstinInput(e.target.value);
                    setDraftGstin(up);
                    const check = validateGstinChecksum(up);
                    if (check.valid && check.stateCode && !draftState) {
                      setDraftState(check.stateCode);
                    }
                  }}
                  placeholder="22AAAAA0000A1Z5"
                  className="tabular-nums uppercase"
                />
                {gstinAutofill.status === "verified" && (
                  <p className="text-xs text-success">
                    Verified · {gstinAutofill.lookupResult?.stateName ?? "Active"}
                  </p>
                )}
                {gstinAutofill.status === "invalid" &&
                  gstinAutofill.validation?.reason && (
                    <p className="text-xs text-destructive">
                      {gstinAutofill.validation.reason}
                    </p>
                  )}
              </div>

              <div className="space-y-1">
                <Label htmlFor="biz-state">State / UT</Label>
                <Select
                  items={INDIAN_STATES.map((s) => ({
                    value: s.code,
                    label: `${s.code} — ${s.name}`,
                  }))}
                  value={draftState}
                  onValueChange={(val: string | null) => {
                    markProfileEdited("stateCode");
                    setDraftState(val ?? "");
                  }}
                >
                  <SelectTrigger
                    id="biz-state"
                    ai={profileAiFields.has("stateCode")}
                    className="w-full text-xs"
                  >
                    <SelectValue placeholder="Select state" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {INDIAN_STATES.map((s) => (
                      <SelectItem key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="biz-addr">Complete business address</Label>
              <Textarea
                id="biz-addr"
                ai={profileAiFields.has("address")}
                value={draftAddress}
                onChange={(e) => {
                  markProfileEdited("address");
                  setDraftAddress(e.target.value);
                }}
                placeholder="Shop 4, Market Complex, City, Pincode"
                className="h-16 text-xs resize-none"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEditBusinessOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingProfile || !draftName.trim()}
              onClick={handleSaveProfile}
              loading={savingProfile}
            >
              Save business info
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
