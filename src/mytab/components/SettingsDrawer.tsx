import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Palette,
  Sliders,
  Cloud,
  Download,
  Upload,
  Globe,
  Sun,
  Moon,
  Monitor,
  Check,
  FileJson,
  GitBranch,
  RefreshCw,
  MessageSquareQuote,
  Clock,
  Calendar,
  Sparkles,
  RotateCcw,
  FileDown,
  ExternalLink,
  ChevronDown,
  Search,
  Shield,
  AlertTriangle,
  CheckCircle,
  AlertCircle,
  LayoutGrid,
  Columns3,
  LayoutList,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Folder,
  Bookmark
} from 'lucide-react';
import { AppState, BackgroundType, CustomGreetings, GitSyncConfig, IconBgType, ProfileId, ProfileSyncSettings, ThemeSettings, WebdavConfig } from '../../types';
import { PRESET_GRADIENTS, DEFAULT_SETTINGS, DEFAULT_PRIVATE_BACKGROUND_VALUE, isLightMode } from '../../utils/constants';
import { WebdavSettings } from './WebdavSettings';
import { GitSettings } from './GitSettings';
import { exportAllData, importData, resetProfileSettings, resetGuidedModes } from '../../services/storage';
import { t, supportedLocales, Translation, Locale } from '../../utils/i18n';
import { CustomSelect } from './CustomSelect';
import { FlagIcon } from './FlagIcon';
import { UNSPLASH_CATEGORIES, getUnsplashTagDisplay, getUnsplashTagFull } from '../../utils/unsplashTopics';
import { resolveBestSyncProvider } from '../../utils/syncHelper';
import { UnsplashTopicModal } from './UnsplashTopicModal';
import { ToggleSwitch } from './ToggleSwitch';
import { fetchUnsplashRandomPhoto, preloadImage } from '../../services/unsplash';
import { buildBackupExportOptions } from '../../utils/backupExport';

const LOCKED_LAYOUT_SETTING_KEYS = new Set<keyof ThemeSettings>([
  'cardBlur',
  'cardOpacity',
  'cardSize',
  'iconSizeRatio',
  'gridIconSize',
  'maxCardsPerRow',
  'showSearch',
  'showClock',
  'showGreeting',
  'showDate',
  'showLunar',
  'showCardBackground',
  'showSiteTitle',
  'showCategories',
  'categoryDisplayMode',
  'maxNavCategories',
  'iconSpacing',
  'gridGapX',
  'gridGapY',
  'gridTitleFontSize',
  'gridCategoryFontSize',
  'gridIconTextGap',
  'gridTextLineGap',
  'gridIconBgType',
  'gridIconBgColor',
  'boardColumnsPerRow',
  'boardCardGap',
  'boardTitleAlign',
  'boardTitleSize',
  'boardItemSpacing',
  'boardShowCardBackground',
  'boardCardOpacity',
  'boardAlign',
  'boardAlwaysShowIcons',
  'boardIconSize',
  'boardSiteFontSize',
  'boardIconTextGap',
  'listCardWidth',
  'listCardHeight',
  'listIconSize',
  'listTitleFontSize',
  'listDescFontSize',
  'listCategoryFontSize',
  'listGapX',
  'listGapY',
  'listIconTextGap',
  'listCardOpacity',
  'listShowCardBackground',
  'listIconBgType',
  'listIconBgColor',
  'freeLayoutAllowOverlap',
  'freeLayoutSnapGrid',
  'gridShowTooltip',
  'boardShowTooltip',
  'listShowTooltip',
]);

