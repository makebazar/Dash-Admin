mod models;
mod remote;

use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rand::Rng;
use tauri::{
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, State, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder,
};
use tokio::sync::watch;
use uuid::Uuid;

use models::{
    BootstrapPayload, DisplayInfo, Rect, RuntimeConfig, ScreenState, ScreenSummary, StoreFile,
};

const APP_TITLE: &str = "DashAdmin экран";
const STORE_FILE: &str = "signage-screens.json";

struct AppState {
    store_path: PathBuf,
    store: Mutex<StoreFile>,
    client: reqwest::Client,
    workers: Mutex<HashMap<String, watch::Sender<bool>>>,
}

fn create_pairing_code() -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut rng = rand::thread_rng();
    let chars: String = (0..8)
        .map(|_| {
            let idx = rng.gen_range(0..ALPHABET.len());
            ALPHABET[idx] as char
        })
        .collect();
    format!("{}-{}", &chars[..4], &chars[4..])
}

fn new_screen_state(screen_id: String, selected_display_id: Option<String>) -> ScreenState {
    ScreenState {
        screen_id,
        device_id: Uuid::new_v4().to_string(),
        pairing_code: create_pairing_code(),
        device_token: None,
        paired_club_id: None,
        paired_club_name: None,
        layout_json: None,
        current_slide_id: None,
        control_action: None,
        control_slide_id: None,
        control_until: None,
        control_updated_at: None,
        server_updated_at: None,
        selected_display_id,
        fullscreen: false,
        orientation: "landscape".to_string(),
    }
}

fn load_store(path: &PathBuf) -> StoreFile {
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<StoreFile>(&raw) {
            if !parsed.screens.is_empty() {
                return parsed;
            }
        }
    }

    let initial = StoreFile {
        screens: vec![new_screen_state("screen-1".to_string(), None)],
    };
    save_store(path, &initial);
    initial
}

fn save_store(path: &PathBuf, store: &StoreFile) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(store) {
        let _ = fs::write(path, json);
    }
}

fn monitor_id(monitor: &Monitor, index: usize) -> String {
    monitor
        .name()
        .cloned()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("display-{}", index + 1))
}

fn serialize_monitor(
    monitor: &Monitor,
    index: usize,
    primary_id: Option<&str>,
) -> DisplayInfo {
    let id = monitor_id(monitor, index);
    let pos = monitor.position();
    let size = monitor.size();
    let raw_name = monitor
        .name()
        .map(|s| s.trim_start_matches("\\\\.\\").to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("Экран {}", index + 1));

    let rect = Rect {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
    };

    DisplayInfo {
        id: id.clone(),
        label: raw_name,
        bounds: rect.clone(),
        work_area: rect,
        scale_factor: monitor.scale_factor(),
        rotation: 0,
        internal: false,
        primary: primary_id.map(|p| p == id).unwrap_or(index == 0),
    }
}

fn list_displays_from_window(window: &WebviewWindow) -> Vec<DisplayInfo> {
    let primary = window
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| monitor_id(&m, 0));

    window
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .enumerate()
        .map(|(i, m)| serialize_monitor(m, i, primary.as_deref()))
        .collect()
}

fn find_target_monitor(window: &WebviewWindow, display_id: Option<&str>) -> Option<Monitor> {
    let monitors = window.available_monitors().unwrap_or_default();
    if let Some(target_id) = display_id {
        for (i, m) in monitors.iter().enumerate() {
            if monitor_id(m, i) == target_id {
                return Some(m.clone());
            }
        }
    }
    window
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| monitors.into_iter().next())
}

fn apply_window_placement(window: &WebviewWindow, state: &ScreenState) {
    let monitor = find_target_monitor(window, state.selected_display_id.as_deref());

    if state.fullscreen {
        if let Some(m) = monitor {
            let pos = m.position();
            let _ = window.set_fullscreen(false);
            let _ = window.set_position(PhysicalPosition::new(pos.x, pos.y));
        }
        let _ = window.set_fullscreen(true);
        return;
    }

    let _ = window.set_fullscreen(false);
    if let Some(m) = monitor {
        let pos = m.position();
        let size = m.size();
        let target_w = (size.width as f64 * 0.78).round().max(960.0) as u32;
        let target_h = (size.height as f64 * 0.78).round().max(600.0) as u32;
        let target_w = target_w.min(size.width);
        let target_h = target_h.min(size.height);
        let target_x = pos.x + ((size.width.saturating_sub(target_w)) / 2) as i32;
        let target_y = pos.y + ((size.height.saturating_sub(target_h)) / 2) as i32;

        let _ = window.set_size(PhysicalSize::new(target_w, target_h));
        let _ = window.set_position(PhysicalPosition::new(target_x, target_y));
    }
}

