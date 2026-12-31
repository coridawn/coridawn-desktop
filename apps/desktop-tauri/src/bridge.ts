export interface TallyPingResult {
  reachable: boolean;
  host: string;
  port: number;
  latencyMs: number | null;
  error?: string;
}

export interface TallyXmlResponse {
  ok: boolean;
  status: number;
  body: string;
  error?: string;
}

export interface OfflineQueueRecord {
  idempotencyKey: string;
  entityType: string;
  payloadJson: string;
  status: "pending" | "synced" | "failed";
  attempts: number;
  createdAt: string;
}

export interface EscPosPrinter {
  id: string;
  name: string;
  transport: "usb" | "network" | "bluetooth";
  address: string;
  paperWidthMm: 58 | 80;
  isDefault: boolean;
}

interface TauriInternals {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInternals(): TauriInternals | null {
  if (typeof window === "undefined") return null;
  const candidate = (
    window as unknown as { __TAURI_INTERNALS__?: TauriInternals }
  ).__TAURI_INTERNALS__;
  return candidate && typeof candidate.invoke === "function" ? candidate : null;
}

export function isTauriDesktopRuntime(): boolean {
  return getTauriInternals() !== null;
}

/**
 * Checks whether local TallyPrime XML server is reachable (default localhost:9000).
 * Safe no-op in browser mode (returns reachable: false so UI can fall back to Coridawn-Bridge.exe).
 */
export async function pingLocalTally(
  host = "127.0.0.1",
  port = 9000,
): Promise<TallyPingResult> {
  const tauri = getTauriInternals();
  if (!tauri) {
    return {
      reachable: false,
      host,
      port,
      latencyMs: null,
      error: "Not running inside Coridawn Desktop (Tauri v2).",
    };
  }
  return tauri.invoke<TallyPingResult>("tally_ping", { host, port });
}

/**
 * Sends a Tally XML request directly from the native Tauri host to localhost TallyPrime,
 * removing the need for Coridawn-Bridge.exe in desktop mode.
 */
export async function sendLocalTallyXml(
  xmlPayload: string,
  host = "127.0.0.1",
  port = 9000,
): Promise<TallyXmlResponse> {
  const tauri = getTauriInternals();
  if (!tauri) {
    return {
      ok: false,
      status: 0,
      body: "",
      error: "Native Tally bridge requires Coridawn Desktop runtime.",
    };
  }
  return tauri.invoke<TallyXmlResponse>("tally_send_xml", {
    host,
    port,
    xmlPayload,
  });
}

export async function enqueueDesktopOfflineMutation(input: {
  idempotencyKey: string;
  entityType: string;
  payloadJson: string;
}): Promise<OfflineQueueRecord | null> {
  const tauri = getTauriInternals();
  if (!tauri) return null;
  return tauri.invoke<OfflineQueueRecord>("offline_queue_enqueue", input);
}

export async function listDesktopPendingMutations(
  limit = 100,
): Promise<OfflineQueueRecord[]> {
  const tauri = getTauriInternals();
  if (!tauri) return [];
  return tauri.invoke<OfflineQueueRecord[]>("offline_queue_list_pending", {
    limit,
  });
}

export async function markDesktopMutationSynced(
  idempotencyKey: string,
): Promise<boolean> {
  const tauri = getTauriInternals();
  if (!tauri) return false;
  return tauri.invoke<boolean>("offline_queue_mark_synced", {
    idempotencyKey,
  });
}

export async function discoverEscPosPrinters(): Promise<EscPosPrinter[]> {
  const tauri = getTauriInternals();
  if (!tauri) return [];
  return tauri.invoke<EscPosPrinter[]>("printer_discover_escpos");
}

export async function sendRawEscPos(
  printerId: string,
  dataBase64: string,
): Promise<{ ok: boolean; bytesSent: number; error?: string }> {
  const tauri = getTauriInternals();
  if (!tauri) {
    return {
      ok: false,
      bytesSent: 0,
      error: "Native ESC/POS printing requires Coridawn Desktop runtime.",
    };
  }
  return tauri.invoke<{ ok: boolean; bytesSent: number; error?: string }>(
    "printer_send_raw",
    { printerId, dataBase64 },
  );
}
