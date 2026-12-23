mod commands;

use commands::{
    offline_queue::{
        offline_queue_enqueue, offline_queue_list_pending, offline_queue_mark_synced,
        OfflineQueueState,
    },
    printers::{printer_discover_escpos, printer_send_raw},
    tally::{tally_ping, tally_send_xml},
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(OfflineQueueState::default())
        .invoke_handler(tauri::generate_handler![
            tally_ping,
            tally_send_xml,
            offline_queue_enqueue,
            offline_queue_list_pending,
            offline_queue_mark_synced,
            printer_discover_escpos,
            printer_send_raw,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Coridawn Desktop");
}