fn build_bootstrap_for_screen(
    store: &StoreFile,
    screen_id: &str,
    window: &WebviewWindow,
) -> Option<BootstrapPayload> {
    let screen = store.screens.iter().find(|s| s.screen_id == screen_id)?;
    let displays = list_displays_from_window(window);
    let target_display = screen
        .selected_display_id
        .as_deref()
        .and_then(|id| displays.iter().find(|d| d.id == id))
        .or_else(|| displays.iter().find(|d| d.primary))
        .or_else(|| displays.first());

    let raw_w = target_display.map(|d| d.bounds.width).unwrap_or(1920);
    let raw_h = target_display.map(|d| d.bounds.height).unwrap_or(1080);
    let is_portrait = screen.orientation == "portrait";
    let (content_width, content_height) = if is_portrait {
        (raw_w.min(raw_h), raw_w.max(raw_h))
    } else {
        (raw_w.max(raw_h), raw_w.min(raw_h))
    };

    let screens = store
        .screens
        .iter()
        .map(|s| ScreenSummary {
            screen_id: s.screen_id.clone(),
            pairing_code: s.pairing_code.clone(),
            paired_club_name: s.paired_club_name.clone(),
            selected_display_id: s.selected_display_id.clone(),
            fullscreen: s.fullscreen,
            orientation: s.orientation.clone(),
        })
        .collect();

    Some(BootstrapPayload {
        screen_id: screen.screen_id.clone(),
        device_id: screen.device_id.clone(),
        pairing_code: screen.pairing_code.clone(),
        device_token: screen.device_token.clone(),
        paired_club_id: screen.paired_club_id.clone(),
        paired_club_name: screen.paired_club_name.clone(),
        layout_json: screen.layout_json.clone(),
        current_slide_id: screen.current_slide_id.clone(),
        control_action: screen.control_action.clone(),
        control_slide_id: screen.control_slide_id.clone(),
        control_until: screen.control_until.clone(),
        control_updated_at: screen.control_updated_at.clone(),
        server_updated_at: screen.server_updated_at.clone(),
        fullscreen: screen.fullscreen,
        orientation: if is_portrait {
            "portrait".to_string()
        } else {
            "landscape".to_string()
        },
        selected_display_id: screen.selected_display_id.clone(),
        content_width,
        content_height,
        displays,
        screens,
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: std::env::consts::OS.to_string(),
    })
}

fn emit_bootstrap_to_screen(app: &AppHandle, state: &AppState, screen_id: &str) {
    let Some(window) = app.get_webview_window(screen_id) else {
        return;
    };
    let payload = {
        let guard = state.store.lock().unwrap();
        build_bootstrap_for_screen(&guard, screen_id, &window)
    };
    if let Some(p) = payload {
        let _ = app.emit_to(
            tauri::EventTarget::webview_window(screen_id),
            "signage:bootstrap-updated",
            p,
        );
    }
}

fn broadcast_all_screens(app: &AppHandle, state: &AppState) {
    let ids: Vec<String> = {
        let guard = state.store.lock().unwrap();
        guard.screens.iter().map(|s| s.screen_id.clone()).collect()
    };
    for id in ids {
        emit_bootstrap_to_screen(app, state, &id);
    }
}

