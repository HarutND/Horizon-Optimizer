use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use crate::modules::snapshot::{save_snapshot, RegistryBackupItem, ServiceBackupItem};
use crate::modules::utils::{ps_quote, run_ps};

#[derive(Serialize, Deserialize, Clone)]
pub struct RegistryAction {
    pub path: String,
    pub name: String,
    pub value_type: String, // "DWord" | "QWord" | "String"
    pub apply_value: String,
    pub revert_value: Option<String>, // None = delete property
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ServiceAction {
    pub name: String,
    pub apply_type: String,
    pub original_type: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct TweakCheckRequest {
    pub id: String,
    pub actions: Vec<RegistryAction>,
    pub services: Vec<ServiceAction>,
}

fn read_registry_state(path: &str, name: &str) -> RegistryBackupItem {
    let ps = format!(
        "$p = {p}; $n = {n}; if (Test-Path $p) {{ $item = Get-ItemProperty -Path $p -Name $n -ErrorAction SilentlyContinue; if ($null -ne $item -and $null -ne $item.$n) {{ $val = $item.$n; $kind = if ($val -is [long]) {{ 'QWord' }} elseif ($val -is [int]) {{ 'DWord' }} else {{ 'String' }}; @{{ existed = $true; value_type = $kind; value = [string]$val }} | ConvertTo-Json -Compress }} else {{ '{{\"existed\":false,\"value_type\":\"DWord\",\"value\":null}}' }} }} else {{ '{{\"existed\":false,\"value_type\":\"DWord\",\"value\":null}}' }}",
        p = ps_quote(path), n = ps_quote(name)
    );
    if let Ok(out) = run_ps(&ps) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&out) {
            return RegistryBackupItem {
                path: path.to_string(),
                name: name.to_string(),
                existed: v.get("existed").and_then(|x| x.as_bool()).unwrap_or(false),
                value_type: v.get("value_type").and_then(|x| x.as_str()).unwrap_or("DWord").to_string(),
                value: v.get("value").and_then(|x| x.as_str()).map(|s| s.to_string()),
            };
        }
    }
    RegistryBackupItem { path: path.to_string(), name: name.to_string(), existed: false, value_type: "DWord".to_string(), value: None }
}

pub fn check_tweaks_status(requests: Vec<TweakCheckRequest>) -> Result<HashMap<String, bool>, String> {
    let payload = serde_json::to_string(&requests).map_err(|e| e.to_string())?;
    let ps = format!(
        "$reqs = {json} | ConvertFrom-Json; $res = @{{}}; foreach ($r in $reqs) {{ if (($r.actions.Count -eq 0) -and ($r.services.Count -eq 0)) {{ $res[$r.id] = $false; continue }} $allMatch = $true; foreach ($a in $r.actions) {{ if (-not (Test-Path $a.path)) {{ $allMatch = $false; break }} $item = Get-ItemProperty -Path $a.path -Name $a.name -ErrorAction SilentlyContinue; if ($null -eq $item -or $null -eq $item.($a.name)) {{ $allMatch = $false; break }} if ([string]$item.($a.name) -ne [string]$a.apply_value) {{ $allMatch = $false; break }} }} if ($allMatch) {{ foreach ($s in $r.services) {{ $svc = Get-Service -Name $s.name -ErrorAction SilentlyContinue; if ($svc -and ([string]$svc.StartType -ne [string]$s.apply_type)) {{ $allMatch = $false; break }} }} }} $res[$r.id] = $allMatch }} $res | ConvertTo-Json -Compress",
        json = ps_quote(&payload)
    );
    let out = run_ps(&ps)?;
    Ok(serde_json::from_str(&out).unwrap_or_default())
}

