"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  deleteAiReportAction,
  refreshAiReportAction,
  revokeAiReportShareAction,
  shareAiReportAction,
} from "@/app/(shell)/reports/ai/actions";

const TTL_OPTIONS = [
  { value: "7", label: "Expires in 7 days" },
  { value: "30", label: "Expires in 30 days" },
  { value: "90", label: "Expires in 90 days" },
];

function formatIsoDateTime(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export function ReportActions({
  reportId,
  hasActiveShare,
  shareExpiresAt,
  shareLastAccessedAt,
  aiShareLinksEnabled,
  canWrite,
}: {
  reportId: string;
  hasActiveShare: boolean;
  shareExpiresAt: string | null;
  shareLastAccessedAt: string | null;
  aiShareLinksEnabled: boolean;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [oneTimeToken, setOneTimeToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(shareExpiresAt);
  const [activeShare, setActiveShare] = useState<boolean>(hasActiveShare);
  const [ttlDays, setTtlDays] = useState<string>("30");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const oneTimeLink =
    oneTimeToken && typeof window !== "undefined"
      ? `${window.location.origin}/share/report/${oneTimeToken}`
      : oneTimeToken
        ? `/share/report/${oneTimeToken}`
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

  const formattedExpiry = formatIsoDateTime(expiresAt);
  const formattedLastAccess = formatIsoDateTime(shareLastAccessedAt);

  return (
    <div className="flex flex-col gap-3 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        {canWrite && (
          <Button
            loading={pending}
            onClick={() => run(() => refreshAiReportAction(reportId))}
            size="sm"
            type="button"
            variant="secondary"
          >
            Refresh figures
          </Button>
        )}
        {canWrite && aiShareLinksEnabled && (
          <>
            <Select
              onValueChange={(value) => setTtlDays(value ?? "30")}
              value={ttlDays}
            >
              <SelectTrigger aria-label="Share link expiry" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {TTL_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <Button
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const outcome = await shareAiReportAction(
                    reportId,
                    Number(ttlDays),
                  );
                  if (outcome.ok && outcome.token) {
                    setOneTimeToken(outcome.token);
                    setActiveShare(true);
                    setExpiresAt(outcome.expiresAt ?? null);
                  }
                  return outcome;
                })
              }
              size="sm"
              type="button"
              variant="secondary"
            >
              {activeShare ? "Rotate share link" : "Share read-only link"}
            </Button>
          </>
        )}
        {canWrite && activeShare && (
          <Button
            disabled={pending}
            onClick={() =>
              run(async () => {
                const outcome = await revokeAiReportShareAction(reportId);
                if (outcome.ok) {
                  setOneTimeToken(null);
                  setActiveShare(false);
                  setExpiresAt(null);
                }
                return outcome;
              })
            }
            size="sm"
            type="button"
            variant="tertiary"
          >
            Revoke link
          </Button>
        )}
        <Button
          onClick={() => window.print()}
          size="sm"
          type="button"
          variant="secondary"
        >
          Print or save as PDF
        </Button>
        {canWrite && !confirmDelete && (
          <Button
            onClick={() => setConfirmDelete(true)}
            size="sm"
            type="button"
            variant="tertiary"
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
              tone="critical"
              type="button"
              variant="primary"
            >
              Yes, delete
            </Button>
            <Button
              onClick={() => setConfirmDelete(false)}
              size="sm"
              type="button"
              variant="tertiary"
            >
              Keep it
            </Button>
          </span>
        )}
      </div>

      {!aiShareLinksEnabled && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="warning-light">Share links disabled</Badge>
          <span>
            Public read-only sharing is disabled for this company security
            policy.
          </span>
        </div>
      )}

      {oneTimeLink && (
        <div className="flex flex-col gap-1.5">
          <p className="text-muted-foreground text-xs">
            Copy this link now. For security, only its SHA-256 hash is stored
            and it will not be shown again
            {formattedExpiry ? ` (expires ${formattedExpiry})` : ""}.
          </p>
          <Input
            onFocus={(event) => event.target.select()}
            readOnly
            value={oneTimeLink}
          />
        </div>
      )}

      {!oneTimeLink && activeShare && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
          <Badge variant="info-light">Active share link</Badge>
          {formattedExpiry && <span>Expires {formattedExpiry}</span>}
          {formattedLastAccess && (
            <span>Last accessed {formattedLastAccess}</span>
          )}
          <span>
            Token hidden; click Rotate share link to generate a new URL.
          </span>
        </div>
      )}

      {error && (
        <p className="text-destructive text-sm" role="status">
          {error}
        </p>
      )}
    </div>
  );
}
