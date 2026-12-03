import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity, Cpu, HardDrive, History, Languages, Layers, LayoutDashboard,
  PackageX, Palette, Power, RefreshCw, RotateCcw, Search, Server,
  ShieldAlert, ShieldCheck, Sliders, Trash2
} from 'lucide-react';
import { UI_TEXT, type Lang } from './data/i18n';
import { BLOATWARE_CATALOG, type AppRec } from './data/bloatware';
import { CLEANER_TARGETS, CURATED_SERVICES, TWEAKS_CATALOG, type RiskLevel } from './data/catalogs';
import {
  api, formatBytes, type CleanTargetInfo, type HardwareSnapshot, type InstalledApp,
  type InstalledAppx, type LeftoverItem, type SnapshotEntry, type StartupEntry, type WinServiceItem
} from './lib/api';

type TabId = 'dashboard' | 'debloat' | 'tweaks' | 'uninstaller' | 'startup' | 'services' | 'cleaner' | 'snapshots';

interface CustomTheme { bg: string; panel: string; accent: string; accent2: string; text: string; }

const THEME_PRESETS: Record<string, { label: string; t: CustomTheme }> = {
  minimalDark: { label: 'ساده تیره (پیش‌فرض)', t: { bg: '#0f1117', panel: '#161922', accent: '#3b82f6', accent2: '#10b981', text: '#eceff4' } },
  aimpGold: { label: 'AIMP طلایی', t: { bg: '#111319', panel: '#191c25', accent: '#eab308', accent2: '#10b981', text: '#eceff4' } },
  minimalLight: { label: 'ساده روشن', t: { bg: '#f3f4f6', panel: '#ffffff', accent: '#2563eb', accent2: '#059669', text: '#111827' } },
  emeraldStudio: { label: 'سبز استودیو', t: { bg: '#09110e', panel: '#111f1a', accent: '#10b981', accent2: '#38bdf8', text: '#ecfdf5' } },
  crimsonDark: { label: 'قرمز زرشکی', t: { bg: '#120a0d', panel: '#1e1116', accent: '#e11d48', accent2: '#f59e0b', text: '#fff1f2' } },
  slatePurple: { label: 'بنفش ملایم', t: { bg: '#0e0c18', panel: '#171426', accent: '#8b5cf6', accent2: '#06b6d4', text: '#f5f3ff' } }
};

