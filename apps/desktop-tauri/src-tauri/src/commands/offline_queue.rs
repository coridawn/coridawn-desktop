use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineQueueRecord {
    pub idempotency_key: String,
    pub entity_type: String,
    pub payload_json: String,
    pub status: String,
    pub attempts: u32,
    pub created_at: String,
}

/// In-memory scaffold backed by optional SQLite storage (`--features sqlite`).
/// Keeps compile-time footprint minimal while exposing the exact IPC contract.
#[derive(Default)]
pub struct OfflineQueueState {
    records: Mutex<Vec<OfflineQueueRecord>>,
}

#[tauri::command]
pub fn offline_queue_enqueue(
    state: State<'_, OfflineQueueState>,
    idempotency_key: String,
    entity_type: String,
    payload_json: String,
) -> Result<OfflineQueueRecord, String> {
    let mut guard = state
        .records
        .lock()
        .map_err(|_| "Offline queue lock poisoned".to_string())?;

    if let Some(existing) = guard.iter().find(|r| r.idempotency_key == idempotency_key) {
        return Ok(existing.clone());
    }

    let record = OfflineQueueRecord {
        idempotency_key,
        entity_type,
        payload_json,
        status: "pending".into(),
        attempts: 0,
        created_at: "1970-01-01T00:00:00Z".into(),
    };
    guard.push(record.clone());
    Ok(record)
}

#[tauri::command]
pub fn offline_queue_list_pending(
    state: State<'_, OfflineQueueState>,
    limit: Option<usize>,
) -> Result<Vec<OfflineQueueRecord>, String> {
    let guard = state
        .records
        .lock()
        .map_err(|_| "Offline queue lock poisoned".to_string())?;
    let max_items = limit.unwrap_or(100);
    Ok(guard
        .iter()
        .filter(|r| r.status == "pending" || r.status == "failed")
        .take(max_items)
        .cloned()
        .collect())
}

#[tauri::command]
pub fn offline_queue_mark_synced(
    state: State<'_, OfflineQueueState>,
    idempotency_key: String,
) -> Result<bool, String> {
    let mut guard = state
        .records
        .lock()
        .map_err(|_| "Offline queue lock poisoned".to_string())?;
    if let Some(record) = guard.iter_mut().find(|r| r.idempotency_key == idempotency_key) {
        record.status = "synced".into();
        return Ok(true);
    }
    Ok(false)
}
