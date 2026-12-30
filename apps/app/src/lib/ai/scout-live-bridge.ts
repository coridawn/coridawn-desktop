"use client";

/**
 * Bidirectional realtime bridge connecting Coridawn Scout (Gemini Live Voice Call
 * & Text Chat) directly to active production editors and voice preferences.
 */

export type ScoutWorkspaceCommand =
  | {
      type: "navigate";
      href: string;
      entityType?: string;
      openMode?: "page" | "draft";
    }
  | {
      type: "patch_form_fields";
      entityType: string;
      patch: Record<string, unknown>;
      highlightFields?: string[];
    }
  | {
      type: "select_option";
      entityType: string;
      field: string;
      query: string;
      valueId?: string;
    }
  | {
      type: "add_line_item";
      entityType: string;
      line: Record<string, unknown>;
    }
  | {
      type: "set_voice_preference";
      key: "speechRate" | "voiceId" | "language" | "noiseElimination";
      value: string | number;
    }
  | {
      type: "open_document_studio";
      draftSpec: Record<string, unknown>;
    };

export interface StashedScoutDraft {
  id: string;
  entityType: string;
  fields: Record<string, unknown>;
  createdAt: number;
}

const EVENT_NAME = "coridawn:scout-command";
const STORAGE_PREFIX = "coridawn_scout_draft_";
const memoryDrafts = new Map<string, StashedScoutDraft>();
const listeners = new Set<(cmd: ScoutWorkspaceCommand) => void>();

export function emitScoutCommand(command: ScoutWorkspaceCommand): void {
  for (const fn of listeners) {
    try {
      fn(command);
    } catch {
      // Keep other subscribers running.
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<ScoutWorkspaceCommand>(EVENT_NAME, { detail: command }),
    );
  }
}

export function subscribeScoutCommands(
  handler: (command: ScoutWorkspaceCommand) => void,
): () => void {
  listeners.add(handler);
  const windowListener = (ev: Event) => {
    const custom = ev as CustomEvent<ScoutWorkspaceCommand>;
    if (custom.detail) {
      handler(custom.detail);
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener(EVENT_NAME, windowListener);
  }
  return () => {
    listeners.delete(handler);
    if (typeof window !== "undefined") {
      window.removeEventListener(EVENT_NAME, windowListener);
    }
  };
}

export function stashScoutDraft(params: {
  id?: string;
  entityType: string;
  fields: Record<string, unknown>;
}): StashedScoutDraft {
  const id =
    params.id?.trim() ||
    `sd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const entry: StashedScoutDraft = {
    id,
    entityType: params.entityType,
    fields: { ...params.fields },
    createdAt: Date.now(),
  };
  memoryDrafts.set(id, entry);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(STORAGE_PREFIX + id, JSON.stringify(entry));
    } catch {
      // Fallback to in-memory map only.
    }
  }
  return entry;
}

export function getScoutDraft(
  id: string | null | undefined,
): StashedScoutDraft | null {
  if (!id) return null;
  const mem = memoryDrafts.get(id);
  if (mem) return mem;
  if (typeof window !== "undefined") {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_PREFIX + id);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StashedScoutDraft;
      if (parsed && typeof parsed === "object" && parsed.fields) {
        memoryDrafts.set(id, parsed);
        return parsed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function patchScoutDraft(
  id: string,
  patch: Record<string, unknown>,
): StashedScoutDraft | null {
  const existing = getScoutDraft(id);
  if (!existing) return null;
  const updated: StashedScoutDraft = {
    ...existing,
    fields: { ...existing.fields, ...patch },
  };
  memoryDrafts.set(id, updated);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(
        STORAGE_PREFIX + id,
        JSON.stringify(updated),
      );
    } catch {
      // Ignore storage quota errors.
    }
  }
  return updated;
}

export function consumeScoutDraft(
  id: string | null | undefined,
): StashedScoutDraft | null {
  if (!id) return null;
  const entry = getScoutDraft(id);
  memoryDrafts.delete(id);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(STORAGE_PREFIX + id);
    } catch {
      // Ignore.
    }
  }
  return entry;
}

/**
 * Resolves the REAL production editor route for an AI-staged entity type.
 * Never opens a stripped-down toy overlay for full master/document records.
 */
export function resolveProductionDraftRoute(
  entityType: string,
  draftId: string,
  fields?: Record<string, unknown>,
): string | null {
  const encoded = encodeURIComponent(draftId);
  switch (entityType) {
    case "stock_item":
      return `/items/new?scoutDraft=${encoded}`;
    case "draft_invoice": {
      const kind = String(fields?.kind ?? "sale").toLowerCase();
      return kind === "purchase"
        ? `/purchases/bills/new?scoutDraft=${encoded}`
        : `/sales/invoices/new?scoutDraft=${encoded}`;
    }
    case "party": {
      const role = String(fields?.role ?? "customer").toLowerCase();
      return role === "supplier"
        ? `/purchases/suppliers?new=1&scoutDraft=${encoded}`
        : `/sales/customers?new=1&scoutDraft=${encoded}`;
    }
    case "document_type":
      return `/settings/document-types/new?scoutDraft=${encoded}`;
    default:
      return null;
  }
}
