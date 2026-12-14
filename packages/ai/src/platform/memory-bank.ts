import {
  createHeaderSanitizingFetch,
  sanitizeApiKey,
  sanitizeHttpHeaderValue,
} from "../env-sanitize";
import { getScoutModelConfig, getVertexAccessToken } from "../sdk/provider";

export interface TenantMemoryRecord {
  id: string;
  companyId: string;
  fact: string;
  category: "ledger_mapping" | "ca_preference" | "tax_rule" | "general";
  updatedAt: string;
}

export interface SessionStateSnapshot {
  sessionId: string;
  companyId: string;
  state: Record<string, unknown>;
  updatedAt: string;
}

export interface GeminiMemoryBankClient {
  mode: "vertex_memory_bank" | "local_tenant_store";
  resourceName: string | null;
  retrieveTenantMemories: (
    companyId: string,
    query: string,
    limit?: number,
  ) => Promise<TenantMemoryRecord[]>;
  storeTenantMemory: (
    companyId: string,
    input: {
      fact: string;
      category?: TenantMemoryRecord["category"];
    },
  ) => Promise<TenantMemoryRecord>;
  persistSessionState: (
    companyId: string,
    sessionId: string,
    state: Record<string, unknown>,
  ) => Promise<SessionStateSnapshot>;
  getSessionState: (
    companyId: string,
    sessionId: string,
  ) => SessionStateSnapshot | null;
}

const localMemoriesByCompany = new Map<string, TenantMemoryRecord[]>();
const localSessionsByCompany = new Map<
  string,
  Map<string, SessionStateSnapshot>
>();

/** Normalizes `INDI_AGENT_ENGINE_RESOURCE` and parses project/location metadata when present. */
export function resolveAgentEngineResource(
  env: NodeJS.ProcessEnv = process.env,
): {
  configured: boolean;
  resourceName: string | null;
  location: string;
  warning: string | null;
} {
  const res = sanitizeApiKey(
    env.INDI_AGENT_ENGINE_RESOURCE,
    "INDI_AGENT_ENGINE_RESOURCE",
  );
  if (!res.value) {
    return {
      configured: false,
      resourceName: null,
      location:
        (env.GOOGLE_VERTEX_LOCATION ?? "asia-south1").trim() || "asia-south1",
      warning: res.warning,
    };
  }
  const locMatch = /locations\/([a-z0-9-]+)/i.exec(res.value);
  return {
    configured: true,
    resourceName: res.value,
    location:
      locMatch?.[1] ||
      (env.GOOGLE_VERTEX_LOCATION ?? "asia-south1").trim() ||
      "asia-south1",
    warning: null,
  };
}

/**
 * Gemini Platform Agent Engine Sessions & Memory Bank client.
 * When `INDI_AGENT_ENGINE_RESOURCE` + Vertex ADC are active, syncs memories/sessions to GCP
 * with strict `companyId` scoping and always keeps an isolated in-process tenant cache/fallback.
 */
