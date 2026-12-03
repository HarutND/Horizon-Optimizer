import React, { useEffect, useMemo, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  Activity, AlertTriangle, ArrowDownToLine, CheckCircle2, Cpu, Download,
  ExternalLink, FolderOpen, HardDrive, History, Info, Languages, Monitor,
  Package, Palette, Play, Power, RefreshCw, RotateCcw, Search, Server,
  ShieldAlert, ShieldCheck, Sliders, Trash2, X
} from 'lucide-react';
import {
  analyzeStartupEntry, BLOAT_CATALOG, CLEANER_TARGETS, evaluateForHardware,
  SERVICES_CATALOG, TWEAKS_CATALOG, type BloatAppDef, type HardwareProfile,
  type ServiceExpertDef, type TweakDef
} from './data/catalogs';
import {
  api, fmtBytes, type CleanTargetInfo, type DownloadDone, type DriverItem,
  type InstalledApp, type InstalledAppx, type LeftoverItem, type LiveHudStats,
  type OutdatedAppItem, type SnapshotEntry, type StartupEntry, type WinServiceItem
} from './lib/api';

type TabId = 'dashboard' | 'tweaks' | 'apps' | 'services' | 'startup' | 'updates' | 'cleaner' | 'snapshots';
type AppSubTab = 'third_party' | 'microsoft' | 'bloat';

interface CustomTheme { bg: string; panel: string; accent: string; accent2: string; text: string; }
interface SavedSource { id: string; name: string; pageUrl: string; directUrl: string; }
interface DlProgressEv { id: string; downloaded: number; total: number; speed_mbps: number; status: string; }

const THEME_PRESETS: Record<string, { label: string; t: CustomTheme }> = {
  simpleDark: { label: 'ساده تیره (پیش‌فرض)', t: { bg: '#0f1219', panel: '#161b26', accent: '#3b82f6', accent2: '#10b981', text: '#eceff4' } },
  aimpGold: { label: 'طلایی (همگام با پلیر)', t: { bg: '#111319', panel: '#181b24', accent: '#eab308', accent2: '#10b981', text: '#eceff4' } },
  simpleLight: { label: 'ساده روشن', t: { bg: '#f3f4f6', panel: '#ffffff', accent: '#2563eb', accent2: '#059669', text: '#111827' } },
  emerald: { label: 'سبز مدرن', t: { bg: '#09110e', panel: '#111f1a', accent: '#10b981', accent2: '#38bdf8', text: '#ecfdf5' } },
  crimson: { label: 'قرمز تیره', t: { bg: '#120a0d', panel: '#1e1116', accent: '#e11d48', accent2: '#f59e0b', text: '#fff1f2' } },
  cosmos: { label: 'بنفش کیهانی', t: { bg: '#0b0c18', panel: '#15172a', accent: '#8b5cf6', accent2: '#f59e0b', text: '#f5f3ff' } }
};

function mixHex(h1: string, h2: string, w = 0.5): string {
  try {
    const parse = (h: string) => {
      const c = h.replace('#', '');
      const n = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    };
    const [r1, g1, b1] = parse(h1);
    const [r2, g2, b2] = parse(h2);
    return '#' + [Math.round(r1 * (1 - w) + r2 * w), Math.round(g1 * (1 - w) + g2 * w), Math.round(b1 * (1 - w) + b2 * w)]
      .map(v => v.toString(16).padStart(2, '0')).join('');
  } catch { return '#2b3347'; }
}

function applyTheme(t: CustomTheme) {
  const r = document.documentElement.style;
  r.setProperty('--bg', t.bg);
  r.setProperty('--panel', t.panel);
  r.setProperty('--card', mixHex(t.panel, t.text, 0.06));
  r.setProperty('--border', mixHex(t.panel, t.text, 0.16));
  r.setProperty('--accent', t.accent);
  r.setProperty('--accent2', t.accent2);
  r.setProperty('--text', t.text);
  r.setProperty('--muted', mixHex(t.text, t.bg, 0.42));
}

