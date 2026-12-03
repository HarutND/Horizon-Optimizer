import { invoke } from '@tauri-apps/api/core';
import type { HardwareProfile, RegistryActionDef } from '../data/catalogs';

export interface LiveHudStats {
  cpu_usage: number;
  gpu_usage: number | null;
  gpu_temp: number | null;
  ram_used_gb: number;
  ram_total_gb: number;
  ram_percent: number;
}

export interface InstalledApp {
  id: string;
  display_name: string;
  publisher: string;
  version: string;
  install_date: string;
  install_location: string;
  uninstall_string: string;
  quiet_uninstall_string: string;
  display_icon: string;
  estimated_size_kb: number;
  category: 'microsoft' | 'third_party';
}

export interface IconCandidate {
  id: string;
  display_name: string;
  display_icon: string;
  install_location: string;
  uninstall_string: string;
}

export interface LeftoverItem {
  kind: 'folder' | 'file' | 'registry_key' | 'registry_value';
  path: string;
  size_bytes: number;
  confidence: string;
}

export interface InstalledAppx {
  name: string;
  package_full_name: string;
  version: string;
}

export interface StartupEntry {
  id: string;
  name: string;
  command: string;
  location: string;
  reg_path: string;
  enabled: boolean;
}

export interface WinServiceItem {
  name: string;
  display_name: string;
  status: string;
  start_type: string;
}

export interface CleanTargetInfo {
  id: string;
  size_bytes: number;
  file_count: number;
}

export interface CleanResult {
  freed_bytes: number;
  deleted_files: number;
}

export interface SnapshotEntry {
  id: string;
  created_at: string;
  category: string;
  label: string;
  registry_items: { path: string; name: string }[];
  service_items: { name: string; start_type: string }[];
}

export interface OutdatedAppItem {
  name: string;
  id: string;
  installed: string;
  available: string;
}

export interface DriverItem {
  device_name: string;
  provider: string;
  version: string;
  date: string;
  class_name: string;
  official_url: string;
}

export interface DownloadProgress {
  task_id: string;
  downloaded: number;
  total: number;
  speed_mbps: number;
  status: string;
}

export interface DownloadDone {
  saved_path: string;
  extracted_dir: string | null;
  launchable_exe: string | null;
}

export const api = {
  getLiveStats: () => invoke<LiveHudStats>('cmd_get_live_stats'),
  getHardwareProfile: () => invoke<HardwareProfile>('cmd_get_hardware_profile'),
  toggleFloatingHud: (show: boolean, pinned?: boolean) => invoke<boolean>('cmd_toggle_floating_hud', { show, pinned }),
  setHudPin: (pinned: boolean) => invoke<boolean>('cmd_set_hud_pin', { pinned }),
  relaunchAdmin: () => invoke<void>('cmd_relaunch_admin'),
  checkTweaks: (requests: { id: string; actions: RegistryActionDef[] }[]) => invoke<Record<string, boolean>>('cmd_check_tweaks', { requests }),
  applyTweak: (label: string, actions: RegistryActionDef[]) => invoke<string>('cmd_apply_tweak', { label, actions }),
  revertTweak: (label: string, actions: RegistryActionDef[]) => invoke<string>('cmd_revert_tweak', { label, actions }),
  listSnapshots: () => invoke<SnapshotEntry[]>('cmd_list_snapshots'),
  restoreSnapshot: (id: string) => invoke<string>('cmd_restore_snapshot', { id }),
  deleteSnapshot: (id: string) => invoke<void>('cmd_delete_snapshot', { id }),
  createRestorePoint: (description: string) => invoke<string>('cmd_create_restore_point', { description }),
  listInstalledApps: () => invoke<InstalledApp[]>('cmd_list_installed_apps'),
  extractAppIcons: (candidates: IconCandidate[]) => invoke<Record<string, string>>('cmd_extract_app_icons', { candidates }),
  runOfficialUninstaller: (uninstallCmd: string) => invoke<string>('cmd_run_official_uninstaller', { uninstallCmd }),
  scanLeftovers: (appName: string, publisher: string, installLocation: string) => invoke<LeftoverItem[]>('cmd_scan_leftovers', { appName, publisher, installLocation }),
  deleteLeftovers: (items: LeftoverItem[]) => invoke<string>('cmd_delete_leftovers', { items }),
  listAppx: () => invoke<InstalledAppx[]>('cmd_list_appx'),
  removeAppx: (pattern: string) => invoke<string>('cmd_remove_appx', { pattern }),
  listStartup: () => invoke<StartupEntry[]>('cmd_list_startup'),
  toggleStartup: (location: string, name: string, regPath: string, enable: boolean) => invoke<string>('cmd_toggle_startup', { location, name, regPath, enable }),
  listServices: () => invoke<WinServiceItem[]>('cmd_list_services'),
  setServiceMode: (name: string, previousMode: string, newMode: string) => invoke<string>('cmd_set_service_mode', { name, previousMode, newMode }),
  scanCleaner: (ids: string[]) => invoke<CleanTargetInfo[]>('cmd_scan_cleaner', { ids }),
  runCleaner: (ids: string[]) => invoke<CleanResult>('cmd_run_cleaner', { ids }),
  checkWingetUpdates: () => invoke<OutdatedAppItem[]>('cmd_check_winget_updates'),
  wingetInstallOrUpgrade: (id: string, isUpgrade: boolean) => invoke<string>('cmd_winget_install_or_upgrade', { id, isUpgrade }),
  listKeyDrivers: () => invoke<DriverItem[]>('cmd_list_key_drivers'),
  openUrl: (url: string) => invoke<void>('cmd_open_url', { url }),
  downloadDirect: (taskId: string, url: string, autoExtract: boolean) => invoke<DownloadDone>('cmd_download_direct', { taskId, url, autoExtract }),
  launchFile: (path: string) => invoke<void>('cmd_launch_file', { path })
};

export function fmtBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0, v = bytes;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${u[i]}`;
}
