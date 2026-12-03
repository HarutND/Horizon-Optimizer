use std::path::PathBuf;
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

/// Run Windows PowerShell 5.1 silently (required for Appx & SystemRestore modules).
pub fn run_ps(script: &str) -> Result<String, String> {
    let wrapped = format!(
        "$OutputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $ErrorActionPreference = 'SilentlyContinue'; {}",
        script
    );
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &wrapped]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd.output().map_err(|e| format!("Failed to spawn PowerShell: {}", e))?;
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

pub fn ps_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

pub fn check_is_admin() -> bool {
    let script = r#"
$p = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if ($p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { '1' } else { '0' }
"#;
    matches!(run_ps(script), Ok(ref out) if out.trim() == "1")
}

pub fn elevate_self() -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe_str = exe.to_string_lossy();
    let script = format!("Start-Process -FilePath {} -Verb RunAs", ps_quote(&exe_str));
    run_ps(&script)?;
    Ok(())
}

pub fn restart_explorer() -> Result<String, String> {
    run_ps("Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 350; if (-not (Get-Process explorer -ErrorAction SilentlyContinue)) { Start-Process explorer.exe }")?;
    Ok("File Explorer restarted.".to_string())
}

pub fn app_data_dir() -> PathBuf {
    let base = std::env::var("APPDATA").map(PathBuf::from).unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("HorizonOptimizer");
    let _ = std::fs::create_dir_all(&dir);
    dir
}
