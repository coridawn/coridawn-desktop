"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { createPartyAction } from "@/app/(shell)/vouchers/flow-actions";
import {
  INDIAN_STATES,
  formatStateLabel,
} from "@/modules/transactions/components/entry-flow/indian-states";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { EntityCombobox, type ComboboxOption } from "./entity-combobox";

export interface PartyOption {
  id: string;
  name: string;
  partyType?: string | null;
  gstin?: string | null;
  stateCode?: string | null;
  creditPeriodDays?: number | null;
  address?: string | null;
  balance?: string | null;
}

export interface PartyPickerProps {
  id?: string;
  kind: "customer" | "supplier" | "any";
  parties: readonly PartyOption[];
  value: string | null | undefined;
  companyStateCode?: string | null;
  onValueChange: (partyId: string, party: PartyOption | null) => void;
  onPartyCreated?: (created: PartyOption) => void;
  placeholder?: string;
  allowCreate?: boolean;
  allowClear?: boolean;
  loading?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
}

export function PartyPicker({
  id,
  kind,
  parties,
  value,
  companyStateCode = null,
  onValueChange,
  onPartyCreated,
  placeholder,
  allowCreate = true,
  allowClear = false,
  loading = false,
  disabled = false,
  invalid = false,
  className,
}: PartyPickerProps): React.ReactElement {
  const router = useRouter();
  const [optimisticParties, setOptimisticParties] = React.useState<
    PartyOption[]
  >([]);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newGstin, setNewGstin] = React.useState("");
  const [newStateCode, setNewStateCode] = React.useState(
    companyStateCode ?? "",
  );
  const [newCreditDays, setNewCreditDays] = React.useState("30");
  const [newBillWiseEnabled, setNewBillWiseEnabled] = React.useState(true);
  const [newSide, setNewSide] = React.useState<"debtor" | "creditor">(
    kind === "supplier" ? "creditor" : "debtor",
  );
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [creating, startCreating] = React.useTransition();

  const mergedParties = React.useMemo(() => {
    const seen = new Set(parties.map((p) => p.id));
    const extras = optimisticParties.filter((p) => !seen.has(p.id));
    const all = extras.length > 0 ? [...extras, ...parties] : [...parties];
    if (kind === "customer") {
      return all.filter((p) => !p.partyType || p.partyType === "debtor");
    }
    if (kind === "supplier") {
      return all.filter((p) => !p.partyType || p.partyType === "creditor");
    }
    return all;
  }, [parties, optimisticParties, kind]);

  const options = React.useMemo<ComboboxOption<PartyOption>[]>(
    () =>
      mergedParties.map((p) => ({
        id: p.id,
        label: p.name,
        subtitle:
          p.gstin && p.stateCode
            ? `${p.gstin} · ${formatStateLabel(p.stateCode)}`
            : p.gstin
              ? p.gstin
              : p.stateCode
                ? formatStateLabel(p.stateCode)
                : "Unregistered",
        badge: p.stateCode ? `State ${p.stateCode}` : null,
        badgeVariant: "neutral",
        keywords: `${p.gstin ?? ""} ${p.stateCode ?? ""} ${p.address ?? ""}`,
        meta: p,
      })),
    [mergedParties],
  );

  const noun =
    kind === "supplier"
      ? "supplier"
      : kind === "customer"
        ? "customer"
        : "party";
  const plural =
    kind === "supplier"
      ? "suppliers"
      : kind === "customer"
        ? "customers"
        : "parties";

  const openCreateModal = (initialText: string) => {
    setCreateError(null);
    setNewName(initialText);
    setNewGstin("");
    setNewStateCode(companyStateCode ?? "");
    setNewCreditDays("30");
    setNewBillWiseEnabled(true);
    setNewSide(kind === "supplier" ? "creditor" : "debtor");
    setCreateOpen(true);
  };

  const handleCreateSubmit = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError(`Enter a ${noun} name.`);
      return;
    }
    const cleanGstin = newGstin.trim().toUpperCase();
    const derivedState =
      cleanGstin.length >= 2 && /^\d{2}/.test(cleanGstin)
        ? cleanGstin.slice(0, 2)
        : newStateCode || null;
    const creditDaysNum = Number.parseInt(newCreditDays, 10);
    setCreateError(null);

    startCreating(async () => {
      const res = await createPartyAction({
        name: trimmed,
        partyType: newSide,
        gstin: cleanGstin || null,
        stateCode: derivedState,
        creditPeriodDays:
          Number.isFinite(creditDaysNum) && creditDaysNum >= 0
            ? creditDaysNum
            : 30,
        billWiseEnabled: newBillWiseEnabled,
      });
      if (!res.ok) {
        setCreateError(res.error);
        return;
      }
      const created: PartyOption = {
        id: res.data.id,
        name: res.data.name,
        partyType: newSide,
        gstin: cleanGstin || null,
        stateCode: derivedState,
        creditPeriodDays:
          Number.isFinite(creditDaysNum) && creditDaysNum >= 0
            ? creditDaysNum
            : 30,
      };
      setOptimisticParties((prev) => [created, ...prev]);
      onPartyCreated?.(created);
      onValueChange(created.id, created);
      setCreateOpen(false);
      router.refresh();
    });
  };

  return (
    <>
      <EntityCombobox<PartyOption>
        id={id}
        ariaLabel={`Select ${noun}`}
        options={options}
        value={value}
        onValueChange={(nextId, opt) =>
          onValueChange(nextId, opt?.meta ?? null)
        }
        placeholder={placeholder ?? `Select ${noun}…`}
        searchPlaceholder={`Search ${plural} by name or GSTIN…`}
        entityNoun={noun}
        entityPlural={plural}
        recentsKey={`party:${kind}`}
        onCreateNew={allowCreate ? openCreateModal : undefined}
        allowClear={allowClear}
        loading={loading}
        disabled={disabled}
        invalid={invalid}
        className={className}
      />

      {allowCreate && (
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add {noun === "party" ? "party" : noun}</DialogTitle>
              <DialogDescription>
                Create a new {noun} ledger and select it immediately.
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-3">
              {createError && (
                <p role="alert" className="text-xs text-destructive">
                  {createError}
                </p>
              )}

              {kind === "any" && (
                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="quick-party-type"
                    className="text-xs font-medium"
                  >
                    Party type
                  </Label>
                  <Select
                    items={[
                      { value: "debtor", label: "Customer (Sundry Debtors)" },
                      {
                        value: "creditor",
                        label: "Supplier (Sundry Creditors)",
                      },
                    ]}
                    value={newSide}
                    onValueChange={(v) =>
                      setNewSide(v === "creditor" ? "creditor" : "debtor")
                    }
                  >
                    <SelectTrigger id="quick-party-type" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="debtor">
                        Customer (Sundry Debtors)
                      </SelectItem>
                      <SelectItem value="creditor">
                        Supplier (Sundry Creditors)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="quick-party-name"
                  className="text-xs font-medium"
                >
                  Name *
                </Label>
                <Input
                  id="quick-party-name"
                  size="sm"
                  placeholder={
                    kind === "supplier"
                      ? "e.g. Bharat Steel Suppliers"
                      : "e.g. Sunrise Retail Pvt Ltd"
                  }
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleCreateSubmit();
                    }
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="quick-party-gstin"
                    className="text-xs font-medium"
                  >
                    GSTIN (optional)
                  </Label>
                  <Input
                    id="quick-party-gstin"
                    size="sm"
                    placeholder="27AABCU9603R1ZM"
                    maxLength={15}
                    value={newGstin}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setNewGstin(val);
                      if (/^\d{2}/.test(val)) {
                        setNewStateCode(val.slice(0, 2));
                      }
                    }}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="quick-party-state"
                    className="text-xs font-medium"
                  >
                    State / UT
                  </Label>
                  <Select
                    items={INDIAN_STATES.map((s) => ({
                      value: s.code,
                      label: `${s.name} (${s.code})`,
                    }))}
                    value={newStateCode}
                    onValueChange={(v) => v && setNewStateCode(v)}
                  >
                    <SelectTrigger id="quick-party-state" size="sm">
                      <SelectValue placeholder="Choose state" />
                    </SelectTrigger>
                    <SelectContent>
                      {INDIAN_STATES.map((s) => (
                        <SelectItem key={s.code} value={s.code}>
                          {s.name} ({s.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="quick-party-credit"
                  className="text-xs font-medium"
                >
                  Credit period (days)
                </Label>
                <Input
                  id="quick-party-credit"
                  size="sm"
                  inputMode="numeric"
                  className="tabular-nums"
                  value={newCreditDays}
                  onChange={(e) =>
                    setNewCreditDays(e.target.value.replace(/\D/g, ""))
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5">
                <Label
                  htmlFor="quick-party-billwise"
                  className="cursor-pointer text-xs font-medium"
                >
                  Enable bill-wise tracking
                </Label>
                <Switch
                  id="quick-party-billwise"
                  checked={newBillWiseEnabled}
                  onCheckedChange={setNewBillWiseEnabled}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={creating || !newName.trim()}
                onClick={handleCreateSubmit}
                loading={creating}
              >
                {`Create ${noun}`}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
