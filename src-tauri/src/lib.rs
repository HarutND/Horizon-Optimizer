use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use sysinfo::{Disks, System};
use tauri::{Emitter, Manager, State};
use walkdir::WalkDir;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

// ---------------------------------------------------------------------------
// Core Helpers
// ---------------------------------------------------------------------------
fn run_ps(script: &str) -> Result<String, String> {
    let wrapped = format!(
        "$OutputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $ErrorActionPreference = 'SilentlyContinue'; {}",
        script
    );
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &wrapped]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd.output().map_err(|e| format!("PowerShell launch failed: {}", e))?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if output.status.success() || !stdout.is_empty() {
        Ok(stdout)
    } else if !stderr.is_empty() {
        Err(stderr)
    } else {
        Ok(String::new())
    }
}

fn ps_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

fn app_data_dir() -> PathBuf {
    let base = std::env::var("APPDATA").map(PathBuf::from).unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("HorizonOptimizerV3");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn check_is_admin() -> bool {
    let ps = r#"([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)"#;
    matches!(run_ps(ps), Ok(ref out) if out.trim().eq_ignore_ascii_case("True"))
}

// ---------------------------------------------------------------------------
// 1. Lightweight Telemetry & CPU-Z Hardware Profile (Zero PowerShell in Loop!)
// ---------------------------------------------------------------------------
#[derive(Serialize, Deserialize, Clone)]
pub struct HardwareProfile {
    pub cpu_name: String,
    pub cpu_cores: usize,
    pub cpu_threads: usize,
    pub cpu_freq_mhz: u64,
    pub gpu_name: String,
    pub gpu_vram_gb: f64,
    pub gpu_driver: String,
    pub gpu_vendor: String, // "NVIDIA" | "AMD" | "Intel" | "Other"
    pub ram_total_gb: f64,
    pub ram_speed_mhz: String,
    pub motherboard: String,
    pub bios_version: String,
    pub os_name: String,
    pub os_build: String,
    pub is_win11: bool,
    pub is_laptop: bool,
    pub primary_storage_type: String, // "NVMe/SSD" | "HDD"
    pub disks: Vec<String>,
    pub tier: String, // "enthusiast" | "mid" | "budget"
    pub is_admin: bool,
}

#[derive(Serialize, Clone)]
pub struct LiveHudStats {
    pub cpu_usage: f32,
    pub gpu_usage: Option<f32>,
    pub gpu_temp: Option<f32>,
    pub ram_used_gb: f64,
    pub ram_total_gb: f64,
    pub ram_percent: f32,
}

pub struct AppState {
    pub sys: Mutex<System>,
    pub has_nvidia_smi: bool,
    pub profile: Mutex<Option<HardwareProfile>>,
}

impl AppState {
    pub fn new() -> Self {
        let mut sys = System::new();
        sys.refresh_cpu_all();
        sys.refresh_memory();
        let has_nv = {
            let mut c = Command::new("nvidia-smi");
            c.arg("--version");
            #[cfg(target_os = "windows")]
            c.creation_flags(CREATE_NO_WINDOW);
            c.output().map(|o| o.status.success()).unwrap_or(false)
        };
        Self {
            sys: Mutex::new(sys),
            has_nvidia_smi: has_nv,
            profile: Mutex::new(None),
        }
    }
}

fn query_nvidia_fast() -> Option<(f32, f32)> {
    let mut cmd = Command::new("nvidia-smi");
    cmd.args(["--query-gpu=utilization.gpu,temperature.gpu", "--format=csv,noheader,nounits"]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().ok()?;
    if !out.status.success() { return None; }
    let line = String::from_utf8_lossy(&out.stdout).lines().next()?.trim().to_string();
    let p: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
    if p.len() >= 2 {
        return Some((p[0].parse().ok()?, p[1].parse().ok()?));
    }
    None
}

#[tauri::command]
fn cmd_get_live_stats(state: State<AppState>) -> LiveHudStats {
    let (cpu_usage, ram_used_gb, ram_total_gb, ram_percent) = {
        let mut sys = state.sys.lock().unwrap();
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        let cpu = sys.global_cpu_usage();
        let total = sys.total_memory() as f64 / 1_073_741_824.0;
        let used = sys.used_memory() as f64 / 1_073_741_824.0;
        let pct = if total > 0.0 { ((used / total) * 100.0) as f32 } else { 0.0 };
        ((cpu * 10.0).round() / 10.0, (used * 10.0).round() / 10.0, (total * 10.0).round() / 10.0, (pct * 10.0).round() / 10.0)
    };
    let (gpu_usage, gpu_temp) = if state.has_nvidia_smi {
        query_nvidia_fast().map(|(u, t)| (Some(u), Some(t))).unwrap_or((None, None))
    } else {
        (None, None)
    };
    LiveHudStats { cpu_usage, gpu_usage, gpu_temp, ram_used_gb, ram_total_gb, ram_percent }
}

#[tauri::command]
async fn cmd_get_hardware_profile(state: State<'_, AppState>) -> Result<HardwareProfile, String> {
    if let Some(cached) = state.profile.lock().unwrap().clone() {
        return Ok(cached);
    }
    let profile = tauri::async_runtime::spawn_blocking(|| {
        let mut sys = System::new_all();
        sys.refresh_all();
        let cpu_name = sys.cpus().first().map(|c| c.brand().trim().to_string()).unwrap_or_else(|| "Unknown CPU".to_string());
        let cpu_freq_mhz = sys.cpus().first().map(|c| c.frequency()).unwrap_or(0);
        let cpu_cores = sys.physical_core_count().unwrap_or_else(|| sys.cpus().len());
        let cpu_threads = sys.cpus().len();
        let ram_total_gb = ((sys.total_memory() as f64 / 1_073_741_824.0) * 10.0).round() / 10.0;
        let os_name = System::long_os_version().unwrap_or_else(|| "Windows".to_string());
        let os_build = System::os_version().unwrap_or_default();
        let is_win11 = os_name.contains("11") || os_build.split('.').last().and_then(|b| b.parse::<u32>().ok()).map(|b| b >= 22000).unwrap_or(false);
        let is_admin = check_is_admin();

        let disks_obj = Disks::new_with_refreshed_list();
        let mut disks = Vec::new();
        for d in &disks_obj {
            let total_gb = d.total_space() / 1_073_741_824;
            let free_gb = d.available_space() / 1_073_741_824;
            disks.push(format!("{} {} GB ({} GB free)", d.mount_point().to_string_lossy(), total_gb, free_gb));
        }

        // Single fast CIM query (only runs ONCE per app session!)
        let ps = r#"
$gpu = Get-CimInstance Win32_VideoController | Sort-Object AdapterRAM -Descending | Select-Object -First 1
$mb = Get-CimInstance Win32_BaseBoard | Select-Object -First 1
$bios = Get-CimInstance Win32_BIOS | Select-Object -First 1
$ram = Get-CimInstance Win32_PhysicalMemory | Select-Object -First 1
$bat = Get-CimInstance Win32_Battery | Select-Object -First 1
$pd = Get-PhysicalDisk | Sort-Object Size -Descending | Select-Object -First 1
@{
  gpu_name = [string]$gpu.Name
  gpu_vram = [double]($gpu.AdapterRAM)
  gpu_driver = [string]$gpu.DriverVersion
  mb = ([string]$mb.Manufacturer + ' ' + [string]$mb.Product).Trim()
  bios = [string]$bios.SMBIOSBIOSVersion
  ram_speed = if ($ram.Speed) { ([string]$ram.Speed + ' MHz') } else { 'N/A' }
  is_laptop = ($null -ne $bat)
  media_type = [string]$pd.MediaType
} | ConvertTo-Json -Compress
"#;
        let v: serde_json::Value = run_ps(ps).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(serde_json::json!({}));
        let gpu_name = v.get("gpu_name").and_then(|x| x.as_str()).unwrap_or("Standard GPU").to_string();
        let gpu_vram_gb = ((v.get("gpu_vram").and_then(|x| x.as_f64()).unwrap_or(0.0) / 1_073_741_824.0) * 10.0).round() / 10.0;
        let gpu_driver = v.get("gpu_driver").and_then(|x| x.as_str()).unwrap_or("").to_string();
        let g_low = gpu_name.to_lowercase();
        let gpu_vendor = if g_low.contains("nvidia") || g_low.contains("geforce") || g_low.contains("rtx") || g_low.contains("gtx") {
            "NVIDIA"
        } else if g_low.contains("amd") || g_low.contains("radeon") {
            "AMD"
        } else if g_low.contains("intel") {
            "Intel"
        } else {
            "Other"
        }.to_string();

        let media = v.get("media_type").and_then(|x| x.as_str()).unwrap_or("SSD").to_uppercase();
        let primary_storage_type = if media.contains("HDD") { "HDD" } else { "NVMe/SSD" }.to_string();

        let high_gpu = g_low.contains("rtx 40") || g_low.contains("rtx 50") || g_low.contains("rtx 308") || g_low.contains("rtx 309") || g_low.contains("rx 79") || g_low.contains("rx 90");
        let tier = if (ram_total_gb >= 30.0 && cpu_threads >= 12) || high_gpu {
            "enthusiast"
        } else if ram_total_gb >= 14.0 && primary_storage_type != "HDD" {
            "mid"
        } else {
            "budget"
        }.to_string();

        HardwareProfile {
            cpu_name,
            cpu_cores,
            cpu_threads,
            cpu_freq_mhz,
            gpu_name,
            gpu_vram_gb,
            gpu_driver,
            gpu_vendor,
            ram_total_gb,
            ram_speed_mhz: v.get("ram_speed").and_then(|x| x.as_str()).unwrap_or("N/A").to_string(),
            motherboard: v.get("mb").and_then(|x| x.as_str()).unwrap_or("Unknown").to_string(),
            bios_version: v.get("bios").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            os_name,
            os_build,
            is_win11,
            is_laptop: v.get("is_laptop").and_then(|x| x.as_bool()).unwrap_or(false),
            primary_storage_type,
            disks,
            tier,
            is_admin,
        }
    }).await.map_err(|e| e.to_string())?;

    *state.profile.lock().unwrap() = Some(profile.clone());
    Ok(profile)
}

#[tauri::command]
fn cmd_toggle_floating_hud(app: tauri::AppHandle, show: bool) -> Result<bool, String> {
    if let Some(w) = app.get_webview_window("hud") {
        if show {
            let _ = w.show();
            let _ = w.set_always_on_top(true);
        } else {
            let _ = w.hide();
        }
        return Ok(show);
    }
    Err("HUD window unavailable".to_string())
}

#[tauri::command]
fn cmd_relaunch_admin(app: tauri::AppHandle) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let ps = format!("Start-Process -FilePath {} -Verb RunAs", ps_quote(&exe.to_string_lossy()));
    run_ps(&ps)?;
    app.exit(0);
    Ok(())
}

// ---------------------------------------------------------------------------
// 2. Snapshots & Tweaks (Zero Quote Escaping Bugs!)
// ---------------------------------------------------------------------------
#[derive(Serialize, Deserialize, Clone)]
pub struct RegBackup { pub path: String, pub name: String, pub existed: bool, pub value_type: String, pub value: Option<String> }
#[derive(Serialize, Deserialize, Clone)]
pub struct SvcBackup { pub name: String, pub start_type: String }
#[derive(Serialize, Deserialize, Clone)]
pub struct SnapshotEntry {
    pub id: String, pub created_at: String, pub category: String, pub label: String,
    pub registry_items: Vec<RegBackup>, pub service_items: Vec<SvcBackup>,
}
#[derive(Serialize, Deserialize, Clone)]
pub struct RegistryAction {
    pub path: String, pub name: String, pub value_type: String,
    pub apply_value: String, pub revert_value: Option<String>,
}
#[derive(Serialize, Deserialize, Clone)]
pub struct TweakCheckReq { pub id: String, pub actions: Vec<RegistryAction> }

fn snap_dir() -> PathBuf {
    let d = app_data_dir().join("snapshots");
    let _ = fs::create_dir_all(&d);
    d
}

fn save_snapshot(cat: &str, label: &str, regs: Vec<RegBackup>, svcs: Vec<SvcBackup>) {
    let now = Utc::now();
    let id = format!("snap_{}", now.format("%Y%m%d_%H%M%S_%3f"));
    let entry = SnapshotEntry {
        id: id.clone(), created_at: now.to_rfc3339(), category: cat.to_string(),
        label: label.to_string(), registry_items: regs, service_items: svcs,
    };
    if let Ok(json) = serde_json::to_string_pretty(&entry) {
        let _ = fs::write(snap_dir().join(format!("{}.json", id)), json);
    }
}

fn read_reg_backup(path: &str, name: &str) -> RegBackup {
    let ps = format!(
        r#"$p={p};$n={n};if(Test-Path $p){{$it=Get-ItemProperty -Path $p -Name $n -EA SilentlyContinue;if($null -ne $it -and $null -ne $it.$n){{$v=$it.$n;$k=if($v -is [int] -or $v -is [long]){{'DWord'}}else{{'String'}};@{{existed=$true;value_type=$k;value=[string]$v}}|ConvertTo-Json -Compress}}else{{'{{"existed":false,"value_type":"DWord","value":null}}'}}}}else{{'{{"existed":false,"value_type":"DWord","value":null}}'}} "#,
        p = ps_quote(path),
        n = ps_quote(name)
    );
    if let Ok(out) = run_ps(&ps) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&out) {
            return RegBackup {
                path: path.to_string(), name: name.to_string(),
                existed: v.get("existed").and_then(|x| x.as_bool()).unwrap_or(false),
                value_type: v.get("value_type").and_then(|x| x.as_str()).unwrap_or("DWord").to_string(),
                value: v.get("value").and_then(|x| x.as_str()).map(|s| s.to_string()),
            };
        }
    }
    RegBackup { path: path.to_string(), name: name.to_string(), existed: false, value_type: "DWord".to_string(), value: None }
}

