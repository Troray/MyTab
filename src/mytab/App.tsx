import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense, lazy } from 'react';
import { Settings as SettingsIcon, Plus, Pencil, Check, LayoutGrid, Columns3, LayoutList, Globe, Home, FolderPlus, Bookmark, SquarePlus, Lock, Unlock } from 'lucide-react';
import { t } from '../locales';
import { AppState, Category, GitSyncConfig, GridPage, ProfileSyncSettings, SiteItem, ThemeSettings, WebdavConfig, FreeCanvasLayoutMap } from '../types';
import {
  loadAppState,
  saveSites,
  saveCategories,
  saveSettings,
  saveWebdavConfig,
  saveGitConfig,
  saveActiveCategory,
  savePageCategoryMap,
  saveProfileSyncSettings,
  saveProfileItems,
  saveGridPages,
  savePageLocked,
  saveActiveGridPageId,
  saveFreeLayouts,
  saveAllFreeLayouts,
  deleteGridPage,
  moveCategoryToGridPage,
  moveSiteToGridPage,
  DEFAULT_GRID_PAGES,
  setFirstLaunchComplete,
  markModeGuided,
  resetGuidedModes,
} from '../services/storage';
import { ClockHeader } from './components/ClockHeader';
import { SearchBar } from './components/SearchBar';
import { CategoryTabs } from './components/CategoryTabs';
import { CategoryBoard } from './components/CategoryBoard';
import { CategoryList } from './components/CategoryList';
import { FreeCanvas } from './components/FreeCanvas';
import { HeaderFreeGrid } from './components/HeaderFreeGrid';
import { Tooltip } from './components/Tooltip';
import { urlToBase64Icon } from '../services/metadata';
import { DEFAULT_SETTINGS, isLightMode } from '../utils/constants';
import { analyzeWallpaperLuminance, resolveTextColors, WallpaperLuminance, DEFAULT_LUMINANCE } from '../utils/wallpaperAnalyzer';

const CACHE_WARMER_DELAY = 1200; // Delay to avoid blocking initial render

// Lazy-load heavy modal/drawer components to reduce initial bundle size
const SiteModal = lazy(() => import('./components/SiteModal').then(m => ({ default: m.SiteModal })));
const SettingsDrawer = lazy(() => import('./components/SettingsDrawer').then(m => ({ default: m.SettingsDrawer })));
import { FeatureTour } from './components/FeatureTour';
const ConfirmModal = lazy(() => import('./components/ConfirmModal').then(m => ({ default: m.ConfirmModal })));
const TextColorCustomizer = lazy(() => import('./components/TextColorCustomizer').then(m => ({ default: m.TextColorCustomizer })));
const BookmarkImportModal = lazy(() => import('./components/BookmarkImportModal').then(m => ({ default: m.BookmarkImportModal })));
const CategoryModal = lazy(() => import('./components/CategoryModal').then(m => ({ default: m.CategoryModal })));

