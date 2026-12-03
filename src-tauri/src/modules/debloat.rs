use serde::Serialize;
use crate::modules::utils::{ps_quote, run_ps};

#[derive(Serialize)]
pub struct InstalledAppx {
    pub name: String,
    pub package_full_name: String,
    pub version: String,
}

pub fn list_installed_appx() -> Result<Vec<InstalledAppx>, String> {
    let ps = r#"
$pkgs = Get-AppxPackage | Select-Object Name, PackageFullName, Version
if ($pkgs) { $pkgs | ConvertTo-Json -Compress } else { '[]' }
"#;
    let out = run_ps(ps)?;
    if out.is_empty() || out == "[]" { return Ok(Vec::new()); }
    let val: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::json!([]));
    let arr = match val {
        serde_json::Value::Array(a) => a,
        serde_json::Value::Object(_) => vec![val],
        _ => Vec::new(),
    };
    let mut res = Vec::new();
    for item in arr {
        res.push(InstalledAppx {
            name: item.get("Name").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            package_full_name: item.get("PackageFullName").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            version: item.get("Version").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        });
    }
    Ok(res)
}

/// Remove AppX or WinGet packages (supports multi-AppId entries from Win11Debloat Apps.json).
pub fn remove_appx_package(app_ids: Vec<String>, method: &str) -> Result<String, String> {
    let mut removed_any = 0usize;
    for raw_id in &app_ids {
        let clean = raw_id.replace('*', "").trim().to_string();
        if clean.is_empty() { continue; }

        if method.eq_ignore_ascii_case("WinGet") {
            let ps = format!(
                "winget uninstall --id {id} --silent --force --accept-source-agreements 2>$null; $p = {pat}; Get-AppxPackage -Name $p | Remove-AppxPackage -ErrorAction SilentlyContinue; 'OK'",
                id = ps_quote(&clean),
                pat = ps_quote(&format!("*{}*", clean))
            );
            let _ = run_ps(&ps);
            removed_any += 1;
        } else {
            let pat = format!("*{}*", clean);
            let ps = format!(
                "$p = {pat}; Get-AppxPackage -AllUsers -Name $p -ErrorAction SilentlyContinue | Remove-AppxPackage -AllUsers -ErrorAction SilentlyContinue; Get-AppxPackage -Name $p -ErrorAction SilentlyContinue | Remove-AppxPackage -ErrorAction SilentlyContinue; Get-AppxProvisionedPackage -Online -ErrorAction SilentlyContinue | Where-Object {{ $_.DisplayName -like $p }} | Remove-AppxProvisionedPackage -Online -ErrorAction SilentlyContinue; 'OK'",
                pat = ps_quote(&pat)
            );
            let _ = run_ps(&ps);
            removed_any += 1;
        }
    }
    Ok(format!("Processed removal for {} package ID(s).", removed_any))
}

pub fn reinstall_appx_package(winget_id: &str) -> Result<String, String> {
    if winget_id.trim().is_empty() {
        return Err("No WinGet ID available for this app.".to_string());
    }
    let ps = format!(
        "winget install --id {id} --accept-package-agreements --accept-source-agreements --silent",
        id = ps_quote(winget_id.trim())
    );
    let out = run_ps(&ps)?;
    Ok(if out.is_empty() { format!("Reinstall triggered for {}", winget_id) } else { out })
}
