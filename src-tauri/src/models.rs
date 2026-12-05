use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfo {
    pub id: String,
    pub label: String,
    pub bounds: Rect,
    pub work_area: Rect,
    pub scale_factor: f64,
    pub rotation: i32,
    pub internal: bool,
    pub primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenState {
    pub screen_id: String,
    pub device_id: String,
    pub pairing_code: String,
    pub device_token: Option<String>,
    pub paired_club_id: Option<Value>,
    pub paired_club_name: Option<String>,
    pub layout_json: Option<Value>,
    pub current_slide_id: Option<String>,
    pub control_action: Option<String>,
    pub control_slide_id: Option<String>,
    pub control_until: Option<String>,
    pub control_updated_at: Option<String>,
    pub server_updated_at: Option<String>,
    pub selected_display_id: Option<String>,
    pub fullscreen: bool,
    pub orientation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreFile {
    pub screens: Vec<ScreenState>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenSummary {
    pub screen_id: String,
    pub pairing_code: String,
    pub paired_club_name: Option<String>,
    pub selected_display_id: Option<String>,
    pub fullscreen: bool,
    pub orientation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapPayload {
    pub screen_id: String,
    pub device_id: String,
    pub pairing_code: String,
    pub device_token: Option<String>,
    pub paired_club_id: Option<Value>,
    pub paired_club_name: Option<String>,
    pub layout_json: Option<Value>,
    pub current_slide_id: Option<String>,
    pub control_action: Option<String>,
    pub control_slide_id: Option<String>,
    pub control_until: Option<String>,
    pub control_updated_at: Option<String>,
    pub server_updated_at: Option<String>,
    pub fullscreen: bool,
    pub orientation: String,
    pub selected_display_id: Option<String>,
    pub content_width: u32,
    pub content_height: u32,
    pub displays: Vec<DisplayInfo>,
    pub screens: Vec<ScreenSummary>,
    pub version: String,
    pub platform: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeConfig {
    pub app_name: String,
    pub server_url: String,
    pub is_packaged: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteBootstrapResponse {
    pub device: Option<RemoteDevice>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteDevice {
    pub pairing_code: Option<String>,
    pub device_token: Option<String>,
    pub club_id: Option<Value>,
    pub club_name: Option<String>,
    pub layout_json: Option<Value>,
    pub current_slide_id: Option<Value>,
    pub control_action: Option<String>,
    pub control_slide_id: Option<Value>,
    pub control_until: Option<Value>,
    pub control_updated_at: Option<Value>,
    pub server_updated_at: Option<Value>,
    pub orientation: Option<String>,
}
