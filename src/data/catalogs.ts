export type RiskLevel = 'safe' | 'caution';

export interface RegistryActionDef {
  path: string;
  name: string;
  value_type: 'DWord' | 'QWord' | 'String';
  apply_value: string;
  revert_value: string | null;
}

export interface ServiceActionDef {
  name: string;
  apply_type: 'Automatic' | 'Manual' | 'Disabled';
  original_type: 'Automatic' | 'Manual' | 'Disabled';
}

export interface TweakDef {
  id: string;
  category: 'privacy' | 'performance' | 'ui' | 'browsers' | 'network';
  risk: RiskLevel;
  os: 'Win 10 & 11' | 'Win 11';
  title_en: string;
  title_fa: string;
  desc_en: string;
  desc_fa: string;
  actions: RegistryActionDef[];
  services: ServiceActionDef[];
  invoke_script?: string;
  undo_script?: string;
}

export interface ServiceCatalogDef {
  name: string;
  risk: RiskLevel;
  recommended: 'Manual' | 'Disabled';
  title_en: string;
  title_fa: string;
  desc_en: string;
  desc_fa: string;
}

export interface CleanerDef {
  id: string;
  risk: RiskLevel;
  title_en: string;
  title_fa: string;
  desc_en: string;
  desc_fa: string;
}

