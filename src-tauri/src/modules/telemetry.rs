use serde::Serialize;
use std::process::Command;
use std::sync::Mutex;
use sysinfo::System;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

use crate::modules::utils::{check_is_admin, run_ps};

pub struct TelemetryState {
    pub sys: Mutex<System>,
    pub is_admin: bool,
    pub os_name: String,
    pub os_build: String,
}

impl TelemetryState {
    pub fn new() -> Self {
        let mut sys = System::new_all();
        sys.refresh_all();
        let os_name = System::long_os_version().unwrap_or_else(|| "Windows".to_string());
        let os_build = System::os_version().unwrap_or_else(|| "".to_string());
        Self { sys: Mutex::new(sys), is_admin: check_is_admin(), os_name, os_build }
    }
}

#[derive(Serialize)]
pub struct HardwareSnapshot {
    pub cpu_usage: f32,
    pub cpu_temp: Option<f32>,
    pub gpu_usage: Option<f32>,
    pub gpu_temp: Option<f32>,
    pub gpu_name: Option<String>,
    pub ram_used_gb: f64,
    pub ram_total_gb: f64,
    pub ram_percent: f32,
    pub is_admin: bool,
    pub os_name: String,
    pub os_build: String,
    pub is_win11: bool,
}

fn query_nvidia() -> Option<(f32, f32, String)> {
    let mut cmd = Command::new("nvidia-smi");
    cmd.args(["--query-gpu=utilization.gpu,temperature.gpu,name", "--format=csv,noheader,nounits"]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().ok()?;
    if !out.status.success() { return None; }
    let line = String::from_utf8_lossy(&out.stdout).lines().next()?.trim().to_string();
    let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
    if parts.len() >= 3 {
        return Some((parts[0].parse().ok()?, parts[1].parse().ok()?, parts[2].to_string()));
    }
    None
}

fn query_win_gpu_usage() -> Option<f32> {
    let ps = r#"
$v = (Get-Counter '\GPU Engine(*engtype_3D)\Utilization Percentage' -ErrorAction SilentlyContinue).CounterSamples | Measure-Object -Property CookedValue -Sum
if ($v -and $v.Sum -ne $null) { [math]::Round([math]::Min(100, $v.Sum), 1) }
"#;
    run_ps(ps).ok()?.trim().parse::<f32>().ok()
}

fn query_acpi_cpu_temp() -> Option<f32> {
    let ps = r#"
$t = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty CurrentTemperature
if ($t) { [math]::Round(($t / 10.0) - 273.15, 1) }
"#;
    let val = run_ps(ps).ok()?.trim().parse::<f32>().ok()?;
    if val > 5.0 && val < 125.0 { Some(val) } else { None }
}

pub fn collect_telemetry(state: &TelemetryState, include_sensors: bool) -> HardwareSnapshot {
    let (cpu_usage, ram_used_gb, ram_total_gb, ram_percent) = {
        let mut sys = state.sys.lock().unwrap();
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        let cpu = sys.global_cpu_usage();
        let total = sys.total_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
        let used = sys.used_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
        let pct = if total > 0.0 { ((used / total) * 100.0) as f32 } else { 0.0 };
        ((cpu * 10.0).round() / 10.0, (used * 10.0).round() / 10.0, (total * 10.0).round() / 10.0, (pct * 10.0).round() / 10.0)
    };

    let mut gpu_usage = None;
    let mut gpu_temp = None;
    let mut gpu_name = None;
    let mut cpu_temp = None;

    if include_sensors {
        if let Some((u, t, n)) = query_nvidia() {
            gpu_usage = Some(u); gpu_temp = Some(t); gpu_name = Some(n);
        } else {
            gpu_usage = query_win_gpu_usage();
        }
        cpu_temp = query_acpi_cpu_temp();
    }

    let is_win11 = state.os_name.contains("11")
        || state.os_build.split('.').last().and_then(|b| b.parse::<u32>().ok()).map(|b| b >= 22000).unwrap_or(false);

    HardwareSnapshot {
        cpu_usage, cpu_temp, gpu_usage, gpu_temp, gpu_name,
        ram_used_gb, ram_total_gb, ram_percent,
        is_admin: state.is_admin, os_name: state.os_name.clone(), os_build: state.os_build.clone(), is_win11,
    }
}
