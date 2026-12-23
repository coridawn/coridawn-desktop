use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EscPosPrinter {
    pub id: String,
    pub name: String,
    pub transport: String,
    pub address: String,
    pub paper_width_mm: u16,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintResult {
    pub ok: bool,
    pub bytes_sent: usize,
    pub error: Option<String>,
}

/// Discovers local USB / LAN ESC/POS thermal receipt and barcode label printers.
/// Platform backends (`winspool` / CUPS / mDNS) plug into this command boundary.
#[tauri::command]
pub fn printer_discover_escpos() -> Vec<EscPosPrinter> {
    Vec::new()
}

/// Sends raw base64-encoded ESC/POS bytes to a discovered printer.
#[tauri::command]
pub fn printer_send_raw(printer_id: String, data_base64: String) -> PrintResult {
    if printer_id.trim().is_empty() || data_base64.trim().is_empty() {
        return PrintResult {
            ok: false,
            bytes_sent: 0,
            error: Some("Printer ID and payload are required.".into()),
        };
    }

    PrintResult {
        ok: false,
        bytes_sent: 0,
        error: Some("ESC/POS OS spooler backend not yet linked in scaffold build.".into()),
    }
}