// Directly ported from ChrisTitusTech/winutil tweaks.json (safe & verified keys)
export const TWEAKS_CATALOG: TweakDef[] = [
  {
    id: 'WPFTweaksTelemetry',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Telemetry & Diagnostic Tracking - Disable',
    title_fa: 'غیرفعال‌سازی کامل تله‌متری و ردیابی مایکروسافت (WinUtil)',
    desc_en: 'Disables Microsoft Telemetry, Advertising ID, Tailored Experiences, Feedback rules, DiagTrack & WerSvc.',
    desc_fa: 'تمامی کلیدهای رجیستری تله‌متری، شناسه تبلیغاتی، پیشنهادهای هدفمند و سرویس‌های DiagTrack و WerSvc را غیرفعال می‌کند.',
    services: [
      { name: 'DiagTrack', apply_type: 'Disabled', original_type: 'Automatic' },
      { name: 'WerSvc', apply_type: 'Disabled', original_type: 'Manual' }
    ],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\DataCollection', name: 'AllowTelemetry', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo', name: 'Enabled', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy', name: 'TailoredExperiencesWithDiagnosticDataEnabled', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKCU:\\Software\\Microsoft\\Speech_OneCore\\Settings\\OnlineSpeechPrivacy', name: 'HasAccepted', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKCU:\\Software\\Microsoft\\Input\\TIPC', name: 'Enabled', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKCU:\\Software\\Microsoft\\InputPersonalization', name: 'RestrictImplicitInkCollection', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKCU:\\Software\\Microsoft\\InputPersonalization', name: 'RestrictImplicitTextCollection', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKCU:\\Software\\Microsoft\\Siuf\\Rules', name: 'NumberOfSIUFInPeriod', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'Start_TrackProgs', value_type: 'DWord', apply_value: '0', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksActivity',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Activity History Upload - Disable',
    title_fa: 'توقف آپلود تاریخچه فعالیت‌ها (با حفظ تاریخچه کلیپ‌بورد)',
    desc_en: 'Stops Windows from publishing or uploading user activities while preserving clipboard history.',
    desc_fa: 'ارسال تاریخچه فعالیت‌های کاربر به مایکروسافت را می‌بندد بدون اینکه تاریخچه کلیپ‌بورد (Win+V) خراب شود.',
    services: [],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', name: 'EnableActivityFeed', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', name: 'PublishUserActivities', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', name: 'UploadUserActivities', value_type: 'DWord', apply_value: '0', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksConsumerFeatures',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Consumer Features & Promoted Apps - Disable',
    title_fa: 'جلوگیری از نصب خودکار اپ‌های تبلیغاتی استور',
    desc_en: 'Stops promoted app installs and reduces app suggestions from Microsoft Store.',
    desc_fa: 'مانع نصب بی‌صدا و خودکار برنامه‌ها و بازی‌های پیشنهادی مایکروسافت استور می‌شود.',
    services: [],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', name: 'DisableWindowsConsumerFeatures', value_type: 'DWord', apply_value: '1', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksLocation',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Location Tracking - Disable',
    title_fa: 'غیرفعال‌سازی ردیابی موقعیت مکانی (Location)',
    desc_en: 'Disables Windows Location service (lfsvc), location consent and automatic map updates.',
    desc_fa: 'سرویس موقعیت‌یابی ویندوز و آپدیت خودکار نقشه‌ها را غیرفعال می‌کند.',
    services: [{ name: 'lfsvc', apply_type: 'Disabled', original_type: 'Manual' }],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location', name: 'Value', value_type: 'String', apply_value: 'Deny', revert_value: 'Allow' },
      { path: 'HKLM:\\SYSTEM\\Maps', name: 'AutoUpdateEnabled', value_type: 'DWord', apply_value: '0', revert_value: '1' }
    ]
  },
  {
    id: 'WPFTweaksWPBT',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'WPBT Vendor Boot Execution - Disable',
    title_fa: 'مسدودسازی اجرای خودکار نرم‌افزارهای سازنده در بوت (WPBT)',
    desc_en: 'Prevents computer vendors from force-installing bloatware at boot via firmware WPBT.',
    desc_fa: 'جلوی نصب اجباری نرم‌افزارهای سازنده لپ‌تاپ/مادربرد هنگام بوت از طریق جدول WPBT را می‌گیرد.',
    services: [],
    actions: [
      { path: 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager', name: 'DisableWpbtExecution', value_type: 'DWord', apply_value: '1', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksPreventDeviceMetadata',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Prevent Device Companion Bloat Apps',
    title_fa: 'جلوگیری از نصب خودکار اپ‌های تبلیغاتی با وصل کردن سخت‌افزار',
    desc_en: 'Stops Windows from auto-installing vendor companion apps when plugging in monitors or peripherals.',
    desc_fa: 'با وصل کردن موس، کیبورد یا مانیتور جدید، مانع دانلود خودکار اپ‌های تبلیغاتی سازنده می‌شود.',
    services: [],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\Device Metadata', name: 'PreventDeviceMetadataFromNetwork', value_type: 'DWord', apply_value: '1', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksWindowsAI',
    category: 'privacy',
    risk: 'caution',
    os: 'Win 11',
    title_en: 'Windows AI (Copilot, Recall, Notepad AI) - Disable',
    title_fa: 'غیرفعال‌سازی هوش مصنوعی ویندوز ۱۱ (Copilot، Recall و Notepad AI)',
    desc_en: 'Disables Copilot policy, Notepad AI, hides AI Components in Settings, and disables Recall feature.',
    desc_fa: 'کوپایلوت، هوش مصنوعی Notepad، بخش AI در تنظیمات و قابلیت Recall را غیرفعال می‌کند.',
    services: [],
    actions: [
      { path: 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot', name: 'TurnOffWindowsCopilot', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\WindowsNotepad', name: 'DisableAIFeatures', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer', name: 'SettingsPageVisibility', value_type: 'String', apply_value: 'hide:aicomponents', revert_value: null }
    ],
    invoke_script: "Disable-WindowsOptionalFeature -FeatureName Recall -Online -NoRestart -ErrorAction SilentlyContinue | Out-Null"
  },
  {
    id: 'WPFToggleBingSearch',
    category: 'privacy',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Start Menu Bing Web Search - Disable',
    title_fa: 'حذف جستجوی اینترنتی Bing از منوی استارت',
    desc_en: 'Makes Start Menu search local-only and instant without querying Bing.',
    desc_fa: 'جستجوی منوی استارت را کاملاً آفلاین و فوق‌العاده سریع می‌کند.',
    services: [],
    actions: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search', name: 'BingSearchEnabled', value_type: 'DWord', apply_value: '0', revert_value: '1' },
      { path: 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer', name: 'DisableSearchBoxSuggestions', value_type: 'DWord', apply_value: '1', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksDeliveryOptimization',
    category: 'network',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Delivery Optimization (P2P Uploads) - Disable',
    title_fa: 'توقف آپلود آپدیت‌های ویندوز برای دیگران (P2P)',
    desc_en: 'Stops Windows from using your upload bandwidth to distribute updates to other PCs.',
    desc_fa: 'از مصرف پهنای باند آپلود و افزایش پینگ بازی‌ها برای ارسال آپدیت ویندوز به سیستم‌های دیگر جلوگیری می‌کند.',
    services: [],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization', name: 'DODownloadMode', value_type: 'DWord', apply_value: '0', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksEdgeDebloat',
    category: 'browsers',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Microsoft Edge - Full Policy Debloat',
    title_fa: 'دیبلوت کامل مرورگر Microsoft Edge (حذف تبلیغ، Rewards و تله‌متری)',
    desc_en: 'Disables Edge telemetry, shopping assistant, Rewards, Collections, first-run popups & recommendations.',
    desc_fa: 'تمام تبلیغات، دستیار خرید، Rewards، تله‌متری و پاپ‌آپ‌های آزاردهندهٔ Edge را با Policy رسمی غیرفعال می‌کند.',
    services: [],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'PersonalizationReportingEnabled', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'ShowRecommendationsEnabled', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'HideFirstRunExperience', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'EdgeShoppingAssistantEnabled', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'ShowMicrosoftRewards', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'DiagnosticData', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'EdgeCollectionsEnabled', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'DefaultBrowserSettingsCampaignEnabled', value_type: 'DWord', apply_value: '0', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksBraveDebloat',
    category: 'browsers',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Brave Browser - Full Policy Debloat',
    title_fa: 'دیبلوت کامل مرورگر Brave (حذف Leo AI، کریپتو، Rewards و VPN)',
    desc_en: 'Disables Brave Rewards, Leo AI Chat, Crypto Wallet, VPN, News, Talk & P3A telemetry.',
    desc_fa: 'بخش‌های اضافی Brave مانند Rewards، کیف‌پول کریپتو، Leo AI، اخبار و تله‌متری P3A را کاملاً پاک‌سازی می‌کند.',
    services: [],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveRewardsDisabled', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveWalletDisabled', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveVPNDisabled', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveAIChatEnabled', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveNewsDisabled', value_type: 'DWord', apply_value: '1', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'BraveP3AEnabled', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave', name: 'MetricsReportingEnabled', value_type: 'DWord', apply_value: '0', revert_value: null }
    ]
  },
  {
    id: 'WPFToggleGameMode',
    category: 'performance',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Windows Game Mode - Enable',
    title_fa: 'فعال‌سازی حالت بازی ویندوز (Game Mode)',
    desc_en: 'Prioritizes gaming performance by dedicating system resources to active games.',
    desc_fa: 'منابع پردازنده و سیستم را هنگام بازی اولویت‌بندی می‌کند.',
    services: [],
    actions: [
      { path: 'HKCU:\\Software\\Microsoft\\GameBar', name: 'AllowAutoGameMode', value_type: 'DWord', apply_value: '1', revert_value: '0' },
      { path: 'HKCU:\\Software\\Microsoft\\GameBar', name: 'AutoGameModeEnabled', value_type: 'DWord', apply_value: '1', revert_value: '0' }
    ]
  },
  {
    id: 'HorizonGameDVR',
    category: 'performance',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Background Game DVR Capture - Disable',
    title_fa: 'غیرفعال‌سازی ضبط پس‌زمینه Game DVR (افزایش ثبات FPS)',
    desc_en: 'Stops background video recording overhead during games for smoother frame pacing.',
    desc_fa: 'ضبط مخفی ویدیو در پس‌زمینه بازی‌ها را خاموش می‌کند تا لگ و افت فریم کم شود.',
    services: [],
    actions: [
      { path: 'HKCU:\\System\\GameConfigStore', name: 'GameDVR_Enabled', value_type: 'DWord', apply_value: '0', revert_value: '1' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR', name: 'AllowGameDVR', value_type: 'DWord', apply_value: '0', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksHiber',
    category: 'performance',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Hibernation (hiberfil.sys) - Disable',
    title_fa: 'غیرفعال‌سازی Hibernation (آزادسازی چندین گیگ از درایو C)',
    desc_en: 'Disables Hibernation on desktops and removes the huge hiberfil.sys file.',
    desc_fa: 'برای کامپیوترهای دسکتاپ عالی است؛ فایل حجیم hiberfil.sys را حذف و فضای درایو C را آزاد می‌کند.',
    services: [],
    actions: [
      { path: 'HKLM:\\System\\CurrentControlSet\\Control\\Session Manager\\Power', name: 'HibernateEnabled', value_type: 'DWord', apply_value: '0', revert_value: '1' },
      { path: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FlyoutMenuSettings', name: 'ShowHibernateOption', value_type: 'DWord', apply_value: '0', revert_value: '1' }
    ],
    invoke_script: 'powercfg.exe /hibernate off',
    undo_script: 'powercfg.exe /hibernate on'
  },
  {
    id: 'WPFTweaksDisableBGapps',
    category: 'performance',
    risk: 'caution',
    os: 'Win 10 & 11',
    title_en: 'Background Store Apps - Disable',
    title_fa: 'بستن اجرای پس‌زمینه اپ‌های مایکروسافت استور',
    desc_en: 'Stops UWP Store apps from consuming RAM and CPU in the background.',
    desc_fa: 'مانع مصرف رم و پردازنده توسط اپ‌های استور زمانی که بسته هستند می‌شود.',
    services: [],
    actions: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications', name: 'GlobalUserDisabled', value_type: 'DWord', apply_value: '1', revert_value: '0' }
    ]
  },
  {
    id: 'WPFMultiplaneOverlay',
    category: 'performance',
    risk: 'caution',
    os: 'Win 10 & 11',
    title_en: 'Multiplane Overlay (MPO) - Disable (GPU Stutter Fix)',
    title_fa: 'غیرفعال‌سازی MPO (رفع چشمک‌زدن و لگ در بازی/مرورگر)',
    desc_en: 'Sets OverlayTestMode=5 to resolve GPU flickering, black screens & browser stutter on NVIDIA/AMD.',
    desc_fa: 'باگ معروف چشمک‌زدن صفحه، صفحه سیاه در کروم یا افت فریم روی برخی کارت‌های NVIDIA و AMD را رفع می‌کند.',
    services: [],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\Dwm', name: 'OverlayTestMode', value_type: 'DWord', apply_value: '5', revert_value: null }
    ]
  },
  {
    id: 'WPFToggleMouseAcceleration',
    category: 'performance',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Mouse Acceleration - Disable (1:1 Aim)',
    title_fa: 'غیرفعال‌سازی شتاب موس (دقت ۱ به ۱ برای گیم)',
    desc_en: 'Turns off Enhance Pointer Precision for consistent 1:1 mouse movement.',
    desc_fa: 'شتاب خودکار موس ویندوز را خاموش می‌کند تا حرکت نشانگر در بازی‌ها دقیق و ثابت باشد.',
    services: [],
    actions: [
      { path: 'HKCU:\\Control Panel\\Mouse', name: 'MouseSpeed', value_type: 'String', apply_value: '0', revert_value: '1' },
      { path: 'HKCU:\\Control Panel\\Mouse', name: 'MouseThreshold1', value_type: 'String', apply_value: '0', revert_value: '6' },
      { path: 'HKCU:\\Control Panel\\Mouse', name: 'MouseThreshold2', value_type: 'String', apply_value: '0', revert_value: '10' }
    ]
  },
  {
    id: 'WPFTweaksDisableSearchIndexing',
    category: 'performance',
    risk: 'caution',
    os: 'Win 10 & 11',
    title_en: 'Windows Search Indexing (WSearch) - Disable',
    title_fa: 'توقف ایندکس‌سازی پس‌زمینه هارد (WSearch)',
    desc_en: 'Stops Windows Search service to cut background disk I/O (Explorer search becomes slower).',
    desc_fa: 'درگیری دیسک در پس‌زمینه را کم می‌کند (توجه: جستجوی داخلی اکسپلورر کندتر می‌شود).',
    services: [{ name: 'WSearch', apply_type: 'Disabled', original_type: 'Automatic' }],
    actions: []
  },
  {
    id: 'WPFTweaksIPv46',
    category: 'network',
    risk: 'caution',
    os: 'Win 10 & 11',
    title_en: 'Prefer IPv4 Over IPv6 (Lower Latency)',
    title_fa: 'اولویت‌دهی به IPv4 نسبت به IPv6 (کاهش تأخیر شبکه)',
    desc_en: 'Sets IPv4 preference on networks where IPv6 is not configured properly.',
    desc_fa: 'در اینترنت‌هایی که IPv6 ندارند باعث باز شدن سریع‌تر سایت‌ها و کاهش تأخیر می‌شود.',
    services: [],
    actions: [
      { path: 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip6\\Parameters', name: 'DisabledComponents', value_type: 'DWord', apply_value: '32', revert_value: '0' }
    ]
  },
  {
    id: 'WPFTweaksTeredo',
    category: 'network',
    risk: 'caution',
    os: 'Win 10 & 11',
    title_en: 'Teredo IPv6 Tunneling - Disable',
    title_fa: 'غیرفعال‌سازی تونل Teredo (احتیاط در بازی‌های Xbox)',
    desc_en: 'Disables Teredo tunneling to reduce network overhead. Keep enabled for Xbox Party/Forza.',
    desc_fa: 'سربار شبکه را کم می‌کند؛ اگر بازی‌های Xbox/Forza آنلاین بازی می‌کنید غیرفعال نکنید.',
    services: [],
    actions: [
      { path: 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip6\\Parameters', name: 'DisabledComponents', value_type: 'DWord', apply_value: '1', revert_value: '0' }
    ],
    invoke_script: 'netsh interface teredo set state disabled',
    undo_script: 'netsh interface teredo set state default'
  },
  {
    id: 'WPFTweaksEndTaskOnTaskbar',
    category: 'ui',
    risk: 'safe',
    os: 'Win 11',
    title_en: 'End Task on Taskbar Right-Click - Enable',
    title_fa: 'افزودن گزینه End Task به کلیک راست تسک‌بار (ویندوز ۱۱)',
    desc_en: 'Adds a convenient End Task button directly in the taskbar right-click menu.',
    desc_fa: 'گزینهٔ بستن فوری برنامه (End Task) را مستقیم به کلیک راست روی آیکون‌های تسک‌بار اضافه می‌کند.',
    services: [],
    actions: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings', name: 'TaskbarEndTask', value_type: 'DWord', apply_value: '1', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksClassicContext',
    category: 'ui',
    risk: 'safe',
    os: 'Win 11',
    title_en: 'Classic Full Right-Click Menu (Win 11) - Enable',
    title_fa: 'بازگرداندن منوی کلیک راست کامل کلاسیک در ویندوز ۱۱',
    desc_en: 'Restores the full classic context menu without clicking Show more options (Restart Explorer).',
    desc_fa: 'همه گزینه‌های کلیک راست را همان لحظه نمایش می‌دهد (بعدش دکمه ریستارت اکسپلورر را بزنید).',
    services: [],
    actions: [
      { path: 'HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32', name: '(default)', value_type: 'String', apply_value: '', revert_value: null }
    ]
  },
  {
    id: 'WPFTweaksRemoveHomeAndGallery',
    category: 'ui',
    risk: 'safe',
    os: 'Win 11',
    title_en: 'Explorer Home & Gallery - Hide + Open This PC',
    title_fa: 'حذف Home و Gallery اکسپلورر و باز شدن مستقیم روی This PC',
    desc_en: 'Removes Home and Gallery from File Explorer sidebar and opens directly to This PC.',
    desc_fa: 'بخش‌های اضافه Home و Gallery را حذف می‌کند و اکسپلورر را مستقیم روی This PC باز می‌کند.',
    services: [],
    actions: [
      { path: 'HKCU:\\Software\\Classes\\CLSID\\{f874310e-b6b7-47dc-bc84-b9e6b38f5903}', name: 'System.IsPinnedToNameSpaceTree', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKCU:\\Software\\Classes\\CLSID\\{e88865ea-0e1c-4e20-9aa6-edcd0212c87c}', name: 'System.IsPinnedToNameSpaceTree', value_type: 'DWord', apply_value: '0', revert_value: null },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'LaunchTo', value_type: 'DWord', apply_value: '1', revert_value: null }
    ]
  },
  {
    id: 'WPFToggleShowExt',
    category: 'ui',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Show Known File Extensions (.exe, .mp3)',
    title_fa: 'نمایش پسوند واقعی فایل‌ها در اکسپلورر',
    desc_en: 'Displays file extensions for better clarity and protection against disguised executables.',
    desc_fa: 'پسوند فایل‌ها را نمایش می‌دهد تا امنیت و سرعت کار بالاتر برود.',
    services: [],
    actions: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'HideFileExt', value_type: 'DWord', apply_value: '0', revert_value: '1' }
    ]
  },
  {
    id: 'WPFToggleHiddenFiles',
    category: 'ui',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Show Hidden Files & Folders',
    title_fa: 'نمایش فایل‌ها و پوشه‌های مخفی (مانند AppData)',
    desc_en: 'Reveals hidden user files and folders in File Explorer.',
    desc_fa: 'پوشه‌های مخفی مانند AppData و .github را قابل مشاهده می‌کند.',
    services: [],
    actions: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'Hidden', value_type: 'DWord', apply_value: '1', revert_value: '2' }
    ]
  },
  {
    id: 'WPFToggleDarkMode',
    category: 'ui',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Windows Dark Theme - Enable',
    title_fa: 'فعال‌سازی تم تیره (Dark Mode) برای کل ویندوز',
    desc_en: 'Enables system-wide Dark Mode for Windows and apps.',
    desc_fa: 'تم تاریک را برای سیستم و برنامه‌ها فعال می‌کند.',
    services: [],
    actions: [
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'AppsUseLightTheme', value_type: 'DWord', apply_value: '0', revert_value: '1' },
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'SystemUsesLightTheme', value_type: 'DWord', apply_value: '0', revert_value: '1' }
    ]
  },
  {
    id: 'WPFToggleStickyKeys',
    category: 'ui',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Sticky Keys Popup (5x Shift) - Disable',
    title_fa: 'حذف پاپ‌آپ آزاردهنده Sticky Keys هنگام زدن Shift',
    desc_en: 'Stops the Sticky Keys dialog when pressing Shift rapidly in games.',
    desc_fa: 'مانع باز شدن پنجره Sticky Keys هنگام زدن مکرر دکمه Shift در بازی‌ها می‌شود.',
    services: [],
    actions: [
      { path: 'HKCU:\\Control Panel\\Accessibility\\StickyKeys', name: 'Flags', value_type: 'String', apply_value: '506', revert_value: '510' }
    ]
  },
  {
    id: 'WPFToggleLongPaths',
    category: 'ui',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Enable Long File Paths (>260 chars)',
    title_fa: 'فعال‌سازی پشتیبانی از مسیرهای طولانی‌تر از ۲۶۰ کاراکتر',
    desc_en: 'Removes the legacy 260-character Windows path limit.',
    desc_fa: 'محدودیت قدیمی طول مسیر فایل‌ها در ویندوز را برمی‌دارد.',
    services: [],
    actions: [
      { path: 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', name: 'LongPathsEnabled', value_type: 'DWord', apply_value: '1', revert_value: '0' }
    ]
  },
  {
    id: 'WPFToggleDetailedBSoD',
    category: 'ui',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Detailed BSoD Parameters - Enable',
    title_fa: 'نمایش اطلاعات دقیق فنی هنگام صفحه آبی (BSoD)',
    desc_en: 'Displays technical error parameters on Blue Screen instead of only a sad face.',
    desc_fa: 'جزئیات کامل کد خطا را در صورت بروز صفحه آبی نمایش می‌دهد.',
    services: [],
    actions: [
      { path: 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\CrashControl', name: 'DisplayParameters', value_type: 'DWord', apply_value: '1', revert_value: '0' }
    ]
  },
  {
    id: 'HorizonNoAutoReboot',
    category: 'network',
    risk: 'safe',
    os: 'Win 10 & 11',
    title_en: 'Prevent Auto-Reboot After Windows Updates',
    title_fa: 'جلوگیری از ریستارت خودکار ویندوز بعد از آپدیت',
    desc_en: 'Stops Windows Update from forcibly restarting your PC while logged in.',
    desc_fa: 'مانع ریستارت ناگهانی سیستم وسط کار توسط ویندوز آپدیت می‌شود.',
    services: [],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', name: 'NoAutoRebootWithLoggedOnUsers', value_type: 'DWord', apply_value: '1', revert_value: null }
    ]
  },
  {
    id: 'HorizonExcludeDriversWU',
    category: 'network',
    risk: 'caution',
    os: 'Win 10 & 11',
    title_en: 'Stop Windows Update Overwriting GPU Drivers',
    title_fa: 'جلوگیری از جایگزینی درایور کارت گرافیک توسط ویندوز آپدیت',
    desc_en: 'Prevents Windows Update from replacing your NVIDIA/AMD drivers with older versions.',
    desc_fa: 'اجازه نمی‌دهد ویندوز آپدیت نسخه قدیمی درایور گرافیک را روی درایور جدید شما نصب کند.',
    services: [],
    actions: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate', name: 'ExcludeWUDriversInQualityUpdate', value_type: 'DWord', apply_value: '1', revert_value: null }
    ]
  }
];

