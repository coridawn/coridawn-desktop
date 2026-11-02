"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { IsoDate } from "@indisoftpro/contracts";
import type {
  GodownRow,
  ItemInput,
  StockGroupRow,
  StockItemRow,
  UnitRow,
} from "@indisoftpro/services/stock";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  EditIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import type { GateResult } from "@/lib/tenant-gate";
import {
  deleteGodownAction,
  deleteItemAction,
  deleteStockGroupAction,
  deleteUnitAction,
  saveGodownAction,
  saveItemAction,
  saveStockGroupAction,
  saveUnitAction,
  setItemActiveAction,
  type DeleteOutcome,
  type MastersBundle,
} from "@/app/(shell)/items/actions";

/** Blank master. Amounts and dates stay strings so nothing becomes a float. */
const EMPTY_ITEM: ItemForm = {
  name: "",
  alias: "",
  description: "",
  stockGroupId: "",
  unitId: "",
  hsnSac: "",
  buyingPrice: "",
  sellingPrice: "",
  mrp: "",
  reorderLevel: "",
  openingQuantity: "",
  openingRate: "",
  openingDate: "",
  godownId: "",
};

type ItemForm = {
  name: string;
  alias: string;
  description: string;
  stockGroupId: string;
  unitId: string;
  hsnSac: string;
  buyingPrice: string;
  sellingPrice: string;
  mrp: string;
  reorderLevel: string;
  openingQuantity: string;
  openingRate: string;
  openingDate: string;
  godownId: string;
};

function formOf(item: StockItemRow): ItemForm {
  return {
    name: item.name,
    alias: item.alias ?? "",
    description: item.description ?? "",
    stockGroupId: item.stockGroupId ?? "",
    unitId: item.unitId ?? "",
    hsnSac: item.hsnSac ?? "",
    buyingPrice: item.buyingPrice ?? "",
    sellingPrice: item.sellingPrice ?? "",
    mrp: item.mrp ?? "",
    reorderLevel: item.reorderLevel ?? "",
    openingQuantity: item.openingQuantity ?? "",
    openingRate: item.openingRate ?? "",
    openingDate: "",
    godownId: "",
  };
}

const blank = (value: string) => (value.trim() === "" ? null : value.trim());

function toInput(form: ItemForm): ItemInput {
  return {
    name: form.name.trim(),
    alias: blank(form.alias),
    description: blank(form.description),
    stockGroupId: form.stockGroupId || null,
    unitId: form.unitId || null,
    hsnSac: blank(form.hsnSac),
    sellingPrice: blank(form.sellingPrice),
    buyingPrice: blank(form.buyingPrice),
    mrp: blank(form.mrp),
    reorderLevel: blank(form.reorderLevel),
    openingQuantity: blank(form.openingQuantity) ?? "0",
    openingRate: blank(form.openingRate) ?? "0",
    openingDate: form.openingDate ? (form.openingDate as IsoDate) : undefined,
    godownId: form.godownId || null,
  };
}

