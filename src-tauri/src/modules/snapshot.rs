use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use crate::modules::utils::{app_data_dir, ps_quote, run_ps};

#[derive(Serialize, Deserialize, Clone)]
pub struct RegistryBackupItem {
    pub path: String,
    pub name: String,
    pub existed: bool,
    pub value_type: String,
    pub value: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ServiceBackupItem {
    pub name: String,
    pub start_type: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SnapshotEntry {
    pub id: String,
    pub created_at: String,
    pub category: String,
    pub label: String,
    pub registry_items: Vec<RegistryBackupItem>,
    pub service_items: Vec<ServiceBackupItem>,
}

fn snapshots_dir() -> PathBuf {
    let dir = app_data_dir().join("snapshots");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn save_snapshot(
    category: &str,
    label: &str,
    registry_items: Vec<RegistryBackupItem>,
    service_items: Vec<ServiceBackupItem>,
) -> Result<SnapshotEntry, String> {
    let now = Utc::now();
    let id = format!("snap_{}", now.format("%Y%m%d_%H%M%S_%3f"));
    let entry = SnapshotEntry {
        id: id.clone(),
        created_at: now.to_rfc3339(),
        category: category.to_string(),
        label: label.to_string(),
        registry_items,
        service_items,
    };
    let path = snapshots_dir().join(format!("{}.json", id));
    let json = serde_json::to_string_pretty(&entry).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())?;
    Ok(entry)
}

pub fn list_snapshots() -> Result<Vec<SnapshotEntry>, String> {
    let mut items = Vec::new();
    let dir = snapshots_dir();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("json") {
                if let Ok(content) = fs::read_to_string(&p) {
                    if let Ok(parsed) = serde_json::from_str::<SnapshotEntry>(&content) {
                        items.push(parsed);
                    }
                }
            }
        }
    }
    items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(items)
}

pub fn delete_snapshot(id: &str) -> Result<(), String> {
    let clean = id.replace(['/', '\\', '.'], "");
    let path = snapshots_dir().join(format!("{}.json", clean));
    if path.exists() { fs::remove_file(path).map_err(|e| e.to_string())?; }
    Ok(())
}

pub fn restore_snapshot(id: &str) -> Result<String, String> {
    let clean = id.replace(['/', '\\', '.'], "");
    let path = snapshots_dir().join(format!("{}.json", clean));
    let content = fs::read_to_string(&path).map_err(|_| "Snapshot not found".to_string())?;
    let snap: SnapshotEntry = serde_json::from_str(&content).map_err(|e| e.to_string())?;

    let mut restored_count = 0usize;
    for reg in &snap.registry_items {
        let ps = if !reg.existed {
            format!(
                "if (Test-Path {p}) {{ Remove-ItemProperty -Path {p} -Name {n} -ErrorAction SilentlyContinue }}",
                p = ps_quote(&reg.path), n = ps_quote(&reg.name)
            )
        } else {
            let val = reg.value.clone().unwrap_or_default();
            let prop_type = if reg.value_type.eq_ignore_ascii_case("DWord") {
                "DWord"
            } else if reg.value_type.eq_ignore_ascii_case("QWord") {
                "QWord"
            } else {
                "String"
            };
            let is_num = prop_type == "DWord" || prop_type == "QWord";
            format!(
                "if (-not (Test-Path {p})) {{ New-Item -Path {p} -Force | Out-Null }}; Set-ItemProperty -Path {p} -Name {n} -Value {v} -Type {t} -Force",
                p = ps_quote(&reg.path), n = ps_quote(&reg.name),
                v = if is_num { val } else { ps_quote(&val) }, t = prop_type
            )
        };
        let _ = run_ps(&ps);
        restored_count += 1;
    }

    for svc in &snap.service_items {
        let mode = match svc.start_type.to_lowercase().as_str() {
            "automatic" | "auto" => "Automatic",
            "disabled" => "Disabled",
            _ => "Manual",
        };
        let ps = format!("Set-Service -Name {n} -StartupType {m} -ErrorAction SilentlyContinue", n = ps_quote(&svc.name), m = mode);
        let _ = run_ps(&ps);
        restored_count += 1;
    }

    Ok(format!("Restored {} setting(s) from {}", restored_count, snap.label))
}

pub fn restore_all_snapshots() -> Result<String, String> {
    let list = list_snapshots()?;
    if list.is_empty() { return Err("No snapshots available to restore.".to_string()); }
    let mut count = 0usize;
    for snap in &list {
        if restore_snapshot(&snap.id).is_ok() { count += 1; }
    }
    Ok(format!("Restored all {} snapshot(s) back to original Windows state.", count))
}

pub fn create_windows_restore_point(description: &str) -> Result<String, String> {
    let ps = format!(
        "Enable-ComputerRestore -Drive ($env:SystemDrive + '\\') -ErrorAction SilentlyContinue; Set-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\SystemRestore' -Name 'SystemRestorePointCreationFrequency' -Value 0 -Type DWord -ErrorAction SilentlyContinue; Checkpoint-Computer -Description {} -RestorePointType 'MODIFY_SETTINGS' -ErrorAction Stop; 'OK'",
        ps_quote(description)
    );
    let out = run_ps(&ps)?;
    if out.contains("OK") {
        Ok("Windows System Restore Point created successfully.".to_string())
    } else {
        Err("Could not create Restore Point. Run as Administrator and ensure System Protection is enabled.".to_string())
    }
}
