"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import type { ReportSummary } from "@indisoftpro/services/ai";
import { createAiReportAction } from "@/app/(shell)/reports/ai/actions";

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
}: {
  reports: ReportSummary[];
  defaultFrom: string;
  defaultTo: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("monthly_summary");
  const [question, setQuestion] = useState("");
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const outcome = await createAiReportAction({
        name,
        template,
        question: question.trim() || undefined,
        periodFrom: from,
        periodTo: to,
      });
      if (!outcome.ok) {
        setError(outcome.error);
        return;
      }
      router.push(`/reports/ai/${outcome.id}`);
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {canWrite && (
        <Card>
          <CardPanel className="flex flex-col gap-4 p-4">
            <p className="font-medium">Create a report</p>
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
                <Label className="text-muted-foreground text-xs">Start</Label>
                <Input
                  onChange={(event) => setFrom(event.target.value)}
                  type="date"
                  value={from}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label className="text-muted-foreground text-xs">End</Label>
                <Input
                  onChange={(event) => setTo(event.target.value)}
                  type="date"
                  value={to}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label className="text-muted-foreground text-xs">
                  Template
                </Label>
                <Select
                  items={TEMPLATE_ITEMS}
                  onValueChange={(value) => setTemplate(value as string)}
                  value={template}
                >
                  <SelectTrigger>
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
            <Button disabled={pending} onClick={submit}>
              {pending ? (
                <>
                  <Spinner /> Building the report…
                </>
              ) : (
                "Create report"
              )}
            </Button>
          </CardPanel>
        </Card>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold text-lg">Saved reports</h2>
        {reports.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No saved reports yet. Create one above and it will keep its numbers
            until you refresh it.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {reports.map((report) => (
              <Card key={report.id}>
                <CardPanel className="flex flex-col gap-2 p-4">
                  <Link
                    className="font-medium hover:underline"
                    href={`/reports/ai/${report.id}`}
                  >
                    {report.name}
                  </Link>
                  <p className="text-muted-foreground text-xs">
                    {report.periodFrom} to {report.periodTo}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {report.shareToken ? "Has a share link" : "Private"}
                  </p>
                </CardPanel>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
