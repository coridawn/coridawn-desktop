"use server";

import { revalidatePath } from "next/cache";
import { matchQuestion, type ToolPlan } from "@coridawn/ai";
import {
  REPORT_TEMPLATES,
  createAiReportStore,
  type ReportBlockInput,
  type ReportTemplate,
} from "@coridawn/services/ai";
import { writeGate } from "@/lib/tenant-gate";

export type ReportActionOutcome =
  | {
      ok: true;
      id: string;
      token?: string;
      expiresAt?: string;
      aiShareLinksEnabled?: boolean;
    }
  | { ok: false; error: string };

const store = createAiReportStore();
const templates = Object.keys(REPORT_TEMPLATES) as Exclude<
  ReportTemplate,
  "custom"
>[];

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** A question becomes insight blocks only if the rules map it to real tools. */
function blocksFromQuestion(
  question: string,
  today: string,
): ReportBlockInput[] | null {
  const match = matchQuestion(question, { today });
  const plans: ToolPlan[] = (match?.plans ?? []).filter(
    (plan) => plan.tool !== "draft_entry" && plan.tool !== "portfolio_summary",
  );
  if (plans.length === 0) return null;
  return [
    { kind: "heading", text: question.slice(0, 120) },
    ...plans.map((plan) => ({
      kind: "insight" as const,
      tool: plan.tool,
      input: plan.input,
    })),
    { kind: "takeaways", text: "" },
  ];
}

export async function createAiReportAction(input: {
  name: string;
  template: string;
  question?: string;
  periodFrom: string;
  periodTo: string;
}): Promise<ReportActionOutcome> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  const name = input.name.trim().slice(0, 120);
  if (!name) return { ok: false, error: "Give the report a name." };
  if (!isIsoDate(input.periodFrom) || !isIsoDate(input.periodTo)) {
    return { ok: false, error: "Choose a valid period." };
  }
  if (input.periodFrom > input.periodTo) {
    return { ok: false, error: "The period starts after it ends." };
  }

  let template: ReportTemplate = "custom";
  let blocks: ReportBlockInput[] | undefined;
  const question = input.question?.trim().slice(0, 300);

  if (question) {
    const built = blocksFromQuestion(question, gate.scope.period.to);
    if (!built) {
      return {
        ok: false,
        error:
          "I can only answer from your books. Try asking about sales, who owes you, or stock.",
      };
    }
    blocks = built;
  } else if (
    templates.includes(input.template as Exclude<ReportTemplate, "custom">)
  ) {
    template = input.template as Exclude<ReportTemplate, "custom">;
  } else {
    return { ok: false, error: "Choose a template for the report." };
  }

  try {
    const created = await store.create(gate.scope, {
      name,
      template,
      periodFrom: input.periodFrom,
      periodTo: input.periodTo,
      ...(blocks ? { blocks } : {}),
    });
    revalidatePath("/reports/ai");
    return { ok: true, id: created.id };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "The report could not be created.",
    };
  }
}

export async function refreshAiReportAction(
  reportId: string,
): Promise<ReportActionOutcome> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    const report = await store.refresh(gate.scope, reportId);
    if (!report) return { ok: false, error: "That report is not available." };
    revalidatePath(`/reports/ai/${reportId}`);
    return { ok: true, id: reportId };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "The report could not be refreshed.",
    };
  }
}

export async function shareAiReportAction(
  reportId: string,
  ttlDays?: number,
): Promise<ReportActionOutcome> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    const shared = await store.share(gate.scope, reportId, {
      ...(typeof ttlDays === "number" ? { ttlDays } : {}),
    });
    if (!shared) return { ok: false, error: "That report is not available." };
    revalidatePath(`/reports/ai/${reportId}`);
    revalidatePath("/reports/ai");
    return {
      ok: true,
      id: reportId,
      token: shared.token,
      expiresAt: shared.expiresAt,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "The link could not be created.",
    };
  }
}

export async function revokeAiReportShareAction(
  reportId: string,
): Promise<ReportActionOutcome> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    const revoked = await store.revokeShare(gate.scope, reportId);
    if (!revoked) return { ok: false, error: "That report is not available." };
    revalidatePath(`/reports/ai/${reportId}`);
    revalidatePath("/reports/ai");
    return { ok: true, id: reportId };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "The share link could not be revoked.",
    };
  }
}

export async function setAiSharePolicyAction(
  enabled: boolean,
): Promise<ReportActionOutcome> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  if (gate.tenant.role !== "owner" && gate.tenant.role !== "admin") {
    return {
      ok: false,
      error: "Only owners or admins can change company sharing policy.",
    };
  }
  try {
    const updated = await store.setSharePolicy(gate.scope, enabled);
    revalidatePath("/reports/ai");
    return {
      ok: true,
      id: gate.scope.companyId,
      aiShareLinksEnabled: updated.aiShareLinksEnabled,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Sharing policy could not be updated.",
    };
  }
}

export async function deleteAiReportAction(
  reportId: string,
): Promise<ReportActionOutcome> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    await store.remove(gate.scope, reportId);
    revalidatePath("/reports/ai");
    return { ok: true, id: reportId };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "The report could not be deleted.",
    };
  }
}
