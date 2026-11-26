export type CopilotTodoStatus =
  | "pending"
  | "in_progress"
  | "done"
  | "blocked";

export interface CopilotTodoSubtask {
  id: string;
  label: string;
  status: CopilotTodoStatus;
}

export interface CopilotTodoItem {
  id: string;
  label: string;
  status: CopilotTodoStatus;
  subagent?: string;
  subtasks?: CopilotTodoSubtask[];
}

export interface CopilotTodoPlanPayload {
  kind: "todo_plan";
  title: string;
  items: CopilotTodoItem[];
}

export interface CopilotClarificationOption {
  id?: string;
  label: string;
  promptValue: string;
  description?: string;
}

export interface CopilotClarificationPayload {
  kind: "clarifying_question";
  question: string;
  contextHint?: string;
  options: CopilotClarificationOption[];
  allowCustomInput?: boolean;
  dismissible?: boolean;
}

export type StagedWorkspaceEntityType =
  | "stock_item"
  | "stock_group"
  | "party"
  | "draft_invoice";

export type StagedWorkspaceChangeStatus =
  | "ready"
  | "in_review"
  | "saved"
  | "discarded";

export interface StagedWorkspaceChange {
  kind: "staged_workspace_change";
  stagedId: string;
  entityType: StagedWorkspaceEntityType;
  label: string;
  summary: string;
  routeHint: string;
  status: StagedWorkspaceChangeStatus;
  fields: Record<string, unknown>;
  savedEntityId?: string;
  savedHref?: string;
}

export interface CopilotWorkspaceSnapshot {
  fyLabel?: string | null;
  stateCode?: string | null;
  userRole?: string | null;
  counts: {
    parties: number;
    items: number;
    stockGroups: number;
    vouchers: number;
  };
}

export interface AuthorizedCompanySummary {
  id: string;
  name: string;
  role: string;
  gstin?: string | null;
}

export interface CopilotSourceAttribution {
  id: string;
  title: string;
  heading: string;
  route: string;
  companyName?: string;
}
