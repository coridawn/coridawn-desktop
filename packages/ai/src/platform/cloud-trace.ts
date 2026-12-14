import {
  createHeaderSanitizingFetch,
  sanitizeHttpHeaderValue,
} from "../env-sanitize";
import { getScoutModelConfig, getVertexAccessToken } from "../sdk/provider";

export interface AgentTraceSpanRecord {
  traceId: string;
  spanId: string;
  name: string;
  startedAt: string;
  durationMs: number;
  status: "ok" | "error";
  attributes: Record<string, string | number | boolean>;
  exportedToCloudTrace: boolean;
}

const MAX_RECENT_SPANS = 100;
const recentSpans: AgentTraceSpanRecord[] = [];

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isCloudTraceEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.INDI_CLOUD_TRACE_ENABLED === "true";
}

async function flushSpanToCloudTrace(
  span: AgentTraceSpanRecord,
  startIso: string,
  endIso: string,
  env: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const cfg = getScoutModelConfig(env);
  if (
    !isCloudTraceEnabled(env) ||
    !cfg.vertexConfigured ||
    !cfg.vertexProject
  ) {
    return false;
  }

  try {
    const token = await getVertexAccessToken();
    const attributeMap: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(span.attributes)) {
      if (typeof v === "boolean") {
        attributeMap[k] = { boolValue: v };
      } else if (typeof v === "number" && Number.isInteger(v)) {
        attributeMap[k] = { intValue: String(v) };
      } else {
        attributeMap[k] = {
          stringValue: {
            value: String(v).slice(0, 256),
            truncatedByteCount: 0,
          },
        };
      }
    }

    const safeFetch = createHeaderSanitizingFetch(fetchImpl);
    const endpoint = `https://cloudtrace.googleapis.com/v2/projects/${encodeURIComponent(cfg.vertexProject)}/traces:batchWrite`;
    const res = await safeFetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: sanitizeHttpHeaderValue(`Bearer ${token}`),
      },
      body: JSON.stringify({
        spans: [
          {
            name: `projects/${cfg.vertexProject}/traces/${span.traceId}/spans/${span.spanId}`,
            spanId: span.spanId,
            displayName: { value: span.name, truncatedByteCount: 0 },
            startTime: startIso,
            endTime: endIso,
            attributes: { attributeMap },
            status: { code: span.status === "ok" ? 0 : 2 },
          },
        ],
      }),
      signal: AbortSignal.timeout(3_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Executes `fn` inside an agent observability span and optionally exports to
 * Google Cloud Trace v2 when `INDI_CLOUD_TRACE_ENABLED=true` + Vertex ADC are active.
 */
export async function withAgentTraceSpan<T>(
  name: string,
  attributes: Record<string, string | number | boolean>,
  fn: () => Promise<T>,
  options?: {
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
  },
): Promise<T> {
  const startMs = Date.now();
  const startIso = new Date(startMs).toISOString();
  const traceId = randomHex(16);
  const spanId = randomHex(8);
  let status: "ok" | "error" = "ok";

  try {
    return await fn();
  } catch (err) {
    status = "error";
    throw err;
  } finally {
    const endMs = Date.now();
    const endIso = new Date(endMs).toISOString();
    const record: AgentTraceSpanRecord = {
      traceId,
      spanId,
      name,
      startedAt: startIso,
      durationMs: Math.max(0, endMs - startMs),
      status,
      attributes: { ...attributes },
      exportedToCloudTrace: false,
    };

    const env = options?.env ?? process.env;
    const exported = await flushSpanToCloudTrace(
      record,
      startIso,
      endIso,
      env,
      options?.fetchImpl ?? fetch,
    ).catch(() => false);
    record.exportedToCloudTrace = exported;

    recentSpans.unshift(record);
    if (recentSpans.length > MAX_RECENT_SPANS) {
      recentSpans.length = MAX_RECENT_SPANS;
    }
  }
}

export function getRecentTraceSpans(limit = 20): AgentTraceSpanRecord[] {
  return recentSpans.slice(0, limit);
}

export function clearRecentTraceSpansForTests(): void {
  recentSpans.length = 0;
}
