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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { BuildingIcon, CheckIcon, Loader2Icon } from "@indisoftpro/ui/components/ui/icons";
import { INDIAN_STATES } from "../../indian-states";
import type { CompanyInvoiceProfile } from "../../types";
import { saveCompanyInvoiceProfileAction } from "@/app/(shell)/vouchers/flow-actions";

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
  const [legalName, setLegalName] = React.useState(profile.legalName || "");
  const [tradeName, setTradeName] = React.useState(profile.tradeName || "");
  const [gstin, setGstin] = React.useState(profile.gstin || "");
  const [stateCode, setStateCode] = React.useState(profile.stateCode || "27");
  const [address, setAddress] = React.useState(profile.address || "");
  const [pan, setPan] = React.useState(profile.pan || "");
  const [phone, setPhone] = React.useState(profile.phone || "");
  const [email, setEmail] = React.useState(profile.email || "");

  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Sync with prop when opened
  React.useEffect(() => {
    if (open) {
      setLegalName(profile.legalName || "");
      setTradeName(profile.tradeName || "");
      setGstin(profile.gstin || "");
      setStateCode(profile.stateCode || "27");
      setAddress(profile.address || "");
      setPan(profile.pan || "");
      setPhone(profile.phone || "");
      setEmail(profile.email || "");
      setError(null);
    }
  }, [open, profile]);

  // Auto-derive state code and PAN from GSTIN if 15 chars
  const handleGstinChange = (value: string) => {
    const upper = value.toUpperCase().trim();
    setGstin(upper);
    if (upper.length >= 2) {
      const derivedState = upper.slice(0, 2);
      if (INDIAN_STATES.some((s: { code: string; name: string }) => s.code === derivedState)) {
        setStateCode(derivedState);
      }
    }
    if (upper.length >= 12) {
      const derivedPan = upper.slice(2, 12);
      setPan(derivedPan);
    }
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
      });

      onOpenChange(false);
    } catch {
      setError("An unexpected error occurred while saving profile.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex size-9 items-center justify-center rounded-lg border border-border/80 bg-muted/30">
              <BuildingIcon className="size-4.5 text-foreground" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold">Business Profile & Document Header</DialogTitle>
              <p className="text-xs text-muted-foreground">
                Appears on your GST Tax Invoices, Bills, and Receipts.
              </p>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {error && (
            <div className="rounded-md border border-destructive/20 bg-destructive/10 p-2.5 text-xs text-destructive">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="bp-legal-name" className="text-xs font-medium">Legal Name *</Label>
              <Input
                id="bp-legal-name"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="e.g. Indisoftpro Technologies Pvt Ltd"
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bp-trade-name" className="text-xs font-medium">Trade / Brand Name</Label>
              <Input
                id="bp-trade-name"
                value={tradeName}
                onChange={(e) => setTradeName(e.target.value)}
                placeholder="e.g. Indisoftpro Solutions"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="bp-gstin" className="text-xs font-medium">GSTIN</Label>
              <Input
                id="bp-gstin"
                value={gstin}
                maxLength={15}
                onChange={(e) => handleGstinChange(e.target.value)}
                placeholder="27AABCU9603R1ZM"
                className="h-9 text-xs tabular-nums lining-nums uppercase"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bp-state" className="text-xs font-medium">State / Place of Supply</Label>
              <Select value={stateCode} onValueChange={(val) => setStateCode(val ?? "27")}>
                <SelectTrigger id="bp-state" className="h-9 text-xs">
                  <SelectValue placeholder="Select state" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {INDIAN_STATES.map((s: { code: string; name: string }) => (
                    <SelectItem key={s.code} value={s.code} className="text-xs">
                      {s.code} — {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bp-pan" className="text-xs font-medium">PAN</Label>
              <Input
                id="bp-pan"
                value={pan}
                maxLength={10}
                onChange={(e) => setPan(e.target.value.toUpperCase())}
                placeholder="AABCU9603R"
                className="h-9 text-xs tabular-nums lining-nums uppercase"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bp-address" className="text-xs font-medium">Registered Office Address</Label>
            <Input
              id="bp-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Building, street, area, city, PIN code…"
              className="h-9 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="bp-phone" className="text-xs font-medium">Contact Phone</Label>
              <Input
                id="bp-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="h-9 text-xs tabular-nums lining-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bp-email" className="text-xs font-medium">Invoice / Billing Email</Label>
              <Input
                id="bp-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="billing@company.com"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="pt-2 border-t border-border/80">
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
              type="submit"
              size="sm"
              disabled={isSaving}
              className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isSaving ? (
                <>
                  <Loader2Icon className="size-3.5 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <>
                  <CheckIcon className="size-3.5" />
                  <span>Update Business Details</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