#[tauri::command]
async fn cmd_check_tweaks(requests: Vec<TweakCheckReq>) -> Result<HashMap<String, bool>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let payload = serde_json::to_string(&requests).map_err(|e| e.to_string())?;
        let ps = format!(
            "$reqs = {json} | ConvertFrom-Json; $res = @{{}}; foreach($r in $reqs){{ $ok = $true; foreach($a in $r.actions){{ if(-not (Test-Path $a.path)){{ $ok=$false; break }}; $it=Get-ItemProperty -Path $a.path -Name $a.name -EA SilentlyContinue; if($null -eq $it -or $null -eq $it.($a.name)){{ $ok=$false; break }}; if([string]$it.($a.name) -ne [string]$a.apply_value){{ $ok=$false; break }} }}; $res[$r.id]=$ok }}; $res | ConvertTo-Json -Compress",
            json = ps_quote(&payload)
        );
        let out = run_ps(&ps)?;
        Ok(serde_json::from_str(&out).unwrap_or_default())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_apply_tweak(label: String, actions: Vec<RegistryAction>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let backups: Vec<RegBackup> = actions.iter().map(|a| read_reg_backup(&a.path, &a.name)).collect();
        save_snapshot("tweak", &label, backups, Vec::new());
        for a in &actions {
            let is_dw = a.value_type.eq_ignore_ascii_case("DWord");
            let ps = format!(
                "if(-not (Test-Path {p})){{ New-Item -Path {p} -Force | Out-Null }}; Set-ItemProperty -Path {p} -Name {n} -Value {v} -Type {t} -Force",
                p = ps_quote(&a.path), n = ps_quote(&a.name),
                v = if is_dw { a.apply_value.clone() } else { ps_quote(&a.apply_value) },
                t = if is_dw { "DWord" } else { "String" }
            );
            run_ps(&ps)?;
        }
        Ok(format!("Applied: {}", label))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_revert_tweak(label: String, actions: Vec<RegistryAction>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        for a in &actions {
            let ps = match &a.revert_value {
                Some(val) => {
                    let is_dw = a.value_type.eq_ignore_ascii_case("DWord");
                    format!(
                        "if(-not (Test-Path {p})){{ New-Item -Path {p} -Force | Out-Null }}; Set-ItemProperty -Path {p} -Name {n} -Value {v} -Type {t} -Force",
                        p = ps_quote(&a.path), n = ps_quote(&a.name),
                        v = if is_dw { val.clone() } else { ps_quote(val) },
                        t = if is_dw { "DWord" } else { "String" }
                    )
                }
                None => format!("if(Test-Path {p}){{ Remove-ItemProperty -Path {p} -Name {n} -EA SilentlyContinue }}", p = ps_quote(&a.path), n = ps_quote(&a.name)),
            };
            let _ = run_ps(&ps);
        }
        Ok(format!("Reverted: {}", label))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_list_snapshots() -> Vec<SnapshotEntry> {
    let mut list = Vec::new();
    if let Ok(rd) = fs::read_dir(snap_dir()) {
        for e in rd.flatten() {
            if let Ok(raw) = fs::read_to_string(e.path()) {
                if let Ok(item) = serde_json::from_str::<SnapshotEntry>(&raw) { list.push(item); }
            }
        }
    }
    list.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    list
}

#[tauri::command]
async fn cmd_restore_snapshot(id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean = id.replace(['/', '\\', '.'], "");
        let raw = fs::read_to_string(snap_dir().join(format!("{}.json", clean))).map_err(|_| "Snapshot not found".to_string())?;
        let snap: SnapshotEntry = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
        for r in &snap.registry_items {
            let ps = if !r.existed {
                format!("if(Test-Path {p}){{ Remove-ItemProperty -Path {p} -Name {n} -EA SilentlyContinue }}", p = ps_quote(&r.path), n = ps_quote(&r.name))
            } else {
                let is_dw = r.value_type.eq_ignore_ascii_case("DWord");
                let v = r.value.clone().unwrap_or_default();
                format!(
                    "if(-not (Test-Path {p})){{ New-Item -Path {p} -Force | Out-Null }}; Set-ItemProperty -Path {p} -Name {n} -Value {v} -Type {t} -Force",
                    p = ps_quote(&r.path), n = ps_quote(&r.name), v = if is_dw { v } else { ps_quote(&v) }, t = if is_dw { "DWord" } else { "String" }
                )
            };
            let _ = run_ps(&ps);
        }
        for s in &snap.service_items {
            let m = match s.start_type.to_lowercase().as_str() { "automatic" | "auto" => "Automatic", "disabled" => "Disabled", _ => "Manual" };
            let _ = run_ps(&format!("Set-Service -Name {} -StartupType {} -EA SilentlyContinue", ps_quote(&s.name), m));
        }
        Ok(format!("Restored snapshot: {}", snap.label))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_delete_snapshot(id: String) -> Result<(), String> {
    let clean = id.replace(['/', '\\', '.'], "");
    let p = snap_dir().join(format!("{}.json", clean));
    if p.exists() { fs::remove_file(p).map_err(|e| e.to_string())?; }
    Ok(())
}

#[tauri::command]
async fn cmd_create_restore_point(description: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ps = format!("Enable-ComputerRestore -Drive ($env:SystemDrive+'\\') -EA SilentlyContinue; Checkpoint-Computer -Description {} -RestorePointType 'MODIFY_SETTINGS' -EA Stop; 'OK'", ps_quote(&description));
        let out = run_ps(&ps)?;
        if out.contains("OK") { Ok("Restore Point created successfully.".to_string()) }
        else { Err("Requires Administrator privileges and System Protection enabled.".to_string()) }
    }).await.map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------------------
// 3. Unified App Manager & Deep Uninstaller (FIXED Official Uninstaller + Icons + Date + Size)
// ---------------------------------------------------------------------------
#[derive(Serialize, Deserialize, Clone)]
pub struct InstalledApp {
    pub id: String,
    pub display_name: String,
    pub publisher: String,
    pub version: String,
    pub install_date: String,
    pub install_location: String,
    pub display_icon: String,
    pub uninstall_string: String,
    pub quiet_uninstall_string: String,
    pub estimated_size_kb: u64,
    pub category: String, // "third_party" | "microsoft"
}

#[derive(Serialize, Deserialize, Clone)]
pub struct InstalledAppx { pub name: String, pub package_full_name: String, pub version: String }

#[derive(Serialize, Deserialize, Clone)]
pub struct LeftoverItem { pub kind: String, pub path: String, pub size_bytes: u64, pub confidence: String }

#[tauri::command]
async fn cmd_list_installed_apps() -> Result<Vec<InstalledApp>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = r#"
$paths = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$apps = foreach ($p in $paths) {
  Get-ItemProperty -Path $p -EA SilentlyContinue | Where-Object {
    $_.DisplayName -and -not $_.SystemComponent -and ($_.UninstallString -or $_.QuietUninstallString)
  } | ForEach-Object {
    $d = [string]$_.InstallDate
    $fmtDate = if ($d -match '^(\d{4})(\d{2})(\d{2})$') { "$($Matches[1])-$($Matches[2])-$($Matches[3])" } else { $d }
    $pub = [string]$_.Publisher
    $cat = if ($pub -match 'Microsoft') { 'microsoft' } else { 'third_party' }
    [PSCustomObject]@{
      id = [string]$_.PSChildName
      display_name = [string]$_.DisplayName
      publisher = $pub
      version = [string]$_.DisplayVersion
      install_date = $fmtDate
      install_location = [string]$_.InstallLocation
      display_icon = [string]$_.DisplayIcon
      uninstall_string = [string]$_.UninstallString
      quiet_uninstall_string = [string]$_.QuietUninstallString
      estimated_size_kb = if ($_.EstimatedSize) { [uint64]$_.EstimatedSize } else { 0 }
      category = $cat
    }
  }
}
$u = $apps | Sort-Object display_name -Unique
if ($u) { $u | ConvertTo-Json -Compress } else { '[]' }
"#;
        let out = run_ps(ps)?;
        let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
        let arr = match val { serde_json::Value::Array(a) => a, serde_json::Value::Object(_) => vec![val], _ => vec![] };
        Ok(arr.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect())
    }).await.map_err(|e| e.to_string())?
}

