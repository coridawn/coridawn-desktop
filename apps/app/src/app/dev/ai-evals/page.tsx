import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listAiEvalCandidates } from "@coridawn/services/ai";
import { resolveTenant } from "@/lib/tenant-context";
import { scopeFor } from "@/lib/ai-context";
import { AppFrame } from "@/components/shell/app-frame";
import { Card } from "@coridawn/ui/components/ui/card";
import { Badge } from "@coridawn/ui/components/reui/badge";

export const metadata: Metadata = {
  title: "AI Eval Candidates (dev)",
  robots: { index: false },
};
export const dynamic = "force-dynamic";

export default async function DevAiEvalsPage() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEV_ROUTES !== "true"
  ) {
    notFound();
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <AppFrame>
        <div className="p-6 text-sm text-muted-foreground">
          Select an active tenant company to inspect AI evaluation candidates.
        </div>
      </AppFrame>
    );
  }

  const candidates = await listAiEvalCandidates(
    scopeFor(resolution.tenant),
    50,
  );

  return (
    <AppFrame>
      <div className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-foreground">
              Copilot Eval Candidates (Dev Only)
            </h1>
            <p className="text-xs text-muted-foreground">
              Captured from thumbs-down feedback for regression Vitest suites.
            </p>
          </div>
          <Badge variant="outline">{candidates.length} captured</Badge>
        </div>

        {candidates.length === 0 ? (
          <Card className="p-6 text-sm text-muted-foreground">
            No negative feedback eval candidates recorded for this company yet.
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {candidates.map((c) => (
              <Card key={c.id} className="flex flex-col gap-2 p-4">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{c.createdAt}</span>
                  <Badge variant="warning-light">Eval Case</Badge>
                </div>
                <p className="text-sm font-medium text-foreground">
                  {c.question}
                </p>
                {c.expectedBehavior && (
                  <p className="text-xs text-muted-foreground">
                    Expected: {c.expectedBehavior}
                  </p>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppFrame>
  );
}
