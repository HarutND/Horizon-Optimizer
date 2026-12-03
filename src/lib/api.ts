import { invoke } from '@tauri-apps/api/core';
import type { RegistryActionDef, ServiceActionDef } from '../data/catalogs';

export interface HardwareSnapshot {
  cpu_usage: number; cpu_temp: number | null;
  gpu_usage: number | null; gpu_temp: number | null; gpu_name: string | null;
  ram_used_gb: number; ram_total_gb: number; ram_percent: number;
  is_admin: boolean; os_name: string; os_build: string; is_win11: boolean;
}
export interface InstalledAppx { name: string; package_full_name: string; version: string; }
export interface InstalledApp {
  display_name: string; publisher: string; version: string; install_location: string;
  uninstall_string: string; quiet_uninstall_string: string; registry_key: string; estimated_size_kb: number;
}
export interface LeftoverItem { kind: 'folder' | 'file' | 'registry'; path: string; size_bytes: number; confidence: 'high' | 'medium'; }
export interface StartupEntry { id: string; name: string; command: string; location: string; reg_path: string; task_path: string; enabled: boolean; }
export interface WinServiceItem { name: string; display_name: string; status: string; start_type: string; }
export interface CleanTargetInfo { id: string; size_bytes: number; file_count: number; }
export interface CleanResult { freed_bytes: number; deleted_files: number; }
export interface SnapshotEntry {
  id: string; created_at: string; category: string; label: string;
  registry_items: { path: string; name: string; existed: boolean; value: string | null }[];
  service_items: { name: string; start_type: string }[];
}

export const api = {
  getTelemetry: (includeSensors: boolean) => invoke<HardwareSnapshot>('get_telemetry', { includeSensors }),
  relaunchAsAdmin: () => invoke<void>('relaunch_as_admin'),
  restartExplorer: () => invoke<string>('cmd_restart_explorer'),
  checkTweaks: (requests: { id: string; actions: RegistryActionDef[]; services: ServiceActionDef[] }[]) =>
    invoke<Record<string, boolean>>('cmd_check_tweaks', { requests }),
  applyTweak: (label: string, actions: RegistryActionDef[], services: ServiceActionDef[], invokeScript?: string) =>
    invoke<string>('cmd_apply_tweak', { label, actions, services, invokeScript: invokeScript || null }),
  revertTweak: (label: string, actions: RegistryActionDef[], services: ServiceActionDef[], undoScript?: string) =>
    invoke<string>('cmd_revert_tweak', { label, actions, services, undoScript: undoScript || null }),
  listAppx: () => invoke<InstalledAppx[]>('cmd_list_appx'),
  removeAppx: (appIds: string[], method: string) => invoke<string>('cmd_remove_appx', { appIds, method }),
  reinstallAppx: (wingetId: string) => invoke<string>('cmd_reinstall_appx', { wingetId }),
  listInstalledApps: () => invoke<InstalledApp[]>('cmd_list_installed_apps'),
  runUninstaller: (cmd: string) => invoke<string>('cmd_run_uninstaller', { cmd }),
  scanLeftovers: (appName: string, publisher: string, installLocation: string) =>
    invoke<LeftoverItem[]>('cmd_scan_leftovers', { appName, publisher, installLocation }),
  deleteLeftovers: (items: LeftoverItem[]) => invoke<string>('cmd_delete_leftovers', { items }),
  listStartup: () => invoke<StartupEntry[]>('cmd_list_startup'),
  toggleStartup: (location: string, name: string, enable: boolean, taskPath: string) =>
    invoke<string>('cmd_toggle_startup', { location, name, enable, taskPath }),
  deleteStartup: (location: string, regPath: string, name: string, command: string) =>
    invoke<string>('cmd_delete_startup', { location, regPath, name, command }),
  listServices: () => invoke<WinServiceItem[]>('cmd_list_services'),
  setServiceMode: (name: string, previousMode: string, newMode: string, stopNow: boolean) =>
    invoke<string>('cmd_set_service_mode', { name, previousMode, newMode, stopNow }),
  scanCleaner: (ids: string[]) => invoke<CleanTargetInfo[]>('cmd_scan_cleaner', { ids }),
  runCleaner: (ids: string[]) => invoke<CleanResult>('cmd_run_cleaner', { ids }),
  createRestorePoint: (description: string) => invoke<string>('cmd_create_restore_point', { description }),
  listSnapshots: () => invoke<SnapshotEntry[]>('cmd_list_snapshots'),
  restoreSnapshot: (id: string) => invoke<string>('cmd_restore_snapshot', { id }),
  restoreAllSnapshots: () => invoke<string>('cmd_restore_all_snapshots'),
  deleteSnapshot: (id: string) => invoke<void>('cmd_delete_snapshot', { id })
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0; let val = bytes;
  while (val >= 1024 && idx < units.length - 1) { val /= 1024; idx++; }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
