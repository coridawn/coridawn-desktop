export interface QueuedCaptureItem {
  idempotencyKey: string;
  kind: "json" | "file";
  type: "barcode" | "tax_qr" | "document" | "label_image";
  source: "companion_scan" | "companion_photo" | "gst_qr";
  payloadText?: string;
  fileBlob?: Blob;
  fileName?: string;
  attempts: number;
  createdAt: number;
}

const DB_NAME = "indisoftpro-capture-queue";
const STORE_NAME = "pending";
const memoryQueue: QueuedCaptureItem[] = [];

function openQueueDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "idempotencyKey" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function enqueueOfflineItem(
  item: QueuedCaptureItem,
): Promise<void> {
  const db = await openQueueDb();
  if (!db) {
    if (!memoryQueue.some((x) => x.idempotencyKey === item.idempotencyKey)) {
      memoryQueue.push(item);
    }
    return;
  }
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    if (!memoryQueue.some((x) => x.idempotencyKey === item.idempotencyKey)) {
      memoryQueue.push(item);
    }
  } finally {
    db.close();
  }
}

export async function listOfflineItems(): Promise<QueuedCaptureItem[]> {
  const db = await openQueueDb();
  if (!db) return [...memoryQueue].sort((a, b) => a.createdAt - b.createdAt);
  try {
    return await new Promise<QueuedCaptureItem[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as QueuedCaptureItem[]) ?? [];
        resolve(rows.sort((a, b) => a.createdAt - b.createdAt));
      };
      req.onerror = () => resolve([...memoryQueue]);
    });
  } catch {
    return [...memoryQueue];
  } finally {
    db.close();
  }
}

export async function removeOfflineItem(idempotencyKey: string): Promise<void> {
  const idx = memoryQueue.findIndex((x) => x.idempotencyKey === idempotencyKey);
  if (idx >= 0) memoryQueue.splice(idx, 1);

  const db = await openQueueDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(idempotencyKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore IDB errors
  } finally {
    db.close();
  }
}

export function nextBackoffMs(attempts: number): number {
  return Math.min(30_000, 1000 * Math.pow(2, Math.min(5, attempts)));
}