function hexToRgb(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  const n = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixHex(h1: string, h2: string, w = 0.5): string {
  try {
    const [r1, g1, b1] = hexToRgb(h1);
    const [r2, g2, b2] = hexToRgb(h2);
    return '#' + [Math.round(r1 * (1 - w) + r2 * w), Math.round(g1 * (1 - w) + g2 * w), Math.round(b1 * (1 - w) + b2 * w)]
      .map(v => v.toString(16).padStart(2, '0')).join('');
  } catch { return '#2a3040'; }
}
function applyCustomTheme(t: CustomTheme) {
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

export default function App() {
  // Persistent Language & HUD Settings
  const [lang, setLang] = useState<Lang>(() => {
    try { return localStorage.getItem('horizon_v2_lang') === 'en' ? 'en' : 'fa'; } catch { return 'fa'; }
  });
  const [hudEnabled, setHudEnabled] = useState<boolean>(() => {
    try { return localStorage.getItem('horizon_v2_hud_on') !== '0'; } catch { return true; }
  });
  const [hudPosition, setHudPosition] = useState<'left' | 'right'>(() => {
    try { return localStorage.getItem('horizon_v2_hud_pos') === 'left' ? 'left' : 'right'; } catch { return 'right'; }
  });
  const [theme, setTheme] = useState<CustomTheme>(() => {
    try {
      const saved = localStorage.getItem('suite_custom_theme_v1');
      if (saved) return { ...THEME_PRESETS.minimalDark.t, ...JSON.parse(saved) };
    } catch {}
    return THEME_PRESETS.minimalDark.t;
  });

  const [tab, setTab] = useState<TabId>('dashboard');
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hw, setHw] = useState<HardwareSnapshot | null>(null);

  // Tweaks state
  const [tweakStatus, setTweakStatus] = useState<Record<string, boolean>>({});
  const [tweakCat, setTweakCat] = useState<'all' | 'privacy' | 'performance' | 'ui' | 'browsers' | 'network'>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Debloater state (Win11Debloat 2026)
  const [installedAppx, setInstalledAppx] = useState<InstalledAppx[]>([]);
  const [appxOnlyInstalled, setAppxOnlyInstalled] = useState(true);
  const [bloatGroup, setBloatGroup] = useState<'all' | 'microsoft' | 'thirdparty' | 'xbox' | 'oem'>('all');
  const [selectedBloat, setSelectedBloat] = useState<Record<string, boolean>>({});

  // Uninstaller, Startup, Services, Cleaner, Snapshots
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([]);
  const [leftoverModal, setLeftoverModal] = useState<{ app: InstalledApp; items: LeftoverItem[]; selected: Record<string, boolean>; } | null>(null);
  const [startupItems, setStartupItems] = useState<StartupEntry[]>([]);
  const [services, setServices] = useState<WinServiceItem[]>([]);
  const [servicesFilter, setServicesFilter] = useState<'curated' | 'all'>('curated');
  const [cleanStats, setCleanStats] = useState<Record<string, CleanTargetInfo>>({});
  const [cleanSelected, setCleanSelected] = useState<Record<string, boolean>>({
    user_temp: true, win_temp: true, win_update_cache: true, shader_cache: true, crash_dumps: true, browser_cache: true, apps_cache: true
  });
  const [snapshots, setSnapshots] = useState<SnapshotEntry[]>([]);
  const [search, setSearch] = useState('');
  const [themeOpen, setThemeOpen] = useState(false);
  const [themeJsonInput, setThemeJsonInput] = useState('');

  const t = UI_TEXT[lang];
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  };

  useEffect(() => { try { localStorage.setItem('horizon_v2_lang', lang); } catch {} }, [lang]);
  useEffect(() => { try { localStorage.setItem('horizon_v2_hud_on', hudEnabled ? '1' : '0'); } catch {} }, [hudEnabled]);
  useEffect(() => { try { localStorage.setItem('horizon_v2_hud_pos', hudPosition); } catch {} }, [hudPosition]);
  useEffect(() => {
    applyCustomTheme(theme);
    try { localStorage.setItem('suite_custom_theme_v1', JSON.stringify(theme)); } catch {}
  }, [theme]);

  useEffect(() => {
    let tick = 0;
    const poll = async () => {
      try { setHw(await api.getTelemetry(tick % 2 === 0)); tick++; } catch {}
    };
    poll();
    const id = setInterval(poll, 2500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setSearch('');
    if (tab === 'tweaks') refreshTweaks();
    else if (tab === 'debloat') refreshAppx();
    else if (tab === 'uninstaller') refreshApps();
    else if (tab === 'startup') refreshStartup();
    else if (tab === 'services') refreshServices();
    else if (tab === 'cleaner') refreshCleaner();
    else if (tab === 'snapshots') refreshSnapshots();
  }, [tab]);

  const refreshTweaks = async () => {
    try {
      const reqs = TWEAKS_CATALOG.map((tw) => ({ id: tw.id, actions: tw.actions, services: tw.services }));
      setTweakStatus(await api.checkTweaks(reqs));
    } catch {}
  };
  const refreshAppx = async () => { setBusy(true); try { setInstalledAppx(await api.listAppx()); } catch {} finally { setBusy(false); } };
  const refreshApps = async () => { setBusy(true); try { setInstalledApps(await api.listInstalledApps()); } catch {} finally { setBusy(false); } };
  const refreshStartup = async () => { setBusy(true); try { setStartupItems(await api.listStartup()); } catch {} finally { setBusy(false); } };
  const refreshServices = async () => { setBusy(true); try { setServices(await api.listServices()); } catch {} finally { setBusy(false); } };
  const refreshCleaner = async () => {
    setBusy(true);
    try {
      const list = await api.scanCleaner(CLEANER_TARGETS.map((c) => c.id));
      const map: Record<string, CleanTargetInfo> = {};
      list.forEach((item) => (map[item.id] = item));
      setCleanStats(map);
    } catch {} finally { setBusy(false); }
  };
  const refreshSnapshots = async () => { try { setSnapshots(await api.listSnapshots()); } catch {} };

  const isAppxInstalled = (appIds: string[]) =>
    installedAppx.some((p) => appIds.some((id) => p.name.toLowerCase().includes(id.toLowerCase())));

  const renderRiskBadge = (risk: RiskLevel | AppRec) => {
    const label = risk === 'safe' ? t.riskSafe : risk === 'unsafe' ? t.riskUnsafe : t.riskCaution;
    return <span className={`badge ${risk}`}>{label}</span>;
  };

  const filteredTweaks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TWEAKS_CATALOG.filter((tw) => {
      if (tweakCat !== 'all' && tw.category !== tweakCat) return false;
      if (!q) return true;
      return tw.title_en.toLowerCase().includes(q) || tw.title_fa.includes(q) || tw.desc_en.toLowerCase().includes(q) || tw.desc_fa.includes(q);
    });
  }, [search, tweakCat]);

  const filteredBloat = useMemo(() => {
    const q = search.trim().toLowerCase();
    return BLOATWARE_CATALOG.filter((b) => {
      if (bloatGroup !== 'all' && b.group !== bloatGroup) return false;
      if (appxOnlyInstalled && !isAppxInstalled(b.appIds)) return false;
      if (!q) return true;
      return b.name.toLowerCase().includes(q) || b.desc.toLowerCase().includes(q) || b.id.toLowerCase().includes(q);
    });
  }, [search, appxOnlyInstalled, bloatGroup, installedAppx]);

  const selectedBloatCount = useMemo(() => Object.values(selectedBloat).filter(Boolean).length, [selectedBloat]);

  const selectBloatPreset = (preset: 'safe' | 'xbox' | 'oem' | 'clear') => {
    if (preset === 'clear') { setSelectedBloat({}); return; }
    const next: Record<string, boolean> = {};
    BLOATWARE_CATALOG.forEach((b) => {
      const match = preset === 'safe' ? b.selectedByDefault : preset === 'xbox' ? b.group === 'xbox' && b.rec !== 'unsafe' : b.group === 'oem';
      if (match && (!appxOnlyInstalled || isAppxInstalled(b.appIds))) next[b.id] = true;
    });
    setSelectedBloat(next);
  };

  const handleRemoveSelectedBloat = async () => {
    const targets = BLOATWARE_CATALOG.filter((b) => selectedBloat[b.id]);
    if (!targets.length) return;
    setBusy(true);
    try {
      for (const app of targets) {
        await api.removeAppx(app.appIds, app.method);
      }
      setSelectedBloat({});
      await refreshAppx();
      notify(lang === 'fa' ? `حذف ${targets.length} برنامه انجام شد!` : `Removed ${targets.length} selected app(s)!`);
    } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
  };

  const curatedMap = useMemo(() => {
    const m = new Map<string, (typeof CURATED_SERVICES)[number]>();
    CURATED_SERVICES.forEach((s) => m.set(s.name.toLowerCase(), s));
    return m;
  }, []);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      const info = curatedMap.get(s.name.toLowerCase());
      if (servicesFilter === 'curated' && !info) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.display_name.toLowerCase().includes(q) || (info?.title_fa.includes(q) ?? false);
    });
  }, [services, servicesFilter, search, curatedMap]);

  const totalCleanableBytes = useMemo(() => {
    return CLEANER_TARGETS.reduce((acc, c) => acc + (cleanSelected[c.id] ? (cleanStats[c.id]?.size_bytes || 0) : 0), 0);
  }, [cleanSelected, cleanStats]);

  const handleApplySafePreset = async () => {
    setBusy(true);
    try {
      const safeTweaks = TWEAKS_CATALOG.filter((tw) => tw.risk === 'safe');
      for (const tw of safeTweaks) {
        await api.applyTweak(tw.title_en, tw.actions, tw.services, tw.invoke_script);
      }
      await refreshTweaks();
      notify(lang === 'fa' ? `${safeTweaks.length} بهینه‌سازی امن با اسنپ‌شات خودکار اعمال شدند.` : `Applied ${safeTweaks.length} safe tweaks with automatic snapshots.`);
    } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
  };

  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: t.navDashboard, icon: <LayoutDashboard size={15} /> },
    { id: 'debloat', label: t.navDebloat, icon: <PackageX size={15} /> },
    { id: 'tweaks', label: t.navTweaks, icon: <Sliders size={15} /> },
    { id: 'uninstaller', label: t.navUninstaller, icon: <Trash2 size={15} /> },
    { id: 'startup', label: t.navStartup, icon: <Power size={15} /> },
    { id: 'services', label: t.navServices, icon: <Server size={15} /> },
    { id: 'cleaner', label: t.navCleaner, icon: <HardDrive size={15} /> },
    { id: 'snapshots', label: t.navSnapshots, icon: <History size={15} /> }
  ];

  return (
    <div className="app-shell" dir={dir}>
      {hudEnabled && hw && (
        <div className={`mini-hud pos-${hudPosition}`}>
          <span className="mini-hud-metric" style={{ color: 'var(--accent)' }}>
            <Cpu size={13} /> CPU {hw.cpu_usage.toFixed(0)}%
            {hw.cpu_temp !== null && <span className="mini-hud-temp">• {hw.cpu_temp.toFixed(0)}°C</span>}
          </span>
          <span className="mini-hud-sep" />
          <span className="mini-hud-metric">
            <Activity size={13} /> GPU {hw.gpu_usage !== null ? `${hw.gpu_usage.toFixed(0)}%` : 'N/A'}
            {hw.gpu_temp !== null && <span className="mini-hud-temp">• {hw.gpu_temp.toFixed(0)}°C</span>}
          </span>
          <span className="mini-hud-sep" />
          <span className="mini-hud-metric" style={{ color: 'var(--accent2)' }}>RAM {hw.ram_percent.toFixed(0)}%</span>
        </div>
      )}

      <aside className="sidebar">
        <div className="brand-box">
          <div className="brand-mark">H</div>
          <div>
            <div className="brand-title">{t.appTitle}</div>
            <div className="brand-sub">{t.appSub}</div>
          </div>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => (
            <button key={item.id} className={`nav-btn ${tab === item.id ? 'active' : ''}`} onClick={() => setTab(item.id)}>
              {item.icon}<span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button className="btn sm" onClick={() => setThemeOpen(true)}>
            <Palette size={13} /> {lang === 'fa' ? 'تنظیمات تم سفارشی' : 'Custom Theme'}
          </button>
          <button className="btn sm" onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}>
            <Languages size={13} /> {lang === 'fa' ? 'English (LTR)' : 'فارسی (RTL)'}
          </button>
          <div style={{ fontSize: 10.5, color: 'var(--muted)', textAlign: 'center' }}>
            v2.0 • {hw ? (hw.is_win11 ? 'Windows 11' : 'Windows 10') : 'Windows'}
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 15 }}>{navItems.find((n) => n.id === tab)?.label}</strong>
            {hw?.is_admin && <span className="badge safe"><ShieldCheck size={12} /> {t.adminOk}</span>}
          </div>
        </header>

        <div className="content-scroll">
          {hw && !hw.is_admin && (
            <div className="admin-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldAlert size={17} color="#f59e0b" />
                <span>{t.adminWarning}</span>
              </div>
              <button className="btn primary sm" onClick={() => api.relaunchAsAdmin()}>{t.relaunchAdmin}</button>
            </div>
          )}

          {/* ==================== DASHBOARD ==================== */}
          {tab === 'dashboard' && (
            <div>
              <div className="card">
                <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>
                  {lang === 'fa' ? 'Horizon Optimizer v2 — مبتنی بر WinUtil و Win11Debloat' : 'Horizon Optimizer v2 — WinUtil + Win11Debloat Engine'}
                </h2>
                <p style={{ margin: 0, color: 'var(--muted)', fontSize: 12.5, lineHeight: 1.7 }}>
                  {lang === 'fa'
                    ? 'تمامی تغییرات رجیستری، سرویس‌ها و استارتاپ پیش از اجرا به‌صورت خودکار اسنپ‌شات می‌شوند تا هر زمان خواستید با یک کلیک به حالت اول ویندوز برگردید.'
                    : 'All registry, service, and startup modifications are snapshotted automatically before applying so you can revert safely at any time.'}
                </p>
                <div style={{ display: 'flex', gap: 8, marginTop: 13, flexWrap: 'wrap' }}>
                  <button className="btn primary" disabled={busy} onClick={async () => {
                    setBusy(true);
                    try { notify(await api.createRestorePoint('Horizon Optimizer v2 Safe Point')); }
                    catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                  }}>
                    <ShieldCheck size={14} /> {t.createRestorePoint}
                  </button>
                  <button className="btn accent2" onClick={() => setTab('debloat')}>
                    <PackageX size={14} /> {t.navDebloat} ({BLOATWARE_CATALOG.length})
                  </button>
                  <button className="btn" onClick={() => setTab('tweaks')}>
                    <Sliders size={14} /> {t.navTweaks} ({TWEAKS_CATALOG.length})
                  </button>
                  <button className="btn" disabled={busy} onClick={() => api.restartExplorer().then(notify)}>
                    <RefreshCw size={14} /> {t.restartExplorer}
                  </button>
                </div>
              </div>

              <div className="grid-4" style={{ marginBottom: 11 }}>
                <div className="card" style={{ marginBottom: 0 }}>
                  <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>CPU</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--accent)', marginTop: 4 }}>{hw ? `${hw.cpu_usage.toFixed(1)}%` : '--'}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{hw?.cpu_temp != null ? `${hw.cpu_temp}°C` : 'Temp N/A'}</div>
                </div>
                <div className="card" style={{ marginBottom: 0 }}>
                  <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>GPU</div>
                  <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{hw?.gpu_usage != null ? `${hw.gpu_usage.toFixed(0)}%` : 'N/A'}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{hw?.gpu_temp != null ? `${hw.gpu_temp}°C` : (hw?.gpu_name || 'Standard GPU')}</div>
                </div>
                <div className="card" style={{ marginBottom: 0 }}>
                  <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>RAM</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--accent2)', marginTop: 4 }}>{hw ? `${hw.ram_percent.toFixed(0)}%` : '--'}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{hw ? `${hw.ram_used_gb} / ${hw.ram_total_gb} GB` : '--'}</div>
                </div>
                <div className="card" style={{ marginBottom: 0 }}>
                  <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>OS</div>
                  <div style={{ fontSize: 16, fontWeight: 800, marginTop: 8 }}>{hw ? (hw.is_win11 ? 'Windows 11' : 'Windows 10') : 'Windows'}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>{hw?.os_build || ''}</div>
                </div>
              </div>

              <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 13 }}>{t.hudSettings}</strong>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>
                    {lang === 'fa' ? 'نمایشگر کوچک CPU، GPU و دما در گوشهٔ بالا چپ یا راست (ذخیرهٔ دائمی).' : 'Compact top-corner CPU/GPU/Temp HUD (persisted).'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 7 }}>
                  <button className={`btn sm ${hudEnabled ? 'safe' : ''}`} onClick={() => setHudEnabled(!hudEnabled)}>{t.hudToggle}: {hudEnabled ? 'ON' : 'OFF'}</button>
                  <button className={`btn sm ${hudPosition === 'left' ? 'primary' : ''}`} onClick={() => setHudPosition('left')}>{t.hudPosLeft}</button>
                  <button className={`btn sm ${hudPosition === 'right' ? 'primary' : ''}`} onClick={() => setHudPosition('right')}>{t.hudPosRight}</button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== DEBLOATER (WIN11DEBLOAT 2026) ==================== */}
          {tab === 'debloat' && (
            <div>
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input className="input" style={{ flex: 1, minWidth: 190 }} placeholder={t.searchPlaceholder} value={search} onChange={(e) => setSearch(e.target.value)} />
                  <button className={`btn sm ${appxOnlyInstalled ? 'primary' : ''}`} onClick={() => setAppxOnlyInstalled(!appxOnlyInstalled)}>{t.onlyInstalled}</button>
                  <button className="btn sm" onClick={refreshAppx} disabled={busy}><RefreshCw size={13} /> {t.refresh}</button>
                  {selectedBloatCount > 0 && (
                    <button className="btn danger sm" disabled={busy} onClick={handleRemoveSelectedBloat}>
                      <Trash2 size={13} /> {t.removeSelected} ({selectedBloatCount})
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {(['all', 'microsoft', 'thirdparty', 'xbox', 'oem'] as const).map((g) => (
                    <button key={g} className={`btn sm ${bloatGroup === g ? 'primary' : ''}`} onClick={() => setBloatGroup(g)}>{g.toUpperCase()}</button>
                  ))}
                  <span style={{ color: 'var(--muted)', fontSize: 11, marginInlineStart: 'auto' }}>Presets:</span>
                  <button className="btn sm safe" onClick={() => selectBloatPreset('safe')}>Safe Defaults</button>
                  <button className="btn sm caution" onClick={() => selectBloatPreset('xbox')}>Xbox</button>
                  <button className="btn sm caution" onClick={() => selectBloatPreset('oem')}>OEM</button>
                  {selectedBloatCount > 0 && <button className="btn sm" onClick={() => selectBloatPreset('clear')}>Clear</button>}
                </div>
              </div>

              <div className="grid-2">
                {filteredBloat.map((app) => {
                  const inst = isAppxInstalled(app.appIds);
                  return (
                    <div key={app.id} className="card" style={{ marginBottom: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={!!selectedBloat[app.id]}
                            onChange={(e) => setSelectedBloat((p) => ({ ...p, [app.id]: e.target.checked }))}
                            style={{ marginTop: 3, accentColor: 'var(--accent)' }}
                          />
                          <div>
                            <div style={{ fontWeight: 800, fontSize: 13 }}>{app.name}</div>
                            <div style={{ fontSize: 10.5, color: 'var(--muted)', fontFamily: 'Consolas, monospace', direction: 'ltr', textAlign: 'left' }}>{app.id}</div>
                          </div>
                        </label>
                        <div style={{ display: 'flex', gap: 5 }}>
                          {renderRiskBadge(app.rec)}
                          <span className={`badge ${inst ? 'info' : 'safe'}`}>{inst ? t.installed : t.notInstalled}</span>
                        </div>
                      </div>
                      <p style={{ fontSize: 11.5, color: 'var(--muted)', margin: '8px 0 10px', lineHeight: 1.55 }}>{app.desc}</p>
                      <div style={{ display: 'flex', gap: 7 }}>
                        <button
                          className="btn danger sm"
                          disabled={busy || !inst}
                          onClick={async () => {
                            setBusy(true);
                            try { notify(await api.removeAppx(app.appIds, app.method)); await refreshAppx(); }
                            catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                          }}
                        >
                          <Trash2 size={12} /> {t.remove} ({app.method})
                        </button>
                        {app.wingetReinstall && (
                          <button
                            className="btn sm"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try { notify(await api.reinstallAppx(app.wingetReinstall!)); await refreshAppx(); }
                              catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                            }}
                          >
                            <RotateCcw size={12} /> {t.reinstall}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TWEAKS (WINUTIL) ==================== */}
          {tab === 'tweaks' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="input" style={{ flex: 1, minWidth: 190 }} placeholder={t.searchPlaceholder} value={search} onChange={(e) => setSearch(e.target.value)} />
                {(['all', 'privacy', 'performance', 'ui', 'browsers', 'network'] as const).map((cat) => (
                  <button key={cat} className={`btn sm ${tweakCat === cat ? 'primary' : ''}`} onClick={() => setTweakCat(cat)}>{cat.toUpperCase()}</button>
                ))}
                <button className="btn accent2 sm" disabled={busy} onClick={handleApplySafePreset}>
                  <ShieldCheck size={13} /> {t.applySafePreset}
                </button>
                <button className="btn sm" disabled={busy} onClick={() => api.restartExplorer().then(notify)}>
                  <RefreshCw size={13} /> {t.restartExplorer}
                </button>
              </div>

              <div className="grid-2">
                {filteredTweaks.map((tw) => {
                  const isApplied = !!tweakStatus[tw.id];
                  const isExp = !!expandedIds[tw.id];
                  return (
                    <div key={tw.id} className="card" style={{ marginBottom: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div style={{ fontWeight: 800, fontSize: 13 }}>{lang === 'fa' ? tw.title_fa : tw.title_en}</div>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <span className="badge info">{tw.os}</span>
                          {renderRiskBadge(tw.risk)}
                        </div>
                      </div>
                      <p style={{ fontSize: 11.5, color: 'var(--muted)', margin: '7px 0', lineHeight: 1.6 }}>
                        {lang === 'fa' ? tw.desc_fa : tw.desc_en}
                      </p>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 9, gap: 8 }}>
                        <button className="btn sm" onClick={() => setExpandedIds((p) => ({ ...p, [tw.id]: !p[tw.id] }))}>
                          <Layers size={12} /> {t.details}
                        </button>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span className={`badge ${isApplied ? 'safe' : 'info'}`}>{isApplied ? t.applied : t.defaultState}</span>
                          {!isApplied ? (
                            <button className="btn primary sm" disabled={busy} onClick={async () => {
                              setBusy(true);
                              try { notify(await api.applyTweak(tw.title_en, tw.actions, tw.services, tw.invoke_script)); await refreshTweaks(); }
                              catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                            }}>{t.apply}</button>
                          ) : (
                            <button className="btn sm" disabled={busy} onClick={async () => {
                              setBusy(true);
                              try { notify(await api.revertTweak(tw.title_en, tw.actions, tw.services, tw.undo_script)); await refreshTweaks(); }
                              catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                            }}><RotateCcw size={12} /> {t.revert}</button>
                          )}
                        </div>
                      </div>
                      {isExp && (
                        <div className="tech-box">
                          {tw.actions.map((a, idx) => (
                            <code key={idx} className="tech-code">{a.path} \ {a.name} = {a.apply_value} ({a.value_type})</code>
                          ))}
                          {tw.services.map((s, idx) => (
                            <code key={`s-${idx}`} className="tech-code">Service: {s.name} -&gt; {s.apply_type} (Default: {s.original_type})</code>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== DEEP UNINSTALLER ==================== */}
          {tab === 'uninstaller' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
                <Search size={15} color="var(--muted)" />
                <input className="input" style={{ flex: 1 }} placeholder={t.searchPlaceholder} value={search} onChange={(e) => setSearch(e.target.value)} />
                <button className="btn sm" onClick={refreshApps} disabled={busy}><RefreshCw size={13} /> {t.refresh}</button>
              </div>
              {installedApps
                .filter((a) => !search.trim() ? true : a.display_name.toLowerCase().includes(search.toLowerCase()) || a.publisher.toLowerCase().includes(search.toLowerCase()))
                .map((app, i) => (
                  <div key={`${app.display_name}-${i}`} className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{app.display_name}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {app.publisher || 'Unknown'} • v{app.version || '-'} {app.estimated_size_kb > 0 ? `• ${formatBytes(app.estimated_size_kb * 1024)}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 7, flexShrink: 0 }}>
                      <button className="btn sm" disabled={busy} onClick={async () => {
                        setBusy(true);
                        try {
                          const items = await api.scanLeftovers(app.display_name, app.publisher, app.install_location);
                          const sel: Record<string, boolean> = {};
                          items.forEach((it) => (sel[it.path] = it.confidence === 'high'));
                          setLeftoverModal({ app, items, selected: sel });
                        } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                      }}><Search size={12} /> {t.scanLeftovers}</button>
                      <button className="btn sm danger" disabled={busy} onClick={async () => {
                        setBusy(true);
                        try {
                          notify(await api.runUninstaller(app.uninstall_string || app.quiet_uninstall_string));
                          const items = await api.scanLeftovers(app.display_name, app.publisher, app.install_location);
                          const sel: Record<string, boolean> = {};
                          items.forEach((it) => (sel[it.path] = it.confidence === 'high'));
                          if (items.length > 0) setLeftoverModal({ app, items, selected: sel });
                          await refreshApps();
                        } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                      }}><Trash2 size={12} /> {t.uninstall}</button>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {/* ==================== 4-SOURCE STARTUP MANAGER ==================== */}
          {tab === 'startup' && (
            <div>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{startupItems.length} startup item(s) (Registry HKCU/HKLM/WOW6432 + Folders + Task Scheduler)</span>
                <button className="btn sm" onClick={refreshStartup} disabled={busy}><RefreshCw size={13} /> {t.refresh}</button>
              </div>
              {startupItems.map((item) => (
                <div key={item.id} className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <strong>{item.name}</strong>
                      <span className="badge info">{item.location}</span>
                      <span className={`badge ${item.enabled ? 'safe' : 'caution'}`}>{item.enabled ? 'Enabled' : 'Disabled'}</span>
                    </div>
                    <code className="tech-code">{item.command || item.reg_path}</code>
                  </div>
                  <div style={{ display: 'flex', gap: 7 }}>
                    {item.location !== 'Folder' && (
                      <button className={`btn sm ${item.enabled ? 'caution' : 'safe'}`} disabled={busy} onClick={async () => {
                        setBusy(true);
                        try { notify(await api.toggleStartup(item.location, item.name, !item.enabled, item.task_path)); await refreshStartup(); }
                        catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                      }}>{item.enabled ? 'Disable' : 'Enable'}</button>
                    )}
                    <button className="btn sm danger" disabled={busy} onClick={async () => {
                      setBusy(true);
                      try { notify(await api.deleteStartup(item.location, item.reg_path, item.name, item.command)); await refreshStartup(); }
                      catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                    }}><Trash2 size={12} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ==================== WINDOWS SERVICES ==================== */}
          {tab === 'services' && (
            <div>
              <div className="card" style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="input" style={{ flex: 1, minWidth: 190 }} placeholder={t.searchPlaceholder} value={search} onChange={(e) => setSearch(e.target.value)} />
                <button className={`btn sm ${servicesFilter === 'curated' ? 'primary' : ''}`} onClick={() => setServicesFilter('curated')}>{t.onlyCurated}</button>
                <button className={`btn sm ${servicesFilter === 'all' ? 'primary' : ''}`} onClick={() => setServicesFilter('all')}>{t.allServices} ({services.length})</button>
              </div>
              {filteredServices.slice(0, 160).map((svc) => {
                const info = curatedMap.get(svc.name.toLowerCase());
                return (
                  <div key={svc.name} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <strong>{info ? (lang === 'fa' ? info.title_fa : info.title_en) : svc.display_name}</strong>
                          <span className="badge info">{svc.name}</span>
                          {info && renderRiskBadge(info.risk)}
                          <span className={`badge ${svc.status === 'Running' ? 'safe' : 'caution'}`}>{svc.status} • {svc.start_type}</span>
                        </div>
                        {info && <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 5 }}>{lang === 'fa' ? info.desc_fa : info.desc_en}</div>}
                      </div>
                      <div style={{ display: 'flex', gap: 5 }}>
                        {(['Automatic', 'Manual', 'Disabled'] as const).map((mode) => (
                          <button key={mode} className={`btn sm ${svc.start_type === mode ? 'primary' : ''}`} disabled={busy || svc.start_type === mode} onClick={async () => {
                            setBusy(true);
                            try { notify(await api.setServiceMode(svc.name, svc.start_type, mode, mode === 'Disabled')); await refreshServices(); }
                            catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                          }}>{mode}</button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ==================== DEEP CLEANER ==================== */}
          {tab === 'cleaner' && (
            <div>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 15, color: 'var(--accent)' }}>{formatBytes(totalCleanableBytes)}</strong>{' '}
                  <span style={{ color: 'var(--muted)', fontSize: 12 }}>{lang === 'fa' ? 'فضای قابل آزادسازی' : 'reclaimable space'}</span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn sm" disabled={busy} onClick={refreshCleaner}><RefreshCw size={13} /> {t.scanNow}</button>
                  <button className="btn primary sm" disabled={busy} onClick={async () => {
                    const ids = Object.keys(cleanSelected).filter((k) => cleanSelected[k]);
                    if (!ids.length) return;
                    setBusy(true);
                    try {
                      const res = await api.runCleaner(ids);
                      notify(lang === 'fa' ? `پاک‌سازی انجام شد: ${formatBytes(res.freed_bytes)} (${res.deleted_files} فایل)` : `Cleaned ${formatBytes(res.freed_bytes)} (${res.deleted_files} files)`);
                      await refreshCleaner();
                    } catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                  }}><Trash2 size={13} /> {t.cleanSelected}</button>
                </div>
              </div>
              <div className="grid-2">
                {CLEANER_TARGETS.map((c) => (
                  <label key={c.id} className="card" style={{ marginBottom: 0, display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                    <input type="checkbox" checked={!!cleanSelected[c.id]} onChange={(e) => setCleanSelected((p) => ({ ...p, [c.id]: e.target.checked }))} style={{ marginTop: 3, accentColor: 'var(--accent)' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 12.5 }}>{lang === 'fa' ? c.title_fa : c.title_en}</strong>
                        <span className="badge info">{formatBytes(cleanStats[c.id]?.size_bytes || 0)}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 5 }}>{lang === 'fa' ? c.desc_fa : c.desc_en}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* ==================== SNAPSHOTS & REVERT ==================== */}
          {tab === 'snapshots' && (
            <div>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn primary sm" disabled={busy} onClick={async () => {
                    setBusy(true);
                    try { notify(await api.createRestorePoint('Horizon Optimizer v2 Manual Point')); }
                    catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                  }}><ShieldCheck size={14} /> {t.createRestorePoint}</button>
                  {snapshots.length > 0 && (
                    <button className="btn safe sm" disabled={busy} onClick={async () => {
                      setBusy(true);
                      try { notify(await api.restoreAllSnapshots()); }
                      catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                    }}><RotateCcw size={14} /> {t.restoreAll}</button>
                  )}
                </div>
                <button className="btn sm" onClick={refreshSnapshots}><RefreshCw size={13} /> {t.refresh}</button>
              </div>
              {snapshots.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 34 }}>{t.noSnapshots}</div>
              ) : (
                snapshots.map((snap) => (
                  <div key={snap.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <strong>{snap.label}</strong>
                        <span className="badge info">{snap.category}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                        {new Date(snap.created_at).toLocaleString()} • {snap.registry_items.length} registry / {snap.service_items.length} service
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 7 }}>
                      <button className="btn safe sm" disabled={busy} onClick={async () => {
                        setBusy(true);
                        try { notify(await api.restoreSnapshot(snap.id)); }
                        catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                      }}><RotateCcw size={12} /> {t.restoreSnapshot}</button>
                      <button className="btn danger sm" onClick={async () => { await api.deleteSnapshot(snap.id); await refreshSnapshots(); }}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </main>

      {/* Leftovers Modal */}
      {leftoverModal && (
        <div className="modal-backdrop" onClick={() => setLeftoverModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{leftoverModal.app.display_name} ({leftoverModal.items.length})</strong>
              <button className="btn sm" onClick={() => setLeftoverModal(null)}>{t.close}</button>
            </div>
            <div style={{ padding: 14, overflowY: 'auto', flex: 1 }}>
              {leftoverModal.items.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--accent2)', padding: 24 }}>
                  {lang === 'fa' ? 'هیچ ردپای اضافه‌ای پیدا نشد!' : 'No leftovers found!'}
                </div>
              ) : (
                leftoverModal.items.map((it) => (
                  <label key={it.path} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '7px 10px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', marginBottom: 6, cursor: 'pointer' }}>
                    <input type="checkbox" checked={!!leftoverModal.selected[it.path]} onChange={(e) => setLeftoverModal((p) => p ? { ...p, selected: { ...p.selected, [it.path]: e.target.checked } } : null)} />
                    <span className={`badge ${it.kind === 'folder' ? 'info' : 'caution'}`}>{it.kind}</span>
                    <span style={{ flex: 1, fontFamily: 'Consolas, monospace', fontSize: 11, direction: 'ltr', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.path}</span>
                    {it.size_bytes > 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{formatBytes(it.size_bytes)}</span>}
                  </label>
                ))
              )}
            </div>
            {leftoverModal.items.length > 0 && (
              <div style={{ padding: '11px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end' }}>
                <button className="btn danger" disabled={busy} onClick={async () => {
                  const chosen = leftoverModal.items.filter((i) => leftoverModal.selected[i.path]);
                  if (!chosen.length) return;
                  setBusy(true);
                  try { notify(await api.deleteLeftovers(chosen)); setLeftoverModal(null); }
                  catch (e: any) { notify(String(e)); } finally { setBusy(false); }
                }}><Trash2 size={13} /> {t.deleteSelectedLeftovers}</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Custom Theme Builder Modal */}
      {themeOpen && (
        <div className="modal-backdrop" onClick={() => setThemeOpen(false)}>
          <div className="modal-box" style={{ width: 'min(490px, 95vw)', padding: 16, gap: 10 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ color: 'var(--accent)' }}>🎨 {lang === 'fa' ? 'تم‌ساز سفارشی (همگام با کل ابزارها)' : 'Custom Theme Builder'}</strong>
              <button className="btn sm" onClick={() => setThemeOpen(false)}>✕</button>
            </div>
            <div className="theme-presets">
              {Object.entries(THEME_PRESETS).map(([k, p]) => (
                <button key={k} className="btn sm" onClick={() => setTheme(p.t)}>{p.label}</button>
              ))}
            </div>
            <div className="theme-color-grid">
              <label className="theme-color-row"><span>{lang === 'fa' ? 'پس‌زمینه' : 'Background'}</span><input type="color" value={theme.bg} onChange={(e) => setTheme({ ...theme, bg: e.target.value })} /></label>
              <label className="theme-color-row"><span>{lang === 'fa' ? 'پنل‌ها' : 'Panels'}</span><input type="color" value={theme.panel} onChange={(e) => setTheme({ ...theme, panel: e.target.value })} /></label>
              <label className="theme-color-row"><span>{lang === 'fa' ? 'رنگ اصلی' : 'Accent'}</span><input type="color" value={theme.accent} onChange={(e) => setTheme({ ...theme, accent: e.target.value })} /></label>
              <label className="theme-color-row"><span>{lang === 'fa' ? 'رنگ دوم' : 'Accent 2'}</span><input type="color" value={theme.accent2} onChange={(e) => setTheme({ ...theme, accent2: e.target.value })} /></label>
              <label className="theme-color-row" style={{ gridColumn: '1 / -1' }}><span>{lang === 'fa' ? 'رنگ متن' : 'Text'}</span><input type="color" value={theme.text} onChange={(e) => setTheme({ ...theme, text: e.target.value })} /></label>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="input" style={{ flex: 1, direction: 'ltr' }} placeholder="Paste Theme JSON..." value={themeJsonInput} onChange={(e) => setThemeJsonInput(e.target.value)} />
              <button className="btn sm primary" onClick={() => {
                try { setTheme({ ...theme, ...JSON.parse(themeJsonInput) }); setThemeJsonInput(''); notify(lang === 'fa' ? 'تم اعمال شد' : 'Theme imported'); }
                catch { notify(lang === 'fa' ? 'کد JSON نامعتبر است' : 'Invalid JSON'); }
              }}>{lang === 'fa' ? 'اعمال' : 'Import'}</button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button className="btn sm" onClick={() => setTheme(THEME_PRESETS.minimalDark.t)}>{lang === 'fa' ? 'بازگشت به ساده' : 'Reset'}</button>
              <button className="btn sm accent2" onClick={() => { navigator.clipboard.writeText(JSON.stringify(theme)).catch(() => {}); notify(lang === 'fa' ? 'کد JSON تم کپی شد!' : 'Theme JSON copied!'); }}>
                📋 {lang === 'fa' ? 'کپی کد تم' : 'Copy JSON'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
