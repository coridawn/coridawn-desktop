"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import {
  deleteAiReportAction,
  refreshAiReportAction,
  shareAiReportAction,
} from "@/app/(shell)/reports/ai/actions";

export function ReportActions({
  reportId,
  shareToken,
  canWrite,
}: {
  reportId: string;
  shareToken: string | null;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState(shareToken);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const link =
    token && typeof window !== "undefined"
      ? `${window.location.origin}/share/report/${token}`
      : token
        ? `/share/report/${token}`
        : null;

  const run = (
    work: () => Promise<{ ok: boolean; error?: string }>,
    after?: () => void,
  ) => {
    setError(null);
    startTransition(async () => {
      const outcome = await work();
      if (!outcome.ok) {
        setError(outcome.error ?? "That did not work. Try again.");
        return;
      }
      after?.();
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-3 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        {canWrite && (
          <Button
            disabled={pending}
            onClick={() => run(() => refreshAiReportAction(reportId))}
            size="sm"
            variant="outline"
          >
            {pending ? <Spinner /> : null} Refresh figures
          </Button>
        )}
        {canWrite && (
          <Button
            disabled={pending}
            onClick={() =>
              run(async () => {
                const outcome = await shareAiReportAction(reportId);
                if (outcome.ok && outcome.token) setToken(outcome.token);
                return outcome;
              })
            }
            size="sm"
            variant="outline"
          >
            {token ? "Create a new link" : "Share read-only link"}
          </Button>
        )}
        <Button onClick={() => window.print()} size="sm" variant="outline">
          Print or save as PDF
        </Button>
        {canWrite && !confirmDelete && (
          <Button
            onClick={() => setConfirmDelete(true)}
            size="sm"
            variant="ghost"
          >
            Delete
          </Button>
        )}
        {canWrite && confirmDelete && (
          <span className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Delete this report?</span>
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () => deleteAiReportAction(reportId),
                  () => router.push("/reports/ai"),
                )
              }
              size="sm"
              variant="destructive"
            >
              Yes, delete
            </Button>
            <Button
              onClick={() => setConfirmDelete(false)}
              size="sm"
              variant="ghost"
            >
              Keep it
            </Button>
          </span>
        )}
      </div>
      {link && (
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs">
            Anyone with this link can read the report. It shows only what was
            saved here.
          </p>
          <Input
            onFocus={(event) => event.target.select()}
            readOnly
            value={link}
          />
        </div>
      )}
      {error && <p className="text-destructive text-sm">{error}</p>}
    </div>
  );
}