/// Lazily extract real 24x24 PNG base64 app icons in one fast background batch!
#[tauri::command]
async fn cmd_extract_app_icons(icon_map: HashMap<String, String>) -> Result<HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let json_in = serde_json::to_string(&icon_map).map_err(|e| e.to_string())?;
        let ps = format!(
            r#"Add-Type -AssemblyName System.Drawing
$in = {j} | ConvertFrom-Json
$out = @{{}}
foreach ($prop in $in.PSObject.Properties) {{
  $raw = [string]$prop.Value
  if (-not $raw) {{ continue }}
  $clean = ($raw -split ',')[0].Trim().Trim('"')
  if (Test-Path -LiteralPath $clean -PathType Leaf) {{
    try {{
      $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($clean)
      if ($ico) {{
        $bmp = New-Object System.Drawing.Bitmap($ico.ToBitmap(), 24, 24)
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $out[$prop.Name] = 'data:image/png;base64,' + [Convert]::ToBase64String($ms.ToArray())
        $ms.Dispose(); $bmp.Dispose(); $ico.Dispose()
      }}
    }} catch {{}}
  }}
}}
$out | ConvertTo-Json -Compress"#,
            j = ps_quote(&json_in)
        );
        let out = run_ps(&ps).unwrap_or_else(|_| "{}".to_string());
        Ok(serde_json::from_str(&out).unwrap_or_default())
    }).await.map_err(|e| e.to_string())?
}

