import { Locale, TranslationKey } from '../locales';
export type { Locale, TranslationKey };

export interface BookmarkSourceMeta {
  sourceId?: string;
  path?: string[];
  addDate?: number;
  importSource: 'browser_api' | 'html_file';
}

export interface GridPage {
  id: string;
  name: string;
  sortOrder: number;
}

export interface PresetGradient {
  name: string;
  nameKey?: TranslationKey;
  value: string;
}

export type FreeWidgetType = 'clock' | 'date' | 'lunar' | 'greeting' | 'search' | 'site' | 'category-pill';

export interface FreeWidgetLayout {
  id: string; // 'sys-clock' | 'sys-date' | 'sys-lunar' | 'sys-greeting' | 'sys-search' | `site-${siteId}` | `cat-pill-${categoryId}`
  type: FreeWidgetType;
  x: number; // grid column (0-59)
  y: number; // grid row (0-...)
  w: number; // width in grid columns
  h: number; // height in grid rows
  zIndex?: number;
  isLocked?: boolean;
}

export type FreeCanvasLayoutMap = Record<string, FreeWidgetLayout>;

export type IconBgType = 'frosted' | 'white' | 'dark' | 'transparent' | 'custom';

export interface SiteItem {
  id: string;
  title: string;
  titleKey?: TranslationKey;
  url: string;
  urlLan?: string; // LAN / internal network URL
  description?: string; // Remarks / notes
  icon?: string;
  categoryId: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  bookmark?: BookmarkSourceMeta;
  pageId?: string;
  iconBgType?: IconBgType | 'inherit';
  iconBgColor?: string;
}

export interface Category {
  id: string;
  name: string;
  nameKey?: TranslationKey;
  sortOrder: number;
  color?: string;
  isDefault?: boolean;
  showInAll?: boolean;
  createdAt?: number;
  updatedAt?: number;
  pageId?: string;
  bookmarkSource?: {
    folderId?: string;
    path?: string[];
  };
}

export interface SearchEngine {
  id: string;
  name: string;
  nameKey?: TranslationKey;
  urlPattern: string; // e.g. 'https://www.google.com/search?q=%s'
  icon?: string;
}

export type ThemeMode = 'system' | 'dark' | 'light';
export type BackgroundType = 'gradient' | 'bing' | 'unsplash' | 'custom' | 'color';
export type TextColorMode = 'auto' | 'light' | 'dark' | 'custom';
export type NetworkMode = 'wan' | 'lan';

export interface CustomTextColors {
  clock?: string;
  date?: string;
  greeting?: string;
  search?: string;
  tabs?: string;
  cards?: string;
  boardText?: string;
  boardTitle?: string;
  listCategory?: string;
  listTitle?: string;
  listDesc?: string;
  gridCategory?: string;
  gridTitle?: string;
}

export interface CustomGreetings {
  morning?: string[];
  noon?: string[];
  afternoon?: string[];
  evening?: string[];
  night?: string[];
}

export interface ThemeSettings {
  mode: ThemeMode;
  layoutMode?: 'grid' | 'board' | 'list';
  networkMode?: NetworkMode;
  backgroundType: BackgroundType;
  backgroundValue: string;
  cardBlur?: number; // 废弃：保留可选兼容旧版存储
  cardOpacity: number; // 0.1 ~ 1.0 (default 0.2)
  cardSize: number; // in px or scale: e.g. 90 ~ 160 (default 110)
  iconSizeRatio?: number; // 0.28 ~ 0.85, default 0.60
  gridIconSize?: number; // Unified icon size in px (28 ~ 80px, default 48)
  maxCardsPerRow?: number; // e.g. 4 ~ 12 (default 8)
  activeEngineId: string;
  openInNewTab: boolean;
  showNetworkBadge?: boolean; // Whether to display WAN / LAN network badge on site shortcuts (default: true)
  timeFormat?: '12h' | '24h';
  showSearch: boolean;
  showClock: boolean;
  showGreeting: boolean;
  showDate: boolean;
  showLunar?: boolean;
  showCardBackground?: boolean;
  showSiteTitle?: boolean;
  showCategories?: boolean;
  categoryDisplayMode?: 'tabs' | 'groups'; // 'tabs' for category tabs bar, 'groups' for standalone draggable group containers
  maxNavCategories?: number; // Max categories shown on navbar before folding to 'More' (0 means unlimited, default 6)
  iconSpacing?: number; // Spacing/compactness between icons in icon-only mode (8 ~ 48px, default 20)

  // Grid Mode fine-tuning
  gridGapX?: number; // Horizontal gap between cards (8 ~ 40px, default 16)
  gridGapY?: number; // Vertical gap between cards (8 ~ 40px, default 16)
  gridTitleFontSize?: number; // Title font size (10 ~ 26px, default 14)
  gridCategoryFontSize?: number; // Category tabs font size (12 ~ 22px, default 14)
  gridIconTextGap?: number; // Distance between icon and title (2 ~ 24px, default 8)
  gridTextLineGap?: number; // Distance between title and subtitle lines (0 ~ 20px, default 2)
  gridIconBgType?: IconBgType; // Icon background style: 'frosted' (default) | 'white' | 'dark' | 'transparent' | 'custom'
  gridIconBgColor?: string; // Custom color for icon background (hex or rgba)

