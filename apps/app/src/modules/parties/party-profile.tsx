"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type {
  PartyProfile,
  PartyRow,
  ReminderDraft,
} from "@indisoftpro/services/parties";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  ArrowRightIcon,
  EditIcon,
  MessageSquareIcon,
  UsersIcon,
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
import { SceneHeader } from "@/components/shell/scene-header";
import {
  mergePartiesAction,
  saveReminderDraftAction,
} from "@/app/(shell)/parties/actions";
import { EditPartyDialog } from "./parties-screen";

const CHANNELS: { value: ReminderDraft["channel"]; label: string }[] = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
];

export function PartyProfileView({
  profile,
  drafts,
  others,
  canWrite,
}: {
  profile: PartyProfile;
  drafts: ReminderDraft[];
  others: PartyRow[];
  canWrite: boolean;
}) {
  const party = profile.party;
  const [editOpen, setEditOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);

  if (!party) return null;

  const overLimit =
    party.creditLimit !== null &&
    new Decimal(party.outstanding).gt(party.creditLimit);

  return (
    <div className="flex flex-col gap-6">
      <SceneHeader
        description={`${party.side === "debtor" ? "Customer" : "Supplier"}${
          party.gstin ? ` · GSTIN ${party.gstin}` : ""
        }`}
        icon={<UsersIcon aria-hidden="true" className="size-5 text-chart-1" />}
        title={party.name}
        actions={
          canWrite && (
            <div className="flex gap-2 print:hidden">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setEditOpen(true)}
              >
                <EditIcon aria-hidden="true" />
                Edit
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setReminderOpen(true)}
              >
                <MessageSquareIcon aria-hidden="true" />
                Draft reminder
              </Button>
              {others.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setMergeOpen(true)}
                >
                  Merge duplicate
                </Button>
              )}
            </div>
          )
        }
      />

      <div className="flex flex-wrap gap-6 rounded-xl border border-border bg-card p-4 shadow-card print:p-0">
        <Stat
          label="Outstanding"
          value={<Money value={party.outstanding} tabular />}
        />
        <Stat
          label="Overdue"
          value={<Money value={party.overdue} tabular zeroAsDash />}
        />
        {party.creditLimit !== null && (
          <Stat
            label="Credit limit"
            value={
              <span className="flex items-center gap-2">
                <Money value={party.creditLimit} tabular />
                {overLimit && <Badge variant="warning">Over limit</Badge>}
              </span>
            }
          />
        )}
        {party.creditPeriodDays !== null && (
          <Stat label="Credit days" value={String(party.creditPeriodDays)} />
        )}
        <Stat
          label="Last entry"
          value={
            party.lastEntryDate ? <DateText value={party.lastEntryDate} /> : "—"
          }
        />
        <Stat
          label="Statement"
          value={
            <Button
              size="xs"
              variant="outline"
              render={
                <Link href={`/reports/ledger?account=${party.accountId}`} />
              }
            >
              View statement
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          }
        />
      </div>

      {(party.email ||
        party.phone ||
        party.address ||
        party.contactPerson ||
        party.bankIfsc) && (
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          {party.contactPerson && (
            <Detail label="Contact" value={party.contactPerson} />
          )}
          {party.phone && <Detail label="Phone" value={party.phone} />}
          {party.email && <Detail label="Email" value={party.email} />}
          {party.bankName && (
            <Detail
              label="Bank"
              value={`${party.bankName}${party.bankAccountNumber ? ` · ${party.bankAccountNumber}` : ""}${
                party.bankIfsc ? ` · ${party.bankIfsc}` : ""
              }`}
            />
          )}
          {party.address && <Detail label="Address" value={party.address} />}
          {party.notes && <Detail label="Notes" value={party.notes} />}
        </div>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Entries and payments</h2>
        <Table variant="card">
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Document</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="text-end">Debit</TableHead>
              <TableHead className="text-end">Credit</TableHead>
              <TableHead className="text-end">Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {profile.entries.map((entry) => (
              <TableRow key={entry.voucherId}>
                <TableCell>
                  <DateText value={entry.date} />
                </TableCell>
                <TableCell>
                  <Link
                    className="inline-flex items-center gap-1 hover:underline"
                    href={`/vouchers/${entry.voucherId}`}
                  >
                    {entry.voucherNumber}
                    <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {entry.narration ?? "—"}
                </TableCell>
                <TableCell className="text-end">
                  <Money value={entry.debit} tabular zeroAsDash />
                </TableCell>
                <TableCell className="text-end">
                  <Money value={entry.credit} tabular zeroAsDash />
                </TableCell>
                <TableCell className="text-end">
                  <Money value={entry.balance} showDrCr tabular />
                </TableCell>
              </TableRow>
            ))}
            {profile.entries.length === 0 && (
              <TableRow>
                <TableCell className="text-muted-foreground" colSpan={6}>
                  Nothing has moved through this account yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {profile.balanceCleared && (
          <p className="text-xs text-muted-foreground">
            This account is fully settled — nothing is owed on either side.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2 print:hidden">
        <h2 className="text-sm font-medium">Reminder drafts</h2>
        <p className="text-xs text-muted-foreground">
          Reminders are saved as drafts and are never sent without your
          approval.
        </p>
        {drafts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No drafts yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {drafts.map((draft) => (
              <li key={draft.id} className="rounded-lg border bg-card p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{draft.channel}</Badge>
                  <span className="text-sm font-medium">
                    {draft.subject ?? "Payment reminder"}
                  </span>
                  {draft.amountDue && (
                    <span className="ms-auto text-sm">
                      <Money value={draft.amountDue} tabular />
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    <DateText value={draft.createdAt} showTime />
                  </span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {draft.body}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <EditPartyDialog
        key={party.accountId}
        onOpenChange={setEditOpen}
        open={editOpen}
        party={party}
      />
      {canWrite && (
        <>
          <ReminderDialog
            onOpenChange={setReminderOpen}
            open={reminderOpen}
            party={party}
          />
          <MergeDialog
            onOpenChange={setMergeOpen}
            open={mergeOpen}
            others={others}
            party={party}
          />
        </>
      )}
    </div>
  );
}

function ReminderDialog({
  onOpenChange,
  open,
  party,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  party: PartyRow;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [channel, setChannel] = useState<ReminderDraft["channel"]>("whatsapp");
  const [subject, setSubject] = useState("Payment reminder");
  const [body, setBody] = useState(
    `Dear ${party.contactPerson ?? party.name}, our records show ${party.outstanding} is still outstanding. Kindly settle it at your convenience.`,
  );
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (!body.trim()) {
      setError("Write the message you want to keep as a draft.");
      return;
    }
    startTransition(async () => {
      const result = await saveReminderDraftAction({
        body,
        channel,
        partyAccountId: party.accountId,
        subject,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Draft a reminder</DialogTitle>
          <DialogDescription>
            Saved as a draft only. Nothing leaves your account until you send
            it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Channel</Label>
            <Select
              items={CHANNELS}
              value={channel}
              onValueChange={(value) =>
                value && setChannel(value as ReminderDraft["channel"])
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {CHANNELS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Subject</Label>
            <Input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Message</Label>
            <Input
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={isPending} size="sm" onClick={save}>
            Save draft
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/** Two stages on purpose: read what will move, then confirm the merge. */
function MergeDialog({
  onOpenChange,
  open,
  others,
  party,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  others: PartyRow[];
  party: PartyRow;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [choice, setChoice] = useState("");
  const [stage, setStage] = useState<"pick" | "confirm">("pick");
  const [error, setError] = useState<string | null>(null);

  const duplicate = others.find((row) => row.accountId === choice) ?? null;

  function merge() {
    if (!duplicate) return;
    startTransition(async () => {
      const result = await mergePartiesAction({
        keepAccountId: party.accountId,
        mergeAccountId: duplicate.accountId,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setStage("pick");
        onOpenChange(next);
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Merge duplicate party</DialogTitle>
          <DialogDescription>
            Everything moves into {party.name}. The duplicate account is removed
            only if it has no entries.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {stage === "pick" ? (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">
                Merge which duplicate?
              </Label>
              <Select
                items={others.map((row) => ({
                  value: row.accountId,
                  label: row.name,
                }))}
                value={choice}
                onValueChange={(value) => setChoice(value ?? "")}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {others.map((row) => (
                    <SelectItem key={row.accountId} value={row.accountId}>
                      {row.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          ) : (
            duplicate && (
              <div className="flex flex-col gap-2 text-sm">
                <p>
                  <strong>{duplicate.name}</strong> will be merged into{" "}
                  <strong>{party.name}</strong>.
                </p>
                <p className="text-muted-foreground">
                  Open bills moved: {duplicate.openBillCount}. Outstanding after
                  the merge:{" "}
                  <Money
                    value={sum(party.outstanding, duplicate.outstanding)}
                    tabular
                  />
                  .
                </p>
                <p className="text-muted-foreground">
                  Contacts, GSTIN and bank details are kept from whichever
                  account is missing them.
                </p>
              </div>
            )
          )}
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          {stage === "pick" ? (
            <Button
              disabled={!duplicate}
              size="sm"
              onClick={() => setStage("confirm")}
            >
              Preview merge
            </Button>
          ) : (
            <Button
              disabled={isPending}
              size="sm"
              variant="destructive"
              onClick={merge}
            >
              Confirm merge
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function sum(a: string, b: string): string {
  return new Decimal(a).plus(b).toFixed(2);
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm font-medium tabular-nums">{value}</span>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex gap-1">
      <span className="text-muted-foreground">{label}:</span>
      <span>{value}</span>
    </span>
  );
}