/// FIXED Official Uninstaller Launcher (Properly launches AIMP, Inno, NSIS, MSI with visible GUI and waits!)
fn parse_cmd_line(raw: &str) -> (String, Vec<String>) {
    let s = raw.trim();
    if let Some(rest) = s.strip_prefix('"') {
        if let Some(end) = rest.find('"') {
            let exe = rest[..end].to_string();
            let args: Vec<String> = rest[end + 1..].split_whitespace().map(|x| x.to_string()).collect();
            return (exe, args);
        }
    }
    let low = s.to_lowercase();
    if let Some(pos) = low.find(".exe") {
        let exe = s[..pos + 4].trim().to_string();
        let args: Vec<String> = s[pos + 4..].split_whitespace().map(|x| x.to_string()).collect();
        return (exe, args);
    }
    let mut parts = s.split_whitespace();
    let exe = parts.next().unwrap_or("").to_string();
    let args = parts.map(|x| x.to_string()).collect();
    (exe, args)
}

#[tauri::command]
async fn cmd_run_official_uninstaller(uninstall_cmd: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let trimmed = uninstall_cmd.trim();
        if trimmed.is_empty() { return Err("No official uninstall command registered.".to_string()); }

        // 1. Handle MsiExec cleanly
        let low = trimmed.to_lowercase();
        if low.contains("msiexec") {
            let fixed = trimmed.replace("/I", "/X").replace("/i", "/X");
            let (_, args) = parse_cmd_line(&fixed);
            let status = Command::new("msiexec.exe").args(&args).status().map_err(|e| format!("Failed launching MsiExec: {}", e))?;
            return Ok(format!("Windows Installer finished (exit code {}).", status.code().unwrap_or(0)));
        }

        // 2. Direct Win32 EXE execution (keeps uninstaller GUI visible so user sees AIMP/App uninstaller!)
        let (exe, args) = parse_cmd_line(trimmed);
        if Path::new(&exe).exists() {
            match Command::new(&exe).args(&args).status() {
                Ok(st) => return Ok(format!("Official uninstaller completed (code {}).", st.code().unwrap_or(0))),
                Err(_) => {
                    // Fallback with UAC RunAs if executable requires elevation
                    let arg_str = if args.is_empty() {
                        String::new()
                    } else {
                        format!("-ArgumentList {}", ps_quote(&args.join(" ")))
                    };
                    let ps = format!("Start-Process -FilePath {} {} -Verb RunAs -Wait", ps_quote(&exe), arg_str);
                    run_ps(&ps)?;
                    return Ok("Elevated official uninstaller completed.".to_string());
                }
            }
        }

        // 3. Final fallback via cmd.exe /C
        let status = Command::new("cmd.exe").args(["/C", trimmed]).status().map_err(|e| e.to_string())?;
        Ok(format!("Uninstaller finished (code {}).", status.code().unwrap_or(0)))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_scan_leftovers(app_name: String, publisher: String, install_location: String) -> Result<Vec<LeftoverItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let protected = ["windows","microsoft","system32","syswow64","common files","windowsapps","packages","temp","programs","default","public","intel","amd","nvidia","google","mozilla","horizonoptimizerv3"];
        let clean = app_name.split(|c: char| c == '(' || c == '-' || c == '_').next().unwrap_or(&app_name).trim().to_lowercase();
        let mut tokens = Vec::new();
        if clean.len() >= 3 && !protected.contains(&clean.as_str()) { tokens.push(clean.clone()); }
        let fw = clean.split_whitespace().next().unwrap_or("").to_string();
        if fw.len() >= 4 && !protected.contains(&fw.as_str()) && !tokens.contains(&fw) { tokens.push(fw); }

        let mut results: Vec<LeftoverItem> = Vec::new();
        let dir_sz = |p: &Path| -> u64 {
            WalkDir::new(p).max_depth(5).into_iter().filter_map(|e| e.ok()).filter_map(|e| e.metadata().ok()).filter(|m| m.is_file()).map(|m| m.len()).sum()
        };

        if !install_location.trim().is_empty() {
            let p = PathBuf::from(install_location.trim());
            let low = p.to_string_lossy().to_lowercase();
            if p.exists() && p.is_dir() && !low.ends_with("\\program files") && !low.ends_with("\\program files (x86)") && !low.contains("\\windows\\") {
                results.push(LeftoverItem { kind: "folder".to_string(), path: p.to_string_lossy().to_string(), size_bytes: dir_sz(&p), confidence: "high".to_string() });
            }
        }

        let roots: Vec<PathBuf> = ["APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "ProgramFiles", "ProgramFiles(x86)"]
            .iter().filter_map(|k| std::env::var(k).ok()).map(PathBuf::from).collect();
        for root in roots {
            if let Ok(rd) = fs::read_dir(&root) {
                for e in rd.flatten() {
                    let p = e.path();
                    if !p.is_dir() { continue; }
                    let fn_low = e.file_name().to_string_lossy().to_lowercase();
                    if fn_low.len() < 3 || protected.contains(&fn_low.as_str()) { continue; }
                    if tokens.iter().any(|t| fn_low == *t || fn_low.contains(t)) {
                        let ps_s = p.to_string_lossy().to_string();
                        if !results.iter().any(|r| r.path.eq_ignore_ascii_case(&ps_s)) {
                            results.push(LeftoverItem {
                                kind: "folder".to_string(), path: ps_s, size_bytes: dir_sz(&p),
                                confidence: if fn_low == clean { "high" } else { "medium" }.to_string(),
                            });
                        }
                    }
                }
            }
        }

        if let Some(tok) = tokens.first() {
            let _ = publisher;
            let ps = format!(
                "$t={t}; $f=@(); foreach($r in @('HKCU:\\Software','HKLM:\\SOFTWARE')){{ Get-ChildItem $r -EA SilentlyContinue | ForEach-Object {{ $n=$_.PSChildName.ToLower(); if($n.Length -ge 3 -and $n -notin @('microsoft','windows','classes','policies','clients')){{ if($n -eq $t -or ($t.Length -ge 5 -and $n -like ('*'+$t+'*'))){{ $f+=($r+'\\'+$_.PSChildName) }} }} }} }}; if($f.Count){{ $f | ConvertTo-Json -Compress }}else{{ '[]' }}",
                t = ps_quote(tok)
            );
            if let Ok(out) = run_ps(&ps) {
                let v: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
                let arr = match v { serde_json::Value::Array(a) => a, serde_json::Value::String(s) => vec![serde_json::Value::String(s)], _ => vec![] };
                for k in arr {
                    if let Some(s) = k.as_str() {
                        results.push(LeftoverItem { kind: "registry".to_string(), path: s.to_string(), size_bytes: 0, confidence: "medium".to_string() });
                    }
                }
            }
        }
        Ok(results)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_delete_leftovers(items: Vec<LeftoverItem>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut removed = 0usize;
        for it in items {
            let low = it.path.to_lowercase();
            if low == "c:\\" || low.ends_with("\\windows") || low.ends_with("\\program files") || low.ends_with("\\program files (x86)") || low.ends_with("\\appdata\\roaming") || low.ends_with("\\appdata\\local") { continue; }
            if it.kind == "folder" && fs::remove_dir_all(&it.path).is_ok() { removed += 1; }
            else if it.kind == "registry" && (low.starts_with("hkcu:\\software\\") || low.starts_with("hklm:\\software\\")) {
                if run_ps(&format!("Remove-Item -Path {} -Recurse -Force -EA SilentlyContinue", ps_quote(&it.path))).is_ok() { removed += 1; }
            }
        }
        Ok(format!("Cleaned {} leftover item(s).", removed))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_list_appx() -> Result<Vec<InstalledAppx>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let out = run_ps("$p = Get-AppxPackage | Select-Object Name, PackageFullName, Version; if($p){$p | ConvertTo-Json -Compress}else{'[]'}")?;
        let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
        let arr = match val { serde_json::Value::Array(a) => a, serde_json::Value::Object(_) => vec![val], _ => vec![] };
        Ok(arr.into_iter().map(|i| InstalledAppx {
            name: i.get("Name").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            package_full_name: i.get("PackageFullName").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            version: i.get("Version").and_then(|x| x.as_str()).unwrap_or("").to_string(),
        }).collect())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_remove_appx(pattern: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let pat = format!("*{}*", pattern.replace('*', ""));
        let ps = format!("$p={}; Get-AppxPackage -Name $p | Remove-AppxPackage -EA SilentlyContinue; Get-AppxProvisionedPackage -Online -EA SilentlyContinue | Where-Object {{$_.DisplayName -like $p}} | Remove-AppxProvisionedPackage -Online -EA SilentlyContinue; 'OK'", ps_quote(&pat));
        run_ps(&ps)?;
        Ok(format!("Removed Windows App: {}", pattern))
    }).await.map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------------------
// 4. Startup (4 Sources), Services & Cleaner
// ---------------------------------------------------------------------------
#[derive(Serialize, Deserialize, Clone)]
pub struct StartupEntry { pub id: String, pub name: String, pub command: String, pub location: String, pub reg_path: String, pub enabled: bool }
#[derive(Serialize, Deserialize, Clone)]
pub struct WinServiceItem { pub name: String, pub display_name: String, pub status: String, pub start_type: String }
#[derive(Serialize)]
pub struct CleanTargetInfo { pub id: String, pub size_bytes: u64, pub file_count: u64 }
#[derive(Serialize)]
pub struct CleanResult { pub freed_bytes: u64, pub deleted_files: u64 }

#[tauri::command]
async fn cmd_list_startup() -> Result<Vec<StartupEntry>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = r#"
$items = @()
$srcs = @(
  @{ Loc='HKCU'; Run='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; App='HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' },
  @{ Loc='HKLM'; Run='HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run'; App='HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' },
  @{ Loc='WOW64'; Run='HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run'; App='HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32' }
)
foreach ($s in $srcs) {
  if (Test-Path $s.Run) {
    $runObj = Get-ItemProperty $s.Run -EA SilentlyContinue
    $appObj = if (Test-Path $s.App) { Get-ItemProperty $s.App -EA SilentlyContinue } else { $null }
    foreach ($n in (Get-Item $s.Run).Property) {
      $en = $true
      if ($appObj -and $null -ne $appObj.$n) {
        $b = [byte[]]$appObj.$n
        if ($b.Length -gt 0 -and ($b[0] -eq 3 -or $b[0] -eq 1)) { $en = $false }
      }
      $items += [PSCustomObject]@{ id=($s.Loc+'::'+$n); name=[string]$n; command=[string]$runObj.$n; location=$s.Loc; reg_path=$s.Run; enabled=$en }
    }
  }
}
$sf = [Environment]::GetFolderPath('Startup')
if (Test-Path $sf) {
  Get-ChildItem $sf -File -EA SilentlyContinue | ForEach-Object {
    $items += [PSCustomObject]@{ id=('Folder::'+$_.Name); name=$_.BaseName; command=$_.FullName; location='Folder'; reg_path=$_.FullName; enabled=$true }
  }
}
if ($items.Count) { $items | ConvertTo-Json -Compress } else { '[]' }
"#;
        let out = run_ps(ps)?;
        let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
        let arr = match val { serde_json::Value::Array(a) => a, serde_json::Value::Object(_) => vec![val], _ => vec![] };
        Ok(arr.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_toggle_startup(location: String, name: String, enable: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let app_path = match location.as_str() {
            "HKLM" => "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run",
            "WOW64" => "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32",
            _ => "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run",
        };
        let fb = if enable { 2 } else { 3 };
        let ps = format!("if(-not (Test-Path {p})){{ New-Item -Path {p} -Force | Out-Null }}; $b=[byte[]]@({fb},0,0,0,0,0,0,0,0,0,0,0); Set-ItemProperty -Path {p} -Name {n} -Value $b -Type Binary -Force", p = ps_quote(app_path), n = ps_quote(&name), fb = fb);
        run_ps(&ps)?;
        Ok(format!("{} startup: {}", if enable { "Enabled" } else { "Disabled" }, name))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_list_services() -> Result<Vec<WinServiceItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = r#"$s = Get-Service | Select-Object @{N='name';E={$_.Name}}, @{N='display_name';E={$_.DisplayName}}, @{N='status';E={[string]$_.Status}}, @{N='start_type';E={[string]$_.StartType}}; if($s){$s | ConvertTo-Json -Compress}else{'[]'}"#;
        let out = run_ps(ps)?;
        let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
        let arr = match val { serde_json::Value::Array(a) => a, serde_json::Value::Object(_) => vec![val], _ => vec![] };
        Ok(arr.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_set_service_mode(name: String, previous_mode: String, new_mode: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        save_snapshot("service", &format!("Service {} -> {}", name, new_mode), vec![], vec![SvcBackup { name: name.clone(), start_type: previous_mode }]);
        let m = match new_mode.to_lowercase().as_str() { "automatic" | "auto" => "Automatic", "disabled" => "Disabled", _ => "Manual" };
        let extra = if m == "Disabled" { format!("Stop-Service -Name {} -Force -EA SilentlyContinue;", ps_quote(&name)) } else { String::new() };
        let out = run_ps(&format!("Set-Service -Name {} -StartupType {} -EA Stop; {} 'OK'", ps_quote(&name), m, extra))?;
        if out.contains("OK") { Ok(format!("Service {} -> {}", name, m)) } else { Err("Run as Admin or service is protected.".to_string()) }
    }).await.map_err(|e| e.to_string())?
}

fn cleaner_paths(id: &str) -> Vec<PathBuf> {
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let temp = std::env::var("TEMP").unwrap_or_default();
    let win = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".to_string());
    match id {
        "user_temp" => vec![PathBuf::from(temp)],
        "win_temp" => vec![PathBuf::from(&win).join("Temp")],
        "win_update" => vec![PathBuf::from(&win).join("SoftwareDistribution").join("Download")],
        "shader_cache" => vec![
            PathBuf::from(&local).join("D3DSCache"),
            PathBuf::from(&local).join("NVIDIA\\DXCache"),
            PathBuf::from(&local).join("NVIDIA\\GLCache"),
            PathBuf::from(&local).join("AMD\\DxCache"),
        ],
        "crash_dumps" => vec![PathBuf::from(&local).join("CrashDumps"), PathBuf::from(&local).join("Microsoft\\Windows\\WER")],
        "browser_cache" => vec![
            PathBuf::from(&local).join("Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data"),
            PathBuf::from(&local).join("Microsoft\\Edge\\User Data\\Default\\Cache\\Cache_Data"),
            PathBuf::from(&local).join("BraveSoftware\\Brave-Browser\\User Data\\Default\\Cache\\Cache_Data"),
        ],
        _ => vec![],
    }
}

#[tauri::command]
async fn cmd_scan_cleaner(ids: Vec<String>) -> Result<Vec<CleanTargetInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = Vec::new();
        for id in ids {
            if id == "recycle_bin" {
                let sz = run_ps("(New-Object -ComObject Shell.Application).NameSpace(10).Items() | Measure-Object -Property Size -Sum | Select-Object -ExpandProperty Sum").ok().and_then(|s| s.trim().parse().ok()).unwrap_or(0);
                out.push(CleanTargetInfo { id, size_bytes: sz, file_count: if sz > 0 { 1 } else { 0 } });
                continue;
            }
            let mut b = 0u64; let mut f = 0u64;
            for root in cleaner_paths(&id) {
                if !root.exists() { continue; }
                for e in WalkDir::new(root).into_iter().filter_map(|e| e.ok()) {
                    if let Ok(m) = e.metadata() { if m.is_file() { b += m.len(); f += 1; } }
                }
            }
            out.push(CleanTargetInfo { id, size_bytes: b, file_count: f });
        }
        Ok(out)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_run_cleaner(ids: Vec<String>) -> Result<CleanResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut freed = 0u64; let mut count = 0u64;
        for id in ids {
            if id == "recycle_bin" { let _ = run_ps("Clear-RecycleBin -Force -EA SilentlyContinue"); continue; }
            for root in cleaner_paths(&id) {
                if !root.exists() { continue; }
                for e in WalkDir::new(&root).contents_first(true).into_iter().filter_map(|e| e.ok()) {
                    let p = e.path();
                    if p == root { continue; }
                    if p.is_file() {
                        let len = e.metadata().map(|m| m.len()).unwrap_or(0);
                        if fs::remove_file(p).is_ok() { freed += len; count += 1; }
                    } else if p.is_dir() { let _ = fs::remove_dir(p); }
                }
            }
        }
        Ok(CleanResult { freed_bytes: freed, deleted_files: count })
    }).await.map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------------------
// 5. Outdated Software & Drivers Detector + Direct Download Manager (Auto-Extract ZIP)
// ---------------------------------------------------------------------------
#[derive(Serialize, Clone)]
pub struct OutdatedAppItem { pub name: String, pub id: String, pub installed: String, pub available: String }
#[derive(Serialize, Clone)]
pub struct DriverItem { pub device_name: String, pub provider: String, pub version: String, pub date: String, pub class_name: String, pub official_url: String }
#[derive(Serialize, Clone)]
pub struct DownloadProgress { pub id: String, pub downloaded: u64, pub total: u64, pub speed_mbps: f64, pub status: String }
#[derive(Serialize, Clone)]
pub struct DownloadDone { pub saved_path: String, pub extracted_dir: Option<String>, pub launchable_exe: Option<String> }

#[tauri::command]
async fn cmd_check_winget_updates() -> Result<Vec<OutdatedAppItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut cmd = Command::new("winget");
        cmd.args(["upgrade", "--accept-source-agreements", "--disable-interactivity"]);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);
        let out = cmd.output().map_err(|_| "WinGet is not installed on this Windows system.".to_string())?;
        let text = String::from_utf8_lossy(&out.stdout);
        let mut items = Vec::new();
        let mut started = false;
        for line in text.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with("---") { started = true; continue; }
            if !started || trimmed.is_empty() || trimmed.contains("upgrades available") { continue; }
            let cols: Vec<&str> = trimmed.split("  ").map(|s| s.trim()).filter(|s| !s.is_empty()).collect();
            if cols.len() >= 4 {
                items.push(OutdatedAppItem {
                    name: cols[0].to_string(),
                    id: cols[1].to_string(),
                    installed: cols[2].to_string(),
                    available: cols[3].to_string(),
                });
            }
        }
        Ok(items)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_list_key_drivers() -> Result<Vec<DriverItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = r#"
