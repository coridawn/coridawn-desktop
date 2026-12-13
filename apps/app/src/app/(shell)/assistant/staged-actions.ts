"use server";

import type { StagedWorkspaceEntityType } from "@coridawn/ai";
import {
  commitStagedWorkspaceProposal,
  type CommitStagedChangeResult,
} from "@/lib/ai/commit-staged-change";

export type { CommitStagedChangeResult };

export async function commitStagedWorkspaceChangeAction(input: {
  entityType: StagedWorkspaceEntityType;
  fields: Record<string, unknown>;
}): Promise<
  | { ok: true; data: CommitStagedChangeResult }
  | { ok: false; error: string }
> {
  return commitStagedWorkspaceProposal(input);
}
