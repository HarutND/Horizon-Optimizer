export type RiskLevel = 'safe' | 'caution';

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
  cpu_freq_mhz: number;
  gpu_name: string;
  gpu_vram_gb: number;
  gpu_driver: string;
  gpu_vendor: string;
  ram_total_gb: number;
  ram_speed_mhz: string;
  motherboard: string;
  bios_version: string;
  os_name: string;
  os_build: string;
  is_win11: boolean;
  is_laptop: boolean;
  primary_storage_type: string;
  disks: string[];
  tier: 'enthusiast' | 'mid' | 'budget';
  is_admin: boolean;
}

export interface TweakDef {
  id: string;
  category: 'privacy' | 'performance' | 'ui' | 'updates';
  risk: RiskLevel;
  os: string;
  hw_rule: string;
  title_fa: string;
  title_en: string;
  what_fa: string;
  what_en: string;
  long_term_fa: string;
  long_term_en: string;
  ms_behavior_fa: string;
  ms_behavior_en: string;
  actions: RegistryActionDef[];
}

export interface ServiceExpertDef {
  name: string;
  risk: RiskLevel;
  recommended: 'Manual' | 'Disabled';
  hw_rule: string;
  title_fa: string;
  title_en: string;
  what_fa: string;
  what_en: string;
  long_term_fa: string;
  long_term_en: string;
  ms_behavior_fa: string;
}

export interface BloatAppDef {
  id: string;
  group: 'safe' | 'caution' | 'promo';
  name_fa: string;
  name_en: string;
  what_fa: string;
  long_term_fa: string;
}

export interface StartupKbDef {
  match: string[];
  impact: 'high' | 'medium' | 'low';
  safe_disable: boolean;
  what_fa: string;
  off_fa: string;
  on_fa: string;
}

export interface HwVerdict {
  level: 'recommended' | 'minimal' | 'avoid' | 'optional';
  badge_fa: string;
  badge_en: string;
  reason_fa: string;
  reason_en: string;
}