$d = Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceClass -in @('DISPLAY','NET','MEDIA','SYSTEM') -and $_.DeviceName -and $_.DriverVersion } |
  Sort-Object DeviceClass, DeviceName -Unique | Select-Object -First 40 | ForEach-Object {
    $dt = if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { '' }
    [PSCustomObject]@{ device_name=[string]$_.DeviceName; provider=[string]$_.DriverProviderName; version=[string]$_.DriverVersion; date=$dt; class_name=[string]$_.DeviceClass }
  }
if ($d) { $d | ConvertTo-Json -Compress } else { '[]' }
"#;
        let out = run_ps(ps)?;
        let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
        let arr = match val { serde_json::Value::Array(a) => a, serde_json::Value::Object(_) => vec![val], _ => vec![] };
        let mut res = Vec::new();
        for x in arr {
            let dev = x.get("device_name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let prov = x.get("provider").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let low = format!("{} {}", dev, prov).to_lowercase();
            let url = if low.contains("nvidia") { "https://www.nvidia.com/en-us/drivers/" }
                else if low.contains("amd") || low.contains("radeon") { "https://www.amd.com/en/support/download/drivers.html" }
                else if low.contains("intel") { "https://www.intel.com/content/www/us/en/download-center/home.html" }
                else if low.contains("realtek") { "https://www.realtek.com/Download/Index?cate_id=193" }
                else { "https://www.catalog.update.microsoft.com/" };
            res.push(DriverItem {
                device_name: dev, provider: prov,
                version: x.get("version").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                date: x.get("date").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                class_name: x.get("class_name").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                official_url: url.to_string(),
            });
        }
        Ok(res)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_open_url(url: String) -> Result<(), String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Only HTTP/HTTPS URLs are supported.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        let mut c = Command::new("cmd");
        c.args(["/C", "start", "", &url]).creation_flags(CREATE_NO_WINDOW);
        let _ = c.spawn();
    }
    Ok(())
}

