export type RiskLevel = 'safe' | 'caution' | 'advanced';

export interface RegistryActionDef {
  path: string;
  name: string;
  value_type: 'DWord' | 'String';
  apply_value: string;
  revert_value: string | null;
}

export interface HardwareProfile {
  cpu_name: string;
  cpu_cores: number;
  cpu_threads: number;
  cpu_max_mhz: number;
  gpu_name: string;
  gpu_vram_gb: number;
  gpu_driver: string;
  ram_total_gb: number;
  ram_speed_mhz: number;
  ram_slots: string;
  motherboard: string;
  bios_version: string;
  storage_summary: string;
  has_ssd: boolean;
  has_hdd: boolean;
  is_laptop: boolean;
  os_name: string;
  os_build: string;
  is_win11: boolean;
  is_admin: boolean;
  tier: string;
}

export interface TweakDef {
  id: string;
  category: 'privacy' | 'performance' | 'ui' | 'updates';
  risk: RiskLevel;
  os: 'Win 10 & 11' | 'Win 11';
  perfSensitive?: boolean;
  desktopOnly?: boolean;
  title_en: string;
  title_fa: string;
  what_en: string;
  what_fa: string;
  /** Only populated when a tweak genuinely carries a long-term side effect */
  longTerm_en?: string;
  longTerm_fa?: string;
  msReality_en: string;
  msReality_fa: string;
  actions: RegistryActionDef[];
}

export interface ServiceDef {
  name: string;
  risk: RiskLevel;
  recommended: 'Manual' | 'Disabled';
  ssdRelated?: boolean;
  title_en: string;
  title_fa: string;
  what_en: string;
  what_fa: string;
  longTerm_en?: string;
  longTerm_fa?: string;
  msReality_en: string;
  msReality_fa: string;
}

export interface BloatDef {
  id: string;
  pattern: string;
  risk: RiskLevel;
  name_en: string;
  name_fa: string;
  what_en: string;
  what_fa: string;
  longTerm_en?: string;
  longTerm_fa?: string;
}

export interface EssentialDef {
  id: string;
  wingetId: string;
  name: string;
  category: 'Gaming & DirectX' | 'Runtimes' | 'Utilities';
  desc_en: string;
  desc_fa: string;
  officialUrl: string;
}

export function evaluateHardwareVerdict(
  hw: HardwareProfile | null,
  item: { perfSensitive?: boolean; desktopOnly?: boolean; ssdRelated?: boolean; risk: RiskLevel },
  fa: boolean
): { tone: 'good' | 'neutral' | 'warn'; text: string } {
  if (!hw) {
    return {
      tone: 'neutral',
      text: fa ? 'در حال خواندن مشخصات سخت‌افزار سیستم...' : 'Detecting your hardware profile...'
    };
  }
  if (item.desktopOnly && hw.is_laptop) {
    return {
      tone: 'warn',
      text: fa
        ? 'روی لپ‌تاپ شناسایی شد: این گزینه روی باتری مصرف انرژی و گرما را بالا می‌برد و توصیه نمی‌شود.'
        : 'Laptop detected: Not recommended on battery power due to higher heat and drain.'
    };
  }
  if (item.ssdRelated && hw.has_ssd && !hw.has_hdd) {
    return {
      tone: 'neutral',
      text: fa
        ? 'سیستم شما تماماً SSD است: روی SSDهای جدید تغییر محسوسی در سرعت بوت یا بازی نمی‌بینید، مگر اینکه درگیری دیسک غیرعادی داشته باشید.'
        : 'All-SSD PC detected: Minimal real-world speed difference unless you see abnormal background disk I/O.'
    };
  }
  if (item.perfSensitive && hw.tier === 'enthusiast') {
    return {
      tone: 'neutral',
      text: fa
        ? `سخت‌افزار شما قوی است (${hw.cpu_cores} هسته / ${hw.ram_total_gb}GB رم / ${hw.gpu_name}): این بهینه‌سازی روی سیستم شما تقریباً هیچ افزایش FPS یا سرعت محسوسی ایجاد نمی‌کند.`
        : `High-end PC detected (${hw.cpu_cores}C / ${hw.ram_total_gb}GB RAM / ${hw.gpu_name}): You will notice virtually zero real-world FPS or speed gain from this tweak.`
    };
  }
  if (item.perfSensitive && hw.tier === 'budget') {
    return {
      tone: 'good',
      text: fa
        ? `مناسب سخت‌افزار شما (${hw.ram_total_gb}GB رم): می‌تواند به آزادسازی رم و کاهش لگ‌های لحظه‌ای کمک واقعی کند.`
        : `Recommended for your specs (${hw.ram_total_gb}GB RAM): Can noticeably reduce stutter and free RAM.`
    };
  }
  if (item.risk === 'caution' || item.risk === 'advanced') {
    return {
      tone: 'warn',
      text: fa
        ? 'تغییر حساس است: فقط در صورتی اعمال کنید که واقعاً به پیامد فنی آن نیاز دارید.'
        : 'Caution advised: Apply only if you specifically understand and want this behavior.'
    };
  }
  return {
    tone: 'good',
    text: fa
      ? `امن برای سیستم شما (${hw.is_win11 ? 'Windows 11' : 'Windows 10'}): بدون ریسک ناپایداری، حریم خصوصی یا نظم ویندوز را بهتر می‌کند.`
      : `Safe for your PC (${hw.is_win11 ? 'Windows 11' : 'Windows 10'}): Improves cleanliness/privacy with zero stability risk.`
  };
}