export function createGeminiMemoryBankClient(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): GeminiMemoryBankClient {
  const safeFetch = createHeaderSanitizingFetch(fetchImpl);
  const engine = resolveAgentEngineResource(env);
  const cfg = getScoutModelConfig(env);
  const useRemote = Boolean(engine.configured && cfg.vertexConfigured);

  return {
    mode: useRemote ? "vertex_memory_bank" : "local_tenant_store",
    resourceName: engine.resourceName,

    async retrieveTenantMemories(companyId, query, limit = 5) {
      if (!companyId) return [];
      const localList = localMemoriesByCompany.get(companyId) ?? [];

      if (useRemote && engine.resourceName) {
        try {
          const token = await getVertexAccessToken();
          const url = `https://${engine.location}-aiplatform.googleapis.com/v1beta1/${engine.resourceName}/memories:retrieve`;
          const res = await safeFetch(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: sanitizeHttpHeaderValue(`Bearer ${token}`),
            },
            body: JSON.stringify({
              scope: { company_id: companyId },
              similaritySearchParams: {
                searchQuery: query.slice(0, 500),
                topK: limit,
              },
            }),
            signal: AbortSignal.timeout(4_000),
          });
          if (res.ok) {
            const json = (await res.json()) as {
              retrievedMemories?: Array<{
                memory?: {
                  name?: string;
                  fact?: string;
                  scope?: { company_id?: string };
                  updateTime?: string;
                };
              }>;
            };
            const remoteRows = (json.retrievedMemories ?? [])
              .map((entry) => entry.memory)
              .filter(
                (m): m is NonNullable<typeof m> =>
                  Boolean(m?.fact) &&
                  (!m?.scope?.company_id || m.scope.company_id === companyId),
              )
              .slice(0, limit)
              .map((m, idx) => ({
                id: m.name ?? `remote-${idx}`,
                companyId,
                fact: m.fact!,
                category: "general" as const,
                updatedAt: m.updateTime ?? new Date().toISOString(),
              }));
            if (remoteRows.length > 0) return remoteRows;
          }
        } catch {
          // Graceful fallback to tenant-local store
        }
      }

      const terms = query
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 2);
      const ranked = localList
        .map((m) => ({
          m,
          score: terms.reduce(
            (acc, t) => (m.fact.toLowerCase().includes(t) ? acc + 1 : acc),
            0,
          ),
        }))
        .sort((a, b) => b.score - a.score);
      return ranked.slice(0, limit).map((r) => r.m);
    },

    async storeTenantMemory(companyId, input) {
      if (!companyId) {
        throw new Error("companyId is required to store tenant memory.");
      }
      const record: TenantMemoryRecord = {
        id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        companyId,
        fact: input.fact.trim().slice(0, 1000),
        category: input.category ?? "general",
        updatedAt: new Date().toISOString(),
      };
      const existing = localMemoriesByCompany.get(companyId) ?? [];
      const deduped = [
        record,
        ...existing.filter((item) => item.fact !== record.fact),
      ].slice(0, 50);
      localMemoriesByCompany.set(companyId, deduped);

      if (useRemote && engine.resourceName) {
        try {
          const token = await getVertexAccessToken();
          const url = `https://${engine.location}-aiplatform.googleapis.com/v1beta1/${engine.resourceName}/memories`;
          await safeFetch(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: sanitizeHttpHeaderValue(`Bearer ${token}`),
            },
            body: JSON.stringify({
              scope: { company_id: companyId },
              fact: `[${record.category}] ${record.fact}`,
            }),
            signal: AbortSignal.timeout(4_000),
          });
        } catch {
          // Non-fatal: already safely retained in tenant-isolated store
        }
      }

      return record;
    },

    async persistSessionState(companyId, sessionId, state) {
      if (!companyId || !sessionId) {
        throw new Error("companyId and sessionId are required.");
      }
      const snapshot: SessionStateSnapshot = {
        sessionId,
        companyId,
        state: { ...state, companyId },
        updatedAt: new Date().toISOString(),
      };
      let tenantMap = localSessionsByCompany.get(companyId);
      if (!tenantMap) {
        tenantMap = new Map();
        localSessionsByCompany.set(companyId, tenantMap);
      }
      tenantMap.set(sessionId, snapshot);

      if (useRemote && engine.resourceName) {
        try {
          const token = await getVertexAccessToken();
          const url = `https://${engine.location}-aiplatform.googleapis.com/v1beta1/${engine.resourceName}/sessions`;
          await safeFetch(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: sanitizeHttpHeaderValue(`Bearer ${token}`),
            },
            body: JSON.stringify({
              userId: `tenant:${companyId}`,
              sessionState: snapshot.state,
            }),
            signal: AbortSignal.timeout(4_000),
          });
        } catch {
          // Graceful fallback to local tenant session map
        }
      }

      return snapshot;
    },

    getSessionState(companyId, sessionId) {
      return localSessionsByCompany.get(companyId)?.get(sessionId) ?? null;
    },
  };
}
