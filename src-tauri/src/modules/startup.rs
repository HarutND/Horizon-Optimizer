use serde::{Deserialize, Serialize};
use std::path::PathBuf;

use crate::modules::snapshot::{save_snapshot, RegistryBackupItem};
use crate::modules::utils::{ps_quote, run_ps};

#[derive(Serialize, Deserialize, Clone)]
pub struct StartupEntry {
    pub id: String,
    pub name: String,
    pub command: String,
    pub location: String, // "HKCU" | "HKLM" | "HKLM32" | "Folder" | "Task"
    pub reg_path: String,
    pub task_path: String,
    pub enabled: bool,
}

pub fn list_startup_items() -> Result<Vec<StartupEntry>, String> {
    let ps = r#"
$items = @()
$sources = @(
  @{ Loc='HKCU'; Run='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; App='HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' },
  @{ Loc='HKLM'; Run='HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run'; App='HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' },
  @{ Loc='HKLM32'; Run='HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run'; App='HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32' }
)
foreach ($src in $sources) {
  if (Test-Path $src.Run) {
    $props = (Get-Item $src.Run).Property
    $runObj = Get-ItemProperty $src.Run -ErrorAction SilentlyContinue
    $appObj = if (Test-Path $src.App) { Get-ItemProperty $src.App -ErrorAction SilentlyContinue } else { $null }
    foreach ($name in $props) {
      $cmd = [string]$runObj.$name
      $enabled = $true
      if ($appObj -and $null -ne $appObj.$name) {
        $bytes = [byte[]]$appObj.$name
        if ($bytes.Length -gt 0 -and ($bytes[0] -eq 3 -or $bytes[0] -eq 1)) { $enabled = $false }
      }
      $items += [PSCustomObject]@{
        id = ($src.Loc + '::' + $name)
        name = [string]$name
        command = $cmd
        location = $src.Loc
        reg_path = $src.Run
        task_path = ''
        enabled = $enabled
      }
    }
  }
}

$folders = @(
  (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup'),
  (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\Startup')
)
foreach ($dir in $folders) {
  if (Test-Path $dir) {
    Get-ChildItem -Path $dir -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object {
      $items += [PSCustomObject]@{
        id = ('Folder::' + $_.FullName)
        name = $_.BaseName
        command = $_.FullName
        location = 'Folder'
        reg_path = $_.FullName
        task_path = ''
        enabled = $true
      }
    }
  }
}

Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object {
  $_.TaskPath -notlike '\Microsoft\Windows\*' -and ($_.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' })
} | ForEach-Object {
  $act = ($_.Actions | Select-Object -First 1)
  $cmdStr = if ($act) { ([string]$act.Execute + ' ' + [string]$act.Arguments).Trim() } else { '' }
  $items += [PSCustomObject]@{
    id = ('Task::' + $_.TaskPath + $_.TaskName)
    name = [string]$_.TaskName
    command = $cmdStr
    location = 'Task'
    reg_path = [string]$_.TaskPath
    task_path = [string]$_.TaskPath
    enabled = ([string]$_.State -ne 'Disabled')
  }
}

if ($items.Count -gt 0) { $items | ConvertTo-Json -Compress } else { '[]' }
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
        if let Ok(entry) = serde_json::from_value::<StartupEntry>(v) { list.push(entry); }
    }
    Ok(list)
}

pub fn toggle_startup_item(location: &str, name: &str, enable: bool, task_path: &str) -> Result<String, String> {
    if location == "Task" {
        let cmd = if enable { "Enable-ScheduledTask" } else { "Disable-ScheduledTask" };
        let ps = format!("{c} -TaskPath {tp} -TaskName {n} -ErrorAction Stop | Out-Null; 'OK'", c = cmd, tp = ps_quote(task_path), n = ps_quote(name));
        let out = run_ps(&ps)?;
        if out.contains("OK") {
            return Ok(format!("{} scheduled task: {}", if enable { "Enabled" } else { "Disabled" }, name));
        }
        return Err("Failed toggling scheduled task (Administrator required).".to_string());
    }
    if location == "Folder" {
        return Err("Startup folder shortcuts can be deleted directly.".to_string());
    }

    let app_path = match location {
        "HKLM" => "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run",
        "HKLM32" => "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32",
        _ => "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run",
    };
    let first_byte = if enable { 2 } else { 3 };
    let ps = format!(
        "if (-not (Test-Path {p})) {{ New-Item -Path {p} -Force | Out-Null }}; $b = [byte[]]@({fb},0,0,0,0,0,0,0,0,0,0,0); Set-ItemProperty -Path {p} -Name {n} -Value $b -Type Binary -Force",
        p = ps_quote(app_path), n = ps_quote(name), fb = first_byte
    );
    run_ps(&ps)?;
    Ok(format!("{} startup item: {}", if enable { "Enabled" } else { "Disabled" }, name))
}

pub fn delete_startup_item(location: &str, reg_path: &str, name: &str, command: &str) -> Result<String, String> {
    if location == "Folder" {
        let p = PathBuf::from(reg_path);
        if p.exists() { std::fs::remove_file(&p).map_err(|e| e.to_string())?; }
        return Ok(format!("Deleted startup shortcut: {}", name));
    }
    if location == "Task" {
        let ps = format!("Unregister-ScheduledTask -TaskPath {tp} -TaskName {n} -Confirm:$false -ErrorAction Stop; 'OK'", tp = ps_quote(reg_path), n = ps_quote(name));
        let out = run_ps(&ps)?;
        if out.contains("OK") { return Ok(format!("Removed scheduled startup task: {}", name)); }
        return Err("Could not remove scheduled task (Run as Admin).".to_string());
    }

    let backup = RegistryBackupItem {
        path: reg_path.to_string(),
        name: name.to_string(),
        existed: true,
        value_type: "String".to_string(),
        value: Some(command.to_string()),
    };
    let _ = save_snapshot("startup", &format!("Delete Startup: {}", name), vec![backup], Vec::new());

    let ps = format!("Remove-ItemProperty -Path {p} -Name {n} -ErrorAction SilentlyContinue", p = ps_quote(reg_path), n = ps_quote(name));
    run_ps(&ps)?;
    Ok(format!("Removed startup item: {}", name))
}
