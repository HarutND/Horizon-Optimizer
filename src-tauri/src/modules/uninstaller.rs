use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use walkdir::WalkDir;

use crate::modules::utils::{ps_quote, run_ps};

#[derive(Serialize, Deserialize, Clone)]
pub struct InstalledApp {
    pub display_name: String,
    pub publisher: String,
    pub version: String,
    pub install_location: String,
    pub uninstall_string: String,
    pub quiet_uninstall_string: String,
    pub registry_key: String,
    pub estimated_size_kb: u64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct LeftoverItem {
    pub kind: String, // "folder" | "file" | "registry"
    pub path: String,
    pub size_bytes: u64,
    pub confidence: String, // "high" | "medium"
}

pub fn list_installed_apps() -> Result<Vec<InstalledApp>, String> {
    let ps = r#"
$paths = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$apps = foreach ($p in $paths) {
  Get-ItemProperty -Path $p -ErrorAction SilentlyContinue | Where-Object {
    $_.DisplayName -and -not $_.SystemComponent -and ($_.UninstallString -or $_.QuietUninstallString)
  } | ForEach-Object {
    [PSCustomObject]@{
      display_name = [string]$_.DisplayName
      publisher = [string]$_.Publisher
      version = [string]$_.DisplayVersion
      install_location = [string]$_.InstallLocation
      uninstall_string = [string]$_.UninstallString
      quiet_uninstall_string = [string]$_.QuietUninstallString
      registry_key = [string]$_.PSPath
      estimated_size_kb = if ($_.EstimatedSize) { [uint64]$_.EstimatedSize } else { 0 }
    }
  }
}
$unique = $apps | Sort-Object display_name -Unique
if ($unique) { $unique | ConvertTo-Json -Compress } else { '[]' }
"#;
    let out = run_ps(ps)?;
    if out.is_empty() || out == "[]" { return Ok(Vec::new()); }
    let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
    let arr = match val {
        serde_json::Value::Array(a) => a,
        serde_json::Value::Object(_) => vec![val],
        _ => Vec::new(),
    };
    let mut apps = Vec::new();
    for item in arr {
        if let Ok(app) = serde_json::from_value::<InstalledApp>(item) { apps.push(app); }
    }
    Ok(apps)
}

pub fn run_official_uninstaller(uninstall_cmd: &str) -> Result<String, String> {
    if uninstall_cmd.trim().is_empty() { return Err("No uninstall command available.".to_string()); }
    let ps = format!("Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', {} -Wait", ps_quote(uninstall_cmd));
    run_ps(&ps)?;
    Ok("Official uninstaller finished. Scanning for leftovers...".to_string())
}

fn dir_size(path: &PathBuf) -> u64 {
    WalkDir::new(path).max_depth(6).into_iter().filter_map(|e| e.ok()).filter_map(|e| e.metadata().ok()).filter(|m| m.is_file()).map(|m| m.len()).sum()
}

fn is_protected_name(name_lower: &str) -> bool {
    const PROTECTED: &[&str] = &[
        "windows", "microsoft", "system32", "syswow64", "common files", "windowsapps",
        "packages", "temp", "programs", "default", "public", "all users", "drivers",
        "intel", "amd", "nvidia", "google", "mozilla", "horizonoptimizer", "start menu",
    ];
    name_lower.len() < 3 || PROTECTED.contains(&name_lower)
}

pub fn scan_app_leftovers(app_name: &str, publisher: &str, install_location: &str) -> Result<Vec<LeftoverItem>, String> {
    let mut results: Vec<LeftoverItem> = Vec::new();

    let clean_app = app_name.split(|c: char| c == '(' || c == '-' || c == '_').next().unwrap_or(app_name).trim().to_lowercase();
    let mut tokens: Vec<String> = Vec::new();
    if !is_protected_name(&clean_app) { tokens.push(clean_app.clone()); }
    let first_word = clean_app.split_whitespace().next().unwrap_or("").to_string();
    if first_word.len() >= 4 && !is_protected_name(&first_word) && !tokens.contains(&first_word) {
        tokens.push(first_word);
    }

    // 1. Original Install Location
    if !install_location.trim().is_empty() {
        let p = PathBuf::from(install_location.trim());
        if p.exists() && p.is_dir() {
            let low = p.to_string_lossy().to_lowercase();
            if !low.ends_with("\\program files") && !low.ends_with("\\program files (x86)") && !low.contains("\\windows\\") {
                results.push(LeftoverItem {
                    kind: "folder".to_string(),
                    path: p.to_string_lossy().to_string(),
                    size_bytes: dir_size(&p),
                    confidence: "high".to_string(),
                });
            }
        }
    }

    // 2. AppData, LocalAppData, LocalAppDataPrograms (Electron/Squirrel), ProgramData, Program Files, Start Menu
    let mut scan_roots: Vec<PathBuf> = [
        std::env::var("APPDATA").ok(),
        std::env::var("LOCALAPPDATA").ok(),
        std::env::var("PROGRAMDATA").ok(),
        std::env::var("ProgramFiles").ok(),
        std::env::var("ProgramFiles(x86)").ok(),
    ].into_iter().flatten().map(PathBuf::from).collect();

    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        scan_roots.push(PathBuf::from(&local).join("Programs"));
    }
    if let Ok(roam) = std::env::var("APPDATA") {
        scan_roots.push(PathBuf::from(&roam).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }

    for root in scan_roots {
        if let Ok(entries) = std::fs::read_dir(&root) {
            for entry in entries.flatten() {
                let path = entry.path();
                let fname = entry.file_name().to_string_lossy().to_lowercase();
                if is_protected_name(&fname) { continue; }
                if tokens.iter().any(|t| fname == *t || fname.contains(t)) {
                    let p_str = path.to_string_lossy().to_string();
                    if !results.iter().any(|r| r.path.eq_ignore_ascii_case(&p_str)) {
                        let is_dir = path.is_dir();
                        let sz = if is_dir { dir_size(&path) } else { entry.metadata().map(|m| m.len()).unwrap_or(0) };
                        results.push(LeftoverItem {
                            kind: if is_dir { "folder" } else { "file" }.to_string(),
                            path: p_str,
                            size_bytes: sz,
                            confidence: if fname == clean_app { "high" } else { "medium" }.to_string(),
                        });
                    }
                }
            }
        }
    }

    // 3. Leftover Registry Keys (HKCUSoftware, HKLMSOFTWARE, WOW6432Node)
    if !tokens.is_empty() {
        let token = &tokens[0];
        let pub_clean = publisher.trim().to_lowercase();
        let ps = format!(
            "$tok = {tok}; $pub = {pub_c}; $roots = @('HKCU:\\Software', 'HKLM:\\SOFTWARE', 'HKLM:\\SOFTWARE\\WOW6432Node'); $found = @(); foreach ($r in $roots) {{ Get-ChildItem -Path $r -ErrorAction SilentlyContinue | ForEach-Object {{ $n = $_.PSChildName.ToLower(); if ($n.Length -ge 3 -and $n -notin @('microsoft','windows','classes','policies','clients','registeredapplications','wow6432node')) {{ if ($n -eq $tok -or ($tok.Length -ge 5 -and $n -like ('*' + $tok + '*'))) {{ $found += ($r + '\\' + $_.PSChildName) }} }} }} }} if ($found.Count -gt 0) {{ $found | ConvertTo-Json -Compress }} else {{ '[]' }}",
            tok = ps_quote(token), pub_c = ps_quote(&pub_clean)
        );
        if let Ok(out) = run_ps(&ps) {
            let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
            let arr = match val {
                serde_json::Value::Array(a) => a,
                serde_json::Value::String(s) => vec![serde_json::Value::String(s)],
                _ => Vec::new(),
            };
            for k in arr {
                if let Some(reg_path) = k.as_str() {
                    results.push(LeftoverItem {
                        kind: "registry".to_string(),
                        path: reg_path.to_string(),
                        size_bytes: 0,
                        confidence: "medium".to_string(),
                    });
                }
            }
        }
    }

    Ok(results)
}

pub fn delete_leftovers(items: Vec<LeftoverItem>) -> Result<String, String> {
    let mut removed = 0usize;
    for item in items {
        let low = item.path.to_lowercase();
        if low == "c:\\"
            || low.ends_with("\\windows")
            || low.ends_with("\\program files")
            || low.ends_with("\\program files (x86)")
            || low.ends_with("\\appdata\\roaming")
            || low.ends_with("\\appdata\\local")
            || low.ends_with("\\programdata")
        {
            continue;
        }
        if item.kind == "folder" {
            if std::fs::remove_dir_all(&item.path).is_ok() { removed += 1; }
        } else if item.kind == "file" {
            if std::fs::remove_file(&item.path).is_ok() { removed += 1; }
        } else if item.kind == "registry"
            && (low.starts_with("hkcu:\\software\\") || low.starts_with("hklm:\\software\\"))
        {
            let ps = format!("Remove-Item -Path {} -Recurse -Force -ErrorAction SilentlyContinue", ps_quote(&item.path));
            if run_ps(&ps).is_ok() { removed += 1; }
        }
    }
    Ok(format!("Successfully cleaned {} leftover item(s).", removed))
}
