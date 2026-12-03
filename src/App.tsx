import React, { useEffect, useMemo, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  Activity, ArrowDown, ArrowUp, Box, Cpu, Download, ExternalLink, FolderOpen,
  HardDrive, History, Languages, Link2, Monitor, Package, Palette, Pin, Power,
  RefreshCw, RotateCcw, Search, Server, ShieldAlert, ShieldCheck, Sliders,
  Sparkles, Trash2, X
} from 'lucide-react';
import {
  analyzeStartupItem, BLOATWARE_CATALOG, CLEANER_TARGETS, CURATED_SERVICES,
  evaluateHardwareVerdict, FRESH_ESSENTIALS, TWEAKS_CATALOG,
  type BloatDef, type HardwareProfile, type ServiceDef, type TweakDef
} from './data/catalogs';
import {
  api, fmtBytes, type CleanTargetInfo, type DownloadDone, type DownloadProgress,
  type DriverItem, type InstalledApp, type InstalledAppx, type LeftoverItem,
  type LiveHudStats, type OutdatedAppItem, type SnapshotEntry, type StartupEntry,
  type WinServiceItem
} from './lib/api';

type TabId = 'dashboard' | 'tweaks' | 'apps' | 'startup' | 'updates' | 'essentials' | 'cleaner';

// ============================================================================
// COMPACT FLOATING DESKTOP HUD (No X button, Optional Pin, Right-Click = Hide)
// ============================================================================
function FloatingHudWindow() {
  const [stats, setStats] = useState<LiveHudStats | null>(null);
  const [pinned, setPinned] = useState<boolean>(() => {
    try { return localStorage.getItem('horizon_hud_pin') === '1'; } catch { return false; }
  });

  useEffect(() => {
    api.setHudPin(pinned).catch(() => {});
    const poll = () => { api.getLiveStats().then(setStats).catch(() => {}); };
    poll();
    const id = setInterval(poll, 1600);
    return () => clearInterval(id);
  }, []);

  const togglePin = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !pinned;
    setPinned(next);
    try { localStorage.setItem('horizon_hud_pin', next ? '1' : '0'); } catch {}
    api.setHudPin(next).catch(() => {});
  };

  return (
    <div
      className="hud-shell"
      title="Drag to move • Right-click to hide HUD"
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        getCurrentWindow().startDragging().catch(() => {});
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        api.toggleFloatingHud(false).catch(() => {});
      }}
    >
      <div className="hud-metrics">
        <div className="hud-cell">
          <span className="hud-lbl">CPU</span>
          <span className="hud-val" style={{ color: '#60a5fa' }}>{stats ? `${stats.cpu_usage.toFixed(0)}%` : '--'}</span>
        </div>
        <div className="hud-cell">
          <span className="hud-lbl">GPU</span>
          <span className="hud-val" style={{ color: '#c084fc' }}>
            {stats && stats.gpu_usage !== null ? `${stats.gpu_usage.toFixed(0)}%` : 'N/A'}
          </span>
        </div>
        <div className="hud-cell">
          <span className="hud-lbl">RAM</span>
          <span className="hud-val" style={{ color: '#34d399' }}>{stats ? `${stats.ram_percent.toFixed(0)}%` : '--'}</span>
        </div>
      </div>
      <button
        className={`hud-pin ${pinned ? 'pinned' : ''}`}
        onClick={togglePin}
        title={pinned ? 'Pinned on top (click to unpin)' : 'Unpinned (click to keep above Chrome/apps)'}
      >
        <Pin size={13} />
      </button>
    </div>
  );
}

