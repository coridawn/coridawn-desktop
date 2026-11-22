"use client";

import * as React from "react";
import {
  type OpenCreditItem,
  paiseToDecimalString,
  parseDueDateOrCreditDays,
} from "@indisoftpro/services/billwise/types";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  CalendarIcon,
  InfoIcon,
  PlusIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { listOpenCreditsAction } from "@/app/(shell)/billwise/actions";

export interface BillInstalmentDraft {
  id: string;
  dueDate: string;
  amountPaise: number;
}

export interface BillReferenceTermsCardProps {
  partyAccountId: string;
  billDate: string;
  dueDate: string;
  totalPaise: number;
  onDueDateChange: (dueDate: string) => void;
  onInstalmentsChange?: (instalments: BillInstalmentDraft[]) => void;
  onApplyAdvanceBanner?: (advance: OpenCreditItem) => void;
}

function addDaysIsoLocal(base: string, days: number): string {
  const [y, m, d] = base.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function BillReferenceTermsCard({
  partyAccountId,
  billDate,
  dueDate,
  totalPaise,
  onDueDateChange,
  onInstalmentsChange,
  onApplyAdvanceBanner,
}: BillReferenceTermsCardProps) {
  const [termsInput, setTermsInput] = React.useState(dueDate);
  const [splitEnabled, setSplitEnabled] = React.useState(false);
  const [instalments, setInstalments] = React.useState<BillInstalmentDraft[]>(
    [],
  );
  const [advances, setAdvances] = React.useState<OpenCreditItem[]>([]);

  React.useEffect(() => {
    setTermsInput(dueDate);
  }, [dueDate]);

  React.useEffect(() => {
    if (!partyAccountId) {
      setAdvances([]);
      return;
    }
    let cancelled = false;
    void listOpenCreditsAction(partyAccountId).then((res) => {
      if (!cancelled && res.ok) {
        setAdvances(res.data.filter((c) => c.kind === "advance"));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [partyAccountId]);

  const applyPreset503020 = () => {
    if (totalPaise <= 0) return;
    const p1 = Math.round(totalPaise * 0.5);
    const p2 = Math.round(totalPaise * 0.3);
    const p3 = totalPaise - p1 - p2;
    const next: BillInstalmentDraft[] = [
      {
        id: crypto.randomUUID(),
        dueDate: addDaysIsoLocal(billDate, 30),
        amountPaise: p1,
      },
      {
        id: crypto.randomUUID(),
        dueDate: addDaysIsoLocal(billDate, 60),
        amountPaise: p2,
      },
      {
        id: crypto.randomUUID(),
        dueDate: addDaysIsoLocal(billDate, 90),
        amountPaise: p3,
      },
    ];
    setInstalments(next);
    onInstalmentsChange?.(next);
  };

  const instTotal = instalments.reduce((s, i) => s + i.amountPaise, 0);

  return (
    <div className="flex flex-col gap-3">
      {advances.length > 0 && onApplyAdvanceBanner && (
        <Alert variant="info" data-testid="billwise-advance-banner">
          <InfoIcon className="size-4" aria-hidden="true" />
          <AlertTitle>
            ₹
            {paiseToDecimalString(
              advances.reduce((s, a) => s + a.availablePaise, 0),
            )}{" "}
            advance available
          </AlertTitle>
          <AlertDescription>
            Reference {advances[0]!.refNo} can be applied against this bill on
            post.
          </AlertDescription>
          <AlertAction>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => onApplyAdvanceBanner(advances[0]!)}
            >
              Apply advance
            </Button>
          </AlertAction>
        </Alert>
      )}

      <Frame data-testid="billwise-terms-card">
        <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <FrameTitle>Bill reference &amp; due date</FrameTitle>
            <FrameDescription>
              Enter a due date (DD/MM/YYYY, 31-Mar-25) or credit days (30, 30d).
            </FrameDescription>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="split-instalments-switch" className="text-xs">
              Split into instalments
            </Label>
            <Switch
              id="split-instalments-switch"
              checked={splitEnabled}
              onCheckedChange={(chk) => {
                setSplitEnabled(chk);
                if (chk && instalments.length === 0) applyPreset503020();
                if (!chk) {
                  setInstalments([]);
                  onInstalmentsChange?.([]);
                }
              }}
            />
          </div>
        </FrameHeader>

        <FramePanel className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="billwise-terms-input">
                Due date / Credit days
              </Label>
              <Input
                id="billwise-terms-input"
                size="sm"
                className="w-52"
                value={termsInput}
                onChange={(e) => {
                  setTermsInput(e.target.value);
                  const parsed = parseDueDateOrCreditDays(
                    e.target.value,
                    billDate,
                  );
                  if (parsed) onDueDateChange(parsed.dueDate);
                }}
              />
            </div>
            <Badge variant="outline">
              <CalendarIcon className="mr-1 size-3" aria-hidden="true" />
              Due {dueDate}
            </Badge>
          </div>

          {splitEnabled && (
            <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">
                  Instalment schedule
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={applyPreset503020}
                  >
                    30/60/90 preset
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      const next = [
                        ...instalments,
                        {
                          id: crypto.randomUUID(),
                          dueDate,
                          amountPaise: Math.max(0, totalPaise - instTotal),
                        },
                      ];
                      setInstalments(next);
                      onInstalmentsChange?.(next);
                    }}
                  >
                    <PlusIcon className="size-3" aria-hidden="true" />
                    Add
                  </Button>
                </div>
              </div>

              {instalments.map((inst, idx) => (
                <div key={inst.id} className="flex items-center gap-2 text-xs">
                  <span className="w-6 text-muted-foreground">#{idx + 1}</span>
                  <Input
                    size="sm"
                    type="date"
                    value={inst.dueDate}
                    onChange={(e) => {
                      const next = instalments.map((x) =>
                        x.id === inst.id
                          ? { ...x, dueDate: e.target.value }
                          : x,
                      );
                      setInstalments(next);
                      onInstalmentsChange?.(next);
                    }}
                  />
                  <Input
                    size="sm"
                    className="w-32 text-right tabular-nums"
                    value={paiseToDecimalString(inst.amountPaise)}
                    onChange={(e) => {
                      const paise = Math.round(
                        (Number(e.target.value) || 0) * 100,
                      );
                      const next = instalments.map((x) =>
                        x.id === inst.id ? { ...x, amountPaise: paise } : x,
                      );
                      setInstalments(next);
                      onInstalmentsChange?.(next);
                    }}
                  />
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Remove instalment"
                    onClick={() => {
                      const next = instalments.filter((x) => x.id !== inst.id);
                      setInstalments(next);
                      onInstalmentsChange?.(next);
                    }}
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}

              <div className="flex justify-end text-xs">
                <Badge
                  variant={
                    instTotal === totalPaise
                      ? "success-light"
                      : "destructive-light"
                  }
                >
                  Schedule total: ₹{paiseToDecimalString(instTotal)} / ₹
                  {paiseToDecimalString(totalPaise)}
                </Badge>
              </div>
            </div>
          )}
        </FramePanel>
      </Frame>
    </div>
  );
}
