use serde::Serialize;
use std::path::PathBuf;
use walkdir::WalkDir;

use crate::modules::utils::run_ps;

#[derive(Serialize)]
pub struct CleanTargetInfo {
    pub id: String,
    pub size_bytes: u64,
    pub file_count: u64,
}

#[derive(Serialize)]
pub struct CleanResult {
    pub freed_bytes: u64,
    pub deleted_files: u64,
}

fn target_paths(id: &str) -> Vec<PathBuf> {
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let roam = std::env::var("APPDATA").unwrap_or_default();
    let temp = std::env::var("TEMP").unwrap_or_default();
    let windir = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".to_string());

    match id {
        "user_temp" => vec![PathBuf::from(temp)],
        "win_temp" => vec![PathBuf::from(&windir).join("Temp")],
        "prefetch" => vec![PathBuf::from(&windir).join("Prefetch")],
        "win_update_cache" => vec![PathBuf::from(&windir).join("SoftwareDistribution").join("Download")],
        "shader_cache" => vec![
            PathBuf::from(&local).join("D3DSCache"),
            PathBuf::from(&local).join("NVIDIA").join("DXCache"),
            PathBuf::from(&local).join("NVIDIA").join("GLCache"),
            PathBuf::from(&local).join("AMD").join("DxCache"),
            PathBuf::from(&local).join("Intel").join("ShaderCache"),
        ],
        "crash_dumps" => vec![
            PathBuf::from(&local).join("CrashDumps"),
            PathBuf::from(&local).join("Microsoft\\Windows\\WER"),
        ],
        "browser_cache" => vec![
            PathBuf::from(&local).join("Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data"),
            PathBuf::from(&local).join("Microsoft\\Edge\\User Data\\Default\\Cache\\Cache_Data"),
            PathBuf::from(&local).join("BraveSoftware\\Brave-Browser\\User Data\\Default\\Cache\\Cache_Data"),
            PathBuf::from(&local).join("Opera Software\\Opera Stable\\Cache\\Cache_Data"),
            PathBuf::from(&local).join("Mozilla\\Firefox\\Profiles"),
        ],
        "apps_cache" => vec![
            PathBuf::from(&roam).join("discord\\Cache\\Cache_Data"),
            PathBuf::from(&roam).join("discord\\Code Cache"),
            PathBuf::from(&local).join("Steam\\htmlcache\\Cache"),
        ],
        _ => Vec::new(),
    }
}

fn scan_dir(path: &PathBuf) -> (u64, u64) {
    if !path.exists() { return (0, 0); }
    let mut bytes = 0u64;
    let mut files = 0u64;
    for entry in WalkDir::new(path).into_iter().filter_map(|e| e.ok()) {
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() { bytes += meta.len(); files += 1; }
        }
    }
    (bytes, files)
}

pub fn scan_clean_targets(ids: Vec<String>) -> Result<Vec<CleanTargetInfo>, String> {
    let mut results = Vec::new();
    for id in ids {
        if id == "recycle_bin" {
            let ps = "(New-Object -ComObject Shell.Application).NameSpace(10).Items() | Measure-Object -Property Size -Sum | Select-Object -ExpandProperty Sum";
            let sz = run_ps(ps).ok().and_then(|s| s.trim().parse::<u64>().ok()).unwrap_or(0);
            results.push(CleanTargetInfo { id, size_bytes: sz, file_count: if sz > 0 { 1 } else { 0 } });
            continue;
        }
        let mut total_bytes = 0u64;
        let mut total_files = 0u64;
        for p in target_paths(&id) {
            let (b, f) = scan_dir(&p);
            total_bytes += b;
            total_files += f;
        }
        results.push(CleanTargetInfo { id, size_bytes: total_bytes, file_count: total_files });
    }
    Ok(results)
}

pub fn run_cleaner(ids: Vec<String>) -> Result<CleanResult, String> {
    let mut freed_bytes = 0u64;
    let mut deleted_files = 0u64;

    for id in ids {
        if id == "recycle_bin" {
            let _ = run_ps("Clear-RecycleBin -Force -ErrorAction SilentlyContinue");
            continue;
        }
        for root in target_paths(&id) {
            if !root.exists() { continue; }
            for entry in WalkDir::new(&root).contents_first(true).into_iter().filter_map(|e| e.ok()) {
                let p = entry.path();
                if p == root { continue; }
                // For Firefox Profiles root, only delete inside cache2 folders so bookmarks/logins are untouched
                let p_low = p.to_string_lossy().to_lowercase();
                if p_low.contains("\\mozilla\\firefox\\profiles\\") && !p_low.contains("\\cache2\\") {
                    continue;
                }
                if p.is_file() {
                    let len = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    if std::fs::remove_file(p).is_ok() { freed_bytes += len; deleted_files += 1; }
                } else if p.is_dir() {
                    let _ = std::fs::remove_dir(p);
                }
            }
        }
    }

    Ok(CleanResult { freed_bytes, deleted_files })
}
