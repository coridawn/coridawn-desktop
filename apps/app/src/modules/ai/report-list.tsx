"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateField } from "@coridawn/ui/components/ui/date-field";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { BarChart3Icon } from "@coridawn/ui/components/ui/icons";
import type { ReportSummary } from "@coridawn/services/ai";
import {
  createAiReportAction,
  setAiSharePolicyAction,
} from "@/app/(shell)/reports/ai/actions";

const TEMPLATE_ITEMS = [
  { value: "monthly_summary", label: "Monthly summary" },
  { value: "receivables_follow_up", label: "Receivables follow-up" },
  { value: "cash_health", label: "Cash health" },
  { value: "gst_summary", label: "GST summary" },
];

export function ReportList({
  reports,
  defaultFrom,
  defaultTo,
  canWrite,
  aiShareLinksEnabled,
  canManageSharePolicy,
}: {
  reports: ReportSummary[];
  defaultFrom: string;
  defaultTo: string;
  canWrite: boolean;
  aiShareLinksEnabled: boolean;
  canManageSharePolicy: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [template, setTemplate] = useState("monthly_summary");
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [shareEnabled, setShareEnabled] = useState(aiShareLinksEnabled);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [policyPending, startTransition] = useTransition();

  const toggleSharePolicy = (nextEnabled: boolean) => {
    setPolicyError(null);
    setShareEnabled(nextEnabled);
    startTransition(async () => {
      const outcome = await setAiSharePolicyAction(nextEnabled);
      if (!outcome.ok) {
        setShareEnabled(!nextEnabled);
        setPolicyError(outcome.error);
        return;
      }
      router.refresh();
    });
  };

  const submit = () => {
    if (!name.trim()) {
      setError("Please name this report.");
      return;
    }
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await createAiReportAction({
        name: name.trim(),
        periodFrom: from,
        periodTo: to,
        template: question.trim() ? "monthly_summary" : template,
        question: question.trim() || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        setPending(false);
        return;
      }
      router.push(`/reports/ai/${result.id}`);
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {canWrite && (
        <div className="flex flex-col gap-4 rounded-lg border bg-card p-4">
          <p className="font-semibold text-base">Create a report</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label className="text-muted-foreground text-xs">Name</Label>
              <Input
                onChange={(event) => setName(event.target.value)}
                placeholder="October review"
                value={name}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-muted-foreground text-xs">
                Start date
              </Label>
              <DateField value={from} onChange={setFrom} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-muted-foreground text-xs">End date</Label>
              <DateField value={to} onChange={setTo} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="report-template"
                className="text-muted-foreground text-xs"
              >
                Template
              </Label>
              <Select
                items={TEMPLATE_ITEMS}
                onValueChange={(value) => setTemplate(value as string)}
                value={template}
              >
                <SelectTrigger id="report-template" aria-label="Template">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {TEMPLATE_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-muted-foreground text-xs">
              Or ask a question instead of using a template
            </Label>
            <Textarea
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Who owes me the most this month?"
              rows={2}
              value={question}
            />
          </div>
          {error && <p className="text-destructive text-sm">{error}</p>}
          <Button
            className="h-9"
            data-primary-cta=""
            loading={pending}
            onClick={submit}
            type="button"
          >
            Create report
          </Button>
        </div>
      )}

      {canManageSharePolicy && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3">
          <div className="flex flex-col gap-0.5">
            <span className="font-medium text-sm">
              Allow read-only share links
            </span>
            <span className="text-muted-foreground text-xs">
              Company kill switch for external report URLs. Disabling blocks all
              active links immediately.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              aria-label="Allow read-only report share links"
              checked={shareEnabled}
              disabled={policyPending}
              onCheckedChange={toggleSharePolicy}
            />
            {policyError && (
              <span className="text-destructive text-xs" role="status">
                {policyError}
              </span>
            )}
          </div>
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold text-lg">Saved reports</h2>
        {reports.length === 0 ? (
          <EmptyState
            illustration="reports-studio-empty"
            icon={BarChart3Icon}
            title="No saved reports yet"
            description="Create one above and it will keep its numbers until you refresh it."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {reports.map((report) => (
              <div
                className="flex flex-col gap-2 rounded-lg border bg-card p-4 transition-colors hover:border-foreground/20"
                key={report.id}
              >
                <Link
                  className="font-medium hover:underline"
                  href={`/reports/ai/${report.id}`}
                >
                  {report.name}
                </Link>
                <p className="text-muted-foreground text-xs tabular-nums">
                  {report.periodFrom} to {report.periodTo}
                </p>
                <div className="flex items-center gap-2">
                  {!shareEnabled ? (
                    <Badge variant="warning-light">Sharing disabled</Badge>
                  ) : report.hasActiveShare ? (
                    <Badge variant="info-light">Share active</Badge>
                  ) : (
                    <Badge variant="neutral">Private</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