export const CURATED_SERVICES: ServiceCatalogDef[] = [
  { name: 'DiagTrack', risk: 'safe', recommended: 'Disabled', title_en: 'Connected User Experiences & Telemetry', title_fa: 'سرویس اصلی تله‌متری ویندوز (DiagTrack)', desc_en: 'Transmits Windows diagnostic telemetry to Microsoft.', desc_fa: 'داده‌های تشخیصی و نحوه استفاده از ویندوز را ارسال می‌کند.' },
  { name: 'dmwappushservice', risk: 'safe', recommended: 'Disabled', title_en: 'WAP Push Message Routing', title_fa: 'سرویس مکمل تله‌متری (WAP Push)', desc_en: 'Companion telemetry routing service.', desc_fa: 'سرویس مکمل تله‌متری در پس‌زمینه.' },
  { name: 'MapsBroker', risk: 'safe', recommended: 'Manual', title_en: 'Downloaded Maps Manager', title_fa: 'مدیریت نقشه‌های آفلاین (MapsBroker)', desc_en: 'Updates offline Bing Maps in background.', desc_fa: 'نقشه‌های آفلاین ویندوز را در پس‌زمینه آپدیت می‌کند.' },
  { name: 'WerSvc', risk: 'safe', recommended: 'Disabled', title_en: 'Windows Error Reporting', title_fa: 'گزارش خطای ویندوز (WER)', desc_en: 'Creates and uploads crash reports.', desc_fa: 'گزارش کرش برنامه‌ها را جمع‌آوری و ارسال می‌کند.' },
  { name: 'RemoteRegistry', risk: 'safe', recommended: 'Disabled', title_en: 'Remote Registry', title_fa: 'دسترسی از راه دور به رجیستری', desc_en: 'Allows remote network registry edits (disable for security).', desc_fa: 'اجازه ویرایش رجیستری از شبکه؛ غیرفعال کردنش امنیت را بالا می‌برد.' },
  { name: 'Fax', risk: 'safe', recommended: 'Disabled', title_en: 'Windows Fax Service', title_fa: 'سرویس فکس ویندوز', desc_en: 'Telephone modem fax service.', desc_fa: 'فقط برای مودم فکس تلفنی.' },
  { name: 'CscService', risk: 'safe', recommended: 'Disabled', title_en: 'Offline Files', title_fa: 'سرویس فایل‌های آفلاین شبکه (CscService)', desc_en: 'Network share offline caching (WinUtil preset).', desc_fa: 'کش فایل‌های اشتراکی شبکه؛ در سیستم‌های خانگی بی‌استفاده است.' },
  { name: 'SysMain', risk: 'caution', recommended: 'Manual', title_en: 'SysMain (Superfetch)', title_fa: 'سرویس پیش‌بارگذاری SysMain', desc_en: 'Preloads apps into RAM; safe to disable on fast SSDs.', desc_fa: 'روی SSDهای سریع غیرفعال کردنش فشار دیسک و رم را کم می‌کند.' },
  { name: 'WSearch', risk: 'caution', recommended: 'Manual', title_en: 'Windows Search Indexer', title_fa: 'ایندکس‌کننده جستجوی ویندوز', desc_en: 'Background disk indexing (slower Explorer search if disabled).', desc_fa: 'غیرفعال کردنش مصرف دیسک را کم می‌کند اما جستجوی اکسپلورر کند می‌شود.' },
  { name: 'Spooler', risk: 'caution', recommended: 'Manual', title_en: 'Print Spooler', title_fa: 'سرویس پرینتر (Print Spooler)', desc_en: 'Required for physical printers and Print to PDF.', desc_fa: 'اگر پرینتر یا Print to PDF استفاده می‌کنید خاموش نکنید.' },
  { name: 'bthserv', risk: 'caution', recommended: 'Manual', title_en: 'Bluetooth Support Service', title_fa: 'سرویس بلوتوث ویندوز', desc_en: 'Required for Bluetooth headsets & controllers.', desc_fa: 'فقط اگر از بلوتوث استفاده نمی‌کنید غیرفعال کنید.' }
];