  // Board Mode
  boardColumnsPerRow?: number; // Board view columns per row (2 ~ 8, default 5)
  boardCardGap?: number; // Board view gap between cards (8 ~ 32px, default 16)
  boardTitleAlign?: 'left' | 'center' | 'right'; // Board category title alignment (default 'left')
  boardTitleSize?: number; // Board category title font size (12 ~ 22px, default 15)
  boardItemSpacing?: number; // Board site item vertical spacing (2 ~ 14px, default 6)
  boardShowCardBackground?: boolean; // Board view show card background (default true)
  boardCardOpacity?: number; // Board view card opacity (0.05 ~ 0.95, default 0.20)
  boardAlign?: 'left' | 'center' | 'right'; // Board view column alignment when columns are fewer than max (default 'center')
  boardAlwaysShowIcons?: boolean; // Always show site icons without waiting for hover
  boardIconSize?: number; // Board site icon size (14 ~ 28px, default 16)
  boardSiteFontSize?: number; // Board site text font size (11 ~ 18px, default 13)
  boardIconTextGap?: number; // Gap between icon and title in board item (4 ~ 16px, default 7)

  // List Mode (Sun-Panel layout)
  listCardWidth?: number; // Min width of each pill card in px (140 ~ 320px, default 200)
  listCardHeight?: number; // Card height in px (36 ~ 80px, default 50)
  listIconSize?: number; // Icon size (16 ~ 65px, default 40)
  listTitleFontSize?: number; // Title font size (11 ~ 30px, default 16)
  listDescFontSize?: number; // Description / remark font size (9 ~ 30px, default 14)
  listCategoryFontSize?: number; // Category title font size (12 ~ 30px, default 18)
  listGapX?: number; // Horizontal gap between cards (6 ~ 32px, default 10)
  listGapY?: number; // Vertical gap between cards (6 ~ 32px, default 12)
  listIconTextGap?: number; // Gap between icon and text block (4 ~ 24px, default 10)
  listCardOpacity?: number; // Card opacity (0.05 ~ 0.95, default 0.22)
  listShowCardBackground?: boolean; // Show card background (default true)
  listIconBgType?: IconBgType; // List card/icon background style: 'frosted' (default) | 'white' | 'dark' | 'transparent' | 'custom'
  listIconBgColor?: string; // Custom color for list card background (hex or rgba)

  // Free Layout Settings
  freeLayoutAllowOverlap?: boolean; // Whether components can overlap (default: true)
  freeLayoutSnapGrid?: number; // Snap grid step in px (0 for continuous pixel, >0 for snap)

  // Mode-specific Tooltip Switches
  gridShowTooltip?: boolean; // Show tooltip in Grid mode (default true)
  boardShowTooltip?: boolean; // Show tooltip in Board mode (default true)
  listShowTooltip?: boolean; // Show tooltip in List mode (default true)
  language: Locale;
  textColorMode?: TextColorMode;
  customTextColors?: CustomTextColors;
  textColorModeLight?: TextColorMode;
  customTextColorsLight?: CustomTextColors;
  textColorModeDark?: TextColorMode;
  customTextColorsDark?: CustomTextColors;
  gridTextColorMode?: TextColorMode;
  gridTextColorModeLight?: TextColorMode;
  gridTextColorModeDark?: TextColorMode;
  boardTextColorMode?: TextColorMode;
  boardTextColorModeLight?: TextColorMode;
  boardTextColorModeDark?: TextColorMode;
  listTextColorMode?: TextColorMode;
  listTextColorModeLight?: TextColorMode;
  listTextColorModeDark?: TextColorMode;
  customGreetings?: CustomGreetings;
  unsplashAccessKey?: string;
  unsplashActiveTab?: string;
  unsplashKeywords?: string[];
  unsplashCustomQuery?: string;
  unsplashAuthorName?: string;
  unsplashAuthorUrl?: string;
  unsplashLastUrl?: string;
  customBackgroundUrl?: string;
  gradientLastValue?: string;
  updatedAt?: number;
}

export type ConflictStrategy = 'local' | 'remote' | 'merge';

export interface WebdavConfig {
  enabled: boolean;
  url: string;
  username: string;
  password?: string;
  syncPath: string; // e.g. '/mytab/MyTab-Backup.json'
  autoSync: boolean;
  lastSyncTime?: number;
  lastSyncStatus?: 'success' | 'failed' | 'in_progress';
  lastSyncError?: string;
  conflictStrategy: ConflictStrategy;
}

export type GitProvider = 'github' | 'gitee';
export type GitSyncMode = 'gist' | 'repo';