/// Built-in Streaming Direct Download Manager with live progress + auto-extract ZIP
#[tauri::command]
async fn cmd_download_direct(app: tauri::AppHandle, task_id: String, url: String, auto_extract: bool) -> Result<DownloadDone, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !url.starts_with("http://") && !url.starts_with("https://") {
            return Err("Invalid download URL.".to_string());
        }
        let client = reqwest::blocking::Client::builder()
            .user_agent("HorizonOptimizer/3.0")
            .build()
            .map_err(|e| e.to_string())?;

        let mut resp = client.get(&url).send().map_err(|e| format!("Download failed: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("Server returned HTTP {}", resp.status()));
        }
        let total = resp.content_length().unwrap_or(0);
        let raw_name = url.split('/').last().unwrap_or("download.bin").split('?').next().unwrap_or("download.bin");
        let file_name = if raw_name.is_empty() || !raw_name.contains('.') { format!("horizon_{}.bin", Utc::now().timestamp()) } else { raw_name.to_string() };

        let dl_dir = std::env::var("USERPROFILE").map(PathBuf::from).unwrap_or_else(|_| std::env::temp_dir()).join("Downloads").join("HorizonDownloads");
        let _ = fs::create_dir_all(&dl_dir);
        let dest_path = dl_dir.join(&file_name);

        let mut out_file = fs::File::create(&dest_path).map_err(|e| e.to_string())?;
        let mut buf = [0u8; 65536];
        let mut downloaded = 0u64;
        let started = std::time::Instant::now();
        let mut last_emit = std::time::Instant::now();

        loop {
            let n = resp.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 { break; }
            out_file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            downloaded += n as u64;
            if last_emit.elapsed().as_millis() > 220 {
                let secs = started.elapsed().as_secs_f64().max(0.05);
                let _ = app.emit("download-progress", DownloadProgress {
                    id: task_id.clone(), downloaded, total,
                    speed_mbps: ((downloaded as f64 / 1_048_576.0) / secs * 10.0).round() / 10.0,
                    status: "downloading".to_string(),
                });
                last_emit = std::time::Instant::now();
            }
        }
        drop(out_file);

        let mut extracted_dir = None;
        let mut launchable_exe = if file_name.to_lowercase().ends_with(".exe") || file_name.to_lowercase().ends_with(".msi") {
            Some(dest_path.to_string_lossy().to_string())
        } else { None };

        if auto_extract && file_name.to_lowercase().ends_with(".zip") {
            let _ = app.emit("download-progress", DownloadProgress { id: task_id.clone(), downloaded, total, speed_mbps: 0.0, status: "extracting".to_string() });
            let stem = dest_path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "extracted".to_string());
            let ex_dir = dl_dir.join(stem);
            let _ = fs::create_dir_all(&ex_dir);
            if let Ok(zf) = fs::File::open(&dest_path) {
                if let Ok(mut archive) = zip::ZipArchive::new(zf) {
                    for i in 0..archive.len() {
                        if let Ok(mut f) = archive.by_index(i) {
                            if let Some(enclosed) = f.enclosed_name() {
                                let outp = ex_dir.join(enclosed);
                                if f.is_dir() { let _ = fs::create_dir_all(&outp); }
                                else {
                                    if let Some(par) = outp.parent() { let _ = fs::create_dir_all(par); }
                                    if let Ok(mut of) = fs::File::create(&outp) { let _ = std::io::copy(&mut f, &mut of); }
                                    let p_low = outp.to_string_lossy().to_lowercase();
                                    if launchable_exe.is_none() && (p_low.ends_with(".exe") || p_low.ends_with(".msi")) {
                                        launchable_exe = Some(outp.to_string_lossy().to_string());
                                    }
                                }
                            }
                        }
                    }
                    extracted_dir = Some(ex_dir.to_string_lossy().to_string());
                }
            }
        }

        let _ = app.emit("download-progress", DownloadProgress { id: task_id, downloaded, total, speed_mbps: 0.0, status: "done".to_string() });
        Ok(DownloadDone { saved_path: dest_path.to_string_lossy().to_string(), extracted_dir, launchable_exe })
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_launch_file(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() { return Err("File does not exist.".to_string()); }
    #[cfg(target_os = "windows")]
    {
        if p.is_dir() {
            Command::new("explorer.exe").arg(&p).spawn().map_err(|e| e.to_string())?;
        } else {
            Command::new("cmd").args(["/C", "start", "", &path]).creation_flags(CREATE_NO_WINDOW).spawn().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            cmd_get_live_stats,
            cmd_get_hardware_profile,
            cmd_toggle_floating_hud,
            cmd_relaunch_admin,
            cmd_check_tweaks,
            cmd_apply_tweak,
            cmd_revert_tweak,
            cmd_list_snapshots,
            cmd_restore_snapshot,
            cmd_delete_snapshot,
            cmd_create_restore_point,
            cmd_list_installed_apps,
            cmd_extract_app_icons,
            cmd_run_official_uninstaller,
            cmd_scan_leftovers,
            cmd_delete_leftovers,
            cmd_list_appx,
            cmd_remove_appx,
            cmd_list_startup,
            cmd_toggle_startup,
            cmd_list_services,
            cmd_set_service_mode,
            cmd_scan_cleaner,
            cmd_run_cleaner,
            cmd_check_winget_updates,
            cmd_list_key_drivers,
            cmd_open_url,
            cmd_download_direct,
            cmd_launch_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Horizon Optimizer v3.0");
}