// ============================================================================
// INDEPENDENT FLOATING DESKTOP HUD WINDOW (index.html#hud)
// Floats freely anywhere on Windows desktop, zero PowerShell overhead!
// ============================================================================
function FloatingDesktopHud() {
  const [live, setLive] = useState<LiveHudStats | null>(null);

  useEffect(() => {
    const poll = () => { api.getLiveStats().then(setLive).catch(() => {}); };
    poll();
    const id = setInterval(poll, 1500);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="hud-shell">
      <div
        className="hud-pill"
        title="Drag anywhere on your screen"
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          getCurrentWindow().startDragging().catch(() => {});
        }}
      >
        <div className="hud-stat">
          <span className="hud-lbl">CPU</span>
          <span className="hud-val" style={{ color: '#38bdf8' }}>
            {live ? `${live.cpu_usage.toFixed(0)}%` : '--'}
          </span>
        </div>
        <div className="hud-stat">
          <span className="hud-lbl">GPU</span>
          <span className="hud-val" style={{ color: '#c4b5fd' }}>
            {live && live.gpu_usage !== null ? `${live.gpu_usage.toFixed(0)}%` : 'N/A'}
            {live && live.gpu_temp !== null ? ` ${live.gpu_temp.toFixed(0)}°` : ''}
          </span>
        </div>
        <div className="hud-stat">
          <span className="hud-lbl">RAM</span>
          <span className="hud-val" style={{ color: '#34d399' }}>
            {live ? `${live.ram_percent.toFixed(0)}%` : '--'}
          </span>
        </div>
        <button
          className="hud-close"
          title="Hide Floating HUD"
          onClick={() => api.toggleFloatingHud(false).catch(() => getCurrentWindow().hide().catch(() => {}))}
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN HORIZON OPTIMIZER v3.0 APPLICATION
// ============================================================================
export default function App() {
  if (typeof window !== 'undefined' && window.location.hash === '#hud') {
    return <FloatingDesktopHud />;
  }

  // Persistent Language & Theme
  const [lang, setLang] = useState<'fa' | 'en'>(() => {
    try { return localStorage.getItem('horizon_v3_lang') === 'en' ? 'en' : 'fa'; } catch { return 'fa'; }
  });
  const [theme, setTheme] = useState<CustomTheme>(() => {
    try {
      const s = localStorage.getItem('suite_custom_theme_v1');
      if (s) return { ...THEME_PRESETS.simpleDark.t, ...JSON.parse(s) };
    } catch {}
    return THEME_PRESETS.simpleDark.t;
  });
  const [themeOpen, setThemeOpen] = useState(false);
  const [themeJsonIn, setThemeJsonIn] = useState('');

  const [tab, setTab] = useState<TabId>('dashboard');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Hardware Profile (fetched ONCE -> zero lag!) & Live Lightweight Stats
  const [hw, setHw] = useState<HardwareProfile | null>(null);
  const [live, setLive] = useState<LiveHudStats | null>(null);
  const [hudVisible, setHudVisible] = useState<boolean>(false);

  // Tweaks + Hover Expert Inspector
  const [tweakCat, setTweakCat] = useState<'all' | 'privacy' | 'performance' | 'ui' | 'updates'>('all');
  const [tweakStatus, setTweakStatus] = useState<Record<string, boolean>>({});
  const [hoverTweak, setHoverTweak] = useState<TweakDef>(TWEAKS_CATALOG[0]);

  // Unified App Manager (Third-Party + Microsoft + Windows Store Bloatware)
  const [appSubTab, setAppSubTab] = useState<AppSubTab>('third_party');
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([]);
  const [appIcons, setAppIcons] = useState<Record<string, string>>({});
  const [selectedAppIds, setSelectedAppIds] = useState<Record<string, boolean>>({});
  const [uninstallProgress, setUninstallProgress] = useState<{ cur: number; total: number; name: string } | null>(null);
  const [postUninstallPrompt, setPostUninstallPrompt] = useState<InstalledApp | null>(null);
  const [leftoverModal, setLeftoverModal] = useState<{ app: InstalledApp; items: LeftoverItem[]; sel: Record<string, boolean> } | null>(null);

  // Bloatware (inside Unified App Manager)
  const [installedAppx, setInstalledAppx] = useState<InstalledAppx[]>([]);
  const [selectedBloatIds, setSelectedBloatIds] = useState<Record<string, boolean>>({});
  const [hoverBloat, setHoverBloat] = useState<BloatAppDef>(BLOAT_CATALOG[0]);

  // Services + Hover Expert Inspector
  const [services, setServices] = useState<WinServiceItem[]>([]);
  const [svcFilter, setSvcFilter] = useState<'curated' | 'all'>('curated');
  const [hoverSvc, setHoverSvc] = useState<ServiceExpertDef>(SERVICES_CATALOG[0]);

  // Startup + Hover Expert Inspector
  const [startupItems, setStartupItems] = useState<StartupEntry[]>([]);
  const [hoverStartup, setHoverStartup] = useState<StartupEntry | null>(null);

  // Updates & Direct Download Manager
  const [outdatedApps, setOutdatedApps] = useState<OutdatedAppItem[]>([]);
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [dlUrl, setDlUrl] = useState('');
  const [dlAutoExtract, setDlAutoExtract] = useState(true);
  const [dlProgress, setDlProgress] = useState<DlProgressEv | null>(null);
  const [dlResult, setDlResult] = useState<DownloadDone | null>(null);
  const [savedSources, setSavedSources] = useState<SavedSource[]>(() => {
    try { return JSON.parse(localStorage.getItem('horizon_v3_sources') || '[]'); } catch { return []; }
  });
  const [newSrcName, setNewSrcName] = useState('');
  const [newSrcPage, setNewSrcPage] = useState('');

  // Cleaner & Snapshots
  const [cleanStats, setCleanStats] = useState<Record<string, CleanTargetInfo>>({});
  const [cleanSel, setCleanSel] = useState<Record<string, boolean>>({
    user_temp: true, win_temp: true, win_update: true, shader_cache: true, crash_dumps: true, browser_cache: true
  });
  const [snapshots, setSnapshots] = useState<SnapshotEntry[]>([]);

  const fa = lang === 'fa';
  const dir = fa ? 'rtl' : 'ltr';
  const notify = (m: string) => {
    setToast(m);
    setTimeout(() => setToast((c) => (c === m ? null : c)), 3200);
  };

  useEffect(() => { try { localStorage.setItem('horizon_v3_lang', lang); } catch {} }, [lang]);
  useEffect(() => { applyTheme(theme); try { localStorage.setItem('suite_custom_theme_v1', JSON.stringify(theme)); } catch {} }, [theme]);
  useEffect(() => { try { localStorage.setItem('horizon_v3_sources', JSON.stringify(savedSources)); } catch {} }, [savedSources]);

  // Initial Hardware Profile (Once!) + Ultra-Light Live Polling (Dashboard only) + Download Event Listener
  useEffect(() => {
    api.getHardwareProfile().then(setHw).catch(() => {});
    let unlisten: (() => void) | null = null;
    listen<DlProgressEv>('download-progress', (ev) => {
      setDlProgress(ev.payload);
    }).then((fn) => { unlisten = fn; }).catch(() => {});
    return () => { unlisten?.(); };
  }, []);

  useEffect(() => {
    if (tab !== 'dashboard') return;
    const poll = () => { api.getLiveStats().then(setLive).catch(() => {}); };
    poll();
    const id = setInterval(poll, 2000);
    return () => clearInterval(id);
  }, [tab]);

  // Lazy Tab Loaders (keeps startup instantaneous!)
  const refreshTweaks = async () => {
    try {
      const res = await api.checkTweaks(TWEAKS_CATALOG.map((t) => ({ id: t.id, actions: t.actions })));
      setTweakStatus(res);
    } catch {}
  };

  const refreshApps = async () => {
    setBusy(true);
    try {
      const list = await api.listInstalledApps();
      setInstalledApps(list);
      // Lazily extract real app icons in the background (non-blocking)
      const map: Record<string, string> = {};
      list.slice(0, 120).forEach((a) => {
        if (a.display_icon) map[a.id] = a.display_icon;
      });
      api.extractAppIcons(map).then(setAppIcons).catch(() => {});
    } catch (e: any) { notify(String(e)); }
    finally { setBusy(false); }
  };

  const refreshAppx = async () => {
    setBusy(true);
    try { setInstalledAppx(await api.listAppx()); }
    catch {}
    finally { setBusy(false); }
  };

  const refreshServices = async () => {
    setBusy(true);
    try { setServices(await api.listServices()); }
    catch {}
    finally { setBusy(false); }
  };

  const refreshStartup = async () => {
    setBusy(true);
    try {
      const list = await api.listStartup();
      setStartupItems(list);
      if (list.length && !hoverStartup) setHoverStartup(list[0]);
    } catch {}
    finally { setBusy(false); }
  };

  const refreshCleaner = async () => {
    setBusy(true);
    try {
      const res = await api.scanCleaner(CLEANER_TARGETS.map((c) => c.id));
      const m: Record<string, CleanTargetInfo> = {};
      res.forEach((r) => (m[r.id] = r));
      setCleanStats(m);
    } catch {}
    finally { setBusy(false); }
  };

  const refreshSnapshots = async () => {
    try { setSnapshots(await api.listSnapshots()); } catch {}
  };

  useEffect(() => {
    setSearch('');
    if (tab === 'tweaks') refreshTweaks();
    else if (tab === 'apps') { refreshApps(); refreshAppx(); }
    else if (tab === 'services') refreshServices();
    else if (tab === 'startup') refreshStartup();
    else if (tab === 'cleaner') refreshCleaner();
    else if (tab === 'snapshots') refreshSnapshots();
  }, [tab]);

  // Uninstall Single or Batch Apps with LIVE Progress Bar, List Removal & Leftover Scan Prompt!
  const runUninstallQueue = async (targets: InstalledApp[]) => {
    if (!targets.length) return;
    setBusy(true);
    let lastApp: InstalledApp | null = null;
    try {
      for (let i = 0; i < targets.length; i++) {
        const app = targets[i];
        lastApp = app;
        setUninstallProgress({ cur: i + 1, total: targets.length, name: app.display_name });
        const cmd = app.uninstall_string || app.quiet_uninstall_string;
        const msg = await api.runOfficialUninstaller(cmd);
        notify(`${app.display_name}: ${msg}`);
      }
      setSelectedAppIds({});
      await refreshApps();
      if (lastApp) setPostUninstallPrompt(lastApp);
    } catch (e: any) {
      notify(String(e));
    } finally {
      setUninstallProgress(null);
      setBusy(false);
    }
  };

  const openLeftoverScan = async (app: InstalledApp) => {
    setPostUninstallPrompt(null);
    setBusy(true);
    try {
      const items = await api.scanLeftovers(app.display_name, app.publisher, app.install_location);
      const sel: Record<string, boolean> = {};
      items.forEach((it) => (sel[it.path] = it.confidence === 'high'));
      setLeftoverModal({ app, items, sel });
    } catch (e: any) { notify(String(e)); }
    finally { setBusy(false); }
  };

  const handleToggleHud = async () => {
    const next = !hudVisible;
    try {
      await api.toggleFloatingHud(next);
      setHudVisible(next);
      notify(next ? (fa ? 'پنجره شناور دسکتاپ باز شد! می‌توانید هر جای مانیتور بکشیدش.' : 'Floating Desktop HUD enabled! Drag it anywhere.') : (fa ? 'پنجره شناور بسته شد.' : 'Floating HUD hidden.'));
    } catch (e: any) { notify(String(e)); }
  };

  const handleStartDirectDownload = async (urlOverride?: string) => {
    const target = (urlOverride || dlUrl).trim();
    if (!target) return;
    setBusy(true);
    setDlResult(null);
    setDlProgress({ id: 'dl', downloaded: 0, total: 0, speed_mbps: 0, status: 'downloading' });
    try {
      const res = await api.downloadDirect('dl_' + Date.now(), target, dlAutoExtract);
      setDlResult(res);
      notify(fa ? 'دانلود کامل شد!' : 'Download completed!');
    } catch (e: any) {
      notify(String(e));
      setDlProgress(null);
    } finally {
      setBusy(false);
    }
  };

  // Filtered Lists
  const filteredTweaks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TWEAKS_CATALOG.filter((tw) => {
      if (tweakCat !== 'all' && tw.category !== tweakCat) return false;
      if (!q) return true;
      return tw.title_fa.includes(q) || tw.title_en.toLowerCase().includes(q) || tw.what_fa.includes(q);
    });
  }, [search, tweakCat]);

  const filteredWin32Apps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return installedApps.filter((a) => {
      if (appSubTab === 'third_party' && a.category !== 'third_party') return false;
      if (appSubTab === 'microsoft' && a.category !== 'microsoft') return false;
      if (!q) return true;
      return a.display_name.toLowerCase().includes(q) || a.publisher.toLowerCase().includes(q);
    });
  }, [installedApps, appSubTab, search]);

  const isAppxInstalled = (id: string) => installedAppx.some((p) => p.name.toLowerCase().includes(id.toLowerCase()));

  const curatedSvcMap = useMemo(() => {
    const m = new Map<string, ServiceExpertDef>();
    SERVICES_CATALOG.forEach((s) => m.set(s.name.toLowerCase(), s));
    return m;
  }, []);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      const info = curatedSvcMap.get(s.name.toLowerCase());
      if (svcFilter === 'curated' && !info) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.display_name.toLowerCase().includes(q) || (info?.title_fa.includes(q) ?? false);
    });
  }, [services, svcFilter, search, curatedSvcMap]);

  const selectedWin32Count = useMemo(() => Object.values(selectedAppIds).filter(Boolean).length, [selectedAppIds]);
  const selectedBloatCount = useMemo(() => Object.values(selectedBloatIds).filter(Boolean).length, [selectedBloatIds]);
  const totalCleanBytes = useMemo(() => CLEANER_TARGETS.reduce((acc, c) => acc + (cleanSel[c.id] ? (cleanStats[c.id]?.size_bytes || 0) : 0), 0), [cleanSel, cleanStats]);

  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: fa ? 'داشبورد CPU-Z و HUD' : 'CPU-Z & Floating HUD', icon: <Cpu size={15} /> },
    { id: 'tweaks', label: fa ? 'توییک‌های ویندوز' : 'Windows Tweaks', icon: <Sliders size={15} /> },
    { id: 'apps', label: fa ? 'حذف برنامه‌ها و دیبلوت' : 'Apps & Debloater', icon: <Package size={15} /> },
    { id: 'services', label: fa ? 'سرویس‌های ویندوز' : 'Windows Services', icon: <Server size={15} /> },
    { id: 'startup', label: fa ? 'استارتاپ هوشمند' : 'Startup Analyzer', icon: <Power size={15} /> },
    { id: 'updates', label: fa ? 'آپدیت و دانلود منیجر' : 'Updates & Downloader', icon: <ArrowDownToLine size={15} /> },
    { id: 'cleaner', label: fa ? 'تمیزکاری امن' : 'Safe Cleaner', icon: <HardDrive size={15} /> },
    { id: 'snapshots', label: fa ? 'بازگشت و اسنپ‌شات' : 'Snapshots & Revert', icon: <History size={15} /> }
  ];

  const tierLabel = hw?.tier === 'enthusiast'
    ? (fa ? 'سیستم قدرتمند (High-End)' : 'High-End PC')
    : hw?.tier === 'mid'
      ? (fa ? 'سیستم میان‌رده' : 'Mid-Range PC')
      : (fa ? 'سیستم اقتصادی/سبک' : 'Budget / Entry PC');

  return (
    <div className="app-shell" dir={dir}>
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-name">Horizon Optimizer v3</div>
          <div className="brand-sub">{fa ? 'هوشمند، سبک و صادقانه' : 'Hardware-Aware & Lightweight'}</div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {navItems.map((n) => (
            <button key={n.id} className={`nav-btn ${tab === n.id ? 'active' : ''}`} onClick={() => setTab(n.id)}>
              {n.icon} <span>{n.label}</span>
            </button>
          ))}
        </div>

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button className={`btn sm ${hudVisible ? 'green' : ''}`} onClick={handleToggleHud}>
            <Monitor size={13} /> {fa ? (hudVisible ? 'HUD شناور: روشن' : 'باز کردن HUD شناور') : (hudVisible ? 'Floating HUD: ON' : 'Open Floating HUD')}
          </button>
          <div style={{ display: 'flex', gap: 5 }}>
            <button className="btn sm" style={{ flex: 1 }} onClick={() => setThemeOpen(true)}><Palette size={13} /> {fa ? 'تم' : 'Theme'}</button>
            <button className="btn sm" style={{ flex: 1 }} onClick={() => setLang(fa ? 'en' : 'fa')}><Languages size={13} /> {fa ? 'EN' : 'FA'}</button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="main-col">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>{navItems.find((n) => n.id === tab)?.label}</strong>
            {hw && <span className="badge info">{tierLabel}</span>}
            {hw?.is_admin ? (
              <span className="badge safe"><ShieldCheck size={12} /> {fa ? 'دسترسی ادمین فعال' : 'Admin Active'}</span>
            ) : hw ? (
              <button className="btn sm danger" onClick={() => api.relaunchAdmin()}>
                <ShieldAlert size={12} /> {fa ? 'اجرا با دسترسی ادمین' : 'Restart as Admin'}
              </button>
            ) : null}
          </div>
          {busy && <span className="badge caution">{fa ? 'در حال انجام...' : 'Working...'}</span>}
        </header>

        <div className="workspace">
          {/* ==================== 1. CPU-Z DASHBOARD & FLOATING DESKTOP HUD ==================== */}
          {tab === 'dashboard' && (
            <div>
              {/* Live Ultra-Light Telemetry Bar */}
              <div className="cpuz-grid">
                <div className="cpuz-card">
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>CPU LOAD</div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                    {live ? `${live.cpu_usage.toFixed(1)}%` : '--'}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{hw?.cpu_name || 'Detecting...'}</div>
                </div>
                <div className="cpuz-card">
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>GPU LOAD &amp; TEMP</div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: '#c4b5fd', marginTop: 4 }}>
                    {live && live.gpu_usage !== null ? `${live.gpu_usage.toFixed(0)}%` : 'Idle / N/A'}
                    {live && live.gpu_temp !== null ? ` • ${live.gpu_temp.toFixed(0)}°C` : ''}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{hw?.gpu_name || 'Detecting...'}</div>
                </div>
                <div className="cpuz-card">
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>MEMORY (RAM)</div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                    {live ? `${live.ram_percent.toFixed(0)}%` : '--'}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                    {live ? `${live.ram_used_gb} / ${live.ram_total_gb} GB` : '--'} ({hw?.ram_speed_mhz || 'N/A'})
                  </div>
                </div>
              </div>

              {/* Independent Floating Desktop HUD Card */}
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <strong style={{ fontSize: 13.5, color: 'var(--accent)' }}>
                    {fa ? 'پنجره شناور واقعی CPU / GPU در محیط ویندوز' : 'True Independent Floating Desktop HUD'}
                  </strong>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                    {fa
                      ? 'برخلاف نسخه قبل، این مانیتور یک پنجره مستقل و بسیار سبک روی دسکتاپ ویندوز است که می‌توانید حتی پس از مینیمایز کردن برنامه، هر گوشه مانیتور که خواستید بکشیدش.'
                      : 'Runs as a separate always-on-top mini window on your Windows desktop. Drag it anywhere you like.'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className={`btn ${hudVisible ? 'green' : 'primary'}`} onClick={handleToggleHud}>
                    <Monitor size={14} /> {hudVisible ? (fa ? 'بستن پنجره شناور' : 'Hide Floating HUD') : (fa ? 'نمایش پنجره شناور روی دسکتاپ' : 'Launch Floating HUD')}
                  </button>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try { notify(await api.createRestorePoint('Horizon Optimizer v3 Safe Point')); }
                      catch (e: any) { notify(String(e)); }
                      finally { setBusy(false); }
                    }}
                  >
                    <ShieldCheck size={14} /> {fa ? 'ساخت Restore Point' : 'Create Restore Point'}
                  </button>
                </div>
              </div>

              {/* CPU-Z Style Full Hardware Specification Cards */}
              <div className="cpuz-grid">
                <div className="cpuz-card">
                  <strong style={{ display: 'block', marginBottom: 8, color: '#38bdf8' }}>CPU (Processor)</strong>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Model</span><span dir="ltr">{hw?.cpu_name || '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Cores / Threads</span><span dir="ltr">{hw ? `${hw.cpu_cores}C / ${hw.cpu_threads}T` : '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Base Clock</span><span dir="ltr">{hw ? `${hw.cpu_freq_mhz} MHz` : '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>System Form</span><span>{hw ? (hw.is_laptop ? 'Laptop (Battery)' : 'Desktop PC') : '...'}</span></div>
                </div>

                <div className="cpuz-card">
                  <strong style={{ display: 'block', marginBottom: 8, color: '#c4b5fd' }}>Graphics (GPU)</strong>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Card</span><span dir="ltr">{hw?.gpu_name || '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Vendor</span><span>{hw?.gpu_vendor || '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Driver Version</span><span dir="ltr">{hw?.gpu_driver || '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Reported VRAM</span><span dir="ltr">{hw && hw.gpu_vram_gb > 0 ? `${hw.gpu_vram_gb} GB` : 'WDDM Shared'}</span></div>
                </div>

                <div className="cpuz-card">
                  <strong style={{ display: 'block', marginBottom: 8, color: '#34d399' }}>Mainboard &amp; Memory</strong>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Motherboard</span><span dir="ltr">{hw?.motherboard || '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>BIOS</span><span dir="ltr">{hw?.bios_version || '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Total RAM</span><span dir="ltr">{hw ? `${hw.ram_total_gb} GB (${hw.ram_speed_mhz})` : '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Primary Disk</span><span>{hw?.primary_storage_type || '...'}</span></div>
                </div>

                <div className="cpuz-card">
                  <strong style={{ display: 'block', marginBottom: 8, color: '#fbbf24' }}>OS &amp; Volumes</strong>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Windows</span><span dir="ltr">{hw?.os_name || '...'}</span></div>
                  <div className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Build</span><span dir="ltr">{hw?.os_build || '...'}</span></div>
                  {(hw?.disks || []).slice(0, 3).map((d, i) => (
                    <div key={i} className="cpuz-row"><span style={{ color: 'var(--muted)' }}>Drive {i + 1}</span><span dir="ltr">{d}</span></div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==================== 2. TWEAKS WITH HOVER EXPERT INSPECTOR ==================== */}
          {tab === 'tweaks' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder={fa ? 'جستجوی توییک...' : 'Search tweaks...'} value={search} onChange={(e) => setSearch(e.target.value)} />
                {(['all', 'privacy', 'performance', 'ui', 'updates'] as const).map((c) => (
                  <button key={c} className={`btn sm ${tweakCat === c ? 'primary' : ''}`} onClick={() => setTweakCat(c)}>{c.toUpperCase()}</button>
                ))}
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {fa ? '💡 ماوس را روی هر گزینه ببرید تا تحلیل تخصصی + پیامد ۲ ماه بعد سمت چپ نمایش داده شود.' : '💡 Hover any tweak to inspect long-term impact & hardware-specific verdict.'}
                </span>
              </div>

              <div className="expert-split">
                <div>
                  {filteredTweaks.map((tw) => {
                    const applied = !!tweakStatus[tw.id];
                    const verdict = evaluateForHardware(tw.hw_rule, hw);
                    return (
                      <div
                        key={tw.id}
                        className={`item-row ${hoverTweak.id === tw.id ? 'focused' : ''}`}
                        onMouseEnter={() => setHoverTweak(tw)}
                        onClick={() => setHoverTweak(tw)}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ flex: 1, minWidth: 200 }}>
                            <div style={{ fontWeight: 800, fontSize: 12.5 }}>{fa ? tw.title_fa : tw.title_en}</div>
                            <div style={{ display: 'flex', gap: 5, marginTop: 5, flexWrap: 'wrap' }}>
                              <span className="badge info">{tw.os}</span>
                              <span className={`badge ${verdict.level}`}>{fa ? verdict.badge_fa : verdict.badge_en}</span>
                              <span className={`badge ${applied ? 'safe' : 'optional'}`}>{applied ? (fa ? 'اعمال شده' : 'Applied') : (fa ? 'پیش‌فرض' : 'Default')}</span>
                            </div>
                          </div>
                          <div>
                            {!applied ? (
                              <button
                                className="btn primary sm"
                                disabled={busy}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  setBusy(true);
                                  try { notify(await api.applyTweak(tw.title_en, tw.actions)); await refreshTweaks(); }
                                  catch (err: any) { notify(String(err)); }
                                  finally { setBusy(false); }
                                }}
                              >
                                {fa ? 'اعمال' : 'Apply'}
                              </button>
                            ) : (
                              <button
                                className="btn sm"
                                disabled={busy}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  setBusy(true);
                                  try { notify(await api.revertTweak(tw.title_en, tw.actions)); await refreshTweaks(); }
                                  catch (err: any) { notify(String(err)); }
                                  finally { setBusy(false); }
                                }}
                              >
                                <RotateCcw size={12} /> {fa ? 'برگشت' : 'Revert'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Sticky Hover Expert Panel */}
                {(() => {
                  const v = evaluateForHardware(hoverTweak.hw_rule, hw);
                  return (
                    <aside className="inspector-pane">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent)', fontWeight: 800 }}>
                        <Info size={15} /> {fa ? 'تحلیل کارشناسی زنده' : 'Live Expert Inspector'}
                      </div>
                      <strong style={{ fontSize: 13 }}>{fa ? hoverTweak.title_fa : hoverTweak.title_en}</strong>

                      <div className="ins-box" style={{ borderColor: v.level === 'recommended' ? '#10b981' : v.level === 'avoid' ? '#ef4444' : '#f59e0b' }}>
                        <span className="ins-title" style={{ color: v.level === 'recommended' ? '#34d399' : v.level === 'avoid' ? '#f87171' : '#fbbf24' }}>
                          🧠 {fa ? 'پیشنهاد برای سخت‌افزار واقعی شما:' : 'Verdict for your exact hardware:'}
                        </span>
                        <div>{fa ? v.reason_fa : v.reason_en}</div>
                      </div>

                      <div className="ins-box">
                        <span className="ins-title" style={{ color: '#93c5fd' }}>⚙️ {fa ? 'دقیقاً چه کار می‌کند؟' : 'What does it do?'}</span>
                        <div>{fa ? hoverTweak.what_fa : hoverTweak.what_en}</div>
                      </div>

                      <div className="ins-box">
                        <span className="ins-title" style={{ color: '#fbbf24' }}>⏳ {fa ? 'پیامدهای بلندمدت (۱ تا ۲ ماه بعد):' : '1–2 Month Consequence:'}</span>
                        <div>{fa ? hoverTweak.long_term_fa : hoverTweak.long_term_en}</div>
                      </div>

                      <div className="ins-box">
                        <span className="ins-title" style={{ color: '#c4b5fd' }}>🪟 {fa ? 'رفتار ویندوز و آپدیت مایکروسافت:' : 'Microsoft Update Behavior:'}</span>
                        <div>{fa ? hoverTweak.ms_behavior_fa : hoverTweak.ms_behavior_en}</div>
                      </div>

                      <div style={{ fontSize: 10, fontFamily: 'Consolas, monospace', color: 'var(--muted)', direction: 'ltr', wordBreak: 'break-all' }}>
                        {hoverTweak.actions.map((a, i) => <div key={i}>{a.path}\{a.name} = {a.apply_value}</div>)}
                      </div>
                    </aside>
                  );
                })()}
              </div>
            </div>
          )}

          {/* ==================== 3. UNIFIED APPS & DEBLOATER (FIXED OFFICIAL UNINSTALLER!) ==================== */}
          {tab === 'apps' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className={`btn sm ${appSubTab === 'third_party' ? 'primary' : ''}`} onClick={() => setAppSubTab('third_party')}>
                    {fa ? 'نرم‌افزارهای نصبی (Third-Party)' : 'Third-Party Apps'} ({installedApps.filter(a => a.category === 'third_party').length})
                  </button>
                  <button className={`btn sm ${appSubTab === 'microsoft' ? 'primary' : ''}`} onClick={() => setAppSubTab('microsoft')}>
                    {fa ? 'برنامه‌های مایکروسافت' : 'Microsoft Apps'} ({installedApps.filter(a => a.category === 'microsoft').length})
                  </button>
                  <button className={`btn sm ${appSubTab === 'bloat' ? 'primary' : ''}`} onClick={() => setAppSubTab('bloat')}>
                    {fa ? 'اپ‌های پیش‌فرض استور (دیبلوتر)' : 'Windows Store Debloater'} ({BLOAT_CATALOG.filter(b => isAppxInstalled(b.id)).length})
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input className="input" style={{ width: 200 }} placeholder={fa ? 'جستجو...' : 'Search...'} value={search} onChange={(e) => setSearch(e.target.value)} />
                  <button className="btn sm" onClick={() => { refreshApps(); refreshAppx(); }} disabled={busy}><RefreshCw size={13} /></button>
                </div>
              </div>

              {/* Live Uninstall Progress Bar */}
              {uninstallProgress && (
                <div className="card" style={{ borderColor: 'var(--accent)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                    <strong>{fa ? `در حال اجرای آنیستالر رسمی (${uninstallProgress.cur} از ${uninstallProgress.total}): ${uninstallProgress.name}` : `Running official uninstaller (${uninstallProgress.cur}/${uninstallProgress.total}): ${uninstallProgress.name}`}</strong>
                    <span>{Math.round((uninstallProgress.cur / uninstallProgress.total) * 100)}%</span>
                  </div>
                  <div className="prog-track">
                    <div className="prog-fill" style={{ width: `${(uninstallProgress.cur / uninstallProgress.total) * 100}%` }} />
                  </div>
                </div>
              )}

              {/* Post-Uninstall Leftover Scan Prompt */}
              {postUninstallPrompt && (
                <div className="card" style={{ borderColor: '#10b981', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ fontSize: 12.5 }}>
                    <CheckCircle2 size={15} color="#34d399" style={{ verticalAlign: 'middle', marginInlineEnd: 6 }} />
                    {fa
                      ? `حذف «${postUninstallPrompt.display_name}» تمام شد. آیا می‌خواهید پوشه‌ها و کلیدهای رجیستری جامانده (Leftovers) را اسکن کنیم؟`
                      : `Uninstall of "${postUninstallPrompt.display_name}" finished. Scan for leftover files & registry keys?`}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn green sm" onClick={() => openLeftoverScan(postUninstallPrompt)}>
                      <Search size={13} /> {fa ? 'بله، اسکن ردپاها' : 'Yes, Scan Leftovers'}
                    </button>
                    <button className="btn sm" onClick={() => setPostUninstallPrompt(null)}>{fa ? 'فعلاً نه' : 'Dismiss'}</button>
                  </div>
                </div>
              )}

              {/* SUB-TAB A & B: Win32 Apps Table (Icons + Date + Size + Batch Uninstall) */}
              {appSubTab !== 'bloat' ? (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  {selectedWin32Count > 0 && (
                    <div style={{ padding: '8px 12px', background: 'rgba(239,68,68,0.14)', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 12 }}>{fa ? `${selectedWin32Count} برنامه برای حذف گروهی انتخاب شده` : `${selectedWin32Count} app(s) selected for batch uninstall`}</strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="btn danger sm"
                          disabled={busy}
                          onClick={() => runUninstallQueue(filteredWin32Apps.filter((a) => selectedAppIds[a.id]))}
                        >
                          <Trash2 size={13} /> {fa ? 'حذف گروهی انتخاب‌شده‌ها' : 'Batch Uninstall Selected'}
                        </button>
                        <button className="btn sm" onClick={() => setSelectedAppIds({})}>{fa ? 'لغو انتخاب' : 'Clear'}</button>
                      </div>
                    </div>
                  )}

                  <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
                    <table className="app-table">
                      <thead>
                        <tr>
                          <th style={{ width: 32 }}></th>
                          <th>{fa ? 'نام برنامه و ناشر' : 'Application & Publisher'}</th>
                          <th style={{ width: 95 }}>{fa ? 'نسخه' : 'Version'}</th>
                          <th style={{ width: 95 }}>{fa ? 'تاریخ نصب' : 'Installed'}</th>
                          <th style={{ width: 85 }}>{fa ? 'حجم' : 'Size'}</th>
                          <th style={{ width: 175 }}>{fa ? 'عملیات' : 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredWin32Apps.map((app) => (
                          <tr key={app.id}>
                            <td>
                              <input
                                type="checkbox"
                                checked={!!selectedAppIds[app.id]}
                                onChange={(e) => setSelectedAppIds((p) => ({ ...p, [app.id]: e.target.checked }))}
                              />
                            </td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                {appIcons[app.id] ? (
                                  <img src={appIcons[app.id]} className="app-ico" alt="" />
                                ) : (
                                  <div className="app-ico" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Package size={13} color="var(--muted)" />
                                  </div>
                                )}
                                <div>
                                  <div style={{ fontWeight: 700 }}>{app.display_name}</div>
                                  <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>{app.publisher || 'Unknown'}</div>
                                </div>
                              </div>
                            </td>
                            <td style={{ fontFamily: 'Consolas, monospace', fontSize: 11 }}>{app.version || '-'}</td>
                            <td style={{ fontFamily: 'Consolas, monospace', fontSize: 11, color: 'var(--muted)' }}>{app.install_date || '-'}</td>
                            <td style={{ fontFamily: 'Consolas, monospace', fontSize: 11 }}>
                              {app.estimated_size_kb > 0 ? fmtBytes(app.estimated_size_kb * 1024) : '-'}
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 5 }}>
                                <button className="btn danger sm" disabled={busy} onClick={() => runUninstallQueue([app])}>
                                  <Trash2 size={12} /> {fa ? 'حذف رسمی' : 'Uninstall'}
                                </button>
                                <button className="btn sm" disabled={busy} onClick={() => openLeftoverScan(app)} title="Scan Leftovers">
                                  <Search size={12} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                /* SUB-TAB C: Windows Store Preinstalled Bloatware (Unified with Hover Expert Panel) */
                <div className="expert-split">
                  <div>
                    {selectedBloatCount > 0 && (
                      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderColor: '#ef4444' }}>
                        <strong>{fa ? `${selectedBloatCount} اپ پیش‌فرض انتخاب شده` : `${selectedBloatCount} preinstalled app(s) selected`}</strong>
                        <button
                          className="btn danger sm"
                          disabled={busy}
                          onClick={async () => {
                            const targets = BLOAT_CATALOG.filter((b) => selectedBloatIds[b.id]);
                            setBusy(true);
                            try {
                              for (let i = 0; i < targets.length; i++) {
                                setUninstallProgress({ cur: i + 1, total: targets.length, name: targets[i].name_en });
                                await api.removeAppx(targets[i].id);
                              }
                              setSelectedBloatIds({});
                              await refreshAppx();
                              notify(fa ? 'اپ‌های انتخاب‌شده با موفقیت حذف شدند.' : 'Selected bloatware removed.');
                            } catch (e: any) { notify(String(e)); }
                            finally { setUninstallProgress(null); setBusy(false); }
                          }}
                        >
                          <Trash2 size={12} /> {fa ? 'حذف گروهی اپ‌های انتخابی' : 'Remove Selected'}
                        </button>
                      </div>
                    )}

                    {BLOAT_CATALOG.filter((b) => !search.trim() || b.name_fa.includes(search) || b.name_en.toLowerCase().includes(search.toLowerCase())).map((b) => {
                      const inst = isAppxInstalled(b.id);
                      return (
                        <div
                          key={b.id}
                          className={`item-row ${hoverBloat.id === b.id ? 'focused' : ''}`}
                          onMouseEnter={() => setHoverBloat(b)}
                          onClick={() => setHoverBloat(b)}
                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                              type="checkbox"
                              disabled={!inst}
                              checked={!!selectedBloatIds[b.id]}
                              onChange={(e) => setSelectedBloatIds((p) => ({ ...p, [b.id]: e.target.checked }))}
                            />
                            <div>
                              <div style={{ fontWeight: 800, fontSize: 12.5 }}>{fa ? b.name_fa : b.name_en}</div>
                              <div style={{ display: 'flex', gap: 5, marginTop: 3 }}>
                                <span className={`badge ${b.group === 'caution' ? 'caution' : 'safe'}`}>{b.group === 'caution' ? (fa ? 'با احتیاط' : 'Caution') : (fa ? 'امن' : 'Safe')}</span>
                                <span className={`badge ${inst ? 'info' : 'safe'}`}>{inst ? (fa ? 'نصب‌شده' : 'Installed') : (fa ? 'حذف‌شده' : 'Not Installed')}</span>
                              </div>
                            </div>
                          </div>
                          <button
                            className="btn danger sm"
                            disabled={busy || !inst}
                            onClick={async (e) => {
                              e.stopPropagation();
                              setBusy(true);
                              try { notify(await api.removeAppx(b.id)); await refreshAppx(); }
                              catch (err: any) { notify(String(err)); }
                              finally { setBusy(false); }
                            }}
                          >
                            <Trash2 size={12} /> {fa ? 'حذف' : 'Remove'}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <aside className="inspector-pane">
                    <div style={{ color: 'var(--accent)', fontWeight: 800 }}>📦 {fa ? 'توضیح اپ پیش‌فرض ویندوز' : 'Preinstalled App Info'}</div>
                    <strong>{fa ? hoverBloat.name_fa : hoverBloat.name_en}</strong>
                    <div className="ins-box"><span className="ins-title">{fa ? 'چیست؟' : 'What is it?'}</span>{hoverBloat.what_fa}</div>
                    <div className="ins-box"><span className="ins-title" style={{ color: '#fbbf24' }}>{fa ? 'پیامد حذف:' : 'Removal Impact:'}</span>{hoverBloat.long_term_fa}</div>
                  </aside>
                </div>
              )}
            </div>
          )}

          {/* ==================== 4. WINDOWS SERVICES WITH HOVER EXPERT PANEL ==================== */}
          {tab === 'services' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder={fa ? 'جستجوی سرویس...' : 'Search services...'} value={search} onChange={(e) => setSearch(e.target.value)} />
                <button className={`btn sm ${svcFilter === 'curated' ? 'primary' : ''}`} onClick={() => setSvcFilter('curated')}>{fa ? 'سرویس‌های کلیدی (با تحلیل تخصصی)' : 'Key Services (Explained)'}</button>
                <button className={`btn sm ${svcFilter === 'all' ? 'primary' : ''}`} onClick={() => setSvcFilter('all')}>{fa ? 'همه سرویس‌ها' : 'All'} ({services.length})</button>
              </div>

              <div className="expert-split">
                <div>
                  {filteredServices.slice(0, 120).map((s) => {
                    const info = curatedSvcMap.get(s.name.toLowerCase());
                    return (
                      <div
                        key={s.name}
                        className={`item-row ${info && hoverSvc.name === info.name ? 'focused' : ''}`}
                        onMouseEnter={() => { if (info) setHoverSvc(info); }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: 12.5 }}>{info ? (fa ? info.title_fa : info.title_en) : s.display_name}</div>
                            <div style={{ display: 'flex', gap: 5, marginTop: 4 }}>
                              <span className="badge info">{s.name}</span>
                              <span className={`badge ${s.status === 'Running' ? 'safe' : 'optional'}`}>{s.status} • {s.start_type}</span>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 4 }}>
                            {(['Automatic', 'Manual', 'Disabled'] as const).map((m) => (
                              <button
                                key={m}
                                className={`btn sm ${s.start_type === m ? 'primary' : ''}`}
                                disabled={busy || s.start_type === m}
                                onClick={async () => {
                                  setBusy(true);
                                  try { notify(await api.setServiceMode(s.name, s.start_type, m)); await refreshServices(); }
                                  catch (err: any) { notify(String(err)); }
                                  finally { setBusy(false); }
                                }}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {(() => {
                  const v = evaluateForHardware(hoverSvc.hw_rule, hw);
                  return (
                    <aside className="inspector-pane">
                      <div style={{ color: 'var(--accent)', fontWeight: 800 }}>🔧 {fa ? 'تحلیل کارشناسی سرویس' : 'Service Expert Analysis'}</div>
                      <strong>{fa ? hoverSvc.title_fa : hoverSvc.title_en}</strong>
                      <div className="ins-box" style={{ borderColor: v.level === 'recommended' ? '#10b981' : '#f59e0b' }}>
                        <span className="ins-title">🧠 {fa ? 'پیشنهاد برای سخت‌افزار شما:' : 'Hardware Verdict:'}</span>
                        {fa ? v.reason_fa : v.reason_en}
                      </div>
                      <div className="ins-box"><span className="ins-title" style={{ color: '#93c5fd' }}>{fa ? 'کاربرد واقعی سرویس:' : 'Function:'}</span>{fa ? hoverSvc.what_fa : hoverSvc.what_en}</div>
                      <div className="ins-box"><span className="ins-title" style={{ color: '#fbbf24' }}>{fa ? 'پیامد ۱ تا ۲ ماه بعد:' : 'Long-term Effect:'}</span>{fa ? hoverSvc.long_term_fa : hoverSvc.long_term_en}</div>
                      <div className="ins-box"><span className="ins-title" style={{ color: '#c4b5fd' }}>{fa ? 'رفتار ویندوز:' : 'Windows Behavior:'}</span>{hoverSvc.ms_behavior_fa}</div>
                    </aside>
                  );
                })()}
              </div>
            </div>
          )}

          {/* ==================== 5. STARTUP ANALYZER WITH HOVER EXPLANATION ==================== */}
          {tab === 'startup' && (
            <div className="expert-split">
              <div>
                <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>{fa ? `${startupItems.length} برنامه در استارتاپ (ماوس را روی هر ردیف ببرید تا توضیح اثر خاموش کردنش را ببینید)` : `${startupItems.length} startup items (hover any row for impact analysis)`}</span>
                  <button className="btn sm" onClick={refreshStartup} disabled={busy}><RefreshCw size={13} /></button>
                </div>

                {startupItems.map((it) => {
                  const kb = analyzeStartupEntry(it.name, it.command);
                  return (
                    <div
                      key={it.id}
                      className={`item-row ${hoverStartup?.id === it.id ? 'focused' : ''}`}
                      onMouseEnter={() => setHoverStartup(it)}
                      onClick={() => setHoverStartup(it)}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong>{it.name}</strong>
                          <span className="badge info">{it.location}</span>
                          <span className={`badge ${kb.impact === 'high' ? 'danger' : kb.impact === 'medium' ? 'caution' : 'safe'}`}>
                            {fa ? (kb.impact === 'high' ? 'تأثیر بالا روی بوت' : kb.impact === 'medium' ? 'تأثیر متوسط' : 'سبک') : `${kb.impact} impact`}
                          </span>
                          <span className={`badge ${it.enabled ? 'safe' : 'optional'}`}>{it.enabled ? 'ON' : 'OFF'}</span>
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--muted)', fontFamily: 'Consolas, monospace', direction: 'ltr', textAlign: 'start', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 4 }}>
                          {it.command}
                        </div>
                      </div>
                      <button
                        className={`btn sm ${it.enabled ? 'danger' : 'green'}`}
                        disabled={busy || it.location === 'Folder'}
                        onClick={async (e) => {
                          e.stopPropagation();
                          setBusy(true);
                          try { notify(await api.toggleStartup(it.location, it.name, !it.enabled)); await refreshStartup(); }
                          catch (err: any) { notify(String(err)); }
                          finally { setBusy(false); }
                        }}
                      >
                        {it.enabled ? (fa ? 'غیرفعال' : 'Disable') : (fa ? 'فعال' : 'Enable')}
                      </button>
                    </div>
                  );
                })}
              </div>

              <aside className="inspector-pane">
                <div style={{ color: 'var(--accent)', fontWeight: 800 }}>🚀 {fa ? 'تحلیلگر برنامه استارتاپ' : 'Startup Entry Analysis'}</div>
                {hoverStartup ? (() => {
                  const kb = analyzeStartupEntry(hoverStartup.name, hoverStartup.command);
                  return (
                    <>
                      <strong>{hoverStartup.name}</strong>
                      <div className="ins-box"><span className="ins-title" style={{ color: '#93c5fd' }}>{fa ? 'این برنامه چیست؟' : 'What is it?'}</span>{kb.what_fa}</div>
                      <div className="ins-box"><span className="ins-title" style={{ color: kb.safe_disable ? '#34d399' : '#f87171' }}>{fa ? 'اگر خاموشش کنید چه می‌شود؟' : 'If Disabled:'}</span>{kb.off_fa}</div>
                      <div className="ins-box"><span className="ins-title" style={{ color: '#fbbf24' }}>{fa ? 'اگر روشن بماند چه می‌شود؟' : 'If Kept Enabled:'}</span>{kb.on_fa}</div>
                    </>
                  );
                })() : (
                  <div style={{ color: 'var(--muted)' }}>{fa ? 'ماوس را روی یکی از آیتم‌های استارتاپ ببرید.' : 'Hover a startup item to inspect it.'}</div>
                )}
              </aside>
            </div>
          )}

          {/* ==================== 6. UPDATES, DRIVERS & DIRECT DOWNLOAD MANAGER ==================== */}
          {tab === 'updates' && (
            <div>
              {/* Built-in Streaming Download Manager + Auto ZIP Extract */}
              <div className="card" style={{ borderColor: 'var(--accent)' }}>
                <strong style={{ display: 'block', marginBottom: 6, color: 'var(--accent)', fontSize: 13.5 }}>
                  ⬇️ {fa ? 'دانلود منیجر داخلی با اکسترکت خودکار ZIP (هر لینک مستقیمی که خودتان بدهید)' : 'Built-in Direct Download Manager + Auto-Extract ZIP'}
                </strong>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 9 }}>
                  {fa
                    ? 'لینک مستقیم فایل درایور یا نرم‌افزار را از صفحه رسمی سازنده یا هر منبع دلخواه خودتان اینجا قرار دهید؛ برنامه با سرعت بالا دانلود، در صورت ZIP بودن اکسترکت و آماده اجرا می‌کند.'
                    : 'Paste any direct download URL (driver installer, portable app, or .zip archive). Horizon downloads, auto-extracts ZIPs, and lets you launch immediately.'}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 260, direction: 'ltr' }}
                    placeholder="https://example.com/setup.exe or archive.zip"
                    value={dlUrl}
                    onChange={(e) => setDlUrl(e.target.value)}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={dlAutoExtract} onChange={(e) => setDlAutoExtract(e.target.checked)} />
                    {fa ? 'اکسترکت خودکار ZIP' : 'Auto-Extract ZIP'}
                  </label>
                  <button className="btn primary" disabled={busy || !dlUrl.trim()} onClick={() => handleStartDirectDownload()}>
                    <Download size={14} /> {fa ? 'شروع دانلود' : 'Download'}
                  </button>
                </div>

                {dlProgress && (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}>
                      <span>{dlProgress.status === 'extracting' ? (fa ? 'در حال اکسترکت فایل ZIP...' : 'Extracting ZIP...') : `${fmtBytes(dlProgress.downloaded)} / ${dlProgress.total ? fmtBytes(dlProgress.total) : '?'}`}</span>
                      <span dir="ltr">{dlProgress.speed_mbps > 0 ? `${dlProgress.speed_mbps} MB/s` : dlProgress.status}</span>
                    </div>
                    <div className="prog-track">
                      <div className="prog-fill" style={{ width: `${dlProgress.total > 0 ? Math.min(100, (dlProgress.downloaded / dlProgress.total) * 100) : (dlProgress.status === 'done' ? 100 : 40)}%` }} />
                    </div>
                  </div>
                )}

                {dlResult && (
                  <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 8, background: 'rgba(16,185,129,0.14)', border: '1px solid #10b981', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ fontSize: 11.5, direction: 'ltr' }}>✅ {dlResult.extracted_dir || dlResult.saved_path}</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {dlResult.launchable_exe && (
                        <button className="btn green sm" onClick={() => api.launchFile(dlResult.launchable_exe!)}>
                          <Play size={12} /> {fa ? 'اجرای نصاب' : 'Run Installer'}
                        </button>
                      )}
                      <button className="btn sm" onClick={() => api.launchFile(dlResult.extracted_dir || dlResult.saved_path)}>
                        <FolderOpen size={12} /> {fa ? 'باز کردن پوشه' : 'Open'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Outdated Software Scanner (WinGet) & Official Drivers */}
              <div className="cpuz-grid">
                <div className="card" style={{ marginBottom: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <strong>🔄 {fa ? 'تشخیص نرم‌افزارهای قدیمی (WinGet)' : 'Outdated Software Detector'}</strong>
                    <button
                      className="btn sm primary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try { setOutdatedApps(await api.checkWingetUpdates()); }
                        catch (e: any) { notify(String(e)); }
                        finally { setBusy(false); }
                      }}
                    >
                      <RefreshCw size={12} /> {fa ? 'اسکن نسخه‌ها' : 'Scan Versions'}
                    </button>
                  </div>
                  <div style={{ maxHeight: 230, overflowY: 'auto' }}>
                    {outdatedApps.length === 0 ? (
                      <div style={{ fontSize: 11.5, color: 'var(--muted)', padding: 12 }}>
                        {fa ? 'روی «اسکن نسخه‌ها» بزنید تا نرم‌افزارهای نیازمند آپدیت نمایش داده شوند.' : 'Click Scan Versions to check installed apps via WinGet.'}
                      </div>
                    ) : outdatedApps.map((a, i) => (
                      <div key={i} className="cpuz-row" style={{ alignItems: 'center' }}>
                        <span style={{ fontWeight: 700 }}>{a.name}</span>
                        <span className="badge caution" dir="ltr">{a.installed} → {a.available}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="card" style={{ marginBottom: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <strong>🧩 {fa ? 'درایورهای کلیدی + صفحه رسمی سازنده' : 'Key Drivers + Official Pages'}</strong>
                    <button
                      className="btn sm primary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try { setDrivers(await api.listKeyDrivers()); }
                        catch (e: any) { notify(String(e)); }
                        finally { setBusy(false); }
                      }}
                    >
                      <RefreshCw size={12} /> {fa ? 'بررسی درایورها' : 'Scan Drivers'}
                    </button>
                  </div>
                  <div style={{ maxHeight: 230, overflowY: 'auto' }}>
                    {drivers.length === 0 ? (
                      <div style={{ fontSize: 11.5, color: 'var(--muted)', padding: 12 }}>
                        {fa ? 'درایورهای گرافیک، شبکه و صدا را اسکن کنید تا نسخه فعلی و لینک صفحه رسمی AMD/NVIDIA/Intel نمایش داده شود.' : 'Scan Display, Network & Audio drivers with official vendor links.'}
                      </div>
                    ) : drivers.map((d, i) => (
                      <div key={i} className="cpuz-row" style={{ alignItems: 'center' }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.device_name}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--muted)' }} dir="ltr">v{d.version} • {d.date}</div>
                        </div>
                        <button className="btn sm" onClick={() => api.openUrl(d.official_url)}>
                          <ExternalLink size={11} /> {fa ? 'صفحه رسمی' : 'Official'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Custom User Download Sources Bookmarks */}
              <div className="card" style={{ marginTop: 12 }}>
                <strong style={{ display: 'block', marginBottom: 8 }}>🔖 {fa ? 'منابع دانلود دلخواه شما (سایت‌های مرجع شخصی)' : 'Your Custom Software Sources'}</strong>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                  <input className="input" style={{ width: 180 }} placeholder={fa ? 'نام برنامه / منبع' : 'Name (e.g. AIMP)'} value={newSrcName} onChange={(e) => setNewSrcName(e.target.value)} />
                  <input className="input" style={{ flex: 1, minWidth: 220, direction: 'ltr' }} placeholder="https://..." value={newSrcPage} onChange={(e) => setNewSrcPage(e.target.value)} />
                  <button
                    className="btn sm green"
                    onClick={() => {
                      if (!newSrcName.trim() || !newSrcPage.trim()) return;
                      setSavedSources((p) => [{ id: 's_' + Date.now(), name: newSrcName.trim(), pageUrl: newSrcPage.trim(), directUrl: '' }, ...p]);
                      setNewSrcName(''); setNewSrcPage('');
                    }}
                  >
                    + {fa ? 'افزودن منبع' : 'Add Source'}
                  </button>
                </div>
                {savedSources.map((s) => (
                  <div key={s.id} className="cpuz-row" style={{ alignItems: 'center' }}>
                    <strong>{s.name}</strong>
                    <span style={{ color: 'var(--muted)', fontSize: 11, direction: 'ltr', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.pageUrl}</span>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button className="btn sm" onClick={() => api.openUrl(s.pageUrl)}><ExternalLink size={11} /> {fa ? 'باز کردن' : 'Open'}</button>
                      <button className="btn sm primary" onClick={() => setDlUrl(s.pageUrl)}>{fa ? 'قرار در دانلودر' : 'To Downloader'}</button>
                      <button className="btn sm danger" onClick={() => setSavedSources((p) => p.filter((x) => x.id !== s.id))}><Trash2 size={11} /></button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ==================== 7. SAFE CLEANER ==================== */}
          {tab === 'cleaner' && (
            <div>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 15, color: 'var(--accent2)' }}>{fmtBytes(totalCleanBytes)}</strong>{' '}
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>{fa ? 'فضای قابل آزادسازی (بدون حذف رمزها و کوکی‌ها)' : 'reclaimable (passwords & cookies safe)'}</span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn sm" disabled={busy} onClick={refreshCleaner}><RefreshCw size={13} /> {fa ? 'اسکن' : 'Scan'}</button>
                  <button
                    className="btn primary sm"
                    disabled={busy}
                    onClick={async () => {
                      const ids = Object.keys(cleanSel).filter((k) => cleanSel[k]);
                      if (!ids.length) return;
                      setBusy(true);
                      try {
                        const r = await api.runCleaner(ids);
                        notify(fa ? `پاک‌سازی انجام شد: ${fmtBytes(r.freed_bytes)} (${r.deleted_files} فایل)` : `Freed ${fmtBytes(r.freed_bytes)}`);
                        await refreshCleaner();
                      } catch (e: any) { notify(String(e)); }
                      finally { setBusy(false); }
                    }}
                  >
                    <Trash2 size={13} /> {fa ? 'پاک‌سازی انتخاب‌شده‌ها' : 'Clean Selected'}
                  </button>
                </div>
              </div>
              <div className="cpuz-grid">
                {CLEANER_TARGETS.map((c) => (
                  <label key={c.id} className="cpuz-card" style={{ display: 'flex', gap: 10, cursor: 'pointer' }}>
                    <input type="checkbox" checked={!!cleanSel[c.id]} onChange={(e) => setCleanSel((p) => ({ ...p, [c.id]: e.target.checked }))} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <strong style={{ fontSize: 12 }}>{fa ? c.title_fa : c.title_en}</strong>
                        <span className="badge info">{fmtBytes(cleanStats[c.id]?.size_bytes || 0)}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{c.desc_fa}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* ==================== 8. SNAPSHOTS & REVERT ==================== */}
          {tab === 'snapshots' && (
            <div>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <button
                  className="btn primary sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try { notify(await api.createRestorePoint('Horizon Optimizer v3 Point')); }
                    catch (e: any) { notify(String(e)); }
                    finally { setBusy(false); }
                  }}
                >
                  <ShieldCheck size={14} /> {fa ? 'ساخت Windows Restore Point' : 'Create Restore Point'}
                </button>
                <button className="btn sm" onClick={refreshSnapshots}><RefreshCw size={13} /></button>
              </div>
              {snapshots.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>
                  {fa ? 'هنوز اسنپ‌شاتی ثبت نشده؛ قبل از هر توییک یا تغییر سرویس، نسخه پشتیبان دقیق اینجا ذخیره می‌شود.' : 'No snapshots yet.'}
                </div>
              ) : snapshots.map((s) => (
                <div key={s.id} className="item-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <strong>{s.label}</strong> <span className="badge info">{s.category}</span>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{new Date(s.created_at).toLocaleString()}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn green sm"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try { notify(await api.restoreSnapshot(s.id)); }
                        catch (e: any) { notify(String(e)); }
                        finally { setBusy(false); }
                      }}
                    >
                      <RotateCcw size={12} /> {fa ? 'بازگردانی' : 'Restore'}
                    </button>
                    <button className="btn danger sm" onClick={async () => { await api.deleteSnapshot(s.id); await refreshSnapshots(); }}><Trash2 size={12} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Leftovers Scanner Modal */}
      {leftoverModal && (
        <div className="modal-bg" onClick={() => setLeftoverModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{fa ? `ردپاهای جامانده از ${leftoverModal.app.display_name} (${leftoverModal.items.length})` : `Leftovers for ${leftoverModal.app.display_name}`}</strong>
              <button className="btn sm" onClick={() => setLeftoverModal(null)}><X size={13} /></button>
            </div>
            <div style={{ padding: 14, overflowY: 'auto', flex: 1 }}>
              {leftoverModal.items.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#34d399', padding: 24 }}>{fa ? 'کاملاً تمیز! هیچ پوشه یا کلید رجیستری جامانده‌ای پیدا نشد.' : 'Clean! No leftovers found.'}</div>
              ) : leftoverModal.items.map((it) => (
                <label key={it.path} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 9px', borderRadius: 7, background: 'var(--bg)', marginBottom: 5, cursor: 'pointer', fontSize: 11.5 }}>
                  <input type="checkbox" checked={!!leftoverModal.sel[it.path]} onChange={(e) => setLeftoverModal((p) => p ? { ...p, sel: { ...p.sel, [it.path]: e.target.checked } } : null)} />
                  <span className={`badge ${it.kind === 'folder' ? 'info' : 'caution'}`}>{it.kind}</span>
                  <span dir="ltr" style={{ flex: 1, fontFamily: 'Consolas, monospace', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.path}</span>
                  {it.size_bytes > 0 && <span style={{ color: '#fbbf24' }}>{fmtBytes(it.size_bytes)}</span>}
                </label>
              ))}
            </div>
            {leftoverModal.items.length > 0 && (
              <div style={{ padding: '10px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  className="btn danger"
                  disabled={busy}
                  onClick={async () => {
                    const chosen = leftoverModal.items.filter((i) => leftoverModal.sel[i.path]);
                    if (!chosen.length) return;
                    setBusy(true);
                    try { notify(await api.deleteLeftovers(chosen)); setLeftoverModal(null); }
                    catch (e: any) { notify(String(e)); }
                    finally { setBusy(false); }
                  }}
                >
                  <Trash2 size={13} /> {fa ? 'پاک‌سازی ردپاهای انتخاب‌شده' : 'Delete Selected Leftovers'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Custom Theme Builder Modal (Synced JSON across Suite) */}
      {themeOpen && (
        <div className="modal-bg" onClick={() => setThemeOpen(false)}>
          <div className="modal" style={{ width: 'min(480px, 94vw)', padding: 16, gap: 10 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>🎨 {fa ? 'تم‌ساز سفارشی (همگام با PulsarPlayer)' : 'Custom Theme Builder'}</strong>
              <button className="btn sm" onClick={() => setThemeOpen(false)}><X size={13} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
              {Object.entries(THEME_PRESETS).map(([k, p]) => (
                <button key={k} className="btn sm" onClick={() => setTheme(p.t)}>{p.label}</button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11.5 }}>
              {(['bg', 'panel', 'accent', 'accent2', 'text'] as const).map((k) => (
                <label key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 8px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 7 }}>
                  <span>{k}</span>
                  <input type="color" value={theme[k]} onChange={(e) => setTheme((p) => ({ ...p, [k]: e.target.value }))} />
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="input" style={{ flex: 1, direction: 'ltr' }} placeholder="Paste Theme JSON..." value={themeJsonIn} onChange={(e) => setThemeJsonIn(e.target.value)} />
              <button className="btn sm primary" onClick={() => {
                try { setTheme({ ...theme, ...JSON.parse(themeJsonIn) }); setThemeJsonIn(''); notify('Theme imported!'); }
                catch { notify('Invalid JSON'); }
              }}>{fa ? 'اعمال' : 'Import'}</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