export const TWEAKS_CATALOG: TweakDef[] = [
  {
    id: 'disable_telemetry',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Minimize Windows Diagnostic Telemetry (AllowTelemetry=0)',
    title_fa: 'کاهش حداکثری تله‌متری ویندوز (AllowTelemetry=0)',
    what_en: 'Sets the DataCollection policy to its lowest level (Security/0) to cut down diagnostic uploads.',
    what_fa: 'سیاست جمع‌آوری داده ویندوز را روی پایین‌ترین سطح می‌گذارد تا گزارش‌های مصرفی کمتری به سرورهای مایکروسافت ارسال شود.',
    msReality_en: 'Reality check: Microsoft explicitly ignores AllowTelemetry=0 on Windows Home/Pro and clamps it to level 1 (Basic/Required). Only Enterprise/LTSC honors full 0. Still cuts optional telemetry.',
    msReality_fa: 'واقعیت فنی: مایکروسافت روی نسخه‌های Home و Pro مقدار 0 را نادیده می‌گیرد و آن را روی سطح 1 (Required) قفل می‌کند (فقط Enterprise/LTSC صفر کامل است)، اما تله‌متری اضافی را واقعاً کم می‌کند.',
    actions: [{ path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection', name: 'AllowTelemetry', value_type: 'DWord', apply_value: '0', revert_value: null }]
  },
  {
    id: 'disable_bing_search',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Disable Bing Web Search in Start Menu',
    title_fa: 'حذف جستجوی آنلاین Bing از منوی استارت',
    what_en: 'Stops Start Menu search from sending every keystroke to Bing and lagging while fetching web cards.',
    what_fa: 'مانع ارسال عبارت‌های تایپ‌شده در منوی استارت به Bing می‌شود و جستجوی محلی فایل‌ها و برنامه‌ها را فوری می‌کند.',
    msReality_en: 'Works reliably on Home & Pro, though major Windows Feature Updates (e.g. 23H2 -> 24H2) occasionally reset SearchHost behavior.',
    msReality_fa: 'روی Home و Pro خوب کار می‌کند، ولی آپدیت‌های بزرگ ویندوز گاهی رفتار SearchHost را ریست می‌کنند و ممکن است نیاز به اعمال مجدد باشد.',
    actions: [{ path: 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer', name: 'DisableSearchBoxSuggestions', value_type: 'DWord', apply_value: '1', revert_value: null }]
  },
  {
    id: 'block_promoted_apps',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Block Silent Promoted App Installs & Start Ads',
    title_fa: 'جلوگیری از نصب خودکار اپ‌های تبلیغاتی ویندوز',
    what_en: 'Disables ContentDeliveryManager flags that quietly download sponsored Store apps and Start tips.',
    what_fa: 'کلیدهای ContentDeliveryManager را می‌بندد تا ویندوز خودسرانه بازی‌ها یا اپ‌های تبلیغاتی را روی سیستم نصب نکند.',
    msReality_en: 'Microsoft rotates SubscribedContent IDs across feature builds, so while this blocks current silent installs, a major upgrade can introduce new promo IDs.',
    msReality_fa: 'مایکروسافت هر چند وقت یک‌بار شناسه‌های تبلیغاتی جدید اضافه می‌کند؛ این توییک جلوی نصب‌های فعلی را می‌گیرد ولی بعد از آپدیت‌های سالانه باید دوباره چک شود.',
    actions: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SilentInstalledAppsEnabled', value_type: 'DWord', apply_value: '0', revert_value: '1' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SubscribedContent-338388Enabled', value_type: 'DWord', apply_value: '0', revert_value: '1' }
    ]
  },
  {
    id: 'disable_p2p_delivery',
    category: 'updates',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Disable Delivery Optimization (P2P Update Upload)',
    title_fa: 'توقف آپلود آپدیت‌های ویندوز برای دیگران (P2P)',
    what_en: 'Stops Windows from using your internet upload bandwidth to seed Windows Update chunks to strangers.',
    what_fa: 'اجازه نمی‌دهد ویندوز از آپلود اینترنت شما برای ارسال فایل آپدیت به سیستم‌های دیگر استفاده کند (مفید برای پینگ بازی آنلاین).',
    msReality_en: 'Respected on both Home and Pro. Note: setting DODownloadMode=0 uses direct Microsoft HTTP only; Store downloads still work normally.',
    msReality_fa: 'روی هر دو نسخه Home و Pro اعمال می‌شود و دانلود از مایکروسافت استور همچنان بدون مشکل کار می‌کند.',
    actions: [{ path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization', name: 'DODownloadMode', value_type: 'DWord', apply_value: '0', revert_value: null }]
  },
  {
    id: 'disable_copilot',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 11',
    title_en: 'Disable Windows Copilot Policy',
    title_fa: 'غیرفعال‌سازی سیاست Copilot ویندوز ۱۱',
    what_en: 'Sets TurnOffWindowsCopilot policy to hide system-level Copilot integration.',
    what_fa: 'کلید Policy مربوط به Copilot را فعال می‌کند تا آیکون و اجرای سیستمی آن خاموش شود.',
    msReality_en: 'Microsoft shifted Copilot from a shell sidebar to a standalone PWA app. On newer Win11 builds this key alone may not remove the PWA—uninstall it from Apps -> Store Bloatware too.',
    msReality_fa: 'مایکروسافت ساختار Copilot را به اپ PWA تغییر داده؛ روی بیلدهای جدید ویندوز ۱۱ ممکن است این کلید به‌تنهایی کافی نباشد و بهتر است اپ آن را هم از بخش Store Bloatware حذف کنید.',
    actions: [{ path: 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot', name: 'TurnOffWindowsCopilot', value_type: 'DWord', apply_value: '1', revert_value: null }]
  },
  {
    id: 'brave_debloat',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Brave Browser — Disable Rewards, Crypto Wallet, VPN & Leo AI',
    title_fa: 'سبک‌سازی مرورگر Brave (حذف کیف پول، VPN و Leo AI)',
    what_en: 'Applies Brave official enterprise policies to hide Rewards, Wallet, VPN prompts and Leo AI bloat.',
    what_fa: 'بخش‌های تبلیغاتی و اضافی مرورگر Brave (کیف پول رمزارز، تبلیغات VPN و هوش مصنوعی Leo) را از طریق Policy رسمی مرورگر خاموش می‌کند.',
    msReality_en: 'Read directly by Brave Browser (independent of Microsoft Windows Updates).',
    msReality_fa: 'تنظیمات مستقیم مرورگر Brave است و ویندوز آپدیت هیچ دخالتی در آن ندارد.',
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveRewardsDisabled', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveWalletDisabled', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveVPNDisabled', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveAIChatEnabled', value_type: 'DWord', apply_value: '0', revert_value: null }
    ]
  },
  {
    id: 'game_mode_no_dvr',
    category: 'performance',
    risk: 'safe',
    os: 'Win 10 & 11',
    perfSensitive: true,
    title_en: 'Enable Game Mode & Disable Background Game DVR',
    title_fa: 'فعال‌سازی Game Mode و خاموش کردن ضبط پس‌زمینه Game DVR',
    what_en: 'Turns off silent Xbox background video buffering which steals GPU encoder cycles and causes frame pacing spikes.',
    what_fa: 'ضبط مخفیانه بازی توسط Xbox Game Bar را قطع می‌کند تا انکودر گرافیک الکی درگیر نشود و استاتر لحظه‌ای کم شود.',
    msReality_en: 'Usually persists, though Xbox Game Bar Store updates can occasionally re-enable capture toggles in Settings.',
    msReality_fa: 'معمولاً پایدار می‌ماند، ولی آپدیت‌های Xbox Game Bar از استور گاهی تیک ضبط را دوباره روشن می‌کنند.',
    actions: [
      { path: 'HKCU:\\Software\\Microsoft\\GameBar', name: 'AutoGameModeEnabled', value_type: 'DWord', apply_value: '1', revert_value: '0' },
      { path: 'HKCU:\\System\\GameConfigStore', name: 'GameDVR_Enabled', value_type: 'DWord', apply_value: '0', revert_value: '1' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR', name: 'AllowGameDVR', value_type: 'DWord', apply_value: '0', revert_value: null }
    ]
  },
  {
    id: 'disable_animations',
    category: 'performance',
    risk: 'safe',
    os: 'Win 10 & 11',
    perfSensitive: true,
    title_en: 'Reduce Window Animations (Snappier UI)',
    title_fa: 'حذف انیمیشن‌های باز و بسته شدن پنجره‌ها',
    what_en: 'Disables window minimize/maximize animations so desktop windows appear instantly.',
    what_fa: 'انیمیشن‌های پنجره‌های ویندوز را حذف می‌کند تا حس پاسخ‌گویی سریع‌تر شود.',
    msReality_en: 'Pure user UI preference. Stays intact across normal Windows Updates.',
    msReality_fa: 'تنظیم ظاهری کاربر است و توسط ویندوز آپدیت دستکاری نمی‌شود.',
    actions: [{ path: 'HKCU:\\Control Panel\\Desktop\\WindowMetrics', name: 'MinAnimate', value_type: 'String', apply_value: '0', revert_value: '1' }]
  },
  {
    id: 'disable_power_throttling',
    category: 'performance',
    risk: 'caution',
    os: 'Win 10 & 11',
    perfSensitive: true,
    desktopOnly: true,
    title_en: 'Disable CPU Power Throttling (Desktop Only)',
    title_fa: 'خاموش کردن محدودکننده فرکانس پردازنده (مخصوص دسکتاپ)',
    what_en: 'Prevents Windows scheduler from forcing background/hybrid-core threads onto low-power clocks.',
    what_fa: 'مانع کاهش فرکانس خودکار پردازنده برای پردازش‌های پس‌زمینه می‌شود (فقط روی سیستم دسکتاپ منطقی است).',
    longTerm_en: 'On Intel 12th/13th/14th-gen hybrid CPUs (P+E cores), disabling Power Throttling can interfere with Intel Thread Director efficiency core scheduling and raise idle power/heat.',
    longTerm_fa: 'روی پردازنده‌های هیبریدی جدید اینتل (نسل ۱۲ تا ۱۴)، غیرفعال کردن دائمی آن می‌تواند زمان‌بندی هسته‌های E-Core را به هم بزند و دمای حالت بیکار را بالا ببرد.',
    msReality_en: 'Respected by Windows kernel power manager after reboot.',
    msReality_fa: 'مستقیماً توسط کرنل ویندوز پس از ریستارت اعمال می‌شود.',
    actions: [{ path: 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling', name: 'PowerThrottlingOff', value_type: 'DWord', apply_value: '1', revert_value: null }]
  },
  {
    id: 'exclude_wu_drivers',
    category: 'updates',
    risk: 'caution',
    os: 'Win 10 & 11',
    title_en: 'Stop Windows Update Overwriting GPU Drivers',
    title_fa: 'جلوگیری از جایگزینی درایور گرافیک توسط ویندوز آپدیت',
    what_en: 'Prevents Windows Update from silently downgrading your AMD Adrenalin / NVIDIA driver with an older WHQL build.',
    what_fa: 'جلوی یک باگ معروف ویندوز را می‌گیرد که وسط کار درایور جدید AMD/NVIDIA شما را با نسخه قدیمی‌تر ویندوز آپدیت جایگزین می‌کند و پنل گرافیک را خراب می‌کند.',
    longTerm_en: 'You will need to update GPU, audio, and chipset drivers manually (using Horizon Drivers tab or official sites).',
    longTerm_fa: 'در بلندمدت، ویندوز دیگر درایور قطعات جدید را خودکار نصب نمی‌کند و باید آپدیت درایور گرافیک و چیپست را خودتان پیگیری کنید.',
    msReality_en: 'Reality check: Works well on Windows Pro, but on Windows Home Microsoft has been known to occasionally bypass this policy during major cumulative updates.',
    msReality_fa: 'واقعیت فنی: روی Windows Pro مطمئن کار می‌کند، اما روی نسخه Home گاهی در آپدیت‌های تجمعی بزرگ مایکروسافت این کلید را دور می‌زند.',
    actions: [{ path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate', name: 'ExcludeWUDriversInQualityUpdate', value_type: 'DWord', apply_value: '1', revert_value: null }]
  },
  {
    id: 'show_file_ext',
    category: 'ui',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Show File Extensions in File Explorer',
    title_fa: 'نمایش پسوند واقعی فایل‌ها در اکسپلورر',
    what_en: 'Always shows .exe, .zip, .bat extensions so disguised files cannot trick you.',
    what_fa: 'پسوند فایل‌ها مثل .exe و .zip را همیشه نمایش می‌دهد (هم کاربردی هم امنیتی).',
    msReality_en: 'Standard Explorer setting; stays permanently saved.',
    msReality_fa: 'تنظیم استاندارد اکسپلورر است و دائمی می‌ماند.',
    actions: [{ path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'HideFileExt', value_type: 'DWord', apply_value: '0', revert_value: '1' }]
  },
  {
    id: 'classic_context_menu',
    category: 'ui',
    risk: 'safe',
    os: 'Win 11',
    title_en: 'Restore Classic Full Right-Click Menu (Win 11)',
    title_fa: 'بازگرداندن منوی کلیک‌راست کامل کلاسیک (ویندوز ۱۱)',
    what_en: 'Removes the extra "Show more options" click in Windows 11 Explorer.',
    what_fa: 'منوی کلیک‌راست ناقص ویندوز ۱۱ را حذف می‌کند و همه گزینه‌ها را همان بار اول نشان می‌دهد.',
    msReality_en: 'Unofficial CLSID override. Works reliably across current Win11 builds; requires Explorer restart.',
    msReality_fa: 'یک ترفند CLSID رجیستری است (پشتیبانی رسمی مایکروسافت نیست ولی کاملاً امن و پرکاربرد است؛ نیاز به ریستارت Explorer دارد).',
    actions: [{ path: 'HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32', name: '(default)', value_type: 'String', apply_value: '', revert_value: null }]
  }
];

export const CURATED_SERVICES: ServiceDef[] = [
  {
    name: 'DiagTrack',
    risk: 'safe',
    recommended: 'Disabled',
    title_en: 'Connected User Experiences and Telemetry',
    title_fa: 'سرویس اصلی تله‌متری ویندوز (DiagTrack)',
    what_en: 'Background service that collects telemetry logs and uploads them to Microsoft endpoints.',
    what_fa: 'سرویسی که در پس‌زمینه گزارش‌های کارکرد سیستم را جمع‌آوری و به مایکروسافت ارسال می‌کند.',
    msReality_en: 'Safe to disable on personal PCs. Major Feature Updates frequently re-enable this service automatically.',
    msReality_fa: 'خاموش کردنش روی سیستم شخصی امن است، اما آپدیت‌های بزرگ ویندوز معمولاً دوباره آن را روی Automatic برمی‌گردانند.'
  },
  {
    name: 'SysMain',
    risk: 'caution',
    recommended: 'Manual',
    ssdRelated: true,
    title_en: 'SysMain (formerly Superfetch)',
    title_fa: 'سرویس پیش‌بارگذاری حافظه (SysMain / Superfetch)',
    what_en: 'Predicts frequently launched apps and preloads them into unused standby RAM.',
    what_fa: 'برنامه‌های پرکاربرد را از قبل در رم خالی آماده نگه می‌دارد تا سریع‌تر باز شوند.',
    longTerm_en: 'On HDDs or low-RAM systems, disabling SysMain can actually make cold app launches slower over time. On fast NVMe SSDs + 16GB+ RAM, disabling it is mostly neutral unless you had a 100% disk bug.',
    longTerm_fa: 'روی هارد مکانیکی (HDD) خاموش کردنش باعث کندی باز شدن برنامه‌ها می‌شود. روی NVMe SSD با رم ۱۶ گیگ به بالا، معمولاً نه معجزه می‌کند نه آسیبی می‌زند (فقط اگر باگ درگیری ۱۰۰٪ دیسک دارید خاموشش کنید).',
    msReality_en: 'Microsoft defaults this to Automatic; Windows does not fight back if set to Manual/Disabled.',
    msReality_fa: 'به‌صورت پیش‌فرض Automatic است و اگر روی Manual یا Disabled بگذارید معمولاً ویندوز آن را برنمی‌گرداند.'
  },
  {
    name: 'WSearch',
    risk: 'caution',
    recommended: 'Manual',
    ssdRelated: true,
    title_en: 'Windows Search Indexer',
    title_fa: 'ایندکس‌کننده جستجوی ویندوز (WSearch)',
    what_en: 'Constantly indexes local files and Outlook mail in the background.',
    what_fa: 'فایل‌ها و ایمیل‌ها را مدام در پس‌زمینه فهرست‌بندی می‌کند تا جستجو در اکسپلورر سریع شود.',
    longTerm_en: 'Over 1-2 months, disabling WSearch breaks fast Start Menu file search, Outlook search, and causes Settings search to lag or return empty results. Keep enabled unless you use Voidtools Everything.',
    longTerm_fa: 'پیامد واقعی: با غیرفعال کردنش بعد از مدتی جستجوی داخل File Explorer، تنظیمات ویندوز و Outlook به‌شدت کند یا از کار افتاده می‌شود. فقط اگر از نرم‌افزار Everything استفاده می‌کنید خاموشش کنید.',
    msReality_en: 'Some Windows troubleshooters and feature updates may reset WSearch back to Automatic.',
    msReality_fa: 'آپدیت‌های بزرگ ویندوز ممکن است این سرویس را دوباره فعال کنند.'
  },
  {
    name: 'Spooler',
    risk: 'caution',
    recommended: 'Manual',
    title_en: 'Print Spooler',
    title_fa: 'سرویس چاپ و پرینتر (Print Spooler)',
    what_en: 'Manages physical printers and the built-in "Microsoft Print to PDF" virtual printer.',
    what_fa: 'مدیریت صف چاپ پرینترها و همچنین قابلیت ذخیره به صورت PDF (Print to PDF) را بر عهده دارد.',
    longTerm_en: 'Disabling breaks "Print to PDF" in Chrome/Word/Excel—many users forget they disabled it months later and think Office is broken.',
    longTerm_fa: 'خاموش کردنش قابلیت Print to PDF در کروم و ورد را هم از کار می‌اندازد و خیلی‌ها ماه‌ها بعد یادشان می‌رود چرا PDF ذخیره نمی‌شود.',
    msReality_en: 'Remains disabled until re-enabled manually.',
    msReality_fa: 'تا زمانی که دستی فعال نکنید خاموش می‌ماند.'
  },
  {
    name: 'MapsBroker',
    risk: 'safe',
    recommended: 'Disabled',
    title_en: 'Downloaded Maps Manager',
    title_fa: 'مدیریت نقشه‌های آفلاین (MapsBroker)',
    what_en: 'Checks for offline Windows Maps updates in the background.',
    what_fa: 'نقشه‌های آفلاین برنامه Windows Maps را در پس‌زمینه چک و آپدیت می‌کند.',
    msReality_en: 'Completely safe to disable if you do not use the built-in Windows Maps app.',
    msReality_fa: 'اگر از برنامه Maps ویندوز استفاده نمی‌کنید کاملاً بی‌اثر و امن است.'
  },
  {
    name: 'RemoteRegistry',
    risk: 'safe',
    recommended: 'Disabled',
    title_en: 'Remote Registry',
    title_fa: 'دسترسی شبکه‌ای به رجیستری (RemoteRegistry)',
    what_en: 'Allows remote administrators on a LAN to edit your registry.',
    what_fa: 'به سیستم‌های دیگر روی شبکه اجازه دسترسی به رجیستری شما را می‌دهد.',
    msReality_en: 'Recommended Disabled for home PC security.',
    msReality_fa: 'برای امنیت سیستم‌های خانگی غیرفعال بودنش بهتر است.'
  }
];

export const BLOATWARE_CATALOG: BloatDef[] = [
  { id: 'clipchamp', pattern: 'Clipchamp.Clipchamp', risk: 'safe', name_en: 'Microsoft Clipchamp', name_fa: 'ویرایشگر ویدیو Clipchamp', what_en: 'Web-wrapper video editor preinstalled on Win11.', what_fa: 'ویرایشگر ویدیوی تحت وب پیش‌فرض ویندوز ۱۱.' },
  { id: 'bingnews', pattern: 'Microsoft.BingNews', risk: 'safe', name_en: 'Microsoft News (MSN)', name_fa: 'اپ اخبار مایکروسافت', what_en: 'MSN news feed app.', what_fa: 'برنامه خبرخوان MSN.' },
  { id: 'bingweather', pattern: 'Microsoft.BingWeather', risk: 'safe', name_en: 'MSN Weather', name_fa: 'اپ آب‌وهوا', what_en: 'Preinstalled Bing weather app.', what_fa: 'برنامه هواشناسی پیش‌فرض ویندوز.' },
  { id: 'solitaire', pattern: 'Microsoft.MicrosoftSolitaireCollection', risk: 'safe', name_en: 'Solitaire Collection', name_fa: 'بازی‌های Solitaire', what_en: 'Ad-supported card games.', what_fa: 'مجموعه بازی‌های کارتی تبلیغاتی.' },
  { id: 'copilot_app', pattern: 'Microsoft.Copilot', risk: 'safe', name_en: 'Microsoft Copilot App', name_fa: 'اپلیکیشن Copilot', what_en: 'Standalone Copilot PWA app.', what_fa: 'اپلیکیشن مستقل Copilot.' },
  { id: 'feedbackhub', pattern: 'Microsoft.WindowsFeedbackHub', risk: 'safe', name_en: 'Feedback Hub', name_fa: 'مرکز بازخورد مایکروسافت', what_en: 'Diagnostics & bug feedback app.', what_fa: 'برنامه ارسال گزارش خطا به مایکروسافت.' },
  { id: 'officehub', pattern: 'Microsoft.MicrosoftOfficeHub', risk: 'safe', name_en: 'Microsoft 365 Promo Hub', name_fa: 'هاب تبلیغاتی Microsoft 365', what_en: 'Web shortcut promoting Office 365 (does NOT touch desktop Word/Excel).', what_fa: 'پنجره تبلیغاتی خرید آفیس ۳۶۵ (هیچ آسیبی به Word و Excel نصبی نمی‌زند).' },
  { id: 'yourphone', pattern: 'Microsoft.YourPhone', risk: 'caution', name_en: 'Phone Link', name_fa: 'اتصال گوشی (Phone Link)', what_en: 'Connects Android/iOS notifications and SMS to Windows.', what_fa: 'همگام‌سازی پیامک و اعلان گوشی با ویندوز.', longTerm_en: 'Safe if unused; Windows Update may silently re-provision it after major upgrades.', longTerm_fa: 'اگر گوشی وصل نمی‌کنید امن است ولی در آپدیت‌های سالانه ممکن است دوباره نصب شود.' },
  { id: 'xbox_app', pattern: 'Microsoft.XboxApp', risk: 'caution', name_en: 'Xbox App', name_fa: 'اپلیکیشن Xbox', what_en: 'PC Game Pass & Xbox Live launcher.', what_fa: 'لانچر بازی‌های Xbox و Game Pass.', longTerm_en: 'Removing Xbox core components breaks Game Pass, Forza, Minecraft Bedrock, and Windows Store gaming sign-in.', longTerm_fa: 'هشدار بلندمدت: حذف سرویس‌های Xbox باعث از کار افتادن بازی‌های Game Pass، ماینکرفت و ورود به اکانت بازی‌های استور می‌شود.' }
];

export const FRESH_ESSENTIALS: EssentialDef[] = [
  { id: 'directx', wingetId: 'Microsoft.DirectX', name: 'DirectX End-User Runtime (Legacy + DX9/10/11)', category: 'Gaming & DirectX', desc_en: 'Fixes missing d3dx9_43.dll / XAudio2 errors in games on fresh Windows.', desc_fa: 'رفع خطاهای معروف d3dx9 و فایل‌های DLL بازی‌ها روی ویندوز تازه نصب‌شده.', officialUrl: 'https://www.microsoft.com/en-us/download/details.aspx?id=35' },
  { id: 'vcpp_x64', wingetId: 'Microsoft.VCRedist.2015+.x64', name: 'Visual C++ Redistributable 2015–2022 (x64)', category: 'Runtimes', desc_en: 'Required by almost all modern 64-bit games and desktop apps.', desc_fa: 'پیش‌نیاز حیاتی تقریباً تمام بازی‌ها و نرم‌افزارهای ۶۴ بیتی مدرن.', officialUrl: 'https://aka.ms/vs/17/release/vc_redist.x64.exe' },
  { id: 'vcpp_x86', wingetId: 'Microsoft.VCRedist.2015+.x86', name: 'Visual C++ Redistributable 2015–2022 (x86)', category: 'Runtimes', desc_en: 'Required by 32-bit games, launchers, and older utilities.', desc_fa: 'پیش‌نیاز بازی‌ها و لانچرهای ۳۲ بیتی (مثل خیلی از بازی‌های قدیمی و مودها).', officialUrl: 'https://aka.ms/vs/17/release/vc_redist.x86.exe' },
  { id: 'dotnet8', wingetId: 'Microsoft.DotNet.DesktopRuntime.8', name: '.NET 8 Desktop Runtime (LTS)', category: 'Runtimes', desc_en: 'Needed by modern C#/WPF tools (e.g., ImageGlass, FanControl, mod managers).', desc_fa: 'مورد نیاز بسیاری از ابزارهای جدید ویندوز مثل ImageGlass و مدیر مودها.', officialUrl: 'https://dotnet.microsoft.com/en-us/download/dotnet/8.0' },
  { id: 'dotnet9', wingetId: 'Microsoft.DotNet.DesktopRuntime.9', name: '.NET 9 Desktop Runtime', category: 'Runtimes', desc_en: 'Latest .NET Desktop Runtime for newest Windows applications.', desc_fa: 'جدیدترین نسخه .NET Desktop برای ابزارهای ۲۰۲۵ و ۲۰۲۶.', officialUrl: 'https://dotnet.microsoft.com/en-us/download/dotnet/9.0' },
  { id: 'webview2', wingetId: 'Microsoft.EdgeWebView2Runtime', name: 'Microsoft Edge WebView2 Runtime', category: 'Runtimes', desc_en: 'Lightweight runtime required by Tauri apps (including Horizon & PulsarPlayer).', desc_fa: 'پیش‌نیاز سبک اجرای برنامه‌های مدرن (از جمله Horizon و PulsarPlayer).', officialUrl: 'https://developer.microsoft.com/en-us/microsoft-edge/webview2/' },
  { id: 'sevenzip', wingetId: '7zip.7zip', name: '7-Zip Archiver (Open-Source)', category: 'Utilities', desc_en: 'Fast, lightweight archive extractor for .7z, .zip, .rar files.', desc_fa: 'نرم‌افزار سبک و رایگان باز کردن فایل‌های فشرده zip/rar/7z.', officialUrl: 'https://www.7-zip.org/' }
];

export const CLEANER_TARGETS = [
  { id: 'user_temp', title_en: 'User Temp (%TEMP%)', title_fa: 'فایل‌های موقت کاربر (%TEMP%)' },
  { id: 'win_temp', title_en: 'Windows System Temp', title_fa: 'فایل‌های موقت سیستم (Windows\\Temp)' },
  { id: 'win_update_cache', title_en: 'Windows Update Download Cache', title_fa: 'کش دانلودهای قدیمی ویندوز آپدیت' },
  { id: 'shader_cache', title_en: 'DirectX / AMD / NVIDIA Shader Cache', title_fa: 'کش شیدر گرافیک (در صورت لگ بازی‌ها پاک کنید)' },
  { id: 'crash_dumps', title_en: 'Crash Dumps & Error Logs', title_fa: 'گزارش‌های کرش و فایل‌های Dump' },
  { id: 'browser_cache', title_en: 'Browser Disk Cache (Keeps Passwords/Cookies)', title_fa: 'کش مرورگرها (بدون حذف رمزها و کوکی‌ها)' },
  { id: 'recycle_bin', title_en: 'Empty Recycle Bin', title_fa: 'تخلیه کامل سطل زباله' }
];

export function analyzeStartupItem(name: string, command: string, location: string, fa: boolean): {
  impact: 'low' | 'medium' | 'high';
  what: string;
  ifDisabled: string;
  ifEnabled: string;
} {
  const hay = (name + ' ' + command).toLowerCase();
  if (hay.includes('noisesuppression') || hay.includes('anr')) {
    return {
      impact: 'low',
      what: fa ? 'ماژول حذف نویز میکروفون و صدای AMD (AMD Noise Suppression) — ربطی به تصویر یا رنگ مانیتور ندارد.' : 'AMD AI Microphone/Audio Noise Suppression module (audio-only, unrelated to display/GPU rendering).',
      ifDisabled: fa ? 'کاملاً امن برای غیرفعال‌سازی اگر از حذف نویز داخل نرم‌افزار AMD استفاده نمی‌کنید (مثلاً از Krisp دیسکورد یا میکروفون معمولی استفاده می‌کنید).' : '100% safe to disable if you do not use AMD built-in mic noise suppression.',
      ifEnabled: fa ? 'فیلتر حذف نویز پس‌زمینه میکروفون در AMD Software آماده به کار می‌ماند (مصرف کم رم/CPU).' : 'Keeps AMD mic noise filtering active in background.'
    };
  }
  if (hay.includes('ryzenmaster') || hay.includes('amdinstall')) {
    return {
      impact: 'low',
      what: fa ? 'تسک سرویس SDK مربوط به Ryzen Master یا ابزار نصب AMD برای خواندن سنسورها و پروفایل پردازنده.' : 'AMD Ryzen Master SDK / Install Manager task for CPU telemetry and tuning profiles.',
      ifDisabled: fa ? 'امن است مگر اینکه در Ryzen Master پروفایل اورکلاک/آندرولت خودکار تنظیم کرده باشید.' : 'Safe to disable unless you auto-apply CPU undervolt/OC profiles via Ryzen Master.',
      ifEnabled: fa ? 'پروفایل‌ها و خوانش سنسور Ryzen Master بدون خطا کار می‌کند.' : 'Keeps Ryzen Master telemetry and profiles working smoothly.'
    };
  }
  if (hay.includes('driver booster') || hay.includes('iobit')) {
    return {
      impact: 'medium',
      what: fa ? 'زمان‌بند پس‌زمینه و آپدیتر نرم‌افزار Driver Booster (تولید شرکت IObit).' : 'IObit Driver Booster background scheduler / UAC skip / auto-updater task.',
      ifDisabled: fa ? 'به‌شدت توصیه به غیرفعال‌سازی: رم و پردازش پس‌زمینه آزاد می‌شود و پنجره‌های تبلیغاتی مزاحم قطع می‌شوند. خود برنامه را هر وقت خواستید دستی باز کنید.' : 'Strongly recommended to disable: stops background nagging/popups and frees RAM. App still runs manually.',
      ifEnabled: fa ? 'دائم در پس‌زمینه چک می‌کند و نوتیفیکیشن آپدیت/تبلیغ نشان می‌دهد.' : 'Runs periodic background scans and promotional notifications.'
    };
  }
  if (hay.includes('chrome') || hay.includes('edge') || hay.includes('brave') || hay.includes('firefox')) {
    return {
      impact: 'medium',
      what: fa ? 'پیش‌بارگذاری خودکار مرورگر هنگام بالا آمدن ویندوز.' : 'Pre-launches browser background processes right at Windows login.',
      ifDisabled: fa ? 'توصیه می‌شود: بوت ویندوز سبک‌تر می‌شود و رم الکی اشغال نمی‌شود؛ مرورگر با کلیک شما همچنان سریع باز می‌شود.' : 'Recommended: Faster login and lower idle RAM; browser launches normally when clicked.',
      ifEnabled: fa ? 'باز شدن اولین پنجره مرورگر کمی سریع‌تر است اما رم دائمی مصرف می‌کند.' : 'Slightly faster first launch at the cost of constant idle RAM.'
    };
  }
  if (hay.includes('uninstallmonitor') || hay.includes('advanced uninstaller')) {
    return {
      impact: 'medium',
      what: fa ? 'مانیتور پس‌زمینه نرم‌افزار Advanced Uninstaller برای رصد نصب برنامه‌های جدید.' : 'Background installation monitor from Advanced Uninstaller PRO.',
      ifDisabled: fa ? 'اگر از این قابلیت رصد لحظه‌ای استفاده نمی‌کنید، خاموش کردنش مصرف پس‌زمینه دیسک را کم می‌کند.' : 'Safe to disable if you do not rely on its real-time install tracing.',
      ifEnabled: fa ? 'تغییرات فایل و رجیستری نصاب‌های جدید را ثبت می‌کند.' : 'Logs filesystem/registry changes during new installs.'
    };
  }
  if (hay.includes('fdm') || hay.includes('abdownload') || hay.includes('idm')) {
    return {
      impact: 'low',
      what: fa ? 'اجرای خودکار دانلود منیجر برای گرفتن سریع لینک‌ها از مرورگر.' : 'Download Manager background listener for browser link interception.',
      ifDisabled: fa ? 'امن است؛ فقط قبل از دانلود باید خود دانلود منیجر را باز کنید (یا اکستنشن خودش اجرا می‌کند).' : 'Safe to disable; browser extension or manual launch still works.',
      ifEnabled: fa ? 'همیشه در System Tray آماده دریافت لینک دانلود است.' : 'Stays ready in System Tray to catch downloads immediately.'
    };
  }
  if (hay.includes('health-check') || hay.includes('defender') || hay.includes('security')) {
    return {
      impact: 'low',
      what: fa ? 'تسک بررسی سلامت یا امنیت سیستم (' + location + ').' : 'System health check or security scheduled task (' + location + ').',
      ifDisabled: fa ? 'بررسی کنید متعلق به کدام اسکریپت یا آنتی‌ویروس است؛ تسک‌های امنیتی اصلی ویندوز را خاموش نکنید.' : 'Verify which tool created this task before disabling; avoid disabling core antivirus tasks.',
      ifEnabled: fa ? 'بررسی‌های دوره‌ای به‌صورت خودکار انجام می‌شود.' : 'Periodic checks run on schedule.'
    };
  }
  return {
    impact: location === 'Task' ? 'low' : 'medium',
    what: fa ? `ورودی استارتاپ از مسیر ${location}: فایل اجرایی این برنامه همراه با ویندوز یا طبق زمان‌بندی اجرا می‌شود.` : `Startup entry (${location}): Launches this executable at sign-in or on schedule.`,
    ifDisabled: fa ? 'معمولاً غیرفعال کردن اپ‌های غیرسیستمی امن است و فقط باعث می‌شود خودتان دستی برنامه را باز کنید.' : 'Usually safe for third-party apps; you simply launch the app manually when needed.',
    ifEnabled: fa ? 'برنامه به‌صورت خودکار در پس‌زمینه اجرا و آماده به کار می‌ماند.' : 'Runs automatically in the background.'
  };
}
