use serde::Serialize;
use std::time::{Duration, Instant};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TallyPingResult {
    pub reachable: bool,
    pub host: String,
    pub port: u16,
    pub latency_ms: Option<u64>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TallyXmlResponse {
    pub ok: bool,
    pub status: u16,
    pub body: String,
    pub error: Option<String>,
}

/// Restricts direct TallyPrime XML calls to loopback addresses so the desktop
/// bridge cannot be misused as an arbitrary SSRF proxy.
fn is_loopback_host(host: &str) -> bool {
    matches!(host.trim(), "127.0.0.1" | "localhost" | "::1")
}

#[tauri::command]
pub async fn tally_ping(host: String, port: u16) -> TallyPingResult {
    if !is_loopback_host(&host) {
        return TallyPingResult {
            reachable: false,
            host,
            port,
            latency_ms: None,
            error: Some("Only loopback hosts (localhost / 127.0.0.1 / ::1) are allowed.".into()),
        };
    }

    let url = format!("http://{host}:{port}");
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
    {
        Ok(c) => c,
        Err(err) => {
            return TallyPingResult {
                reachable: false,
                host,
                port,
                latency_ms: None,
                error: Some(err.to_string()),
            };
        }
    };

    let start = Instant::now();
    match client.get(&url).send().await {
        Ok(resp) => TallyPingResult {
            reachable: resp.status().is_success() || resp.status().as_u16() == 400,
            host,
            port,
            latency_ms: Some(start.elapsed().as_millis() as u64),
            error: None,
        },
        Err(err) => TallyPingResult {
            reachable: false,
            host,
            port,
            latency_ms: None,
            error: Some(err.to_string()),
        },
    }
}

/// Direct local TallyPrime XML connector (replaces standalone Coridawn-Bridge.exe in desktop mode).
#[tauri::command]
pub async fn tally_send_xml(
    host: String,
    port: u16,
    xml_payload: String,
) -> TallyXmlResponse {
    if !is_loopback_host(&host) {
        return TallyXmlResponse {
            ok: false,
            status: 403,
            body: String::new(),
            error: Some("Only loopback hosts (localhost / 127.0.0.1 / ::1) are allowed.".into()),
        };
    }

    let url = format!("http://{host}:{port}");
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
    {
        Ok(c) => c,
        Err(err) => {
            return TallyXmlResponse {
                ok: false,
                status: 500,
                body: String::new(),
                error: Some(err.to_string()),
            };
        }
    };

    match client
        .post(&url)
        .header("Content-Type", "application/xml; charset=utf-8")
        .body(xml_payload)
        .send()
        .await
    {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let ok = resp.status().is_success();
            let body = resp.text().await.unwrap_or_default();
            TallyXmlResponse {
                ok,
                status,
                body,
                error: None,
            }
        }
        Err(err) => TallyXmlResponse {
            ok: false,
            status: 0,
            body: String::new(),
            error: Some(err.to_string()),
        },
    }
}
