import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  parseSafeDecimal,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { isCogsVoucherLine } from "./classification";
import { getUserAllowedCentreScope, type Tx } from "./masters";
import {
  getCpcSchemaCapsInTx,
  type CpcSchemaCapabilities,
} from "./schema-compat";

ensureMoneyDecimalConfig();

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export const CAUSAL_EVENT_SEQ = {
  VOUCHER_DRAFT_CREATED: 10,
  PO_CREATED: 20,
  GRN_RECEIVED: 30,
  VOUCHER_POSTED: 40,
  INVENTORY_RECLASS_POSTED: 50,
  COGS_AUTO_POSTED: 60,
  BUDGET_THRESHOLD_TRIGGERED: 70,
  VOUCHER_AMENDED: 80,
  VOUCHER_REVERSED: 85,
  RECLASSIFICATION_POSTED: 90,
  ALLOCATION_CYCLE_EXECUTED: 100,
  ALLOCATION_CYCLE_REVERSED: 105,
  INTERNAL_ORDER_SETTLED: 110,
  INTERNAL_ORDER_SETTLEMENT_REVERSED: 115,
  MASTER_CREATED: 120,
  MASTER_UPDATED: 122,
  HIERARCHY_MOVED: 124,
  VALIDITY_CHANGED: 126,
  LOCK_UPDATED: 128,
  LIFECYCLE_CHANGED: 129,
  RULE_CREATED_OR_PROMOTED: 130,
  AI_SUGGESTION_ACCEPTED: 140,
} as const;

export type CausalEventType = keyof typeof CAUSAL_EVENT_SEQ;

export type CpcTimelineCategory =
  "transaction" | "allocation" | "governance" | "budget" | "intelligence";

export type CpcTimelineActorType = "user" | "system" | "ai";

export interface CpcTimelineLink {
  kind: string;
  label: string;
  href?: string;
}

export interface CpcTimelineEventDto {
  id: string;
  correlationId: string;
  causalSeq: number;
  eventType: string;
  category: CpcTimelineCategory;
  eventAt: string;
  eventDate: string | null;
  voucherId: string | null;
  voucherNumber: string | null;
  voucherType: string | null;
  costCentreId: string | null;
  costCentreName: string | null;
  profitCentreId: string | null;
  profitCentreName: string | null;
  title: string;
  summary: string;
  badgeLabel: string;
  pnlImpactStatus: string | null;
  linkLabel: string;
  links: CpcTimelineLink[];
  diffSummary?: string | null;
  actorName: string;
  actorType: CpcTimelineActorType;
  amountFormatted?: string | null;
}

export interface RecordCpcTimelineEventInput {
  correlationId: string;
  eventType: keyof typeof CAUSAL_EVENT_SEQ | string;
  causalSeq?: number;
  category: CpcTimelineCategory;
  eventAt?: Date | string;
  eventDate?: string | null;
  voucherId?: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  summary: string;
  pnlImpactStatus?: string | null;
  entityRefs?: Record<string, unknown>;
  diff?: Record<string, unknown>;
  actorType?: CpcTimelineActorType;
}

interface LookupMaps {
  costCentres: Map<string, { name: string; code: string | null }>;
  profitCentres: Map<string, { name: string; code: string | null }>;
  users: Map<string, string>;
  accounts: Map<string, string>;
  accountGroups: Map<string, string>;
  cycles: Map<string, string>;
  budgets: Map<string, string>;
  internalOrders: Map<string, string>;
  entityNames: Map<string, string>;
}

const UUID_GLOBAL_RE =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

const UUID_EXACT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}

function toIsoTimestamp(val: Date | string | null | undefined): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string" && val.trim().length > 0) {
    const trimmed = val.trim();
    // PostgreSQL `timestamp` (without tz) serializes via `::text` as `YYYY-MM-DD HH:MM:SS[.us]`
    // in UTC inside container/DB without a trailing Z. Normalize bare SQL timestamps as UTC
    // so Node's Date.parse never applies local OS timezone offset (e.g. +05:30).
    const bareSqlMatch =
      /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(trimmed);
    const normalized = bareSqlMatch ? `${trimmed.replace(" ", "T")}Z` : trimmed;
    const parsed = Date.parse(normalized);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
    return trimmed;
  }
  return new Date().toISOString();
}

function toDateOnly(
  val: Date | string | null | undefined,
  fallbackIso?: string,
): string | null {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === "string" && val.trim().length >= 10) {
    return val.trim().slice(0, 10);
  }
  return fallbackIso ? fallbackIso.slice(0, 10) : null;
}

function formatInrFromDecimalValue(
  val: string | number | null | undefined,
): string | null {
  if (val === null || val === undefined || val === "") return null;
  const dec = parseSafeDecimal(val);
  const neg = dec.isNegative();
  const absStr = formatMoney(dec.abs());
  const [intPart = "0", decPart = "00"] = absStr.split(".");
  if (intPart.length <= 3) {
    return `${neg ? "-" : ""}₹${intPart}.${decPart}`;
  }
  const lastThree = intPart.slice(-3);
  const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}₹${rest},${lastThree}.${decPart}`;
}

function formatInrFromPaise(
  paise: number | string | null | undefined,
): string | null {
  if (paise === null || paise === undefined || paise === "") return null;
  ensureMoneyDecimalConfig();
  const dec = D(toInt(paise)).div(100);
  const neg = dec.isNegative();
  const absStr = formatMoney(dec.abs());
  const [intPart = "0", decPart = "00"] = absStr.split(".");
  if (intPart.length <= 3) {
    return `${neg ? "-" : ""}₹${intPart}.${decPart}`;
  }
  const lastThree = intPart.slice(-3);
  const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}₹${rest},${lastThree}.${decPart}`;
}

function sanitizeHumanText(
  raw: string | null | undefined,
  entityNames: Map<string, string>,
  fallback = "Record",
): string {
  if (!raw) return "";
  return raw.replace(UUID_GLOBAL_RE, (match) => {
    const resolved = entityNames.get(match.toLowerCase());
    return resolved && !UUID_EXACT_RE.test(resolved) ? resolved : fallback;
  });
}

function sanitizeOptionalHumanText(
  raw: string | null | undefined,
  entityNames: Map<string, string>,
  fallback = "Record",
): string | null {
  if (!raw || raw.trim().length === 0) return null;
  const cleaned = sanitizeHumanText(raw.trim(), entityNames, fallback);
  return cleaned.length > 0 ? cleaned : null;
}

function resolveActorName(
  actorId: string | null | undefined,
  actorType: CpcTimelineActorType,
  users: Map<string, string>,
  entityNames: Map<string, string>,
): string {
  if (actorType === "ai") return "Coridawn AI";
  if (actorType === "system") return "System Engine";
  if (!actorId || actorId.trim().length === 0) return "Team Member";
  const trimmed = actorId.trim();
  if (trimmed.toLowerCase() === "system") return "System Engine";
  const fromMap = users.get(trimmed) ?? users.get(trimmed.toLowerCase());
  if (fromMap && !UUID_EXACT_RE.test(fromMap)) return fromMap;
  if (UUID_EXACT_RE.test(trimmed)) return "Team Member";
  return sanitizeHumanText(trimmed, entityNames, "Team Member");
}

function getCausalSeqForType(
  eventType: string,
  explicitSeq?: number | null,
): number {
  if (typeof explicitSeq === "number" && Number.isFinite(explicitSeq)) {
    return explicitSeq;
  }
  const known = CAUSAL_EVENT_SEQ[eventType as CausalEventType];
  return known ?? 100;
}

function normalizeCategory(
  raw: string | null | undefined,
  eventType: string,
): CpcTimelineCategory {
  if (
    raw === "transaction" ||
    raw === "allocation" ||
    raw === "governance" ||
    raw === "budget" ||
    raw === "intelligence"
  ) {
    return raw;
  }
  if (
    eventType.startsWith("ALLOCATION_") ||
    eventType.startsWith("RECLASSIFICATION_") ||
    eventType.startsWith("INTERNAL_ORDER_")
  ) {
    return "allocation";
  }
  if (
    eventType.startsWith("MASTER_") ||
    eventType === "HIERARCHY_MOVED" ||
    eventType === "VALIDITY_CHANGED" ||
    eventType === "LOCK_UPDATED" ||
    eventType === "LIFECYCLE_CHANGED"
  ) {
    return "governance";
  }
  if (eventType.startsWith("BUDGET_")) return "budget";
  if (
    eventType === "RULE_CREATED_OR_PROMOTED" ||
    eventType === "AI_SUGGESTION_ACCEPTED"
  ) {
    return "intelligence";
  }
  return "transaction";
}

const EVENT_METADATA: Record<string, { title: string; badgeLabel: string }> = {
  VOUCHER_DRAFT_CREATED: {
    title: "Draft Voucher Created",
    badgeLabel: "Draft",
  },
  PO_CREATED: {
    title: "Purchase Order Raised",
    badgeLabel: "Purchase Order",
  },
  GRN_RECEIVED: {
    title: "Goods Receipt Posted",
    badgeLabel: "GRN Received",
  },
  VOUCHER_POSTED: {
    title: "Voucher Posted",
    badgeLabel: "Posted",
  },
  INVENTORY_RECLASS_POSTED: {
    title: "Perpetual Inventory Reclass",
    badgeLabel: "Excluded from P&L",
  },
  COGS_AUTO_POSTED: {
    title: "COGS Auto-Posted",
    badgeLabel: "COGS",
  },
  BUDGET_THRESHOLD_TRIGGERED: {
    title: "Budget Threshold Triggered",
    badgeLabel: "Budget Alert",
  },
  VOUCHER_AMENDED: {
    title: "Voucher Amended",
    badgeLabel: "Amended",
  },
  VOUCHER_REVERSED: {
    title: "Voucher Reversed",
    badgeLabel: "Reversed",
  },
  RECLASSIFICATION_POSTED: {
    title: "Centre Reclassification",
    badgeLabel: "Reclassified",
  },
  ALLOCATION_CYCLE_EXECUTED: {
    title: "Allocation Cycle Executed",
    badgeLabel: "Allocation Run",
  },
  ALLOCATION_CYCLE_REVERSED: {
    title: "Allocation Cycle Reversed",
    badgeLabel: "Allocation Reversed",
  },
  INTERNAL_ORDER_SETTLED: {
    title: "Internal Order Settled",
    badgeLabel: "Order Settled",
  },
  INTERNAL_ORDER_SETTLEMENT_REVERSED: {
    title: "Internal Order Settlement Reversed",
    badgeLabel: "Settlement Reversed",
  },
  MASTER_CREATED: {
    title: "Centre Created",
    badgeLabel: "Master Created",
  },
  MASTER_UPDATED: {
    title: "Centre Updated",
    badgeLabel: "Master Updated",
  },
  HIERARCHY_MOVED: {
    title: "Hierarchy Reparented",
    badgeLabel: "Hierarchy",
  },
  VALIDITY_CHANGED: {
    title: "Validity Window Updated",
    badgeLabel: "Validity",
  },
  LOCK_UPDATED: {
    title: "Posting Locks Updated",
    badgeLabel: "Lock Control",
  },
  LIFECYCLE_CHANGED: {
    title: "Lifecycle State Changed",
    badgeLabel: "Lifecycle",
  },
  RULE_CREATED_OR_PROMOTED: {
    title: "Derivation Rule Promoted",
    badgeLabel: "Rule Promoted",
  },
  AI_SUGGESTION_ACCEPTED: {
    title: "AI Suggestion Accepted",
    badgeLabel: "AI Applied",
  },
};

function getTitleAndBadge(eventType: string): {
  title: string;
  badgeLabel: string;
} {
  const known = EVENT_METADATA[eventType];
  if (known) return known;
  const formatted = eventType
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  return {
    title: formatted || "Controlling Event",
    badgeLabel: formatted || "Event",
  };
}

function formatFieldLabel(fieldName: string): string {
  const map: Record<string, string> = {
    lifecycle_state: "Lifecycle State",
    parent_id: "Parent Centre",
    owner_user_id: "Responsible Owner",
    valid_from: "Valid From",
    valid_to: "Valid To",
    lock_actual_primary_costs: "Lock Primary Costs",
    lock_actual_secondary_allocations: "Lock Secondary Allocations",
    lock_actual_revenues: "Lock Revenues",
    lock_plan_budgets: "Lock Plan/Budgets",
    lock_po_commitments: "Lock PO Commitments",
    branch_scope: "Branch Scope",
    status: "Status",
  };
  return (
    map[fieldName] ??
    fieldName
      .split("_")
      .filter(Boolean)
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(" ")
  );
}

function formatHumanValue(
  raw: unknown,
  lookups: LookupMaps,
  fieldHint?: string,
): string {
  if (raw === null || raw === undefined || raw === "") return "Unassigned";
  const str = String(raw).trim();
  if (fieldHint === "owner_user_id") {
    return (
      lookups.users.get(str) ??
      lookups.users.get(str.toLowerCase()) ??
      (UUID_EXACT_RE.test(str) ? "Team Member" : str)
    );
  }
  if (UUID_EXACT_RE.test(str)) {
    return lookups.entityNames.get(str.toLowerCase()) ?? "Assigned";
  }
  return sanitizeHumanText(str, lookups.entityNames, "Record");
}