export function ItemsScreen({
  bundle,
  canWrite,
}: {
  bundle: MastersBundle;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<StockItemRow | null>(null);
  const [form, setForm] = useState<ItemForm>(EMPTY_ITEM);
  const [itemOpen, setItemOpen] = useState(false);
  const [mastersOpen, setMastersOpen] = useState(false);
  const [confirm, setConfirm] = useState<StockItemRow | null>(null);

  const term = search.trim().toLowerCase();
  const items = term
    ? bundle.items.filter(
        (item) =>
          item.name.toLowerCase().includes(term) ||
          (item.stockGroupName ?? "").toLowerCase().includes(term) ||
          (item.hsnSac ?? "").toLowerCase().includes(term),
      )
    : bundle.items;

  function openNew() {
    setEditing(null);
    setForm(EMPTY_ITEM);
    setError(null);
    setItemOpen(true);
  }

  function openEdit(item: StockItemRow) {
    setEditing(item);
    setForm(formOf(item));
    setError(null);
    setItemOpen(true);
  }

  function save() {
    if (!form.name.trim()) {
      setError("Give the item a name.");
      return;
    }
    const input = toInput(form);
    startTransition(async () => {
      const result = await saveItemAction(input, editing?.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setItemOpen(false);
      router.refresh();
    });
  }

  function toggleActive(item: StockItemRow) {
    startTransition(async () => {
      const result = await setItemActiveAction(item.id, !item.isActive);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  function remove(item: StockItemRow) {
    startTransition(async () => {
      const result = await deleteItemAction(item.id);
      setConfirm(null);
      if (!result.ok) setError(result.error);
      else if (result.data.blocked) setError(result.data.reason ?? "Blocked.");
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative grow">
          <SearchIcon
            aria-hidden="true"
            className="absolute inset-inline-start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Search items"
            className="ms-0 ps-8"
            placeholder="Search by name, group or HSN"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {canWrite && (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMastersOpen(true)}
            >
              <SettingsIcon aria-hidden="true" />
              Units, godowns and groups
            </Button>
            <Button size="sm" onClick={openNew}>
              <PlusIcon aria-hidden="true" />
              New item
            </Button>
          </>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {bundle.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No items yet. Add the goods and services you buy and sell, and their
          opening stock if you have any.
        </p>
      ) : (
        <Table variant="card">
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              <TableHead>Group</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead>HSN / SAC</TableHead>
              <TableHead className="text-end">Buying</TableHead>
              <TableHead className="text-end">Selling</TableHead>
              <TableHead className="text-end">Opening value</TableHead>
              <TableHead className="text-end">Active</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="font-medium">
                  <Link className="hover:underline" href={`/items/${item.id}`}>
                    {item.name}
                  </Link>
                  {!item.isActive && (
                    <Badge className="ms-2" variant="secondary">
                      Inactive
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {item.stockGroupName ?? "—"}
                </TableCell>
                <TableCell>{item.unitSymbol ?? item.unitName ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">
                  {item.hsnSac ?? "—"}
                </TableCell>
                <TableCell className="text-end">
                  {item.buyingPrice ? (
                    <Money value={item.buyingPrice} tabular />
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="text-end">
                  {item.sellingPrice ? (
                    <Money value={item.sellingPrice} tabular />
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="text-end">
                  <Money value={item.openingValue} tabular zeroAsDash />
                </TableCell>
                <TableCell className="text-end">
                  {canWrite && (
                    <div className="flex justify-end gap-1">
                      <Button
                        aria-label={`Edit ${item.name}`}
                        size="icon-xs"
                        variant="ghost"
                        onClick={() => openEdit(item)}
                      >
                        <EditIcon aria-hidden="true" />
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => toggleActive(item)}
                      >
                        {item.isActive ? "Make inactive" : "Activate"}
                      </Button>
                      <Button
                        aria-label={`Delete ${item.name}`}
                        size="icon-xs"
                        variant="ghost"
                        onClick={() => setConfirm(item)}
                      >
                        <TrashIcon aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {items.length === 0 && (
              <TableRow>
                <TableCell className="text-muted-foreground" colSpan={8}>
                  Nothing matches “{search}”.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}

      <Dialog open={itemOpen} onOpenChange={setItemOpen}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit item" : "New item"}</DialogTitle>
            <DialogDescription>
              Rates and quantities are kept exact, never rounded.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 overflow-y-auto p-6 pt-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="item-name" label="Item name" required>
                <Input
                  id="item-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field id="item-alias" label="Alias">
                <Input
                  id="item-alias"
                  value={form.alias}
                  onChange={(e) => setForm({ ...form, alias: e.target.value })}
                />
              </Field>
              <Field id="item-group" label="Group">
                <Picker
                  id="item-group"
                  items={bundle.groups.map((g) => ({
                    value: g.id,
                    label: g.name,
                  }))}
                  placeholder="No group"
                  value={form.stockGroupId}
                  onChange={(stockGroupId) =>
                    setForm({ ...form, stockGroupId })
                  }
                />
              </Field>
              <Field id="item-unit" label="Unit">
                <Picker
                  id="item-unit"
                  items={bundle.units.map((u) => ({
                    value: u.id,
                    label: u.symbol ?? u.name,
                  }))}
                  placeholder="No unit"
                  value={form.unitId}
                  onChange={(unitId) => setForm({ ...form, unitId })}
                />
              </Field>
              <Field id="item-hsn-sac" label="HSN / SAC">
                <Input
                  id="item-hsn-sac"
                  value={form.hsnSac}
                  onChange={(e) => setForm({ ...form, hsnSac: e.target.value })}
                />
              </Field>
              <Field id="item-reorder-level" label="Reorder level">
                <Input
                  id="item-reorder-level"
                  inputMode="decimal"
                  value={form.reorderLevel}
                  onChange={(e) =>
                    setForm({ ...form, reorderLevel: e.target.value })
                  }
                />
              </Field>
              <Field id="item-buying-price" label="Buying price">
                <Input
                  id="item-buying-price"
                  inputMode="decimal"
                  value={form.buyingPrice}
                  onChange={(e) =>
                    setForm({ ...form, buyingPrice: e.target.value })
                  }
                />
              </Field>
              <Field id="item-selling-price" label="Selling price">
                <Input
                  id="item-selling-price"
                  inputMode="decimal"
                  value={form.sellingPrice}
                  onChange={(e) =>
                    setForm({ ...form, sellingPrice: e.target.value })
                  }
                />
              </Field>
            </div>

            {!editing && (
              <fieldset className="grid gap-4 rounded-md border border-dashed p-4 sm:grid-cols-4">
                <legend className="px-1 text-sm font-medium">
                  Opening stock
                </legend>
                <Field id="opening-stock-quantity" label="Quantity">
                  <Input
                    id="opening-stock-quantity"
                    inputMode="decimal"
                    value={form.openingQuantity}
                    onChange={(e) =>
                      setForm({ ...form, openingQuantity: e.target.value })
                    }
                  />
                </Field>
                <Field id="opening-stock-rate" label="Rate">
                  <Input
                    id="opening-stock-rate"
                    inputMode="decimal"
                    value={form.openingRate}
                    onChange={(e) =>
                      setForm({ ...form, openingRate: e.target.value })
                    }
                  />
                </Field>
                <Field id="opening-stock-date" label="As at date">
                  <Input
                    id="opening-stock-date"
                    type="date"
                    value={form.openingDate}
                    onChange={(e) =>
                      setForm({ ...form, openingDate: e.target.value })
                    }
                  />
                </Field>
                <Field id="opening-stock-godown" label="Godown">
                  <Picker
                    id="opening-stock-godown"
                    items={bundle.godowns.map((g) => ({
                      value: g.id,
                      label: g.name,
                    }))}
                    placeholder="Primary"
                    value={form.godownId}
                    onChange={(godownId) => setForm({ ...form, godownId })}
                  />
                </Field>
                <p className="text-xs text-muted-foreground sm:col-span-3">
                  Opening value is worked out as quantity × rate and added to
                  your stock accounts.
                </p>
              </fieldset>
            )}

            <Field id="item-description" label="Description">
              <Input
                id="item-description"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
            </Field>
          </div>
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setItemOpen(false)}
            >
              Cancel
            </Button>
            <Button disabled={isPending} size="sm" onClick={save}>
              {editing ? "Save item" : "Add item"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog
        open={Boolean(confirm)}
        onOpenChange={(open) => !open && setConfirm(null)}
      >
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {confirm?.name}</DialogTitle>
            <DialogDescription>
              Items already on an entry cannot be deleted — make them inactive
              instead so past documents keep their names.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setConfirm(null)}
            >
              Keep
            </Button>
            <Button
              disabled={isPending || !confirm}
              size="sm"
              variant="destructive"
              onClick={() => confirm && remove(confirm)}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <MastersDialog
        bundle={bundle}
        isPending={isPending}
        open={mastersOpen}
        onOpenChange={setMastersOpen}
        startTransition={startTransition}
        onError={setError}
      />
    </div>
  );
}

function Field({
  id,
  label,
  required,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground" htmlFor={id}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </Label>
      {children}
    </div>
  );
}

function Picker({
  id,
  items,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  items: { value: string; label: string }[];
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => onChange(next ?? "")}
    >
      <SelectTrigger className="w-full" id={id}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectPopup>
        <SelectItem value="">Clear</SelectItem>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

/** Units, godowns and groups: three small masters in one dialog. */
function MastersDialog({
  bundle,
  isPending,
  open,
  onOpenChange,
  startTransition,
  onError,
}: {
  bundle: MastersBundle;
  isPending: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  startTransition: (fn: () => void) => void;
  onError: (message: string | null) => void;
}) {
  const router = useRouter();
  const [unitName, setUnitName] = useState("");
  const [godownName, setGodownName] = useState("");
  const [groupName, setGroupName] = useState("");

  /** Creates or updates a master; the screen re-reads everything after it. */
  function add(call: () => Promise<GateResult<unknown>>, onSaved: () => void) {
    startTransition(async () => {
      const result = await call();
      if (!result.ok) onError(result.error);
      else {
        onSaved();
        router.refresh();
      }
    });
  }

  /** Deletes a master, surfacing the reason when the books refuse it. */
  function remove(call: () => Promise<GateResult<DeleteOutcome>>) {
    startTransition(async () => {
      const result = await call();
      if (!result.ok) onError(result.error);
      else if (result.data.blocked) onError(result.data.reason ?? "Blocked.");
      else router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Item masters</DialogTitle>
          <DialogDescription>
            A unit already used by an item or an entry cannot be renamed or
            deleted.
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[60vh] flex-col gap-6 overflow-y-auto p-6 pt-2">
          <MasterSection title="Units">
            {bundle.units.map((unit: UnitRow) => (
              <MasterRow key={unit.id} label={unit.symbol ?? unit.name}>
                <Button
                  aria-label={`Delete unit ${unit.name}`}
                  disabled={isPending}
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => remove(() => deleteUnitAction(unit.id))}
                >
                  <TrashIcon aria-hidden="true" />
                </Button>
              </MasterRow>
            ))}
            <AddRow
              placeholder="New unit, e.g. Kg"
              value={unitName}
              onValueChange={setUnitName}
              onAdd={() =>
                add(
                  () =>
                    saveUnitAction({ isSimple: true, name: unitName.trim() }),
                  () => setUnitName(""),
                )
              }
            />
          </MasterSection>

          <MasterSection title="Godowns">
            {bundle.godowns.map((godown: GodownRow) => (
              <MasterRow key={godown.id} label={godown.name}>
                <Button
                  aria-label={`Delete godown ${godown.name}`}
                  disabled={isPending}
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => remove(() => deleteGodownAction(godown.id))}
                >
                  <TrashIcon aria-hidden="true" />
                </Button>
              </MasterRow>
            ))}
            <AddRow
              placeholder="New godown, e.g. Warehouse 2"
              value={godownName}
              onValueChange={setGodownName}
              onAdd={() =>
                add(
                  () => saveGodownAction({ name: godownName.trim() }),
                  () => setGodownName(""),
                )
              }
            />
          </MasterSection>

          <MasterSection title="Item groups">
            {bundle.groups.map((group: StockGroupRow) => (
              <MasterRow key={group.id} label={group.name}>
                <Button
                  aria-label={`Delete group ${group.name}`}
                  disabled={isPending}
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => remove(() => deleteStockGroupAction(group.id))}
                >
                  <TrashIcon aria-hidden="true" />
                </Button>
              </MasterRow>
            ))}
            <AddRow
              placeholder="New group, e.g. Fast-moving"
              value={groupName}
              onValueChange={setGroupName}
              onAdd={() =>
                add(
                  () => saveStockGroupAction({ name: groupName.trim() }),
                  () => setGroupName(""),
                )
              }
            />
          </MasterSection>
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function MasterSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

function MasterRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="grow text-sm">{label}</span>
      {children}
    </div>
  );
}

function AddRow({
  onAdd,
  placeholder,
  value,
  onValueChange,
}: {
  onAdd: () => void;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input
        aria-label={placeholder}
        className="grow"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
      />
      <Button
        disabled={!value.trim()}
        size="sm"
        variant="outline"
        onClick={onAdd}
      >
        <PlusIcon aria-hidden="true" />
        Add
      </Button>
    </div>
  );
}