interface SettingsDrawerProps {
  isOpen: boolean;
  appState: AppState;
  isPageLocked?: boolean;
  onClose: () => void;
  onUpdateSettings: (settings: Partial<ThemeSettings>) => void;
  onResetSiteIconBgs?: () => void;
  onResetFreeWidgets?: () => void;
  onUpdateWebdav: (config: WebdavConfig) => void;
  onUpdateGit: (config: GitSyncConfig) => void;
  onUpdateSyncSettings?: (newPolicy: ProfileSyncSettings) => Promise<void> | void;
  onStateReload: () => void;
  onOpenColorCustomizer?: () => void;
  onOpenBookmarkImport?: () => void;
  onResetGuidedModes?: () => void;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  isOpen,
  appState,
  isPageLocked = false,
  onClose,
  onUpdateSettings,
  onResetSiteIconBgs,
  onResetFreeWidgets,
  onUpdateWebdav,
  onUpdateGit,
  onUpdateSyncSettings,
  onStateReload,
  onOpenColorCustomizer,
  onOpenBookmarkImport,
  onResetGuidedModes,
}) => {
  const settings: ThemeSettings = {
    ...DEFAULT_SETTINGS,
    ...Object.fromEntries(
      Object.entries(appState.settings || {}).filter(([_, v]) => v !== undefined && v !== null)
    ),
  };
  const [activeTab, setActiveTab] = useState<'appearance' | 'behavior' | 'sync' | 'backup'>('appearance');
  const [syncProvider, setSyncProvider] = useState<'webdav' | 'git'>(() => resolveBestSyncProvider(appState.webdav, appState.git));
  const [importStatus, setImportStatus] = useState<{ success: boolean; text: string } | null>(null);
  const [resetTourStatus, setResetTourStatus] = useState(false);

  const handleResetTour = async () => {
    await resetGuidedModes();
    onResetGuidedModes?.();
    setResetTourStatus(true);
    setTimeout(() => setResetTourStatus(false), 2500);
  };
  const [greetingStatus, setGreetingStatus] = useState<{ success?: boolean; text: string } | null>(null);
  const [isCardLayoutExpanded, setIsCardLayoutExpanded] = useState(false);
  const [isUnsplashTopicModalOpen, setIsUnsplashTopicModalOpen] = useState(false);
  const [isFetchingUnsplash, setIsFetchingUnsplash] = useState(false);
  const [unsplashError, setUnsplashError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [exportNormal, setExportNormal] = useState(true);
  const [exportPrivate, setExportPrivate] = useState(false);
  const [exportCredentials, setExportCredentials] = useState(false);
  const isPageLockedRef = useRef(isPageLocked);
  isPageLockedRef.current = isPageLocked;

  const handleResetToInherited = async () => {
    if (isPageLockedRef.current) return;
    await resetProfileSettings('private');
    setResetSuccess(true);
    setTimeout(() => setResetSuccess(false), 2000);
    onStateReload();
  };
  const activeFetchIdRef = useRef<number>(0);
  const lastRefreshTimeRef = useRef<number>(0);
  const importTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const greetingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (importTimerRef.current) clearTimeout(importTimerRef.current);
      if (greetingTimerRef.current) clearTimeout(greetingTimerRef.current);
    };
  }, []);

  // Reset transient UI states every time the drawer is opened
  useEffect(() => {
    if (isOpen) {
      if (importTimerRef.current) clearTimeout(importTimerRef.current);
      if (greetingTimerRef.current) clearTimeout(greetingTimerRef.current);
      setImportStatus(null);
      setGreetingStatus(null);
      setUnsplashError(null);
      setSyncProvider(resolveBestSyncProvider(appState.webdav, appState.git));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSettingsChange = (fields: Partial<ThemeSettings>) => {
    const editableFields = isPageLockedRef.current
      ? Object.fromEntries(
          Object.entries(fields).filter(([key]) => !LOCKED_LAYOUT_SETTING_KEYS.has(key as keyof ThemeSettings))
        ) as Partial<ThemeSettings>
      : fields;
    if (Object.keys(editableFields).length > 0) {
      onUpdateSettings(editableFields);
    }
  };

  const handleResetSiteIconBgs = () => {
    if (!isPageLockedRef.current && onResetSiteIconBgs) onResetSiteIconBgs();
  };

  const handleResetFreeWidgets = () => {
    if (!isPageLockedRef.current && onResetFreeWidgets) onResetFreeWidgets();
  };

  const handleOpenBookmarkImport = () => {
    if (!isPageLockedRef.current) onOpenBookmarkImport?.();
  };

  const handleRefreshUnsplash = async (customFields?: Partial<ThemeSettings>) => {
    const now = Date.now();
    // Throttle rapid clicks (minimum 450ms between trigger executions)
    if (isFetchingUnsplash || now - lastRefreshTimeRef.current < 450) return;
    lastRefreshTimeRef.current = now;

    const fetchId = ++activeFetchIdRef.current;
    setIsFetchingUnsplash(true);
    setUnsplashError(null);
    try {
      const mergedSettings = { ...settings, ...(customFields || {}) };
      const res = await fetchUnsplashRandomPhoto(mergedSettings);
      if (fetchId !== activeFetchIdRef.current) return;
      if (res.error) {
        setUnsplashError(res.error);
      }
      // Preload and decode image before committing to avoid any blank or flash
      if (res.url) {
        await preloadImage(res.url, 6000);
      }
      if (fetchId !== activeFetchIdRef.current) return;

      // Ensure minimum 350ms spinner so user sees a smooth feedback pulse instead of micro-flicker
      const elapsed = Date.now() - now;
      if (elapsed < 350) {
        await new Promise((resolve) => setTimeout(resolve, 350 - elapsed));
      }
      if (fetchId !== activeFetchIdRef.current) return;

      handleSettingsChange({
        ...(customFields || {}),
        backgroundType: 'unsplash',
        backgroundValue: res.url,
        unsplashLastUrl: res.url,
        unsplashAuthorName: res.authorName,
        unsplashAuthorUrl: res.authorUrl,
      });
    } catch (err: any) {
      if (fetchId === activeFetchIdRef.current) {
        setUnsplashError(err?.message || 'Failed to fetch image');
      }
    } finally {
      if (fetchId === activeFetchIdRef.current) {
        setIsFetchingUnsplash(false);
      }
    }
  };

  const handleImportGreetingsFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (typeof reader.result !== 'string') return;
        const parsed = JSON.parse(reader.result);
        if (typeof parsed !== 'object' || parsed === null) {
          throw new Error('Invalid JSON structure');
        }

        const cleaned: CustomGreetings = {};
        const keys: (keyof CustomGreetings)[] = ['morning', 'noon', 'afternoon', 'evening', 'night'];
        let hasValidField = false;

        for (const k of keys) {
          if (Array.isArray(parsed[k])) {
            const arr = parsed[k].filter((item: any) => typeof item === 'string' && item.trim().length > 0);
            if (arr.length > 0) {
              cleaned[k] = arr;
              hasValidField = true;
            }
          }
        }

        if (!hasValidField) {
          throw new Error('No valid greetings arrays');
        }

        if (greetingTimerRef.current) clearTimeout(greetingTimerRef.current);
        handleSettingsChange({ customGreetings: cleaned });
        setGreetingStatus({ success: true, text: t('importGreetingsSuccess', settings.language) });
        greetingTimerRef.current = setTimeout(() => {
          setGreetingStatus(null);
        }, 3500);
      } catch {
        if (greetingTimerRef.current) clearTimeout(greetingTimerRef.current);
        setGreetingStatus({ success: false, text: t('importGreetingsFailed', settings.language) });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadGreetingTemplate = () => {
    const template = {
      morning: [
        "早上好！",
        "早安，新的一天开始了。",
        "清晨的阳光照亮你的心情，早安！",
        "起床啦，世界在等你！",
        "早安，愿你今天充满活力。",
        "早，喝杯咖啡开始奋斗吧。"
      ],
      noon: [
        "中午好，该吃午饭啦！",
        "午安，休息一下再继续。",
        "正午时分，注意防暑哦。",
        "中午啦，别忘了补充能量。",
        "午安，愿你下午精力充沛。",
        "吃了吗？中午好！"
      ],
      afternoon: [
        "下午好，继续加油！",
        "午后时光，保持专注。",
        "下午好，来杯茶提提神吧。",
        "午后阳光正好，心情也要好。",
        "下午了，离下班不远啦，加油！",
        "下午好，愿你一切顺利。"
      ],
      evening: [
        "晚上好，一天辛苦了。",
        "傍晚时分，放松心情。",
        "晚上好，和家人共度美好时光吧。",
        "夜幕降临，愿你有个温馨的夜晚。",
        "晚上好，晚餐吃了吗？",
        "华灯初上，晚上好！"
      ],
      night: [
        "晚安，好梦。",
        "夜深了，早点休息。",
        "晚安，愿你今夜安眠。",
        "夜晚宁静，好好休息。",
        "晚安，别熬夜哦。",
        "月亮伴你入眠，晚安。"
      ]
    };

    const blob = new Blob([JSON.stringify(template, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'greetings-example.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleResetGreetings = () => {
    handleSettingsChange({ customGreetings: undefined });
    setGreetingStatus(null);
  };

  const handleExport = async () => {
    const options = buildBackupExportOptions(exportNormal, exportPrivate, exportCredentials);
    if (!options) {
      setImportStatus({ success: false, text: t('exportSpaceRequired', settings.language) });
      return;
    }

    const json = await exportAllData(options.profiles, options.includeCredentials);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mytab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isPageLockedRef.current) {
      e.target.value = '';
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      if (isPageLockedRef.current) return;
      if (typeof reader.result === 'string') {
        if (importTimerRef.current) clearTimeout(importTimerRef.current);
        const res = await importData(reader.result);
        if (isPageLockedRef.current) return;
        if (res.success) {
          setImportStatus({ success: true, text: t('importSuccess', settings.language) });
          importTimerRef.current = setTimeout(() => {
            setImportStatus(null);
          }, 3500);
          onStateReload();
        } else {
          setImportStatus({
            success: false,
            text: `${t('importFailed', settings.language)}${res.error ? `: ${res.error}` : ''}`
          });
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const isLight = isLightMode(settings.mode);
  const isPrivate = appState.profileId === 'private';

  return (
    <div className="fixed inset-0 z-50 overflow-hidden animate-fade-in">
      {/* Backdrop */}
      <div
        className={`absolute inset-0 transition-opacity ${isLight ? 'bg-black/20' : 'bg-black/60'}`}
        onClick={onClose}
      />

      {/* Drawer Container */}
      <div className="absolute inset-y-0 right-0 max-w-full flex pointer-events-none">
        <div
          className={`glass-drawer w-screen max-w-md shadow-2xl flex flex-col pointer-events-auto duration-200 ${isPrivate
              ? 'border-l border-[#f59e0b] shadow-[-4px_0_25px_rgba(245,158,11,0.15)]'
              : isLight
                ? 'border-l border-black/10 shadow-black/10'
                : 'border-l border-white/10'
            } ${isLight ? 'text-slate-900' : 'text-white'}`}
        >
          {/* Header */}
          <div
            className={`flex items-center justify-between px-6 py-4.5 border-b ${isLight ? 'border-black/8' : 'border-white/10'
              }`}
          >
            <h2 className="text-base font-semibold tracking-tight flex items-center gap-2">
              <Sliders className="w-4.5 h-4.5 opacity-70" />
              <span>{t('settingsTitle', settings.language)}</span>
            </h2>
            <button
              onClick={onClose}
              className={`p-1.5 rounded-xl duration-0 cursor-pointer ${isLight
                ? 'text-slate-500 hover:text-black hover:bg-black/5'
                : 'text-white/60 hover:text-white hover:bg-white/10'
                }`}
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>

          {/* Navigation Tabs (外观, 偏好, 同步, 备份与迁移) */}
          <div
            className={`flex px-6 pt-2 border-b gap-5 overflow-x-auto text-xs font-medium scrollbar-none ${isLight ? 'border-black/8' : 'border-white/10'
              }`}
          >
            <button
              onClick={() => setActiveTab('appearance')}
              className={`pb-2.5 flex items-center gap-1.5 border-b-2 whitespace-nowrap duration-0 cursor-pointer ${activeTab === 'appearance'
                ? isLight
                  ? 'border-slate-900 text-slate-900 font-semibold'
                  : 'border-white text-white font-semibold'
                : isLight
                  ? 'border-transparent text-slate-500 hover:text-slate-900'
                  : 'border-transparent text-white/50 hover:text-white'
                }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>{t('appearance', settings.language)}</span>
            </button>
            <button
              onClick={() => setActiveTab('behavior')}
              className={`pb-2.5 flex items-center gap-1.5 border-b-2 whitespace-nowrap duration-0 cursor-pointer ${activeTab === 'behavior'
                ? isLight
                  ? 'border-slate-900 text-slate-900 font-semibold'
                  : 'border-white text-white font-semibold'
                : isLight
                  ? 'border-transparent text-slate-500 hover:text-slate-900'
                  : 'border-transparent text-white/50 hover:text-white'
                }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{t('behavior', settings.language)}</span>
            </button>
            <button
              onClick={() => {
                setActiveTab('sync');
                setSyncProvider(resolveBestSyncProvider(appState.webdav, appState.git));
              }}
              className={`pb-2.5 flex items-center gap-1.5 border-b-2 whitespace-nowrap duration-0 cursor-pointer ${activeTab === 'sync'
                ? isLight
                  ? 'border-slate-900 text-slate-900 font-semibold'
                  : 'border-white text-white font-semibold'
                : isLight
                  ? 'border-transparent text-slate-500 hover:text-slate-900'
                  : 'border-transparent text-white/50 hover:text-white'
                }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>{t('sync', settings.language)}</span>
            </button>
            <button
              onClick={() => setActiveTab('backup')}
              className={`pb-2.5 flex items-center gap-1.5 border-b-2 whitespace-nowrap duration-0 cursor-pointer ${activeTab === 'backup'
                ? isLight
                  ? 'border-slate-900 text-slate-900 font-semibold'
                  : 'border-white text-white font-semibold'
                : isLight
                  ? 'border-transparent text-slate-500 hover:text-slate-900'
                  : 'border-transparent text-white/50 hover:text-white'
                }`}
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>{t('dataBackup', settings.language)}</span>
            </button>
          </div>

          {/* Content Area */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Private Space Independent Settings Banner */}
            {appState.profileId === 'private' && (activeTab === 'appearance' || activeTab === 'behavior') && (
              <div
                className={`p-3.5 rounded-2xl border text-xs flex flex-col gap-2.5 duration-0 ${isLight
                    ? 'bg-amber-500/[0.08] border-amber-500/25 text-amber-950'
                    : 'bg-amber-500/[0.12] border-amber-500/30 text-amber-200'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-medium">
                    <Shield className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>{t('privateSettingsNotice', settings.language)}</span>
                  </div>
                  {appState.hasCustomSettings && (
                    <button
                      type="button"
                      onClick={handleResetToInherited}
                      disabled={isPageLocked}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium text-[11px] transition-colors cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed ${isLight
                          ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-900'
                          : 'bg-amber-500/25 hover:bg-amber-500/35 text-amber-100'
                        }`}
                      aria-label={t('privateSettingsResetInherit', settings.language)}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{resetSuccess ? t('privateSettingsResetSuccess', settings.language) : t('privateSettingsResetInherit', settings.language)}</span>
                    </button>
                  )}
                </div>
                <p className={`text-[11px] leading-relaxed ${isLight ? 'text-amber-900/75' : 'text-amber-200/70'}`}>
                  {appState.hasCustomSettings
                    ? t('privateSettingsActiveDesc', settings.language)
                    : t('privateSettingsInheritedDesc', settings.language)}
                </p>
              </div>
            )}
            {/* 1. 外观 Tab */}
            {activeTab === 'appearance' && (
              <div className="space-y-5">
                {/* Theme Mode */}
                <div>
                  <label
                    className={`block text-xs font-medium mb-2 ${isLight ? 'text-slate-800' : 'text-white/80'
                      }`}
                  >
                    {t('themeMode', settings.language)}
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleSettingsChange({ mode: 'system' })}
                      className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-medium duration-0 cursor-pointer active:scale-95 ${settings.mode === 'system'
                        ? isLight
                          ? 'bg-black/[0.08] text-slate-900 border-black/15 shadow-xs font-semibold'
                          : 'bg-white/20 text-white border-white/25 shadow-sm font-semibold'
                        : isLight ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/8 text-slate-700' : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                    >
                      <Monitor className="w-4 h-4" />
                      <span>{t('themeSystem', settings.language)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSettingsChange({ mode: 'light' })}
                      className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-medium duration-0 cursor-pointer active:scale-95 ${settings.mode === 'light'
                        ? isLight
                          ? 'bg-black/[0.08] text-slate-900 border-black/15 shadow-xs font-semibold'
                          : 'bg-white/20 text-white border-white/25 shadow-sm font-semibold'
                        : isLight ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/8 text-slate-700' : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                    >
                      <Sun className="w-4 h-4" />
                      <span>{t('themeLight', settings.language)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSettingsChange({ mode: 'dark' })}
                      className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-medium duration-0 cursor-pointer active:scale-95 ${settings.mode === 'dark'
                        ? isLight
                          ? 'bg-black/[0.08] text-slate-900 border-black/15 shadow-xs font-semibold'
                          : 'bg-white/20 text-white border-white/25 shadow-sm font-semibold'
                        : isLight ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/8 text-slate-700' : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                    >
                      <Moon className="w-4 h-4" />
                      <span>{t('themeDark', settings.language)}</span>
                    </button>
                  </div>
                </div>

                {/* Layout Mode */}
                <div>
                  <label
                    className={`block text-xs font-medium mb-2 ${isLight ? 'text-slate-800' : 'text-white/80'
                      }`}
                  >
                    {t('layoutMode', settings.language)}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSettingsChange({ layoutMode: 'grid' })}
                      className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-medium duration-0 cursor-pointer active:scale-95 ${(settings.layoutMode || 'grid') === 'grid'
                          ? isLight
                            ? 'bg-black/[0.08] text-slate-900 border-black/15 shadow-xs font-semibold'
                            : 'bg-white/20 text-white border-white/25 shadow-sm font-semibold'
                          : isLight
                            ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/8 text-slate-700'
                            : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>{t('layoutGrid', settings.language)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSettingsChange({ layoutMode: 'board' })}
                      className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-medium duration-0 cursor-pointer active:scale-95 ${settings.layoutMode === 'board'
                          ? isLight
                            ? 'bg-black/[0.08] text-slate-900 border-black/15 shadow-xs font-semibold'
                            : 'bg-white/20 text-white border-white/25 shadow-sm font-semibold'
                          : isLight
                            ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/8 text-slate-700'
                            : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                    >
                      <Columns3 className="w-3.5 h-3.5" />
                      <span>{t('layoutBoard', settings.language)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSettingsChange({ layoutMode: 'list' })}
                      className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-medium duration-0 cursor-pointer active:scale-95 ${settings.layoutMode === 'list'
                          ? isLight
                            ? 'bg-black/[0.08] text-slate-900 border-black/15 shadow-xs font-semibold'
                            : 'bg-white/20 text-white border-white/25 shadow-sm font-semibold'
                          : isLight
                            ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/8 text-slate-700'
                            : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                    >
                      <LayoutList className="w-3.5 h-3.5" />
                      <span>{t('layoutList', settings.language)}</span>
                    </button>
                  </div>
                </div>

                {/* Wallpaper Source */}
                <div>
                  <label
                    className={`block text-xs font-medium mb-2 ${isLight ? 'text-slate-800' : 'text-white/80'
                      }`}
                  >
                    {t('background', settings.language)}
                  </label>
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    {[
                      { id: 'gradient', label: t('bgGradient', settings.language) },
                      { id: 'bing', label: t('bgBing', settings.language) },
                      { id: 'unsplash', label: t('bgUnsplash', settings.language) },
                      { id: 'custom', label: t('bgCustom', settings.language) },
                    ].map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => {
                          if (bg.id === 'unsplash') {
                            if (settings.backgroundType === 'unsplash') {
                              return;
                            }
                            if (settings.unsplashLastUrl) {
                              handleSettingsChange({
                                backgroundType: 'unsplash',
                                backgroundValue: settings.unsplashLastUrl,
                              });
                            } else {
                              handleSettingsChange({
                                backgroundType: 'unsplash',
                              });
                              handleRefreshUnsplash({ backgroundType: 'unsplash' });
                            }
                            return;
                          }
                          handleSettingsChange({
                            backgroundType: bg.id as BackgroundType,
                            backgroundValue:
                              bg.id === 'bing'
                                ? 'https://bing.biturl.top/?resolution=1920&format=image&index=0&mkt=zh-CN'
                                : bg.id === 'custom'
                                  ? settings.customBackgroundUrl || './wallpapers/default-wallpaper.svg'
                                  : settings.gradientLastValue || (appState.profileId === 'private' ? DEFAULT_PRIVATE_BACKGROUND_VALUE : PRESET_GRADIENTS[0].value),
                          });
                        }}
                        className={`py-2 px-3 rounded-xl border text-xs font-medium duration-0 cursor-pointer active:scale-95 ${settings.backgroundType === bg.id
                          ? isLight
                            ? 'bg-black/[0.08] text-slate-900 border-black/15 shadow-xs font-semibold'
                            : 'bg-white/20 text-white border-white/25 shadow-sm font-semibold'
                          : isLight ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/8 text-slate-700' : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
                          }`}
                      >
                        {bg.label}
                      </button>
                    ))}
                  </div>

                  {/* Gradient Presets Selector */}
                  {settings.backgroundType === 'gradient' && (
                    <div className="grid grid-cols-2 gap-2">
                      {PRESET_GRADIENTS.map((p, idx) => (
                        <div
                          key={idx}
                          onClick={() => handleSettingsChange({ backgroundValue: p.value, gradientLastValue: p.value })}
                          style={{ background: p.value }}
                          className={`h-16 rounded-xl border cursor-pointer relative flex items-end p-2 duration-0 hover:scale-[1.02] ${settings.backgroundValue === p.value
                            ? 'border-amber-500 ring-2 ring-amber-500/50 shadow-md'
                            : isLight
                              ? 'border-black/15 shadow-sm'
                              : 'border-white/20'
                            }`}
                        >
                          <span className="text-[10px] font-medium text-white/90 drop-shadow">
                            {p.nameKey ? t(p.nameKey, settings.language) : p.name}
                          </span>
                          {settings.backgroundValue === p.value && (
                            <Check className="w-3.5 h-3.5 text-white absolute top-1.5 right-1.5" />
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Custom Wallpaper URL / Local File Upload */}
                  {settings.backgroundType === 'custom' && (
                    <div className="mt-2 space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={settings.backgroundValue}
                          onChange={(e) => handleSettingsChange({ backgroundValue: e.target.value, customBackgroundUrl: e.target.value })}
                          placeholder={t('bgCustomPlaceholder', settings.language)}
                          className="glass-input flex-1 px-3 py-2 rounded-xl text-xs"
                        />
                        <label
                          className="glass-btn-secondary px-3 py-2 rounded-xl cursor-pointer duration-0 flex items-center gap-1.5 text-xs shrink-0"
                          aria-label={t('bgLocal', settings.language)}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{t('bgLocal', settings.language)}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                if (typeof reader.result === 'string') {
                                  handleSettingsChange({ backgroundValue: reader.result, customBackgroundUrl: reader.result });
                                }
                              };
                              reader.readAsDataURL(file);
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSettingsChange({ backgroundValue: './wallpapers/default-wallpaper.svg', customBackgroundUrl: './wallpapers/default-wallpaper.svg' })}
                        className={`text-[11px] underline cursor-pointer ${isLight ? 'text-slate-600 hover:text-black' : 'text-white/60 hover:text-white'
                          }`}
                      >
                        {t('resetDefaultWallpaper', settings.language)}
                      </button>
                    </div>
                  )}

                  {/* Unsplash Custom Configuration Panel */}
                  {settings.backgroundType === 'unsplash' && (
                    <div
                      className="glass-card-subtle mt-2 p-3.5 rounded-2xl space-y-3 animate-fade-in"
                    >
                      {/* Access Key */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                            {t('unsplashAccessKey', settings.language)}
                          </label>
                          <a
                            href="https://unsplash.com/developers"
                            target="_blank"
                            rel="noreferrer"
                            className={`text-[11px] font-medium flex items-center gap-1 cursor-pointer duration-0 ${isLight ? 'text-slate-600 hover:text-black underline' : 'text-white/60 hover:text-white underline'
                              }`}
                          >
                            <span>{t('unsplashGetAccessKey', settings.language)}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <input
                          type="password"
                          value={settings.unsplashAccessKey || ''}
                          onChange={(e) => handleSettingsChange({ unsplashAccessKey: e.target.value })}
                          placeholder={t('unsplashAccessKeyPlaceholder', settings.language)}
                          className="glass-input w-full px-3.5 py-2.5 rounded-xl text-xs"
                        />
                        <p className={`text-[10px] mt-1.5 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                          {t('unsplashAccessKeyTip', settings.language)}
                        </p>
                      </div>

                      {/* Topic Category & Keywords Trigger */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                            {t('unsplashTopicsBtn', settings.language)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsUnsplashTopicModalOpen(true)}
                            className="glass-btn-secondary px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer active:scale-95"
                          >
                            {t('edit', settings.language)}
                          </button>
                        </div>
                        <div
                          onClick={() => setIsUnsplashTopicModalOpen(true)}
                          className={`p-2.5 rounded-xl border cursor-pointer flex flex-wrap items-center gap-1.5 duration-0 ${isLight
                            ? 'bg-black/[0.03] border-black/10 hover:bg-black/[0.06]'
                            : 'bg-white/[0.05] border-white/10 hover:bg-white/[0.08]'
                            }`}
                        >
                          <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${isLight ? 'bg-black/[0.08] text-slate-900 border-black/15 shadow-xs' : 'bg-white/20 text-white border-white/25 shadow-sm'}`}>
                            {t((UNSPLASH_CATEGORIES.find(c => c.id === (settings.unsplashActiveTab || 'nature'))?.nameKey || 'topicNature') as keyof Translation, settings.language)}
                          </span>
                          {(settings.unsplashKeywords && settings.unsplashKeywords.length > 0
                            ? settings.unsplashKeywords
                            : ['nature', 'landscape']
                          ).slice(0, 4).map((kw, i) => {
                            const display = getUnsplashTagDisplay(kw, settings.language, 12);
                            const full = getUnsplashTagFull(kw, settings.language);
                            return (
                              <span
                                key={i}
                                data-tooltip={full}
                                className={`px-2 py-0.5 rounded-md text-[11px] border max-w-[120px] truncate select-none ${isLight
                                  ? 'bg-black/[0.04] border-black/10 text-slate-700'
                                  : 'bg-white/10 border-white/10 text-white/80'
                                  }`}
                              >
                                #{display}
                              </span>
                            );
                          })}
                          {(settings.unsplashKeywords?.length || 0) > 4 && (
                            <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-white/50'}`}>
                              +{(settings.unsplashKeywords?.length || 0) - 4}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Action Buttons & Status */}
                      <div className="pt-1 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleRefreshUnsplash()}
                          disabled={isFetchingUnsplash}
                          className="glass-btn-primary flex-1 py-2.5 px-3 rounded-xl text-xs duration-0 cursor-pointer flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isFetchingUnsplash ? 'animate-spin' : ''}`} />
                          <span>{isFetchingUnsplash ? t('unsplashFetching', settings.language) : t('unsplashRefresh', settings.language)}</span>
                        </button>
                      </div>

                      {unsplashError && (
                        <div
                          className={`p-2.5 rounded-xl text-xs flex items-center gap-2 animate-fade-in ${isLight
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
                            }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                          <span>{unsplashError}</span>
                        </div>
                      )}

                      {/* Author Credit */}
                      {settings.unsplashAuthorName && (
                        <div className={`text-[10px] pt-1.5 border-t flex items-center justify-between ${isLight ? 'border-black/8 text-slate-500' : 'border-white/8 text-white/50'
                          }`}>
                          <span>
                            {t('unsplashCredit', settings.language)}:{' '}
                            <a
                              href={settings.unsplashAuthorUrl || 'https://unsplash.com'}
                              target="_blank"
                              rel="noreferrer"
                              className="font-medium underline hover:text-current"
                            >
                              {settings.unsplashAuthorName}
                            </a>
                          </span>
                          <a
                            href="https://unsplash.com/?utm_source=mytab&utm_medium=referral"
                            target="_blank"
                            rel="noreferrer"
                            className="hover:underline"
                          >
                            Unsplash
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Text & Colors Customization Card */}
                <div
                  className="glass-card-subtle p-3.5 rounded-2xl flex items-center justify-between duration-0"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`p-2 rounded-xl border ${isLight
                          ? 'bg-black/[0.04] border-black/5 text-amber-600'
                          : 'bg-white/10 border-white/10 text-amber-400'
                        }`}
                    >
                      <Palette className="w-4 h-4" />
                    </div>
                    <div>
                      <div className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-white'}`}>
                        {t('textColorCustomizerTitle', settings.language)}
                      </div>
                      <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-white/50'}`}>
                        {(() => {
                          const currentLayout = settings.layoutMode || 'grid';
                          const currentMode = isLight
                            ? (currentLayout === 'board'
                                ? settings.boardTextColorModeLight ?? settings.boardTextColorMode
                                : currentLayout === 'list'
                                  ? settings.listTextColorModeLight ?? settings.listTextColorMode
                                  : settings.gridTextColorModeLight ?? settings.gridTextColorMode) ??
                              settings.textColorModeLight ??
                              settings.textColorMode ??
                              'auto'
                            : (currentLayout === 'board'
                                ? settings.boardTextColorModeDark ?? settings.boardTextColorMode
                                : currentLayout === 'list'
                                  ? settings.listTextColorModeDark ?? settings.listTextColorMode
                                  : settings.gridTextColorModeDark ?? settings.gridTextColorMode) ??
                              settings.textColorModeDark ??
                              settings.textColorMode ??
                              'auto';
                          const modeText = currentMode === 'auto'
                            ? t('textColorAuto', settings.language)
                            : currentMode === 'light'
                              ? t('textColorWhite', settings.language)
                              : currentMode === 'dark'
                                ? t('textColorBlack', settings.language)
                                : t('textColorCustom', settings.language);
                          const layoutLabel = currentLayout === 'board'
                            ? t('layoutBoard', settings.language)
                            : currentLayout === 'list'
                              ? t('layoutList', settings.language)
                              : t('layoutGrid', settings.language);
                          const themeLabel = isLight ? t('themeLight', settings.language) : t('themeDark', settings.language);
                          return `${themeLabel} · ${layoutLabel} (${modeText})`;
                        })()}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenColorCustomizer}
                    className="glass-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer active:scale-95"
                  >
                    {t('textColorSettingBtn', settings.language)}
                  </button>
                </div>

                {/* Collapsible Card & Layout Sliders Accordion */}
                <div
                  className="glass-card-subtle rounded-2xl duration-0 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setIsCardLayoutExpanded(!isCardLayoutExpanded)}
                    className={`w-full flex items-center justify-between p-3.5 duration-0 cursor-pointer text-left ${isLight ? 'hover:bg-black/[0.03]' : 'hover:bg-white/[0.04]'
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`p-2 rounded-xl border ${isLight
                          ? 'bg-black/[0.04] border-black/5 text-slate-800'
                          : 'bg-white/10 border-white/10 text-white'
                          }`}
                      >
                        <Sliders className="w-4 h-4" />
                      </div>
                      <div>
                        <div className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-white'}`}>
                          {settings.layoutMode === 'list'
                            ? (t('listLayoutAdvanced', settings.language) || t('cardLayoutAdvanced', settings.language))
                            : settings.layoutMode === 'board'
                              ? (t('boardLayoutAdvanced', settings.language) || t('cardLayoutAdvanced', settings.language))
                              : (t('freeLayoutAdvanced', settings.language) || t('cardLayoutAdvanced', settings.language))}
                        </div>
                        <div className={`text-[10px] mt-0.5 font-tabular ${isLight ? 'text-slate-500' : 'text-white/50'}`}>
                          {settings.layoutMode === 'list'
                            ? `${settings.listCardWidth || 180}px · ${settings.listCardHeight || 48}px · ${Math.round((settings.listCardOpacity ?? 0.25) * 100)}%`
                            : settings.layoutMode === 'board'
                              ? `${settings.boardColumnsPerRow || 5}${t('boardColumnsUnit', settings.language)} · ${settings.boardCardGap ?? 16}px · ${Math.round((settings.boardCardOpacity ?? 0.2) * 100)}%`
                              : `${settings.gridIconSize ?? 65}px · ${settings.gridTitleFontSize || 14}px · ${t('freeLayoutEdit', settings.language)}`}
                        </div>
                      </div>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 shrink-0 opacity-60 ${isCardLayoutExpanded ? 'rotate-180' : ''
                        }`}
                    />
                  </button>

                  {isCardLayoutExpanded && (
                    <div
                      className={`p-4 pt-3 space-y-5 border-t animate-fade-in ${isLight ? 'border-black/5 bg-black/[0.015]' : 'border-white/5 bg-black/20'
                        }`}
                    >
                      {/* Board Layout Sliders (Shown when board layout is active) */}
                      {settings.layoutMode === 'board' ? (
                        <>
                          {/* Board Show Card Background */}
                          <div className="flex items-center justify-between">
                            <div>
                              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                                {t('showCardBackground', settings.language)}
                              </div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {t('boardShowCardBackgroundDesc', settings.language)}
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={settings.boardShowCardBackground !== false}
                              onChange={(checked) => handleSettingsChange({ boardShowCardBackground: checked })}
                              isLight={isLight}
                            />
                          </div>

                          {/* Board Always Show Icons */}
                          <div className="flex items-center justify-between">
                            <div>
                              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                                {t('boardAlwaysShowIcons', settings.language)}
                              </div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {t('boardAlwaysShowIconsDesc', settings.language)}
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={settings.boardAlwaysShowIcons ?? false}
                              onChange={(checked) => handleSettingsChange({ boardAlwaysShowIcons: checked })}
                              isLight={isLight}
                            />
                          </div>

                          {/* Board Show Tooltip */}
                          <div className="flex items-center justify-between">
                            <div>
                              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                                {t('showTooltip', settings.language)}
                              </div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {t('showTooltipDesc', settings.language)}
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={settings.boardShowTooltip !== false}
                              onChange={(checked) => handleSettingsChange({ boardShowTooltip: checked })}
                              isLight={isLight}
                            />
                          </div>

                          {/* Board Columns Per Row */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('boardColumnsTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.boardColumnsPerRow || 5} {t('boardColumnsUnit', settings.language)}</span>
                            </div>
                            <input
                              type="range"
                              min="2"
                              max="8"
                              step="1"
                              value={settings.boardColumnsPerRow || 5}
                              onChange={(e) => handleSettingsChange({ boardColumnsPerRow: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>2 {t('boardColumnsUnit', settings.language)}</span>
                              <span>5 {t('boardColumnsUnit', settings.language)}</span>
                              <span>8 {t('boardColumnsUnit', settings.language)}</span>
                            </div>
                          </div>

                          {/* Board Column Alignment */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('boardAlignTitle', settings.language)}</span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/5">
                              {[
                                { id: 'left', label: t('alignLeft', settings.language), icon: AlignLeft },
                                { id: 'center', label: t('alignCenter', settings.language), icon: AlignCenter },
                                { id: 'right', label: t('alignRight', settings.language), icon: AlignRight },
                              ].map((item) => {
                                const Icon = item.icon;
                                const isSelected = (settings.boardAlign || 'center') === item.id;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleSettingsChange({ boardAlign: item.id as 'left' | 'center' | 'right' })}
                                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-medium transition-all cursor-pointer active:scale-95 ${isSelected
                                        ? isLight
                                          ? 'bg-white text-slate-900 shadow-xs border border-black/10 font-semibold'
                                          : 'bg-white/20 text-white shadow-sm border border-white/20 font-semibold'
                                        : isLight
                                          ? 'text-slate-600 hover:text-slate-900 hover:bg-black/5'
                                          : 'text-white/60 hover:text-white hover:bg-white/10'
                                      }`}
                                  >
                                    <Icon className="w-3.5 h-3.5" />
                                    <span>{item.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Board Card Gap */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('boardGapTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.boardCardGap ?? 16}px</span>
                            </div>
                            <input
                              type="range"
                              min="8"
                              max="32"
                              step="2"
                              value={settings.boardCardGap ?? 16}
                              onChange={(e) => handleSettingsChange({ boardCardGap: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>8px</span>
                              <span>16px</span>
                              <span>32px</span>
                            </div>
                          </div>

                          {/* Board Title Font Size */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('boardTitleSizeTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.boardTitleSize || 15}px</span>
                            </div>
                            <input
                              type="range"
                              min="12"
                              max="30"
                              step="1"
                              value={settings.boardTitleSize || 15}
                              onChange={(e) => handleSettingsChange({ boardTitleSize: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>12px</span>
                              <span>20px</span>
                              <span>30px</span>
                            </div>
                          </div>

                          {/* Board Site Font Size */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('boardFontSizeTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.boardSiteFontSize || 13}px</span>
                            </div>
                            <input
                              type="range"
                              min="10"
                              max="30"
                              step="1"
                              value={settings.boardSiteFontSize || 13}
                              onChange={(e) => handleSettingsChange({ boardSiteFontSize: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>10px</span>
                              <span>18px</span>
                              <span>30px</span>
                            </div>
                          </div>

                          {/* Board Icon Size */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('boardIconSizeTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.boardIconSize || 18}px</span>
                            </div>
                            <input
                              type="range"
                              min="14"
                              max="32"
                              step="1"
                              value={settings.boardIconSize || 18}
                              onChange={(e) => handleSettingsChange({ boardIconSize: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>14px</span>
                              <span>18px</span>
                              <span>32px</span>
                            </div>
                          </div>

                          {/* Board Icon-to-Text Gap */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('boardIconTextGapTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.boardIconTextGap ?? 8}px</span>
                            </div>
                            <input
                              type="range"
                              min="4"
                              max="20"
                              step="1"
                              value={settings.boardIconTextGap ?? 8}
                              onChange={(e) => handleSettingsChange({ boardIconTextGap: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>4px</span>
                              <span>8px</span>
                              <span>20px</span>
                            </div>
                          </div>

                          {/* Board Item Spacing */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('boardItemSpacingTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.boardItemSpacing ?? 6}px</span>
                            </div>
                            <input
                              type="range"
                              min="2"
                              max="14"
                              step="1"
                              value={settings.boardItemSpacing ?? 6}
                              onChange={(e) => handleSettingsChange({ boardItemSpacing: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>2px ({t('boardItemSpacingCompact', settings.language)})</span>
                              <span>6px</span>
                              <span>14px</span>
                            </div>
                          </div>

                          {/* Board Card Opacity */}
                          {settings.boardShowCardBackground !== false && (
                            <div>
                              <div className="flex justify-between text-xs font-medium mb-1.5">
                                <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('cardOpacityTitle', settings.language)}</span>
                                <span className="font-tabular font-semibold">{Math.round((settings.boardCardOpacity ?? 0.2) * 100)}%</span>
                              </div>
                              <input
                                type="range"
                                min="0.05"
                                max="0.95"
                                step="0.05"
                                value={settings.boardCardOpacity ?? 0.2}
                                onChange={(e) => handleSettingsChange({ boardCardOpacity: parseFloat(e.target.value) })}
                                className="range-slider"
                              />
                              <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                                <span>5%</span>
                                <span>20%</span>
                                <span>95%</span>
                              </div>
                            </div>
                          )}

                          {/* Reset Board Layout Defaults Button */}
                          {!isPageLocked && <div className="pt-2">
                            <button
                              type="button"
                              onClick={() => handleSettingsChange({
                                boardAlwaysShowIcons: false,
                                boardShowTooltip: true,
                                boardShowCardBackground: true,
                                boardColumnsPerRow: 5,
                                boardAlign: 'center',
                                boardCardGap: 16,
                                boardTitleSize: 15,
                                boardSiteFontSize: 13,
                                boardIconSize: 18,
                                boardIconTextGap: 8,
                                boardItemSpacing: 6,
                                boardCardOpacity: 0.20,
                              })}
                              className={`w-full py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${isLight
                                  ? 'bg-black/[0.03] border-black/8 text-slate-600 hover:bg-black/[0.06] hover:text-slate-900'
                                  : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/[0.1] hover:text-white'
                                }`}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{t('resetCardLayout', settings.language)}</span>
                            </button>
                          </div>}
                        </>
                      ) : settings.layoutMode === 'list' ? (
                        <>
                          {/* List Show Card Background */}
                          <div className="flex items-center justify-between">
                            <div>
                              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                                {t('showCardBackground', settings.language)}
                              </div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {t('listShowCardBackgroundDesc', settings.language)}
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={settings.listShowCardBackground !== false}
                              onChange={(checked) => handleSettingsChange({ listShowCardBackground: checked })}
                              isLight={isLight}
                            />
                          </div>

                          {/* List Show Tooltip */}
                          <div className="flex items-center justify-between">
                            <div>
                              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                                {t('showTooltip', settings.language)}
                              </div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {t('showTooltipDesc', settings.language)}
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={settings.listShowTooltip !== false}
                              onChange={(checked) => handleSettingsChange({ listShowTooltip: checked })}
                              isLight={isLight}
                            />
                          </div>

                          {/* List Card Opacity (When Background is ON) */}
                          {settings.listShowCardBackground !== false && (
                            <div>
                              <div className="flex justify-between text-xs font-medium mb-1.5">
                                <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('cardOpacityTitle', settings.language)}</span>
                                <span className="font-tabular font-semibold">{Math.round((settings.listCardOpacity ?? 0.25) * 100)}%</span>
                              </div>
                              <input
                                type="range"
                                min="0.05"
                                max="0.95"
                                step="0.05"
                                value={settings.listCardOpacity ?? 0.25}
                                onChange={(e) => handleSettingsChange({ listCardOpacity: parseFloat(e.target.value) })}
                                className="range-slider"
                              />
                              <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                                <span>5%</span>
                                <span>25%</span>
                                <span>95%</span>
                              </div>
                            </div>
                          )}

                          {/* List Card Min Width */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('listCardWidthTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.listCardWidth || 200}px</span>
                            </div>
                            <input
                              type="range"
                              min="140"
                              max="320"
                              step="10"
                              value={settings.listCardWidth || 200}
                              onChange={(e) => handleSettingsChange({ listCardWidth: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>140px</span>
                              <span>200px</span>
                              <span>320px</span>
                            </div>
                          </div>

                          {/* List Card Height */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('listCardHeightTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.listCardHeight || 50}px</span>
                            </div>
                            <input
                              type="range"
                              min="36"
                              max="80"
                              step="2"
                              value={settings.listCardHeight || 50}
                              onChange={(e) => handleSettingsChange({ listCardHeight: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>36px</span>
                              <span>50px</span>
                              <span>80px</span>
                            </div>
                          </div>

                          {/* List Icon Size */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('listIconSizeTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.listIconSize || 40}px</span>
                            </div>
                            <input
                              type="range"
                              min="16"
                              max="65"
                              step="1"
                              value={settings.listIconSize || 40}
                              onChange={(e) => handleSettingsChange({ listIconSize: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>16px</span>
                              <span>40px</span>
                              <span>65px</span>
                            </div>
                          </div>

                          {/* List Title Font Size */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('listTitleFontSizeTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.listTitleFontSize || 16}px</span>
                            </div>
                            <input
                              type="range"
                              min="11"
                              max="30"
                              step="1"
                              value={settings.listTitleFontSize || 16}
                              onChange={(e) => handleSettingsChange({ listTitleFontSize: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>11px</span>
                              <span>16px</span>
                              <span>30px</span>
                            </div>
                          </div>

                          {/* List Desc / Notes Font Size */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('listDescFontSizeTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.listDescFontSize || 14}px</span>
                            </div>
                            <input
                              type="range"
                              min="9"
                              max="30"
                              step="1"
                              value={settings.listDescFontSize || 14}
                              onChange={(e) => handleSettingsChange({ listDescFontSize: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>9px</span>
                              <span>14px</span>
                              <span>30px</span>
                            </div>
                          </div>

                          {/* List Category Font Size */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('listCategoryFontSizeTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.listCategoryFontSize || 18}px</span>
                            </div>
                            <input
                              type="range"
                              min="12"
                              max="30"
                              step="1"
                              value={settings.listCategoryFontSize || 18}
                              onChange={(e) => handleSettingsChange({ listCategoryFontSize: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>12px</span>
                              <span>18px</span>
                              <span>30px</span>
                            </div>
                          </div>

                          {/* List Gap X (Horizontal) */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('gapHorizontalTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.listGapX ?? 10}px</span>
                            </div>
                            <input
                              type="range"
                              min="6"
                              max="32"
                              step="2"
                              value={settings.listGapX ?? 10}
                              onChange={(e) => handleSettingsChange({ listGapX: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>6px</span>
                              <span>10px</span>
                              <span>32px</span>
                            </div>
                          </div>

                          {/* List Gap Y (Vertical) */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('gapVerticalTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.listGapY ?? 12}px</span>
                            </div>
                            <input
                              type="range"
                              min="6"
                              max="32"
                              step="2"
                              value={settings.listGapY ?? 12}
                              onChange={(e) => handleSettingsChange({ listGapY: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>6px</span>
                              <span>12px</span>
                              <span>32px</span>
                            </div>
                          </div>

                          {/* List Icon-to-Text Gap */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('iconTextGapTitle', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.listIconTextGap ?? 10}px</span>
                            </div>
                            <input
                              type="range"
                              min="4"
                              max="24"
                              step="2"
                              value={settings.listIconTextGap ?? 10}
                              onChange={(e) => handleSettingsChange({ listIconTextGap: parseInt(e.target.value, 10) })}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>4px</span>
                              <span>10px</span>
                              <span>24px</span>
                            </div>
                          </div>

                          {/* List Icon / Card Background Style */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('iconBgTitle', settings.language)}</span>
                              <span className={`text-[10px] ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {settings.listIconBgType === 'white'
                                  ? t('iconBgWhite', settings.language)
                                  : settings.listIconBgType === 'dark'
                                  ? t('iconBgDark', settings.language)
                                  : settings.listIconBgType === 'transparent'
                                  ? t('iconBgTransparent', settings.language)
                                  : settings.listIconBgType === 'custom'
                                  ? t('iconBgCustom', settings.language)
                                  : t('iconBgFrosted', settings.language)}
                              </span>
                            </div>
                            <div className="grid grid-cols-5 gap-1.5 p-1 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/5">
                              {[
                                { id: 'frosted' as const, label: t('iconBgFrosted', settings.language) },
                                { id: 'white' as const, label: t('iconBgWhite', settings.language) },
                                { id: 'dark' as const, label: t('iconBgDark', settings.language) },
                                { id: 'transparent' as const, label: t('iconBgTransparent', settings.language) },
                                { id: 'custom' as const, label: t('iconBgCustom', settings.language) },
                              ].map((item) => {
                                const isSelected = (settings.listIconBgType || 'frosted') === item.id;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                      handleSettingsChange({ listIconBgType: item.id });
                                      handleResetSiteIconBgs();
                                    }}
                                    className={`py-1.5 px-1 rounded-lg text-xs font-medium transition-all cursor-pointer active:scale-95 text-center truncate ${
                                      isSelected
                                        ? isLight
                                          ? 'bg-white text-slate-900 shadow-xs border border-black/10 font-semibold'
                                          : 'bg-white/20 text-white shadow-sm border border-white/20 font-semibold'
                                        : isLight
                                        ? 'text-slate-600 hover:text-slate-900 hover:bg-black/5'
                                        : 'text-white/60 hover:text-white hover:bg-white/10'
                                    }`}
                                  >
                                    {item.label}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Custom Color Picker if 'custom' is selected */}
                            {settings.listIconBgType === 'custom' && (
                              <div className="mt-2.5 p-2.5 rounded-xl border flex items-center justify-between gap-3 bg-black/[0.02] dark:bg-white/[0.03] border-black/5 dark:border-white/5 animate-fade-in">
                                <div className="flex items-center gap-2 shrink-0">
                                  <label
                                    className="rounded-xl border-2 border-black/15 dark:border-white/25 flex items-center justify-center cursor-pointer relative overflow-hidden shadow-sm shrink-0 hover:scale-105 transition-transform"
                                    style={{
                                      backgroundColor: settings.listIconBgColor || '#ffffff',
                                      width: 32,
                                      height: 32,
                                      minWidth: 32,
                                      minHeight: 32,
                                    }}
                                    title={t('iconBgCustom', settings.language)}
                                  >
                                    <input
                                      type="color"
                                      value={
                                        (settings.listIconBgColor || '#ffffff').startsWith('#') && (settings.listIconBgColor || '#ffffff').length === 7
                                          ? (settings.listIconBgColor || '#ffffff')
                                          : '#ffffff'
                                      }
                                      onChange={(e) => {
                                        handleSettingsChange({ listIconBgColor: e.target.value });
                                        handleResetSiteIconBgs();
                                      }}
                                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    value={settings.listIconBgColor || '#f3f3f3'}
                                    onChange={(e) => {
                                      let val = e.target.value.trim();
                                      if (!val.startsWith('#') && val.length > 0) val = '#' + val;
                                      handleSettingsChange({ listIconBgColor: val });
                                      handleResetSiteIconBgs();
                                    }}
                                    placeholder="#F3F3F3"
                                    maxLength={7}
                                    className={`w-24 px-2 py-1 text-xs font-mono font-bold tracking-wider rounded-lg border outline-none uppercase transition-all ${
                                      isLight
                                        ? 'bg-white border-black/15 text-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500'
                                        : 'bg-white/10 border-white/20 text-white focus:border-blue-400 focus:ring-1 focus:ring-blue-400'
                                    }`}
                                  />
                                </div>

                                {/* Preset color quick dots */}
                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  {['#ffffff', '#f3f3f3', '#0f172a', '#1e293b', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'].map((hex) => {
                                    const isSelected = (settings.listIconBgColor || '#ffffff').toLowerCase() === hex.toLowerCase();
                                    const isWhite = hex.toLowerCase() === '#ffffff';
                                    return (
                                      <button
                                        key={hex}
                                        type="button"
                                        onClick={() => {
                                          handleSettingsChange({ listIconBgColor: hex });
                                          handleResetSiteIconBgs();
                                        }}
                                        style={{ backgroundColor: hex, width: 22, height: 22, minWidth: 22, minHeight: 22 }}
                                        className={`rounded-full transition-all cursor-pointer shrink-0 flex items-center justify-center ${
                                          isWhite ? 'border border-black/20 dark:border-white/40' : 'border border-black/10 dark:border-white/20'
                                        } ${
                                          isSelected
                                            ? 'scale-110 ring-2 ring-blue-500 shadow-sm'
                                            : 'hover:scale-110 opacity-90 hover:opacity-100'
                                        }`}
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Reset List Layout Defaults Button */}
                          {!isPageLocked && <div className="pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                handleSettingsChange({
                                  listShowCardBackground: true,
                                  listShowTooltip: true,
                                  listCardOpacity: 0.25,
                                  listCardWidth: 200,
                                  listCardHeight: 50,
                                  listIconSize: 40,
                                  listTitleFontSize: 16,
                                  listDescFontSize: 14,
                                  listCategoryFontSize: 18,
                                  listGapX: 10,
                                  listGapY: 12,
                                  listIconTextGap: 10,
                                  listIconBgType: 'frosted',
                                  listIconBgColor: '#ffffff',
                                });
                                handleResetSiteIconBgs();
                              }}
                              className={`w-full py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${isLight
                                  ? 'bg-black/[0.03] border-black/8 text-slate-600 hover:bg-black/[0.06] hover:text-slate-900'
                                  : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/[0.1] hover:text-white'
                                }`}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{t('resetCardLayout', settings.language)}</span>
                            </button>
                          </div>}
                        </>
                      ) : (
                        <>
                          {/* Toggle Show Site Title */}
                          <div className="flex items-center justify-between">
                            <div>
                              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                                {t('showSiteTitle', settings.language)}
                              </div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {t('showSiteTitleDesc', settings.language)}
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={settings.showSiteTitle !== false}
                              onChange={(checked) => handleSettingsChange({ showSiteTitle: checked })}
                              isLight={isLight}
                            />
                          </div>

                          {/* Toggle Grid Show Tooltip */}
                          <div className="flex items-center justify-between">
                            <div>
                              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                                {t('showTooltip', settings.language)}
                              </div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {t('showTooltipDesc', settings.language)}
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={settings.gridShowTooltip !== false}
                              onChange={(checked) => handleSettingsChange({ gridShowTooltip: checked })}
                              isLight={isLight}
                            />
                          </div>

                          {/* Toggle Free Layout Allow Overlap */}
                          <div className="flex items-center justify-between">
                            <div>
                              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                                {t('freeLayoutAllowOverlap', settings.language)}
                              </div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {t('freeLayoutAllowOverlapDesc', settings.language)}
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={settings.freeLayoutAllowOverlap ?? true}
                              onChange={(checked) => handleSettingsChange({ freeLayoutAllowOverlap: checked })}
                              isLight={isLight}
                            />
                          </div>

                          {/* Toggle Show Categories */}
                          <div className="flex items-center justify-between">
                            <div>
                              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                                {t('showCategoriesOnly', settings.language)}
                              </div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {t('categoryModeGroupsDesc', settings.language)}
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={settings.showCategories ?? false}
                              onChange={(checked) => handleSettingsChange({ showCategories: checked })}
                              isLight={isLight}
                            />
                          </div>

                          {/* Card Icon Size Slider */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('iconSizeRatio', settings.language)}</span>
                              <span className="font-tabular font-semibold">{settings.gridIconSize ?? 65}px</span>
                            </div>
                            <input
                              type="range"
                              min="32"
                              max="84"
                              step="2"
                              value={settings.gridIconSize ?? 65}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10);
                                handleSettingsChange({
                                  gridIconSize: val,
                                  iconSizeRatio: parseFloat((val / 110).toFixed(2)),
                                });
                              }}
                              className="range-slider"
                            />
                            <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                              <span>32px</span>
                              <span>{settings.gridIconSize ? `${settings.gridIconSize}px` : '65px (XXL)'}</span>
                              <span>84px</span>
                            </div>
                          </div>

                          {/* Grid Site Title Font Size */}
                          {settings.showSiteTitle !== false && (
                            <div>
                              <div className="flex justify-between text-xs font-medium mb-1.5">
                                <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('gridTitleFontSizeTitle', settings.language)}</span>
                                <span className="font-tabular font-semibold">{settings.gridTitleFontSize || 14}px</span>
                              </div>
                              <input
                                type="range"
                                min="10"
                                max="26"
                                step="1"
                                value={settings.gridTitleFontSize || 14}
                                onChange={(e) => handleSettingsChange({ gridTitleFontSize: parseInt(e.target.value, 10) })}
                                className="range-slider"
                              />
                              <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                                <span>10px</span>
                                <span>14px</span>
                                <span>26px</span>
                              </div>
                            </div>
                          )}

                          {/* Grid Icon to Text Gap */}
                          {settings.showSiteTitle !== false && (
                            <div>
                              <div className="flex justify-between text-xs font-medium mb-1.5">
                                <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('iconTextGapTitle', settings.language)}</span>
                                <span className="font-tabular font-semibold">{settings.gridIconTextGap ?? 8}px</span>
                              </div>
                              <input
                                type="range"
                                min="2"
                                max="24"
                                step="2"
                                value={settings.gridIconTextGap ?? 8}
                                onChange={(e) => handleSettingsChange({ gridIconTextGap: parseInt(e.target.value, 10) })}
                                className="range-slider"
                              />
                              <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                                <span>2px</span>
                                <span>8px</span>
                                <span>24px</span>
                              </div>
                            </div>
                          )}

                          {/* Grid Text Line Gap */}
                          {settings.showSiteTitle !== false && (
                            <div>
                              <div className="flex justify-between text-xs font-medium mb-1.5">
                                <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('gridTextLineGapTitle', settings.language)}</span>
                                <span className="font-tabular font-semibold">{settings.gridTextLineGap ?? 2}px</span>
                              </div>
                              <input
                                type="range"
                                min="0"
                                max="20"
                                step="1"
                                value={settings.gridTextLineGap ?? 2}
                                onChange={(e) => handleSettingsChange({ gridTextLineGap: parseInt(e.target.value, 10) })}
                                className="range-slider"
                              />
                              <div className={`flex justify-between text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-white/40'}`}>
                                <span>0px</span>
                                <span>2px</span>
                                <span>20px</span>
                              </div>
                            </div>
                          )}

                          {/* Grid Icon Background Style */}
                          <div>
                            <div className="flex justify-between text-xs font-medium mb-1.5">
                              <span className={isLight ? 'text-slate-700' : 'text-white/80'}>{t('iconBgTitle', settings.language)}</span>
                              <span className={`text-[10px] ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                                {settings.gridIconBgType === 'white'
                                  ? t('iconBgWhite', settings.language)
                                  : settings.gridIconBgType === 'dark'
                                  ? t('iconBgDark', settings.language)
                                  : settings.gridIconBgType === 'transparent'
                                  ? t('iconBgTransparent', settings.language)
                                  : settings.gridIconBgType === 'custom'
                                  ? t('iconBgCustom', settings.language)
                                  : t('iconBgFrosted', settings.language)}
                              </span>
                            </div>
                            <div className="grid grid-cols-5 gap-1.5 p-1 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/5">
                              {[
                                { id: 'frosted' as const, label: t('iconBgFrosted', settings.language) },
                                { id: 'white' as const, label: t('iconBgWhite', settings.language) },
                                { id: 'dark' as const, label: t('iconBgDark', settings.language) },
                                { id: 'transparent' as const, label: t('iconBgTransparent', settings.language) },
                                { id: 'custom' as const, label: t('iconBgCustom', settings.language) },
                              ].map((item) => {
                                const isSelected = (settings.gridIconBgType || 'frosted') === item.id;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                      handleSettingsChange({ gridIconBgType: item.id });
                                      handleResetSiteIconBgs();
                                    }}
                                    className={`py-1.5 px-1 rounded-lg text-xs font-medium transition-all cursor-pointer active:scale-95 text-center truncate ${
                                      isSelected
                                        ? isLight
                                          ? 'bg-white text-slate-900 shadow-xs border border-black/10 font-semibold'
                                          : 'bg-white/20 text-white shadow-sm border border-white/20 font-semibold'
                                        : isLight
                                        ? 'text-slate-600 hover:text-slate-900 hover:bg-black/5'
                                        : 'text-white/60 hover:text-white hover:bg-white/10'
                                    }`}
                                  >
                                    {item.label}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Custom Color Picker if 'custom' is selected */}
                            {settings.gridIconBgType === 'custom' && (
                              <div className="mt-2.5 p-2.5 rounded-xl border flex items-center justify-between gap-3 bg-black/[0.02] dark:bg-white/[0.03] border-black/5 dark:border-white/5 animate-fade-in">
                                <div className="flex items-center gap-2 shrink-0">
                                  <label
                                    className="rounded-xl border-2 border-black/15 dark:border-white/25 flex items-center justify-center cursor-pointer relative overflow-hidden shadow-sm shrink-0 hover:scale-105 transition-transform"
                                    style={{
                                      backgroundColor: settings.gridIconBgColor || '#ffffff',
                                      width: 32,
                                      height: 32,
                                      minWidth: 32,
                                      minHeight: 32,
                                    }}
                                    title={t('iconBgCustom', settings.language)}
                                  >
                                    <input
                                      type="color"
                                      value={
                                        (settings.gridIconBgColor || '#ffffff').startsWith('#') && (settings.gridIconBgColor || '#ffffff').length === 7
                                          ? (settings.gridIconBgColor || '#ffffff')
                                          : '#ffffff'
                                      }
                                      onChange={(e) => {
                                        handleSettingsChange({ gridIconBgColor: e.target.value });
                                        handleResetSiteIconBgs();
                                      }}
                                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    value={settings.gridIconBgColor || '#f3f3f3'}
                                    onChange={(e) => {
                                      let val = e.target.value.trim();
                                      if (!val.startsWith('#') && val.length > 0) val = '#' + val;
                                      handleSettingsChange({ gridIconBgColor: val });
                                      handleResetSiteIconBgs();
                                    }}
                                    placeholder="#F3F3F3"
                                    maxLength={7}
                                    className={`w-24 px-2 py-1 text-xs font-mono font-bold tracking-wider rounded-lg border outline-none uppercase transition-all ${
                                      isLight
                                        ? 'bg-white border-black/15 text-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500'
                                        : 'bg-white/10 border-white/20 text-white focus:border-blue-400 focus:ring-1 focus:ring-blue-400'
                                    }`}
                                  />
                                </div>

                                {/* Preset color quick dots */}
                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  {['#ffffff', '#f3f3f3', '#0f172a', '#1e293b', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'].map((hex) => {
                                    const isSelected = (settings.gridIconBgColor || '#ffffff').toLowerCase() === hex.toLowerCase();
                                    const isWhite = hex.toLowerCase() === '#ffffff';
                                    return (
                                      <button
                                        key={hex}
                                        type="button"
                                        onClick={() => {
                                          handleSettingsChange({ gridIconBgColor: hex });
                                          handleResetSiteIconBgs();
                                        }}
                                        style={{ backgroundColor: hex, width: 22, height: 22, minWidth: 22, minHeight: 22 }}
                                        className={`rounded-full transition-all cursor-pointer shrink-0 flex items-center justify-center ${
                                          isWhite ? 'border border-black/20 dark:border-white/40' : 'border border-black/10 dark:border-white/20'
                                        } ${
                                          isSelected
                                            ? 'scale-110 ring-2 ring-blue-500 shadow-sm'
                                            : 'hover:scale-110 opacity-90 hover:opacity-100'
                                        }`}
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Reset Card Layout Defaults Button */}
                          {!isPageLocked && <div className="pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                handleSettingsChange({
                                  showSiteTitle: true,
                                  gridShowTooltip: true,
                                  freeLayoutAllowOverlap: true,
                                  gridIconSize: 48,
                                  iconSizeRatio: 0.60,
                                  gridTitleFontSize: 14,
                                  gridIconTextGap: 8,
                                  gridTextLineGap: 2,
                                  gridIconBgType: 'frosted',
                                  gridIconBgColor: '#ffffff',
                                });
                                handleResetSiteIconBgs();
                                handleResetFreeWidgets();
                              }}
                              className={`w-full py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${isLight
                                  ? 'bg-black/[0.03] border-black/8 text-slate-600 hover:bg-black/[0.06] hover:text-slate-900'
                                  : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/[0.1] hover:text-white'
                                }`}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{t('resetCardLayout', settings.language)}</span>
                            </button>
                          </div>}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'behavior' && (
              <div className="space-y-3">
                {/* Language */}
                <div
                  className={`flex items-center justify-between p-3.5 rounded-2xl border duration-0 ${isLight
                    ? 'bg-black/[0.03] border-black/8 text-slate-900'
                    : 'bg-white/[0.05] border-white/10 text-white'
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 opacity-70" />
                    <span className="text-xs font-medium">{t('language', settings.language)}</span>
                  </div>
                  <CustomSelect
                    value={settings.language}
                    onChange={(val) => handleSettingsChange({ language: val as Locale })}
                    isLight={isLight}
                    className="w-44"
                    columns={2}
                    options={supportedLocales.map((loc) => ({
                      value: loc.code,
                      label: loc.label,
                      icon: <FlagIcon code={loc.code} className="w-4 h-4 shrink-0" />,
                    }))}
                  />
                </div>

                {/* Open in New Tab */}
                <div
                  className={`flex items-center justify-between p-3.5 rounded-2xl border duration-0 ${isLight
                    ? 'bg-black/[0.03] border-black/8 text-slate-900'
                    : 'bg-white/[0.05] border-white/10 text-white'
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <ExternalLink className="w-4 h-4 opacity-70" />
                    <span className="text-xs font-medium">{t('openInNewTab', settings.language)}</span>
                  </div>
                  <ToggleSwitch
                    checked={settings.openInNewTab || false}
                    onChange={(checked) => handleSettingsChange({ openInNewTab: checked })}
                    isLight={isLight}
                  />
                </div>

                {/* Show Network Mode Badge (WAN / LAN) */}
                <div
                  className={`flex items-center justify-between p-3.5 rounded-2xl border duration-0 ${isLight
                    ? 'bg-black/[0.03] border-black/8 text-slate-900'
                    : 'bg-white/[0.05] border-white/10 text-white'
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 opacity-70" />
                    <span className="text-xs font-medium">{t('showNetworkBadge', settings.language)}</span>
                  </div>
                  <ToggleSwitch
                    checked={settings.showNetworkBadge !== false}
                    onChange={(checked) => handleSettingsChange({ showNetworkBadge: checked })}
                    isLight={isLight}
                  />
                </div>

                {/* Show Clock & Time Format */}
                <div
                  className={`p-3.5 rounded-2xl border duration-0 space-y-3 ${isLight
                    ? 'bg-black/[0.03] border-black/8 text-slate-900'
                    : 'bg-white/[0.05] border-white/10 text-white'
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Clock className="w-4 h-4 opacity-70" />
                      <span className="text-xs font-medium">{t('showClockOnly', settings.language)}</span>
                    </div>
                    <ToggleSwitch
                      checked={settings.showClock || false}
                      onChange={(checked) => handleSettingsChange({ showClock: checked })}
                      isLight={isLight}
                    />
                  </div>

                  {settings.showClock && (
                    <div className={`pt-3 border-t flex items-center justify-between ${isLight ? 'border-black/8' : 'border-white/10'}`}>
                      <span className={`text-[11px] font-medium ${isLight ? 'text-slate-600' : 'text-white/70'}`}>
                        {t('timeFormat', settings.language)}
                      </span>
                      <div className={`flex p-0.5 rounded-lg border ${isLight ? 'bg-black/5 border-black/10' : 'bg-white/10 border-white/15'}`}>
                        <button
                          type="button"
                          onClick={() => handleSettingsChange({ timeFormat: '12h' })}
                          className={`px-3 py-1 rounded-md text-[11px] font-medium duration-0 cursor-pointer ${settings.timeFormat === '12h'
                            ? isLight ? 'bg-black/[0.08] text-slate-900 border border-black/10 shadow-xs font-semibold' : 'bg-white/20 text-white shadow-sm font-semibold'
                            : isLight ? 'text-slate-500 hover:text-slate-800' : 'text-white/50 hover:text-white'
                            }`}
                        >
                          {t('timeFormat12h', settings.language)}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSettingsChange({ timeFormat: '24h' })}
                          className={`px-3 py-1 rounded-md text-[11px] font-medium duration-0 cursor-pointer ${(settings.timeFormat || '24h') === '24h'
                            ? isLight ? 'bg-black/[0.08] text-slate-900 border border-black/10 shadow-xs font-semibold' : 'bg-white/20 text-white shadow-sm font-semibold'
                            : isLight ? 'text-slate-500 hover:text-slate-800' : 'text-white/50 hover:text-white'
                            }`}
                        >
                          {t('timeFormat24h', settings.language)}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Show Date */}
                <div
                  className={`flex items-center justify-between p-3.5 rounded-2xl border duration-0 ${isLight
                    ? 'bg-black/[0.03] border-black/8 text-slate-900'
                    : 'bg-white/[0.05] border-white/10 text-white'
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-4 h-4 opacity-70" />
                    <span className="text-xs font-medium">{t('showDateOnly', settings.language)}</span>
                  </div>
                  <ToggleSwitch
                    checked={settings.showDate || false}
                    onChange={(checked) => handleSettingsChange({ showDate: checked })}
                    isLight={isLight}
                  />
                </div>

                {/* Show Lunar */}
                <div
                  className={`flex items-center justify-between p-3.5 rounded-2xl border duration-0 ${isLight
                    ? 'bg-black/[0.03] border-black/8 text-slate-900'
                    : 'bg-white/[0.05] border-white/10 text-white'
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Moon className="w-4 h-4 opacity-70" />
                    <span className="text-xs font-medium">{t('showLunarOnly', settings.language)}</span>
                  </div>
                  <ToggleSwitch
                    checked={settings.showLunar ?? true}
                    onChange={(checked) => handleSettingsChange({ showLunar: checked })}
                    isLight={isLight}
                  />
                </div>

                {/* Show Search */}
                <div
                  className={`flex items-center justify-between p-3.5 rounded-2xl border duration-0 ${isLight
                    ? 'bg-black/[0.03] border-black/8 text-slate-900'
                    : 'bg-white/[0.05] border-white/10 text-white'
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Search className="w-4 h-4 opacity-70" />
                    <span className="text-xs font-medium">{t('showSearchOnly', settings.language)}</span>
                  </div>
                  <ToggleSwitch
                    checked={settings.showSearch ?? true}
                    onChange={(checked) => handleSettingsChange({ showSearch: checked })}
                    isLight={isLight}
                  />
                </div>



                {/* Show Greeting & Custom Greetings Section */}
                <div
                  className={`p-3.5 rounded-2xl border duration-0 space-y-3 ${isLight
                    ? 'bg-black/[0.03] border-black/8 text-slate-900'
                    : 'bg-white/[0.05] border-white/10 text-white'
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <MessageSquareQuote className="w-4 h-4 opacity-70" />
                      <span className="text-xs font-medium">{t('showGreetingOnly', settings.language)}</span>
                    </div>
                    <ToggleSwitch
                      checked={settings.showGreeting || false}
                      onChange={(checked) => handleSettingsChange({ showGreeting: checked })}
                      isLight={isLight}
                    />
                  </div>

                  {/* Greeting customization panel when showGreeting is enabled */}
                  {settings.showGreeting && (
                    <div
                      className={`pt-3 border-t space-y-2.5 ${isLight ? 'border-black/8' : 'border-white/10'
                        }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-[11px] font-medium ${isLight ? 'text-slate-600' : 'text-white/70'}`}>
                          {t('customGreetings', settings.language)}
                        </span>
                        {settings.customGreetings && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-medium flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            {t('customGreetingsActive', settings.language)}
                          </span>
                        )}
                      </div>

                      <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-500' : 'text-white/50'}`}>
                        {t('customGreetingsDesc', settings.language)}
                      </p>

                      <div className="flex flex-wrap gap-2 pt-1">
                        {/* Import Greetings Button */}
                        <label
                          className="glass-btn-secondary flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer duration-0"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{t('importGreetings', settings.language)}</span>
                          <input
                            type="file"
                            accept=".json"
                            onChange={handleImportGreetingsFile}
                            className="hidden"
                          />
                        </label>

                        {/* Download Template Button */}
                        <button
                          type="button"
                          onClick={handleDownloadGreetingTemplate}
                          className="glass-btn-secondary flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium duration-0 cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>{t('downloadGreetingTemplate', settings.language)}</span>
                        </button>

                        {/* Reset to Default */}
                        {settings.customGreetings && (
                          <button
                            type="button"
                            onClick={handleResetGreetings}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium duration-0 text-red-500 bg-red-500/10 hover:bg-red-500/20 border-red-500/20 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('resetGreetings', settings.language)}</span>
                          </button>
                        )}
                      </div>

                      {/* Import Status Message */}
                      {greetingStatus && (
                        <div
                          className={`text-xs p-2.5 rounded-xl flex items-center justify-between gap-2 animate-fade-in ${greetingStatus.success
                            ? isLight
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30'
                            : isLight
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : 'bg-red-500/15 text-red-200 border border-red-500/30'
                            }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {greetingStatus.success ? (
                              <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <AlertCircle className="w-4 h-4 shrink-0 text-red-500 dark:text-red-400" />
                            )}
                            <span className="break-words">{greetingStatus.text}</span>
                          </div>
                          {!greetingStatus.success && (
                            <button
                              type="button"
                              onClick={() => setGreetingStatus(null)}
                              className="p-1 rounded-lg opacity-60 hover:opacity-100 transition-opacity shrink-0 cursor-pointer"
                              aria-label={t('close', settings.language) || 'Close'}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 3. 同步 Tab (整合 WebDAV 与 Git 仓库) */}
            {activeTab === 'sync' && (
              <div className="space-y-4">
                {/* Sub-selector for Sync Method */}
                <div
                  className={`flex p-1 rounded-2xl border gap-1 ${isLight ? 'bg-black/[0.03] border-black/8' : 'bg-white/10 border-white/15'}`}
                >
                  <button
                    type="button"
                    onClick={() => setSyncProvider('webdav')}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-medium duration-0 cursor-pointer active:scale-95 ${syncProvider === 'webdav'
                      ? isLight ? 'bg-black/[0.08] text-slate-900 border border-black/10 shadow-xs font-semibold' : 'bg-white/20 text-white border border-white/25 shadow-sm font-semibold'
                      : isLight
                        ? 'text-slate-600 hover:text-slate-900'
                        : 'text-white/70 hover:text-white'
                      }`}
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>{t('webdavSync', settings.language)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncProvider('git')}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-medium duration-0 cursor-pointer active:scale-95 ${syncProvider === 'git'
                      ? isLight ? 'bg-black/[0.08] text-slate-900 border border-black/10 shadow-xs font-semibold' : 'bg-white/20 text-white border border-white/25 shadow-sm font-semibold'
                      : isLight
                        ? 'text-slate-600 hover:text-slate-900'
                        : 'text-white/70 hover:text-white'
                      }`}
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    <span>{t('gitBackup', settings.language)}</span>
                  </button>
                </div>

                {/* Sync Provider Content */}
                {syncProvider === 'webdav' ? (
                  <WebdavSettings
                    appState={appState}
                    onUpdateWebdav={onUpdateWebdav}
                    onUpdateSyncSettings={onUpdateSyncSettings}
                    onStateReload={onStateReload}
                  />
                ) : (
                  <GitSettings
                    appState={appState}
                    onUpdateGit={onUpdateGit}
                    onUpdateSyncSettings={onUpdateSyncSettings}
                    onStateReload={onStateReload}
                  />
                )}
              </div>
            )}

            {/* 4. 备份与迁移 Tab */}
            {activeTab === 'backup' && (
              <div className="space-y-4">
                {/* Bookmark Import Card */}
                {!isPageLocked && <div
                  className={`p-4 rounded-2xl border space-y-3 ${isLight ? 'bg-black/[0.02] border-black/10 text-slate-800' : 'bg-white/[0.04] border-white/10 text-white/70'
                    }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`p-2.5 rounded-xl border shrink-0 ${isLight ? 'bg-black/5 border-black/10 text-slate-800' : 'bg-white/10 border-white/15 text-white'
                        }`}
                    >
                      <Bookmark className="w-4 h-4 text-blue-500" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                        {t('importBookmarks', settings.language)}
                      </h4>
                      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-white/50">
                        {t('importBookmarksDesc', settings.language)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenBookmarkImport}
                    className="glass-btn-primary flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-xs duration-0 cursor-pointer active:scale-95"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>{t('importBookmarks', settings.language)}</span>
                  </button>
                </div>}

                <div
                  className={`p-4 rounded-2xl border space-y-3 ${isLight ? 'bg-black/[0.02] border-black/10 text-slate-800' : 'bg-white/[0.04] border-white/10 text-white/70'
                    }`}
                >
                  <div className="text-xs leading-relaxed">
                    {t('backupDescription', settings.language)}
                  </div>

                  {/* Space export selection */}
                  <div className="space-y-2 pt-1 border-t border-black/5 dark:border-white/5">
                    <span className={`text-[11px] font-medium block ${isLight ? 'text-slate-600' : 'text-white/70'}`}>
                      {t('exportSpacesTitle', settings.language)}
                    </span>
                    <div className="flex items-center gap-4 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={exportNormal}
                          onChange={(e) => setExportNormal(e.target.checked)}
                          className="rounded accent-slate-900 dark:accent-white cursor-pointer w-3.5 h-3.5"
                        />
                        <span>{t('syncNormalSpace', settings.language)}</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={exportPrivate}
                          onChange={(e) => setExportPrivate(e.target.checked)}
                          className="rounded accent-slate-900 dark:accent-white cursor-pointer w-3.5 h-3.5"
                        />
                        <span>{t('syncPrivateSpace', settings.language)}</span>
                      </label>
                    </div>
                  </div>

                  {/* Credentials export option */}
                  <div className="pt-2 border-t border-black/5 dark:border-white/5 space-y-2">
                    <label className="flex items-start gap-2 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={exportCredentials}
                        onChange={(e) => setExportCredentials(e.target.checked)}
                        className="mt-0.5 rounded accent-slate-900 dark:accent-white cursor-pointer w-3.5 h-3.5 shrink-0"
                      />
                      <span className="font-medium">
                        {t('exportIncludeCredentials', settings.language)}
                      </span>
                    </label>

                    {exportCredentials && (
                      <div className={`p-2.5 rounded-xl text-[11px] leading-relaxed border flex items-start gap-2 animate-fade-in ${isLight
                          ? 'bg-amber-500/[0.08] border-amber-500/25 text-amber-950'
                          : 'bg-amber-500/[0.12] border-amber-500/30 text-amber-200'
                        }`}>
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
                        <span>{t('exportCredentialsWarning', settings.language)}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleExport}
                      className="glass-btn-primary flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-xs duration-0 cursor-pointer active:scale-95"
                    >
                      <Download className="w-4 h-4" />
                      <span>{t('exportData', settings.language)}</span>
                    </button>

                    {!isPageLocked && <label
                      className={`flex items-center justify-center gap-2 w-full py-2.5 rounded-xl border text-xs font-medium duration-0 cursor-pointer ${isLight ? 'bg-black/[0.03] hover:bg-black/[0.07] border-black/10 text-slate-700 hover:text-slate-900' : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                        }`}
                    >
                      <Upload className="w-4 h-4" />
                      <span>{t('importData', settings.language)}</span>
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleImportFile}
                        className="hidden"
                      />
                    </label>}
                  </div>

                  {/* Reset Feature Tours */}
                  <div className="pt-3 border-t border-black/5 dark:border-white/5 flex items-center justify-between">
                    <div>
                      <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-white/80'}`}>
                        {t('resetTour', settings.language)}
                      </div>
                      <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-400' : 'text-white/40'}`}>
                        {resetTourStatus ? (
                          <span className="text-emerald-500 font-semibold">{t('resetTourDone', settings.language)}</span>
                        ) : (
                          t('resetTourDesc', settings.language)
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetTour}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 ${
                        isLight
                          ? 'bg-black/[0.03] hover:bg-black/[0.07] border-black/10 text-slate-700'
                          : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                      }`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('resetTour', settings.language)}</span>
                    </button>
                  </div>

                  {importStatus && (
                    <div
                      className={`p-2.5 rounded-xl text-xs flex items-center justify-between gap-2 animate-fade-in ${importStatus.success
                        ? isLight
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30'
                        : isLight
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-red-500/15 text-red-200 border border-red-500/30'
                        }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {importStatus.success ? (
                          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <AlertCircle className="w-4 h-4 shrink-0 text-red-500 dark:text-red-400" />
                        )}
                        <span className="break-words">{importStatus.text}</span>
                      </div>
                      {!importStatus.success && (
                        <button
                          type="button"
                          onClick={() => setImportStatus(null)}
                          className="p-1 rounded-lg opacity-60 hover:opacity-100 transition-opacity shrink-0 cursor-pointer"
                          aria-label={t('close', settings.language) || 'Close'}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Unsplash Category & Topic Modal */}
      <UnsplashTopicModal
        isOpen={isUnsplashTopicModalOpen}
        onClose={() => setIsUnsplashTopicModalOpen(false)}
        initialActiveTab={settings.unsplashActiveTab || 'nature'}
        initialKeywords={settings.unsplashKeywords || ['nature', 'landscape']}
        language={settings.language}
        isLight={isLight}
        onSave={(newActiveTab, newKeywords) => {
          handleRefreshUnsplash({
            unsplashActiveTab: newActiveTab,
            unsplashKeywords: newKeywords,
          });
        }}
      />
    </div>
  );
};