export interface GitPlatformConfig {
  mode?: GitSyncMode;
  gistId?: string;
  owner: string;
  repo: string;
  branch: string;
  path: string;
  token: string;
  lastSyncTime?: number;
  lastSyncStatus?: 'success' | 'failed' | 'in_progress';
  lastSyncError?: string;
}

export interface GitSyncConfig {
  enabled: boolean;
  provider: GitProvider;
  autoSync: boolean;
  providers?: {
    github?: GitPlatformConfig;
    gitee?: GitPlatformConfig;
  };
  // Active provider properties (for backward compatibility & direct access)
  mode?: GitSyncMode; // 'repo' (default) or 'gist'
  gistId?: string; // Gist ID for gist mode
  owner: string;
  repo: string;
  branch: string;
  path: string; // e.g. 'mytab-backup.json'
  token: string;
  lastSyncTime?: number;
  lastSyncStatus?: 'success' | 'failed' | 'in_progress';
  lastSyncError?: string;
}

export type ProfileId = 'normal' | 'private';

export interface WallpaperSettings {
  backgroundType?: BackgroundType;
  backgroundValue?: string;
  customBackgroundUrl?: string;
  unsplashAccessKey?: string;
  unsplashActiveTab?: string;
  unsplashKeywords?: string[];
  unsplashCustomQuery?: string;
  unsplashAuthorName?: string;
  unsplashAuthorUrl?: string;
  unsplashLastUrl?: string;
  textColorMode?: TextColorMode;
  customTextColors?: CustomTextColors;
  textColorModeLight?: TextColorMode;
  customTextColorsLight?: CustomTextColors;
  textColorModeDark?: TextColorMode;
  customTextColorsDark?: CustomTextColors;
  gridTextColorMode?: TextColorMode;
  gridTextColorModeLight?: TextColorMode;
  gridTextColorModeDark?: TextColorMode;
  boardTextColorMode?: TextColorMode;
  boardTextColorModeLight?: TextColorMode;
  boardTextColorModeDark?: TextColorMode;
  listTextColorMode?: TextColorMode;
  listTextColorModeLight?: TextColorMode;
  listTextColorModeDark?: TextColorMode;
}

export interface ProfileData {
  sites: SiteItem[];
  categories: Category[];
  activeCategoryId: string;
  gridPages?: GridPage[];
  activeGridPageId?: string;
  isPageLocked?: boolean;
  pageCategoryMap?: Record<string, string>;
  freeLayouts?: Record<string, FreeCanvasLayoutMap>; // keyed by gridPageId e.g. 'page-1'
  settings?: Partial<ThemeSettings>;
  wallpaper?: WallpaperSettings;
}

export interface ProfileContainer {
  version: number;
  profiles: Record<ProfileId, ProfileData>;
}

export interface ProfileSyncSettings {
  normal: boolean;
  private: boolean;
}

export interface SyncPayload {
  version: number;
  timestamp: number;
  profiles?: Partial<Record<ProfileId, ProfileData>>;
  categories?: Category[]; // V1 backward compatibility
  sites?: SiteItem[];      // V1 backward compatibility
  gridPages?: GridPage[];
  freeLayouts?: Record<string, FreeCanvasLayoutMap>;
  settings: ThemeSettings;
}

export interface AppState {
  profileId: ProfileId;
  categories: Category[];
  sites: SiteItem[];
  gridPages?: GridPage[];
  activeGridPageId?: string;
  isPageLocked?: boolean;
  pageCategoryMap?: Record<string, string>;
  freeLayouts?: Record<string, FreeCanvasLayoutMap>;
  settings: ThemeSettings;
  webdav: WebdavConfig;
  git: GitSyncConfig;
  syncSettings: ProfileSyncSettings;
  activeCategoryId: string;
  isFirstLaunch: boolean;
  guidedModes?: Record<string, boolean>;
  hasCustomSettings?: boolean;
  hasCustomWallpaper?: boolean;
}

export type BookmarkOrganizeStrategy = 'smart' | 'top_level' | 'deepest_leaf';
export type BookmarkDuplicateStrategy = 'skip' | 'overwrite' | 'keep_both';

export interface RawBookmarkNode {
  id: string;
  title: string;
  url?: string;
  icon?: string;
  children?: RawBookmarkNode[];
  dateAdded?: number;
}

export interface BookmarkImportOptions {
  strategy: BookmarkOrganizeStrategy;
  duplicateStrategy: BookmarkDuplicateStrategy;
  selectedFolderIds: string[];
  targetProfileId: ProfileId;
  language?: Locale;
}

export interface BookmarkImportPreviewCategory {
  name: string;
  originalPath: string[];
  siteCount: number;
  sampleSites: Array<{ title: string; url: string }>;
}

export interface BookmarkImportPreviewStats {
  totalUrls: number;
  validUrls: number;
  duplicateUrls: number;
  ignoredFolders: number;
  predictedCategories: BookmarkImportPreviewCategory[];
}

export interface BookmarkImportResult {
  success: boolean;
  importedSitesCount: number;
  importedCategoriesCount: number;
  skippedDuplicatesCount: number;
  error?: string;
}