function formatDiffSummary(
  diff: Record<string, unknown> | null | undefined,
  lookups: LookupMaps,
): string | null {
  if (!diff || typeof diff !== "object") return null;
  const entries = Object.entries(diff);
  if (entries.length === 0) return null;

  const fieldName =
    typeof diff.field === "string"
      ? diff.field
      : typeof diff.fieldName === "string"
        ? diff.fieldName
        : null;
  if (fieldName && ("oldValue" in diff || "newValue" in diff)) {
    const oldTxt = formatHumanValue(diff.oldValue, lookups, fieldName);
    const newTxt = formatHumanValue(diff.newValue, lookups, fieldName);
    return `${formatFieldLabel(fieldName)}: ${oldTxt} → ${newTxt}`;
  }

  const parts: string[] = [];
  for (const [k, v] of entries.slice(0, 4)) {
    if (v && typeof v === "object" && "from" in v && "to" in v) {
      const pair = v as { from?: unknown; to?: unknown };
      parts.push(
        `${formatFieldLabel(k)}: ${formatHumanValue(pair.from, lookups, k)} → ${formatHumanValue(pair.to, lookups, k)}`,
      );
    } else if (v !== undefined) {
      parts.push(`${formatFieldLabel(k)}: ${formatHumanValue(v, lookups, k)}`);
    }
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

async function loadLookupMapsInTx(
  tx: Tx,
  companyId: string,
  caps: CpcSchemaCapabilities,
): Promise<LookupMaps> {
  const [
    ccRows,
    pcRows,
    userRows,
    accRows,
    grpRows,
    cycleRows,
    budgetRows,
    ioRows,
  ] = await Promise.all([
    tx.execute<{ id: string; name: string; code: string | null }>(sql`
        SELECT id::text, name, code FROM cost_centre WHERE company_id = ${companyId}::uuid
      `),
    tx.execute<{ id: string; name: string; code: string | null }>(sql`
        SELECT id::text, name, code FROM profit_centre WHERE company_id = ${companyId}::uuid
      `),
    tx.execute<{ id: string; name: string | null; email: string }>(sql`
        SELECT u.id, u.name, u.email
        FROM "user" u
        WHERE u.id IN (
          SELECT m.user_id FROM membership m WHERE m.company_id = ${companyId}::uuid
          UNION
          SELECT c.owner_user_id FROM company c WHERE c.id = ${companyId}::uuid
        )
      `),
    tx.execute<{ id: string; name: string }>(sql`
        SELECT id::text, name FROM account WHERE company_id = ${companyId}::uuid
      `),
    tx.execute<{ id: string; name: string }>(sql`
        SELECT id::text, name FROM account_group WHERE company_id = ${companyId}::uuid
      `),
    tx.execute<{ id: string; name: string }>(sql`
        SELECT id::text, name FROM allocation_cycle WHERE company_id = ${companyId}::uuid
      `),
    tx.execute<{ id: string; name: string }>(sql`
        SELECT id::text, name FROM budget WHERE company_id = ${companyId}::uuid
      `),
    caps.hasInternalOrderTable
      ? tx.execute<{ id: string; code: string; name: string }>(sql`
            SELECT id::text, code, name FROM cpc_internal_order WHERE company_id = ${companyId}::uuid
          `)
      : Promise.resolve(
          [] as Array<{ id: string; code: string; name: string }>,
        ),
  ]);

  const costCentres = new Map<string, { name: string; code: string | null }>();
  const profitCentres = new Map<
    string,
    { name: string; code: string | null }
  >();
  const users = new Map<string, string>();
  const accounts = new Map<string, string>();
  const accountGroups = new Map<string, string>();
  const cycles = new Map<string, string>();
  const budgets = new Map<string, string>();
  const internalOrders = new Map<string, string>();
  const entityNames = new Map<string, string>();

  for (const r of ccRows) {
    costCentres.set(r.id, { name: r.name, code: r.code });
    entityNames.set(r.id.toLowerCase(), r.name);
  }
  for (const r of pcRows) {
    profitCentres.set(r.id, { name: r.name, code: r.code });
    entityNames.set(r.id.toLowerCase(), r.name);
  }
  for (const r of userRows) {
    const label = (r.name && r.name.trim()) || r.email || "Team Member";
    users.set(r.id, label);
    users.set(r.id.toLowerCase(), label);
    entityNames.set(r.id.toLowerCase(), label);
  }
  for (const r of accRows) {
    accounts.set(r.id, r.name);
    entityNames.set(r.id.toLowerCase(), r.name);
  }
  for (const r of grpRows) {
    accountGroups.set(r.id, r.name);
    entityNames.set(r.id.toLowerCase(), r.name);
  }
  for (const r of cycleRows) {
    cycles.set(r.id, r.name);
    entityNames.set(r.id.toLowerCase(), r.name);
  }
  for (const r of budgetRows) {
    budgets.set(r.id, r.name);
    entityNames.set(r.id.toLowerCase(), r.name);
  }
  for (const r of ioRows) {
    const label = `${r.code} (${r.name})`;
    internalOrders.set(r.id, label);
    entityNames.set(r.id.toLowerCase(), label);
  }

  return {
    costCentres,
    profitCentres,
    users,
    accounts,
    accountGroups,
    cycles,
    budgets,
    internalOrders,
    entityNames,
  };
}

function finalizeEventDto(
  draft: CpcTimelineEventDto,
  lookups: LookupMaps,
): CpcTimelineEventDto {
  const sanitizedLinks = draft.links.map((lk) => ({
    kind: lk.kind,
    label: sanitizeHumanText(lk.label, lookups.entityNames, "View"),
    ...(lk.href ? { href: lk.href } : {}),
  }));
  const fallbackLinkLabel =
    sanitizedLinks[0]?.label ??
    draft.voucherNumber ??
    draft.costCentreName ??
    draft.profitCentreName ??
    draft.badgeLabel;

  return {
    ...draft,
    title: sanitizeHumanText(
      draft.title,
      lookups.entityNames,
      "Controlling Event",
    ),
    summary: sanitizeHumanText(draft.summary, lookups.entityNames, "Record"),
    badgeLabel: sanitizeHumanText(
      draft.badgeLabel,
      lookups.entityNames,
      "Event",
    ),
    linkLabel: sanitizeHumanText(
      draft.linkLabel || fallbackLinkLabel,
      lookups.entityNames,
      "Record",
    ),
    links: sanitizedLinks,
    diffSummary: sanitizeOptionalHumanText(
      draft.diffSummary,
      lookups.entityNames,
      "Record",
    ),
    actorName: sanitizeHumanText(
      draft.actorName || "Team Member",
      lookups.entityNames,
      "Team Member",
    ),
  };
}

function compareTimelineEvents(
  a: CpcTimelineEventDto,
  b: CpcTimelineEventDto,
  order: "newest" | "causal",
): number {
  const dateA = a.eventDate ?? a.eventAt.slice(0, 10);
  const dateB = b.eventDate ?? b.eventAt.slice(0, 10);

  if (order === "causal") {
    if (dateA !== dateB) return dateA < dateB ? -1 : 1;
    const msA = Date.parse(a.eventAt);
    const msB = Date.parse(b.eventAt);
    if (
      !Number.isNaN(msA) &&
      !Number.isNaN(msB) &&
      Math.abs(msA - msB) > 5000
    ) {
      return msA - msB;
    }
    if (a.causalSeq !== b.causalSeq) return a.causalSeq - b.causalSeq;
    if (!Number.isNaN(msA) && !Number.isNaN(msB) && msA !== msB) {
      return msA - msB;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  if (dateA !== dateB) return dateA > dateB ? -1 : 1;
  const msA = Date.parse(a.eventAt);
  const msB = Date.parse(b.eventAt);
  if (!Number.isNaN(msA) && !Number.isNaN(msB) && msA !== msB) {
    return msB - msA;
  }
  if (a.causalSeq !== b.causalSeq) return b.causalSeq - a.causalSeq;
  return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;
}

function voucherTypeDisplay(voucherType: string | null | undefined): string {
  switch (voucherType) {
    case "sales":
      return "Sales Invoice";
    case "purchase":
      return "Purchase Bill";
    case "payment":
      return "Payment";
    case "receipt":
      return "Receipt";
    case "journal":
      return "Journal";
    case "contra":
      return "Contra";
    case "credit_note":
      return "Credit Note";
    case "debit_note":
      return "Debit Note";
    default:
      return voucherType
        ? voucherType
            .split("_")
            .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
            .join(" ")
        : "Voucher";
  }
}

function buildDedupeKey(ev: CpcTimelineEventDto): string {
  const dateKey = ev.eventDate ?? ev.eventAt.slice(0, 10);
  if (ev.eventType === "RECLASSIFICATION_POSTED") {
    return `${ev.eventType}:${ev.voucherId ?? ""}:${ev.costCentreId ?? ""}:${ev.profitCentreId ?? ""}:${dateKey}`;
  }
  if (
    ev.eventType === "ALLOCATION_CYCLE_EXECUTED" ||
    ev.eventType === "ALLOCATION_CYCLE_REVERSED"
  ) {
    return `${ev.eventType}:${ev.linkLabel}:${ev.costCentreId ?? ""}:${dateKey}`;
  }
  if (ev.eventType === "RULE_CREATED_OR_PROMOTED") {
    return `${ev.eventType}:${ev.linkLabel}:${dateKey}`;
  }
  if (ev.eventType === "PO_CREATED" || ev.eventType === "GRN_RECEIVED") {
    return `${ev.eventType}:${ev.linkLabel}:${dateKey}`;
  }
  if (ev.voucherId) {
    return `${ev.eventType}:${ev.voucherId}:${ev.costCentreId ?? ""}:${ev.profitCentreId ?? ""}`;
  }
  if (ev.category === "governance") {
    return `${ev.eventType}:${ev.costCentreId ?? ev.profitCentreId ?? ""}:${ev.diffSummary ?? ev.summary}:${dateKey}`;
  }
  return `${ev.eventType}:${ev.costCentreId ?? ""}:${ev.profitCentreId ?? ""}:${ev.linkLabel}:${dateKey}`;
}

function mergeAndDeduplicateEvents(
  persistedEvents: CpcTimelineEventDto[],
  synthesizedEvents: CpcTimelineEventDto[],
  lookups: LookupMaps,
): CpcTimelineEventDto[] {
  const byKey = new Map<string, CpcTimelineEventDto>();

  // Persisted cpc_timeline_event rows take precedence for summary/correlationId,
  // while synthesized rows enrich any missing labels or fill historical gaps.
  for (const raw of persistedEvents) {
    const dto = finalizeEventDto(raw, lookups);
    byKey.set(buildDedupeKey(dto), dto);
  }
  for (const raw of synthesizedEvents) {
    const dto = finalizeEventDto(raw, lookups);
    const key = buildDedupeKey(dto);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, dto);
    } else {
      // Enrich missing metadata on persisted rows from synthesized context
      byKey.set(key, {
        ...existing,
        voucherNumber: existing.voucherNumber ?? dto.voucherNumber,
        voucherType: existing.voucherType ?? dto.voucherType,
        costCentreName: existing.costCentreName ?? dto.costCentreName,
        profitCentreName: existing.profitCentreName ?? dto.profitCentreName,
        amountFormatted: existing.amountFormatted ?? dto.amountFormatted,
        links: existing.links.length > 0 ? existing.links : dto.links,
        linkLabel: existing.linkLabel || dto.linkLabel,
        pnlImpactStatus: existing.pnlImpactStatus ?? dto.pnlImpactStatus,
      });
    }
  }
  return Array.from(byKey.values());
}

/**
 * Records a canonical causal timeline event into `cpc_timeline_event`.
 * Pre-migration safe: returns `null` when `cpc_timeline_event` does not exist yet.
 */
export async function recordCpcTimelineEventInTx(
  tx: Tx,
  scope: { companyId: string; userId?: string | null },
  input: RecordCpcTimelineEventInput,
): Promise<{ id: string } | null> {
  const caps = await getCpcSchemaCapsInTx(tx);
  if (!caps.hasTimelineEventTable) {
    return null;
  }

  const causalSeq = getCausalSeqForType(input.eventType, input.causalSeq);
  const eventAtIso = toIsoTimestamp(input.eventAt);
  const eventDate = toDateOnly(input.eventDate, eventAtIso);
  const actorType: CpcTimelineActorType = input.actorType ?? "user";
  const actorId = scope.userId ?? null;

  const [row] = await tx.execute<{ id: string }>(sql`
    INSERT INTO cpc_timeline_event (
      company_id,
      correlation_id,
      causal_seq,
      event_type,
      category,
      event_at,
      event_date,
      voucher_id,
      cost_centre_id,
      profit_centre_id,
      summary,
      pnl_impact_status,
      entity_refs_json,
      diff_json,
      actor_id,
      actor_type
    ) VALUES (
      ${scope.companyId}::uuid,
      ${input.correlationId},
      ${causalSeq},
      ${input.eventType},
      ${input.category},
      ${eventAtIso}::timestamptz AT TIME ZONE 'UTC',
      ${eventDate ? sql`${eventDate}::date` : sql`NULL`},
      ${input.voucherId ? sql`${input.voucherId}::uuid` : sql`NULL`},
      ${input.costCentreId ? sql`${input.costCentreId}::uuid` : sql`NULL`},
      ${input.profitCentreId ? sql`${input.profitCentreId}::uuid` : sql`NULL`},
      ${input.summary},
      ${input.pnlImpactStatus ?? null},
      ${JSON.stringify(input.entityRefs ?? {})}::jsonb,
      ${JSON.stringify(input.diff ?? {})}::jsonb,
      ${actorId},
      ${actorType}
    )
    RETURNING id::text AS id
  `);

  return row ? { id: row.id } : null;
}

type PersistedTimelineRow = {
  id: string;
  correlation_id: string;
  causal_seq: number;
  event_type: string;
  category: string;
  event_at: string;
  event_date: string | null;
  voucher_id: string | null;
  voucher_number: string | null;
  voucher_type: string | null;
  voucher_total_amount: string | null;
  cost_centre_id: string | null;
  profit_centre_id: string | null;
  summary: string;
  pnl_impact_status: string | null;
  entity_refs_json: Record<string, unknown> | null;
  diff_json: Record<string, unknown> | null;
  actor_id: string | null;
  actor_type: string;
};

function mapPersistedRowToDto(
  r: PersistedTimelineRow,
  lookups: LookupMaps,
): CpcTimelineEventDto {
  const actorType = (
    r.actor_type === "system" || r.actor_type === "ai" ? r.actor_type : "user"
  ) as CpcTimelineActorType;
  const meta = getTitleAndBadge(r.event_type);
  const ccName = r.cost_centre_id
    ? (lookups.costCentres.get(r.cost_centre_id)?.name ?? null)
    : null;
  const pcName = r.profit_centre_id
    ? (lookups.profitCentres.get(r.profit_centre_id)?.name ?? null)
    : null;

  const refs = r.entity_refs_json ?? {};
  const links: CpcTimelineLink[] = [];

  if (r.voucher_id && r.voucher_number) {
    links.push({
      kind: "voucher",
      label: r.voucher_number,
      href: `/vouchers/${r.voucher_id}`,
    });
  }
  if (typeof refs.poNumber === "string" && refs.poNumber) {
    links.push({
      kind: "purchase_order",
      label: refs.poNumber,
      href:
        typeof refs.poId === "string"
          ? `/purchases/orders/${refs.poId}`
          : undefined,
    });
  }
  if (typeof refs.grnNumber === "string" && refs.grnNumber) {
    links.push({
      kind: "grn",
      label: refs.grnNumber,
      href:
        typeof refs.grnId === "string"
          ? `/purchases/grn/${refs.grnId}`
          : undefined,
    });
  }
  if (r.cost_centre_id && ccName) {
    links.push({
      kind: "cost_centre",
      label: ccName,
      href: "/accounting/cost-centres",
    });
  }
  if (r.profit_centre_id && pcName) {
    links.push({
      kind: "profit_centre",
      label: pcName,
      href: "/accounting/profit-centres",
    });
  }

  let amountFormatted: string | null = null;
  if (
    typeof refs.amountPaise === "number" ||
    typeof refs.amountPaise === "string"
  ) {
    amountFormatted = formatInrFromPaise(refs.amountPaise);
  } else if (typeof refs.amount === "string" && refs.amount.trim().length > 0) {
    amountFormatted = formatInrFromDecimalValue(refs.amount);
  } else if (r.voucher_total_amount) {
    amountFormatted = formatInrFromDecimalValue(r.voucher_total_amount);
  }

  let badgeLabel = meta.badgeLabel;
  if (
    r.event_type === "COGS_AUTO_POSTED" &&
    typeof refs.parentVoucherNumber === "string" &&
    refs.parentVoucherNumber
  ) {
    badgeLabel = `Inherited CC/PC from ${refs.parentVoucherNumber}`;
  } else if (r.pnl_impact_status === "EXCLUDED_INVENTORY_RECLASS") {
    badgeLabel = "Excluded from P&L";
  }

  const eventAtIso = toIsoTimestamp(r.event_at);

  return {
    id: r.id,
    correlationId: r.correlation_id,
    causalSeq: r.causal_seq,
    eventType: r.event_type,
    category: normalizeCategory(r.category, r.event_type),
    eventAt: eventAtIso,
    eventDate: toDateOnly(r.event_date, eventAtIso),
    voucherId: r.voucher_id,
    voucherNumber: r.voucher_number,
    voucherType: r.voucher_type,
    costCentreId: r.cost_centre_id,
    costCentreName: ccName,
    profitCentreId: r.profit_centre_id,
    profitCentreName: pcName,
    title: meta.title,
    summary: r.summary,
    badgeLabel,
    pnlImpactStatus: r.pnl_impact_status,
    linkLabel:
      links[0]?.label ??
      r.voucher_number ??
      ccName ??
      pcName ??
      meta.badgeLabel,
    links,
    diffSummary: formatDiffSummary(r.diff_json, lookups),
    actorName: resolveActorName(
      r.actor_id,
      actorType,
      lookups.users,
      lookups.entityNames,
    ),
    actorType,
    amountFormatted,
  };
}

type VoucherLineClassifyMeta = {
  voucherId: string;
  hasPurchaseAccount: boolean;
  hasCogsLedger: boolean;
  costCentreId: string | null;
  costCentreName: string | null;
  profitCentreId: string | null;
  profitCentreName: string | null;
};

async function loadVoucherLineContextInTx(
  tx: Tx,
  companyId: string,
  voucherIds: string[],
  caps: CpcSchemaCapabilities,
  lookups: LookupMaps,
): Promise<Map<string, VoucherLineClassifyMeta>> {
  const result = new Map<string, VoucherLineClassifyMeta>();
  if (voucherIds.length === 0) return result;

  const voucherIdsSql = sql.join(
    voucherIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );

  const [lineRows, ccaRows] = await Promise.all([
    tx.execute<{
      voucher_id: string;
      voucher_subtype: string | null;
      ledger_name: string | null;
      account_name: string;
      nature: string;
      reserved_key: string | null;
      profit_centre_id: string | null;
      transaction_class: string | null;
      pnl_impact_status: string | null;
    }>(sql`
      SELECT
        vl.voucher_id::text,
        v.voucher_subtype,
        vl.ledger_name,
        a.name AS account_name,
        ag.nature,
        ag.reserved_key,
        vl.profit_centre_id::text,
        ${caps.voucherLineClassificationCols ? sql`vl.transaction_class` : sql`NULL::text`} AS transaction_class,
        ${caps.voucherLineClassificationCols ? sql`vl.pnl_impact_status` : sql`NULL::text`} AS pnl_impact_status
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id
      JOIN account a ON a.id = vl.account_id
      JOIN account_group ag ON ag.id = a.account_group_id
      WHERE vl.company_id = ${companyId}::uuid
        AND vl.voucher_id IN (${voucherIdsSql})
    `),
    tx.execute<{
      voucher_id: string;
      cost_centre_id: string | null;
      cost_centre_name: string | null;
    }>(sql`
      SELECT DISTINCT ON (cca.voucher_id)
        cca.voucher_id::text,
        cca.cost_centre_id::text,
        cca.cost_centre_name
      FROM cost_centre_allocation cca
      WHERE cca.company_id = ${companyId}::uuid
        AND cca.voucher_id IN (${voucherIdsSql})
        AND cca.superseded_by IS NULL
      ORDER BY cca.voucher_id, cca.created_at ASC
    `),
  ]);

  const ccaMap = new Map<string, { id: string | null; name: string | null }>();
  for (const c of ccaRows) {
    const resolvedName =
      (c.cost_centre_id
        ? lookups.costCentres.get(c.cost_centre_id)?.name
        : null) ?? c.cost_centre_name;
    ccaMap.set(c.voucher_id, { id: c.cost_centre_id, name: resolvedName });
  }

  for (const l of lineRows) {
    const existing = result.get(l.voucher_id) ?? {
      voucherId: l.voucher_id,
      hasPurchaseAccount: false,
      hasCogsLedger: false,
      costCentreId: ccaMap.get(l.voucher_id)?.id ?? null,
      costCentreName: ccaMap.get(l.voucher_id)?.name ?? null,
      profitCentreId: l.profit_centre_id,
      profitCentreName: l.profit_centre_id
        ? (lookups.profitCentres.get(l.profit_centre_id)?.name ?? null)
        : null,
    };

    if (
      l.reserved_key === "purchase_accounts" ||
      l.transaction_class === "INVENTORY_RECLASSIFICATION" ||
      l.pnl_impact_status === "EXCLUDED_INVENTORY_RECLASS"
    ) {
      existing.hasPurchaseAccount = true;
    }

    if (
      isCogsVoucherLine({
        reservedKey: l.reserved_key,
        nature: l.nature,
        ledgerName: l.ledger_name ?? l.account_name,
        voucherSubtype: l.voucher_subtype,
      }) ||
      l.transaction_class === "COGS" ||
      l.transaction_class === "COGS_REVERSAL"
    ) {
      existing.hasCogsLedger = true;
    }

    if (!existing.profitCentreId && l.profit_centre_id) {
      existing.profitCentreId = l.profit_centre_id;
      existing.profitCentreName =
        lookups.profitCentres.get(l.profit_centre_id)?.name ?? null;
    }

    result.set(l.voucher_id, existing);
  }

  return result;
}

/**
 * Resolves the complete causal chain for a voucher:
 * PO -> GRN -> Purchase/Sales Voucher -> Perpetual Inventory Reclass / Auto COGS ->
 * Budget Thresholds -> Amendments/Reversals -> Line Reclassifications -> AI acceptances.
 * Strictly sorted by `(eventDate ASC, eventAt ASC, causalSeq ASC)`.
 */
export async function getVoucherCausalTimeline(
  scope: ReportScope,
  voucherId: string,
  customClient?: Sql,
): Promise<{
  voucherNumber: string | null;
  correlationId: string | null;
  events: CpcTimelineEventDto[];
}> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    const lookups = await loadLookupMapsInTx(tx, scope.companyId, caps);

    const seedRows = await tx.execute<{
      id: string;
      voucher_number: string;
      voucher_type: string;
      reference_id: string | null;
      purchase_order_id: string | null;
      grn_id: string | null;
    }>(sql`
      SELECT
        id::text,
        voucher_number,
        voucher_type,
        reference_id::text,
        purchase_order_id::text,
        grn_id::text
      FROM voucher
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${voucherId}::uuid
      LIMIT 1
    `);

    const seed = seedRows[0];
    if (!seed) {
      return { voucherNumber: null, correlationId: null, events: [] };
    }

    // Walk upstream/downstream voucher & procurement graph (up to 2 hops)
    const relatedVoucherIds = new Set<string>([seed.id]);
    if (seed.reference_id) relatedVoucherIds.add(seed.reference_id);

    const poIds = new Set<string>();
    const grnIds = new Set<string>();
    if (seed.purchase_order_id) poIds.add(seed.purchase_order_id);
    if (seed.grn_id) grnIds.add(seed.grn_id);

    for (let hop = 0; hop < 2; hop++) {
      const currentIds = Array.from(relatedVoucherIds);
      const idSql = sql.join(
        currentIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      );
      const neighborVouchers = await tx.execute<{
        id: string;
        reference_id: string | null;
        purchase_order_id: string | null;
        grn_id: string | null;
      }>(sql`
        SELECT
          id::text,
          reference_id::text,
          purchase_order_id::text,
          grn_id::text
        FROM voucher
        WHERE company_id = ${scope.companyId}::uuid
          AND (
            id IN (${idSql})
            OR reference_id IN (${idSql})
          )
      `);
      let added = false;
      for (const nv of neighborVouchers) {
        if (!relatedVoucherIds.has(nv.id)) {
          relatedVoucherIds.add(nv.id);
          added = true;
        }
        if (nv.reference_id && !relatedVoucherIds.has(nv.reference_id)) {
          relatedVoucherIds.add(nv.reference_id);
          added = true;
        }
        if (nv.purchase_order_id) poIds.add(nv.purchase_order_id);
        if (nv.grn_id) grnIds.add(nv.grn_id);
      }
      if (!added) break;
    }

    const voucherIdsList = Array.from(relatedVoucherIds);
    const voucherIdsSql = sql.join(
      voucherIdsList.map((id) => sql`${id}::uuid`),
      sql`, `,
    );

    // Discover PO & GRN links via purchase_bill_match, purchase_order.voucher_id, goods_receipt_note.voucher_id
    const [matchLinks, directPos, directGrns] = await Promise.all([
      tx.execute<{
        purchase_order_id: string | null;
        grn_id: string | null;
      }>(sql`
        SELECT purchase_order_id::text, grn_id::text
        FROM purchase_bill_match
        WHERE company_id = ${scope.companyId}::uuid
          AND purchase_voucher_id IN (${voucherIdsSql})
      `),
      tx.execute<{ id: string }>(sql`
        SELECT id::text
        FROM purchase_order
        WHERE company_id = ${scope.companyId}::uuid
          AND voucher_id IN (${voucherIdsSql})
      `),
      tx.execute<{ id: string; purchase_order_id: string | null }>(sql`
        SELECT id::text, purchase_order_id::text
        FROM goods_receipt_note
        WHERE company_id = ${scope.companyId}::uuid
          AND voucher_id IN (${voucherIdsSql})
      `),
    ]);

    for (const m of matchLinks) {
      if (m.purchase_order_id) poIds.add(m.purchase_order_id);
      if (m.grn_id) grnIds.add(m.grn_id);
    }
    for (const p of directPos) poIds.add(p.id);
    for (const g of directGrns) {
      grnIds.add(g.id);
      if (g.purchase_order_id) poIds.add(g.purchase_order_id);
    }

    if (grnIds.size > 0) {
      const grnIdsSql = sql.join(
        Array.from(grnIds).map((id) => sql`${id}::uuid`),
        sql`, `,
      );
      const [grnRows, grnPoRows] = await Promise.all([
        tx.execute<{ purchase_order_id: string | null }>(sql`
          SELECT purchase_order_id::text
          FROM goods_receipt_note
          WHERE company_id = ${scope.companyId}::uuid
            AND id IN (${grnIdsSql})
        `),
        tx.execute<{ purchase_order_id: string }>(sql`
          SELECT purchase_order_id::text
          FROM grn_purchase_order
          WHERE company_id = ${scope.companyId}::uuid
            AND grn_id IN (${grnIdsSql})
        `),
      ]);
      for (const r of grnRows) {
        if (r.purchase_order_id) poIds.add(r.purchase_order_id);
      }
      for (const r of grnPoRows) poIds.add(r.purchase_order_id);
    }

    // Load full details for vouchers, POs, GRNs, reclassifications, audit logs, and persisted timeline events
    type VoucherRow = {
      id: string;
      voucher_type: string;
      voucher_number: string;
      date: string;
      narration: string | null;
      status: string;
      reversal_reason: string | null;
      cancel_reason: string | null;
      cancelled_at: string | null;
      cancelled_by: string | null;
      reference_id: string | null;
      created_by: string;
      voucher_subtype: string | null;
      party_name: string | null;
      total_amount: string;
      is_cancelled: boolean;
      purchase_order_id: string | null;
      grn_id: string | null;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
      created_at: string;
      updated_at: string;
    };

    const [
      voucherRows,
      poRows,
      grnRows,
      reclassRows,
      auditRows,
      persistedRows,
    ] = await Promise.all([
      tx.execute<VoucherRow>(sql`
          SELECT
            id::text,
            voucher_type,
            voucher_number,
            date::text,
            narration,
            status,
            reversal_reason,
            cancel_reason,
            cancelled_at::text,
            cancelled_by,
            reference_id::text,
            created_by,
            voucher_subtype,
            party_name,
            total_amount::text,
            is_cancelled,
            purchase_order_id::text,
            grn_id::text,
            default_cost_centre_id::text,
            default_profit_centre_id::text,
            created_at::text,
            updated_at::text
          FROM voucher
          WHERE company_id = ${scope.companyId}::uuid
            AND id IN (${voucherIdsSql})
        `),
      poIds.size > 0
        ? tx.execute<{
            id: string;
            po_number: string;
            po_date: string;
            supplier_name: string;
            cost_centre_id: string | null;
            profit_centre_id: string | null;
            status: string;
            total_amount: string;
            created_by: string;
            created_at: string;
          }>(sql`
              SELECT
                id::text,
                po_number,
                po_date::text,
                supplier_name,
                cost_centre_id::text,
                profit_centre_id::text,
                status,
                total_amount::text,
                created_by,
                created_at::text
              FROM purchase_order
              WHERE company_id = ${scope.companyId}::uuid
                AND id IN (${sql.join(
                  Array.from(poIds).map((id) => sql`${id}::uuid`),
                  sql`, `,
                )})
            `)
        : Promise.resolve([]),
      grnIds.size > 0
        ? tx.execute<{
            id: string;
            grn_number: string;
            grn_date: string;
            purchase_order_id: string | null;
            supplier_name: string;
            cost_centre_id: string | null;
            profit_centre_id: string | null;
            status: string;
            subtotal: string;
            created_by: string;
            created_at: string;
          }>(sql`
              SELECT
                id::text,
                grn_number,
                grn_date::text,
                purchase_order_id::text,
                supplier_name,
                cost_centre_id::text,
                profit_centre_id::text,
                status,
                subtotal::text,
                created_by,
                created_at::text
              FROM goods_receipt_note
              WHERE company_id = ${scope.companyId}::uuid
                AND id IN (${sql.join(
                  Array.from(grnIds).map((id) => sql`${id}::uuid`),
                  sql`, `,
                )})
            `)
        : Promise.resolve([]),
      tx.execute<{
        id: string;
        voucher_id: string;
        cost_centre_id: string | null;
        cost_centre_name: string | null;
        amount_paise: number;
        version: number;
        reclassify_reason: string | null;
        created_by: string | null;
        created_at: string;
      }>(sql`
          SELECT
            id::text,
            voucher_id::text,
            cost_centre_id::text,
            cost_centre_name,
            amount_paise::bigint,
            version,
            reclassify_reason,
            created_by,
            created_at::text
          FROM cost_centre_allocation
          WHERE company_id = ${scope.companyId}::uuid
            AND voucher_id IN (${voucherIdsSql})
            AND version > 1
          ORDER BY created_at ASC
        `),
      tx.execute<{
        id: string;
        user_id: string;
        action: string;
        entity_id: string;
        changes: Record<string, unknown> | null;
        reason: string | null;
        created_at: string;
      }>(sql`
          SELECT
            id::text,
            user_id,
            action,
            entity_id,
            changes,
            reason,
            created_at::text
          FROM audit_log
          WHERE company_id = ${scope.companyId}::uuid
            AND entity_type = 'voucher'
            AND entity_id IN (${sql.join(
              voucherIdsList.map((id) => sql`${id}`),
              sql`, `,
            )})
          ORDER BY created_at ASC
        `),
      caps.hasTimelineEventTable
        ? tx.execute<PersistedTimelineRow>(sql`
              SELECT
                te.id::text,
                te.correlation_id,
                te.causal_seq,
                te.event_type,
                te.category,
                te.event_at::text,
                te.event_date::text,
                te.voucher_id::text,
                v.voucher_number,
                v.voucher_type,
                v.total_amount::text AS voucher_total_amount,
                te.cost_centre_id::text,
                te.profit_centre_id::text,
                te.summary,
                te.pnl_impact_status,
                te.entity_refs_json,
                te.diff_json,
                te.actor_id,
                te.actor_type
              FROM cpc_timeline_event te
              LEFT JOIN voucher v ON v.id = te.voucher_id
              WHERE te.company_id = ${scope.companyId}::uuid
                AND (
                  te.voucher_id IN (${voucherIdsSql})
                  OR te.correlation_id IN (
                    SELECT DISTINCT te2.correlation_id
                    FROM cpc_timeline_event te2
                    WHERE te2.company_id = ${scope.companyId}::uuid
                      AND te2.voucher_id IN (${voucherIdsSql})
                  )
                )
              ORDER BY te.event_date ASC NULLS LAST, te.event_at ASC, te.causal_seq ASC
            `)
        : Promise.resolve([] as PersistedTimelineRow[]),
    ]);

    const voucherMap = new Map<string, VoucherRow>();
    for (const v of voucherRows) {
      voucherMap.set(v.id, v);
      lookups.entityNames.set(v.id.toLowerCase(), v.voucher_number);
    }

    const poMap = new Map<string, (typeof poRows)[number]>();
    for (const p of poRows) {
      poMap.set(p.id, p);
      lookups.entityNames.set(p.id.toLowerCase(), p.po_number);
    }
    for (const g of grnRows) {
      lookups.entityNames.set(g.id.toLowerCase(), g.grn_number);
    }

    const lineMetaByVoucher = await loadVoucherLineContextInTx(
      tx,
      scope.companyId,
      voucherIdsList,
      caps,
      lookups,
    );

    const rootVoucher =
      voucherMap.get(seed.reference_id ?? "") ??
      voucherMap.get(seed.id) ??
      seed;
    const correlationId =
      persistedRows[0]?.correlation_id ??
      (poRows[0]?.id ? `po:${poRows[0].id}` : `voucher:${rootVoucher.id}`);

    const persistedDtos = persistedRows.map((row) =>
      mapPersistedRowToDto(row, lookups),
    );
    const synthesized: CpcTimelineEventDto[] = [];

    // 1. Purchase Orders
    for (const po of poRows) {
      const ccName = po.cost_centre_id
        ? (lookups.costCentres.get(po.cost_centre_id)?.name ?? null)
        : null;
      const pcName = po.profit_centre_id
        ? (lookups.profitCentres.get(po.profit_centre_id)?.name ?? null)
        : null;
      const eventAtIso = toIsoTimestamp(po.created_at);
      synthesized.push({
        id: `po:${po.id}`,
        correlationId,
        causalSeq: CAUSAL_EVENT_SEQ.PO_CREATED,
        eventType: "PO_CREATED",
        category: "transaction",
        eventAt: eventAtIso,
        eventDate: toDateOnly(po.po_date, eventAtIso),
        voucherId: null,
        voucherNumber: null,
        voucherType: null,
        costCentreId: po.cost_centre_id,
        costCentreName: ccName,
        profitCentreId: po.profit_centre_id,
        profitCentreName: pcName,
        title: "Purchase Order Raised",
        summary: `Purchase Order ${po.po_number} raised for ${po.supplier_name}`,
        badgeLabel: "Purchase Order",
        pnlImpactStatus: null,
        linkLabel: po.po_number,
        links: [
          {
            kind: "purchase_order",
            label: po.po_number,
            href: `/purchases/orders/${po.id}`,
          },
        ],
        diffSummary: null,
        actorName: resolveActorName(
          po.created_by,
          "user",
          lookups.users,
          lookups.entityNames,
        ),
        actorType: "user",
        amountFormatted: formatInrFromDecimalValue(po.total_amount),
      });
    }

    // 2. Goods Receipt Notes
    for (const grn of grnRows) {
      const ccName = grn.cost_centre_id
        ? (lookups.costCentres.get(grn.cost_centre_id)?.name ?? null)
        : null;
      const pcName = grn.profit_centre_id
        ? (lookups.profitCentres.get(grn.profit_centre_id)?.name ?? null)
        : null;
      const linkedPo = grn.purchase_order_id
        ? poMap.get(grn.purchase_order_id)
        : undefined;
      const eventAtIso = toIsoTimestamp(grn.created_at);
      const links: CpcTimelineLink[] = [
        {
          kind: "grn",
          label: grn.grn_number,
          href: `/purchases/grn/${grn.id}`,
        },
      ];
      if (linkedPo) {
        links.push({
          kind: "purchase_order",
          label: linkedPo.po_number,
          href: `/purchases/orders/${linkedPo.id}`,
        });
      }
      synthesized.push({
        id: `grn:${grn.id}`,
        correlationId,
        causalSeq: CAUSAL_EVENT_SEQ.GRN_RECEIVED,
        eventType: "GRN_RECEIVED",
        category: "transaction",
        eventAt: eventAtIso,
        eventDate: toDateOnly(grn.grn_date, eventAtIso),
        voucherId: null,
        voucherNumber: null,
        voucherType: null,
        costCentreId: grn.cost_centre_id,
        costCentreName: ccName,
        profitCentreId: grn.profit_centre_id,
        profitCentreName: pcName,
        title: "Goods Receipt Posted",
        summary: `GRN ${grn.grn_number} received from ${grn.supplier_name}${linkedPo ? ` against ${linkedPo.po_number}` : ""}`,
        badgeLabel: "GRN Received",
        pnlImpactStatus: null,
        linkLabel: grn.grn_number,
        links,
        diffSummary: null,
        actorName: resolveActorName(
          grn.created_by,
          "user",
          lookups.users,
          lookups.entityNames,
        ),
        actorType: "user",
        amountFormatted: formatInrFromDecimalValue(grn.subtotal),
      });
    }

    // Track whether a perpetual purchase has a linked perpetual journal
    const perpetualPurchaseIds = new Set<string>();
    for (const v of voucherRows) {
      if (
        (v.voucher_subtype === "stock_perpetual_journal" ||
          v.voucher_subtype === "stock_perpetual_journal_reversal") &&
        v.reference_id
      ) {
        const meta = lineMetaByVoucher.get(v.id);
        if (meta?.hasPurchaseAccount) {
          perpetualPurchaseIds.add(v.reference_id);
        }
      }
    }

    // 3. Vouchers in causal chain
    for (const v of voucherRows) {
      const lineMeta = lineMetaByVoucher.get(v.id);
      const ccId = lineMeta?.costCentreId ?? v.default_cost_centre_id;
      const ccName =
        lineMeta?.costCentreName ??
        (ccId ? (lookups.costCentres.get(ccId)?.name ?? null) : null);
      const pcId = lineMeta?.profitCentreId ?? v.default_profit_centre_id;
      const pcName =
        lineMeta?.profitCentreName ??
        (pcId ? (lookups.profitCentres.get(pcId)?.name ?? null) : null);

      const parentVoucher = v.reference_id
        ? voucherMap.get(v.reference_id)
        : undefined;
      const eventAtIso = toIsoTimestamp(v.created_at);
      const eventDate = toDateOnly(v.date, eventAtIso);
      const amountFormatted = formatInrFromDecimalValue(v.total_amount);

      const baseLinks: CpcTimelineLink[] = [
        {
          kind: "voucher",
          label: v.voucher_number,
          href: `/vouchers/${v.id}`,
        },
      ];
      if (parentVoucher) {
        baseLinks.push({
          kind: "parent_voucher",
          label: parentVoucher.voucher_number,
          href: `/vouchers/${parentVoucher.id}`,
        });
      }
      if (ccName) {
        baseLinks.push({
          kind: "cost_centre",
          label: ccName,
          href: "/accounting/cost-centres",
        });
      }
      if (pcName) {
        baseLinks.push({
          kind: "profit_centre",
          label: pcName,
          href: "/accounting/profit-centres",
        });
      }

      const isPerpJournal =
        v.voucher_subtype === "stock_perpetual_journal" ||
        v.voucher_subtype === "stock_perpetual_journal_reversal";

      if (isPerpJournal) {
        if (v.voucher_subtype === "stock_perpetual_journal_reversal") {
          synthesized.push({
            id: `voucher:${v.id}`,
            correlationId,
            causalSeq: CAUSAL_EVENT_SEQ.VOUCHER_REVERSED,
            eventType: "VOUCHER_REVERSED",
            category: "transaction",
            eventAt: eventAtIso,
            eventDate,
            voucherId: v.id,
            voucherNumber: v.voucher_number,
            voucherType: v.voucher_type,
            costCentreId: ccId,
            costCentreName: ccName,
            profitCentreId: pcId,
            profitCentreName: pcName,
            title: "Perpetual Journal Reversed",
            summary: `System reversal journal ${v.voucher_number}${parentVoucher ? ` for ${parentVoucher.voucher_number}` : ""}`,
            badgeLabel: "Reversed",
            pnlImpactStatus: lineMeta?.hasPurchaseAccount
              ? "EXCLUDED_INVENTORY_RECLASS"
              : "INCLUDED_PNL",
            linkLabel: v.voucher_number,
            links: baseLinks,
            diffSummary: v.reversal_reason ?? null,
            actorName: "System Engine",
            actorType: "system",
            amountFormatted,
          });
        } else if (lineMeta?.hasPurchaseAccount) {
          synthesized.push({
            id: `voucher:${v.id}`,
            correlationId,
            causalSeq: CAUSAL_EVENT_SEQ.INVENTORY_RECLASS_POSTED,
            eventType: "INVENTORY_RECLASS_POSTED",
            category: "transaction",
            eventAt: eventAtIso,
            eventDate,
            voucherId: v.id,
            voucherNumber: v.voucher_number,
            voucherType: v.voucher_type,
            costCentreId: ccId,
            costCentreName: ccName,
            profitCentreId: pcId,
            profitCentreName: pcName,
            title: "Perpetual Inventory Reclass",
            summary: `System journal ${v.voucher_number} capitalized inventory${parentVoucher ? ` from ${parentVoucher.voucher_number}` : ""} (Excluded from P&L)`,
            badgeLabel: "Excluded from P&L",
            pnlImpactStatus: "EXCLUDED_INVENTORY_RECLASS",
            linkLabel: v.voucher_number,
            links: baseLinks,
            diffSummary: null,
            actorName: "System Engine",
            actorType: "system",
            amountFormatted,
          });
        } else if (lineMeta?.hasCogsLedger) {
          const parentNum = parentVoucher?.voucher_number ?? null;
          synthesized.push({
            id: `voucher:${v.id}`,
            correlationId,
            causalSeq: CAUSAL_EVENT_SEQ.COGS_AUTO_POSTED,
            eventType: "COGS_AUTO_POSTED",
            category: "transaction",
            eventAt: eventAtIso,
            eventDate,
            voucherId: v.id,
            voucherNumber: v.voucher_number,
            voucherType: v.voucher_type,
            costCentreId: ccId,
            costCentreName: ccName,
            profitCentreId: pcId,
            profitCentreName: pcName,
            title: "COGS Auto-Posted",
            summary: `Auto COGS journal ${v.voucher_number} posted${parentNum ? ` inheriting CC/PC from ${parentNum}` : ""}`,
            badgeLabel: parentNum
              ? `Inherited CC/PC from ${parentNum}`
              : "COGS",
            pnlImpactStatus: "INCLUDED_PNL",
            linkLabel: v.voucher_number,
            links: baseLinks,
            diffSummary: null,
            actorName: "System Engine",
            actorType: "system",
            amountFormatted,
          });
        } else {
          synthesized.push({
            id: `voucher:${v.id}`,
            correlationId,
            causalSeq: CAUSAL_EVENT_SEQ.INVENTORY_RECLASS_POSTED,
            eventType: "INVENTORY_RECLASS_POSTED",
            category: "transaction",
            eventAt: eventAtIso,
            eventDate,
            voucherId: v.id,
            voucherNumber: v.voucher_number,
            voucherType: v.voucher_type,
            costCentreId: ccId,
            costCentreName: ccName,
            profitCentreId: pcId,
            profitCentreName: pcName,
            title: "Perpetual Stock Journal",
            summary: `System perpetual journal ${v.voucher_number}${parentVoucher ? ` linked to ${parentVoucher.voucher_number}` : ""}`,
            badgeLabel: "Excluded from P&L",
            pnlImpactStatus: "EXCLUDED_INVENTORY_RECLASS",
            linkLabel: v.voucher_number,
            links: baseLinks,
            diffSummary: null,
            actorName: "System Engine",
            actorType: "system",
            amountFormatted,
          });
        }
        continue;
      }

      if (v.status === "draft") {
        synthesized.push({
          id: `voucher:${v.id}:draft`,
          correlationId,
          causalSeq: CAUSAL_EVENT_SEQ.VOUCHER_DRAFT_CREATED,
          eventType: "VOUCHER_DRAFT_CREATED",
          category: "transaction",
          eventAt: eventAtIso,
          eventDate,
          voucherId: v.id,
          voucherNumber: v.voucher_number,
          voucherType: v.voucher_type,
          costCentreId: ccId,
          costCentreName: ccName,
          profitCentreId: pcId,
          profitCentreName: pcName,
          title: `Draft ${voucherTypeDisplay(v.voucher_type)}`,
          summary: `Draft ${v.voucher_number}${v.party_name ? ` for ${v.party_name}` : ""} created`,
          badgeLabel: "Draft",
          pnlImpactStatus: null,
          linkLabel: v.voucher_number,
          links: baseLinks,
          diffSummary: null,
          actorName: resolveActorName(
            v.created_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted,
        });
        continue;
      }

      if (v.voucher_subtype === "reversal" && parentVoucher) {
        synthesized.push({
          id: `voucher:${v.id}:rev`,
          correlationId,
          causalSeq: CAUSAL_EVENT_SEQ.VOUCHER_REVERSED,
          eventType: "VOUCHER_REVERSED",
          category: "transaction",
          eventAt: eventAtIso,
          eventDate,
          voucherId: v.id,
          voucherNumber: v.voucher_number,
          voucherType: v.voucher_type,
          costCentreId: ccId,
          costCentreName: ccName,
          profitCentreId: pcId,
          profitCentreName: pcName,
          title: "Voucher Reversed",
          summary: `Reversal ${v.voucher_number} posted against ${parentVoucher.voucher_number}`,
          badgeLabel: "Reversed",
          pnlImpactStatus: "INCLUDED_PNL",
          linkLabel: v.voucher_number,
          links: baseLinks,
          diffSummary: v.reversal_reason ?? v.narration ?? null,
          actorName: resolveActorName(
            v.created_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted,
        });
        continue;
      }

      const isPerpPurchase =
        v.voucher_type === "purchase" &&
        perpetualPurchaseIds.has(v.id) &&
        lineMeta?.hasPurchaseAccount;

      synthesized.push({
        id: `voucher:${v.id}:post`,
        correlationId,
        causalSeq: CAUSAL_EVENT_SEQ.VOUCHER_POSTED,
        eventType: "VOUCHER_POSTED",
        category: "transaction",
        eventAt: eventAtIso,
        eventDate,
        voucherId: v.id,
        voucherNumber: v.voucher_number,
        voucherType: v.voucher_type,
        costCentreId: ccId,
        costCentreName: ccName,
        profitCentreId: pcId,
        profitCentreName: pcName,
        title: `${voucherTypeDisplay(v.voucher_type)} Posted`,
        summary: `${voucherTypeDisplay(v.voucher_type)} ${v.voucher_number}${v.party_name ? ` — ${v.party_name}` : ""} posted`,
        badgeLabel: isPerpPurchase ? "Excluded from P&L" : "Posted",
        pnlImpactStatus: isPerpPurchase
          ? "EXCLUDED_INVENTORY_RECLASS"
          : "INCLUDED_PNL",
        linkLabel: v.voucher_number,
        links: baseLinks,
        diffSummary: null,
        actorName: resolveActorName(
          v.created_by,
          "user",
          lookups.users,
          lookups.entityNames,
        ),
        actorType: "user",
        amountFormatted,
      });

      if (v.status === "amended") {
        const amendAt = toIsoTimestamp(v.updated_at);
        synthesized.push({
          id: `voucher:${v.id}:amended`,
          correlationId,
          causalSeq: CAUSAL_EVENT_SEQ.VOUCHER_AMENDED,
          eventType: "VOUCHER_AMENDED",
          category: "transaction",
          eventAt: amendAt,
          eventDate: toDateOnly(v.date, amendAt),
          voucherId: v.id,
          voucherNumber: v.voucher_number,
          voucherType: v.voucher_type,
          costCentreId: ccId,
          costCentreName: ccName,
          profitCentreId: pcId,
          profitCentreName: pcName,
          title: "Voucher Amended",
          summary: `${v.voucher_number} amended`,
          badgeLabel: "Amended",
          pnlImpactStatus: null,
          linkLabel: v.voucher_number,
          links: baseLinks,
          diffSummary: v.reversal_reason ?? null,
          actorName: resolveActorName(
            v.created_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted,
        });
      }

      if (
        (v.status === "reversed" ||
          v.status === "cancelled" ||
          v.is_cancelled) &&
        !voucherRows.some(
          (other) =>
            other.reference_id === v.id && other.voucher_subtype === "reversal",
        )
      ) {
        const revAt = toIsoTimestamp(v.cancelled_at ?? v.updated_at);
        synthesized.push({
          id: `voucher:${v.id}:cancelled`,
          correlationId,
          causalSeq: CAUSAL_EVENT_SEQ.VOUCHER_REVERSED,
          eventType: "VOUCHER_REVERSED",
          category: "transaction",
          eventAt: revAt,
          eventDate: toDateOnly(v.date, revAt),
          voucherId: v.id,
          voucherNumber: v.voucher_number,
          voucherType: v.voucher_type,
          costCentreId: ccId,
          costCentreName: ccName,
          profitCentreId: pcId,
          profitCentreName: pcName,
          title: v.is_cancelled ? "Voucher Cancelled" : "Voucher Reversed",
          summary: `${v.voucher_number} ${v.is_cancelled ? "cancelled" : "reversed"}`,
          badgeLabel: v.is_cancelled ? "Cancelled" : "Reversed",
          pnlImpactStatus: null,
          linkLabel: v.voucher_number,
          links: baseLinks,
          diffSummary: v.cancel_reason ?? v.reversal_reason ?? null,
          actorName: resolveActorName(
            v.cancelled_by ?? v.created_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted,
        });
      }
    }

    // 4. Reclassifications on voucher lines
    for (const rc of reclassRows) {
      const v = voucherMap.get(rc.voucher_id);
      const ccName =
        (rc.cost_centre_id
          ? lookups.costCentres.get(rc.cost_centre_id)?.name
          : null) ??
        rc.cost_centre_name ??
        "Cost Centre";
      const eventAtIso = toIsoTimestamp(rc.created_at);
      synthesized.push({
        id: `reclass:${rc.id}`,
        correlationId,
        causalSeq: CAUSAL_EVENT_SEQ.RECLASSIFICATION_POSTED,
        eventType: "RECLASSIFICATION_POSTED",
        category: "allocation",
        eventAt: eventAtIso,
        eventDate: toDateOnly(v?.date, eventAtIso),
        voucherId: rc.voucher_id,
        voucherNumber: v?.voucher_number ?? null,
        voucherType: v?.voucher_type ?? null,
        costCentreId: rc.cost_centre_id,
        costCentreName: ccName,
        profitCentreId: null,
        profitCentreName: null,
        title: "Centre Reclassification",
        summary: `${v?.voucher_number ?? "Voucher"} line reclassified to ${ccName} (v${rc.version})${rc.reclassify_reason ? ` — ${rc.reclassify_reason}` : ""}`,
        badgeLabel: "Reclassified",
        pnlImpactStatus: "INCLUDED_PNL",
        linkLabel: v?.voucher_number ?? ccName,
        links: [
          ...(v
            ? [
                {
                  kind: "voucher",
                  label: v.voucher_number,
                  href: `/vouchers/${v.id}`,
                },
              ]
            : []),
          ...(rc.cost_centre_id
            ? [
                {
                  kind: "cost_centre",
                  label: ccName,
                  href: "/accounting/cost-centres",
                },
              ]
            : []),
        ],
        diffSummary: rc.reclassify_reason ?? null,
        actorName: resolveActorName(
          rc.created_by,
          "user",
          lookups.users,
          lookups.entityNames,
        ),
        actorType: "user",
        amountFormatted: formatInrFromPaise(rc.amount_paise),
      });
    }

    // 5. Relevant audit_log signals (e.g., budget alerts or AI acceptances when not already in cpc_timeline_event)
    for (const al of auditRows) {
      if (
        al.action !== "BUDGET_THRESHOLD_TRIGGERED" &&
        al.action !== "AI_SUGGESTION_ACCEPTED"
      ) {
        continue;
      }
      const v = voucherMap.get(al.entity_id);
      const eventAtIso = toIsoTimestamp(al.created_at);
      const isBudget = al.action === "BUDGET_THRESHOLD_TRIGGERED";
      synthesized.push({
        id: `audit:${al.id}`,
        correlationId,
        causalSeq: isBudget
          ? CAUSAL_EVENT_SEQ.BUDGET_THRESHOLD_TRIGGERED
          : CAUSAL_EVENT_SEQ.AI_SUGGESTION_ACCEPTED,
        eventType: al.action,
        category: isBudget ? "budget" : "intelligence",
        eventAt: eventAtIso,
        eventDate: toDateOnly(v?.date, eventAtIso),
        voucherId: v?.id ?? null,
        voucherNumber: v?.voucher_number ?? null,
        voucherType: v?.voucher_type ?? null,
        costCentreId: null,
        costCentreName: null,
        profitCentreId: null,
        profitCentreName: null,
        title: isBudget
          ? "Budget Threshold Triggered"
          : "AI Suggestion Accepted",
        summary:
          al.reason ??
          (isBudget
            ? `Budget threshold triggered on ${v?.voucher_number ?? "voucher"}`
            : `AI CPC suggestion accepted on ${v?.voucher_number ?? "voucher"}`),
        badgeLabel: isBudget ? "Budget Alert" : "AI Applied",
        pnlImpactStatus: null,
        linkLabel:
          v?.voucher_number ?? (isBudget ? "Budget Alert" : "AI Applied"),
        links: v
          ? [
              {
                kind: "voucher",
                label: v.voucher_number,
                href: `/vouchers/${v.id}`,
              },
            ]
          : [],
        diffSummary: formatDiffSummary(al.changes, lookups),
        actorName: resolveActorName(
          al.user_id,
          isBudget ? "system" : "ai",
          lookups.users,
          lookups.entityNames,
        ),
        actorType: isBudget ? "system" : "ai",
        amountFormatted: v ? formatInrFromDecimalValue(v.total_amount) : null,
      });
    }

    const merged = mergeAndDeduplicateEvents(
      persistedDtos,
      synthesized,
      lookups,
    );
    merged.sort((a, b) => compareTimelineEvents(a, b, "causal"));

    return {
      voucherNumber: seed.voucher_number,
      correlationId,
      events: merged,
    };
  });
}

/**
 * Unified chronological timeline for a specific Cost Centre or Profit Centre,
 * merging `cpc_timeline_event` with master audit logs, voucher postings,
 * reclassifications, allocation cycle runs, budgets, and learned rules.
 */
export async function getCentreTimeline(
  scope: ReportScope,
  opts: {
    dimension: "cost_centre" | "profit_centre";
    centreId: string;
    category?: CpcTimelineCategory | "all";
    order?: "newest" | "causal";
    limit?: number;
    offset?: number;
  },
  customClient?: Sql,
): Promise<{ events: CpcTimelineEventDto[]; hasMore: boolean }> {
  const client = customClient ?? pgClient;
  const limit = Math.max(1, Math.min(opts.limit ?? 50, 200));
  const offset = Math.max(0, opts.offset ?? 0);
  const categoryFilter = opts.category ?? "all";
  const order = opts.order ?? "newest";

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const access = await getUserAllowedCentreScope(
      tx,
      scope.companyId,
      scope.userId,
      opts.dimension,
      "view",
    );
    if (access.restricted && !access.allowedIds.has(opts.centreId)) {
      return { events: [], hasMore: false };
    }

    const caps = await getCpcSchemaCapsInTx(tx);
    const lookups = await loadLookupMapsInTx(tx, scope.companyId, caps);
    const centreName =
      opts.dimension === "cost_centre"
        ? (lookups.costCentres.get(opts.centreId)?.name ?? "Cost Centre")
        : (lookups.profitCentres.get(opts.centreId)?.name ?? "Profit Centre");

    const wantAll = categoryFilter === "all";
    const wantTx = wantAll || categoryFilter === "transaction";
    const wantAlloc = wantAll || categoryFilter === "allocation";
    const wantGov = wantAll || categoryFilter === "governance";
    const wantBudget = wantAll || categoryFilter === "budget";
    const wantIntel = wantAll || categoryFilter === "intelligence";

    const persistedRows = caps.hasTimelineEventTable
      ? await tx.execute<PersistedTimelineRow>(sql`
          SELECT
            te.id::text,
            te.correlation_id,
            te.causal_seq,
            te.event_type,
            te.category,
            te.event_at::text,
            te.event_date::text,
            te.voucher_id::text,
            v.voucher_number,
            v.voucher_type,
            v.total_amount::text AS voucher_total_amount,
            te.cost_centre_id::text,
            te.profit_centre_id::text,
            te.summary,
            te.pnl_impact_status,
            te.entity_refs_json,
            te.diff_json,
            te.actor_id,
            te.actor_type
          FROM cpc_timeline_event te
          LEFT JOIN voucher v ON v.id = te.voucher_id
          WHERE te.company_id = ${scope.companyId}::uuid
            AND ${
              opts.dimension === "cost_centre"
                ? sql`te.cost_centre_id = ${opts.centreId}::uuid`
                : sql`te.profit_centre_id = ${opts.centreId}::uuid`
            }
            ${!wantAll ? sql`AND te.category = ${categoryFilter}` : sql``}
          ORDER BY te.event_at DESC, te.causal_seq ASC
          LIMIT 250
        `)
      : [];

    const persistedDtos = persistedRows.map((row) =>
      mapPersistedRowToDto(row, lookups),
    );
    const synthesized: CpcTimelineEventDto[] = [];

    // 1. Governance: cc_pc_master_audit_log
    if (wantGov && caps.hasMasterAuditLogTable) {
      const govRows = await tx.execute<{
        id: string;
        field_name: string;
        old_value: string | null;
        new_value: string | null;
        effective_date: string | null;
        changed_by: string;
        changed_at: string;
      }>(sql`
        SELECT
          id::text,
          field_name,
          old_value,
          new_value,
          effective_date::text,
          changed_by,
          changed_at::text
        FROM cc_pc_master_audit_log
        WHERE company_id = ${scope.companyId}::uuid
          AND dimension = ${opts.dimension}
          AND centre_id = ${opts.centreId}::uuid
        ORDER BY changed_at DESC
        LIMIT 150
      `);

      for (const g of govRows) {
        let eventType: CausalEventType = "MASTER_UPDATED";
        if (g.field_name === "lifecycle_state") eventType = "LIFECYCLE_CHANGED";
        else if (g.field_name === "parent_id") eventType = "HIERARCHY_MOVED";
        else if (g.field_name === "valid_from" || g.field_name === "valid_to")
          eventType = "VALIDITY_CHANGED";
        else if (g.field_name.startsWith("lock_")) eventType = "LOCK_UPDATED";

        const meta = getTitleAndBadge(eventType);
        const oldHuman = formatHumanValue(g.old_value, lookups, g.field_name);
        const newHuman = formatHumanValue(g.new_value, lookups, g.field_name);
        const diffSummary = `${formatFieldLabel(g.field_name)}: ${oldHuman} → ${newHuman}`;
        const eventAtIso = toIsoTimestamp(g.changed_at);

        synthesized.push({
          id: `gov:${g.id}`,
          correlationId: `master:${opts.dimension}:${opts.centreId}`,
          causalSeq: CAUSAL_EVENT_SEQ[eventType],
          eventType,
          category: "governance",
          eventAt: eventAtIso,
          eventDate: toDateOnly(g.effective_date, eventAtIso),
          voucherId: null,
          voucherNumber: null,
          voucherType: null,
          costCentreId: opts.dimension === "cost_centre" ? opts.centreId : null,
          costCentreName: opts.dimension === "cost_centre" ? centreName : null,
          profitCentreId:
            opts.dimension === "profit_centre" ? opts.centreId : null,
          profitCentreName:
            opts.dimension === "profit_centre" ? centreName : null,
          title: meta.title,
          summary: `${centreName} — ${diffSummary}`,
          badgeLabel: meta.badgeLabel,
          pnlImpactStatus: null,
          linkLabel: centreName,
          links: [
            {
              kind: opts.dimension,
              label: centreName,
              href:
                opts.dimension === "cost_centre"
                  ? "/accounting/cost-centres"
                  : "/accounting/profit-centres",
            },
          ],
          diffSummary,
          actorName: resolveActorName(
            g.changed_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted: null,
        });
      }
    }

    // 2. Transactions + Reclassifications
    if (wantTx || wantAlloc) {
      if (opts.dimension === "cost_centre") {
        const ccVoucherRows = await tx.execute<{
          alloc_id: string;
          voucher_id: string;
          voucher_number: string;
          voucher_type: string;
          voucher_subtype: string | null;
          reference_id: string | null;
          status: string;
          is_cancelled: boolean;
          party_name: string | null;
          voucher_date: string;
          created_by: string;
          alloc_created_by: string | null;
          alloc_created_at: string;
          amount_paise: number;
          version: number;
          reclassify_reason: string | null;
          profit_centre_id: string | null;
          reserved_key: string | null;
          nature: string;
          ledger_name: string;
        }>(sql`
          SELECT
            cca.id::text AS alloc_id,
            v.id::text AS voucher_id,
            v.voucher_number,
            v.voucher_type,
            v.voucher_subtype,
            v.reference_id::text,
            v.status,
            v.is_cancelled,
            v.party_name,
            v.date::text AS voucher_date,
            v.created_by,
            cca.created_by AS alloc_created_by,
            cca.created_at::text AS alloc_created_at,
            cca.amount_paise::bigint,
            cca.version,
            cca.reclassify_reason,
            vl.profit_centre_id::text,
            ag.reserved_key,
            ag.nature,
            COALESCE(vl.ledger_name, a.name) AS ledger_name
          FROM cost_centre_allocation cca
          JOIN voucher v ON v.id = cca.voucher_id
          LEFT JOIN voucher_line vl ON vl.id = cca.voucher_line_id
          LEFT JOIN account a ON a.id = vl.account_id
          LEFT JOIN account_group ag ON ag.id = a.account_group_id
          WHERE cca.company_id = ${scope.companyId}::uuid
            AND cca.cost_centre_id = ${opts.centreId}::uuid
            AND cca.superseded_by IS NULL
          ORDER BY v.date DESC, cca.created_at DESC
          LIMIT 200
        `);

        for (const r of ccVoucherRows) {
          lookups.entityNames.set(r.voucher_id.toLowerCase(), r.voucher_number);
          const pcName = r.profit_centre_id
            ? (lookups.profitCentres.get(r.profit_centre_id)?.name ?? null)
            : null;
          const eventAtIso = toIsoTimestamp(r.alloc_created_at);
          const amountFormatted = formatInrFromPaise(r.amount_paise);
          const links: CpcTimelineLink[] = [
            {
              kind: "voucher",
              label: r.voucher_number,
              href: `/vouchers/${r.voucher_id}`,
            },
            {
              kind: "cost_centre",
              label: centreName,
              href: "/accounting/cost-centres",
            },
          ];

          if (r.version > 1 && wantAlloc) {
            synthesized.push({
              id: `cc-reclass:${r.alloc_id}`,
              correlationId: `voucher:${r.reference_id ?? r.voucher_id}`,
              causalSeq: CAUSAL_EVENT_SEQ.RECLASSIFICATION_POSTED,
              eventType: "RECLASSIFICATION_POSTED",
              category: "allocation",
              eventAt: eventAtIso,
              eventDate: toDateOnly(r.voucher_date, eventAtIso),
              voucherId: r.voucher_id,
              voucherNumber: r.voucher_number,
              voucherType: r.voucher_type,
              costCentreId: opts.centreId,
              costCentreName: centreName,
              profitCentreId: r.profit_centre_id,
              profitCentreName: pcName,
              title: "Centre Reclassification",
              summary: `${r.voucher_number} (${r.ledger_name}) reclassified to ${centreName}${r.reclassify_reason ? ` — ${r.reclassify_reason}` : ""}`,
              badgeLabel: "Reclassified",
              pnlImpactStatus: "INCLUDED_PNL",
              linkLabel: r.voucher_number,
              links,
              diffSummary: r.reclassify_reason ?? null,
              actorName: resolveActorName(
                r.alloc_created_by ?? r.created_by,
                "user",
                lookups.users,
                lookups.entityNames,
              ),
              actorType: "user",
              amountFormatted,
            });
          } else if (wantTx) {
            let eventType: CausalEventType = "VOUCHER_POSTED";
            let actorType: CpcTimelineActorType = "user";
            let pnlImpactStatus: string | null = "INCLUDED_PNL";
            let badgeLabel = "Posted";

            if (r.status === "draft") {
              eventType = "VOUCHER_DRAFT_CREATED";
              badgeLabel = "Draft";
              pnlImpactStatus = null;
            } else if (
              r.status === "reversed" ||
              r.status === "cancelled" ||
              r.is_cancelled ||
              r.voucher_subtype === "reversal" ||
              r.voucher_subtype === "stock_perpetual_journal_reversal"
            ) {
              eventType = "VOUCHER_REVERSED";
              badgeLabel = "Reversed";
            } else if (r.voucher_subtype === "stock_perpetual_journal") {
              if (r.reserved_key === "purchase_accounts") {
                eventType = "INVENTORY_RECLASS_POSTED";
                actorType = "system";
                pnlImpactStatus = "EXCLUDED_INVENTORY_RECLASS";
                badgeLabel = "Excluded from P&L";
              } else if (
                isCogsVoucherLine({
                  reservedKey: r.reserved_key,
                  nature: r.nature,
                  ledgerName: r.ledger_name,
                  voucherSubtype: r.voucher_subtype,
                })
              ) {
                eventType = "COGS_AUTO_POSTED";
                actorType = "system";
                pnlImpactStatus = "INCLUDED_PNL";
                badgeLabel = "COGS";
              }
            }

            const meta = getTitleAndBadge(eventType);
            synthesized.push({
              id: `cc-tx:${r.alloc_id}`,
              correlationId: `voucher:${r.reference_id ?? r.voucher_id}`,
              causalSeq: CAUSAL_EVENT_SEQ[eventType],
              eventType,
              category: "transaction",
              eventAt: eventAtIso,
              eventDate: toDateOnly(r.voucher_date, eventAtIso),
              voucherId: r.voucher_id,
              voucherNumber: r.voucher_number,
              voucherType: r.voucher_type,
              costCentreId: opts.centreId,
              costCentreName: centreName,
              profitCentreId: r.profit_centre_id,
              profitCentreName: pcName,
              title: meta.title,
              summary: `${r.voucher_number} — ${r.ledger_name}${r.party_name ? ` (${r.party_name})` : ""}`,
              badgeLabel,
              pnlImpactStatus,
              linkLabel: r.voucher_number,
              links,
              diffSummary: null,
              actorName: resolveActorName(
                r.created_by,
                actorType,
                lookups.users,
                lookups.entityNames,
              ),
              actorType,
              amountFormatted,
            });
          }
        }
      } else if (wantTx) {
        const pcVoucherRows = await tx.execute<{
          line_id: string;
          voucher_id: string;
          voucher_number: string;
          voucher_type: string;
          voucher_subtype: string | null;
          reference_id: string | null;
          status: string;
          is_cancelled: boolean;
          party_name: string | null;
          voucher_date: string;
          created_by: string;
          line_created_at: string;
          debit: string;
          credit: string;
          reserved_key: string | null;
          nature: string;
          ledger_name: string;
        }>(sql`
          SELECT
            vl.id::text AS line_id,
            v.id::text AS voucher_id,
            v.voucher_number,
            v.voucher_type,
            v.voucher_subtype,
            v.reference_id::text,
            v.status,
            v.is_cancelled,
            v.party_name,
            v.date::text AS voucher_date,
            v.created_by,
            vl.created_at::text AS line_created_at,
            vl.debit::text,
            vl.credit::text,
            ag.reserved_key,
            ag.nature,
            COALESCE(vl.ledger_name, a.name) AS ledger_name
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE vl.company_id = ${scope.companyId}::uuid
            AND vl.profit_centre_id = ${opts.centreId}::uuid
          ORDER BY v.date DESC, vl.created_at DESC
          LIMIT 200
        `);

        for (const r of pcVoucherRows) {
          lookups.entityNames.set(r.voucher_id.toLowerCase(), r.voucher_number);
          const lineAmt = D(parseSafeDecimal(r.debit)).gt(
            parseSafeDecimal(r.credit),
          )
            ? r.debit
            : r.credit;
          const eventAtIso = toIsoTimestamp(r.line_created_at);

          let eventType: CausalEventType = "VOUCHER_POSTED";
          let actorType: CpcTimelineActorType = "user";
          let pnlImpactStatus: string | null = "INCLUDED_PNL";
          let badgeLabel = "Posted";

          if (r.status === "draft") {
            eventType = "VOUCHER_DRAFT_CREATED";
            badgeLabel = "Draft";
            pnlImpactStatus = null;
          } else if (
            r.status === "reversed" ||
            r.status === "cancelled" ||
            r.is_cancelled ||
            r.voucher_subtype === "reversal"
          ) {
            eventType = "VOUCHER_REVERSED";
            badgeLabel = "Reversed";
          } else if (r.voucher_subtype === "stock_perpetual_journal") {
            if (r.reserved_key === "purchase_accounts") {
              eventType = "INVENTORY_RECLASS_POSTED";
              actorType = "system";
              pnlImpactStatus = "EXCLUDED_INVENTORY_RECLASS";
              badgeLabel = "Excluded from P&L";
            } else if (
              isCogsVoucherLine({
                reservedKey: r.reserved_key,
                nature: r.nature,
                ledgerName: r.ledger_name,
                voucherSubtype: r.voucher_subtype,
              })
            ) {
              eventType = "COGS_AUTO_POSTED";
              actorType = "system";
              pnlImpactStatus = "INCLUDED_PNL";
              badgeLabel = "COGS";
            }
          }

          const meta = getTitleAndBadge(eventType);
          synthesized.push({
            id: `pc-tx:${r.line_id}`,
            correlationId: `voucher:${r.reference_id ?? r.voucher_id}`,
            causalSeq: CAUSAL_EVENT_SEQ[eventType],
            eventType,
            category: "transaction",
            eventAt: eventAtIso,
            eventDate: toDateOnly(r.voucher_date, eventAtIso),
            voucherId: r.voucher_id,
            voucherNumber: r.voucher_number,
            voucherType: r.voucher_type,
            costCentreId: null,
            costCentreName: null,
            profitCentreId: opts.centreId,
            profitCentreName: centreName,
            title: meta.title,
            summary: `${r.voucher_number} — ${r.ledger_name}${r.party_name ? ` (${r.party_name})` : ""}`,
            badgeLabel,
            pnlImpactStatus,
            linkLabel: r.voucher_number,
            links: [
              {
                kind: "voucher",
                label: r.voucher_number,
                href: `/vouchers/${r.voucher_id}`,
              },
              {
                kind: "profit_centre",
                label: centreName,
                href: "/accounting/profit-centres",
              },
            ],
            diffSummary: null,
            actorName: resolveActorName(
              r.created_by,
              actorType,
              lookups.users,
              lookups.entityNames,
            ),
            actorType,
            amountFormatted: formatInrFromDecimalValue(lineAmt),
          });
        }
      }
    }

    // 3. Secondary Allocations (cost_reclassification + allocation_cycle_run) for Cost Centres
    if (wantAlloc && opts.dimension === "cost_centre") {
      const allocRows = await tx.execute<{
        id: string;
        run_id: string;
        cycle_name: string;
        from_cost_centre_id: string;
        to_cost_centre_id: string;
        amount_paise: number;
        period_month: string;
        effective_date: string;
        is_reversal: boolean;
        run_by: string;
        reversed_by: string | null;
        reverse_reason: string | null;
        created_at: string;
      }>(sql`
        SELECT
          cr.id::text,
          cr.run_id::text,
          ac.name AS cycle_name,
          cr.from_cost_centre_id::text,
          cr.to_cost_centre_id::text,
          cr.amount_paise::bigint,
          cr.period_month,
          cr.effective_date::text,
          cr.is_reversal,
          acr.run_by,
          acr.reversed_by,
          acr.reverse_reason,
          cr.created_at::text
        FROM cost_reclassification cr
        JOIN allocation_cycle_run acr ON acr.id = cr.run_id
        JOIN allocation_cycle ac ON ac.id = acr.cycle_id
        WHERE cr.company_id = ${scope.companyId}::uuid
          AND (
            cr.from_cost_centre_id = ${opts.centreId}::uuid
            OR cr.to_cost_centre_id = ${opts.centreId}::uuid
          )
        ORDER BY cr.effective_date DESC, cr.created_at DESC
        LIMIT 100
      `);

      for (const a of allocRows) {
        const fromName =
          lookups.costCentres.get(a.from_cost_centre_id)?.name ??
          "Sender Centre";
        const toName =
          lookups.costCentres.get(a.to_cost_centre_id)?.name ??
          "Receiver Centre";
        const eventType: CausalEventType = a.is_reversal
          ? "ALLOCATION_CYCLE_REVERSED"
          : "ALLOCATION_CYCLE_EXECUTED";
        const meta = getTitleAndBadge(eventType);
        const eventAtIso = toIsoTimestamp(a.created_at);
        const amt = formatInrFromPaise(a.amount_paise);

        synthesized.push({
          id: `alloc:${a.id}`,
          correlationId: `alloc-run:${a.run_id}`,
          causalSeq: CAUSAL_EVENT_SEQ[eventType],
          eventType,
          category: "allocation",
          eventAt: eventAtIso,
          eventDate: toDateOnly(a.effective_date, eventAtIso),
          voucherId: null,
          voucherNumber: null,
          voucherType: null,
          costCentreId: opts.centreId,
          costCentreName: centreName,
          profitCentreId: null,
          profitCentreName: null,
          title: meta.title,
          summary: a.is_reversal
            ? `Reversed allocation ${amt ?? ""} between ${fromName} and ${toName} (${a.cycle_name}, ${a.period_month})`
            : `Allocated ${amt ?? ""} from ${fromName} to ${toName} via ${a.cycle_name} (${a.period_month})`,
          badgeLabel: meta.badgeLabel,
          pnlImpactStatus: "INCLUDED_ALLOCATION",
          linkLabel: a.cycle_name,
          links: [
            {
              kind: "allocation_cycle",
              label: a.cycle_name,
              href: "/accounting/cost-allocation",
            },
          ],
          diffSummary: a.is_reversal ? a.reverse_reason : null,
          actorName: resolveActorName(
            a.is_reversal ? (a.reversed_by ?? a.run_by) : a.run_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted: amt,
        });
      }
    }

    // 4. Budget milestones for this centre
    if (wantBudget) {
      const budgetRows = await tx.execute<{
        budget_id: string;
        name: string;
        fiscal_year_name: string;
        version_label: string;
        status: string;
        approved_by: string | null;
        approved_at: string | null;
        created_by: string;
        created_at: string;
        total_paise: number;
      }>(sql`
        SELECT
          b.id::text AS budget_id,
          b.name,
          b.fiscal_year_name,
          b.version_label,
          b.status,
          b.approved_by,
          b.approved_at::text,
          b.created_by,
          b.created_at::text,
          COALESCE(SUM(bl.total_paise), 0)::bigint AS total_paise
        FROM budget b
        JOIN budget_line bl ON bl.budget_id = b.id
        WHERE b.company_id = ${scope.companyId}::uuid
          AND b.dimension = ${opts.dimension}
          AND bl.dimension_id = ${opts.centreId}::uuid
        GROUP BY b.id, b.name, b.fiscal_year_name, b.version_label, b.status,
                 b.approved_by, b.approved_at, b.created_by, b.created_at
        ORDER BY COALESCE(b.approved_at, b.created_at) DESC
        LIMIT 50
      `);

      for (const b of budgetRows) {
        const eventAtIso = toIsoTimestamp(b.approved_at ?? b.created_at);
        synthesized.push({
          id: `budget:${b.budget_id}:${opts.centreId}`,
          correlationId: `budget:${b.budget_id}`,
          causalSeq: CAUSAL_EVENT_SEQ.BUDGET_THRESHOLD_TRIGGERED,
          eventType: "BUDGET_THRESHOLD_TRIGGERED",
          category: "budget",
          eventAt: eventAtIso,
          eventDate: toDateOnly(null, eventAtIso),
          voucherId: null,
          voucherNumber: null,
          voucherType: null,
          costCentreId: opts.dimension === "cost_centre" ? opts.centreId : null,
          costCentreName: opts.dimension === "cost_centre" ? centreName : null,
          profitCentreId:
            opts.dimension === "profit_centre" ? opts.centreId : null,
          profitCentreName:
            opts.dimension === "profit_centre" ? centreName : null,
          title:
            b.status === "approved" || b.status === "locked"
              ? `Budget ${b.status === "locked" ? "Locked" : "Approved"}`
              : "Budget Configured",
          summary: `${b.name} (${b.fiscal_year_name}, ${b.version_label}) for ${centreName}`,
          badgeLabel:
            b.status === "locked"
              ? "Budget Locked"
              : b.status === "approved"
                ? "Budget Approved"
                : "Budget Draft",
          pnlImpactStatus: null,
          linkLabel: b.name,
          links: [
            {
              kind: "budget",
              label: b.name,
              href: "/accounting/budgets",
            },
          ],
          diffSummary: null,
          actorName: resolveActorName(
            b.approved_by ?? b.created_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted: formatInrFromPaise(b.total_paise),
        });
      }
    }

    // 5. Intelligence: derivation rules referencing this centre
    if (wantIntel && caps.hasDerivationRuleTable) {
      const ruleRows = await tx.execute<{
        id: string;
        rule_name: string;
        source: string;
        hit_count: number;
        created_by: string | null;
        created_at: string;
      }>(sql`
        SELECT
          id::text,
          rule_name,
          source,
          hit_count,
          created_by,
          created_at::text
        FROM cpc_derivation_rule
        WHERE company_id = ${scope.companyId}::uuid
          AND ${
            opts.dimension === "cost_centre"
              ? sql`cost_centre_id = ${opts.centreId}::uuid`
              : sql`profit_centre_id = ${opts.centreId}::uuid`
          }
        ORDER BY created_at DESC
        LIMIT 50
      `);

      for (const rl of ruleRows) {
        const isAi = rl.source === "learned" || rl.source === "ai";
        const eventType: CausalEventType = "RULE_CREATED_OR_PROMOTED";
        const eventAtIso = toIsoTimestamp(rl.created_at);
        synthesized.push({
          id: `rule:${rl.id}`,
          correlationId: `rule:${rl.id}`,
          causalSeq: CAUSAL_EVENT_SEQ[eventType],
          eventType,
          category: "intelligence",
          eventAt: eventAtIso,
          eventDate: toDateOnly(null, eventAtIso),
          voucherId: null,
          voucherNumber: null,
          voucherType: null,
          costCentreId: opts.dimension === "cost_centre" ? opts.centreId : null,
          costCentreName: opts.dimension === "cost_centre" ? centreName : null,
          profitCentreId:
            opts.dimension === "profit_centre" ? opts.centreId : null,
          profitCentreName:
            opts.dimension === "profit_centre" ? centreName : null,
          title: "Derivation Rule Promoted",
          summary: `Rule "${rl.rule_name}" maps postings to ${centreName} (${rl.hit_count} hits)`,
          badgeLabel: "Rule Promoted",
          pnlImpactStatus: null,
          linkLabel: rl.rule_name,
          links: [
            {
              kind: opts.dimension,
              label: centreName,
              href:
                opts.dimension === "cost_centre"
                  ? "/accounting/cost-centres"
                  : "/accounting/profit-centres",
            },
          ],
          diffSummary: null,
          actorName: resolveActorName(
            rl.created_by,
            isAi ? "ai" : "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: isAi ? "ai" : "user",
          amountFormatted: null,
        });
      }
    }

    const merged = mergeAndDeduplicateEvents(
      persistedDtos,
      synthesized,
      lookups,
    ).filter((ev) =>
      categoryFilter === "all" ? true : ev.category === categoryFilter,
    );

    merged.sort((a, b) => compareTimelineEvents(a, b, order));

    const page = merged.slice(offset, offset + limit);
    return {
      events: page,
      hasMore: offset + limit < merged.length,
    };
  });
}

/**
 * Company-wide filterable Controlling Activity Feed across all 5 categories
 * (`transaction`, `allocation`, `governance`, `budget`, `intelligence`).
 * Enforces Zero-UUID display and `limit`/`offset` pagination.
 */
export async function getGlobalControllingTimeline(
  scope: ReportScope,
  opts?: {
    fromDate?: IsoDate;
    toDate?: IsoDate;
    category?: CpcTimelineCategory | "all";
    search?: string;
    limit?: number;
    offset?: number;
  },
  customClient?: Sql,
): Promise<{
  events: CpcTimelineEventDto[];
  totalCount: number;
  hasMore: boolean;
}> {
  const client = customClient ?? pgClient;
  const limit = Math.max(1, Math.min(opts?.limit ?? 50, 200));
  const offset = Math.max(0, opts?.offset ?? 0);
  const categoryFilter = opts?.category ?? "all";
  const fromDate = opts?.fromDate;
  const toDate = opts?.toDate;
  const searchTerm = (opts?.search ?? "").trim().toLowerCase();

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [ccAccess, pcAccess, caps] = await Promise.all([
      getUserAllowedCentreScope(
        tx,
        scope.companyId,
        scope.userId,
        "cost_centre",
        "view",
      ),
      getUserAllowedCentreScope(
        tx,
        scope.companyId,
        scope.userId,
        "profit_centre",
        "view",
      ),
      getCpcSchemaCapsInTx(tx),
    ]);
    const lookups = await loadLookupMapsInTx(tx, scope.companyId, caps);

    const wantAll = categoryFilter === "all";
    const wantTx = wantAll || categoryFilter === "transaction";
    const wantAlloc = wantAll || categoryFilter === "allocation";
    const wantGov = wantAll || categoryFilter === "governance";
    const wantBudget = wantAll || categoryFilter === "budget";
    const wantIntel = wantAll || categoryFilter === "intelligence";

    const persistedRows = caps.hasTimelineEventTable
      ? await tx.execute<PersistedTimelineRow>(sql`
          SELECT
            te.id::text,
            te.correlation_id,
            te.causal_seq,
            te.event_type,
            te.category,
            te.event_at::text,
            te.event_date::text,
            te.voucher_id::text,
            v.voucher_number,
            v.voucher_type,
            v.total_amount::text AS voucher_total_amount,
            te.cost_centre_id::text,
            te.profit_centre_id::text,
            te.summary,
            te.pnl_impact_status,
            te.entity_refs_json,
            te.diff_json,
            te.actor_id,
            te.actor_type
          FROM cpc_timeline_event te
          LEFT JOIN voucher v ON v.id = te.voucher_id
          WHERE te.company_id = ${scope.companyId}::uuid
            ${!wantAll ? sql`AND te.category = ${categoryFilter}` : sql``}
            ${fromDate ? sql`AND COALESCE(te.event_date, te.event_at::date) >= ${fromDate}::date` : sql``}
            ${toDate ? sql`AND COALESCE(te.event_date, te.event_at::date) <= ${toDate}::date` : sql``}
          ORDER BY te.event_at DESC, te.causal_seq ASC
          LIMIT 300
        `)
      : [];

    const persistedDtos = persistedRows.map((row) =>
      mapPersistedRowToDto(row, lookups),
    );
    const synthesized: CpcTimelineEventDto[] = [];

    // 1. Transactions & Reclassifications
    if (wantTx || wantAlloc) {
      const txRows = await tx.execute<{
        voucher_id: string;
        voucher_number: string;
        voucher_type: string;
        voucher_subtype: string | null;
        reference_id: string | null;
        status: string;
        is_cancelled: boolean;
        party_name: string | null;
        voucher_date: string;
        total_amount: string;
        created_by: string;
        created_at: string;
        cost_centre_id: string | null;
        profit_centre_id: string | null;
      }>(sql`
        SELECT
          v.id::text AS voucher_id,
          v.voucher_number,
          v.voucher_type,
          v.voucher_subtype,
          v.reference_id::text,
          v.status,
          v.is_cancelled,
          v.party_name,
          v.date::text AS voucher_date,
          v.total_amount::text,
          v.created_by,
          v.created_at::text,
          COALESCE(
            v.default_cost_centre_id,
            (
              SELECT cca.cost_centre_id
              FROM cost_centre_allocation cca
              WHERE cca.company_id = v.company_id
                AND cca.voucher_id = v.id
                AND cca.superseded_by IS NULL
              ORDER BY cca.created_at ASC
              LIMIT 1
            )
          )::text AS cost_centre_id,
          COALESCE(
            v.default_profit_centre_id,
            (
              SELECT vl.profit_centre_id
              FROM voucher_line vl
              WHERE vl.company_id = v.company_id
                AND vl.voucher_id = v.id
                AND vl.profit_centre_id IS NOT NULL
              ORDER BY vl.created_at ASC
              LIMIT 1
            )
          )::text AS profit_centre_id
        FROM voucher v
        WHERE v.company_id = ${scope.companyId}::uuid
          ${fromDate ? sql`AND v.date >= ${fromDate}::date` : sql``}
          ${toDate ? sql`AND v.date <= ${toDate}::date` : sql``}
          AND (
            v.default_cost_centre_id IS NOT NULL
            OR v.default_profit_centre_id IS NOT NULL
            OR v.voucher_subtype IN ('stock_perpetual_journal', 'stock_perpetual_journal_reversal')
            OR EXISTS (
              SELECT 1 FROM cost_centre_allocation cca
              WHERE cca.company_id = v.company_id AND cca.voucher_id = v.id
            )
            OR EXISTS (
              SELECT 1 FROM voucher_line vl
              WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id AND vl.profit_centre_id IS NOT NULL
            )
          )
        ORDER BY v.date DESC, v.created_at DESC
        LIMIT 200
      `);

      const txVoucherIds = txRows.map((r) => r.voucher_id);
      for (const r of txRows) {
        lookups.entityNames.set(r.voucher_id.toLowerCase(), r.voucher_number);
      }
      const lineMetaMap = await loadVoucherLineContextInTx(
        tx,
        scope.companyId,
        txVoucherIds,
        caps,
        lookups,
      );

      for (const r of txRows) {
        if (!wantTx) continue;
        const metaLine = lineMetaMap.get(r.voucher_id);
        const ccId = metaLine?.costCentreId ?? r.cost_centre_id;
        const pcId = metaLine?.profitCentreId ?? r.profit_centre_id;
        const ccName = ccId
          ? (lookups.costCentres.get(ccId)?.name ?? null)
          : null;
        const pcName = pcId
          ? (lookups.profitCentres.get(pcId)?.name ?? null)
          : null;

        let eventType: CausalEventType = "VOUCHER_POSTED";
        let actorType: CpcTimelineActorType = "user";
        let pnlImpactStatus: string | null = "INCLUDED_PNL";
        let badgeLabel = "Posted";

        if (r.status === "draft") {
          eventType = "VOUCHER_DRAFT_CREATED";
          badgeLabel = "Draft";
          pnlImpactStatus = null;
        } else if (
          r.status === "reversed" ||
          r.status === "cancelled" ||
          r.is_cancelled ||
          r.voucher_subtype === "reversal" ||
          r.voucher_subtype === "stock_perpetual_journal_reversal"
        ) {
          eventType = "VOUCHER_REVERSED";
          badgeLabel = "Reversed";
        } else if (r.voucher_subtype === "stock_perpetual_journal") {
          if (metaLine?.hasPurchaseAccount) {
            eventType = "INVENTORY_RECLASS_POSTED";
            actorType = "system";
            pnlImpactStatus = "EXCLUDED_INVENTORY_RECLASS";
            badgeLabel = "Excluded from P&L";
          } else if (metaLine?.hasCogsLedger) {
            eventType = "COGS_AUTO_POSTED";
            actorType = "system";
            pnlImpactStatus = "INCLUDED_PNL";
            badgeLabel = "COGS";
          }
        }

        const meta = getTitleAndBadge(eventType);
        const eventAtIso = toIsoTimestamp(r.created_at);
        const links: CpcTimelineLink[] = [
          {
            kind: "voucher",
            label: r.voucher_number,
            href: `/vouchers/${r.voucher_id}`,
          },
        ];
        if (ccName) {
          links.push({
            kind: "cost_centre",
            label: ccName,
            href: "/accounting/cost-centres",
          });
        }
        if (pcName) {
          links.push({
            kind: "profit_centre",
            label: pcName,
            href: "/accounting/profit-centres",
          });
        }

        synthesized.push({
          id: `global-tx:${r.voucher_id}`,
          correlationId: `voucher:${r.reference_id ?? r.voucher_id}`,
          causalSeq: CAUSAL_EVENT_SEQ[eventType],
          eventType,
          category: "transaction",
          eventAt: eventAtIso,
          eventDate: toDateOnly(r.voucher_date, eventAtIso),
          voucherId: r.voucher_id,
          voucherNumber: r.voucher_number,
          voucherType: r.voucher_type,
          costCentreId: ccId,
          costCentreName: ccName,
          profitCentreId: pcId,
          profitCentreName: pcName,
          title: meta.title,
          summary: `${voucherTypeDisplay(r.voucher_type)} ${r.voucher_number}${r.party_name ? ` — ${r.party_name}` : ""}`,
          badgeLabel,
          pnlImpactStatus,
          linkLabel: r.voucher_number,
          links,
          diffSummary: null,
          actorName: resolveActorName(
            r.created_by,
            actorType,
            lookups.users,
            lookups.entityNames,
          ),
          actorType,
          amountFormatted: formatInrFromDecimalValue(r.total_amount),
        });
      }
    }

    // 2. Allocations (Allocation Cycle Runs + Reclassifications + Internal Order Settlements)
    if (wantAlloc) {
      const [cycleRunRows, reclassRows, ioSettlementRows] = await Promise.all([
        tx.execute<{
          id: string;
          cycle_name: string;
          period_month: string;
          status: string;
          total_allocated_paise: number;
          run_by: string;
          reversed_by: string | null;
          reversed_at: string | null;
          reverse_reason: string | null;
          created_at: string;
        }>(sql`
          SELECT
            acr.id::text,
            ac.name AS cycle_name,
            acr.period_month,
            acr.status,
            acr.total_allocated_paise::bigint,
            acr.run_by,
            acr.reversed_by,
            acr.reversed_at::text,
            acr.reverse_reason,
            acr.created_at::text
          FROM allocation_cycle_run acr
          JOIN allocation_cycle ac ON ac.id = acr.cycle_id
          WHERE acr.company_id = ${scope.companyId}::uuid
            ${fromDate ? sql`AND acr.created_at::date >= ${fromDate}::date` : sql``}
            ${toDate ? sql`AND acr.created_at::date <= ${toDate}::date` : sql``}
          ORDER BY acr.created_at DESC
          LIMIT 100
        `),
        tx.execute<{
          id: string;
          voucher_id: string;
          voucher_number: string;
          voucher_type: string;
          voucher_date: string;
          cost_centre_id: string | null;
          cost_centre_name: string | null;
          amount_paise: number;
          version: number;
          reclassify_reason: string | null;
          created_by: string | null;
          created_at: string;
        }>(sql`
          SELECT
            cca.id::text,
            cca.voucher_id::text,
            v.voucher_number,
            v.voucher_type,
            v.date::text AS voucher_date,
            cca.cost_centre_id::text,
            cca.cost_centre_name,
            cca.amount_paise::bigint,
            cca.version,
            cca.reclassify_reason,
            cca.created_by,
            cca.created_at::text
          FROM cost_centre_allocation cca
          JOIN voucher v ON v.id = cca.voucher_id
          WHERE cca.company_id = ${scope.companyId}::uuid
            AND cca.version > 1
            ${fromDate ? sql`AND v.date >= ${fromDate}::date` : sql``}
            ${toDate ? sql`AND v.date <= ${toDate}::date` : sql``}
          ORDER BY cca.created_at DESC
          LIMIT 100
        `),
        caps.hasInternalOrderTable
          ? tx.execute<{
              id: string;
              order_id: string;
              order_code: string;
              order_name: string;
              period_month: string;
              total_settled_paise: number;
              status: string;
              reversed_at: string | null;
              created_by: string | null;
              created_at: string;
            }>(sql`
              SELECT
                s.id::text,
                s.order_id::text,
                o.code AS order_code,
                o.name AS order_name,
                s.period_month,
                s.total_settled_paise::bigint,
                s.status,
                s.reversed_at::text,
                s.created_by,
                s.created_at::text
              FROM cpc_internal_order_settlement s
              JOIN cpc_internal_order o ON o.id = s.order_id
              WHERE s.company_id = ${scope.companyId}::uuid
                ${fromDate ? sql`AND s.created_at::date >= ${fromDate}::date` : sql``}
                ${toDate ? sql`AND s.created_at::date <= ${toDate}::date` : sql``}
              ORDER BY s.created_at DESC
              LIMIT 50
            `)
          : Promise.resolve([]),
      ]);

      for (const run of cycleRunRows) {
        const amt = formatInrFromPaise(run.total_allocated_paise);
        const runAtIso = toIsoTimestamp(run.created_at);
        synthesized.push({
          id: `global-alloc-run:${run.id}`,
          correlationId: `alloc-run:${run.id}`,
          causalSeq: CAUSAL_EVENT_SEQ.ALLOCATION_CYCLE_EXECUTED,
          eventType: "ALLOCATION_CYCLE_EXECUTED",
          category: "allocation",
          eventAt: runAtIso,
          eventDate: toDateOnly(null, runAtIso),
          voucherId: null,
          voucherNumber: null,
          voucherType: null,
          costCentreId: null,
          costCentreName: null,
          profitCentreId: null,
          profitCentreName: null,
          title: "Allocation Cycle Executed",
          summary: `Cycle "${run.cycle_name}" allocated ${amt ?? ""} for ${run.period_month}`,
          badgeLabel: "Allocation Run",
          pnlImpactStatus: "INCLUDED_ALLOCATION",
          linkLabel: run.cycle_name,
          links: [
            {
              kind: "allocation_cycle",
              label: run.cycle_name,
              href: "/accounting/cost-allocation",
            },
          ],
          diffSummary: null,
          actorName: resolveActorName(
            run.run_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted: amt,
        });

        if (run.status === "reversed" && run.reversed_at) {
          const revIso = toIsoTimestamp(run.reversed_at);
          synthesized.push({
            id: `global-alloc-rev:${run.id}`,
            correlationId: `alloc-run:${run.id}`,
            causalSeq: CAUSAL_EVENT_SEQ.ALLOCATION_CYCLE_REVERSED,
            eventType: "ALLOCATION_CYCLE_REVERSED",
            category: "allocation",
            eventAt: revIso,
            eventDate: toDateOnly(null, revIso),
            voucherId: null,
            voucherNumber: null,
            voucherType: null,
            costCentreId: null,
            costCentreName: null,
            profitCentreId: null,
            profitCentreName: null,
            title: "Allocation Cycle Reversed",
            summary: `Reversed allocation cycle "${run.cycle_name}" (${run.period_month})`,
            badgeLabel: "Allocation Reversed",
            pnlImpactStatus: "INCLUDED_ALLOCATION",
            linkLabel: run.cycle_name,
            links: [
              {
                kind: "allocation_cycle",
                label: run.cycle_name,
                href: "/accounting/cost-allocation",
              },
            ],
            diffSummary: run.reverse_reason ?? null,
            actorName: resolveActorName(
              run.reversed_by ?? run.run_by,
              "user",
              lookups.users,
              lookups.entityNames,
            ),
            actorType: "user",
            amountFormatted: amt,
          });
        }
      }

      for (const rc of reclassRows) {
        const ccName =
          (rc.cost_centre_id
            ? lookups.costCentres.get(rc.cost_centre_id)?.name
            : null) ??
          rc.cost_centre_name ??
          "Cost Centre";
        const eventAtIso = toIsoTimestamp(rc.created_at);
        synthesized.push({
          id: `global-reclass:${rc.id}`,
          correlationId: `voucher:${rc.voucher_id}`,
          causalSeq: CAUSAL_EVENT_SEQ.RECLASSIFICATION_POSTED,
          eventType: "RECLASSIFICATION_POSTED",
          category: "allocation",
          eventAt: eventAtIso,
          eventDate: toDateOnly(rc.voucher_date, eventAtIso),
          voucherId: rc.voucher_id,
          voucherNumber: rc.voucher_number,
          voucherType: rc.voucher_type,
          costCentreId: rc.cost_centre_id,
          costCentreName: ccName,
          profitCentreId: null,
          profitCentreName: null,
          title: "Centre Reclassification",
          summary: `${rc.voucher_number} reclassified to ${ccName} (v${rc.version})`,
          badgeLabel: "Reclassified",
          pnlImpactStatus: "INCLUDED_PNL",
          linkLabel: rc.voucher_number,
          links: [
            {
              kind: "voucher",
              label: rc.voucher_number,
              href: `/vouchers/${rc.voucher_id}`,
            },
            {
              kind: "cost_centre",
              label: ccName,
              href: "/accounting/cost-centres",
            },
          ],
          diffSummary: rc.reclassify_reason ?? null,
          actorName: resolveActorName(
            rc.created_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted: formatInrFromPaise(rc.amount_paise),
        });
      }

      for (const s of ioSettlementRows) {
        const isRev = s.status === "reversed" && s.reversed_at != null;
        const eventType: CausalEventType = isRev
          ? "INTERNAL_ORDER_SETTLEMENT_REVERSED"
          : "INTERNAL_ORDER_SETTLED";
        const meta = getTitleAndBadge(eventType);
        const eventAtIso = toIsoTimestamp(isRev ? s.reversed_at : s.created_at);
        const amt = formatInrFromPaise(s.total_settled_paise);
        synthesized.push({
          id: `global-io:${s.id}`,
          correlationId: `internal-order:${s.order_id}`,
          causalSeq: CAUSAL_EVENT_SEQ[eventType],
          eventType,
          category: "allocation",
          eventAt: eventAtIso,
          eventDate: toDateOnly(null, eventAtIso),
          voucherId: null,
          voucherNumber: null,
          voucherType: null,
          costCentreId: null,
          costCentreName: null,
          profitCentreId: null,
          profitCentreName: null,
          title: meta.title,
          summary: `Internal Order ${s.order_code} (${s.order_name}) ${isRev ? "settlement reversed" : "settled"} for ${s.period_month}`,
          badgeLabel: meta.badgeLabel,
          pnlImpactStatus: "INCLUDED_ALLOCATION",
          linkLabel: s.order_code,
          links: [
            {
              kind: "internal_order",
              label: `${s.order_code} — ${s.order_name}`,
              href: "/accounting/cost-allocation",
            },
          ],
          diffSummary: null,
          actorName: resolveActorName(
            s.created_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted: amt,
        });
      }
    }

    // 3. Governance (cc_pc_master_audit_log + master audit_log entries)
    if (wantGov && caps.hasMasterAuditLogTable) {
      const govRows = await tx.execute<{
        id: string;
        dimension: "cost_centre" | "profit_centre";
        centre_id: string;
        field_name: string;
        old_value: string | null;
        new_value: string | null;
        effective_date: string | null;
        changed_by: string;
        changed_at: string;
      }>(sql`
        SELECT
          id::text,
          dimension,
          centre_id::text,
          field_name,
          old_value,
          new_value,
          effective_date::text,
          changed_by,
          changed_at::text
        FROM cc_pc_master_audit_log
        WHERE company_id = ${scope.companyId}::uuid
          ${fromDate ? sql`AND COALESCE(effective_date, changed_at::date) >= ${fromDate}::date` : sql``}
          ${toDate ? sql`AND COALESCE(effective_date, changed_at::date) <= ${toDate}::date` : sql``}
        ORDER BY changed_at DESC
        LIMIT 150
      `);

      for (const g of govRows) {
        const isCc = g.dimension === "cost_centre";
        const centreName = isCc
          ? (lookups.costCentres.get(g.centre_id)?.name ?? "Cost Centre")
          : (lookups.profitCentres.get(g.centre_id)?.name ?? "Profit Centre");

        let eventType: CausalEventType = "MASTER_UPDATED";
        if (g.field_name === "lifecycle_state") eventType = "LIFECYCLE_CHANGED";
        else if (g.field_name === "parent_id") eventType = "HIERARCHY_MOVED";
        else if (g.field_name === "valid_from" || g.field_name === "valid_to")
          eventType = "VALIDITY_CHANGED";
        else if (g.field_name.startsWith("lock_")) eventType = "LOCK_UPDATED";

        const meta = getTitleAndBadge(eventType);
        const diffSummary = `${formatFieldLabel(g.field_name)}: ${formatHumanValue(g.old_value, lookups, g.field_name)} → ${formatHumanValue(g.new_value, lookups, g.field_name)}`;
        const eventAtIso = toIsoTimestamp(g.changed_at);

        synthesized.push({
          id: `global-gov:${g.id}`,
          correlationId: `master:${g.dimension}:${g.centre_id}`,
          causalSeq: CAUSAL_EVENT_SEQ[eventType],
          eventType,
          category: "governance",
          eventAt: eventAtIso,
          eventDate: toDateOnly(g.effective_date, eventAtIso),
          voucherId: null,
          voucherNumber: null,
          voucherType: null,
          costCentreId: isCc ? g.centre_id : null,
          costCentreName: isCc ? centreName : null,
          profitCentreId: isCc ? null : g.centre_id,
          profitCentreName: isCc ? null : centreName,
          title: meta.title,
          summary: `${centreName} — ${diffSummary}`,
          badgeLabel: meta.badgeLabel,
          pnlImpactStatus: null,
          linkLabel: centreName,
          links: [
            {
              kind: g.dimension,
              label: centreName,
              href: isCc
                ? "/accounting/cost-centres"
                : "/accounting/profit-centres",
            },
          ],
          diffSummary,
          actorName: resolveActorName(
            g.changed_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted: null,
        });
      }
    }

    // 4. Budget events
    if (wantBudget) {
      const budgetRows = await tx.execute<{
        id: string;
        name: string;
        fiscal_year_name: string;
        dimension: "cost_centre" | "profit_centre";
        version_label: string;
        status: string;
        approved_by: string | null;
        approved_at: string | null;
        created_by: string;
        created_at: string;
        total_paise: number;
      }>(sql`
        SELECT
          b.id::text,
          b.name,
          b.fiscal_year_name,
          b.dimension,
          b.version_label,
          b.status,
          b.approved_by,
          b.approved_at::text,
          b.created_by,
          b.created_at::text,
          COALESCE(SUM(bl.total_paise), 0)::bigint AS total_paise
        FROM budget b
        LEFT JOIN budget_line bl ON bl.budget_id = b.id
        WHERE b.company_id = ${scope.companyId}::uuid
          ${fromDate ? sql`AND COALESCE(b.approved_at, b.created_at)::date >= ${fromDate}::date` : sql``}
          ${toDate ? sql`AND COALESCE(b.approved_at, b.created_at)::date <= ${toDate}::date` : sql``}
        GROUP BY b.id, b.name, b.fiscal_year_name, b.dimension, b.version_label,
                 b.status, b.approved_by, b.approved_at, b.created_by, b.created_at
        ORDER BY COALESCE(b.approved_at, b.created_at) DESC
        LIMIT 80
      `);

      for (const b of budgetRows) {
        const eventAtIso = toIsoTimestamp(b.approved_at ?? b.created_at);
        synthesized.push({
          id: `global-budget:${b.id}`,
          correlationId: `budget:${b.id}`,
          causalSeq: CAUSAL_EVENT_SEQ.BUDGET_THRESHOLD_TRIGGERED,
          eventType: "BUDGET_THRESHOLD_TRIGGERED",
          category: "budget",
          eventAt: eventAtIso,
          eventDate: toDateOnly(null, eventAtIso),
          voucherId: null,
          voucherNumber: null,
          voucherType: null,
          costCentreId: null,
          costCentreName: null,
          profitCentreId: null,
          profitCentreName: null,
          title:
            b.status === "locked"
              ? "Budget Locked"
              : b.status === "approved"
                ? "Budget Approved"
                : "Budget Created",
          summary: `${b.name} (${b.fiscal_year_name}, ${b.version_label})`,
          badgeLabel:
            b.status === "locked"
              ? "Budget Locked"
              : b.status === "approved"
                ? "Budget Approved"
                : "Budget Draft",
          pnlImpactStatus: null,
          linkLabel: b.name,
          links: [
            {
              kind: "budget",
              label: b.name,
              href: "/accounting/budgets",
            },
          ],
          diffSummary: null,
          actorName: resolveActorName(
            b.approved_by ?? b.created_by,
            "user",
            lookups.users,
            lookups.entityNames,
          ),
          actorType: "user",
          amountFormatted: formatInrFromPaise(b.total_paise),
        });
      }
    }

    // 5. Intelligence (Derivation rules & learned behavior patterns)
    if (wantIntel) {
      if (caps.hasDerivationRuleTable) {
        const ruleRows = await tx.execute<{
          id: string;
          rule_name: string;
          cost_centre_id: string | null;
          profit_centre_id: string | null;
          source: string;
          hit_count: number;
          created_by: string | null;
          created_at: string;
        }>(sql`
          SELECT
            id::text,
            rule_name,
            cost_centre_id::text,
            profit_centre_id::text,
            source,
            hit_count,
            created_by,
            created_at::text
          FROM cpc_derivation_rule
          WHERE company_id = ${scope.companyId}::uuid
            ${fromDate ? sql`AND created_at::date >= ${fromDate}::date` : sql``}
            ${toDate ? sql`AND created_at::date <= ${toDate}::date` : sql``}
          ORDER BY created_at DESC
          LIMIT 80
        `);

        for (const rl of ruleRows) {
          const ccName = rl.cost_centre_id
            ? (lookups.costCentres.get(rl.cost_centre_id)?.name ?? null)
            : null;
          const pcName = rl.profit_centre_id
            ? (lookups.profitCentres.get(rl.profit_centre_id)?.name ?? null)
            : null;
          const isAi = rl.source === "learned" || rl.source === "ai";
          const eventAtIso = toIsoTimestamp(rl.created_at);
          synthesized.push({
            id: `global-rule:${rl.id}`,
            correlationId: `rule:${rl.id}`,
            causalSeq: CAUSAL_EVENT_SEQ.RULE_CREATED_OR_PROMOTED,
            eventType: "RULE_CREATED_OR_PROMOTED",
            category: "intelligence",
            eventAt: eventAtIso,
            eventDate: toDateOnly(null, eventAtIso),
            voucherId: null,
            voucherNumber: null,
            voucherType: null,
            costCentreId: rl.cost_centre_id,
            costCentreName: ccName,
            profitCentreId: rl.profit_centre_id,
            profitCentreName: pcName,
            title: "Derivation Rule Promoted",
            summary: `Rule "${rl.rule_name}"${ccName ? ` → ${ccName}` : ""}${pcName ? ` / ${pcName}` : ""} (${rl.hit_count} hits)`,
            badgeLabel: "Rule Promoted",
            pnlImpactStatus: null,
            linkLabel: rl.rule_name,
            links: [
              ...(ccName
                ? [
                    {
                      kind: "cost_centre",
                      label: ccName,
                      href: "/accounting/cost-centres",
                    },
                  ]
                : []),
              ...(pcName
                ? [
                    {
                      kind: "profit_centre",
                      label: pcName,
                      href: "/accounting/profit-centres",
                    },
                  ]
                : []),
            ],
            diffSummary: null,
            actorName: resolveActorName(
              rl.created_by,
              isAi ? "ai" : "user",
              lookups.users,
              lookups.entityNames,
            ),
            actorType: isAi ? "ai" : "user",
            amountFormatted: null,
          });
        }
      }

      if (caps.hasBehaviorPatternTable) {
        const patRows = await tx.execute<{
          id: string;
          voucher_type: string;
          suggested_field: string;
          suggested_target_id: string;
          suggested_label: string;
          hit_count: number;
          last_used_at: string;
        }>(sql`
          SELECT
            id::text,
            voucher_type,
            suggested_field,
            suggested_target_id,
            suggested_label,
            hit_count,
            last_used_at::text
          FROM cpc_behavior_pattern
          WHERE company_id = ${scope.companyId}::uuid
            ${fromDate ? sql`AND last_used_at::date >= ${fromDate}::date` : sql``}
            ${toDate ? sql`AND last_used_at::date <= ${toDate}::date` : sql``}
          ORDER BY last_used_at DESC
          LIMIT 60
        `);

        for (const p of patRows) {
          const isCc = p.suggested_field === "cost_centre";
          const isPc = p.suggested_field === "profit_centre";
          const resolvedLabel =
            (isCc
              ? lookups.costCentres.get(p.suggested_target_id)?.name
              : isPc
                ? lookups.profitCentres.get(p.suggested_target_id)?.name
                : null) ?? p.suggested_label;
          const eventAtIso = toIsoTimestamp(p.last_used_at);
          synthesized.push({
            id: `global-pattern:${p.id}`,
            correlationId: `pattern:${p.id}`,
            causalSeq: CAUSAL_EVENT_SEQ.AI_SUGGESTION_ACCEPTED,
            eventType: "AI_SUGGESTION_ACCEPTED",
            category: "intelligence",
            eventAt: eventAtIso,
            eventDate: toDateOnly(null, eventAtIso),
            voucherId: null,
            voucherNumber: null,
            voucherType: p.voucher_type === "*" ? null : p.voucher_type,
            costCentreId: isCc ? p.suggested_target_id : null,
            costCentreName: isCc ? resolvedLabel : null,
            profitCentreId: isPc ? p.suggested_target_id : null,
            profitCentreName: isPc ? resolvedLabel : null,
            title: "AI Suggestion Accepted",
            summary: `Learned ${p.suggested_field.replace(/_/g, " ")} preference: ${resolvedLabel} (${p.hit_count} confirmations)`,
            badgeLabel: "AI Applied",
            pnlImpactStatus: null,
            linkLabel: resolvedLabel,
            links: [
              ...(isCc
                ? [
                    {
                      kind: "cost_centre",
                      label: resolvedLabel,
                      href: "/accounting/cost-centres",
                    },
                  ]
                : []),
              ...(isPc
                ? [
                    {
                      kind: "profit_centre",
                      label: resolvedLabel,
                      href: "/accounting/profit-centres",
                    },
                  ]
                : []),
            ],
            diffSummary: null,
            actorName: "Coridawn AI",
            actorType: "ai",
            amountFormatted: null,
          });
        }
      }
    }

    const merged = mergeAndDeduplicateEvents(
      persistedDtos,
      synthesized,
      lookups,
    ).filter((ev) => {
      if (categoryFilter !== "all" && ev.category !== categoryFilter) {
        return false;
      }
      if (
        ccAccess.restricted &&
        ev.costCentreId &&
        !ccAccess.allowedIds.has(ev.costCentreId)
      ) {
        return false;
      }
      if (
        pcAccess.restricted &&
        ev.profitCentreId &&
        !pcAccess.allowedIds.has(ev.profitCentreId)
      ) {
        return false;
      }
      const d = ev.eventDate ?? ev.eventAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      if (searchTerm.length > 0) {
        const hay = [
          ev.title,
          ev.summary,
          ev.badgeLabel,
          ev.voucherNumber ?? "",
          ev.costCentreName ?? "",
          ev.profitCentreName ?? "",
          ev.actorName,
          ev.linkLabel,
          ev.diffSummary ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(searchTerm)) return false;
      }
      return true;
    });

    merged.sort((a, b) => compareTimelineEvents(a, b, "newest"));

    const totalCount = merged.length;
    const page = merged.slice(offset, offset + limit);
    return {
      events: page,
      totalCount,
      hasMore: offset + limit < totalCount,
    };
  });
}