async fn sync_remote_screen(app: &AppHandle, state: &Arc<AppState>, screen_id: &str) {
    let Some(window) = app.get_webview_window(screen_id) else {
        return;
    };
    let displays = list_displays_from_window(&window);
    let screen_snapshot = {
        let guard = state.store.lock().unwrap();
        guard.screens.iter().find(|s| s.screen_id == screen_id).cloned()
    };
    let Some(snapshot) = screen_snapshot else {
        return;
    };

    match remote::fetch_bootstrap(&state.client, &snapshot, &displays).await {
        Ok(Some(device)) => {
            let val_to_str = |v: Option<serde_json::Value>| -> Option<String> {
                v.and_then(|val| match val {
                    serde_json::Value::Null => None,
                    serde_json::Value::String(s) => Some(s),
                    other => Some(other.to_string()),
                })
            };

            let updated_screen = {
                let mut guard = state.store.lock().unwrap();
                let result = if let Some(s) = guard.screens.iter_mut().find(|s| s.screen_id == screen_id) {
                    if let Some(code) = device.pairing_code {
                        if !code.is_empty() {
                            s.pairing_code = code;
                        }
                    }
                    s.device_token = device.device_token;
                    s.paired_club_id = device.club_id;
                    s.paired_club_name = device.club_name;
                    s.layout_json = device.layout_json;
                    s.current_slide_id = val_to_str(device.current_slide_id);
                    s.control_action = match device.control_action.as_deref() {
                        Some("pause") => Some("pause".to_string()),
                        Some("jump") => Some("jump".to_string()),
                        _ => None,
                    };
                    s.control_slide_id = val_to_str(device.control_slide_id);
                    s.control_until = val_to_str(device.control_until);
                    s.control_updated_at = val_to_str(device.control_updated_at);
                    s.server_updated_at = val_to_str(device.server_updated_at);
                    s.orientation = if device.orientation.as_deref() == Some("portrait") {
                        "portrait".to_string()
                    } else {
                        "landscape".to_string()
                    };
                    Some(s.clone())
                } else {
                    None
                };
                save_store(&state.store_path, &guard);
                result
            };

            if let Some(s) = updated_screen {
                if s.orientation != snapshot.orientation {
                    apply_window_placement(&window, &s);
                }
                emit_bootstrap_to_screen(app, state, screen_id);
            }
        }
        Ok(None) => {}
        Err(err) => {
            eprintln!("Remote signage bootstrap error ({screen_id}): {err}");
        }
    }
}

fn start_screen_workers(app: AppHandle, state: Arc<AppState>, screen_id: String) {
    let (tx, rx) = watch::channel(false);
    {
        let mut workers = state.workers.lock().unwrap();
        if let Some(old_tx) = workers.insert(screen_id.clone(), tx) {
            let _ = old_tx.send(true);
        }
    }

    // Initial sync + heartbeat
    let app_sync = app.clone();
    let state_sync = state.clone();
    let id_sync = screen_id.clone();
    tauri::async_runtime::spawn(async move {
        sync_remote_screen(&app_sync, &state_sync, &id_sync).await;
    });

    // SSE stream loop
    let app_sse = app.clone();
    let state_sse = state.clone();
    let id_sse = screen_id.clone();
    let rx_sse = rx.clone();
    tauri::async_runtime::spawn(async move {
        let state_for_auth = state_sse.clone();
        let id_for_auth = id_sse.clone();
        remote::run_sse_loop(
            state_sse.client.clone(),
            rx_sse,
            move || {
                let guard = state_for_auth.store.lock().unwrap();
                guard
                    .screens
                    .iter()
                    .find(|s| s.screen_id == id_for_auth)
                    .map(|s| {
                        (
                            s.device_id.clone(),
                            s.device_token.clone(),
                            s.pairing_code.clone(),
                        )
                    })
            },
            move || {
                let app_u = app_sse.clone();
                let state_u = state_sse.clone();
                let id_u = id_sse.clone();
                async move {
                    sync_remote_screen(&app_u, &state_u, &id_u).await;
                }
            },
        )
        .await;
    });

    // Heartbeat loop
    let state_hb = state;
    let id_hb = screen_id;
    let mut rx_hb = rx;
    tauri::async_runtime::spawn(async move {
        loop {
            let auth = {
                let guard = state_hb.store.lock().unwrap();
                guard
                    .screens
                    .iter()
                    .find(|s| s.screen_id == id_hb)
                    .map(|s| (s.device_id.clone(), s.device_token.clone()))
            };
            if let Some((device_id, device_token)) = auth {
                remote::send_heartbeat(&state_hb.client, &device_id, device_token.as_deref()).await;
            }
            tokio::select! {
                _ = rx_hb.changed() => {
                    if *rx_hb.borrow() { break; }
                }
                _ = tokio::time::sleep(Duration::from_secs(30)) => {}
            }
        }
    });
}