pub fn apply_tweak(
    label: &str,
    actions: Vec<RegistryAction>,
    services: Vec<ServiceAction>,
    invoke_script: Option<String>,
) -> Result<String, String> {
    let mut reg_backups = Vec::new();
    for act in &actions {
        reg_backups.push(read_registry_state(&act.path, &act.name));
    }
    let mut svc_backups = Vec::new();
    for svc in &services {
        let cur_mode = run_ps(&format!("(Get-Service -Name {} -ErrorAction SilentlyContinue).StartType", ps_quote(&svc.name)))
            .ok().filter(|s| !s.is_empty()).unwrap_or_else(|| svc.original_type.clone());
        svc_backups.push(ServiceBackupItem { name: svc.name.clone(), start_type: cur_mode });
    }
    if !reg_backups.is_empty() || !svc_backups.is_empty() {
        let _ = save_snapshot("tweak", label, reg_backups, svc_backups);
    }

    for act in &actions {
        let t = if act.value_type.eq_ignore_ascii_case("QWord") { "QWord" }
                else if act.value_type.eq_ignore_ascii_case("DWord") { "DWord" }
                else { "String" };
        let is_num = t == "DWord" || t == "QWord";
        let ps = format!(
            "if (-not (Test-Path {p})) {{ New-Item -Path {p} -Force | Out-Null }}; Set-ItemProperty -Path {p} -Name {n} -Value {v} -Type {t} -Force",
            p = ps_quote(&act.path), n = ps_quote(&act.name),
            v = if is_num { act.apply_value.clone() } else { ps_quote(&act.apply_value) }, t = t
        );
        run_ps(&ps)?;
    }

    for svc in &services {
        let stop_extra = if svc.apply_type.eq_ignore_ascii_case("Disabled") {
            format!("Stop-Service -Name {} -Force -ErrorAction SilentlyContinue;", ps_quote(&svc.name))
        } else { String::new() };
        let _ = run_ps(&format!(
            "if (Get-Service -Name {n} -ErrorAction SilentlyContinue) {{ Set-Service -Name {n} -StartupType {m} -ErrorAction SilentlyContinue; {st} }}",
            n = ps_quote(&svc.name), m = svc.apply_type, st = stop_extra
        ));
    }

    if let Some(script) = invoke_script {
        if !script.trim().is_empty() {
            let _ = run_ps(&script);
        }
    }

    Ok(format!("Applied: {}", label))
}

pub fn revert_tweak(
    label: &str,
    actions: Vec<RegistryAction>,
    services: Vec<ServiceAction>,
    undo_script: Option<String>,
) -> Result<String, String> {
    for act in &actions {
        let ps = match &act.revert_value {
            Some(val) => {
                let t = if act.value_type.eq_ignore_ascii_case("QWord") { "QWord" }
                        else if act.value_type.eq_ignore_ascii_case("DWord") { "DWord" }
                        else { "String" };
                let is_num = t == "DWord" || t == "QWord";
                format!(
                    "if (-not (Test-Path {p})) {{ New-Item -Path {p} -Force | Out-Null }}; Set-ItemProperty -Path {p} -Name {n} -Value {v} -Type {t} -Force",
                    p = ps_quote(&act.path), n = ps_quote(&act.name),
                    v = if is_num { val.clone() } else { ps_quote(val) }, t = t
                )
            }
            None => format!(
                "if (Test-Path {p}) {{ Remove-ItemProperty -Path {p} -Name {n} -ErrorAction SilentlyContinue }}",
                p = ps_quote(&act.path), n = ps_quote(&act.name)
            ),
        };
        let _ = run_ps(&ps);
    }

    for svc in &services {
        let _ = run_ps(&format!(
            "if (Get-Service -Name {n} -ErrorAction SilentlyContinue) {{ Set-Service -Name {n} -StartupType {m} -ErrorAction SilentlyContinue }}",
            n = ps_quote(&svc.name), m = svc.original_type
        ));
    }

    if let Some(script) = undo_script {
        if !script.trim().is_empty() {
            let _ = run_ps(&script);
        }
    }

    Ok(format!("Reverted: {}", label))
}
