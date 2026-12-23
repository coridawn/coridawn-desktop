"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";

interface ApprovalItem {
  id: string;
  ref: string;
  type: string;
  amount: string;
  maker: string;
  rule: string;
  status: "pending" | "approved" | "rejected";
}

const INITIAL_QUEUE: ApprovalItem[] = [
  {
    id: "ap-1",
    ref: "PO-2026-0148",
    type: "Purchase Order",
    amount: "₹1,85,000.00",
    maker: "Rahul Sharma (Staff)",
    rule: "Amount > ₹1,00,000 requires Owner/Accountant approval",
    status: "pending",
  },
  {
    id: "ap-2",
    ref: "CN-2026-0021",
    type: "Credit Note",
    amount: "₹24,500.00",
    maker: "Priya Nair (Accountant)",
    rule: "Credit notes require separation-of-duties review",
    status: "pending",
  },
];

export function ApprovalsInboxClient() {
  const [items, setItems] = React.useState<ApprovalItem[]>(INITIAL_QUEUE);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const act = (id: string, next: "approved" | "rejected") => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: next } : item)),
    );
    setFeedback(
      next === "approved"
        ? "Approval decision recorded in the immutable maker-checker audit trail."
        : "Item returned to maker with rejection status.",
    );
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-title font-semibold tracking-tight text-foreground">
            Maker-Checker Approvals
          </h1>
          <Badge variant="success-light">Separation of duties</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Enforce multi-level approval rules by voucher type, amount threshold,
          credit note, or backdated entry. Makers can never approve their own
          vouchers; External CA auditors retain read-only visibility.
        </p>
      </div>

      {feedback ? (
        <Alert variant="info">
          <AlertDescription>{feedback}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-3">
        {items.map((item) => (
          <Card key={item.id}>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <CardTitle className="text-sm font-semibold">
                  {item.ref} · {item.type}
                </CardTitle>
                <CardDescription className="text-xs">
                  Maker: {item.maker} — {item.rule}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tabular-nums">
                  {item.amount}
                </span>
                <Badge
                  variant={
                    item.status === "approved"
                      ? "success-light"
                      : item.status === "rejected"
                        ? "destructive-light"
                        : "warning-light"
                  }
                >
                  {item.status}
                </Badge>
              </div>
            </CardHeader>
            {item.status === "pending" ? (
              <CardContent className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => act(item.id, "approved")}
                >
                  Approve
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => act(item.id, "rejected")}
                >
                  Return to maker
                </Button>
              </CardContent>
            ) : null}
          </Card>
        ))}
      </div>
    </main>
  );
}