fn stop_screen_workers(state: &AppState, screen_id: &str) {
    let mut workers = state.workers.lock().unwrap();
    if let Some(tx) = workers.remove(screen_id) {
        let _ = tx.send(true);
    }
}

fn spawn_screen_window(
    app: &AppHandle,
    state: &Arc<AppState>,
    screen: &ScreenState,
) -> Result<WebviewWindow, String> {
    if let Some(existing) = app.get_webview_window(&screen.screen_id) {
        return Ok(existing);
    }

    let title = format!("{APP_TITLE} — {}", screen.screen_id);
    let window = WebviewWindowBuilder::new(
        app,
        &screen.screen_id,
        WebviewUrl::App("index.html".into()),
    )
    .title(title)
    .inner_size(1280.0, 800.0)
    .min_inner_size(800.0, 560.0)
    .background_color(tauri::window::Color(11, 15, 20, 255))
    .build()
    .map_err(|e| format!("Failed to create window: {e}"))?;

    apply_window_placement(&window, screen);
    start_screen_workers(app.clone(), state.clone(), screen.screen_id.clone());

    let state_close = state.clone();
    let id_close = screen.screen_id.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            stop_screen_workers(&state_close, &id_close);
        }
    });

    Ok(window)
}

#[tauri::command]
fn signage_get_bootstrap(
    window: WebviewWindow,
    state: State<'_, Arc<AppState>>,
) -> Result<BootstrapPayload, String> {
    let guard = state.store.lock().unwrap();
    build_bootstrap_for_screen(&guard, window.label(), &window)
        .ok_or_else(|| "Screen state not found".to_string())
}

#[tauri::command]
fn signage_get_runtime_config() -> RuntimeConfig {
    RuntimeConfig {
        app_name: APP_TITLE.to_string(),
        server_url: remote::get_server_url(),
        is_packaged: !cfg!(debug_assertions),
    }
}

#[tauri::command]
fn signage_list_displays(window: WebviewWindow) -> Vec<DisplayInfo> {
    list_displays_from_window(&window)
}

#[tauri::command]
async fn signage_sync_remote(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Arc<AppState>>,
) -> Result<BootstrapPayload, String> {
    let arc_state = state.inner().clone();
    sync_remote_screen(&app, &arc_state, window.label()).await;
    let guard = arc_state.store.lock().unwrap();
    build_bootstrap_for_screen(&guard, window.label(), &window)
        .ok_or_else(|| "Screen state not found".to_string())
}

#[tauri::command]
fn signage_select_display(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Arc<AppState>>,
    display_id: String,
) -> Result<BootstrapPayload, String> {
    let screen_id = window.label().to_string();
    let updated = {
        let mut guard = state.store.lock().unwrap();
        let res = if let Some(s) = guard.screens.iter_mut().find(|s| s.screen_id == screen_id) {
            s.selected_display_id = Some(display_id);
            Some(s.clone())
        } else {
            None
        };
        save_store(&state.store_path, &guard);
        res
    };

    if let Some(s) = updated {
        apply_window_placement(&window, &s);
    }
    broadcast_all_screens(&app, &state);

    let guard = state.store.lock().unwrap();
    build_bootstrap_for_screen(&guard, &screen_id, &window)
        .ok_or_else(|| "Screen state not found".to_string())
}

#[tauri::command]
fn signage_set_fullscreen(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Arc<AppState>>,
    enabled: bool,
) -> Result<BootstrapPayload, String> {
    let screen_id = window.label().to_string();
    let updated = {
        let mut guard = state.store.lock().unwrap();
        let res = if let Some(s) = guard.screens.iter_mut().find(|s| s.screen_id == screen_id) {
            s.fullscreen = enabled;
            Some(s.clone())
        } else {
            None
        };
        save_store(&state.store_path, &guard);
        res
    };

    if let Some(s) = updated {
        apply_window_placement(&window, &s);
    }
    broadcast_all_screens(&app, &state);

    let guard = state.store.lock().unwrap();
    build_bootstrap_for_screen(&guard, &screen_id, &window)
        .ok_or_else(|| "Screen state not found".to_string())
}