export const TWEAKS_CATALOG: TweakDef[] = [
  {
    "id": "telemetry",
    "category": "privacy",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "توقف تله‌متری و ارسال داده‌های مصرفی به مایکروسافت",
    "title_en": "Disable Windows Diagnostic Telemetry",
    "what_fa": "سرویس گزارش‌دهی پس‌زمینه ویندوز را به حداقل می‌رساند تا آمار برنامه‌هایی که باز می‌کنید، جستجوها و الگوی مصرف شما مدام به سرورهای مایکروسافت ارسال نشود.",
    "what_en": "Minimizes background diagnostic and usage data uploaded to Microsoft servers.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: هیچ کندی یا خرابی بلندمدتی ایجاد نمی‌کند. روی سیستم‌های ضعیف کمی فعالیت پس‌زمینه دیسک و اینترنت را کم می‌کند. تنها اثرش این است که عضویت در نسخه‌های آزمایشی Windows Insider غیرفعال می‌شود.",
    "long_term_en": "1-2 Month Impact: Zero long-term slowdown or instability. Only disables Windows Insider beta enrollment.",
    "ms_behavior_fa": "رفتار مایکروسافت: این تنظیم از طریق کلید رسمی Policy اعمال می‌شود، اما در آپدیت‌های سالانه (مثل 24H2/25H2) ممکن است برخی کلیدهای حریم خصوصی ریست شوند.",
    "ms_behavior_en": "Microsoft Behavior: Applied via official Policy keys; major annual feature updates may reset sub-keys.",
    "actions": [
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection",
        "name": "AllowTelemetry",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      },
      {
        "path": "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo",
        "name": "Enabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": "1"
      },
      {
        "path": "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy",
        "name": "TailoredExperiencesWithDiagnosticDataEnabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": "1"
      }
    ]
  },
  {
    "id": "activity_history",
    "category": "privacy",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "توقف ثبت تاریخچه فعالیت‌ها (Activity History)",
    "title_en": "Disable Activity History Upload",
    "what_fa": "جلوی ذخیره و آپلود فهرست فایل‌ها، سایت‌ها و برنامه‌هایی که روزانه باز می‌کنید را می‌گیرد، بدون اینکه به تاریخچه کلیپ‌بورد (Win+V) آسیبی بزند.",
    "what_en": "Stops Windows from publishing or uploading user activities while preserving clipboard history.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: کاملاً بی‌خطر است و هیچ افت سرعتی ایجاد نمی‌کند. فقط همگام‌سازی تاریخچه بین چند کامپیوتر با یک اکانت مایکروسافت قطع می‌شود.",
    "long_term_en": "1-2 Month Impact: Completely safe long-term. Only turns off cross-device timeline sync.",
    "ms_behavior_fa": "رفتار مایکروسافت: به کلید Policy احترام می‌گذارد و خودکار آن را برنمی‌گرداند.",
    "ms_behavior_en": "Microsoft Behavior: Group Policy keys persist reliably across monthly updates.",
    "actions": [
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System",
        "name": "PublishUserActivities",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      },
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System",
        "name": "UploadUserActivities",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      }
    ]
  },
  {
    "id": "consumer_features",
    "category": "privacy",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "مسدودسازی نصب خودکار اپ‌های تبلیغاتی استور",
    "title_en": "Block Silent Promoted App Installs",
    "what_fa": "مانع می‌شود ویندوز بدون اجازه شما بازی‌ها و اپ‌های تبلیغاتی (مثل Candy Crush یا TikTok) را بی‌صدا در منوی استارت نصب کند.",
    "what_en": "Stops Windows ContentDeliveryManager from silently installing promoted apps and Start ads.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: یکی از بهترین تنظیمات بلندمدت است؛ مانع شلوغ شدن و کند شدن تدریجی ویندوز بعد از چند ماه می‌شود.",
    "long_term_en": "1-2 Month Impact: Prevents gradual bloat accumulation over months with zero side effects.",
    "ms_behavior_fa": "رفتار مایکروسافت: مایکروسافت گاهی با نام‌های کلید جدید در ContentDeliveryManager پیشنهادها را برمی‌گرداند، اما کلید CloudContent جلوی بخش اصلی را می‌گیرد.",
    "ms_behavior_en": "Microsoft Behavior: CloudContent policy blocks the bulk of silent promotions.",
    "actions": [
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent",
        "name": "DisableWindowsConsumerFeatures",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      },
      {
        "path": "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager",
        "name": "SilentInstalledAppsEnabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": "1"
      }
    ]
  },
  {
    "id": "delivery_opt",
    "category": "performance",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "توقف آپلود آپدیت‌های ویندوز برای دیگران (P2P)",
    "title_en": "Disable Delivery Optimization (P2P Upload)",
    "what_fa": "به‌طور پیش‌فرض ویندوز از اینترنت شما مثل تورنت استفاده می‌کند تا فایل‌های آپدیت را برای کامپیوترهای دیگر بفرستد. این گزینه آپلود مخفی را قطع می‌کند.",
    "what_en": "Stops Windows from using your upload bandwidth to distribute updates to other PCs.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: هیچ اثر منفی روی آپدیت شدن سیستم شما ندارد و پینگ بازی‌های آنلاین را پایدارتر نگه می‌دارد.",
    "long_term_en": "1-2 Month Impact: Safe permanently; keeps online gaming ping consistent.",
    "ms_behavior_fa": "رفتار مایکروسافت: به‌عنوان یک سیاست رسمی شبکه پایدار می‌ماند.",
    "ms_behavior_en": "Microsoft Behavior: Official enterprise policy, stays respected.",
    "actions": [
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization",
        "name": "DODownloadMode",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      }
    ]
  },
  {
    "id": "bing_search",
    "category": "privacy",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "حذف جستجوی آنلاین Bing از منوی استارت",
    "title_en": "Disable Bing Web Search in Start Menu",
    "what_fa": "وقتی در منوی استارت اسم برنامه‌ای را تایپ می‌کنید، ویندوز آن را به Bing می‌فرستد و باعث مکث می‌شود. این گزینه جستجو را کاملاً محلی و فوری می‌کند.",
    "what_en": "Makes Start Menu search local-only and instant without sending queries to Bing.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: کاملاً امن است و سرعت باز شدن نتایج استارت را روی هر سیستمی بهتر می‌کند.",
    "long_term_en": "1-2 Month Impact: Safe long-term; noticeably snappier Start Menu typing.",
    "ms_behavior_fa": "رفتار مایکروسافت: پایدار است و با آپدیت‌های معمولی تغییر نمی‌کند.",
    "ms_behavior_en": "Microsoft Behavior: Stable under Explorer policy.",
    "actions": [
      {
        "path": "HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer",
        "name": "DisableSearchBoxSuggestions",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      },
      {
        "path": "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search",
        "name": "BingSearchEnabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": "1"
      }
    ]
  },
  {
    "id": "windows_ai_policy",
    "category": "privacy",
    "risk": "safe",
    "os": "Win 11",
    "hw_rule": "always_good",
    "title_fa": "غیرفعال‌سازی Copilot و هوش مصنوعی Notepad/Recall",
    "title_en": "Disable Windows Copilot & AI Components Policy",
    "what_fa": "اجرای خودکار Copilot و قابلیت‌های AI داخل Notepad را از طریق کلیدهای رسمی Policy خاموش می‌کند بدون اینکه فایل‌های سیستمی ویندوز را تخریب کند.",
    "what_en": "Turns off Copilot and Notepad AI features via official Group Policy without breaking system packages.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: برخلاف اسکریپت‌های خشن که بسته‌های هسته‌ای ویندوز را پاک می‌کنند و بعد از ۲ ماه باعث ارور در Windows Update می‌شوند، این روش کاملاً تمیز و بدون ریسک است.",
    "long_term_en": "1-2 Month Impact: Much safer than forceful package deletion which can break Windows Updates months later.",
    "ms_behavior_fa": "رفتار مایکروسافت: مایکروسافت ممکن است در آپدیت‌های بزرگ آیکون جدیدی اضافه کند اما این Policy مانع اجرای پس‌زمینه می‌شود.",
    "ms_behavior_en": "Microsoft Behavior: Policy-based disable survives cumulative updates cleanly.",
    "actions": [
      {
        "path": "HKCU:\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot",
        "name": "TurnOffWindowsCopilot",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      },
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\WindowsNotepad",
        "name": "DisableAIFeatures",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      }
    ]
  },
  {
    "id": "edge_debloat",
    "category": "privacy",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "سبک‌سازی و حذف تبلیغات Microsoft Edge",
    "title_en": "Microsoft Edge — Debloat Telemetry & Popups",
    "what_fa": "تبلیغات خرید، پاداش‌های مایکروسافت، نوارهای مزاحم، گزارش‌دهی و ساخت خودکار شورتکات دسکتاپ در مرورگر Edge را خاموش می‌کند بدون اینکه خود مرورگر را خراب کند.",
    "what_en": "Disables Edge shopping assistant, rewards, recommendations, and telemetry via official policies.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: کاملاً امن است. حذف کامل Edge گاهی ابزارهای WebView2 یا ویجت‌ها را خراب می‌کند، اما این روش بدون هیچ خطایی مزاحمت‌هایش را صفر می‌کند.",
    "long_term_en": "1-2 Month Impact: Zero breakage (unlike force-removing Edge which can break WebView2 apps).",
    "ms_behavior_fa": "رفتار مایکروسافت: مرورگر Edge به کلیدهای Policies کاملاً پایبند است.",
    "ms_behavior_en": "Microsoft Behavior: Officially supported enterprise Edge policies.",
    "actions": [
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge",
        "name": "ShowRecommendationsEnabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      },
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge",
        "name": "EdgeShoppingAssistantEnabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      },
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge",
        "name": "ShowMicrosoftRewards",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      },
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge",
        "name": "PersonalizationReportingEnabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      }
    ]
  },
  {
    "id": "brave_debloat",
    "category": "privacy",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "حذف تبلیغات داخلی، کیف پول و AI مرورگر Brave",
    "title_en": "Brave Browser — Disable Rewards, Wallet & Leo AI",
    "what_fa": "بخش‌های اضافی مرورگر Brave شامل تبلیغات Rewards، کیف پول کریپتو، VPN داخلی و چت Leo AI را غیرفعال می‌کند تا مرورگر سبک‌تر شود.",
    "what_en": "Disables Brave Rewards, Crypto Wallet, VPN prompts, News and Leo AI.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: کاملاً امن و بدون هیچ عارضه‌ای روی بوکمارک‌ها یا اکستنشن‌ها.",
    "long_term_en": "1-2 Month Impact: Completely safe; keeps Brave clean and fast.",
    "ms_behavior_fa": "رفتار برنامه: تنظیمات رسمی Policy مرورگر Brave است و با آپدیت حفظ می‌شود.",
    "ms_behavior_en": "App Behavior: Official Brave policy keys, preserved across updates.",
    "actions": [
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave",
        "name": "BraveRewardsDisabled",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      },
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave",
        "name": "BraveWalletDisabled",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      },
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave",
        "name": "BraveVPNDisabled",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      },
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave",
        "name": "BraveAIChatEnabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      }
    ]
  },
  {
    "id": "game_mode_dvr",
    "category": "performance",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "gaming_all",
    "title_fa": "فعال‌سازی Game Mode + خاموش کردن ضبط پس‌زمینه Game DVR",
    "title_en": "Enable Game Mode & Disable Background Game DVR",
    "what_fa": "اولویت پردازش را به بازی در حال اجرا می‌دهد و ضبط مداوم ویدیوی مخفی در پس‌زمینه (Game DVR) را می‌بندد تا نوسان فریم (Stutter) کمتر شود.",
    "what_en": "Enables Windows Game Mode while turning off background video capture overhead.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: روی سیستم‌های قوی تأثیرش روی میانگین FPS کم است ولی باعث پایداری 1% Low و حذف میکرو-استاتر می‌شود. روی سیستم‌های متوسط/ضعیف تفاوت محسوسی دارد. هیچ آسیبی به ویندوز نمی‌زند.",
    "long_term_en": "1-2 Month Impact: Improves frame-time pacing safely; only disables Win+Alt+R Xbox recording (OBS/NVIDIA unaffected).",
    "ms_behavior_fa": "رفتار مایکروسافت: پایدار است؛ با نصب مجدد Xbox Game Bar ممکن است چک‌باکس DVR برگردد.",
    "ms_behavior_en": "Microsoft Behavior: Stable; reinstalling Game Bar may re-enable user capture flag.",
    "actions": [
      {
        "path": "HKCU:\\Software\\Microsoft\\GameBar",
        "name": "AutoGameModeEnabled",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": "0"
      },
      {
        "path": "HKCU:\\System\\GameConfigStore",
        "name": "GameDVR_Enabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": "1"
      },
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR",
        "name": "AllowGameDVR",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": null
      }
    ]
  },
  {
    "id": "visual_effects_perf",
    "category": "performance",
    "risk": "caution",
    "os": "Win 10 & 11",
    "hw_rule": "budget_only",
    "title_fa": "حذف انیمیشن‌ها و افکت‌های گرافیکی پنجره‌ها",
    "title_en": "Visual Effects — Disable Animations for Performance",
    "what_fa": "سایه پنجره‌ها، انیمیشن باز و بسته شدن، و شفافیت‌های ویندوز را خاموش می‌کند تا فشار روی پردازنده گرافیکی کم شود.",
    "what_en": "Disables window animations, shadows, and taskbar visual transitions.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: اگر کارت گرافیک قوی (مثل RTX یا RX جدید) و رم بالا دارید، این گزینه عملاً ZERO (صفر) تفاوت سرعت واقعی ایجاد می‌کند و فقط ظاهر ویندوز را زشت و خشک می‌کند! فقط روی سیستم‌های قدیمی یا گرافیک آنبورد ضعیف حس می‌شود.",
    "long_term_en": "1-2 Month Impact: On mid/high-end GPUs, gives ZERO measurable speed gain and only makes UI look dated. Useful strictly on weak/old hardware.",
    "ms_behavior_fa": "رفتار مایکروسافت: تغییر ظاهر کاربری است و سیستم را خراب نمی‌کند.",
    "ms_behavior_en": "Microsoft Behavior: Safe user preference, easily reversible.",
    "actions": [
      {
        "path": "HKCU:\\Control Panel\\Desktop\\WindowMetrics",
        "name": "MinAnimate",
        "value_type": "String",
        "apply_value": "0",
        "revert_value": "1"
      },
      {
        "path": "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
        "name": "TaskbarAnimations",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": "1"
      },
      {
        "path": "HKCU:\\Control Panel\\Desktop",
        "name": "MenuShowDelay",
        "value_type": "String",
        "apply_value": "50",
        "revert_value": "400"
      }
    ]
  },
  {
    "id": "disable_bg_apps",
    "category": "performance",
    "risk": "caution",
    "os": "Win 10 & 11",
    "hw_rule": "budget_only",
    "title_fa": "بستن اجرای پس‌زمینه تمام اپ‌های مایکروسافت استور",
    "title_en": "Block UWP / Store Apps in Background",
    "what_fa": "اجازه نمی‌دهد هیچ‌یک از برنامه‌های نصب‌شده از Microsoft Store وقتی پنجره‌شان بسته است در پس‌زمینه رم و پردازنده مصرف کنند.",
    "what_en": "Prevents all Microsoft Store apps from running background tasks while closed.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: روی سیستم‌های با ۳۲ گیگ رم و پردازنده قوی، تفاوت سرعتش تقریباً صفر است؛ اما باعث می‌شود نوتیفیکیشن‌ها، آلارم ساعت ویندوز، واتساپ استور یا Phone Link تا زمانی که بازشان نکنید کار نکنند!",
    "long_term_en": "1-2 Month Impact: Negligible speed gain on 16GB+ RAM PCs, while breaking notifications/alarms for Store apps.",
    "ms_behavior_fa": "رفتار مایکروسافت: پایدار است ولی ممکن است کاربر بعد از چند هفته فراموش کند چرا اعلان برنامه‌ها نمی‌آید.",
    "ms_behavior_en": "Microsoft Behavior: Persists globally for all UWP packages.",
    "actions": [
      {
        "path": "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications",
        "name": "GlobalUserDisabled",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": "0"
      }
    ]
  },
  {
    "id": "disable_hibernation",
    "category": "performance",
    "risk": "caution",
    "os": "Win 10 & 11",
    "hw_rule": "desktop_only",
    "title_fa": "غیرفعال‌سازی Hibernation (آزادسازی چند گیگابایت SSD)",
    "title_en": "Disable Hibernation & Fast Startup File",
    "what_fa": "فایل حجیم hiberfil.sys (معمولاً هم‌اندازه ۴۰٪ رم سیستم، مثلاً ۱۲ تا ۲۵ گیگابایت!) را از درایو C حذف می‌کند.",
    "what_en": "Disables Hibernate mode and reclaims gigabytes of C: drive space held by hiberfil.sys.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: برای کامپیوترهای دسکتاپ عالی است (هم فضا آزاد می‌شود هم مشکلات Fast Startup و کرش درایورها کم می‌شود). اما برای لپ‌تاپ اصلاً توصیه نمی‌شود چون وقتی باتری در حالت Sleep تمام شود، کارهای بازتان می‌پرد.",
    "long_term_en": "1-2 Month Impact: Great for Desktops (fixes Fast Startup glitches & frees GBs). Avoid on laptops using battery sleep.",
    "ms_behavior_fa": "رفتار مایکروسافت: برخی آپدیت‌های بزرگ ممکن است دوباره Fast Startup را روشن کنند.",
    "ms_behavior_en": "Microsoft Behavior: Major Windows feature upgrades occasionally re-enable Fast Startup.",
    "actions": [
      {
        "path": "HKLM:\\System\\CurrentControlSet\\Control\\Session Manager\\Power",
        "name": "HibernateEnabled",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": "1"
      },
      {
        "path": "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FlyoutMenuSettings",
        "name": "ShowHibernateOption",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": "1"
      }
    ]
  },
  {
    "id": "disable_mpo",
    "category": "performance",
    "risk": "caution",
    "os": "Win 10 & 11",
    "hw_rule": "gpu_troubleshoot",
    "title_fa": "رفع چشمک زدن صفحه / صفحه سیاه در مرورگر و بازی (Disable MPO)",
    "title_en": "Disable Multiplane Overlay (MPO Compatibility Fix)",
    "what_fa": "لایه ترکیبی MPO در کارت گرافیک را خاموش می‌کند؛ گاهی روی کارت‌های NVIDIA و AMD هنگام Alt+Tab یا پخش ویدیو در کروم باعث پرش یا سیاه شدن لحظه‌ای تصویر می‌شود.",
    "what_en": "Sets OverlayTestMode=5 to fix GPU flickering, black screens, or Alt+Tab stutter in browsers/games.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: اگر الان مشکل چشمک زدن صفحه، لگ کروم یا سیاه شدن تصویر نداری، اصلاً دستش نزن! روی سیستم سالم نیازی نیست و خاموش کردنش کمی مصرف GPU در دسکتاپ را تغییر می‌دهد.",
    "long_term_en": "1-2 Month Impact: Only apply if you experience flickering/Alt+Tab black screens. Leave default if graphics are already smooth.",
    "ms_behavior_fa": "رفتار مایکروسافت: کلید رسمی DWM است و با آپدیت درایور پاک نمی‌شود.",
    "ms_behavior_en": "Microsoft Behavior: Official DWM compatibility override.",
    "actions": [
      {
        "path": "HKLM:\\SOFTWARE\\Microsoft\\Windows\\Dwm",
        "name": "OverlayTestMode",
        "value_type": "DWord",
        "apply_value": "5",
        "revert_value": null
      }
    ]
  },
  {
    "id": "wpbt_disable",
    "category": "privacy",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "مسدودسازی نصب خودکار نرم‌افزارهای مادربرد از بایوس (WPBT)",
    "title_en": "Disable BIOS Vendor Auto-Install (WPBT)",
    "what_fa": "جلوی قابلیت WPBT بایوس را می‌گیرد که باعث می‌شود برخی مادربردها (مثل ASUS Armoury Crate یا Gigabyte GCC) حتی روی ویندوز نو، خودکار نرم‌افزار سنگین نصب کنند.",
    "what_en": "Prevents motherboard firmware from executing or force-installing vendor bloatware at boot.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: هم از نظر امنیتی عالی است هم مانع نصب برنامه‌های سنگین تبلیغاتی مادربرد می‌شود.",
    "long_term_en": "1-2 Month Impact: Pure security and cleanliness benefit with zero downsides.",
    "ms_behavior_fa": "رفتار مایکروسافت: کلید رسمی کرنل ویندوز است و کاملاً پایدار می‌ماند.",
    "ms_behavior_en": "Microsoft Behavior: Official Session Manager kernel setting.",
    "actions": [
      {
        "path": "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager",
        "name": "DisableWpbtExecution",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      }
    ]
  },
  {
    "id": "classic_menu",
    "category": "ui",
    "risk": "safe",
    "os": "Win 11",
    "hw_rule": "always_good",
    "title_fa": "بازگرداندن منوی کلیک راست کامل (کلاسیک) در ویندوز ۱۱",
    "title_en": "Restore Classic Full Right-Click Menu (Win 11)",
    "what_fa": "منوی خلاصه‌شده ویندوز ۱۱ را برمی‌گرداند به منوی کامل کلاسیک تا دیگر مجبور نباشید هر بار روی Show more options کلیک کنید.",
    "what_en": "Restores the full classic context menu in File Explorer immediately on right-click.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: کاملاً بی‌خطر است و فقط روی راحتی کار شما اثر مثبت دارد. نیاز به ریستارت اکسپلورر دارد.",
    "long_term_en": "1-2 Month Impact: Zero performance or stability risk; purely improves workflow.",
    "ms_behavior_fa": "رفتار مایکروسافت: پایدار است و به‌سادگی قابل بازگشت.",
    "ms_behavior_en": "Microsoft Behavior: User-level CLSID override, fully reversible.",
    "actions": [
      {
        "path": "HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32",
        "name": "(default)",
        "value_type": "String",
        "apply_value": "",
        "revert_value": null
      }
    ]
  },
  {
    "id": "end_task_taskbar",
    "category": "ui",
    "risk": "safe",
    "os": "Win 11",
    "hw_rule": "always_good",
    "title_fa": "افزودن گزینه End Task به کلیک راست تسک‌بار",
    "title_en": "Enable Right-Click \"End Task\" on Taskbar",
    "what_fa": "یک دکمه مستقیم End Task به کلیک راست روی آیکون برنامه‌ها در تسک‌بار اضافه می‌کند تا برنامه‌های هنگ‌کرده را بدون باز کردن Task Manager ببندید.",
    "what_en": "Adds a convenient End Task button when right-clicking running apps on the taskbar.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: قابلیت رسمی خود ویندوز ۱۱ است و هیچ اثر منفی ندارد.",
    "long_term_en": "1-2 Month Impact: Native Windows 11 developer setting; zero downside.",
    "ms_behavior_fa": "رفتار مایکروسافت: بخشی از تنظیمات رسمی ویندوز ۱۱ است.",
    "ms_behavior_en": "Microsoft Behavior: Native supported toggle.",
    "actions": [
      {
        "path": "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings",
        "name": "TaskbarEndTask",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      }
    ]
  },
  {
    "id": "explorer_polish",
    "category": "ui",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "نمایش پسوند فایل‌ها + باز شدن مستقیم اکسپلورر در This PC",
    "title_en": "Show File Extensions & Open Explorer to This PC",
    "what_fa": "پسوند واقعی فایل‌ها (.exe, .mp3, .zip) را نمایش می‌دهد (امنیت در برابر فایل‌های جعلی) و File Explorer را مستقیم روی This PC باز می‌کند.",
    "what_en": "Shows known file extensions for safety and launches File Explorer directly to This PC.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: کاملاً امن و بسیار کاربردی.",
    "long_term_en": "1-2 Month Impact: Completely safe productivity upgrade.",
    "ms_behavior_fa": "رفتار مایکروسافت: تنظیم استاندارد کاربر است و هرگز خراب نمی‌شود.",
    "ms_behavior_en": "Microsoft Behavior: Standard Explorer user settings.",
    "actions": [
      {
        "path": "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
        "name": "HideFileExt",
        "value_type": "DWord",
        "apply_value": "0",
        "revert_value": "1"
      },
      {
        "path": "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
        "name": "LaunchTo",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": "2"
      }
    ]
  },
  {
    "id": "no_auto_reboot",
    "category": "updates",
    "risk": "safe",
    "os": "Win 10 & 11",
    "hw_rule": "always_good",
    "title_fa": "جلوگیری از ریستارت خودکار ویندوز وسط کار پس از آپدیت",
    "title_en": "Prevent Forced Auto-Reboot After Windows Updates",
    "what_fa": "آپدیت‌های امنیتی ویندوز مثل قبل نصب می‌شوند، اما ویندوز اجازه ندارد وقتی پای سیستم هستید ناگهانی سیستم را ریستارت کند.",
    "what_en": "Keeps security updates working while stopping Windows from forcibly restarting while logged in.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: بسیار امن‌تر از خاموش کردن کامل Windows Update است! خاموش کردن کامل آپدیت بعد از چند ماه باعث خرابی استور، درایورها و آسیب‌پذیری امنیتی می‌شود، اما این گزینه فقط کنترل ریستارت را دست شما می‌دهد.",
    "long_term_en": "1-2 Month Impact: Keeps Windows healthy & secure long-term without unexpected reboots.",
    "ms_behavior_fa": "رفتار مایکروسافت: سیاست رسمی Windows Update و کاملاً پایدار.",
    "ms_behavior_en": "Microsoft Behavior: Official WindowsUpdate AU policy.",
    "actions": [
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU",
        "name": "NoAutoRebootWithLoggedOnUsers",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      }
    ]
  },
  {
    "id": "exclude_wu_drivers",
    "category": "updates",
    "risk": "caution",
    "os": "Win 10 & 11",
    "hw_rule": "gaming_all",
    "title_fa": "جلوگیری از جایگزینی درایور کارت گرافیک توسط ویندوز آپدیت",
    "title_en": "Stop Windows Update Overwriting GPU Drivers",
    "what_fa": "مانع می‌شود Windows Update روی درایور جدید AMD یا NVIDIA شما یک نسخه قدیمی‌تر نصب کند و باعث کرش پنل گرافیک شود.",
    "what_en": "Prevents Windows Update from overwriting newer NVIDIA/AMD drivers with older WHQL builds.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: برای سیستم‌های گیمینگ (مخصوصاً AMD Radeon) نجات‌بخش است! فقط یادتان باشد درایورهای جدید را از بخش «آپدیت و دانلود منیجر» خودمان یا سایت رسمی بگیرید.",
    "long_term_en": "1-2 Month Impact: Essential for gaming PCs (especially AMD). You manage GPU updates manually.",
    "ms_behavior_fa": "رفتار مایکروسافت: معمولاً پایدار است مگر در نصب نسخه جدید ویندوز.",
    "ms_behavior_en": "Microsoft Behavior: Respected on Pro/Enterprise and most Home builds.",
    "actions": [
      {
        "path": "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate",
        "name": "ExcludeWUDriversInQualityUpdate",
        "value_type": "DWord",
        "apply_value": "1",
        "revert_value": null
      }
    ]
  }
];
export const SERVICES_CATALOG: ServiceExpertDef[] = [
  {
    "name": "DiagTrack",
    "risk": "safe",
    "recommended": "Disabled",
    "hw_rule": "always_good",
    "title_fa": "سرویس تله‌متری ویندوز (Connected User Experiences)",
    "title_en": "Connected User Experiences & Telemetry (DiagTrack)",
    "what_fa": "این سرویس آمار استفاده از برنامه‌ها، خطاها و رفتار سیستم را جمع می‌کند و در پس‌زمینه برای مایکروسافت می‌فرستد.",
    "what_en": "Collects and transmits system usage and diagnostic telemetry to Microsoft in the background.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: خاموش کردنش کاملاً امن است و هیچ کندی بلندمدتی ندارد. فقط قابلیت Diagnostics & Feedback در تنظیمات ویندوز غیرفعال می‌شود.",
    "long_term_en": "1-2 Month Impact: Completely safe long-term; zero stability regression.",
    "ms_behavior_fa": "رفتار مایکروسافت: در آپدیت‌های بزرگ (Feature Updates) مایکروسافت گاهی این سرویس را دوباره Automatic می‌کند."
  },
  {
    "name": "SysMain",
    "risk": "caution",
    "recommended": "Manual",
    "hw_rule": "ssd_vs_hdd",
    "title_fa": "سرویس پیش‌بارگذاری برنامه‌ها در رم (SysMain / Superfetch)",
    "title_en": "SysMain (Superfetch App Preloader)",
    "what_fa": "الگوی کار شما را یاد می‌گیرد و برنامه‌هایی که زیاد باز می‌کنید را پیشاپیش داخل فضای خالی رم بارگذاری می‌کند تا سریع‌تر باز شوند.",
    "what_en": "Preloads frequently used apps into unused RAM to speed up launches.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: چرا خیلی‌ها بعد از ۲ ماه حس می‌کنند ویندوز کند شده؟ چون اگر هارد HDD یا رم کم دارید، خاموش کردنش باعث می‌شود هر بار باز کردن برنامه‌ها از صفر و کند باشد! اما روی NVMe SSD با رم ۱۶–۳۲ گیگ، گذاشتنش روی Manual یا روشن بودنش تفاوت خاصی ندارد (مگر اینکه درگیری دیسک ۱۰۰٪ داشته باشید).",
    "long_term_en": "1-2 Month Impact: On HDDs, disabling makes app launches sluggish over time. On fast NVMe SSDs, impact is tiny—disable only if you see 100% disk spikes.",
    "ms_behavior_fa": "رفتار مایکروسافت: به‌ندرت خودکار تغییر می‌کند، اما روی SSD جدید معمولاً بهتر است دست نزنید مگر مشکل دیسک داشته باشید."
  },
  {
    "name": "WSearch",
    "risk": "caution",
    "recommended": "Manual",
    "hw_rule": "ssd_vs_hdd",
    "title_fa": "سرویس فهرست‌بندی جستجوی ویندوز (Windows Search)",
    "title_en": "Windows Search Indexer (WSearch)",
    "what_fa": "نام و محتوای فایل‌های هارد شما را در پس‌زمینه فهرست (Index) می‌کند تا وقتی در پوشه‌ها یا استارت دنبال فایلی می‌گردید، فوری پیدا شود.",
    "what_en": "Continuously indexes local files and emails so Explorer and Start Menu searches stay instant.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: یکی از دلایل اصلی نارضایتی بعد از بهینه‌سازی! با خاموش کردنش، هر بار جستجو در File Explorer یا Outlook به‌شدت کند می‌شود (دقیقه‌ها طول می‌کشد). روی سیستم‌های با SSD و پردازنده قوی، خاموش کردنش تقریباً هیچ افزایشی در FPS ندارد و فقط تجربه کار با ویندوز را خراب می‌کند.",
    "long_term_en": "1-2 Month Impact: Major cause of \"Windows feels broken later\". File Explorer search becomes painfully slow. Never disable on modern SSD PCs unless you use Everything Search.",
    "ms_behavior_fa": "رفتار مایکروسافت: ویندوز ممکن است اخطار \"Search indexing is turned off\" در اکسپلورر نشان دهد."
  },
  {
    "name": "MapsBroker",
    "risk": "safe",
    "recommended": "Disabled",
    "hw_rule": "always_good",
    "title_fa": "مدیریت نقشه‌های آفلاین (Downloaded Maps Manager)",
    "title_en": "Downloaded Maps Manager (MapsBroker)",
    "what_fa": "نقشه‌های آفلاین برنامه Windows Maps را در پس‌زمینه آپدیت می‌کند.",
    "what_en": "Downloads updates for offline Bing Maps in the background.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: هیچ اثر منفی بلندمدتی ندارد (مگر اینکه از برنامه نقشه ویندوز استفاده کنید).",
    "long_term_en": "1-2 Month Impact: Zero side effects unless you use Windows Maps.",
    "ms_behavior_fa": "رفتار مایکروسافت: پس از غیرفعال‌سازی پایدار می‌ماند."
  },
  {
    "name": "WerSvc",
    "risk": "safe",
    "recommended": "Manual",
    "hw_rule": "always_good",
    "title_fa": "گزارش خطای ویندوز (Windows Error Reporting)",
    "title_en": "Windows Error Reporting (WerSvc)",
    "what_fa": "هر وقت برنامه‌ای کرش کند، گزارش حجیم می‌سازد و برای مایکروسافت می‌فرستد.",
    "what_en": "Creates crash reports and sends error diagnostics to Microsoft when apps crash.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: قرار دادن روی Manual کاملاً امن است و مانع پر شدن هارد با فایل‌های Dump می‌شود.",
    "long_term_en": "1-2 Month Impact: Safe on Manual; prevents crash dump buildup.",
    "ms_behavior_fa": "رفتار مایکروسافت: روی Manual بدون مشکل باقی می‌ماند."
  },
  {
    "name": "Spooler",
    "risk": "caution",
    "recommended": "Manual",
    "hw_rule": "printer_warn",
    "title_fa": "سرویس پرینتر (Print Spooler)",
    "title_en": "Print Spooler",
    "what_fa": "صف چاپ پرینترهای فیزیکی و همچنین قابلیت «Microsoft Print to PDF» را مدیریت می‌کند.",
    "what_en": "Manages physical printers and Microsoft Print to PDF.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: اگر این سرویس را خاموش کنید، حتی خروجی گرفتن PDF از کروم/ورد هم از کار می‌افتد! مصرف رمش بسیار ناچیز است؛ اگر پرینتر یا Print to PDF لازم دارید روی Automatic نگه دارید.",
    "long_term_en": "1-2 Month Impact: Disabling breaks \"Print to PDF\" as well as real printers. Very low RAM cost—only disable if you never print.",
    "ms_behavior_fa": "رفتار مایکروسافت: پایدار می‌ماند."
  },
  {
    "name": "RemoteRegistry",
    "risk": "safe",
    "recommended": "Disabled",
    "hw_rule": "always_good",
    "title_fa": "ویرایش رجیستری از راه دور (Remote Registry)",
    "title_en": "Remote Registry",
    "what_fa": "به کامپیوترهای دیگر در شبکه اجازه می‌دهد رجیستری سیستم شما را از راه دور ویرایش کنند.",
    "what_en": "Allows remote network machines to modify your Windows Registry.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: خاموش کردنش امنیت کامپیوتر خانگی را بالاتر می‌برد و هیچ مشکلی ایجاد نمی‌کند.",
    "long_term_en": "1-2 Month Impact: Pure security benefit on home PCs.",
    "ms_behavior_fa": "رفتار مایکروسافت: روی ویندوز خانگی معمولاً از قبل Disabled است."
  },
  {
    "name": "Fax",
    "risk": "safe",
    "recommended": "Disabled",
    "hw_rule": "always_good",
    "title_fa": "سرویس فکس تلفنی (Windows Fax)",
    "title_en": "Windows Fax Service",
    "what_fa": "مربوط به ارسال و دریافت فکس از طریق مودم خط تلفن قدیمی است.",
    "what_en": "Legacy dial-up telephone fax service.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: هیچ اثر منفی ندارد.",
    "long_term_en": "1-2 Month Impact: Zero downsides.",
    "ms_behavior_fa": "رفتار مایکروسافت: پایدار می‌ماند."
  },
  {
    "name": "XblAuthManager",
    "risk": "caution",
    "recommended": "Manual",
    "hw_rule": "gaming_warn",
    "title_fa": "سرویس ورود حساب اکس‌باکس (Xbox Live Auth)",
    "title_en": "Xbox Live Auth Manager",
    "what_fa": "ورود به اکانت شما در بازی‌های PC Game Pass، ماینکرفت، فورزا و Microsoft Store را انجام می‌دهد.",
    "what_en": "Handles sign-in for Xbox App, PC Game Pass, Minecraft, and Forza.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: خاموش کردنش یکی از رایج‌ترین علت‌های باز نشدن بازی‌های استور و ارورهای عجیب چند ماه بعد است! بهترین حالتش همان Manual است (وقتی بازی نمی‌کنید اصلاً اجرا نمی‌شود).",
    "long_term_en": "1-2 Month Impact: Disabling breaks Game Pass/Minecraft login later. Keep on Manual (uses 0% CPU when idle).",
    "ms_behavior_fa": "رفتار مایکروسافت: با باز کردن اپ Xbox تلاش می‌کند دوباره فعال شود."
  },
  {
    "name": "bthserv",
    "risk": "caution",
    "recommended": "Manual",
    "hw_rule": "always_caution",
    "title_fa": "سرویس بلوتوث ویندوز (Bluetooth Support)",
    "title_en": "Bluetooth Support Service",
    "what_fa": "اتصال هدفون، ایرپاد، دسته بازی و موس بلوتوثی را مدیریت می‌کند.",
    "what_en": "Handles Bluetooth headphones, controllers, and peripherals.",
    "long_term_fa": "پیامد ۱ تا ۲ ماه بعد: روی Manual هیچ منبعی مصرف نمی‌کند؛ فقط اگر روی کیس دسکتاپ اصلاً دانگل بلوتوث ندارید خاموشش کنید.",
    "long_term_en": "1-2 Month Impact: On Manual it sleeps until needed. Only disable if your PC has no Bluetooth.",
    "ms_behavior_fa": "رفتار مایکروسافت: پایدار است."
  }
];
export const BLOAT_CATALOG: BloatAppDef[] = [
  {
    "id": "Clipchamp.Clipchamp",
    "group": "safe",
    "name_fa": "ویرایشگر ویدیو Clipchamp",
    "name_en": "Microsoft Clipchamp",
    "what_fa": "ویرایشگر ویدیوی تحت وب پیش‌فرض ویندوز ۱۱.",
    "long_term_fa": "حذفش ۱۰۰٪ امن است و هیچ تداخلی با ویندوز ندارد."
  },
  {
    "id": "Microsoft.BingNews",
    "group": "safe",
    "name_fa": "اخبار مایکروسافت (Bing News)",
    "name_en": "Microsoft News",
    "what_fa": "نمایش اخبار MSN و مصرف اینترنت در پس‌زمینه.",
    "long_term_fa": "حذفش کاملاً امن است و رم آزاد می‌کند."
  },
  {
    "id": "Microsoft.BingWeather",
    "group": "safe",
    "name_fa": "هواشناسی (MSN Weather)",
    "name_en": "MSN Weather",
    "what_fa": "برنامه آب‌وهوای پیش‌فرض متصل به Bing.",
    "long_term_fa": "اگر استفاده نمی‌کنید حذفش کاملاً امن است."
  },
  {
    "id": "Microsoft.MicrosoftSolitaireCollection",
    "group": "safe",
    "name_fa": "مجموعه بازی Solitaire",
    "name_en": "Solitaire Collection",
    "what_fa": "بازی‌های کارتی تبلیغاتی پیش‌فرض.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "Microsoft.549981C3F5F10",
    "group": "safe",
    "name_fa": "کورتانا قدیمی (Cortana)",
    "name_en": "Cortana (Discontinued)",
    "what_fa": "دستیار صوتی متوقف‌شده مایکروسافت.",
    "long_term_fa": "حذفش کاملاً امن و توصیه‌شده است."
  },
  {
    "id": "Microsoft.Getstarted",
    "group": "safe",
    "name_fa": "راهنمای شروع ویندوز (Tips)",
    "name_en": "Windows Tips",
    "what_fa": "کارت‌های آموزشی و تبلیغاتی ویندوز.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "Microsoft.WindowsFeedbackHub",
    "group": "safe",
    "name_fa": "مرکز بازخورد (Feedback Hub)",
    "name_en": "Feedback Hub",
    "what_fa": "برنامه ارسال گزارش خطا به مایکروسافت.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "Microsoft.WindowsMaps",
    "group": "safe",
    "name_fa": "نقشه ویندوز (Maps)",
    "name_en": "Windows Maps",
    "what_fa": "برنامه نقشه قدیمی متوقف‌شده مایکروسافت.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "Microsoft.MicrosoftOfficeHub",
    "group": "safe",
    "name_fa": "پنجره تبلیغاتی Microsoft 365",
    "name_en": "Microsoft 365 Copilot Hub",
    "what_fa": "پنجره تبلیغاتی خرید اشتراک آفیس (ربطی به Word/Excel نصبی ندارد).",
    "long_term_fa": "امن است و به آفیس دسکتاپ شما آسیبی نمی‌زند."
  },
  {
    "id": "Microsoft.Todos",
    "group": "safe",
    "name_fa": "لیست کارها (Microsoft To Do)",
    "name_en": "Microsoft To Do",
    "what_fa": "اپ یادداشت و لیست کارهای ابری.",
    "long_term_fa": "اگر استفاده نمی‌کنید حذفش کاملاً امن است."
  },
  {
    "id": "Microsoft.PowerAutomateDesktop",
    "group": "safe",
    "name_fa": "Power Automate Desktop",
    "name_en": "Power Automate",
    "what_fa": "ابزار اتوماسیون اداری سنگین مایکروسافت.",
    "long_term_fa": "حذفش امن است و فضای قابل‌توجهی آزاد می‌کند."
  },
  {
    "id": "Microsoft.Windows.DevHome",
    "group": "safe",
    "name_fa": "Dev Home (منسوخ)",
    "name_en": "Dev Home (Discontinued)",
    "what_fa": "داشبورد برنامه‌نویسی متوقف‌شده مایکروسافت.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "MicrosoftCorporationII.MicrosoftFamily",
    "group": "safe",
    "name_fa": "کنترل والدین (Family)",
    "name_en": "Microsoft Family",
    "what_fa": "برنامه کنترل زمان صفحه نمایش خانواده.",
    "long_term_fa": "اگر از کنترل والدین استفاده نمی‌کنید حذفش کاملاً امن است."
  },
  {
    "id": "MicrosoftCorporationII.QuickAssist",
    "group": "safe",
    "name_fa": "پشتیبانی از راه دور Quick Assist",
    "name_en": "Quick Assist",
    "what_fa": "ابزار اشتراک صفحه مایکروسافت.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "Microsoft.People",
    "group": "safe",
    "name_fa": "مخاطبین (People)",
    "name_en": "People",
    "what_fa": "دفترچه مخاطبین قدیمی متوقف‌شده.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "Microsoft.MixedReality.Portal",
    "group": "safe",
    "name_fa": "پورتال واقعیت مجازی (VR)",
    "name_en": "Mixed Reality Portal",
    "what_fa": "برنامه هدست‌های قدیمی VR ویندوز.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "Microsoft.YourPhone",
    "group": "caution",
    "name_fa": "اتصال گوشی (Phone Link)",
    "name_en": "Phone Link",
    "what_fa": "اتصال پیامک و تماس گوشی اندروید/آیفون به ویندوز.",
    "long_term_fa": "اگر گوشی وصل نمی‌کنید، حذفش رم پس‌زمینه خوبی آزاد می‌کند."
  },
  {
    "id": "Microsoft.OutlookForWindows",
    "group": "caution",
    "name_fa": "ایمیل Outlook جدید",
    "name_en": "Outlook (New)",
    "what_fa": "نسخه تحت وب ایمیل مایکروسافت با تبلیغات.",
    "long_term_fa": "اگر از جیمیل در مرورگر استفاده می‌کنید حذفش امن است."
  },
  {
    "id": "Microsoft.GamingApp",
    "group": "caution",
    "name_fa": "اپلیکیشن Xbox",
    "name_en": "Xbox App",
    "what_fa": "مرکز بازی‌های PC Game Pass.",
    "long_term_fa": "هشدار: اگر بازی‌های Game Pass یا فورزا/ماینکرفت بازی می‌کنید حذف نکنید!"
  },
  {
    "id": "Microsoft.XboxGamingOverlay",
    "group": "caution",
    "name_fa": "نوار بازی Xbox Game Bar",
    "name_en": "Xbox Game Bar",
    "what_fa": "منوی Win+G حین بازی.",
    "long_term_fa": "هشدار: روی پردازنده‌های جدید AMD X3D و برخی بازی‌ها، حذفش ممکن است باعث افت کارایی یا پیام خطای ms-gamebar شود!"
  },
  {
    "id": "SpotifyAB.SpotifyMusic",
    "group": "promo",
    "name_fa": "اسپاتیفای پیش‌فرض استور",
    "name_en": "Spotify (Store Promo)",
    "what_fa": "نسخه تبلیغاتی استور (اگر استفاده می‌کنید حذف نکنید).",
    "long_term_fa": "در صورت عدم استفاده حذفش امن است."
  },
  {
    "id": "BytedancePte.Ltd.TikTok",
    "group": "promo",
    "name_fa": "تیک‌تاک تبلیغاتی",
    "name_en": "TikTok Promo",
    "what_fa": "اپ تبلیغاتی پیش‌نصب ویندوز.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "king.com.CandyCrushSaga",
    "group": "promo",
    "name_fa": "بازی Candy Crush",
    "name_en": "Candy Crush",
    "what_fa": "بازی تبلیغاتی پیش‌فرض.",
    "long_term_fa": "حذفش کاملاً امن است."
  },
  {
    "id": "LinkedInforWindows",
    "group": "promo",
    "name_fa": "لینکدین ویندوز",
    "name_en": "LinkedIn",
    "what_fa": "میانبر تبلیغاتی لینکدین.",
    "long_term_fa": "حذفش کاملاً امن است."
  }
];
export const STARTUP_KB: StartupKbDef[] = [
  {
    "match": [
      "onedrive"
    ],
    "impact": "high",
    "safe_disable": true,
    "what_fa": "همگام‌سازی ابری فایل‌ها با فضای Microsoft OneDrive.",
    "off_fa": "اگر خاموش شود: بوت سریع‌تر و مصرف رم/نت کمتر می‌شود؛ فقط فایل‌ها خودکار روی کلود بکاپ نمی‌شوند.",
    "on_fa": "اگر روشن بماند: همیشه در پس‌زمینه فایل‌های دسکتاپ و Documents را آپلود می‌کند."
  },
  {
    "match": [
      "edge",
      "msedge"
    ],
    "impact": "medium",
    "safe_disable": true,
    "what_fa": "پیش‌بارگذاری مرورگر Microsoft Edge هنگام بالا آمدن ویندوز.",
    "off_fa": "اگر خاموش شود: رم آزاد می‌ماند و مرورگر Edge فقط وقتی خودتان بازش کنید اجرا می‌شود.",
    "on_fa": "اگر روشن بماند: همیشه چند پردازش Edge در رم می‌ماند حتی اگر از کروم استفاده کنید."
  },
  {
    "match": [
      "steam"
    ],
    "impact": "high",
    "safe_disable": true,
    "what_fa": "لانچر بازی‌های Steam و بررسی خودکار آپدیت بازی‌ها.",
    "off_fa": "اگر خاموش شود: ویندوز سریع‌تر بالا می‌آید؛ هر وقت بخواهید بازی کنید دستی Steam را باز می‌کنید.",
    "on_fa": "اگر روشن بماند: در شروع ویندوز آپدیت بازی‌ها را چک می‌کند و رم/نت مصرف می‌کند."
  },
  {
    "match": [
      "discord"
    ],
    "impact": "high",
    "safe_disable": true,
    "what_fa": "برنامه چت صوتی و متنی Discord.",
    "off_fa": "اگر خاموش شود: بوت ویندوز به شکل محسوسی سریع‌تر می‌شود و ۳۰۰ تا ۵۰۰ مگابایت رم آزاد می‌ماند.",
    "on_fa": "اگر روشن بماند: بلافاصله با روشن شدن سیستم آنلاین می‌شوید."
  },
  {
    "match": [
      "spotify"
    ],
    "impact": "medium",
    "safe_disable": true,
    "what_fa": "پلیر آنلاین موسیقی Spotify.",
    "off_fa": "اگر خاموش شود: هیچ مشکلی پیش نمی‌آید و رم پس‌زمینه آزاد می‌شود.",
    "on_fa": "اگر روشن بماند: در پس‌زمینه آماده پخش می‌ماند."
  },
  {
    "match": [
      "epicgames",
      "epic"
    ],
    "impact": "high",
    "safe_disable": true,
    "what_fa": "لانچر بازی‌های Epic Games Store.",
    "off_fa": "اگر خاموش شود: بوت سیستم سریع‌تر می‌شود و فقط هنگام بازی بازش می‌کنید.",
    "on_fa": "اگر روشن بماند: در پس‌زمینه منابع گرافیک و رم می‌گیرد."
  },
  {
    "match": [
      "securityhealth",
      "defender"
    ],
    "impact": "low",
    "safe_disable": false,
    "what_fa": "آیکون و وضعیت امنیتی آنتی‌ویروس داخلی ویندوز (Windows Security).",
    "off_fa": "توصیه نمی‌شود: اگر خاموش شود هشدارهای امنیتی کنار ساعت را نمی‌بینید.",
    "on_fa": "اگر روشن بماند: مصرفش ناچیز است و امنیت سیستم را نمایش می‌دهد."
  },
  {
    "match": [
      "realtek",
      "ravbg64",
      "rthdvcpl",
      "nahimic",
      "dolby"
    ],
    "impact": "low",
    "safe_disable": false,
    "what_fa": "پنل مدیریت کارت صدا و تشخیص هدفون/میکروفون.",
    "off_fa": "هشدار: اگر خاموش شود ممکن است با وصل کردن هدفون به جک جلو، پنجره تشخیص صدا باز نشود یا اکولایزر صدا قطع شود.",
    "on_fa": "اگر روشن بماند: صدای سیستم و هدفون بدون مشکل کار می‌کند."
  },
  {
    "match": [
      "nvidia",
      "nvbackend",
      "amd",
      "radeon",
      "igfx",
      "intel"
    ],
    "impact": "low",
    "safe_disable": false,
    "what_fa": "سرویس و پنل کنترل کارت گرافیک (NVIDIA / AMD / Intel).",
    "off_fa": "توصیه نمی‌شود: خاموش کردنش ممکن است کلیدهای میانبر گرافیک، تنظیمات رنگ یا ضبط ویدیو را از کار بیندازد.",
    "on_fa": "اگر روشن بماند: پروفایل رنگ و تنظیمات مانیتور و بازی‌ها درست اعمال می‌شود."
  },
  {
    "match": [
      "vanguard",
      "vgtray"
    ],
    "impact": "medium",
    "safe_disable": false,
    "what_fa": "آنتی‌چیت بازی‌های Riot (Valorant / LoL).",
    "off_fa": "هشدار: اگر خاموش شود برای اجرای Valorant مجبور به ریستارت سیستم خواهید شد.",
    "on_fa": "اگر روشن بماند: بازی‌های Riot بدون نیاز به ریستارت باز می‌شوند."
  },
  {
    "match": [
      "adobe",
      "ccxprocess",
      "creative"
    ],
    "impact": "high",
    "safe_disable": true,
    "what_fa": "آپدیتر و همگام‌ساز پس‌زمینه برنامه‌های Adobe.",
    "off_fa": "اگر خاموش شود: رم و CPU زیادی آزاد می‌شود و فتوشاپ/پریمیر همچنان عادی باز می‌شوند.",
    "on_fa": "اگر روشن بماند: مدام در پس‌زمینه دنبال آپدیت می‌گردد."
  },
  {
    "match": [
      "idm",
      "idman"
    ],
    "impact": "low",
    "safe_disable": false,
    "what_fa": "مدیریت دانلود Internet Download Manager.",
    "off_fa": "اگر خاموش شود: دانلودهای مرورگر خودکار به IDM منتقل نمی‌شوند تا وقتی دستی بازش کنید.",
    "on_fa": "اگر روشن بماند: دانلودهای مرورگر را فوری می‌گیرد (مصرف بسیار کم)."
  },
  {
    "match": [
      "telegram",
      "teams",
      "skype",
      "whatsapp"
    ],
    "impact": "medium",
    "safe_disable": true,
    "what_fa": "پیام‌رسان دسکتاپ.",
    "off_fa": "اگر خاموش شود: تا زمانی که خودتان برنامه را باز نکنید پیام جدیدی نمایش داده نمی‌شود؛ بوت سریع‌تر می‌شود.",
    "on_fa": "اگر روشن بماند: بلافاصله پیام‌ها را نشان می‌دهد."
  },
  {
    "match": [
      "logi",
      "razer",
      "corsair",
      "icue",
      "steelseries",
      "armoury"
    ],
    "impact": "high",
    "safe_disable": true,
    "what_fa": "نرم‌افزار کنترل نور RGB، ماکرو و DPI موس و کیبورد.",
    "off_fa": "اگر خاموش شود: اگر موس/کیبورد حافظه داخلی (Onboard Memory) دارد مشکلی نیست و رم زیادی آزاد می‌شود؛ وگرنه پروفایل نور و ماکروها اعمال نمی‌شود.",
    "on_fa": "اگر روشن بماند: پروفایل‌های RGB و کلیدهای سفارشی فعال می‌مانند."
  }
];
export const CLEANER_TARGETS = [
  {
    "id": "user_temp",
    "title_fa": "فایل‌های موقت کاربر (%TEMP%)",
    "title_en": "User Temp (%TEMP%)",
    "desc_fa": "فایل‌های موقت جامانده از نصب و اجرای برنامه‌ها (۱۰۰٪ امن)."
  },
  {
    "id": "win_temp",
    "title_fa": "فایل‌های موقت ویندوز (Windows\\Temp)",
    "title_en": "Windows System Temp",
    "desc_fa": "فایل‌های موقت سرویس‌های سیستمی (۱۰۰٪ امن)."
  },
  {
    "id": "win_update",
    "title_fa": "کش دانلودهای قدیمی ویندوز آپدیت",
    "title_en": "Windows Update Download Cache",
    "desc_fa": "فایل‌های نصبی باقی‌مانده پس از آپدیت ویندوز."
  },
  {
    "id": "shader_cache",
    "title_fa": "کش شیدر کارت گرافیک (DirectX / NVIDIA / AMD)",
    "title_en": "GPU Shader Cache",
    "desc_fa": "پاک کردنش امن است و در اولین اجرای بازی‌ها دوباره تمیز ساخته می‌شود."
  },
  {
    "id": "crash_dumps",
    "title_fa": "گزارش‌های کرش (Crash Dumps & WER)",
    "title_en": "Crash Dumps & Logs",
    "desc_fa": "فایل‌های حجیم گزارش خطا هنگام کرش کردن برنامه‌ها."
  },
  {
    "id": "browser_cache",
    "title_fa": "کش مرورگرها (Chrome / Edge / Brave — بدون حذف رمز)",
    "title_en": "Browser Disk Cache (Passwords Safe)",
    "desc_fa": "فقط کش موقت وب را پاک می‌کند؛ رمزها، کوکی‌ها و لاگین‌ها دست‌نخورده می‌مانند."
  },
  {
    "id": "recycle_bin",
    "title_fa": "تخلیه کامل سطل زباله (Recycle Bin)",
    "title_en": "Empty Recycle Bin",
    "desc_fa": "حذف دائمی فایل‌های داخل سطل زباله."
  }
];

