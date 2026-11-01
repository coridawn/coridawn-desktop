"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type {
  AccountGroupRow,
  LedgerRow,
} from "@indisoftpro/services/accounts";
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
import { EditIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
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
import {
  createLedgerAction,
  deleteLedgerAction,
  mergeLedgersAction,
  updateLedgerAction,
} from "@/app/(shell)/accounts/actions";

type EditingLedger = LedgerRow & { groupId: string };

export function AccountsScreen({
  groups,
  canWrite,
}: {
  groups: AccountGroupRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<EditingLedger | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<LedgerRow | null>(null);
  const [merging, setMerging] = useState<LedgerRow | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const groupForLedger = new Map(
    groups.flatMap((group) =>
      group.ledgers.map((ledger) => [ledger.id, group.id] as const),
    ),
  );

  const mergeTargets = merging
    ? (groups.find((group) => group.id === groupForLedger.get(merging.id))
        ?.ledgers.filter(
          (ledger) =>
            ledger.id !== merging.id &&
            !ledger.isSystem &&
            !ledger.isPredefined,
        ) ?? [])
    : [];

  function saveLedger(name: string, groupId: string) {
    setError(null);
    startTransition(async () => {
      const result = editing
        ? await updateLedgerAction({ id: editing.id, name, groupId })
        : await createLedgerAction({ name, groupId });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAdding(false);
      setEditing(null);
      router.refresh();
    });
  }

  function deleteAccount() {
    if (!deleting) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteLedgerAction(deleting.id);
      if (!result.ok) {
        setError(result.error);
        setDeleting(null);
        return;
      }
      setDeleting(null);
      router.refresh();
    });
  }

  function mergeAccounts() {
    if (!merging || !mergeTargetId) return;
    setError(null);
    startTransition(async () => {
      const result = await mergeLedgersAction({
        keepAccountId: mergeTargetId,
        mergeAccountId: merging.id,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMerging(null);
      setMergeTargetId("");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground" data-testid="account-group-count">
          {groups.length} account groups
        </p>
        {canWrite && (
          <Button
            className="ms-auto"
            size="sm"
            onClick={() => {
              setError(null);
              setAdding(true);
            }}
          >
            Add account
          </Button>
        )}
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <section
            aria-labelledby={`account-group-${group.id}`}
            className="flex flex-col gap-2"
            data-testid="account-group"
            key={group.id}
          >
            <div className="flex items-center gap-2">
              <h2
                className="text-sm font-semibold"
                id={`account-group-${group.id}`}
              >
                {group.name}
              </h2>
              {group.isPredefined && <Badge variant="outline">Predefined</Badge>}
              {!group.isPrimary && (
                <span className="text-xs text-muted-foreground">
                  Under {groups.find((candidate) => candidate.id === group.parentId)?.name}
                </span>
              )}
            </div>
            {group.ledgers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No accounts in this group.</p>
            ) : (
              <Table variant="card">
                <TableHeader>
                  <TableRow>
                    <TableHead>Account</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Opening balance</TableHead>
                    {canWrite && <TableHead className="text-end">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.ledgers.map((ledger) => (
                    <TableRow key={ledger.id}>
                      <TableCell className="font-medium">{ledger.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {ledger.code ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {ledger.openingBalance} {ledger.openingBalanceType}
                      </TableCell>
                      {canWrite && (
                        <TableCell className="text-end">
                          {!ledger.isSystem && !ledger.isPredefined && (
                            <div className="flex justify-end gap-1">
                              <Button
                                aria-label={`Edit account ${ledger.name}`}
                                size="icon-xs"
                                variant="ghost"
                                onClick={() => {
                                  setError(null);
                                  setEditing({
                                    ...ledger,
                                    groupId: groupForLedger.get(ledger.id) ?? group.id,
                                  });
                                }}
                              >
                                <EditIcon aria-hidden="true" />
                              </Button>
                              <Button
                                aria-label={`Delete account ${ledger.name}`}
                                size="icon-xs"
                                variant="ghost"
                                onClick={() => {
                                  setError(null);
                                  setDeleting(ledger);
                                }}
                              >
                                <TrashIcon aria-hidden="true" />
                              </Button>
                              <Button
                                aria-label={`Merge account ${ledger.name}`}
                                disabled={
                                  !group.ledgers.some(
                                    (candidate) =>
                                      candidate.id !== ledger.id &&
                                      !candidate.isSystem &&
                                      !candidate.isPredefined,
                                  )
                                }
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  const target = group.ledgers.find(
                                    (candidate) =>
                                      candidate.id !== ledger.id &&
                                      !candidate.isSystem &&
                                      !candidate.isPredefined,
                                  );
                                  if (!target) return;
                                  setError(null);
                                  setMerging(ledger);
                                  setMergeTargetId(target.id);
                                }}
                              >
                                Merge
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>
        ))}
      </div>

      <LedgerDialog
        key={editing?.id ?? (adding ? "new" : "closed")}
        groups={groups}
        isPending={isPending}
        ledger={editing}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false);
            setEditing(null);
          }
        }}
        onSave={saveLedger}
        open={adding || Boolean(editing)}
      />

      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Delete account?</DialogTitle>
            <DialogDescription>
              {deleting?.name} can only be deleted if it has no entries, opening
              balance, or other references.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              disabled={isPending}
              size="sm"
              variant="outline"
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button disabled={isPending} size="sm" variant="destructive" onClick={deleteAccount}>
              Delete account
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog
        open={Boolean(merging)}
        onOpenChange={(open) => {
          if (!open) {
            setMerging(null);
            setMergeTargetId("");
          }
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Merge account?</DialogTitle>
            <DialogDescription>
              Entries, opening balances, and linked account rules from{" "}
              <strong>{merging?.name}</strong> will move into the account you
              keep. Amounts are not changed, and the source account is removed.
              Only non-party accounts in the same group can be merged.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5 p-6 pt-2">
            <Label>Keep account</Label>
            <Select
              items={mergeTargets.map((ledger) => ({
                value: ledger.id,
                label: ledger.name,
              }))}
              onValueChange={(value) => setMergeTargetId(value ?? "")}
              value={mergeTargetId}
            >
              <SelectTrigger aria-label="Keep account" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {mergeTargets.map((ledger) => (
                  <SelectItem key={ledger.id} value={ledger.id}>
                    {ledger.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <DialogFooter>
            <Button
              disabled={isPending}
              onClick={() => {
                setMerging(null);
                setMergeTargetId("");
              }}
              size="sm"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              disabled={isPending || !mergeTargetId}
              onClick={mergeAccounts}
              size="sm"
              variant="destructive"
            >
              {isPending ? "Merging…" : "Merge accounts"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}

function LedgerDialog({
  groups,
  isPending,
  ledger,
  open,
  onOpenChange,
  onSave,
}: {
  groups: AccountGroupRow[];
  isPending: boolean;
  ledger: EditingLedger | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (name: string, groupId: string) => void;
}) {
  const [name, setName] = useState(ledger?.name ?? "");
  const [groupId, setGroupId] = useState(
    ledger?.groupId ?? groups[0]?.id ?? "",
  );
  const resolvedGroupId = groupId || groups[0]?.id || "";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
          setName("");
          setGroupId("");
        }
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{ledger ? "Edit account" : "Add account"}</DialogTitle>
          <DialogDescription>
            Choose a name and the account group it belongs to.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="account-name">Account name</Label>
            <Input
              id="account-name"
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Account group</Label>
            <Select
              items={groups.map((group) => ({
                value: group.id,
                label: group.name,
              }))}
              value={resolvedGroupId}
              onValueChange={(value) => setGroupId(value ?? "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {groups.map((group) => (
                  <SelectItem key={group.id} value={group.id}>
                    {group.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button
            disabled={isPending}
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={isPending || !resolvedGroupId}
            size="sm"
            onClick={() => onSave(name, resolvedGroupId)}
          >
            Save account
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
