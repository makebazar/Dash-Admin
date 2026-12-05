use std::time::Duration;

use futures_util::StreamExt;
use reqwest::header::{HeaderMap, HeaderValue};
use serde_json::json;
use tokio::sync::watch;

use crate::models::{DisplayInfo, RemoteBootstrapResponse, RemoteDevice, ScreenState};

pub fn get_server_url() -> String {
    std::env::var("DASHADMIN_SERVER_URL")
        .unwrap_or_else(|_| "https://mydashadmin.ru".to_string())
        .trim_end_matches('/')
        .to_string()
}

fn build_headers(server_url: &str) -> HeaderMap {
    let mut headers = HeaderMap::new();
    if let Ok(parsed) = url::Url::parse(server_url) {
        if matches!(parsed.host_str(), Some("127.0.0.1") | Some("localhost")) {
            headers.insert("x-dashadmin-local-signage", HeaderValue::from_static("1"));
        }
    }
    headers
}

pub async fn fetch_bootstrap(
    client: &reqwest::Client,
    state: &ScreenState,
    displays: &[DisplayInfo],
) -> Result<Option<RemoteDevice>, String> {
    let server_url = get_server_url();
    if server_url.is_empty() {
        return Ok(None);
    }

    let body = json!({
        "deviceId": state.device_id,
        "deviceToken": state.device_token,
        "pairingCode": state.pairing_code,
        "selectedDisplayId": state.selected_display_id,
        "orientation": if state.orientation == "portrait" { "portrait" } else { "landscape" },
        "displays": displays,
    });

    let res = client
        .post(format!("{server_url}/api/signage/device/bootstrap"))
        .headers(build_headers(&server_url))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Bootstrap request failed: {e}"))?;

    let status = res.status();
    let payload: RemoteBootstrapResponse = res
        .json()
        .await
        .map_err(|e| format!("Bootstrap JSON error: {e}"))?;

    if !status.is_success() {
        return Err(payload
            .error
            .unwrap_or_else(|| format!("Bootstrap failed with status {status}")));
    }

    Ok(payload.device)
}

pub async fn send_heartbeat(client: &reqwest::Client, device_id: &str, device_token: Option<&str>) {
    let server_url = get_server_url();
    if server_url.is_empty() || device_id.is_empty() {
        return;
    }

    let _ = client
        .post(format!("{server_url}/api/signage/device/heartbeat"))
        .headers(build_headers(&server_url))
        .json(&json!({
            "deviceId": device_id,
            "deviceToken": device_token,
        }))
        .send()
        .await;
}

pub async fn report_current_slide(
    client: &reqwest::Client,
    device_id: &str,
    device_token: Option<&str>,
    current_slide_id: Option<&str>,
) -> bool {
    let server_url = get_server_url();
    let Some(token) = device_token else {
        return false;
    };
    if server_url.is_empty() || device_id.is_empty() {
        return false;
    }

    client
        .post(format!("{server_url}/api/signage/device/current-slide"))
        .headers(build_headers(&server_url))
        .json(&json!({
            "deviceId": device_id,
            "deviceToken": token,
            "currentSlideId": current_slide_id,
        }))
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false)
}

pub async fn run_sse_loop<F, Fut>(
    client: reqwest::Client,
    mut shutdown_rx: watch::Receiver<bool>,
    get_auth: impl Fn() -> Option<(String, Option<String>, String)>,
    on_update: F,
) where
    F: Fn() -> Fut + Send + Sync,
    Fut: std::future::Future<Output = ()> + Send,
{
    loop {
        if *shutdown_rx.borrow() {
            break;
        }

        let Some((device_id, device_token, pairing_code)) = get_auth() else {
            tokio::time::sleep(Duration::from_secs(2)).await;
            continue;
        };

        let server_url = get_server_url();
        let mut url = match url::Url::parse(&format!("{server_url}/api/signage/device/stream")) {
            Ok(u) => u,
            Err(_) => {
                tokio::time::sleep(Duration::from_secs(5)).await;
                continue;
            }
        };

        {
            let mut pairs = url.query_pairs_mut();
            pairs.append_pair("deviceId", &device_id);
            if let Some(ref token) = device_token {
                pairs.append_pair("deviceToken", token);
            } else if !pairing_code.is_empty() {
                pairs.append_pair("pairingCode", &pairing_code);
            }
        }

        let mut headers = build_headers(&server_url);
        headers.insert("Accept", HeaderValue::from_static("text/event-stream"));
        headers.insert("Cache-Control", HeaderValue::from_static("no-cache"));

        let req = client.get(url).headers(headers).send();

        tokio::select! {
            _ = shutdown_rx.changed() => {
                if *shutdown_rx.borrow() { break; }
            }
            resp = req => {
                if let Ok(response) = resp {
                    if response.status().is_success() {
                        let mut stream = response.bytes_stream();
                        let mut buffer = String::new();
                        loop {
                            tokio::select! {
                                _ = shutdown_rx.changed() => {
                                    if *shutdown_rx.borrow() { return; }
                                }
                                chunk = stream.next() => {
                                    match chunk {
                                        Some(Ok(bytes)) => {
                                            buffer.push_str(&String::from_utf8_lossy(&bytes));
                                            while let Some(idx) = buffer.find("\n\n") {
                                                let event_block = buffer[..idx].to_string();
                                                buffer = buffer[idx + 2..].to_string();
                                                if parse_sse_is_update(&event_block) {
                                                    on_update().await;
                                                }
                                            }
                                        }
                                        _ => break,
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        tokio::select! {
            _ = shutdown_rx.changed() => {
                if *shutdown_rx.borrow() { break; }
            }
            _ = tokio::time::sleep(Duration::from_secs(2)) => {}
        }
    }
}

fn parse_sse_is_update(block: &str) -> bool {
    for line in block.lines() {
        if let Some(rest) = line.strip_prefix("event:") {
            if rest.trim() == "update" {
                return true;
            }
        }
    }
    false
}