#[tauri::command]
fn signage_set_orientation(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Arc<AppState>>,
    orientation: String,
) -> Result<BootstrapPayload, String> {
    let screen_id = window.label().to_string();
    let norm = if orientation == "portrait" {
        "portrait".to_string()
    } else {
        "landscape".to_string()
    };

    {
        let mut guard = state.store.lock().unwrap();
        if let Some(s) = guard.screens.iter_mut().find(|s| s.screen_id == screen_id) {
            s.orientation = norm;
        }
        save_store(&state.store_path, &guard);
    }

    broadcast_all_screens(&app, &state);

    let guard = state.store.lock().unwrap();
    build_bootstrap_for_screen(&guard, &screen_id, &window)
        .ok_or_else(|| "Screen state not found".to_string())
}

#[tauri::command]
fn signage_reload_window(window: WebviewWindow) -> bool {
    window.eval("window.location.reload()").is_ok()
}

#[tauri::command]
async fn signage_report_current_slide(
    window: WebviewWindow,
    state: State<'_, Arc<AppState>>,
    current_slide_id: Option<String>,
) -> Result<bool, String> {
    let screen_id = window.label().to_string();
    let auth = {
        let mut guard = state.store.lock().unwrap();
        let res = if let Some(s) = guard.screens.iter_mut().find(|s| s.screen_id == screen_id) {
            s.current_slide_id = current_slide_id.clone();
            Some((s.device_id.clone(), s.device_token.clone()))
        } else {
            None
        };
        save_store(&state.store_path, &guard);
        res
    };

    if let Some((device_id, device_token)) = auth {
        Ok(remote::report_current_slide(
            &state.client,
            &device_id,
            device_token.as_deref(),
            current_slide_id.as_deref(),
        )
        .await)
    } else {
        Ok(false)
    }
}

#[tauri::command]
async fn signage_create_screen(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    display_id: Option<String>,
) -> Result<String, String> {
    let new_screen = {
        let mut guard = state.store.lock().unwrap();
        let mut next_num = guard.screens.len() + 1;
        while guard
            .screens
            .iter()
            .any(|s| s.screen_id == format!("screen-{next_num}"))
        {
            next_num += 1;
        }
        let screen_id = format!("screen-{next_num}");
        let screen = new_screen_state(screen_id.clone(), display_id);
        guard.screens.push(screen.clone());
        save_store(&state.store_path, &guard);
        screen
    };

    let arc_state = state.inner().clone();
    spawn_screen_window(&app, &arc_state, &new_screen)?;
    broadcast_all_screens(&app, &arc_state);

    Ok(new_screen.screen_id)
}

#[tauri::command]
fn signage_close_screen(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    screen_id: String,
) -> Result<bool, String> {
    {
        let mut guard = state.store.lock().unwrap();
        if guard.screens.len() <= 1 {
            return Err("Нельзя закрыть последний экран".to_string());
        }
        guard.screens.retain(|s| s.screen_id != screen_id);
        save_store(&state.store_path, &guard);
    }

    stop_screen_workers(&state, &screen_id);
    if let Some(win) = app.get_webview_window(&screen_id) {
        let _ = win.close();
    }
    broadcast_all_screens(&app, &state);
    Ok(true)
}

#[tauri::command]
fn signage_focus_screen(app: AppHandle, screen_id: String) -> bool {
    if let Some(win) = app.get_webview_window(&screen_id) {
        let _ = win.unminimize();
        let _ = win.set_focus();
        true
    } else {
        false
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::current_dir().unwrap());
            let store_path = app_data.join(STORE_FILE);
            let store = load_store(&store_path);
            let screens_to_open = store.screens.clone();

            let state = Arc::new(AppState {
                store_path,
                store: Mutex::new(store),
                client: reqwest::Client::new(),
                workers: Mutex::new(HashMap::new()),
            });

            app.manage(state.clone());

            for screen in &screens_to_open {
                let _ = spawn_screen_window(app.handle(), &state, screen);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            signage_get_bootstrap,
            signage_get_runtime_config,
            signage_list_displays,
            signage_sync_remote,
            signage_select_display,
            signage_set_fullscreen,
            signage_set_orientation,
            signage_reload_window,
            signage_report_current_slide,
            signage_create_screen,
            signage_close_screen,
            signage_focus_screen,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