export function evaluateForHardware(rule: string, hw: HardwareProfile | null): HwVerdict {
  if (!hw) {
    return { level: 'optional', badge_fa: 'در حال بررسی سخت‌افزار', badge_en: 'Analyzing HW', reason_fa: 'مشخصات سیستم در حال خواندن است.', reason_en: 'Detecting system specs...' };
  }
  const hi = hw.tier === 'enthusiast';
  const ssd = hw.primary_storage_type !== 'HDD';

  if (rule === 'always_good') {
    return {
      level: 'recommended',
      badge_fa: 'پیشنهادی برای سیستم شما',
      badge_en: 'Recommended for your PC',
      reason_fa: 'مستقل از قدرت سخت‌افزار، حریم خصوصی و تمیزی ویندوز شما را بدون افت کارایی بهبود می‌دهد.',
      reason_en: 'Improves privacy & cleanliness on any PC with zero stability risk.'
    };
  }
  if (rule === 'budget_only') {
    if (hi || hw.tier === 'mid') {
      return {
        level: 'minimal',
        badge_fa: 'تأثیر نامحسوس روی سخت‌افزار شما',
        badge_en: 'No noticeable gain on your HW',
        reason_fa: `با توجه به پردازنده (${hw.cpu_threads} رشته)، ${hw.ram_total_gb} گیگ رم و گرافیک ${hw.gpu_name} شما، این گزینه عملاً هیچ افزایش سرعت قابل‌مشاهده‌ای نمی‌دهد و بهتر است دست نزنید.`,
        reason_en: `With your ${hw.cpu_threads}-thread CPU, ${hw.ram_total_gb}GB RAM, and ${hw.gpu_name}, this yields ZERO visible speed gain.`
      };
    }
    return {
      level: 'recommended',
      badge_fa: 'مفید برای سخت‌افزار شما',
      badge_en: 'Helpful on your hardware',
      reason_fa: 'روی سیستم‌های با رم کمتر یا گرافیک سبک‌تر، خاموش کردن این مورد به روان‌تر شدن ویندوز کمک می‌کند.',
      reason_en: 'Helps free RAM and GPU cycles on lighter hardware.'
    };
  }
  if (rule === 'desktop_only') {
    if (hw.is_laptop) {
      return {
        level: 'avoid',
        badge_fa: 'نامناسب برای لپ‌تاپ شما',
        badge_en: 'Skip on Laptop',
        reason_fa: 'سیستم شما به‌عنوان لپ‌تاپ (دارای باتری) شناسایی شد؛ خاموش کردن Hibernation ممکن است هنگام اتمام باتری در Sleep باعث از دست رفتن کارهای باز شود.',
        reason_en: 'Battery detected (Laptop). Keep Hibernation enabled to prevent data loss on low battery.'
      };
    }
    return {
      level: 'recommended',
      badge_fa: 'عالی برای دسکتاپ شما',
      badge_en: 'Great for Desktop',
      reason_fa: 'سیستم شما دسکتاپ است؛ غیرفعال‌سازی آن چند گیگابایت فضای SSD آزاد می‌کند و باگ‌های Fast Startup را کم می‌کند.',
      reason_en: 'Desktop PC detected: safely reclaims gigabytes of SSD space.'
    };
  }
  if (rule === 'ssd_vs_hdd') {
    if (ssd && (hi || hw.tier === 'mid')) {
      return {
        level: 'minimal',
        badge_fa: 'روی SSD شما ضروری نیست',
        badge_en: 'Not needed on your SSD',
        reason_fa: `سیستم شما روی ${hw.primary_storage_type} با ${hw.ram_total_gb}GB رم اجرا می‌شود؛ غیرفعال کردن این سرویس سرعت محسوسی اضافه نمی‌کند ولی می‌تواند جستجو یا اجرای برنامه‌ها را در بلندمدت کندتر کند.`,
        reason_en: `Your PC runs on ${hw.primary_storage_type} with ${hw.ram_total_gb}GB RAM; disabling offers little gain and hurts convenience.`
      };
    }
    return {
      level: 'optional',
      badge_fa: 'مفید در صورت درگیری دیسک',
      badge_en: 'Useful if Disk is 100%',
      reason_fa: 'اگر در Task Manager مصرف دیسک شما مدام بالاست، تغییر به Manual کمک می‌کند.',
      reason_en: 'Helpful if you notice high background disk activity.'
    };
  }
  if (rule === 'gpu_troubleshoot') {
    return {
      level: 'optional',
      badge_fa: `فقط در صورت مشکل گرافیک (${hw.gpu_vendor})`,
      badge_en: `Only if ${hw.gpu_vendor} flickers`,
      reason_fa: `اگر روی کارت ${hw.gpu_name} مشکل چشمک زدن یا صفحه سیاه در کروم/Alt+Tab ندارید، نیازی به اعمال نیست.`,
      reason_en: `Only enable if your ${hw.gpu_name} has flickering or black-screen issues.`
    };
  }
  if (rule === 'gaming_all') {
    return {
      level: 'recommended',
      badge_fa: `پیشنهادی برای ${hw.gpu_vendor}`,
      badge_en: `Recommended for ${hw.gpu_vendor}`,
      reason_fa: hi
        ? `روی سیستم قوی شما (${hw.gpu_name}) میانگین FPS را تغییر زیادی نمی‌دهد، اما پایداری فریم (1% Low) و امنیت درایور را حفظ می‌کند.`
        : `برای پایداری فریم‌تایم و جلوگیری از تداخل درایور روی ${hw.gpu_name} توصیه می‌شود.`,
      reason_en: `Improves frame pacing stability and protects ${hw.gpu_name} drivers.`
    };
  }
  return {
    level: 'optional',
    badge_fa: 'انتخابی (با احتیاط)',
    badge_en: 'Optional / Caution',
    reason_fa: 'فقط اگر از قابلیت مرتبط با این سرویس استفاده نمی‌کنید تغییرش دهید.',
    reason_en: 'Change only if you do not use the associated Windows feature.'
  };
}

export function analyzeStartupEntry(name: string, command: string) {
  const hay = (name + ' ' + command).toLowerCase();
  const hit = STARTUP_KB.find((k) => k.match.some((m) => hay.includes(m)));
  if (hit) return hit;
  return {
    match: [],
    impact: 'medium' as const,
    safe_disable: true,
    what_fa: 'برنامه جانبی که هنگام روشن شدن ویندوز به‌صورت خودکار در پس‌زمینه اجرا می‌شود.',
    off_fa: 'اگر خاموش شود: خود برنامه همچنان سالم است و هر زمان کلیک کنید باز می‌شود، اما هنگام بوت سیستم رم و CPU نمی‌گیرد.',
    on_fa: 'اگر روشن بماند: بلافاصله پس از ورود به ویندوز در پس‌زمینه آماده کار خواهد بود.'
  };
}