export const App: React.FC<{ initialState?: AppState }> = ({ initialState }) => {
  const [appState, setAppState] = useState<AppState | null>(initialState || null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSiteModalOpen, setIsSiteModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isBookmarkImportModalOpen, setIsBookmarkImportModalOpen] = useState(false);
  const [siteModalTargetCategoryId, setSiteModalTargetCategoryId] = useState<string | null>(null);
  const [isAddHovered, setIsAddHovered] = useState(false);
  const addHoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editingSite, setEditingSite] = useState<SiteItem | null>(null);
  const [deletingSite, setDeletingSite] = useState<SiteItem | null>(null);
  const [isCustomizingColors, setIsCustomizingColors] = useState(false);
  const [isBoardEditing, setIsBoardEditing] = useState(false);
  const [isFreeLayoutEditing, setIsFreeLayoutEditing] = useState(false);
  const [wallpaperLuminance, setWallpaperLuminance] = useState<WallpaperLuminance>(DEFAULT_LUMINANCE);
  const handleAddMouseEnter = () => {
    if (addHoverTimeoutRef.current) {
      clearTimeout(addHoverTimeoutRef.current);
      addHoverTimeoutRef.current = null;
    }
    setIsAddHovered(true);
  };

  const handleAddMouseLeave = useCallback(() => {
    addHoverTimeoutRef.current = setTimeout(() => {
      setIsAddHovered(false);
    }, 150);
  }, []);

  useEffect(() => {
    return () => {
      if (addHoverTimeoutRef.current) {
        clearTimeout(addHoverTimeoutRef.current);
      }
    };
  }, []);

  // Track OS system theme dynamic changes
  const [systemIsDark, setSystemIsDark] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemIsDark(e.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  // 1. Load state on mount
  const reloadState = useCallback(async () => {
    const data = await loadAppState();
    setAppState(data);
    if (data.activeGridPageId) {
      setActiveGridPageId(data.activeGridPageId);
    }
    if (data.pageCategoryMap) {
      setPageCategoryMap(data.pageCategoryMap);
    }
  }, []);

  useEffect(() => {
    if (!initialState) reloadState();
  }, [reloadState, initialState]);

  // 2. Background Cache Warmer: Convert any remaining remote icon URLs to Base64
  useEffect(() => {
    if (!appState || !appState.sites) return;
    const hasUncached = appState.sites.some(
      (s) => s.icon && (s.icon.startsWith('http://') || s.icon.startsWith('https://'))
    );
    if (!hasUncached) return;

    const timer = setTimeout(async () => {
      let changed = false;
      const sitesCopy = [...appState.sites];
      const BATCH_SIZE = 3;

      for (let i = 0; i < sitesCopy.length; i += BATCH_SIZE) {
        const batch = sitesCopy.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (s, idx) => {
            if (s.icon && (s.icon.startsWith('http://') || s.icon.startsWith('https://'))) {
              try {
                const base64 = await urlToBase64Icon(s.icon, 128);
                if (base64 && base64.startsWith('data:image/')) {
                  changed = true;
                  sitesCopy[i + idx] = { ...s, icon: base64 };
                }
              } catch (err) {
                console.warn('[MyTab] Cache warmer failed to convert icon:', err);
              }
            }
          })
        );
      }

      if (changed) {
        await saveSites(sitesCopy);
        setAppState((prev) => (prev ? { ...prev, sites: sitesCopy } : null));
      }
    }, CACHE_WARMER_DELAY);

    return () => clearTimeout(timer);
  }, [appState?.sites]);

  // 3. Theme mode class on document
  useEffect(() => {
    if (!appState) return;
    const mode = appState.settings.mode;
    const isDark = mode === 'dark' || (mode === 'system' && systemIsDark);

    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    }
  }, [appState?.settings?.mode, systemIsDark]);

  // 4. Background style computation (All hooks must be at top level unconditionally)
  const currentSettings: ThemeSettings = useMemo(() => {
    const raw = appState?.settings || {};
    const clean = Object.fromEntries(
      Object.entries(raw).filter(([_, v]) => v !== undefined && v !== null)
    );
    return { ...DEFAULT_SETTINGS, ...clean };
  }, [appState?.settings]);

  // Luminance analysis for wallpaper contrast with DOM rect calibration
  useEffect(() => {
    let isCancelled = false;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const runAnalysis = () => {
      analyzeWallpaperLuminance(
        currentSettings.backgroundType,
        currentSettings.backgroundValue,
        (lum) => {
          if (!isCancelled) {
            setWallpaperLuminance(lum);
          }
        }
      );
    };

    // 立即分析
    runAnalysis();

    // DOM 布局渲染就绪后进行物理坐标精确校准
    const timer = setTimeout(runAnalysis, 50);

    const handleResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!isCancelled) {
          runAnalysis();
        }
      }, 200);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
      if (resizeTimer) clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
    };
  }, [
    currentSettings.backgroundType,
    currentSettings.backgroundValue,
    currentSettings.showClock,
    currentSettings.showDate,
    currentSettings.showLunar,
    currentSettings.showGreeting,
    currentSettings.showSearch,
  ]);

  const activeThemeMode: 'light' | 'dark' =
    currentSettings.mode === 'light'
      ? 'light'
      : currentSettings.mode === 'dark'
        ? 'dark'
        : systemIsDark
          ? 'dark'
          : 'light';

  const resolvedColors = useMemo(() => {
    return resolveTextColors(currentSettings, wallpaperLuminance, activeThemeMode);
  }, [currentSettings, wallpaperLuminance, activeThemeMode]);

  const backgroundStyle = useMemo(() => {
    if (currentSettings.backgroundType === 'gradient') {
      return { background: currentSettings.backgroundValue };
    }
    if (['bing', 'unsplash', 'custom'].includes(currentSettings.backgroundType)) {
      const rawVal = currentSettings.backgroundValue || './wallpapers/default-wallpaper.svg';
      const bgUrl =
        rawVal.startsWith('http') || rawVal.startsWith('data:')
          ? rawVal
          : typeof chrome !== 'undefined' && chrome.runtime?.getURL
            ? chrome.runtime.getURL(rawVal.replace(/^\.?\//, ''))
            : rawVal.startsWith('/')
              ? rawVal
              : '/' + rawVal.replace(/^\.?\//, '');

      return {
        backgroundImage: `url("${bgUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      };
    }
    return { background: currentSettings.backgroundValue };
  }, [currentSettings.backgroundType, currentSettings.backgroundValue]);

  // Double-buffering state for seamless zero-flash cross-fade wallpaper transitions
  const visibleBgRef = useRef<React.CSSProperties>(backgroundStyle);
  const [activeBg, setActiveBg] = useState<React.CSSProperties>(backgroundStyle);
  const [incomingBg, setIncomingBg] = useState<React.CSSProperties | null>(null);
  const [isCrossFading, setIsCrossFading] = useState(false);

  useEffect(() => {
    const cur = visibleBgRef.current;
    const nxt = backgroundStyle;
    if (cur.background === nxt.background && cur.backgroundImage === nxt.backgroundImage) {
      return;
    }

    const bgUrlMatch = (backgroundStyle as any).backgroundImage?.match(/url\(["']?([^"']+)["']?\)/);
    const targetUrl = bgUrlMatch ? bgUrlMatch[1] : null;

    let isCancelled = false;

    const startTransition = () => {
      if (isCancelled) return;
      // Promote the currently visible background to the base layer so rapid clicks NEVER snap back
      setActiveBg(visibleBgRef.current);
      setIncomingBg(backgroundStyle as React.CSSProperties);
      setIsCrossFading(false);

      requestAnimationFrame(() => {
        if (!isCancelled) {
          setIsCrossFading(true);
          visibleBgRef.current = backgroundStyle as React.CSSProperties;
        }
      });
    };

    if (targetUrl) {
      const img = new Image();
      img.src = targetUrl;
      const onDone = () => {
        if (!isCancelled) {
          if ('decode' in img && typeof (img as any).decode === 'function') {
            (img as any).decode().then(startTransition).catch(startTransition);
          } else {
            startTransition();
          }
        }
      };
      if (img.complete) {
        onDone();
      } else {
        img.onload = onDone;
        img.onerror = onDone;
      }
    } else {
      startTransition();
    }

    return () => {
      isCancelled = true;
    };
  }, [backgroundStyle]);

  useEffect(() => {
    if (!isCrossFading) return;
    const timer = setTimeout(() => {
      if (incomingBg) {
        setActiveBg(incomingBg);
        visibleBgRef.current = incomingBg;
        setIncomingBg(null);
        setIsCrossFading(false);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [isCrossFading, incomingBg]);

  // Cache background for zero-delay startup on next launch (eliminates any flash)
  useEffect(() => {
    try {
      let css = '';
      const style = backgroundStyle as React.CSSProperties;
      if (style.backgroundColor) {
        css += `background-color: ${style.backgroundColor};`;
      }
      if (style.backgroundImage) {
        css += `background-image: ${style.backgroundImage};`;
      }
      // Add gradient support
      if (style.background) {
        css += `background: ${style.background};`;
      }
      if (appState?.profileId !== 'private') {
        localStorage.setItem('mytab_bg_cache', css);
        const isEffectiveLight = isLightMode(currentSettings.mode);
        localStorage.setItem('mytab_theme_mode', isEffectiveLight ? 'light' : 'dark');
      }

      // Keep document.body in sync with current background and remove stale init style
      const initStyleEl = document.getElementById('mytab-init-bg');
      if (initStyleEl) {
        initStyleEl.remove();
      }
      if (style.backgroundImage) {
        document.body.style.backgroundImage = style.backgroundImage;
        document.body.style.backgroundSize = 'cover';
        document.body.style.backgroundPosition = 'center';
        document.body.style.backgroundRepeat = 'no-repeat';
      } else if (style.background) {
        document.body.style.background = style.background as string;
      }
    } catch (e) {
      console.warn('[MyTab] Failed to cache background to localStorage:', e);
    }
  }, [backgroundStyle, currentSettings.mode]);

  const sites = appState?.sites || [];
  const categories = appState?.categories || [];
  const activeCategoryId = appState?.activeCategoryId || 'all';
  const isFirstLaunch = appState?.isFirstLaunch || false;
  const settings = currentSettings;

  const currentLayoutMode = settings.layoutMode || 'grid';
  const isTourActive = Boolean(appState && !appState.guidedModes?.[currentLayoutMode]);
  const isPageLocked = appState?.isPageLocked ?? false;

  const handleTogglePageLock = useCallback(async () => {
    if (!appState) return;
    const nextLocked = !isPageLocked;
    setAppState((prev) => (prev ? { ...prev, isPageLocked: nextLocked } : null));
    if (nextLocked) {
      setIsFreeLayoutEditing(false);
      setIsBoardEditing(false);
      setIsSiteModalOpen(false);
      setIsCategoryModalOpen(false);
      setIsBookmarkImportModalOpen(false);
      setEditingSite(null);
      setDeletingSite(null);
    }
    try {
      await savePageLocked(nextLocked, appState.profileId);
    } catch (err) {
      console.error('[MyTab] Failed to save page lock:', err);
      setAppState((prev) => (prev ? { ...prev, isPageLocked: !nextLocked } : null));
    }
  }, [appState, isPageLocked]);

  useEffect(() => {
    if (!isPageLocked) return;
    setIsFreeLayoutEditing(false);
    setIsBoardEditing(false);
  }, [isPageLocked]);

  const gridPages = useMemo(() => {
    return appState?.gridPages && appState.gridPages.length > 0
      ? appState.gridPages
      : DEFAULT_GRID_PAGES;
  }, [appState?.gridPages]);

  const [activeGridPageId, setActiveGridPageId] = useState<string>(() => {
    return initialState?.activeGridPageId || 'page-1';
  });

  const handleSelectGridPage = useCallback((pageId: string) => {
    setActiveGridPageId(pageId);
    saveActiveGridPageId(pageId).catch((err) => {
      console.warn('[MyTab] Failed to persist activeGridPageId:', err);
    });
    setAppState((prev) => (prev ? { ...prev, activeGridPageId: pageId } : null));
  }, []);

  // Keep activeGridPageId valid if pages change
  useEffect(() => {
    if (gridPages.length > 0 && !gridPages.some((p) => p.id === activeGridPageId)) {
      const fallback = gridPages[0].id;
      setActiveGridPageId(fallback);
      saveActiveGridPageId(fallback).catch(() => { });
    }
  }, [gridPages, activeGridPageId]);

  // Keyboard navigation for desktop pages (ArrowLeft / ArrowRight in Grid mode)
  useEffect(() => {
    if (settings.layoutMode !== 'grid' || !gridPages || gridPages.length <= 1) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        isSiteModalOpen ||
        isSettingsOpen ||
        isBookmarkImportModalOpen ||
        isCategoryModalOpen
      ) {
        return;
      }

      const currentIndex = gridPages.findIndex((p) => p.id === activeGridPageId);
      if (currentIndex === -1) return;

      if (e.key === 'ArrowLeft' && currentIndex > 0) {
        e.preventDefault();
        handleSelectGridPage(gridPages[currentIndex - 1].id);
      } else if (e.key === 'ArrowRight' && currentIndex < gridPages.length - 1) {
        e.preventDefault();
        handleSelectGridPage(gridPages[currentIndex + 1].id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    settings.layoutMode,
    gridPages,
    activeGridPageId,
    handleSelectGridPage,
    isSiteModalOpen,
    isSettingsOpen,
    isBookmarkImportModalOpen,
    isCategoryModalOpen,
  ]);

  const defaultPageId = gridPages[0]?.id || 'page-1';

  // Track active category per desktop page so switching desktops preserves category isolation
  const [pageCategoryMap, setPageCategoryMap] = useState<Record<string, string>>(() => {
    const initialMap = initialState?.pageCategoryMap ? { ...initialState.pageCategoryMap } : {};
    const initPageId = initialState?.activeGridPageId || 'page-1';
    if (!initialMap[initPageId] && initialState?.activeCategoryId && initialState.activeCategoryId !== 'all') {
      initialMap[initPageId] = initialState.activeCategoryId;
    }
    return initialMap;
  });

  const getActiveCategoryForPage = useCallback((pId: string) => {
    const catIdForPage = pageCategoryMap[pId];
    if (catIdForPage) {
      if (catIdForPage === 'all') return 'all';
      const exists = categories.some((c) => c.id === catIdForPage && (c.pageId || defaultPageId) === pId);
      if (exists) return catIdForPage;
    }
    // If not in pageCategoryMap, check if activeCategoryId from appState belongs to this page
    if (activeCategoryId !== 'all') {
      const belongs = categories.some((c) => c.id === activeCategoryId && (c.pageId || defaultPageId) === pId);
      if (belongs) return activeCategoryId;
    }
    return 'all';
  }, [pageCategoryMap, categories, defaultPageId, activeCategoryId]);

  const effectiveActiveCategoryId = (settings.showCategories ?? true)
    ? getActiveCategoryForPage(activeGridPageId)
    : 'all';

  // In Grid mode, categories belong to specific desktop pages.
  // Categories without a pageId default to the first desktop (defaultPageId).
  const currentGridCategories = useMemo(() => {
    return categories.filter((c) => {
      const cPageId = c.pageId || defaultPageId;
      return cPageId === activeGridPageId;
    });
  }, [categories, defaultPageId, activeGridPageId]);

  // Memoized: Filter sites based on active category and showInAll flag
  const filteredSites = useMemo(() => {
    const hiddenInAllCatIds = new Set(
      categories.filter((c) => c.showInAll === false).map((c) => c.id)
    );
    return effectiveActiveCategoryId === 'all'
      ? sites.filter((s) => !hiddenInAllCatIds.has(s.categoryId))
      : sites.filter((s) => s.categoryId === effectiveActiveCategoryId);
  }, [sites, categories, effectiveActiveCategoryId]);

  // Sites filtered by active category AND active desktop page (for Grid mode)
  const filteredGridSites = useMemo(() => {
    return filteredSites.filter((s) => (s.pageId || defaultPageId) === activeGridPageId);
  }, [filteredSites, defaultPageId, activeGridPageId]);

  // Memoized: Compute all sites for Grid mode multi-desktop carousel (strictly respecting each desktop's own active category)
  const allGridSites = useMemo(() => {
    const hiddenInAllCatIds = new Set(
      categories.filter((c) => c.showInAll === false).map((c) => c.id)
    );
    return sites.filter((s) => {
      const sitePageId = s.pageId || defaultPageId;
      const catForThisPage = (settings.showCategories ?? true)
        ? getActiveCategoryForPage(sitePageId)
        : 'all';
      if (catForThisPage !== 'all') {
        return s.categoryId === catForThisPage;
      }
      return !hiddenInAllCatIds.has(s.categoryId);
    });
  }, [sites, categories, defaultPageId, settings.showCategories, getActiveCategoryForPage]);

  // Memoized: Compute count of sites per category on active desktop page
  const siteCounts = useMemo(() => {
    const hiddenInAllCatIds = new Set(
      categories.filter((c) => c.showInAll === false).map((c) => c.id)
    );
    const counts: Record<string, number> = {};
    for (let i = 0; i < currentGridCategories.length; i++) {
      counts[currentGridCategories[i].id] = 0;
    }
    let allVisibleCount = 0;
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      const sitePageId = s.pageId || defaultPageId;
      if (sitePageId === activeGridPageId) {
        counts[s.categoryId] = (counts[s.categoryId] || 0) + 1;
        if (!hiddenInAllCatIds.has(s.categoryId)) {
          allVisibleCount++;
        }
      }
    }
    counts['all'] = allVisibleCount;
    return counts;
  }, [sites, categories, currentGridCategories, defaultPageId, activeGridPageId]);

  const handleAddGridPage = useCallback(async (name?: string) => {
    if (isPageLocked) return;
    const nextNum = gridPages.length + 1;
    const pageName = name?.trim() || `${t('defaultDesktopName', settings.language)} ${nextNum}`;
    const newPage: GridPage = {
      id: `page-${Date.now()}`,
      name: pageName,
      sortOrder: gridPages.length,
    };
    const updatedPages = [...gridPages, newPage];
    await saveGridPages(updatedPages);
    await saveActiveGridPageId(newPage.id);
    setAppState((prev) => (prev ? { ...prev, gridPages: updatedPages, activeGridPageId: newPage.id } : null));
    setActiveGridPageId(newPage.id);
  }, [gridPages, settings.language, isPageLocked]);

  const handleRenameGridPage = useCallback(async (pageId: string, newName: string) => {
    if (isPageLocked) return;
    const updatedPages = gridPages.map((p) =>
      p.id === pageId ? { ...p, name: newName.trim() } : p
    );
    await saveGridPages(updatedPages);
    setAppState((prev) => (prev ? { ...prev, gridPages: updatedPages } : null));
  }, [gridPages, isPageLocked]);

  const handleDeleteGridPage = useCallback(async (pageId: string) => {
    if (isPageLocked || gridPages.length <= 1) return;
    await deleteGridPage(pageId);
    const remaining = gridPages.filter((p) => p.id !== pageId);
    const fallbackId = remaining[0]?.id || 'page-1';
    const updatedCategories = categories.map((c) =>
      (c.pageId || defaultPageId) === pageId ? { ...c, pageId: fallbackId, updatedAt: Date.now() } : c
    );
    const updatedSites = sites.map((s) =>
      (s.pageId || defaultPageId) === pageId ? { ...s, pageId: fallbackId, updatedAt: Date.now() } : s
    );
    const nextActivePageId = activeGridPageId === pageId ? fallbackId : activeGridPageId;
    if (activeGridPageId === pageId) {
      await saveActiveGridPageId(fallbackId);
      setActiveGridPageId(fallbackId);
    }
    let nextCategoryMap = pageCategoryMap;
    if (pageId in pageCategoryMap) {
      nextCategoryMap = { ...pageCategoryMap };
      delete nextCategoryMap[pageId];
      setPageCategoryMap(nextCategoryMap);
      await savePageCategoryMap(nextCategoryMap);
    }
    setAppState((prev) =>
      prev ? { ...prev, gridPages: remaining, categories: updatedCategories, sites: updatedSites, activeGridPageId: nextActivePageId, pageCategoryMap: nextCategoryMap } : null
    );
  }, [gridPages, categories, sites, activeGridPageId, defaultPageId, pageCategoryMap, isPageLocked]);

  const handleSaveSite = useCallback(async (siteData: Partial<SiteItem>) => {
    if (isPageLocked) return;
    let updatedSites: SiteItem[];
    const now = Date.now();

    const targetCat = siteData.categoryId && siteData.categoryId !== 'all'
      ? categories.find((c) => c.id === siteData.categoryId)
      : undefined;
    const targetCatPageId = targetCat?.pageId && gridPages.some((p) => p.id === targetCat.pageId)
      ? targetCat.pageId
      : undefined;

    if (editingSite) {
      updatedSites = sites.map((s) =>
        s.id === editingSite.id
          ? ({
              ...s,
              ...siteData,
              ...(targetCatPageId ? { pageId: targetCatPageId } : {}),
              updatedAt: now,
            } as SiteItem)
          : s
      );
    } else {
      const fallbackCatId =
        activeCategoryId !== 'all' && activeCategoryId !== 'uncategorized' && categories.some((c) => c.id === activeCategoryId)
          ? activeCategoryId
          : (categories.find((c) => c.id !== 'all')?.id || 'all');
      const newSite: SiteItem = {
        id: `site-${now}`,
        title: siteData.title || '',
        url: siteData.url || '',
        urlLan: siteData.urlLan,
        description: siteData.description,
        icon: siteData.icon || '',
        iconBgType: siteData.iconBgType,
        iconBgColor: siteData.iconBgColor,
        categoryId: siteData.categoryId || fallbackCatId,
        pageId: targetCatPageId || siteData.pageId || activeGridPageId || defaultPageId,
        sortOrder: sites.length,
        createdAt: now,
        updatedAt: now,
      };
      updatedSites = [...sites, newSite];
    }

    await saveSites(updatedSites);
    setAppState((prev) => (prev ? { ...prev, sites: updatedSites } : null));
    setIsSiteModalOpen(false);
    setEditingSite(null);
  }, [sites, editingSite, activeCategoryId, categories, activeGridPageId, defaultPageId, isPageLocked]);

  const handleDeleteSite = useCallback((siteId: string) => {
    if (isPageLocked) return;
    const site = sites.find((s) => s.id === siteId);
    if (site) {
      setDeletingSite(site);
    }
  }, [sites, isPageLocked]);

  const confirmDeleteSite = useCallback(async () => {
    if (isPageLocked || !deletingSite) return;
    const updated = sites.filter((s) => s.id !== deletingSite.id);
    await saveSites(updated);
    setAppState((prev) => (prev ? { ...prev, sites: updated } : null));
    setDeletingSite(null);
  }, [sites, deletingSite, isPageLocked]);

  const handleReorderSites = useCallback(async (reorderedSites: SiteItem[]) => {
    if (isPageLocked) return;
    const reorderedMap = new Map(reorderedSites.map((s) => [s.id, s]));
    const isCrossCategory = reorderedSites.some((s) => {
      const orig = sites.find((origSite) => origSite.id === s.id);
      return orig && orig.categoryId !== s.categoryId;
    });

    let updated: SiteItem[];
    if (isCrossCategory) {
      updated = sites.map((site) => (reorderedMap.has(site.id) ? reorderedMap.get(site.id)! : site));
    } else {
      const reorderedIds = new Set(reorderedSites.map((s) => s.id));
      const reorderedIdxMap = new Map(reorderedSites.map((s, idx) => [s.id, idx]));
      let reorderedIdx = 0;
      updated = sites.map((site) => {
        if (reorderedIds.has(site.id)) {
          const nextSite = reorderedSites[reorderedIdx++];
          return { ...nextSite, sortOrder: reorderedIdxMap.get(nextSite.id) ?? 0 };
        }
        return site;
      });
    }
    setAppState((prev) => (prev ? { ...prev, sites: updated } : null));
    await saveSites(updated);
  }, [sites, isPageLocked]);

  const handleAddCategory = useCallback(async (data: { name: string; showInAll: boolean; color?: string; pageId?: string }) => {
    if (isPageLocked) return;
    const now = Date.now();
    const targetPageId = data.pageId || activeGridPageId || defaultPageId;
    const newCat: Category = {
      id: `cat-${now}`,
      name: data.name || '',
      color: data.color || undefined,
      pageId: targetPageId,
      isDefault: false,
      showInAll: data.showInAll ?? true,
      sortOrder: categories.length,
      createdAt: now,
      updatedAt: now,
    };
    const updated = [...categories, newCat];
    await saveCategories(updated);
    setAppState((prev) => (prev ? { ...prev, categories: updated } : null));
  }, [categories, activeGridPageId, defaultPageId, isPageLocked]);

  const handleUpdateCategory = useCallback(async (id: string, updates: Partial<Category>) => {
    if (isPageLocked) return;
    const now = Date.now();
    const existing = categories.find((c) => c.id === id);
    const isPageChanged = Boolean(updates.pageId && existing && (existing.pageId || defaultPageId) !== updates.pageId);

    let updatedSites = sites;
    if (isPageChanged && updates.pageId) {
      updatedSites = sites.map((s) =>
        s.categoryId === id ? { ...s, pageId: updates.pageId, updatedAt: now } : s
      );
      await saveSites(updatedSites);
    }

    const updated = categories.map((c) =>
      c.id === id ? { ...c, ...updates, updatedAt: now } : c
    );
    await saveCategories(updated);
    let nextCategoryMap = pageCategoryMap;
    if (isPageChanged && updates.pageId) {
      let changed = false;
      const copy = { ...pageCategoryMap };
      for (const [pId, cat] of Object.entries(copy)) {
        if (cat === id && pId !== updates.pageId) {
          copy[pId] = 'all';
          changed = true;
        }
      }
      if (changed) {
        nextCategoryMap = copy;
        setPageCategoryMap(nextCategoryMap);
        await savePageCategoryMap(nextCategoryMap);
      }
    }

    setAppState((prev) =>
      prev
        ? {
          ...prev,
          categories: updated,
          sites: updatedSites,
          activeCategoryId: isPageChanged && prev.activeCategoryId === id ? 'all' : prev.activeCategoryId,
          pageCategoryMap: nextCategoryMap,
        }
        : null
    );
  }, [categories, sites, defaultPageId, pageCategoryMap, isPageLocked]);

  const handleMoveCategoryToPage = useCallback(async (categoryId: string, targetPageId: string) => {
    if (isPageLocked) return;
    await moveCategoryToGridPage(categoryId, targetPageId);
    const now = Date.now();
    const updatedCategories = categories.map((c) =>
      c.id === categoryId ? { ...c, pageId: targetPageId, updatedAt: now } : c
    );
    const updatedSites = sites.map((s) =>
      s.categoryId === categoryId ? { ...s, pageId: targetPageId, updatedAt: now } : s
    );

    let nextCategoryMap = pageCategoryMap;
    let mapChanged = false;
    const copy = { ...pageCategoryMap };
    for (const [pId, cat] of Object.entries(copy)) {
      if (cat === categoryId && pId !== targetPageId) {
        copy[pId] = 'all';
        mapChanged = true;
      }
    }
    if (mapChanged) {
      nextCategoryMap = copy;
      setPageCategoryMap(nextCategoryMap);
      await savePageCategoryMap(nextCategoryMap);
    }

    setAppState((prev) =>
      prev
        ? {
          ...prev,
          categories: updatedCategories,
          sites: updatedSites,
          activeCategoryId: prev.activeCategoryId === categoryId ? 'all' : prev.activeCategoryId,
          pageCategoryMap: nextCategoryMap,
        }
        : null
    );
  }, [categories, sites, pageCategoryMap, isPageLocked]);

  const handleMoveSiteToPage = useCallback(async (siteId: string, targetPageId: string) => {
    if (isPageLocked) return;
    const site = sites.find((s) => s.id === siteId);
    if (!site) return;

    // Determine appropriate category on target page
    const targetCats = categories.filter((c) => c.id !== 'all' && (c.pageId || defaultPageId) === targetPageId);
    const catBelongsToTarget = targetCats.some((c) => c.id === site.categoryId);
    const newCategoryId = catBelongsToTarget ? site.categoryId : (targetCats[0]?.id || 'all');

    await moveSiteToGridPage(siteId, targetPageId, newCategoryId);
    const now = Date.now();
    const updatedSites = sites.map((s) =>
      s.id === siteId ? { ...s, pageId: targetPageId, categoryId: newCategoryId, updatedAt: now } : s
    );

    setAppState((prev) => {
      if (!prev) return null;
      const updatedFreeLayouts = { ...(prev.freeLayouts || {}) };
      const sourcePageId = site.pageId || defaultPageId;
      if (updatedFreeLayouts[sourcePageId]) {
        const sourceMap = { ...updatedFreeLayouts[sourcePageId] };
        delete sourceMap[`site-${siteId}`];
        updatedFreeLayouts[sourcePageId] = sourceMap;
        saveFreeLayouts(sourcePageId, sourceMap).catch(() => {});
      }
      return { ...prev, sites: updatedSites, freeLayouts: updatedFreeLayouts };
    });
  }, [sites, categories, defaultPageId, isPageLocked]);

  const handleDeleteCategory = useCallback(async (catId: string, deleteSites: boolean = false) => {
    if (isPageLocked) return;
    // Cannot delete default categories
    const target = categories.find((c) => c.id === catId);
    if (!target || target.isDefault) return;

    // Remove category
    const updatedCategories = categories.filter((c) => c.id !== catId);

    // Either delete sites or reassign sites from deleted category to default category in the current profile
    let updatedSites: SiteItem[];
    if (deleteSites) {
      updatedSites = sites.filter((s) => s.categoryId !== catId);
    } else {
      const fallbackCategoryId = categories.find((c) => c.isDefault && c.id !== 'all')?.id || categories.find((c) => c.id !== catId)?.id || 'all';
      updatedSites = sites.map((s) =>
        s.categoryId === catId ? { ...s, categoryId: fallbackCategoryId, updatedAt: Date.now() } : s
      );
    }

    let nextCategoryMap = pageCategoryMap;
    let mapChanged = false;
    const copy = { ...pageCategoryMap };
    for (const [pId, cat] of Object.entries(copy)) {
      if (cat === catId) {
        copy[pId] = 'all';
        mapChanged = true;
      }
    }
    if (mapChanged) {
      nextCategoryMap = copy;
      setPageCategoryMap(nextCategoryMap);
    }

    await saveProfileItems({
      categories: updatedCategories,
      sites: updatedSites,
      pageCategoryMap: nextCategoryMap,
      ...(activeCategoryId === catId ? { activeCategoryId: 'all' } : {}),
    });

    // If active category was deleted, switch back to 'all'
    setAppState((prev) =>
      prev
        ? {
          ...prev,
          categories: updatedCategories,
          sites: updatedSites,
          activeCategoryId: prev.activeCategoryId === catId ? 'all' : prev.activeCategoryId,
          pageCategoryMap: nextCategoryMap,
        }
        : null
    );
  }, [categories, sites, pageCategoryMap, activeCategoryId, isPageLocked]);

  const handleSelectCategory = useCallback(async (catId: string) => {
    const nextCategoryMap = {
      ...pageCategoryMap,
      [activeGridPageId]: catId,
    };
    setPageCategoryMap(nextCategoryMap);
    await saveActiveCategory(catId, nextCategoryMap);
    setAppState((prev) => (prev ? { ...prev, activeCategoryId: catId, pageCategoryMap: nextCategoryMap } : null));
  }, [activeGridPageId, pageCategoryMap]);

  const handleUpdateSyncSettings = async (newPolicy: ProfileSyncSettings) => {
    await saveProfileSyncSettings(newPolicy);
    setAppState((prev) => (prev ? { ...prev, syncSettings: newPolicy } : null));
  };


  // Handlers for Settings & WebDAV
  const handleUpdateSettings = (newSettings: Partial<ThemeSettings>) => {
    const lockedLayoutKeys = new Set([
      'cardOpacity', 'cardSize', 'iconSizeRatio', 'gridIconSize', 'maxCardsPerRow', 'showSearch',
      'showClock', 'showGreeting', 'showDate', 'showLunar', 'showCardBackground', 'showSiteTitle',
      'showCategories', 'categoryDisplayMode', 'maxNavCategories', 'iconSpacing', 'gridGapX', 'gridGapY',
      'gridTitleFontSize', 'gridCategoryFontSize', 'gridIconTextGap', 'gridTextLineGap', 'gridIconBgType',
      'gridIconBgColor', 'boardColumnsPerRow', 'boardCardGap', 'boardTitleAlign', 'boardTitleSize',
      'boardItemSpacing', 'boardShowCardBackground', 'boardCardOpacity', 'boardAlign', 'boardAlwaysShowIcons',
      'boardIconSize', 'boardSiteFontSize', 'boardIconTextGap', 'listCardWidth', 'listCardHeight',
      'listIconSize', 'listTitleFontSize', 'listDescFontSize', 'listCategoryFontSize', 'listGapX', 'listGapY',
      'listIconTextGap', 'listCardOpacity', 'listShowCardBackground', 'listIconBgType', 'listIconBgColor',
      'cardBlur', 'freeLayoutAllowOverlap', 'freeLayoutSnapGrid', 'gridShowTooltip', 'boardShowTooltip', 'listShowTooltip',
    ]);
    const cleanNewSettings = Object.fromEntries(
      Object.entries(newSettings || {}).filter(([key]) => !isPageLocked || !lockedLayoutKeys.has(key))
    ) as Partial<ThemeSettings>;
    if (isPageLocked && Object.keys(cleanNewSettings).length === 0) return;

    setAppState((prev) => {
      if (!prev) return prev;
      const cleanPrev = Object.fromEntries(
        Object.entries(prev.settings || {}).filter(([_, v]) => v !== undefined && v !== null)
      );
      const cleanNew = Object.fromEntries(
        Object.entries(cleanNewSettings || {}).filter(([_, v]) => v !== undefined && v !== null)
      );
      const stampedSettings: ThemeSettings = {
        ...DEFAULT_SETTINGS,
        ...cleanPrev,
        ...cleanNew,
        updatedAt: Date.now(),
      };
      if (cleanNew.mode !== undefined && typeof document !== 'undefined' && document.documentElement) {
        const isDark = cleanNew.mode === 'dark' || (cleanNew.mode === 'system' && systemIsDark);
        if (isDark) {
          document.documentElement.classList.add('dark');
          document.documentElement.classList.remove('light');
        } else {
          document.documentElement.classList.add('light');
          document.documentElement.classList.remove('dark');
        }
      }
      saveSettings(cleanNew, prev.profileId).catch((e) =>
        console.error('[MyTab] Failed to save settings:', e)
      );
      return {
        ...prev,
        settings: stampedSettings,
        hasCustomSettings: prev.profileId === 'private' ? true : prev.hasCustomSettings,
        hasCustomWallpaper: prev.profileId === 'private' ? true : prev.hasCustomWallpaper,
      };
    });
  };

  const handleResetSiteIconBgs = useCallback(async () => {
    if (isPageLocked) return;
    setAppState((prev) => {
      if (!prev) return prev;
      let hasChange = false;
      const updatedSites = prev.sites.map((s) => {
        if (s.iconBgType && s.iconBgType !== 'inherit') {
          hasChange = true;
          return {
            ...s,
            iconBgType: 'inherit' as const,
            iconBgColor: undefined,
          };
        }
        return s;
      });
      if (hasChange) {
        saveSites(updatedSites).catch((err) =>
          console.error('[MyTab] Failed to save reset sites:', err)
        );
        return { ...prev, sites: updatedSites };
      }
      return prev;
    });
  }, [isPageLocked]);

  const handleUpdateWebdav = async (newWebdav: WebdavConfig) => {
    await saveWebdavConfig(newWebdav);
    setAppState((prev) => (prev ? { ...prev, webdav: newWebdav } : null));
  };

  const handleUpdateGit = async (newGit: GitSyncConfig) => {
    await saveGitConfig(newGit);
    setAppState((prev) => (prev ? { ...prev, git: newGit } : null));
  };

  const handleUpdateFreeLayouts = useCallback(async (pageId: string, map: FreeCanvasLayoutMap) => {
    if (isPageLocked) return;
    setAppState((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        freeLayouts: {
          ...(prev.freeLayouts || {}),
          [pageId]: map,
        },
      };
    });
    await saveFreeLayouts(pageId, map);
  }, [isPageLocked]);

  const handleResetFreeWidgets = useCallback(async () => {
    if (isPageLocked || !appState) return;
    const currentFreeLayouts = appState.freeLayouts || {};
    const updatedFreeLayouts: Record<string, FreeCanvasLayoutMap> = {};
    const allPageIds = new Set([
      ...(appState.gridPages || []).map((p) => p.id),
      ...Object.keys(currentFreeLayouts),
      activeGridPageId,
    ]);

    const showDate = settings.showDate ?? true;
    const showLunar = settings.showLunar ?? true;
    const showSearch = settings.showSearch ?? true;
    const targetSiteStartY = showSearch ? 16 : 13;

    allPageIds.forEach((pageId) => {
      if (!pageId) return;
      const prevMap = currentFreeLayouts[pageId] ? { ...currentFreeLayouts[pageId] } : {};

      // Clear custom category pill coordinates so they auto-realign below search
      Object.keys(prevMap).forEach((k) => {
        if (k.startsWith('cat-pill-')) {
          delete prevMap[k];
        }
      });

      // Reset system widgets to their default positions and dimensions (with generous widths to prevent text truncation)
      prevMap['sys-clock'] = { id: 'sys-clock', type: 'clock', x: 18, y: 1, w: 24, h: 6 };
      if (showDate && showLunar) {
        prevMap['sys-date'] = { id: 'sys-date', type: 'date', x: 21, y: 8, w: 10, h: 2 };
        prevMap['sys-lunar'] = { id: 'sys-lunar', type: 'lunar', x: 31, y: 8, w: 8, h: 2 };
      } else if (showDate) {
        prevMap['sys-date'] = { id: 'sys-date', type: 'date', x: 24, y: 8, w: 12, h: 2 };
        delete prevMap['sys-lunar'];
      } else if (showLunar) {
        prevMap['sys-lunar'] = { id: 'sys-lunar', type: 'lunar', x: 25, y: 8, w: 10, h: 2 };
        delete prevMap['sys-date'];
      }
      prevMap['sys-greeting'] = { id: 'sys-greeting', type: 'greeting', x: 21, y: 10, w: 18, h: 2 };
      prevMap['sys-search'] = { id: 'sys-search', type: 'search', x: 18, y: 13, w: 24, h: 2 };

      // Ensure site cards do NOT overlap with search bar or header widgets:
      // If any site card has y < targetSiteStartY, shift all site cards down to maintain spacing
      const siteKeys = Object.keys(prevMap).filter((k) => k.startsWith('site-'));
      if (siteKeys.length > 0) {
        let minSiteY = Infinity;
        siteKeys.forEach((k) => {
          if (typeof prevMap[k].y === 'number') {
            minSiteY = Math.min(minSiteY, prevMap[k].y);
          }
        });

        if (minSiteY < targetSiteStartY) {
          const deltaY = targetSiteStartY - minSiteY;
          siteKeys.forEach((k) => {
            prevMap[k] = {
              ...prevMap[k],
              y: prevMap[k].y + deltaY,
            };
          });
        }
      }

      updatedFreeLayouts[pageId] = prevMap;
    });

    // Also reset header free grid layout for board and list modes with compact, zero-gap positions
    const headerMap: FreeCanvasLayoutMap = {
      'sys-clock': { id: 'sys-clock', type: 'clock', x: 16, y: 0, w: 28, h: 5 },
      'sys-greeting': { id: 'sys-greeting', type: 'greeting', x: 18, y: 6, w: 24, h: 1 },
      'sys-search': { id: 'sys-search', type: 'search', x: 16, y: 7, w: 28, h: 2 },
    };
    if (showDate && showLunar) {
      headerMap['sys-date'] = { id: 'sys-date', type: 'date', x: 22, y: 5, w: 9, h: 1 };
      headerMap['sys-lunar'] = { id: 'sys-lunar', type: 'lunar', x: 31, y: 5, w: 7, h: 1 };
    } else if (showDate) {
      headerMap['sys-date'] = { id: 'sys-date', type: 'date', x: 24, y: 5, w: 12, h: 1 };
    } else if (showLunar) {
      headerMap['sys-lunar'] = { id: 'sys-lunar', type: 'lunar', x: 25, y: 5, w: 10, h: 1 };
    }
    updatedFreeLayouts['header'] = headerMap;
    updatedFreeLayouts['header_board'] = { ...headerMap };
    updatedFreeLayouts['header_list'] = { ...headerMap };

    setAppState((prev) => (prev ? { ...prev, freeLayouts: updatedFreeLayouts } : prev));
    await saveAllFreeLayouts(updatedFreeLayouts);
  }, [appState, activeGridPageId, settings.showDate, settings.showLunar, settings.showSearch, isPageLocked]);

  const handleFinishTour = useCallback(async () => {
    const mode = settings.layoutMode || 'grid';
    const updated = await markModeGuided(mode);
    setAppState((prev) => (prev ? { ...prev, guidedModes: updated, isFirstLaunch: false } : prev));
    await setFirstLaunchComplete();
  }, [settings.layoutMode]);

  const handleResetGuidedModes = useCallback(async () => {
    await resetGuidedModes();
    setAppState((prev) => (prev ? { ...prev, guidedModes: {} } : prev));
  }, []);

  const handleOpenEditSite = useCallback((site: SiteItem) => {
    if (isPageLocked) return;
    setEditingSite(site);
    setIsSiteModalOpen(true);
  }, [isPageLocked]);

  const handleOpenAddSite = useCallback(() => {
    if (isPageLocked) return;
    setEditingSite(null);
    setIsSiteModalOpen(true);
  }, [isPageLocked]);

  const handleOpenSite = useCallback((url: string) => {
    if (settings.openInNewTab) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = url;
    }
  }, [settings.openInNewTab]);

  const handleAddSiteToCategory = useCallback((categoryId: string) => {
    if (isPageLocked) return;
    setSiteModalTargetCategoryId(categoryId);
    setAppState((prev) => prev ? { ...prev, activeCategoryId: categoryId } : null);
    setEditingSite(null);
    setIsSiteModalOpen(true);
  }, [isPageLocked]);

  if (!appState) {
    return null;
  }

  const isLight = activeThemeMode === 'light';

  return (
    <div
      className="relative min-h-screen w-full flex flex-col justify-between overflow-x-hidden selection:bg-slate-700 dark:selection:bg-slate-300 dark:selection:text-slate-900 selection:text-white"
    >
      {/* Double-buffered Seamless Background Container */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden select-none">
        {/* Active Base Wallpaper Layer */}
        <div
          style={activeBg}
          className="absolute inset-0 w-full h-full"
        />

        {/* Incoming Wallpaper Layer for seamless cross-fade */}
        {incomingBg && (
          <div
            style={incomingBg}
            className={`absolute inset-0 w-full h-full transition-opacity duration-400 ease-out ${isCrossFading ? 'opacity-100' : 'opacity-0'
              }`}
          />
        )}

        {/* Dynamic tint overlay for non-gradient wallpapers */}
        {settings.backgroundType !== 'gradient' && (
          <div
            className={`absolute inset-0 transition-colors duration-300 ${isLight ? 'bg-white/20' : 'bg-black/40'
              }`}
          />
        )}
      </div>

      {/* Top Floating Actions Bar */}
      <header
        className={`w-full flex items-center justify-between p-5 md:px-8 transition-all ${
          settings.layoutMode === 'grid'
            ? 'absolute top-0 left-0 right-0 z-20 pointer-events-none [&>*]:pointer-events-auto'
            : 'relative z-10'
        }`}
      >
        <div />

        <div
          data-tour="header-tools"
          className={`flex items-center gap-2 -mt-5 -mr-5 md:-mr-8 pt-5 pr-5 md:pr-8 pb-3 pl-4 transition-opacity duration-300 ease-out pointer-events-auto ${
            isAddHovered || isBoardEditing || isFreeLayoutEditing || isSettingsOpen || isTourActive || isPageLocked
              ? 'opacity-100'
              : 'opacity-0 hover:opacity-100 focus-within:opacity-100'
          }`}
        >
          {/* Global Network Mode Switcher (WAN 🌐 <-> LAN 🏠) */}
          <div className="relative group/tooltip flex items-center justify-center">
            <button
              onClick={() => {
                const nextNetMode = settings.networkMode === 'lan' ? 'wan' : 'lan';
                handleUpdateSettings({ networkMode: nextNetMode });
              }}
              className={`px-2 py-1.5 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 outline-none flex items-center gap-1.5 text-xs font-semibold ${
                settings.networkMode === 'lan'
                  ? isLight
                    ? 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 border border-emerald-500/30'
                    : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 border border-emerald-500/40'
                  : isLight
                    ? 'text-slate-700 hover:text-slate-900 hover:bg-black/5'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
              }`}
              aria-label={settings.networkMode === 'lan' ? t('networkModeLan', settings.language) : t('networkModeWan', settings.language)}
            >
              {settings.networkMode === 'lan' ? (
                <Home className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Globe className="w-3.5 h-3.5 opacity-70" />
              )}
              <span className="text-[10px] tracking-tight font-bold uppercase">
                {settings.networkMode === 'lan' ? 'LAN' : 'WAN'}
              </span>
            </button>
            <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium tracking-tight whitespace-nowrap opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 glass-tooltip z-50">
              {settings.networkMode === 'lan'
                ? `${t('networkModeLan', settings.language)} · ${t('networkModeSwitchTooltip', settings.language)}`
                : `${t('networkModeWan', settings.language)} · ${t('networkModeSwitchTooltip', settings.language)}`}
            </span>
          </div>



          {/* Page lock toggle */}
          <div className="relative group/tooltip flex items-center justify-center">
            <button
              type="button"
              onClick={handleTogglePageLock}
              aria-pressed={isPageLocked}
              aria-label={t(isPageLocked ? 'pageUnlock' : 'pageLock', settings.language)}
              className={`p-2 rounded-lg transition-all duration-150 cursor-pointer active:scale-90 outline-none ${
                isPageLocked
                  ? 'bg-amber-500/15 text-amber-500 dark:text-amber-400'
                  : isLight
                  ? 'text-slate-700 hover:text-slate-900 hover:bg-black/5'
                  : 'text-white/80 hover:text-white hover:bg-white/10'
              }`}
            >
              {isPageLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </button>
            <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium tracking-tight whitespace-nowrap opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 glass-tooltip z-50">
              {t(isPageLocked ? 'pageUnlockTooltip' : 'pageLockTooltip', settings.language)}
            </span>
          </div>

          {/* Quick Layout Switcher (Grid <-> Board <-> List) */}
          <div className="relative group/tooltip flex items-center justify-center">
            <button
              onClick={() => {
                if (settings.layoutMode === 'board' && isBoardEditing) {
                  setIsBoardEditing(false);
                }
                if (settings.layoutMode === 'grid' && isFreeLayoutEditing) {
                  setIsFreeLayoutEditing(false);
                }
                const nextMode =
                  settings.layoutMode === 'grid'
                    ? 'board'
                    : settings.layoutMode === 'board'
                    ? 'list'
                    : 'grid';
                handleUpdateSettings({
                  layoutMode: nextMode,
                });
              }}
              className={`p-2 rounded-lg transition-all duration-150 cursor-pointer active:scale-90 outline-none ${
                isLight
                  ? 'text-slate-700 hover:text-slate-900 hover:bg-black/5'
                  : 'text-white/80 hover:text-white hover:bg-white/10'
              }`}
            >
              {settings.layoutMode === 'board' ? (
                <Columns3 className="w-4 h-4" />
              ) : settings.layoutMode === 'list' ? (
                <LayoutList className="w-4 h-4" />
              ) : (
                <LayoutGrid className="w-4 h-4" />
              )}
            </button>
            <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium tracking-tight whitespace-nowrap opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 glass-tooltip z-50">
              {settings.layoutMode === 'board'
                ? t('layoutBoard', settings.language)
                : settings.layoutMode === 'list'
                ? t('layoutList', settings.language)
                : t('layoutGrid', settings.language)}
            </span>
          </div>

          {/* Quick Add & Board Controls (Hover Slide-out Icons) */}
          <div
            className="relative flex items-center"
            onMouseEnter={handleAddMouseEnter}
            onMouseLeave={handleAddMouseLeave}
          >
            {/* Import Bookmarks Button (reveals on hover) */}
            <div
              className={`relative group/tooltip flex items-center justify-center transition-all duration-200 ease-out ${
                isAddHovered
                  ? 'w-8 opacity-100 mr-1'
                  : 'w-0 opacity-0 mr-0 overflow-hidden pointer-events-none'
              }`}
            >
              <button
                onClick={() => {
                  if (isPageLocked) return;
                  setIsAddHovered(false);
                  setIsBookmarkImportModalOpen(true);
                }}
                tabIndex={isAddHovered ? 0 : -1}
                className={`shrink-0 p-2 rounded-lg transition-all duration-150 cursor-pointer active:scale-90 outline-none ${
                  isLight
                    ? 'text-slate-700 hover:text-slate-900 hover:bg-black/5'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <Bookmark className="w-4 h-4" />
              </button>
              {isAddHovered && (
                <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium tracking-tight whitespace-nowrap opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 glass-tooltip z-50">
                  {t('importBookmarks', settings.language)}
                </span>
              )}
            </div>

            {/* Add Desktop Page Button (only in Grid mode, reveals on hover) */}
            {settings.layoutMode === 'grid' && (
              <div
                className={`relative group/tooltip flex items-center justify-center transition-all duration-200 ease-out ${
                  isAddHovered
                    ? 'w-8 opacity-100 mr-1'
                    : 'w-0 opacity-0 mr-0 overflow-hidden pointer-events-none'
                }`}
              >
                <button
                  onClick={() => {
                    setIsAddHovered(false);
                    handleAddGridPage();
                  }}
                  tabIndex={isAddHovered ? 0 : -1}
                  className={`shrink-0 p-2 rounded-lg transition-all duration-150 cursor-pointer active:scale-90 outline-none ${
                    isLight
                      ? 'text-slate-700 hover:text-slate-900 hover:bg-black/5'
                      : 'text-white/80 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <SquarePlus className="w-4 h-4" />
                </button>
                {isAddHovered && (
                  <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium tracking-tight whitespace-nowrap opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 glass-tooltip z-50">
                    {t('addDesktopPage', settings.language)}
                  </span>
                )}
              </div>
            )}

            {/* Add Category Button (reveals on hover) */}
            <div
              className={`relative group/tooltip flex items-center justify-center transition-all duration-200 ease-out ${
                isAddHovered
                  ? 'w-8 opacity-100 mr-1'
                  : 'w-0 opacity-0 mr-0 overflow-hidden pointer-events-none'
              }`}
            >
              <button
                  onClick={() => {
                    if (isPageLocked) return;
                    setIsAddHovered(false);
                    setIsCategoryModalOpen(true);
                  }}
                tabIndex={isAddHovered ? 0 : -1}
                className={`shrink-0 p-2 rounded-lg transition-all duration-150 cursor-pointer active:scale-90 outline-none ${
                  isLight
                    ? 'text-slate-700 hover:text-slate-900 hover:bg-black/5'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <FolderPlus className="w-4 h-4" />
              </button>
              {isAddHovered && (
                <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium tracking-tight whitespace-nowrap opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 glass-tooltip z-50">
                  {t('addCategory', settings.language)}
                </span>
              )}
            </div>

            {/* Unified Edit Mode Toggle for all modes (reveals on hover or while editing) */}
            <div
              data-tour="header-edit"
              className={`relative group/tooltip flex items-center justify-center transition-all duration-200 ease-out ${
                (settings.layoutMode === 'grid' ? isFreeLayoutEditing : isBoardEditing) || isAddHovered || isTourActive
                  ? 'w-8 opacity-100 mr-1'
                  : 'w-0 opacity-0 mr-0 overflow-hidden pointer-events-none'
              }`}
            >
              <button
                onClick={() => {
                  if (isPageLocked) return;
                  if (settings.layoutMode === 'grid') {
                    setIsFreeLayoutEditing((prev) => !prev);
                  } else {
                    setIsBoardEditing((prev) => !prev);
                  }
                }}
                tabIndex={((settings.layoutMode === 'grid' ? isFreeLayoutEditing : isBoardEditing) || isAddHovered) ? 0 : -1}
                className={`shrink-0 p-2 rounded-lg transition-all duration-150 cursor-pointer active:scale-90 outline-none ${
                  (settings.layoutMode === 'grid' ? isFreeLayoutEditing : isBoardEditing)
                    ? 'bg-amber-500/15 text-amber-500 dark:text-amber-400 font-semibold'
                    : isLight
                    ? 'text-slate-700 hover:text-slate-900 hover:bg-black/5'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
                aria-label={
                  settings.layoutMode === 'grid'
                    ? isFreeLayoutEditing
                      ? t('freeLayoutDone', settings.language)
                      : t('freeLayoutEdit', settings.language)
                    : isBoardEditing
                    ? t('doneEditingBoard', settings.language)
                    : settings.layoutMode === 'list'
                    ? t('editWidgets', settings.language)
                    : t('editBoardAndWidgets', settings.language)
                }
              >
                {(settings.layoutMode === 'grid' ? isFreeLayoutEditing : isBoardEditing) ? (
                  <Check className="w-4 h-4 stroke-[2.5]" />
                ) : (
                  <Pencil className="w-4 h-4" />
                )}
              </button>
              {((settings.layoutMode === 'grid' ? isFreeLayoutEditing : isBoardEditing) || isAddHovered) && (
                <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium tracking-tight whitespace-nowrap opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 glass-tooltip z-50">
                  {settings.layoutMode === 'grid'
                    ? isFreeLayoutEditing
                      ? t('freeLayoutDone', settings.language)
                      : t('freeLayoutEdit', settings.language)
                    : isBoardEditing
                    ? t('doneEditingBoard', settings.language)
                    : settings.layoutMode === 'list'
                    ? t('editWidgets', settings.language)
                    : t('editBoardAndWidgets', settings.language)}
                </span>
              )}
            </div>

            {/* Add Shortcut / Site (+) Button */}
            <div className="relative group/tooltip flex items-center justify-center">
              <button
                onClick={() => {
                  if (isPageLocked) return;
                  setIsAddHovered(false);
                  setSiteModalTargetCategoryId(null);
                  setEditingSite(null);
                  setIsSiteModalOpen(true);
                }}
                className={`p-2 rounded-lg transition-all duration-150 cursor-pointer active:scale-90 outline-none ${
                  isLight
                    ? 'text-slate-700 hover:text-slate-900 hover:bg-black/5'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <Plus className="w-4 h-4" />
              </button>
              <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium tracking-tight whitespace-nowrap opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 glass-tooltip z-50">
                {t('addSite', settings.language)}
              </span>
            </div>
          </div>

          {/* Settings Drawer Trigger */}
          <div className="relative group/tooltip flex items-center justify-center">
            <button
              onClick={() => setIsSettingsOpen(true)}
              className={`p-2 rounded-lg transition-all duration-150 cursor-pointer active:scale-90 outline-none ${
                isLight
                  ? 'text-slate-700 hover:text-slate-900 hover:bg-black/5'
                  : 'text-white/80 hover:text-white hover:bg-white/10'
              }`}
            >
              <SettingsIcon className="w-4 h-4" />
            </button>
            <span className="pointer-events-none absolute top-full right-0 mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium tracking-tight whitespace-nowrap opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 glass-tooltip z-50">
              {t('settingsTitle', settings.language)}
            </span>
          </div>
        </div>
      </header>

      {/* Center Main Section */}
      <main
        className={`relative z-10 flex-1 flex flex-col items-center justify-start w-full pb-6 ${
          settings.layoutMode === 'grid' ? 'pt-2 px-3 md:px-6' : 'px-2 sm:px-4'
        }`}
      >
        {settings.layoutMode === 'grid' ? (
          <FreeCanvas
            sites={sites}
            categories={categories}
            settings={settings}
            resolvedColors={resolvedColors}
            isLight={isLight}
            gridPages={gridPages}
            activeGridPageId={activeGridPageId}
            isPageLocked={isPageLocked}
            isEditing={isFreeLayoutEditing}
            freeLayouts={appState.freeLayouts}
            onUpdateLayouts={handleUpdateFreeLayouts}
            onUpdateSettings={handleUpdateSettings}
            onToggleEditing={() => {
              if (!isPageLocked) setIsFreeLayoutEditing((prev) => !prev);
            }}
            onOpenSite={handleOpenSite}
            onEditSite={handleOpenEditSite}
            onDeleteSite={handleDeleteSite}
            onMoveSiteToPage={handleMoveSiteToPage}
            onAddSite={handleOpenAddSite}
            onSelectPage={handleSelectGridPage}
            onAddPage={handleAddGridPage}
            onRenamePage={handleRenameGridPage}
            onDeletePage={handleDeleteGridPage}
            onEngineChange={(engineId) =>
              handleUpdateSettings({ activeEngineId: engineId })
            }
            activeCategoryId={effectiveActiveCategoryId}
            siteCounts={siteCounts}
            onSelectCategory={handleSelectCategory}
            onAddCategory={handleAddCategory}
            onUpdateCategory={handleUpdateCategory}
            onDeleteCategory={handleDeleteCategory}
            onMoveCategoryToPage={handleMoveCategoryToPage}
            onAddSiteToCategory={handleAddSiteToCategory}
            onOpenBookmarkImport={() => setIsBookmarkImportModalOpen(true)}
          />
        ) : (
          <>
            {/* Free Grid Header for Board and List modes (separate layout keys) */}
            <HeaderFreeGrid
              settings={settings}
              resolvedColors={resolvedColors}
              isLight={isLight}
              isEditing={isBoardEditing}
              isPageLocked={isPageLocked}
              onToggleEditing={() => setIsBoardEditing(false)}
              headerLayout={
                appState?.freeLayouts?.[settings.layoutMode === 'board' ? 'header_board' : 'header_list'] ||
                appState?.freeLayouts?.['header']
              }
              onUpdateLayout={(map) =>
                handleUpdateFreeLayouts(
                  settings.layoutMode === 'board' ? 'header_board' : 'header_list',
                  map
                )
              }
              onEngineChange={(engineId) =>
                handleUpdateSettings({ activeEngineId: engineId })
              }
            />

            {/* Content View: Category Board vs Sun-Panel List */}
            {settings.layoutMode === 'board' ? (
              <CategoryBoard
                categories={categories}
                sites={sites}
                settings={settings}
                resolvedColors={resolvedColors}
                isLight={isLight}
                isEditing={isBoardEditing}
                isPageLocked={isPageLocked}
                onOpenSite={handleOpenSite}
                onEditSite={handleOpenEditSite}
                onDeleteSite={handleDeleteSite}
                onAddSiteToCategory={handleAddSiteToCategory}
                onAddCategory={handleAddCategory}
                onUpdateCategory={handleUpdateCategory}
                onDeleteCategory={handleDeleteCategory}
                onReorderSites={handleReorderSites}
              />
            ) : (
              <CategoryList
                categories={categories}
                sites={sites}
                settings={settings}
                resolvedColors={resolvedColors}
                isLight={isLight}
                isPageLocked={isPageLocked}
                onOpenSite={handleOpenSite}
                onEditSite={handleOpenEditSite}
                onDeleteSite={handleDeleteSite}
                onAddSiteToCategory={handleAddSiteToCategory}
                onAddCategory={handleAddCategory}
                onUpdateCategory={handleUpdateCategory}
                onDeleteCategory={handleDeleteCategory}
                onReorderSites={handleReorderSites}
              />
            )}
          </>
        )}
      </main>

      {/* Footer Minimalist Credit */}
      <footer className="relative z-10 w-full flex items-center justify-between p-4 px-6 text-xs text-white/40 pointer-events-none">
        <div className="w-1/3">
          {settings.backgroundType === 'unsplash' && settings.unsplashAuthorName && (
            <a
              href={`${settings.unsplashAuthorUrl}?utm_source=MyTab&utm_medium=referral`}
              target="_blank"
              rel="noreferrer"
              className={`pointer-events-auto inline-flex items-center gap-1 transition-colors ${isLight ? 'text-slate-600 hover:text-black' : 'text-white/50 hover:text-white'
                }`}
            >
              <span>Photo by</span>
              <span className="underline decoration-dotted underline-offset-2">
                {settings.unsplashAuthorName}
              </span>
              <span>on Unsplash</span>
            </a>
          )}
        </div>

        <div className="w-1/3"></div>

        <div className="w-1/3 text-right">
          <span className="pointer-events-auto inline-block">
            Crafted with passion by{' '}
            <a
              href="https://github.com/Troray/MyTab"
              target="_blank"
              rel="noreferrer"
              className={`transition-colors underline decoration-dotted underline-offset-2 ${isLight
                  ? 'hover:text-black decoration-slate-400'
                  : 'hover:text-white decoration-white/30'
                }`}
            >
              Troray
            </a>
          </span>
        </div>
      </footer>

      {/* Modals & Drawers (lazy-loaded) */}
      <Suspense fallback={null}>
        {isSiteModalOpen && (
          <SiteModal
            isOpen={isSiteModalOpen}
            editingSite={editingSite}
            categories={categories}
            targetCategoryId={siteModalTargetCategoryId || undefined}
            activeCategoryId={siteModalTargetCategoryId || (settings.layoutMode === 'grid' ? effectiveActiveCategoryId : activeCategoryId)}
            gridPages={gridPages}
            activeGridPageId={activeGridPageId}
            settings={settings}
            onClose={() => {
              setIsSiteModalOpen(false);
              setEditingSite(null);
              setSiteModalTargetCategoryId(null);
            }}
            onSave={handleSaveSite}
          />
        )}

        {isCustomizingColors && (
          <TextColorCustomizer
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onClose={() => {
              setIsCustomizingColors(false);
              setIsSettingsOpen(true);
            }}
          />
        )}

        {isSettingsOpen && (
          <SettingsDrawer
            isOpen={isSettingsOpen}
            appState={appState}
            isPageLocked={isPageLocked}
            onClose={() => setIsSettingsOpen(false)}
            onUpdateSettings={handleUpdateSettings}
            onResetSiteIconBgs={handleResetSiteIconBgs}
            onResetFreeWidgets={handleResetFreeWidgets}
            onUpdateWebdav={handleUpdateWebdav}
            onUpdateGit={handleUpdateGit}
            onUpdateSyncSettings={handleUpdateSyncSettings}
            onStateReload={reloadState}
            onOpenColorCustomizer={() => {
              setIsSettingsOpen(false);
              setIsCustomizingColors(true);
            }}
            onOpenBookmarkImport={() => {
              setIsSettingsOpen(false);
              setIsBookmarkImportModalOpen(true);
            }}
            onResetGuidedModes={handleResetGuidedModes}
          />
        )}

        {isBookmarkImportModalOpen && (
          <BookmarkImportModal
            isOpen={isBookmarkImportModalOpen}
            appState={appState}
            isPageLocked={isPageLocked}
            onClose={() => setIsBookmarkImportModalOpen(false)}
            onImportSuccess={reloadState}
          />
        )}

        {isCategoryModalOpen && (
          <CategoryModal
            isOpen={isCategoryModalOpen}
            category={null}
            settings={settings}
            gridPages={gridPages}
            activeGridPageId={activeGridPageId}
            onClose={() => setIsCategoryModalOpen(false)}
            onSave={(_, data) => handleAddCategory(data)}
          />
        )}

        {isTourActive && (
          <FeatureTour
            layoutMode={currentLayoutMode}
            language={settings.language}
            onFinish={handleFinishTour}
          />
        )}

        {/* Delete Site Shortcut Confirmation Modal */}
        {deletingSite && (
          <ConfirmModal
            isOpen={Boolean(deletingSite)}
            type="danger"
            title={`${t('deleteSite', settings.language)} - ${deletingSite?.title}`}
            message={`${t('confirmDelete', settings.language)} (${deletingSite?.title} - ${deletingSite?.url})`}
            confirmText={t('deleteSite', settings.language)}
            language={settings.language}
            isLight={isLight}
            onConfirm={confirmDeleteSite}
            onCancel={() => setDeletingSite(null)}
          />
        )}
      </Suspense>

      {/* Universal Borderless Dark Pill Tooltip */}
      <Tooltip />
    </div>
  );
};
