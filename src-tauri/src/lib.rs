use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::Instant;
use sysinfo::System;
use tauri::{Emitter, Manager, State};
use walkdir::WalkDir;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn run_ps(script: &str) -> Result<String, String> {
    let wrapped = format!(
        "$OutputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $ErrorActionPreference = 'SilentlyContinue'; {}",
        script
    );
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &wrapped]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().map_err(|e| format!("PowerShell spawn failed: {}", e))?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
    if out.status.success() || !stdout.is_empty() { Ok(stdout) }
    else if !stderr.is_empty() { Err(stderr) }
    else { Ok(String::new()) }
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

fn downloads_dir() -> PathBuf {
    let base = std::env::var("USERPROFILE").map(PathBuf::from).unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("Downloads").join("HorizonDownloads");
    let _ = fs::create_dir_all(&dir);
    dir
}

// ---------- Data Structs ----------

#[derive(Serialize, Deserialize, Clone)]
pub struct LiveHudStats {
    pub cpu_usage: f32,
    pub gpu_usage: Option<f32>,
    pub gpu_temp: Option<f32>,
    pub ram_used_gb: f64,
    pub ram_total_gb: f64,
    pub ram_percent: f32,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct HardwareProfile {
    pub cpu_name: String,
    pub cpu_cores: u32,
    pub cpu_threads: u32,
    pub cpu_max_mhz: u32,
    pub gpu_name: String,
    pub gpu_vram_gb: f64,
    pub gpu_driver: String,
    pub ram_total_gb: f64,
    pub ram_speed_mhz: u32,
    pub ram_slots: String,
    pub motherboard: String,
    pub bios_version: String,
    pub storage_summary: String,
    pub has_ssd: bool,
    pub has_hdd: bool,
    pub is_laptop: bool,
    pub os_name: String,
    pub os_build: String,
    pub is_win11: bool,
    pub is_admin: bool,
    pub tier: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct RegistryAction {
    pub path: String,
    pub name: String,
    pub value_type: String,
    pub apply_value: String,
    pub revert_value: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct TweakCheckRequest {
    pub id: String,
    pub actions: Vec<RegistryAction>,
}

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

#[derive(Serialize, Deserialize, Clone)]
pub struct InstalledApp {
    pub id: String,
    pub display_name: String,
    pub publisher: String,
    pub version: String,
    pub install_date: String,
    pub install_location: String,
    pub uninstall_string: String,
    pub quiet_uninstall_string: String,
    pub display_icon: String,
    pub estimated_size_kb: u64,
    pub category: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct IconCandidate {
    pub id: String,
    pub display_name: String,
    pub display_icon: String,
    pub install_location: String,
    pub uninstall_string: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct LeftoverItem {
    pub kind: String,
    pub path: String,
    pub size_bytes: u64,
    pub confidence: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct InstalledAppx {
    pub name: String,
    pub package_full_name: String,
    pub version: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct StartupEntry {
    pub id: String,
    pub name: String,
    pub command: String,
    pub location: String,
    pub reg_path: String,
    pub enabled: bool,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct WinServiceItem {
    pub name: String,
    pub display_name: String,
    pub status: String,
    pub start_type: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct CleanTargetInfo {
    pub id: String,
    pub size_bytes: u64,
    pub file_count: u64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct CleanResult {
    pub freed_bytes: u64,
    pub deleted_files: u64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct OutdatedAppItem {
    pub name: String,
    pub id: String,
    pub installed: String,
    pub available: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct DriverItem {
    pub device_name: String,
    pub provider: String,
    pub version: String,
    pub date: String,
    pub class_name: String,
    pub official_url: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct DownloadProgress {
    pub task_id: String,
    pub downloaded: u64,
    pub total: u64,
    pub speed_mbps: f64,
    pub status: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct DownloadDone {
    pub saved_path: String,
    pub extracted_dir: Option<String>,
    pub launchable_exe: Option<String>,
}

// ---------- App State & Lightweight Telemetry ----------

pub struct AppState {
    pub sys: Mutex<System>,
    pub has_nvidia_smi: bool,
    pub profile: Mutex<Option<HardwareProfile>>,
    pub cached_gpu_usage: Mutex<Option<f32>>,
    pub last_gpu_poll: Mutex<Instant>,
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
            cached_gpu_usage: Mutex::new(None),
            last_gpu_poll: Mutex::new(Instant::now() - std::time::Duration::from_secs(10)),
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
    if p.len() >= 2 { return Some((p[0].parse().ok()?, p[1].parse().ok()?)); }
    None
}

fn query_windows_gpu_pdh() -> Option<f32> {
    let mut cmd = Command::new("typeperf");
    cmd.args(["\\GPU Engine(*engtype_3D)\\Utilization Percentage", "-sc", "1"]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().ok()?;
    if !out.status.success() { return None; }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut sum = 0.0f32;
    let mut found = false;
    for line in text.lines() {
        let t = line.trim();
        if !t.starts_with('"') || t.contains("PDH-CSV") { continue; }
        let cols: Vec<&str> = t.split(',').collect();
        if cols.len() < 2 { continue; }
        for c in &cols[1..] {
            if let Ok(v) = c.trim().trim_matches('"').parse::<f32>() {
                if v.is_finite() && v >= 0.0 { sum += v; found = true; }
            }
        }
        if found { break; }
    }
    if found { Some((sum.min(100.0) * 10.0).round() / 10.0) } else { None }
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
        let mut last = state.last_gpu_poll.lock().unwrap();
        let mut cached = state.cached_gpu_usage.lock().unwrap();
        if last.elapsed().as_secs() >= 3 {
            *last = Instant::now();
            if let Some(u) = query_windows_gpu_pdh() { *cached = Some(u); }
        }
        (*cached, None)
    };
    LiveHudStats { cpu_usage, gpu_usage, gpu_temp, ram_used_gb, ram_total_gb, ram_percent }
}

#[tauri::command]
async fn cmd_get_hardware_profile(state: State<'_, AppState>) -> Result<HardwareProfile, String> {
    if let Some(cached) = state.profile.lock().unwrap().clone() {
        return Ok(cached);
    }
    let prof = tauri::async_runtime::spawn_blocking(|| {
        let ps = r#"
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$gpus = @(Get-CimInstance Win32_VideoController)
$gpu = ($gpus | Where-Object { $_.Name -match 'NVIDIA|Radeon RX|RTX|GTX|Arc' } | Select-Object -First 1)
if (-not $gpu) { $gpu = $gpus | Sort-Object AdapterRAM -Descending | Select-Object -First 1 }
$board = Get-CimInstance Win32_BaseBoard | Select-Object -First 1
$bios = Get-CimInstance Win32_BIOS | Select-Object -First 1
$rams = @(Get-CimInstance Win32_PhysicalMemory)
$ramTotal = ($rams | Measure-Object -Property Capacity -Sum).Sum
$ramSpeed = ($rams | Select-Object -First 1).ConfiguredClockSpeed
if (-not $ramSpeed) { $ramSpeed = ($rams | Select-Object -First 1).Speed }
$disks = @(Get-PhysicalDisk -EA SilentlyContinue)
$hasSsd = ($disks | Where-Object { $_.MediaType -match 'SSD' -or $_.BusType -eq 'NVMe' }).Count -gt 0
$hasHdd = ($disks | Where-Object { $_.MediaType -match 'HDD' }).Count -gt 0
$diskSum = ($disks | ForEach-Object { $_.FriendlyName + ' (' + $_.MediaType + ')' }) -join ' + '
if (-not $diskSum) { $diskSum = 'Local Storage' }
$bat = Get-CimInstance Win32_Battery -EA SilentlyContinue
$os = Get-CimInstance Win32_OperatingSystem | Select-Object -First 1
$p = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$adm = $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$vram = 0.0
if ($gpu.AdapterRAM) { $vram = [math]::Round([double]$gpu.AdapterRAM / 1GB, 1) }
[PSCustomObject]@{
  cpu_name = [string]$cpu.Name
  cpu_cores = [uint32]$cpu.NumberOfCores
  cpu_threads = [uint32]$cpu.NumberOfLogicalProcessors
  cpu_max_mhz = [uint32]$cpu.MaxClockSpeed
  gpu_name = [string]$gpu.Name
  gpu_vram_gb = $vram
  gpu_driver = [string]$gpu.DriverVersion
  ram_total_gb = [math]::Round([double]$ramTotal / 1GB, 1)
  ram_speed_mhz = [uint32]$ramSpeed
  ram_slots = ([string]$rams.Count + ' Stick(s)')
  motherboard = ([string]$board.Manufacturer + ' ' + [string]$board.Product).Trim()
  bios_version = [string]$bios.SMBIOSBIOSVersion
  storage_summary = $diskSum
  has_ssd = [bool]$hasSsd
  has_hdd = [bool]$hasHdd
  is_laptop = ($null -ne $bat)
  os_name = [string]$os.Caption
  os_build = [string]$os.BuildNumber
  is_win11 = ([int]$os.BuildNumber -ge 22000)
  is_admin = [bool]$adm
} | ConvertTo-Json -Compress
"#;
        let out = run_ps(ps).unwrap_or_else(|_| "{}".to_string());
        let v: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!({}));
        let cpu_name = v.get("cpu_name").and_then(|x| x.as_str()).unwrap_or("Unknown CPU").trim().to_string();
        let cpu_cores = v.get("cpu_cores").and_then(|x| x.as_u64()).unwrap_or(4) as u32;
        let cpu_threads = v.get("cpu_threads").and_then(|x| x.as_u64()).unwrap_or(8) as u32;
        let cpu_max_mhz = v.get("cpu_max_mhz").and_then(|x| x.as_u64()).unwrap_or(0) as u32;
        let gpu_name = v.get("gpu_name").and_then(|x| x.as_str()).unwrap_or("Standard GPU").trim().to_string();
        let ram_total_gb = v.get("ram_total_gb").and_then(|x| x.as_f64()).unwrap_or(16.0);
        let gpu_low = gpu_name.to_lowercase();
        let high_gpu = gpu_low.contains("5090") || gpu_low.contains("5080") || gpu_low.contains("4090") || gpu_low.contains("4080")
            || gpu_low.contains("4070") || gpu_low.contains("3090") || gpu_low.contains("3080") || gpu_low.contains("7900")
            || gpu_low.contains("7800") || gpu_low.contains("6900") || gpu_low.contains("6800") || gpu_low.contains("9070");
        let tier = if (cpu_cores >= 8 && ram_total_gb >= 24.0) || high_gpu { "enthusiast" }
            else if cpu_cores >= 6 && ram_total_gb >= 15.0 { "mid" }
            else { "budget" };

        HardwareProfile {
            cpu_name, cpu_cores, cpu_threads, cpu_max_mhz, gpu_name,
            gpu_vram_gb: v.get("gpu_vram_gb").and_then(|x| x.as_f64()).unwrap_or(0.0),
            gpu_driver: v.get("gpu_driver").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            ram_total_gb,
            ram_speed_mhz: v.get("ram_speed_mhz").and_then(|x| x.as_u64()).unwrap_or(0) as u32,
            ram_slots: v.get("ram_slots").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            motherboard: v.get("motherboard").and_then(|x| x.as_str()).unwrap_or("Unknown").to_string(),
            bios_version: v.get("bios_version").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            storage_summary: v.get("storage_summary").and_then(|x| x.as_str()).unwrap_or("Local Disk").to_string(),
            has_ssd: v.get("has_ssd").and_then(|x| x.as_bool()).unwrap_or(true),
            has_hdd: v.get("has_hdd").and_then(|x| x.as_bool()).unwrap_or(false),
            is_laptop: v.get("is_laptop").and_then(|x| x.as_bool()).unwrap_or(false),
            os_name: v.get("os_name").and_then(|x| x.as_str()).unwrap_or("Windows").to_string(),
            os_build: v.get("os_build").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            is_win11: v.get("is_win11").and_then(|x| x.as_bool()).unwrap_or(true),
            is_admin: v.get("is_admin").and_then(|x| x.as_bool()).unwrap_or(false),
            tier: tier.to_string(),
        }
    }).await.map_err(|e| e.to_string())?;
    *state.profile.lock().unwrap() = Some(prof.clone());
    Ok(prof)
}

#[tauri::command]
fn cmd_toggle_floating_hud(app: tauri::AppHandle, show: bool, pinned: Option<bool>) -> Result<bool, String> {
    if let Some(w) = app.get_webview_window("hud") {
        if show {
            let _ = w.show();
            if let Some(p) = pinned { let _ = w.set_always_on_top(p); }
        } else {
            let _ = w.hide();
        }
        return Ok(show);
    }
    Err("HUD window unavailable".to_string())
}

#[tauri::command]
fn cmd_set_hud_pin(app: tauri::AppHandle, pinned: bool) -> Result<bool, String> {
    if let Some(w) = app.get_webview_window("hud") {
        let _ = w.set_always_on_top(pinned);
        return Ok(pinned);
    }
    Err("HUD window unavailable".to_string())
}

#[tauri::command]
fn cmd_relaunch_admin(app: tauri::AppHandle) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let script = format!("Start-Process -FilePath {} -Verb RunAs", ps_quote(&exe.to_string_lossy()));
    run_ps(&script)?;
    app.exit(0);
    Ok(())
}

// ---------- Snapshots & Registry Tweaks ----------

fn snapshots_dir() -> PathBuf {
    let d = app_data_dir().join("snapshots");
    let _ = fs::create_dir_all(&d);
    d
}

fn save_snapshot(cat: &str, label: &str, regs: Vec<RegistryBackupItem>, svcs: Vec<ServiceBackupItem>) {
    let now = Utc::now();
    let id = format!("snap_{}", now.format("%Y%m%d_%H%M%S_%3f"));
    let entry = SnapshotEntry { id: id.clone(), created_at: now.to_rfc3339(), category: cat.to_string(), label: label.to_string(), registry_items: regs, service_items: svcs };
    if let Ok(json) = serde_json::to_string_pretty(&entry) {
        let _ = fs::write(snapshots_dir().join(format!("{}.json", id)), json);
    }
}

#[tauri::command]
fn cmd_list_snapshots() -> Result<Vec<SnapshotEntry>, String> {
    let mut items = Vec::new();
    if let Ok(rd) = fs::read_dir(snapshots_dir()) {
        for e in rd.flatten() {
            if let Ok(c) = fs::read_to_string(e.path()) {
                if let Ok(s) = serde_json::from_str::<SnapshotEntry>(&c) { items.push(s); }
            }
        }
    }
    items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(items)
}

#[tauri::command]
async fn cmd_restore_snapshot(id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean = id.replace(['/', '\\', '.'], "");
        let content = fs::read_to_string(snapshots_dir().join(format!("{}.json", clean))).map_err(|_| "Snapshot not found".to_string())?;
        let snap: SnapshotEntry = serde_json::from_str(&content).map_err(|e| e.to_string())?;
        let mut n = 0usize;
        for reg in &snap.registry_items {
            let ps = if !reg.existed {
                format!("if(Test-Path {p}){{ Remove-ItemProperty -Path {p} -Name {nm} -EA SilentlyContinue }}", p = ps_quote(&reg.path), nm = ps_quote(&reg.name))
            } else {
                let val = reg.value.clone().unwrap_or_default();
                let is_dw = reg.value_type.eq_ignore_ascii_case("DWord");
                format!("if(-not (Test-Path {p})){{ New-Item -Path {p} -Force | Out-Null }}; Set-ItemProperty -Path {p} -Name {nm} -Value {v} -Type {t} -Force",
                    p = ps_quote(&reg.path), nm = ps_quote(&reg.name), v = if is_dw { val } else { ps_quote(&val) }, t = if is_dw { "DWord" } else { "String" })
            };
            let _ = run_ps(&ps);
            n += 1;
        }
        for svc in &snap.service_items {
            let m = match svc.start_type.to_lowercase().as_str() { "automatic" | "auto" => "Automatic", "disabled" => "Disabled", _ => "Manual" };
            let _ = run_ps(&format!("Set-Service -Name {} -StartupType {} -EA SilentlyContinue", ps_quote(&svc.name), m));
            n += 1;
        }
        Ok(format!("Restored {} setting(s) from {}", n, snap.label))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_delete_snapshot(id: String) -> Result<(), String> {
    let clean = id.replace(['/', '\\', '.'], "");
    let p = snapshots_dir().join(format!("{}.json", clean));
    if p.exists() { let _ = fs::remove_file(p); }
    Ok(())
}

#[tauri::command]
async fn cmd_create_restore_point(description: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ps = format!("Enable-ComputerRestore -Drive ($env:SystemDrive + '\\') -EA SilentlyContinue; Checkpoint-Computer -Description {} -RestorePointType 'MODIFY_SETTINGS' -EA Stop; 'OK'", ps_quote(&description));
        let out = run_ps(&ps)?;
        if out.contains("OK") { Ok("Windows System Restore Point created successfully.".to_string()) }
        else { Err("Run as Administrator and ensure System Protection is enabled.".to_string()) }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_check_tweaks(requests: Vec<TweakCheckRequest>) -> Result<HashMap<String, bool>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let payload = serde_json::to_string(&requests).map_err(|e| e.to_string())?;
        let ps = format!(
            "$reqs = {j} | ConvertFrom-Json; $res = @{{}}; foreach($r in $reqs){{ $ok=$true; foreach($a in $r.actions){{ if(-not (Test-Path $a.path)){{ $ok=$false; break }}; $it=Get-ItemProperty -Path $a.path -Name $a.name -EA SilentlyContinue; if($null -eq $it -or $null -eq $it.($a.name)){{ $ok=$false; break }}; if([string]$it.($a.name) -ne [string]$a.apply_value){{ $ok=$false; break }} }}; $res[$r.id]=$ok }}; $res | ConvertTo-Json -Compress",
            j = ps_quote(&payload)
        );
        let out = run_ps(&ps).unwrap_or_else(|_| "{}".to_string());
        Ok(serde_json::from_str(&out).unwrap_or_default())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_apply_tweak(label: String, actions: Vec<RegistryAction>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut backups = Vec::new();
        for a in &actions {
            let ps_r = format!("$p={p};$n={n};if(Test-Path $p){{$it=Get-ItemProperty -Path $p -Name $n -EA SilentlyContinue;if($null -ne $it -and $null -ne $it.$n){{@{{existed=$true;value=[string]$it.$n}}|ConvertTo-Json -Compress}}else{{'{{\"existed\":false}}'}}}}else{{'{{\"existed\":false}}'}}", p = ps_quote(&a.path), n = ps_quote(&a.name));
            let v: serde_json::Value = run_ps(&ps_r).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(serde_json::json!({}));
            backups.push(RegistryBackupItem {
                path: a.path.clone(), name: a.name.clone(),
                existed: v.get("existed").and_then(|x| x.as_bool()).unwrap_or(false),
                value_type: a.value_type.clone(),
                value: v.get("value").and_then(|x| x.as_str()).map(|s| s.to_string()),
            });
        }
        save_snapshot("tweak", &label, backups, Vec::new());
        for a in &actions {
            let is_dw = a.value_type.eq_ignore_ascii_case("DWord");
            let ps = format!("if(-not (Test-Path {p})){{ New-Item -Path {p} -Force | Out-Null }}; Set-ItemProperty -Path {p} -Name {n} -Value {v} -Type {t} -Force",
                p = ps_quote(&a.path), n = ps_quote(&a.name), v = if is_dw { a.apply_value.clone() } else { ps_quote(&a.apply_value) }, t = if is_dw { "DWord" } else { "String" });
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
                    format!("if(-not (Test-Path {p})){{ New-Item -Path {p} -Force | Out-Null }}; Set-ItemProperty -Path {p} -Name {n} -Value {v} -Type {t} -Force",
                        p = ps_quote(&a.path), n = ps_quote(&a.name), v = if is_dw { val.clone() } else { ps_quote(val) }, t = if is_dw { "DWord" } else { "String" })
                }
                None => format!("if(Test-Path {p}){{ Remove-ItemProperty -Path {p} -Name {n} -EA SilentlyContinue }}", p = ps_quote(&a.path), n = ps_quote(&a.name)),
            };
            let _ = run_ps(&ps);
        }
        Ok(format!("Reverted: {}", label))
    }).await.map_err(|e| e.to_string())?
}

// ---------- Deep Uninstaller + 3-Stage Icons + Deep Leftovers (Files + Shortcuts + Registry + MuiCache + BAM) ----------

#[tauri::command]
async fn cmd_list_installed_apps() -> Result<Vec<InstalledApp>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = r#"
$paths = @(
  'HKLM:SOFTWAREMicrosoftWindowsCurrentVersionUninstall*',
  'HKLM:SOFTWAREWOW6432NodeMicrosoftWindowsCurrentVersionUninstall*',
  'HKCU:SOFTWAREMicrosoftWindowsCurrentVersionUninstall*'
)
$apps = foreach ($p in $paths) {
  Get-ItemProperty -Path $p -EA SilentlyContinue | Where-Object {
    $_.DisplayName -and -not $_.SystemComponent -and ($_.UninstallString -or $_.QuietUninstallString)
  } | ForEach-Object {
    $pub = [string]$_.Publisher
    $dn = [string]$_.DisplayName
    $rawDate = [string]$_.InstallDate
    $fmtDate = ''
    if ($rawDate -match '^d{8}$') { $fmtDate = $rawDate.Substring(0,4) + '-' + $rawDate.Substring(4,2) + '-' + $rawDate.Substring(6,2) }
    $cat = if ($pub -match 'Microsoft' -or $dn -match '^Microsofts|^Windowss') { 'microsoft' } else { 'third_party' }
    [PSCustomObject]@{
      id = [string]$_.PSChildName
      display_name = $dn
      publisher = $pub
      version = [string]$_.DisplayVersion
      install_date = $fmtDate
      install_location = [string]$_.InstallLocation
      uninstall_string = [string]$_.UninstallString
      quiet_uninstall_string = [string]$_.QuietUninstallString
      display_icon = [string]$_.DisplayIcon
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

#[tauri::command]
async fn cmd_extract_app_icons(candidates: Vec<IconCandidate>) -> Result<HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let json_in = serde_json::to_string(&candidates).map_err(|e| e.to_string())?;
        let ps = format!(
            r#"Add-Type -AssemblyName System.Drawing
$in = {j} | ConvertFrom-Json
$out = @{{}}
$startDirs = @(
  (Join-Path $env:ProgramData 'MicrosoftWindowsStart MenuPrograms'),
  (Join-Path $env:APPDATA 'MicrosoftWindowsStart MenuPrograms')
)
$shell = New-Object -ComObject WScript.Shell
foreach ($c in $in) {{
  $target = $null
  if ($c.display_icon) {{
    $clean = ($c.display_icon -split ',')[0].Trim().Trim('"')
    if (Test-Path -LiteralPath $clean -PathType Leaf) {{ $target = $clean }}
  }}
  if (-not $target -and $c.install_location -and (Test-Path -LiteralPath $c.install_location -PathType Container)) {{
    $exe = Get-ChildItem -LiteralPath $c.install_location -Filter '*.exe' -File -EA SilentlyContinue |
      Where-Object {{ $_.Name -notmatch 'unins|setup|update|helper|crash' }} |
      Sort-Object Length -Descending | Select-Object -First 1
    if ($exe) {{ $target = $exe.FullName }}
  }}
  if (-not $target -and $c.uninstall_string) {{
    $u = $c.uninstall_string.Trim()
    if ($u -match '"([^"]+.exe)"') {{
      $dir = Split-Path $Matches[1] -Parent
      if ($dir -and (Test-Path -LiteralPath $dir -PathType Container)) {{
        $exe = Get-ChildItem -LiteralPath $dir -Filter '*.exe' -File -EA SilentlyContinue |
          Where-Object {{ $_.Name -notmatch 'unins|setup|update|helper|crash' }} |
          Sort-Object Length -Descending | Select-Object -First 1
        if ($exe) {{ $target = $exe.FullName }}
      }}
    }}
  }}
  if (-not $target -and $c.display_name) {{
    $tok = ($c.display_name -split '[(-[]')[0].Trim()
    if ($tok.Length -ge 3) {{
      foreach ($sd in $startDirs) {{
        if (-not (Test-Path $sd)) {{ continue }}
        $lnk = Get-ChildItem -Path $sd -Filter '*.lnk' -Recurse -File -EA SilentlyContinue |
          Where-Object {{ $_.BaseName -like ('*' + $tok + '*') }} | Select-Object -First 1
        if ($lnk) {{
          try {{
            $sc = $shell.CreateShortcut($lnk.FullName)
            if ($sc.TargetPath -and (Test-Path -LiteralPath $sc.TargetPath -PathType Leaf)) {{ $target = $sc.TargetPath; break }}
          }} catch {{}}
        }}
      }}
    }}
  }}
  if ($target) {{
    try {{
      $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($target)
      if ($ico) {{
        $bmp = New-Object System.Drawing.Bitmap($ico.ToBitmap(), 24, 24)
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $out[$c.id] = 'data:image/png;base64,' + [Convert]::ToBase64String($ms.ToArray())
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

/// Properly parses & launches official visible uninstaller (fixes AIMP / NSIS / Inno / MSIEXE!)
#[tauri::command]
async fn cmd_run_official_uninstaller(uninstall_cmd: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let raw = uninstall_cmd.trim().to_string();
        if raw.is_empty() { return Err("No official uninstall command found.".to_string()); }
        let low = raw.to_lowercase();
        if low.contains("msiexec") {
            let fixed = raw.replace("/I", "/X").replace("/i", "/X");
            let args_part = fixed.splitn(2, char::is_whitespace).nth(1).unwrap_or("").trim();
            let ps = format!("Start-Process -FilePath 'msiexec.exe' -ArgumentList {} -Wait", ps_quote(args_part));
            run_ps(&ps)?;
            return Ok("Official MSI uninstaller finished.".to_string());
        }
        let (exe, args) = if raw.starts_with('"') {
            if let Some(end) = raw[1..].find('"') {
                (raw[1..1 + end].to_string(), raw[2 + end..].trim().to_string())
            } else { (raw.trim_matches('"').to_string(), String::new()) }
        } else if let Some(idx) = low.find(".exe") {
            let split_at = idx + 4;
            (raw[..split_at].trim().to_string(), raw[split_at..].trim().to_string())
        } else {
            (raw.clone(), String::new())
        };
        let ps = if Path::new(&exe).exists() {
            if args.is_empty() { format!("Start-Process -FilePath {} -Wait", ps_quote(&exe)) }
            else { format!("Start-Process -FilePath {} -ArgumentList {} -Wait", ps_quote(&exe), ps_quote(&args)) }
        } else {
            format!("Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', {} -Wait", ps_quote(&raw))
        };
        run_ps(&ps)?;
        Ok("Official uninstaller finished.".to_string())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_scan_leftovers(app_name: String, publisher: String, install_location: String) -> Result<Vec<LeftoverItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let protected = ["windows","microsoft","system32","syswow64","common files","windowsapps","packages","temp","programs","default","public","intel","amd","nvidia","google","mozilla","horizonoptimizerv3"];
        let clean = app_name.split(|c: char| c == '(' || c == '-' || c == '_').next().unwrap_or(&app_name).trim().to_lowercase();
        let compact: String = clean.chars().filter(|c| c.is_alphanumeric()).collect();
        let mut tokens = Vec::new();
        if clean.len() >= 3 && !protected.contains(&clean.as_str()) { tokens.push(clean.clone()); }
        if compact.len() >= 4 && !protected.contains(&compact.as_str()) && !tokens.contains(&compact) { tokens.push(compact.clone()); }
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
                                confidence: if fn_low == clean || fn_low == compact { "high" } else { "medium" }.to_string(),
                            });
                        }
                    }
                }
            }
        }

        let mut lnk_roots: Vec<PathBuf> = Vec::new();
        if let Ok(ad) = std::env::var("APPDATA") {
            lnk_roots.push(PathBuf::from(&ad).join("Microsoft\\Windows\\Start Menu\\Programs"));
            lnk_roots.push(PathBuf::from(&ad).join("Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar"));
        }
        if let Ok(pd) = std::env::var("PROGRAMDATA") {
            lnk_roots.push(PathBuf::from(&pd).join("Microsoft\\Windows\\Start Menu\\Programs"));
        }
        for lr in lnk_roots {
            if !lr.exists() { continue; }
            for e in WalkDir::new(&lr).max_depth(4).into_iter().filter_map(|e| e.ok()) {
                let p = e.path();
                if !p.is_file() { continue; }
                let fn_low = e.file_name().to_string_lossy().to_lowercase();
                if fn_low.ends_with(".lnk") && tokens.iter().any(|t| fn_low.contains(t)) {
                    let sz = e.metadata().map(|m| m.len()).unwrap_or(0);
                    let ps_s = p.to_string_lossy().to_string();
                    if !results.iter().any(|r| r.path.eq_ignore_ascii_case(&ps_s)) {
                        results.push(LeftoverItem { kind: "file".to_string(), path: ps_s, size_bytes: sz, confidence: "high".to_string() });
                    }
                }
            }
        }

        if let Some(tok) = tokens.first() {
            let _ = publisher;
            let ps = format!(
                r#"$t={t}; $out=@()
foreach($r in @('HKCU:Software','HKLM:SOFTWARE','HKLM:SOFTWAREWOW6432Node')){{
  Get-ChildItem $r -EA SilentlyContinue | ForEach-Object {{
    $n=$_.PSChildName.ToLower()
    if($n.Length -ge 3 -and $n -notin @('microsoft','windows','classes','policies','clients','wow6432node')){{
      if($n -eq $t -or ($t.Length -ge 4 -and $n -like ('*'+$t+'*'))){{
        $out += [PSCustomObject]@{{ kind='registry_key'; path=($r+''+$_.PSChildName); confidence='medium' }}
      }}
    }}
  }}
}}
$mui = 'HKCU:SoftwareClassesLocal SettingsSoftwareMicrosoftWindowsShellMuiCache'
if (Test-Path $mui) {{
  (Get-Item $mui -EA SilentlyContinue).Property | ForEach-Object {{
    if ($_.ToLower() -like ('*'+$t+'*')) {{
      $out += [PSCustomObject]@{{ kind='registry_value'; path=($mui+'::'+$_); confidence='high' }}
    }}
  }}
}}
$bamBase = 'HKLM:SYSTEMCurrentControlSetServicesamStateUserSettings'
if (Test-Path $bamBase) {{
  Get-ChildItem $bamBase -EA SilentlyContinue | ForEach-Object {{
    $kp = $_.PSPath -replace '^Microsoft.PowerShell.Core\Registry::HKEY_LOCAL_MACHINE','HKLM:'
    (Get-Item $_.PSPath -EA SilentlyContinue).Property | ForEach-Object {{
      if ($_.ToLower() -like ('*'+$t+'*')) {{
        $out += [PSCustomObject]@{{ kind='registry_value'; path=($kp+'::'+$_); confidence='high' }}
      }}
    }}
  }}
}}
if($out.Count){{ $out | Select-Object -First 80 | ConvertTo-Json -Compress }}else{{ '[]' }}"#,
                t = ps_quote(tok)
            );
            if let Ok(out) = run_ps(&ps) {
                let v: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
                let arr = match v { serde_json::Value::Array(a) => a, serde_json::Value::Object(_) => vec![v], _ => vec![] };
                for item in arr {
                    let kind = item.get("kind").and_then(|x| x.as_str()).unwrap_or("registry_key").to_string();
                    let path = item.get("path").and_then(|x| x.as_str()).unwrap_or("").to_string();
                    let conf = item.get("confidence").and_then(|x| x.as_str()).unwrap_or("medium").to_string();
                    if !path.is_empty() && !results.iter().any(|r| r.path.eq_ignore_ascii_case(&path)) {
                        results.push(LeftoverItem { kind, path, size_bytes: 0, confidence: conf });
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
            else if it.kind == "file" && fs::remove_file(&it.path).is_ok() { removed += 1; }
            else if it.kind == "registry_key" && (low.starts_with("hkcu:\\software\\") || low.starts_with("hklm:\\software\\")) {
                if run_ps(&format!("Remove-Item -LiteralPath {} -Recurse -Force -EA SilentlyContinue", ps_quote(&it.path))).is_ok() { removed += 1; }
            }
            else if it.kind == "registry_value" {
                if let Some((kpath, vname)) = it.path.split_once("::") {
                    if run_ps(&format!("Remove-ItemProperty -LiteralPath {} -Name {} -Force -EA SilentlyContinue", ps_quote(kpath), ps_quote(vname))).is_ok() { removed += 1; }
                }
            }
        }
        Ok(format!("Cleaned {} leftover item(s).", removed))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_list_appx() -> Result<Vec<InstalledAppx>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = "$p = Get-AppxPackage | Select-Object @{N='name';E={$_.Name}},@{N='package_full_name';E={$_.PackageFullName}},@{N='version';E={$_.Version}}; if($p){$p | ConvertTo-Json -Compress}else{'[]'}";
        let out = run_ps(ps)?;
        let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
        let arr = match val { serde_json::Value::Array(a) => a, serde_json::Value::Object(_) => vec![val], _ => vec![] };
        Ok(arr.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_remove_appx(pattern: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let pat = format!("*{}*", pattern.replace('*', ""));
        let ps = format!("$p={}; Get-AppxPackage -Name $p | Remove-AppxPackage -EA SilentlyContinue; Get-AppxProvisionedPackage -Online -EA SilentlyContinue | Where-Object {{ $_.DisplayName -like $p }} | Remove-AppxProvisionedPackage -Online -EA SilentlyContinue; 'OK'", ps_quote(&pat));
        run_ps(&ps)?;
        Ok(format!("Removed Windows Store package: {}", pattern))
    }).await.map_err(|e| e.to_string())?
}

// ---------- Startup (Run + Folders + Task Scheduler Enabled & Disabled) + Services + Cleaner ----------

#[tauri::command]
async fn cmd_list_startup() -> Result<Vec<StartupEntry>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = r#"
$items = @()
$srcs = @(
  @{ Loc='HKCU'; Run='HKCU:SoftwareMicrosoftWindowsCurrentVersionRun'; App='HKCU:SoftwareMicrosoftWindowsCurrentVersionExplorerStartupApprovedRun' },
  @{ Loc='HKLM'; Run='HKLM:SOFTWAREMicrosoftWindowsCurrentVersionRun'; App='HKLM:SOFTWAREMicrosoftWindowsCurrentVersionExplorerStartupApprovedRun' },
  @{ Loc='WOW64'; Run='HKLM:SOFTWAREWOW6432NodeMicrosoftWindowsCurrentVersionRun'; App='HKLM:SOFTWAREMicrosoftWindowsCurrentVersionExplorerStartupApprovedRun32' }
)
foreach ($s in $srcs) {
  if (Test-Path $s.Run) {
    $runObj = Get-ItemProperty $s.Run -EA SilentlyContinue
    $appObj = if (Test-Path $s.App) { Get-ItemProperty $s.App -EA SilentlyContinue } else { $null }
    foreach ($n in (Get-Item $s.Run).Property) {
      $en = $true
      if ($appObj -and $null -ne $appObj.$n) {
        $b = [byte[]]$appObj.$n
        if ($b.Length -gt 0 -and ($b[0] -eq 3 -or $b[0] -eq 1 -or ($b[0] % 2 -eq 1))) { $en = $false }
      }
      $items += [PSCustomObject]@{ id=($s.Loc+'::'+$n); name=[string]$n; command=[string]$runObj.$n; location=$s.Loc; reg_path=$s.Run; enabled=$en }
    }
  }
}
$sfApp = if (Test-Path 'HKCU:SoftwareMicrosoftWindowsCurrentVersionExplorerStartupApprovedStartupFolder') { Get-ItemProperty 'HKCU:SoftwareMicrosoftWindowsCurrentVersionExplorerStartupApprovedStartupFolder' -EA SilentlyContinue } else { $null }
foreach ($sf in @([Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup'))) {
  if ($sf -and (Test-Path $sf)) {
    Get-ChildItem $sf -File -EA SilentlyContinue | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object {
      $en = $true
      if ($sfApp -and $null -ne $sfApp.($_.Name)) {
        $b = [byte[]]$sfApp.($_.Name)
        if ($b.Length -gt 0 -and ($b[0] % 2 -eq 1)) { $en = $false }
      }
      $items += [PSCustomObject]@{ id=('Folder::'+$_.Name); name=$_.BaseName; command=$_.FullName; location='Folder'; reg_path=$_.Name; enabled=$en }
    }
  }
}
Get-ScheduledTask -EA SilentlyContinue | Where-Object {
  $_.TaskPath -notlike 'Microsoft*' -and $_.Actions.Count -gt 0
} | ForEach-Object {
  $act = $_.Actions | Select-Object -First 1
  $cmdStr = ([string]$act.Execute + ' ' + [string]$act.Arguments).Trim()
  $en = ($_.State -ne 'Disabled')
  $items += [PSCustomObject]@{ id=('Task::'+$_.TaskPath+$_.TaskName); name=[string]$_.TaskName; command=$cmdStr; location='Task'; reg_path=[string]$_.TaskPath; enabled=$en }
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
async fn cmd_toggle_startup(location: String, name: String, reg_path: String, enable: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if location == "Task" {
            let cmd = if enable { "Enable-ScheduledTask" } else { "Disable-ScheduledTask" };
            let ps = format!("{} -TaskName {} -TaskPath {} -EA Stop | Out-Null; 'OK'", cmd, ps_quote(&name), ps_quote(&reg_path));
            let out = run_ps(&ps)?;
            if out.contains("OK") { return Ok(format!("{} scheduled task: {}", if enable { "Enabled" } else { "Disabled" }, name)); }
            return Err("Requires Administrator privileges to toggle this scheduled task.".to_string());
        }
        let (app_path, prop_name) = match location.as_str() {
            "HKLM" => ("HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run", name.as_str()),
            "WOW64" => ("HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32", name.as_str()),
            "Folder" => ("HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder", reg_path.as_str()),
            _ => ("HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run", name.as_str()),
        };
        let fb = if enable { 2 } else { 3 };
        let ps = format!("if(-not (Test-Path {p})){{ New-Item -Path {p} -Force | Out-Null }}; $b=[byte[]]@({fb},0,0,0,0,0,0,0,0,0,0,0); Set-ItemProperty -Path {p} -Name {n} -Value $b -Type Binary -Force", p = ps_quote(app_path), n = ps_quote(prop_name), fb = fb);
        run_ps(&ps)?;
        Ok(format!("{} startup: {}", if enable { "Enabled" } else { "Disabled" }, name))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_list_services() -> Result<Vec<WinServiceItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = "$s = Get-Service | Select-Object @{N='name';E={$_.Name}},@{N='display_name';E={$_.DisplayName}},@{N='status';E={[string]$_.Status}},@{N='start_type';E={[string]$_.StartType}}; if($s){$s | ConvertTo-Json -Compress}else{'[]'}";
        let out = run_ps(ps)?;
        let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
        let arr = match val { serde_json::Value::Array(a) => a, serde_json::Value::Object(_) => vec![val], _ => vec![] };
        Ok(arr.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_set_service_mode(name: String, previous_mode: String, new_mode: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        save_snapshot("service", &format!("Service {} -> {}", name, new_mode), Vec::new(), vec![ServiceBackupItem { name: name.clone(), start_type: previous_mode }]);
        let m = match new_mode.to_lowercase().as_str() { "automatic" | "auto" => "Automatic", "disabled" => "Disabled", _ => "Manual" };
        let extra = if m == "Disabled" { format!("Stop-Service -Name {} -Force -EA SilentlyContinue;", ps_quote(&name)) } else { String::new() };
        let ps = format!("Set-Service -Name {} -StartupType {} -EA Stop; {} 'OK'", ps_quote(&name), m, extra);
        let out = run_ps(&ps)?;
        if out.contains("OK") { Ok(format!("Service '{}' set to {}", name, m)) }
        else { Err(format!("Failed changing '{}'. Run as Administrator.", name)) }
    }).await.map_err(|e| e.to_string())?
}

fn cleaner_paths(id: &str) -> Vec<PathBuf> {
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let temp = std::env::var("TEMP").unwrap_or_default();
    let windir = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".to_string());
    match id {
        "user_temp" => vec![PathBuf::from(temp)],
        "win_temp" => vec![PathBuf::from(&windir).join("Temp")],
        "win_update_cache" => vec![PathBuf::from(&windir).join("SoftwareDistribution").join("Download")],
        "shader_cache" => vec![PathBuf::from(&local).join("D3DSCache"), PathBuf::from(&local).join("NVIDIA\\DXCache"), PathBuf::from(&local).join("AMD\\DxCache")],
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
        let mut res = Vec::new();
        for id in ids {
            if id == "recycle_bin" {
                let sz = run_ps("(New-Object -ComObject Shell.Application).NameSpace(10).Items() | Measure-Object -Property Size -Sum | Select-Object -ExpandProperty Sum").ok().and_then(|s| s.trim().parse::<u64>().ok()).unwrap_or(0);
                res.push(CleanTargetInfo { id, size_bytes: sz, file_count: if sz > 0 { 1 } else { 0 } });
                continue;
            }
            let (mut b, mut f) = (0u64, 0u64);
            for root in cleaner_paths(&id) {
                if !root.exists() { continue; }
                for e in WalkDir::new(&root).into_iter().filter_map(|e| e.ok()) {
                    if let Ok(m) = e.metadata() { if m.is_file() { b += m.len(); f += 1; } }
                }
            }
            res.push(CleanTargetInfo { id, size_bytes: b, file_count: f });
        }
        Ok(res)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_run_cleaner(ids: Vec<String>) -> Result<CleanResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (mut freed, mut deleted) = (0u64, 0u64);
        for id in ids {
            if id == "recycle_bin" { let _ = run_ps("Clear-RecycleBin -Force -EA SilentlyContinue"); continue; }
            for root in cleaner_paths(&id) {
                if !root.exists() { continue; }
                for e in WalkDir::new(&root).contents_first(true).into_iter().filter_map(|e| e.ok()) {
                    let p = e.path();
                    if p == root { continue; }
                    if p.is_file() {
                        let len = e.metadata().map(|m| m.len()).unwrap_or(0);
                        if fs::remove_file(p).is_ok() { freed += len; deleted += 1; }
                    } else if p.is_dir() { let _ = fs::remove_dir(p); }
                }
            }
        }
        Ok(CleanResult { freed_bytes: freed, deleted_files: deleted })
    }).await.map_err(|e| e.to_string())?
}

// ---------- Software Update Detector (Clean WinGet), Drivers & Built-in Download Manager ----------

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
            if !started || trimmed.is_empty() || trimmed.contains("upgrades available") || trimmed.contains("explicit targeting") { continue; }
            let tokens: Vec<&str> = trimmed.split_whitespace().collect();
            if tokens.len() >= 5 {
                let last = *tokens.last().unwrap_or(&"");
                let has_source = last.eq_ignore_ascii_case("winget") || last.eq_ignore_ascii_case("msstore");
                let (available, installed, id, name_end) = if has_source {
                    (tokens[tokens.len() - 2], tokens[tokens.len() - 3], tokens[tokens.len() - 4], tokens.len() - 4)
                } else {
                    (tokens[tokens.len() - 1], tokens[tokens.len() - 2], tokens[tokens.len() - 3], tokens.len() - 3)
                };
                let name = tokens[..name_end].join(" ");
                if !name.is_empty() && !id.is_empty() {
                    items.push(OutdatedAppItem { name, id: id.to_string(), installed: installed.to_string(), available: available.to_string() });
                }
            }
        }
        Ok(items)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_winget_install_or_upgrade(id: String, is_upgrade: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let action = if is_upgrade { "upgrade" } else { "install" };
        let mut cmd = Command::new("winget");
        cmd.args([action, "--id", id.trim(), "-e", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"]);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);
        let out = cmd.output().map_err(|e| format!("Failed launching WinGet: {}", e))?;
        if out.status.success() { Ok(format!("Successfully {}d: {}", action, id)) }
        else {
            let err = String::from_utf8_lossy(&out.stdout).trim().to_string();
            Err(if err.is_empty() { format!("WinGet {} failed for {}", action, id) } else { err.lines().last().unwrap_or("WinGet failed").to_string() })
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_list_key_drivers() -> Result<Vec<DriverItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = r#"
$d = Get-CimInstance Win32_PnPSignedDriver | Where-Object {
  $_.DeviceClass -in @('DISPLAY','NET','MEDIA','BLUETOOTH') -and $_.DeviceName
} | Sort-Object DeviceClass, DeviceName -Unique | Select-Object -First 35 | ForEach-Object {
  $dt = ''
  if ($_.DriverDate) { try { $dt = ([datetime]$_.DriverDate).ToString('yyyy-MM-dd') } catch {} }
  [PSCustomObject]@{
    device_name = [string]$_.DeviceName
    provider = [string]$_.DriverProviderName
    version = [string]$_.DriverVersion
    date = $dt
    class_name = [string]$_.DeviceClass
  }
}
if ($d) { $d | ConvertTo-Json -Compress } else { '[]' }
"#;
        let out = run_ps(ps)?;
        let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
        let arr = match val { serde_json::Value::Array(a) => a, serde_json::Value::Object(_) => vec![val], _ => vec![] };
        let mut list = Vec::new();
        for item in arr {
            let device_name = item.get("device_name").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let provider = item.get("provider").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let version = item.get("version").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let date = item.get("date").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let class_name = item.get("class_name").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let hay = format!("{} {}", device_name, provider).to_lowercase();
            let official_url = if hay.contains("nvidia") { "https://www.nvidia.com/en-us/drivers/" }
                else if hay.contains("amd") || hay.contains("radeon") { "https://www.amd.com/en/support/download/drivers.html" }
                else if hay.contains("intel") { "https://www.intel.com/content/www/us/en/download-center/home.html" }
                else if hay.contains("realtek") { "https://www.realtek.com/Download/Index?cate_id=193" }
                else { "https://www.catalog.update.microsoft.com/" };
            list.push(DriverItem { device_name, provider, version, date, class_name, official_url: official_url.to_string() });
        }
        Ok(list)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_open_url(url: String) -> Result<(), String> {
    if !url.starts_with("http://") && !url.starts_with("https://") { return Err("Invalid URL".to_string()); }
    #[cfg(target_os = "windows")]
    { Command::new("cmd").args(["/C", "start", "", &url]).creation_flags(CREATE_NO_WINDOW).spawn().map_err(|e| e.to_string())?; }
    Ok(())
}

#[tauri::command]
fn cmd_launch_file(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() { return Err("File not found.".to_string()); }
    #[cfg(target_os = "windows")]
    { Command::new("cmd").args(["/C", "start", "", &path]).creation_flags(CREATE_NO_WINDOW).spawn().map_err(|e| e.to_string())?; }
    Ok(())
}

#[tauri::command]
async fn cmd_download_direct(app: tauri::AppHandle, task_id: String, url: String, auto_extract: bool) -> Result<DownloadDone, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let client = reqwest::blocking::Client::builder().user_agent("HorizonOptimizer/3.1").build().map_err(|e| e.to_string())?;
        let mut resp = client.get(url.trim()).send().map_err(|e| format!("Request failed: {}", e))?;
        if !resp.status().is_success() { return Err(format!("HTTP error {}", resp.status())); }
        let total = resp.content_length().unwrap_or(0);
        let raw_name = url.split('?').next().unwrap_or("download.bin").split('/').last().unwrap_or("download.bin");
        let fname = if raw_name.trim().is_empty() || !raw_name.contains('.') { format!("package_{}.bin", Utc::now().timestamp()) }
            else { raw_name.replace(['<','>',':','"','/','\\','|','?','*'], "_") };
        let dest = downloads_dir().join(&fname);
        let mut file = File::create(&dest).map_err(|e| e.to_string())?;
        let mut buf = [0u8; 65536];
        let mut downloaded = 0u64;
        let started = Instant::now();
        let mut last_emit = Instant::now();
        loop {
            let n = resp.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 { break; }
            file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            downloaded += n as u64;
            if last_emit.elapsed().as_millis() >= 200 {
                let sec = started.elapsed().as_secs_f64().max(0.01);
                let speed = (downloaded as f64 / 1_048_576.0) / sec;
                let _ = app.emit("dl-progress", DownloadProgress { task_id: task_id.clone(), downloaded, total, speed_mbps: (speed * 100.0).round() / 100.0, status: "downloading".to_string() });
                last_emit = Instant::now();
            }
        }
        drop(file);

        let mut extracted_dir = None;
        let mut launchable_exe = if fname.to_lowercase().ends_with(".exe") || fname.to_lowercase().ends_with(".msi") { Some(dest.to_string_lossy().to_string()) } else { None };

        if auto_extract && fname.to_lowercase().ends_with(".zip") {
            let _ = app.emit("dl-progress", DownloadProgress { task_id: task_id.clone(), downloaded, total, speed_mbps: 0.0, status: "extracting".to_string() });
            let out_dir = downloads_dir().join(dest.file_stem().unwrap_or_default());
            let _ = fs::create_dir_all(&out_dir);
            if let Ok(zf) = File::open(&dest) {
                if let Ok(mut arc) = zip::ZipArchive::new(zf) {
                    for i in 0..arc.len() {
                        if let Ok(mut entry) = arc.by_index(i) {
                            let Some(rel) = entry.enclosed_name() else { continue; };
                            let out_p = out_dir.join(rel);
                            if entry.is_dir() { let _ = fs::create_dir_all(&out_p); }
                            else {
                                if let Some(par) = out_p.parent() { let _ = fs::create_dir_all(par); }
                                if let Ok(mut of) = File::create(&out_p) { let _ = std::io::copy(&mut entry, &mut of); }
                                let lp = out_p.to_string_lossy().to_lowercase();
                                if launchable_exe.is_none() && (lp.ends_with(".exe") || lp.ends_with(".msi")) {
                                    launchable_exe = Some(out_p.to_string_lossy().to_string());
                                }
                            }
                        }
                    }
                    extracted_dir = Some(out_dir.to_string_lossy().to_string());
                }
            }
        }
        let _ = app.emit("dl-progress", DownloadProgress { task_id, downloaded, total, speed_mbps: 0.0, status: "done".to_string() });
        Ok(DownloadDone { saved_path: dest.to_string_lossy().to_string(), extracted_dir, launchable_exe })
    }).await.map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            cmd_get_live_stats,
            cmd_get_hardware_profile,
            cmd_toggle_floating_hud,
            cmd_set_hud_pin,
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
            cmd_winget_install_or_upgrade,
            cmd_list_key_drivers,
            cmd_open_url,
            cmd_download_direct,
            cmd_launch_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Horizon Optimizer v3.1");
}
