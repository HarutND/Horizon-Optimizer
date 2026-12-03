use serde::{Deserialize, Serialize};
use crate::modules::snapshot::{save_snapshot, ServiceBackupItem};
use crate::modules::utils::{ps_quote, run_ps};

#[derive(Serialize, Deserialize, Clone)]
pub struct WinServiceItem {
    pub name: String,
    pub display_name: String,
    pub status: String,
    pub start_type: String,
}

pub fn list_windows_services() -> Result<Vec<WinServiceItem>, String> {
    let ps = r#"
$svcs = Get-Service | Select-Object @{N='name';E={$_.Name}}, @{N='display_name';E={$_.DisplayName}}, @{N='status';E={[string]$_.Status}}, @{N='start_type';E={[string]$_.StartType}}
if ($svcs) { $svcs | ConvertTo-Json -Compress } else { '[]' }
"#;
    let out = run_ps(ps)?;
    if out.is_empty() || out == "[]" { return Ok(Vec::new()); }
    let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
    let arr = match val {
        serde_json::Value::Array(a) => a,
        serde_json::Value::Object(_) => vec![val],
        _ => Vec::new(),
    };
    let mut list = Vec::new();
    for v in arr {
        if let Ok(item) = serde_json::from_value::<WinServiceItem>(v) { list.push(item); }
    }
    Ok(list)
}

pub fn set_service_mode(name: &str, previous_mode: &str, new_mode: &str, stop_now: bool) -> Result<String, String> {
    let _ = save_snapshot(
        "service",
        &format!("Service {} -> {}", name, new_mode),
        Vec::new(),
        vec![ServiceBackupItem { name: name.to_string(), start_type: previous_mode.to_string() }],
    );

    let mode_clean = match new_mode.to_lowercase().as_str() {
        "automatic" | "auto" => "Automatic",
        "disabled" => "Disabled",
        _ => "Manual",
    };

    let stop_cmd = if stop_now || mode_clean == "Disabled" {
        format!("Stop-Service -Name {} -Force -ErrorAction SilentlyContinue;", ps_quote(name))
    } else if mode_clean == "Automatic" {
        format!("Start-Service -Name {} -ErrorAction SilentlyContinue;", ps_quote(name))
    } else { String::new() };

    let ps = format!(
        "Set-Service -Name {n} -StartupType {m} -ErrorAction Stop; {extra} 'OK'",
        n = ps_quote(name), m = mode_clean, extra = stop_cmd
    );
    let out = run_ps(&ps)?;
    if out.contains("OK") {
        Ok(format!("Service '{}' set to {}", name, mode_clean))
    } else {
        Err(format!("Failed to modify '{}'. Run as Administrator or service is protected.", name))
    }
}