export default function App() {
  if (typeof window !== 'undefined' && window.location.hash === '#hud') {
    return <FloatingHudWindow />;
  }

  const [lang, setLang] = useState<'fa' | 'en'>(() => {
    try { return localStorage.getItem('horizon_v3_lang') === 'en' ? 'en' : 'fa'; } catch { return 'fa'; }
  });
  const [tab, setTab] = useState<TabId>('dashboard');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Hardware & HUD
  const [hw, setHw] = useState<HardwareProfile | null>(null);
  const [live, setLive] = useState<LiveHudStats | null>(null);
  const [hudVisible, setHudVisible] = useState(false);
  const [hudPinned, setHudPinned] = useState<boolean>(() => {
    try { return localStorage.getItem('horizon_hud_pin') === '1'; } catch { return false; }
  });

  // Tweaks & Services Expert Inspector
  const [tweakSub, setTweakSub] = useState<'tweaks' | 'services'>('tweaks');
  const [tweakCat, setTweakCat] = useState<'all' | 'privacy' | 'performance' | 'ui' | 'updates'>('all');
  const [tweakStatus, setTweakStatus] = useState<Record<string, boolean>>({});
  const [hoveredTweak, setHoveredTweak] = useState<TweakDef>(TWEAKS_CATALOG[0]);
  const [services, setServices] = useState<WinServiceItem[]>([]);
  const [hoveredService, setHoveredService] = useState<ServiceDef>(CURATED_SERVICES[0]);

  // Unified Apps + Debloater + Sort + 3-Stage Icons + Batch Progress + Deep Leftovers
  const [appsSub, setAppsSub] = useState<'programs' | 'bloat'>('programs');
  const [appCatFilter, setAppCatFilter] = useState<'all' | 'third_party' | 'microsoft'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'date' | 'size'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([]);
  const [appIcons, setAppIcons] = useState<Record<string, string>>({});
  const [selectedAppIds, setSelectedAppIds] = useState<Record<string, boolean>>({});
  const [uninstallProgress, setUninstallProgress] = useState<{ cur: number; total: number; name: string } | null>(null);
  const [leftoverModal, setLeftoverModal] = useState<{
    appName: string;
    items: LeftoverItem[];
    selected: Record<string, boolean>;
  } | null>(null);
  const [installedAppx, setInstalledAppx] = useState<InstalledAppx[]>([]);
  const [hoveredBloat, setHoveredBloat] = useState<BloatDef>(BLOATWARE_CATALOG[0]);

  // Startup Manager (All Enabled & Disabled + Task Scheduler)
  const [startupItems, setStartupItems] = useState<StartupEntry[]>([]);
  const [startupFilter, setStartupFilter] = useState<'all' | 'enabled' | 'disabled' | 'tasks'>('all');
  const [hoveredStartup, setHoveredStartup] = useState<StartupEntry | null>(null);

  // Updates, Drivers, Saved Source URLs & Built-in Download Manager
  const [updSub, setUpdSub] = useState<'software' | 'drivers' | 'downloader'>('software');
  const [outdatedApps, setOutdatedApps] = useState<OutdatedAppItem[]>([]);
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [savedSources, setSavedSources] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem('horizon_saved_sources_v1') || '{}'); } catch { return {}; }
  });
  const [sourceModal, setSourceModal] = useState<{ key: string; title: string; url: string } | null>(null);
  const [dlUrl, setDlUrl] = useState('');
  const [dlAutoExtract, setDlAutoExtract] = useState(true);
  const [dlProg, setDlProg] = useState<DownloadProgress | null>(null);
  const [dlHistory, setDlHistory] = useState<DownloadDone[]>([]);

  // Cleaner & Snapshots
  const [cleanStats, setCleanStats] = useState<Record<string, CleanTargetInfo>>({});
  const [cleanSel, setCleanSel] = useState<Record<string, boolean>>({ user_temp: true, win_temp: true, win_update_cache: true, crash_dumps: true, browser_cache: true });
  const [snapshots, setSnapshots] = useState<SnapshotEntry[]>([]);
  const [search, setSearch] = useState('');

  // Custom Theme Modal
  const [themeOpen, setThemeOpen] = useState(false);
  const [accentColor, setAccentColor] = useState('#3b82f6');

  const fa = lang === 'fa';
  const dir = fa ? 'rtl' : 'ltr';
  const notify = (m: string) => { setToast(m); setTimeout(() => setToast((c) => (c === m ? null : c)), 3500); };

  useEffect(() => { try { localStorage.setItem('horizon_v3_lang', lang); } catch {} }, [lang]);
  useEffect(() => { try { localStorage.setItem('horizon_saved_sources_v1', JSON.stringify(savedSources)); } catch {} }, [savedSources]);
  useEffect(() => { document.documentElement.style.setProperty('--accent', accentColor); }, [accentColor]);

  // One-time Hardware Profile + Lightweight Live Polling + Download Progress Event
  useEffect(() => {
    api.getHardwareProfile().then(setHw).catch(() => {});
    const poll = () => { api.getLiveStats().then(setLive).catch(() => {}); };
    poll();
    const id = setInterval(poll, 2200);
    let unlisten: (() => void) | null = null;
    listen<DownloadProgress>('dl-progress', (ev) => setDlProg(ev.payload)).then((fn) => { unlisten = fn; });
    return () => { clearInterval(id); unlisten?.(); };
  }, []);

  // Lazy Load Per Tab
  useEffect(() => {
    setSearch('');
    if (tab === 'tweaks') { refreshTweaks(); refreshServices(); }
    else if (tab === 'apps') { refreshApps(); refreshAppx(); }
    else if (tab === 'startup') refreshStartup();
    else if (tab === 'updates') { if (!drivers.length) refreshDrivers(); }
    else if (tab === 'cleaner') { refreshCleaner(); refreshSnapshots(); }
  }, [tab]);

  const refreshTweaks = async () => {
    try {
      const res = await api.checkTweaks(TWEAKS_CATALOG.map((t) => ({ id: t.id, actions: t.actions })));
      setTweakStatus(res);
    } catch {}
  };

  const refreshServices = async () => {
    try { setServices(await api.listServices()); } catch {}
  };

  const refreshApps = async () => {
    setBusy(true);
    try {
      const list = await api.listInstalledApps();
      setInstalledApps(list);
      // Extract 3-stage icons asynchronously in batches of 45 so UI stays instant
      const cands = list.slice(0, 180).map((a) => ({
        id: a.id, display_name: a.display_name, display_icon: a.display_icon,
        install_location: a.install_location, uninstall_string: a.uninstall_string
      }));
      for (let i = 0; i < cands.length; i += 45) {
        api.extractAppIcons(cands.slice(i, i + 45))
          .then((map) => setAppIcons((prev) => ({ ...prev, ...map })))
          .catch(() => {});
      }
    } catch {} finally { setBusy(false); }
  };

  const refreshAppx = async () => { try { setInstalledAppx(await api.listAppx()); } catch {} };
  const refreshStartup = async () => {
    setBusy(true);
    try {
      const list = await api.listStartup();
      setStartupItems(list);
      if (list.length && !hoveredStartup) setHoveredStartup(list[0]);
    } catch {} finally { setBusy(false); }
  };
  const refreshOutdated = async () => {
    setBusy(true);
    try {
      const list = await api.checkWingetUpdates();
      setOutdatedApps(list);
      notify(fa ? `${list.length} برنامه قابل آپدیت پیدا شد.` : `Found ${list.length} outdated app(s).`);
    } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
  };
  const refreshDrivers = async () => {
    setBusy(true);
    try { setDrivers(await api.listKeyDrivers()); } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
  };
  const refreshCleaner = async () => {
    setBusy(true);
    try {
      const list = await api.scanCleaner(CLEANER_TARGETS.map((c) => c.id));
      const m: Record<string, CleanTargetInfo> = {};
      list.forEach((x) => (m[x.id] = x));
      setCleanStats(m);
    } catch {} finally { setBusy(false); }
  };
  const refreshSnapshots = async () => { try { setSnapshots(await api.listSnapshots()); } catch {} };

  // Start Direct Download (from saved source or manual URL)
  const startDirectDownload = async (urlToFetch: string) => {
    if (!urlToFetch.trim()) return;
    setTab('updates');
    setUpdSub('downloader');
    setDlUrl(urlToFetch);
    setBusy(true);
    try {
      const done = await api.downloadDirect('dl_' + Date.now(), urlToFetch.trim(), dlAutoExtract);
      setDlHistory((prev) => [done, ...prev]);
      notify(fa ? 'دانلود و پردازش فایل با موفقیت انجام شد!' : 'Download completed!');
    } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
  };

  // Uninstall Single or Batch Apps with Progress Bar + Auto Remove + Leftover Prompt
  const runBatchUninstall = async (targets: InstalledApp[]) => {
    if (!targets.length) return;
    setBusy(true);
    try {
      for (let i = 0; i < targets.length; i++) {
        const app = targets[i];
        setUninstallProgress({ cur: i + 1, total: targets.length, name: app.display_name });
        const cmd = app.uninstall_string || app.quiet_uninstall_string;
        await api.runOfficialUninstaller(cmd);
        setInstalledApps((prev) => prev.filter((x) => x.id !== app.id));
        setSelectedAppIds((prev) => { const n = { ...prev }; delete n[app.id]; return n; });
      }
      setUninstallProgress(null);
      if (targets.length === 1) {
        const app = targets[0];
        notify(fa ? 'آنیستالر رسمی تمام شد؛ در حال اسکن عمیق ردپاها (فایل، شورتکات، MuiCache و BAM)...' : 'Official uninstaller finished. Running deep leftover scan...');
        const items = await api.scanLeftovers(app.display_name, app.publisher, app.install_location);
        const sel: Record<string, boolean> = {};
        items.forEach((it) => (sel[it.path] = true));
        setLeftoverModal({ appName: app.display_name, items, selected: sel });
      } else {
        notify(fa ? `حذف ${targets.length} برنامه به پایان رسید.` : `Finished uninstalling ${targets.length} apps.`);
      }
      await refreshApps();
    } catch (e: any) { notify(String(e)); }
    finally { setUninstallProgress(null); setBusy(false); }
  };

  // Sortable & Filtered Installed Apps
  const sortedFilteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = installedApps.filter((a) => {
      if (appCatFilter !== 'all' && a.category !== appCatFilter) return false;
      if (!q) return true;
      return a.display_name.toLowerCase().includes(q) || a.publisher.toLowerCase().includes(q);
    });
    const mul = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortBy === 'size') return (a.estimated_size_kb - b.estimated_size_kb) * mul;
      if (sortBy === 'date') return (a.install_date || '').localeCompare(b.install_date || '') * mul;
      return a.display_name.localeCompare(b.display_name) * mul;
    });
  }, [installedApps, appCatFilter, search, sortBy, sortDir]);

  const toggleSort = (col: 'name' | 'date' | 'size') => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortBy(col); setSortDir(col === 'name' ? 'asc' : 'desc'); }
  };

  const filteredStartup = useMemo(() => {
    const q = search.trim().toLowerCase();
    return startupItems.filter((s) => {
      if (startupFilter === 'enabled' && !s.enabled) return false;
      if (startupFilter === 'disabled' && s.enabled) return false;
      if (startupFilter === 'tasks' && s.location !== 'Task') return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.command.toLowerCase().includes(q);
    });
  }, [startupItems, startupFilter, search]);

  const selectedBatchApps = useMemo(() => installedApps.filter((a) => selectedAppIds[a.id]), [installedApps, selectedAppIds]);

  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: fa ? 'داشبورد سخت‌افزار (CPU-Z)' : 'Hardware (CPU-Z)', icon: <Cpu size={15} /> },
    { id: 'tweaks', label: fa ? 'توییک و سرویس‌ها' : 'Tweaks & Services', icon: <Sliders size={15} /> },
    { id: 'apps', label: fa ? 'برنامه‌ها و دیبلوتر' : 'Apps & Debloater', icon: <Trash2 size={15} /> },
    { id: 'startup', label: fa ? 'استارتاپ کامل' : 'Startup Manager', icon: <Power size={15} /> },
    { id: 'updates', label: fa ? 'آپدیت، درایور و دانلودر' : 'Updates & Drivers', icon: <Download size={15} /> },
    { id: 'essentials', label: fa ? 'پیش‌نیازهای ویندوز تازه' : 'Fresh Windows', icon: <Sparkles size={15} /> },
    { id: 'cleaner', label: fa ? 'پاک‌سازی و اسنپ‌شات' : 'Cleaner & Revert', icon: <History size={15} /> }
  ];

  return (
    <div className="app-shell" dir={dir}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-dot" />
          <div>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Horizon Optimizer</div>
            <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>v3.1 Pro Suite</div>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {navItems.map((n) => (
            <button key={n.id} className={`nav-btn ${tab === n.id ? 'active' : ''}`} onClick={() => setTab(n.id)}>
              {n.icon} <span>{n.label}</span>
            </button>
          ))}
        </div>

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button className="btn sm" onClick={() => setThemeOpen(true)}>
            <Palette size={13} /> {fa ? 'رنگ تم' : 'Theme'}
          </button>
          <button className="btn sm" onClick={() => setLang(fa ? 'en' : 'fa')}>
            <Languages size={13} /> {fa ? 'English (LTR)' : 'فارسی (RTL)'}
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 15 }}>{navItems.find((n) => n.id === tab)?.label}</strong>
            {hw?.is_admin ? (
              <span className="badge safe"><ShieldCheck size={12} /> Admin</span>
            ) : hw ? (
              <button className="btn amber sm" onClick={() => api.relaunchAdmin()}>
                <ShieldAlert size={13} /> {fa ? 'اجرا با دسترسی ادمین' : 'Restart as Admin'}
              </button>
            ) : null}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <button
              className={`btn sm ${hudVisible ? 'green' : ''}`}
              onClick={async () => {
                const next = !hudVisible;
                setHudVisible(next);
                await api.toggleFloatingHud(next, hudPinned).catch(() => {});
              }}
            >
              <Monitor size={13} /> {fa ? (hudVisible ? 'مخفی کردن HUD' : 'پنجره شناور HUD') : (hudVisible ? 'Hide HUD' : 'Desktop HUD')}
            </button>
            {hudVisible && (
              <button
                className={`btn sm ${hudPinned ? 'amber' : ''}`}
                onClick={async () => {
                  const next = !hudPinned;
                  setHudPinned(next);
                  try { localStorage.setItem('horizon_hud_pin', next ? '1' : '0'); } catch {}
                  await api.setHudPin(next).catch(() => {});
                }}
              >
                <Pin size={12} /> {fa ? (hudPinned ? 'پین روشن' : 'پین خاموش') : (hudPinned ? 'Pinned' : 'Unpinned')}
              </button>
            )}
          </div>
        </header>

        <div className="content">
          {/* ==================== 1. CPU-Z DASHBOARD ==================== */}
          {tab === 'dashboard' && (
            <div>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <strong style={{ fontSize: 15 }}>
                    {fa ? 'پروفایل سخت‌افزاری سیستم شما' : 'Detected Hardware Profile'}
                    {hw && <span className="badge info" style={{ marginInlineStart: 8 }}>{hw.tier.toUpperCase()}</span>}
                  </strong>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                    {fa
                      ? 'پیشنهادهای بخش توییک و سرویس‌ها به‌صورت خودکار بر اساس سخت‌افزار واقعی همین سیستم تنظیم می‌شوند.'
                      : 'Expert recommendations in Tweaks & Services adapt automatically to your exact hardware.'}
                  </div>
                </div>
                <button
                  className="btn primary sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try { notify(await api.createRestorePoint('Horizon Optimizer v3.1')); }
                    catch (e: any) { notify(String(e)); }
                    finally { setBusy(false); }
                  }}
                >
                  <ShieldCheck size={14} /> {fa ? 'ساخت نقطه بازگشت ویندوز' : 'Create Restore Point'}
                </button>
              </div>

              <div className="cpuz-grid">
                <div className="cpuz-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <strong style={{ color: '#60a5fa' }}>CPU (Processor)</strong>
                    <strong style={{ fontFamily: 'Consolas, monospace', color: '#60a5fa' }}>{live ? `${live.cpu_usage.toFixed(0)}%` : '--'}</strong>
                  </div>
                  <div className="cpuz-row"><span>Model</span><strong style={{ direction: 'ltr' }}>{hw?.cpu_name || '...'}</strong></div>
                  <div className="cpuz-row"><span>Cores / Threads</span><strong>{hw ? `${hw.cpu_cores}C / ${hw.cpu_threads}T` : '--'}</strong></div>
                  <div className="cpuz-row"><span>Max Clock</span><strong>{hw?.cpu_max_mhz ? `${hw.cpu_max_mhz} MHz` : '--'}</strong></div>
                </div>

                <div className="cpuz-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <strong style={{ color: '#c084fc' }}>GPU (Graphics)</strong>
                    <strong style={{ fontFamily: 'Consolas, monospace', color: '#c084fc' }}>
                      {live && live.gpu_usage !== null ? `${live.gpu_usage.toFixed(0)}%` : 'N/A'}
                    </strong>
                  </div>
                  <div className="cpuz-row"><span>Adapter</span><strong style={{ direction: 'ltr' }}>{hw?.gpu_name || '...'}</strong></div>
                  <div className="cpuz-row"><span>VRAM</span><strong>{hw?.gpu_vram_gb ? `${hw.gpu_vram_gb} GB` : '--'}</strong></div>
                  <div className="cpuz-row"><span>Driver</span><strong style={{ direction: 'ltr' }}>{hw?.gpu_driver || '--'}</strong></div>
                </div>

                <div className="cpuz-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <strong style={{ color: '#34d399' }}>Memory (RAM)</strong>
                    <strong style={{ fontFamily: 'Consolas, monospace', color: '#34d399' }}>{live ? `${live.ram_percent.toFixed(0)}%` : '--'}</strong>
                  </div>
                  <div className="cpuz-row"><span>Usage</span><strong>{live ? `${live.ram_used_gb} / ${live.ram_total_gb} GB` : '--'}</strong></div>
                  <div className="cpuz-row"><span>Speed</span><strong>{hw?.ram_speed_mhz ? `${hw.ram_speed_mhz} MHz` : '--'}</strong></div>
                  <div className="cpuz-row"><span>Modules</span><strong>{hw?.ram_slots || '--'}</strong></div>
                </div>

                <div className="cpuz-card">
                  <div style={{ marginBottom: 8 }}><strong style={{ color: '#fcd34d' }}>Mainboard &amp; OS</strong></div>
                  <div className="cpuz-row"><span>Board</span><strong style={{ direction: 'ltr' }}>{hw?.motherboard || '...'}</strong></div>
                  <div className="cpuz-row"><span>BIOS</span><strong style={{ direction: 'ltr' }}>{hw?.bios_version || '--'}</strong></div>
                  <div className="cpuz-row"><span>Storage</span><strong style={{ direction: 'ltr' }}>{hw?.storage_summary || '--'}</strong></div>
                  <div className="cpuz-row"><span>OS Build</span><strong style={{ direction: 'ltr' }}>{hw ? `${hw.is_win11 ? 'Win 11' : 'Win 10'} (${hw.os_build})` : '--'}</strong></div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 2. TWEAKS & SERVICES (EXPERT PANEL) ==================== */}
          {tab === 'tweaks' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className={`btn sm ${tweakSub === 'tweaks' ? 'primary' : ''}`} onClick={() => setTweakSub('tweaks')}>
                  <Sliders size={13} /> {fa ? 'توییک‌های رجیستری' : 'Registry Tweaks'}
                </button>
                <button className={`btn sm ${tweakSub === 'services' ? 'primary' : ''}`} onClick={() => setTweakSub('services')}>
                  <Server size={13} /> {fa ? 'سرویس‌های کلیدی ویندوز' : 'Key Windows Services'}
                </button>
                <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder={fa ? 'جستجو...' : 'Search...'} value={search} onChange={(e) => setSearch(e.target.value)} />
                {tweakSub === 'tweaks' && (['all', 'privacy', 'performance', 'ui', 'updates'] as const).map((c) => (
                  <button key={c} className={`btn sm ${tweakCat === c ? 'amber' : ''}`} onClick={() => setTweakCat(c)}>{c.toUpperCase()}</button>
                ))}
              </div>

              {tweakSub === 'tweaks' ? (
                <div className="split-expert">
                  <div>
                    {TWEAKS_CATALOG.filter((tw) => {
                      if (tweakCat !== 'all' && tw.category !== tweakCat) return false;
                      const q = search.trim().toLowerCase();
                      return !q || tw.title_en.toLowerCase().includes(q) || tw.title_fa.includes(q);
                    }).map((tw) => {
                      const applied = !!tweakStatus[tw.id];
                      const active = hoveredTweak.id === tw.id;
                      return (
                        <div key={tw.id} className={`row-item ${active ? 'active' : ''}`} onMouseEnter={() => setHoveredTweak(tw)} onClick={() => setHoveredTweak(tw)}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                            <div>
                              <div style={{ fontWeight: 800, fontSize: 13 }}>{fa ? tw.title_fa : tw.title_en}</div>
                              <div style={{ display: 'flex', gap: 5, marginTop: 5, flexWrap: 'wrap' }}>
                                <span className="badge info">{tw.os}</span>
                                <span className={`badge ${tw.risk === 'safe' ? 'safe' : 'caution'}`}>{tw.risk.toUpperCase()}</span>
                                <span className={`badge ${applied ? 'safe' : 'caution'}`}>{applied ? (fa ? 'اعمال‌شده' : 'Applied') : (fa ? 'پیش‌فرض' : 'Default')}</span>
                              </div>
                            </div>
                            {!applied ? (
                              <button className="btn primary sm" disabled={busy} onClick={async (e) => {
                                e.stopPropagation(); setBusy(true);
                                try { notify(await api.applyTweak(tw.title_en, tw.actions)); await refreshTweaks(); }
                                catch (err: any) { notify(String(err)); } finally { setBusy(false); }
                              }}>{fa ? 'اعمال' : 'Apply'}</button>
                            ) : (
                              <button className="btn sm" disabled={busy} onClick={async (e) => {
                                e.stopPropagation(); setBusy(true);
                                try { notify(await api.revertTweak(tw.title_en, tw.actions)); await refreshTweaks(); }
                                catch (err: any) { notify(String(err)); } finally { setBusy(false); }
                              }}><RotateCcw size={12} /> {fa ? 'برگشت' : 'Revert'}</button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Expert Inspector (NO forced 1-2 month box unless genuine risk exists!) */}
                  {(() => {
                    const verdict = evaluateHardwareVerdict(hw, hoveredTweak, fa);
                    return (
                      <div className="inspector-sticky">
                        <strong style={{ color: '#60a5fa', fontSize: 13.5 }}>{fa ? hoveredTweak.title_fa : hoveredTweak.title_en}</strong>
                        <div className={`insp-box ${verdict.tone}`}>
                          <strong style={{ display: 'block', marginBottom: 3 }}>🧠 {fa ? 'پیشنهاد برای سخت‌افزار دقیق شما:' : 'Verdict for Your Exact Hardware:'}</strong>
                          {verdict.text}
                        </div>
                        <div className="insp-box">
                          <strong style={{ display: 'block', marginBottom: 3, color: '#93c5fd' }}>⚙️ {fa ? 'دقیقاً چه کار می‌کند؟' : 'What does it actually do?'}</strong>
                          {fa ? hoveredTweak.what_fa : hoveredTweak.what_en}
                        </div>
                        {(hoveredTweak.longTerm_fa || hoveredTweak.longTerm_en) && (
                          <div className="insp-box warn">
                            <strong style={{ display: 'block', marginBottom: 3, color: '#fcd34d' }}>⚠️ {fa ? 'پیامد واقعی در استفاده بلندمدت:' : 'Real Long-Term Consequence:'}</strong>
                            {fa ? hoveredTweak.longTerm_fa : hoveredTweak.longTerm_en}
                          </div>
                        )}
                        <div className="insp-box">
                          <strong style={{ display: 'block', marginBottom: 3, color: '#c084fc' }}>🪟 {fa ? 'واقعیت رفتار مایکروسافت (بدون تعارف):' : 'Microsoft Reality Check:'}</strong>
                          {fa ? hoveredTweak.msReality_fa : hoveredTweak.msReality_en}
                        </div>
                        <div className="code-block">
                          {hoveredTweak.actions.map((a, i) => <div key={i}>{a.path}\{a.name} = {a.apply_value}</div>)}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="split-expert">
                  <div>
                    {CURATED_SERVICES.map((cs) => {
                      const liveSvc = services.find((s) => s.name.toLowerCase() === cs.name.toLowerCase());
                      const active = hoveredService.name === cs.name;
                      return (
                        <div key={cs.name} className={`row-item ${active ? 'active' : ''}`} onMouseEnter={() => setHoveredService(cs)} onClick={() => setHoveredService(cs)}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <div>
                              <div style={{ fontWeight: 800, fontSize: 13 }}>{fa ? cs.title_fa : cs.title_en}</div>
                              <div style={{ display: 'flex', gap: 5, marginTop: 5 }}>
                                <span className="badge info">{cs.name}</span>
                                <span className={`badge ${liveSvc?.status === 'Running' ? 'safe' : 'caution'}`}>
                                  {liveSvc ? `${liveSvc.status} • ${liveSvc.start_type}` : '...'}
                                </span>
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: 4 }}>
                              {(['Automatic', 'Manual', 'Disabled'] as const).map((mode) => (
                                <button key={mode} className={`btn sm ${liveSvc?.start_type === mode ? 'primary' : ''}`} disabled={busy || liveSvc?.start_type === mode}
                                  onClick={async (e) => {
                                    e.stopPropagation(); setBusy(true);
                                    try { notify(await api.setServiceMode(cs.name, liveSvc?.start_type || 'Manual', mode)); await refreshServices(); }
                                    catch (err: any) { notify(String(err)); } finally { setBusy(false); }
                                  }}>{mode}</button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {(() => {
                    const verdict = evaluateHardwareVerdict(hw, hoveredService, fa);
                    return (
                      <div className="inspector-sticky">
                        <strong style={{ color: '#60a5fa', fontSize: 13.5 }}>{fa ? hoveredService.title_fa : hoveredService.title_en}</strong>
                        <div className={`insp-box ${verdict.tone}`}>{verdict.text}</div>
                        <div className="insp-box">
                          <strong style={{ display: 'block', marginBottom: 3, color: '#93c5fd' }}>⚙️ {fa ? 'کاربرد واقعی سرویس:' : 'What it does:'}</strong>
                          {fa ? hoveredService.what_fa : hoveredService.what_en}
                        </div>
                        {(hoveredService.longTerm_fa || hoveredService.longTerm_en) && (
                          <div className="insp-box warn">
                            <strong style={{ display: 'block', marginBottom: 3, color: '#fcd34d' }}>⚠️ {fa ? 'پیامد واقعی در بلندمدت:' : 'Long-Term Consequence:'}</strong>
                            {fa ? hoveredService.longTerm_fa : hoveredService.longTerm_en}
                          </div>
                        )}
                        <div className="insp-box">
                          <strong style={{ display: 'block', marginBottom: 3, color: '#c084fc' }}>🪟 {fa ? 'واقعیت رفتار ویندوز:' : 'Windows Reality:'}</strong>
                          {fa ? hoveredService.msReality_fa : hoveredService.msReality_en}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ==================== 3. UNIFIED APPS, SORTING, 3-STAGE ICONS & DEBLOATER ==================== */}
          {tab === 'apps' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className={`btn sm ${appsSub === 'programs' ? 'primary' : ''}`} onClick={() => setAppsSub('programs')}>
                  <Package size={13} /> {fa ? `نرم‌افزارهای نصبی (${installedApps.length})` : `Installed Programs (${installedApps.length})`}
                </button>
                <button className={`btn sm ${appsSub === 'bloat' ? 'primary' : ''}`} onClick={() => setAppsSub('bloat')}>
                  <Box size={13} /> {fa ? 'دیبلوتر اپ‌های استور ویندوز' : 'Windows Store Bloatware'}
                </button>
                <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder={fa ? 'جستجوی برنامه یا ناشر...' : 'Search app or publisher...'} value={search} onChange={(e) => setSearch(e.target.value)} />
                {appsSub === 'programs' && (
                  <>
                    {(['all', 'third_party', 'microsoft'] as const).map((f) => (
                      <button key={f} className={`btn sm ${appCatFilter === f ? 'amber' : ''}`} onClick={() => setAppCatFilter(f)}>
                        {f === 'all' ? (fa ? 'همه' : 'All') : f === 'third_party' ? 'Third-Party' : 'Microsoft'}
                      </button>
                    ))}
                    {selectedBatchApps.length > 0 && (
                      <button className="btn danger sm" disabled={busy} onClick={() => runBatchUninstall(selectedBatchApps)}>
                        <Trash2 size={13} /> {fa ? `حذف گروهی (${selectedBatchApps.length})` : `Batch Uninstall (${selectedBatchApps.length})`}
                      </button>
                    )}
                  </>
                )}
                <button className="btn sm" disabled={busy} onClick={() => { refreshApps(); refreshAppx(); }}>
                  <RefreshCw size={13} />
                </button>
              </div>

              {uninstallProgress && (
                <div className="card" style={{ borderColor: 'var(--amber)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                    <strong>{fa ? `در حال حذف رسمی: ${uninstallProgress.name}` : `Uninstalling: ${uninstallProgress.name}`}</strong>
                    <span>{uninstallProgress.cur} / {uninstallProgress.total}</span>
                  </div>
                  <div className="prog-track">
                    <div className="prog-fill" style={{ width: `${Math.round((uninstallProgress.cur / uninstallProgress.total) * 100)}%` }} />
                  </div>
                </div>
              )}

              {appsSub === 'programs' ? (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ maxHeight: '62vh', overflowY: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th style={{ width: 34 }}></th>
                          <th className="sortable" onClick={() => toggleSort('name')}>
                            {fa ? 'برنامه و ناشر' : 'Application & Publisher'} {sortBy === 'name' && (sortDir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                          </th>
                          <th>{fa ? 'نسخه' : 'Version'}</th>
                          <th className="sortable" onClick={() => toggleSort('date')}>
                            {fa ? 'تاریخ نصب' : 'Installed'} {sortBy === 'date' && (sortDir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                          </th>
                          <th className="sortable" onClick={() => toggleSort('size')}>
                            {fa ? 'حجم' : 'Size'} {sortBy === 'size' && (sortDir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                          </th>
                          <th style={{ width: 175 }}>{fa ? 'عملیات' : 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedFilteredApps.map((app) => (
                          <tr key={app.id}>
                            <td>
                              <input type="checkbox" checked={!!selectedAppIds[app.id]}
                                onChange={(e) => setSelectedAppIds((p) => ({ ...p, [app.id]: e.target.checked }))} />
                            </td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                                {appIcons[app.id] ? (
                                  <img src={appIcons[app.id]} alt="" style={{ width: 22, height: 22, borderRadius: 4, flexShrink: 0 }} />
                                ) : (
                                  <div style={{ width: 22, height: 22, borderRadius: 5, background: '#1e293b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, color: '#93c5fd', flexShrink: 0 }}>
                                    {app.display_name.slice(0, 1).toUpperCase()}
                                  </div>
                                )}
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 700 }}>{app.display_name}</div>
                                  <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>{app.publisher || 'Unknown'}</div>
                                </div>
                              </div>
                            </td>
                            <td style={{ fontFamily: 'Consolas, monospace', fontSize: 11 }}>{app.version || '-'}</td>
                            <td style={{ fontFamily: 'Consolas, monospace', fontSize: 11, color: 'var(--muted)' }}>{app.install_date || '-'}</td>
                            <td style={{ fontFamily: 'Consolas, monospace', fontSize: 11 }}>{app.estimated_size_kb > 0 ? fmtBytes(app.estimated_size_kb * 1024) : '-'}</td>
                            <td>
                              <div style={{ display: 'flex', gap: 5 }}>
                                <button className="btn danger sm" disabled={busy} onClick={() => runBatchUninstall([app])}>
                                  <Trash2 size={12} /> {fa ? 'حذف' : 'Uninstall'}
                                </button>
                                <button className="btn sm" disabled={busy} title={fa ? 'اسکن عمیق ردپاها (فایل، شورتکات، MuiCache، BAM)' : 'Deep Leftover Scan'}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      const items = await api.scanLeftovers(app.display_name, app.publisher, app.install_location);
                                      const sel: Record<string, boolean> = {};
                                      items.forEach((it) => (sel[it.path] = true));
                                      setLeftoverModal({ appName: app.display_name, items, selected: sel });
                                    } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                                  }}><Search size={12} /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="split-expert">
                  <div>
                    {BLOATWARE_CATALOG.map((b) => {
                      const inst = installedAppx.some((p) => p.name.toLowerCase().includes(b.pattern.toLowerCase()));
                      return (
                        <div key={b.id} className={`row-item ${hoveredBloat.id === b.id ? 'active' : ''}`} onMouseEnter={() => setHoveredBloat(b)}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                            <div>
                              <div style={{ fontWeight: 800, fontSize: 13 }}>{fa ? b.name_fa : b.name_en}</div>
                              <div style={{ display: 'flex', gap: 5, marginTop: 4 }}>
                                <span className={`badge ${b.risk === 'safe' ? 'safe' : 'caution'}`}>{b.risk}</span>
                                <span className={`badge ${inst ? 'info' : 'safe'}`}>{inst ? (fa ? 'نصب‌شده' : 'Installed') : (fa ? 'حذف‌شده' : 'Removed')}</span>
                              </div>
                            </div>
                            <button className="btn danger sm" disabled={busy || !inst} onClick={async () => {
                              setBusy(true);
                              try { notify(await api.removeAppx(b.pattern)); await refreshAppx(); }
                              catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                            }}><Trash2 size={12} /> {fa ? 'حذف' : 'Remove'}</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="inspector-sticky">
                    <strong style={{ color: '#60a5fa' }}>{fa ? hoveredBloat.name_fa : hoveredBloat.name_en}</strong>
                    <div className="insp-box">{fa ? hoveredBloat.what_fa : hoveredBloat.what_en}</div>
                    {(hoveredBloat.longTerm_fa || hoveredBloat.longTerm_en) && (
                      <div className="insp-box warn">
                        <strong style={{ display: 'block', marginBottom: 3, color: '#fcd34d' }}>⚠️ {fa ? 'هشدار مهم:' : 'Important Note:'}</strong>
                        {fa ? hoveredBloat.longTerm_fa : hoveredBloat.longTerm_en}
                      </div>
                    )}
                    <div className="code-block">{hoveredBloat.pattern}</div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== 4. COMPLETE STARTUP MANAGER (+ TASK SCHEDULER) ==================== */}
          {tab === 'startup' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder={fa ? 'جستجو در تمام استارتاپ‌ها و تسک‌ها...' : 'Search startup entries & scheduled tasks...'} value={search} onChange={(e) => setSearch(e.target.value)} />
                {(['all', 'enabled', 'disabled', 'tasks'] as const).map((f) => (
                  <button key={f} className={`btn sm ${startupFilter === f ? 'primary' : ''}`} onClick={() => setStartupFilter(f)}>
                    {f === 'all' ? (fa ? `همه (${startupItems.length})` : `All (${startupItems.length})`)
                      : f === 'enabled' ? (fa ? 'فعال' : 'Enabled')
                      : f === 'disabled' ? (fa ? 'غیرفعال' : 'Disabled')
                      : 'Task Scheduler'}
                  </button>
                ))}
                <button className="btn sm" disabled={busy} onClick={refreshStartup}><RefreshCw size={13} /></button>
              </div>

              <div className="split-expert">
                <div>
                  {filteredStartup.map((item) => {
                    const info = analyzeStartupItem(item.name, item.command, item.location, fa);
                    return (
                      <div key={item.id} className={`row-item ${hoveredStartup?.id === item.id ? 'active' : ''}`} onMouseEnter={() => setHoveredStartup(item)} onClick={() => setHoveredStartup(item)}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 13 }}>{item.name}</strong>
                              <span className="badge info">{item.location}</span>
                              <span className={`badge ${item.enabled ? 'safe' : 'caution'}`}>{item.enabled ? 'ON' : 'OFF'}</span>
                              <span className="badge info">{info.impact}</span>
                            </div>
                            <div style={{ fontSize: 10.5, color: 'var(--muted)', fontFamily: 'Consolas, monospace', direction: 'ltr', textAlign: 'start', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.command}
                            </div>
                          </div>
                          <button className={`btn sm ${item.enabled ? 'danger' : 'green'}`} disabled={busy}
                            onClick={async (e) => {
                              e.stopPropagation(); setBusy(true);
                              try { notify(await api.toggleStartup(item.location, item.name, item.reg_path, !item.enabled)); await refreshStartup(); }
                              catch (err: any) { notify(String(err)); } finally { setBusy(false); }
                            }}>
                            {item.enabled ? (fa ? 'غیرفعال' : 'Disable') : (fa ? 'فعال' : 'Enable')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {hoveredStartup && (() => {
                  const a = analyzeStartupItem(hoveredStartup.name, hoveredStartup.command, hoveredStartup.location, fa);
                  return (
                    <div className="inspector-sticky">
                      <strong style={{ color: '#60a5fa' }}>🚀 {hoveredStartup.name}</strong>
                      <div className="insp-box">
                        <strong style={{ display: 'block', marginBottom: 3, color: '#93c5fd' }}>{fa ? 'این مورد چیست؟' : 'What is it?'}</strong>
                        {a.what}
                      </div>
                      <div className="insp-box good">
                        <strong style={{ display: 'block', marginBottom: 3, color: '#6ee7b7' }}>{fa ? 'اگر غیرفعال شود:' : 'If Disabled:'}</strong>
                        {a.ifDisabled}
                      </div>
                      <div className="insp-box">
                        <strong style={{ display: 'block', marginBottom: 3, color: '#fcd34d' }}>{fa ? 'اگر فعال بماند:' : 'If Kept Enabled:'}</strong>
                        {a.ifEnabled}
                      </div>
                      <div className="code-block">{hoveredStartup.command}</div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* ==================== 5. FULL-WIDTH UPDATES, DRIVERS & DOWNLOAD MANAGER ==================== */}
          {tab === 'updates' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className={`btn sm ${updSub === 'software' ? 'primary' : ''}`} onClick={() => setUpdSub('software')}>
                  <RefreshCw size={13} /> {fa ? 'آپدیت نرم‌افزارها (تمام‌عرض)' : 'Software Updates'}
                </button>
                <button className={`btn sm ${updSub === 'drivers' ? 'primary' : ''}`} onClick={() => setUpdSub('drivers')}>
                  <HardDrive size={13} /> {fa ? 'درایورهای سیستم' : 'System Drivers'}
                </button>
                <button className={`btn sm ${updSub === 'downloader' ? 'primary' : ''}`} onClick={() => setUpdSub('downloader')}>
                  <Download size={13} /> {fa ? 'دانلود منیجر داخلی + ZIP' : 'Direct Downloader'}
                </button>
                <div style={{ flex: 1 }} />
                {updSub === 'software' && (
                  <button className="btn green sm" disabled={busy} onClick={refreshOutdated}>
                    <Search size={13} /> {fa ? 'اسکن نسخه‌های قدیمی (WinGet)' : 'Scan Outdated Apps'}
                  </button>
                )}
                {updSub === 'drivers' && (
                  <button className="btn green sm" disabled={busy} onClick={refreshDrivers}>
                    <RefreshCw size={13} /> {fa ? 'اسکن درایورها' : 'Scan Drivers'}
                  </button>
                )}
              </div>

              {updSub === 'software' && (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  {outdatedApps.length === 0 ? (
                    <div style={{ padding: 36, textAlign: 'center', color: 'var(--muted)' }}>
                      {fa ? 'روی «اسکن نسخه‌های قدیمی» بزن تا نرم‌افزارهایی که نسخه جدیدتر دارند لیست شوند. برای هر برنامه می‌توانی لینک دانلود دلخواهت را برای همیشه ذخیره کنی.' : 'Click Scan Outdated Apps to compare your installed versions against the latest available releases.'}
                    </div>
                  ) : (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{fa ? 'نام برنامه' : 'Application'}</th>
                          <th>{fa ? 'نسخه فعلی شما' : 'Your Version'}</th>
                          <th>{fa ? 'جدیدترین نسخه' : 'Latest Version'}</th>
                          <th>{fa ? 'منبع ذخیره شما' : 'Saved Source'}</th>
                          <th style={{ width: 290 }}>{fa ? 'عملیات' : 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {outdatedApps.map((app) => {
                          const savedUrl = savedSources[app.id] || savedSources[app.name];
                          return (
                            <tr key={app.id}>
                              <td>
                                <strong>{app.name}</strong>
                                <div style={{ fontSize: 10.5, color: 'var(--muted)', fontFamily: 'Consolas, monospace' }}>{app.id}</div>
                              </td>
                              <td><span className="badge caution">{app.installed}</span></td>
                              <td><span className="badge safe">{app.available}</span></td>
                              <td style={{ fontSize: 11, color: savedUrl ? '#6ee7b7' : 'var(--muted)' }}>
                                {savedUrl ? '✅ Saved' : (fa ? 'تنظیم نشده' : 'Not set')}
                              </td>
                              <td>
                                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                  <button className="btn primary sm" disabled={busy} onClick={async () => {
                                    setBusy(true);
                                    try { notify(await api.wingetInstallOrUpgrade(app.id, true)); await refreshOutdated(); }
                                    catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                                  }}>WinGet</button>
                                  <button className="btn sm" onClick={() => setSourceModal({ key: app.id, title: app.name, url: savedUrl || '' })}>
                                    <Link2 size={12} /> {fa ? 'تنظیم لینک' : 'Set Source'}
                                  </button>
                                  {savedUrl && (
                                    <button className="btn green sm" disabled={busy} onClick={() => startDirectDownload(savedUrl)}>
                                      <Download size={12} /> {fa ? 'دانلود از منبع' : 'Fetch'}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {updSub === 'drivers' && (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', fontSize: 12, color: 'var(--muted)' }}>
                    {fa
                      ? 'نسخه فعلی و تاریخ درایورهای اصلی شما نمایش داده می‌شود. از دکمه صفحه رسمی سازنده نسخه جدید را چک کن؛ اگر لینک دانلود مستقیم گرفتی، ذخیره یا با دانلود منیجر داخلی دریافت کن.'
                      : 'Compare your current driver version/date against the official vendor page, or save a direct download link for one-click fetch.'}
                  </div>
                  <div style={{ maxHeight: '58vh', overflowY: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{fa ? 'قطعه و سازنده' : 'Device & Provider'}</th>
                          <th>{fa ? 'نسخه فعلی شما' : 'Installed Version'}</th>
                          <th>{fa ? 'تاریخ درایور' : 'Driver Date'}</th>
                          <th style={{ width: 280 }}>{fa ? 'عملیات' : 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {drivers.map((d, idx) => {
                          const key = 'drv_' + d.device_name;
                          const savedUrl = savedSources[key];
                          const isOld = d.date && Number(d.date.slice(0, 4)) <= 2024;
                          return (
                            <tr key={idx}>
                              <td>
                                <strong>{d.device_name}</strong>
                                <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>{d.provider} • {d.class_name}</div>
                              </td>
                              <td style={{ fontFamily: 'Consolas, monospace', fontSize: 11 }}>{d.version}</td>
                              <td>
                                <span className={`badge ${isOld ? 'caution' : 'safe'}`}>{d.date || '-'}</span>
                              </td>
                              <td>
                                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                  <button className="btn primary sm" onClick={() => api.openUrl(d.official_url)}>
                                    <ExternalLink size={12} /> {fa ? 'صفحه رسمی' : 'Official'}
                                  </button>
                                  <button className="btn sm" onClick={() => setSourceModal({ key, title: d.device_name, url: savedUrl || '' })}>
                                    <Link2 size={12} /> {fa ? 'لینک دانلود' : 'Set URL'}
                                  </button>
                                  {savedUrl && (
                                    <button className="btn green sm" disabled={busy} onClick={() => startDirectDownload(savedUrl)}>
                                      <Download size={12} /> {fa ? 'دانلود' : 'Download'}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {updSub === 'downloader' && (
                <div>
                  <div className="card">
                    <strong style={{ display: 'block', marginBottom: 8 }}>{fa ? 'دانلود منیجر داخلی + اکسترکت خودکار ZIP' : 'Built-in Direct Download Manager + Auto-ZIP Extract'}</strong>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                      <input className="input" style={{ flex: 1, minWidth: 260, direction: 'ltr' }} placeholder="https://... (.exe / .msi / .zip)" value={dlUrl} onChange={(e) => setDlUrl(e.target.value)} />
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                        <input type="checkbox" checked={dlAutoExtract} onChange={(e) => setDlAutoExtract(e.target.checked)} />
                        {fa ? 'اکسترکت خودکار ZIP' : 'Auto-Extract ZIP'}
                      </label>
                      <button className="btn primary" disabled={busy || !dlUrl.trim()} onClick={() => startDirectDownload(dlUrl)}>
                        <Download size={14} /> {fa ? 'شروع دانلود' : 'Start Download'}
                      </button>
                    </div>
                    {dlProg && (
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 5 }}>
                          <span>{dlProg.status.toUpperCase()} • {dlProg.speed_mbps} MB/s</span>
                          <span>{fmtBytes(dlProg.downloaded)} {dlProg.total > 0 ? `/ ${fmtBytes(dlProg.total)}` : ''}</span>
                        </div>
                        <div className="prog-track">
                          <div className="prog-fill" style={{ width: `${dlProg.total > 0 ? Math.min(100, Math.round((dlProg.downloaded / dlProg.total) * 100)) : (dlProg.status === 'done' ? 100 : 50)}%` }} />
                        </div>
                      </div>
                    )}
                  </div>

                  {dlHistory.map((item, i) => (
                    <div key={i} className="row-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div style={{ direction: 'ltr', fontFamily: 'Consolas, monospace', fontSize: 11 }}>
                        <div>📦 {item.saved_path}</div>
                        {item.extracted_dir && <div style={{ color: '#6ee7b7' }}>📂 Extracted: {item.extracted_dir}</div>}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {item.launchable_exe && (
                          <button className="btn green sm" onClick={() => api.launchFile(item.launchable_exe!)}>
                            <Sparkles size={12} /> {fa ? 'اجرای نصاب' : 'Run Installer'}
                          </button>
                        )}
                        <button className="btn sm" onClick={() => api.launchFile(item.extracted_dir || item.saved_path)}>
                          <FolderOpen size={12} /> {fa ? 'باز کردن' : 'Open'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== 6. FRESH WINDOWS ESSENTIALS (DirectX, VC++, .NET) ==================== */}
          {tab === 'essentials' && (
            <div>
              <div className="card">
                <strong style={{ fontSize: 15, color: '#fcd34d' }}>✨ {fa ? 'پیش‌نیازهای ضروری پس از نصب ویندوز تازه' : 'Fresh Windows Post-Install Essentials'}</strong>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                  {fa
                    ? 'نصب یک‌کلیکی دایرکت‌ایکس، Visual C++، .NET و WebView2 از مخزن رسمی مایکروسافت (WinGet) یا دانلود مستقیم از لینک رسمی.'
                    : 'One-click install of DirectX, Visual C++ Redistributables, .NET Desktop Runtimes & WebView2 via official Microsoft WinGet packages.'}
                </div>
              </div>

              <div className="cpuz-grid">
                {FRESH_ESSENTIALS.map((es) => (
                  <div key={es.id} className="cpuz-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 5 }}>
                        <strong style={{ fontSize: 13 }}>{es.name}</strong>
                        <span className="badge info">{es.category}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.6 }}>{fa ? es.desc_fa : es.desc_en}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn primary sm" disabled={busy} onClick={async () => {
                        setBusy(true);
                        try { notify(await api.wingetInstallOrUpgrade(es.wingetId, false)); }
                        catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                      }}><Download size={12} /> {fa ? 'نصب یک‌کلیکی' : 'Install (WinGet)'}</button>
                      <button className="btn sm" onClick={() => api.openUrl(es.officialUrl)}>
                        <ExternalLink size={12} /> {fa ? 'لینک رسمی' : 'Official'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ==================== 7. CLEANER & SNAPSHOTS ==================== */}
          {tab === 'cleaner' && (
            <div className="split-expert">
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <strong>{fa ? 'پاک‌سازی فایل‌های موقت' : 'System Junk Cleaner'}</strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn sm" disabled={busy} onClick={refreshCleaner}><RefreshCw size={12} /> {fa ? 'اسکن' : 'Scan'}</button>
                    <button className="btn primary sm" disabled={busy} onClick={async () => {
                      const ids = Object.keys(cleanSel).filter((k) => cleanSel[k]);
                      if (!ids.length) return;
                      setBusy(true);
                      try {
                        const r = await api.runCleaner(ids);
                        notify(fa ? `${fmtBytes(r.freed_bytes)} آزاد شد (${r.deleted_files} فایل)` : `Freed ${fmtBytes(r.freed_bytes)}`);
                        await refreshCleaner();
                      } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                    }}><Trash2 size={12} /> {fa ? 'پاک‌سازی' : 'Clean'}</button>
                  </div>
                </div>
                {CLEANER_TARGETS.map((c) => (
                  <label key={c.id} className="row-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input type="checkbox" checked={!!cleanSel[c.id]} onChange={(e) => setCleanSel((p) => ({ ...p, [c.id]: e.target.checked }))} />
                      <span>{fa ? c.title_fa : c.title_en}</span>
                    </span>
                    <span className="badge info">{fmtBytes(cleanStats[c.id]?.size_bytes || 0)}</span>
                  </label>
                ))}
              </div>

              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <strong>{fa ? 'اسنپ‌شات‌های بازگشت خودکار' : 'Automatic Revert Snapshots'}</strong>
                  <button className="btn sm" onClick={refreshSnapshots}><RefreshCw size={12} /></button>
                </div>
                {snapshots.length === 0 ? (
                  <div style={{ color: 'var(--muted)', fontSize: 12, textAlign: 'center', padding: 24 }}>
                    {fa ? 'هنوز تغییری ثبت نشده است.' : 'No snapshots yet.'}
                  </div>
                ) : (
                  snapshots.map((s) => (
                    <div key={s.id} className="row-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <strong style={{ fontSize: 12 }}>{s.label}</strong>
                        <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>{new Date(s.created_at).toLocaleString()}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button className="btn green sm" disabled={busy} onClick={async () => {
                          setBusy(true);
                          try { notify(await api.restoreSnapshot(s.id)); } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                        }}><RotateCcw size={12} /> {fa ? 'بازگشت' : 'Revert'}</button>
                        <button className="btn danger sm" onClick={async () => { await api.deleteSnapshot(s.id); await refreshSnapshots(); }}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Deep Leftovers Modal (Folders, Shortcuts .lnk, Registry Keys, MuiCache, BAM) */}
      {leftoverModal && (
        <div className="modal-bg" onClick={() => setLeftoverModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{fa ? `ردپاهای کشف‌شده برای ${leftoverModal.appName} (${leftoverModal.items.length})` : `Deep Leftovers for ${leftoverModal.appName} (${leftoverModal.items.length})`}</strong>
              <button className="btn sm" onClick={() => setLeftoverModal(null)}><X size={13} /></button>
            </div>
            <div style={{ padding: 14, overflowY: 'auto', flex: 1 }}>
              {leftoverModal.items.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#34d399', padding: 28 }}>
                  {fa ? 'هیچ ردپای اضافه‌ای (فایل، شورتکات، رجیستری، MuiCache یا BAM) باقی نمانده است!' : 'Clean! No leftover files, shortcuts, or registry traces found.'}
                </div>
              ) : (
                leftoverModal.items.map((it) => (
                  <label key={it.path} className="row-item" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '7px 10px' }}>
                    <input type="checkbox" checked={!!leftoverModal.selected[it.path]}
                      onChange={(e) => setLeftoverModal((p) => p ? { ...p, selected: { ...p.selected, [it.path]: e.target.checked } } : null)} />
                    <span className={`badge ${it.kind === 'folder' ? 'info' : it.kind === 'file' ? 'safe' : 'caution'}`}>{it.kind}</span>
                    <span style={{ flex: 1, fontFamily: 'Consolas, monospace', fontSize: 11, direction: 'ltr', textAlign: 'left', wordBreak: 'break-all' }}>{it.path}</span>
                    {it.size_bytes > 0 && <span style={{ fontSize: 11, color: '#fcd34d' }}>{fmtBytes(it.size_bytes)}</span>}
                  </label>
                ))
              )}
            </div>
            {leftoverModal.items.length > 0 && (
              <div style={{ padding: '10px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn sm" onClick={() => {
                    const all: Record<string, boolean> = {};
                    leftoverModal.items.forEach((i) => (all[i.path] = true));
                    setLeftoverModal({ ...leftoverModal, selected: all });
                  }}>{fa ? 'انتخاب همه' : 'Select All'}</button>
                  <button className="btn sm" onClick={() => setLeftoverModal({ ...leftoverModal, selected: {} })}>{fa ? 'لغو انتخاب' : 'Clear'}</button>
                </div>
                <button className="btn danger" disabled={busy} onClick={async () => {
                  const chosen = leftoverModal.items.filter((i) => leftoverModal.selected[i.path]);
                  if (!chosen.length) return;
                  setBusy(true);
                  try { notify(await api.deleteLeftovers(chosen)); setLeftoverModal(null); }
                  catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                }}><Trash2 size={14} /> {fa ? 'حذف ردپاهای انتخاب‌شده' : 'Delete Selected Leftovers'}</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Set Permanent Source URL Modal */}
      {sourceModal && (
        <div className="modal-bg" onClick={() => setSourceModal(null)}>
          <div className="modal-box" style={{ width: 'min(520px, 95vw)', padding: 18, gap: 10 }} onClick={(e) => e.stopPropagation()}>
            <strong>{fa ? `تنظیم لینک منبع دائمی برای ${sourceModal.title}` : `Set Permanent Source URL for ${sourceModal.title}`}</strong>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              {fa ? 'لینک مستقیم فایل (.exe / .msi / .zip) را وارد کن؛ ذخیره می‌شود و هر وقت آپدیت آمد با یک کلیک از همین منبع دانلود می‌شود.' : 'Enter a direct download URL (.exe / .msi / .zip). It stays saved for future one-click downloads.'}
            </div>
            <input className="input" style={{ direction: 'ltr' }} placeholder="https://..." value={sourceModal.url} onChange={(e) => setSourceModal({ ...sourceModal, url: e.target.value })} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn sm" onClick={() => setSourceModal(null)}>{fa ? 'انصراف' : 'Cancel'}</button>
              <button className="btn primary sm" onClick={() => {
                setSavedSources((prev) => ({ ...prev, [sourceModal.key]: sourceModal.url.trim() }));
                setSourceModal(null);
                notify(fa ? 'لینک منبع برای این برنامه ذخیره شد!' : 'Source URL saved permanently!');
              }}>{fa ? 'ذخیره منبع' : 'Save Source'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Accent Color Modal */}
      {themeOpen && (
        <div className="modal-bg" onClick={() => setThemeOpen(false)}>
          <div className="modal-box" style={{ width: 'min(360px, 95vw)', padding: 18, gap: 12 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>🎨 {fa ? 'تغییر رنگ اصلی تم' : 'Accent Color'}</strong>
              <button className="btn sm" onClick={() => setThemeOpen(false)}><X size={13} /></button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'].map((c) => (
                <button key={c} className="btn sm" style={{ background: c, borderColor: c, width: 36, height: 32 }} onClick={() => setAccentColor(c)} />
              ))}
              <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} />
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
