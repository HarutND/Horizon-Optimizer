mod modules;

use std::collections::HashMap;
use tauri::State;

use modules::cleaner::{run_cleaner, scan_clean_targets, CleanResult, CleanTargetInfo};
use modules::debloat::{list_installed_appx, reinstall_appx_package, remove_appx_package, InstalledAppx};
use modules::services::{list_windows_services, set_service_mode, WinServiceItem};
use modules::snapshot::{
    create_windows_restore_point, delete_snapshot, list_snapshots, restore_all_snapshots,
    restore_snapshot, SnapshotEntry,
};
use modules::startup::{delete_startup_item, list_startup_items, toggle_startup_item, StartupEntry};
use modules::telemetry::{collect_telemetry, HardwareSnapshot, TelemetryState};
use modules::tweaks::{
    apply_tweak, check_tweaks_status, revert_tweak, RegistryAction, ServiceAction, TweakCheckRequest,
};
use modules::uninstaller::{
    delete_leftovers, list_installed_apps, run_official_uninstaller, scan_app_leftovers,
    InstalledApp, LeftoverItem,
};
use modules::utils::{elevate_self, restart_explorer};

#[tauri::command]
fn get_telemetry(state: State<TelemetryState>, include_sensors: bool) -> HardwareSnapshot {
    collect_telemetry(&state, include_sensors)
}

#[tauri::command]
fn relaunch_as_admin(app: tauri::AppHandle) -> Result<(), String> {
    elevate_self()?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
fn cmd_restart_explorer() -> Result<String, String> {
    restart_explorer()
}

#[tauri::command]
fn cmd_check_tweaks(requests: Vec<TweakCheckRequest>) -> Result<HashMap<String, bool>, String> {
    check_tweaks_status(requests)
}

#[tauri::command]
fn cmd_apply_tweak(
    label: String,
    actions: Vec<RegistryAction>,
    services: Vec<ServiceAction>,
    invoke_script: Option<String>,
) -> Result<String, String> {
    apply_tweak(&label, actions, services, invoke_script)
}

#[tauri::command]
fn cmd_revert_tweak(
    label: String,
    actions: Vec<RegistryAction>,
    services: Vec<ServiceAction>,
    undo_script: Option<String>,
) -> Result<String, String> {
    revert_tweak(&label, actions, services, undo_script)
}

#[tauri::command]
fn cmd_list_appx() -> Result<Vec<InstalledAppx>, String> {
    list_installed_appx()
}

#[tauri::command]
fn cmd_remove_appx(app_ids: Vec<String>, method: String) -> Result<String, String> {
    remove_appx_package(app_ids, &method)
}

#[tauri::command]
fn cmd_reinstall_appx(winget_id: String) -> Result<String, String> {
    reinstall_appx_package(&winget_id)
}

#[tauri::command]
fn cmd_list_installed_apps() -> Result<Vec<InstalledApp>, String> {
    list_installed_apps()
}

#[tauri::command]
fn cmd_run_uninstaller(cmd: String) -> Result<String, String> {
    run_official_uninstaller(&cmd)
}

#[tauri::command]
fn cmd_scan_leftovers(app_name: String, publisher: String, install_location: String) -> Result<Vec<LeftoverItem>, String> {
    scan_app_leftovers(&app_name, &publisher, &install_location)
}

#[tauri::command]
fn cmd_delete_leftovers(items: Vec<LeftoverItem>) -> Result<String, String> {
    delete_leftovers(items)
}

#[tauri::command]
fn cmd_list_startup() -> Result<Vec<StartupEntry>, String> {
    list_startup_items()
}

#[tauri::command]
fn cmd_toggle_startup(location: String, name: String, enable: bool, task_path: String) -> Result<String, String> {
    toggle_startup_item(&location, &name, enable, &task_path)
}

#[tauri::command]
fn cmd_delete_startup(location: String, reg_path: String, name: String, command: String) -> Result<String, String> {
    delete_startup_item(&location, &reg_path, &name, &command)
}

#[tauri::command]
fn cmd_list_services() -> Result<Vec<WinServiceItem>, String> {
    list_windows_services()
}

#[tauri::command]
fn cmd_set_service_mode(name: String, previous_mode: String, new_mode: String, stop_now: bool) -> Result<String, String> {
    set_service_mode(&name, &previous_mode, &new_mode, stop_now)
}

#[tauri::command]
fn cmd_scan_cleaner(ids: Vec<String>) -> Result<Vec<CleanTargetInfo>, String> {
    scan_clean_targets(ids)
}

#[tauri::command]
fn cmd_run_cleaner(ids: Vec<String>) -> Result<CleanResult, String> {
    run_cleaner(ids)
}

#[tauri::command]
fn cmd_create_restore_point(description: String) -> Result<String, String> {
    create_windows_restore_point(&description)
}

#[tauri::command]
fn cmd_list_snapshots() -> Result<Vec<SnapshotEntry>, String> {
    list_snapshots()
}

#[tauri::command]
fn cmd_restore_snapshot(id: String) -> Result<String, String> {
    restore_snapshot(&id)
}

#[tauri::command]
fn cmd_restore_all_snapshots() -> Result<String, String> {
    restore_all_snapshots()
}

#[tauri::command]
fn cmd_delete_snapshot(id: String) -> Result<(), String> {
    delete_snapshot(&id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(TelemetryState::new())
        .invoke_handler(tauri::generate_handler![
            get_telemetry,
            relaunch_as_admin,
            cmd_restart_explorer,
            cmd_check_tweaks,
            cmd_apply_tweak,
            cmd_revert_tweak,
            cmd_list_appx,
            cmd_remove_appx,
            cmd_reinstall_appx,
            cmd_list_installed_apps,
            cmd_run_uninstaller,
            cmd_scan_leftovers,
            cmd_delete_leftovers,
            cmd_list_startup,
            cmd_toggle_startup,
            cmd_delete_startup,
            cmd_list_services,
            cmd_set_service_mode,
            cmd_scan_cleaner,
            cmd_run_cleaner,
            cmd_create_restore_point,
            cmd_list_snapshots,
            cmd_restore_snapshot,
            cmd_restore_all_snapshots,
            cmd_delete_snapshot
        ])
        .run(tauri::generate_context!())
        .expect("error while running Horizon Optimizer v2");
}