export const CLEANER_TARGETS: CleanerDef[] = [
  { id: 'user_temp', risk: 'safe', title_en: 'User Temporary Files (%TEMP%)', title_fa: 'فایل‌های موقت کاربر (%TEMP%)', desc_en: 'Temporary installer and app scratch files.', desc_fa: 'فایل‌های موقت باقی‌مانده از نصب و اجرای برنامه‌ها.' },
  { id: 'win_temp', risk: 'safe', title_en: 'Windows System Temp', title_fa: 'فایل‌های موقت سیستم (Windows\\Temp)', desc_en: 'Temporary files created by Windows services.', desc_fa: 'فایل‌های موقت سرویس‌های سیستمی ویندوز.' },
  { id: 'win_update_cache', risk: 'safe', title_en: 'Windows Update Download Cache', title_fa: 'کش دانلودهای قدیمی ویندوز آپدیت', desc_en: 'Old update installers inside SoftwareDistribution\\Download.', desc_fa: 'فایل‌های نصبی باقی‌مانده از آپدیت‌های قبلی ویندوز.' },
  { id: 'shader_cache', risk: 'safe', title_en: 'GPU Shader Cache (DX / NVIDIA / AMD / Intel)', title_fa: 'کش شیدر کارت گرافیک (DX / NVIDIA / AMD / Intel)', desc_en: 'Compiled GPU shaders; safe to clear and rebuilds automatically.', desc_fa: 'پاک کردن آن امن است و در بازی‌ها دوباره تمیز ساخته می‌شود.' },
  { id: 'crash_dumps', risk: 'safe', title_en: 'Crash Dumps & Error Reports', title_fa: 'گزارش‌های کرش و فایل‌های Dump', desc_en: 'Memory dump files created when apps crash.', desc_fa: 'فایل‌های حجیم گزارش خطای کرش برنامه‌ها.' },
  { id: 'browser_cache', risk: 'safe', title_en: 'Browser Disk Cache (Chrome / Edge / Brave / Firefox / Opera)', title_fa: 'کش مرورگرها (بدون دست زدن به رمزها و کوکی‌ها)', desc_en: 'Clears ONLY temporary web cache. Passwords, logins & cookies are untouched.', desc_fa: 'فقط کش موقت صفحات وب را پاک می‌کند؛ رمزها و کوکی‌ها کاملاً دست‌نخورده می‌مانند.' },
  { id: 'apps_cache', risk: 'safe', title_en: 'Discord & Steam Web Cache', title_fa: 'کش سنگین Discord و Steam', desc_en: 'Clears cached images/web files in Discord & Steam without logging you out.', desc_fa: 'کش تصاویر دیسکورد و مرورگر استیم را بدون خروج از حساب پاک می‌کند.' },
  { id: 'prefetch', risk: 'caution', title_en: 'Windows Prefetch Cache', title_fa: 'فایل‌های Prefetch ویندوز', desc_en: 'App launch trace cache; Windows recreates fresh entries.', desc_fa: 'فایل‌های پیش‌خوانی برنامه‌ها؛ پاک‌سازی دوره‌ای آن امن است.' },
  { id: 'recycle_bin', risk: 'caution', title_en: 'Empty Recycle Bin', title_fa: 'تخلیه کامل سطل زباله (Recycle Bin)', desc_en: 'Permanently empties the Windows Recycle Bin.', desc_fa: 'فایل‌های داخل سطل زباله ویندوز را به‌طور دائم حذف می‌کند.' }
];
