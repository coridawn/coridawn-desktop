import { z } from "zod";

export type ConnectorKind =
  | "tally_prime"
  | "whatsapp_cloud"
  | "meta_commerce"
  | "slack"
  | "teams"
  | "telegram"
  | "google_workspace"
  | "microsoft_365"
  | "shopify"
  | "ondc"
  | "webhook_outbound";

export type ConnectorDirection = "pull" | "push" | "bidirectional";

export type ConnectorStatus =
  | "connected"
  | "disconnected"
  | "degraded"
  | "requires_auth";

export const decimalStringSchema = z
  .string()
  .regex(/^-?\d+(?:\.\d{1,4})?$/, "Expected decimal string");

/**
 * Draft-only envelope produced by external connectors and AI intake pipelines.
 * Never auto-posts to accounting ledgers; staged for review in `ai_staged_changes`.
 */
export interface StagedDraftEnvelope<TPayload = Record<string, unknown>> {
  sourceConnector: ConnectorKind;
  externalEventId: string;
  companyId?: string;
  entityHint:
    | "purchase_invoice"
    | "sales_invoice"
    | "receipt"
    | "payment"
    | "ledger_query"
    | "stock_query"
    | "voice_draft"
    | "unknown";
  idempotencyKey: string;
  requiresApproval: true;
  receivedAt: string;
  payload: TPayload;
  warnings: string[];
}

export interface ConnectorHealth {
  kind: ConnectorKind;
  status: ConnectorStatus;
  latencyMs?: number;
  lastCheckedAt: string;
  detail?: string;
}
