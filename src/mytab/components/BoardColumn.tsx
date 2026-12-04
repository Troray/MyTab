import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Pencil, Trash2, GripVertical, ExternalLink, Globe, Home } from 'lucide-react';
import { Category, SiteItem, ThemeSettings } from '../../types';
import { ResolvedTextColors } from '../../utils/wallpaperAnalyzer';
import { DEFAULT_CATEGORY_COLORS, BOARD_DARK_TEXT_TOKENS, getCategoryDisplayName, resolveSiteUrl } from '../../utils/constants';
import { generateFallbackIcon } from '../../services/metadata';
import { t } from '../../utils/i18n';

interface BoardColumnProps {
  category: Category;
  index: number;
  sites: SiteItem[];
  settings: ThemeSettings;
  resolvedColors?: ResolvedTextColors;
  isLight?: boolean;
  isEditing?: boolean;
  isPageLocked?: boolean;
  onOpenSite: (url: string) => void;
  onEditSite: (site: SiteItem) => void;
  onDeleteSite: (siteId: string) => void;
  onAddSiteToCategory: (categoryId: string) => void;
  onEditCategory: (category: Category) => void;
  onDeleteCategory?: (categoryId: string) => void;
  // DnD Props
  draggingSiteId?: string | null;
  dropTarget?: { categoryId: string; index: number } | null;
  onDragStart?: (e: React.DragEvent, siteId: string, categoryId: string) => void;
  onDragOverSite?: (e: React.DragEvent, siteId: string, categoryId: string, index: number) => void;
  onDragOverColumn?: (e: React.DragEvent, categoryId: string) => void;
  onDrop?: (e: React.DragEvent, categoryId: string) => void;
  onDragEnd?: () => void;
}

export const BoardColumn: React.FC<BoardColumnProps> = React.memo(({
  category,
  index,
  sites,
  settings,
  resolvedColors,
  isLight: propsIsLight,
  isEditing = false,
  isPageLocked = false,
  onOpenSite,
  onEditSite,
  onDeleteSite,
  onAddSiteToCategory,
  onEditCategory,
  onDeleteCategory,
  draggingSiteId,
  dropTarget,
  onDragStart,
  onDragOverSite,
  onDragOverColumn,
  onDrop,
  onDragEnd,
}) => {
  const canEdit = isEditing && !isPageLocked;
  const isLight =
    propsIsLight !== undefined
      ? propsIsLight
      : settings.mode === 'light' ||
        (settings.mode === 'system' &&
          typeof window !== 'undefined' &&
          !window.matchMedia('(prefers-color-scheme: dark)').matches);

  const [activeMenu, setActiveMenu] = useState<
    | { type: 'site'; site: SiteItem; x: number; y: number }
    | { type: 'category'; x: number; y: number }
    | null
  >(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const handleEditSite = (site: SiteItem) => {
    if (isPageLocked) return;
    onEditSite(site);
  };

  const handleDeleteSite = (siteId: string) => {
    if (isPageLocked) return;
    onDeleteSite(siteId);
  };

  const handleAddSite = () => {
    if (isPageLocked) return;
    onAddSiteToCategory(category.id);
  };

  const handleEditCategory = () => {
    if (isPageLocked) return;
    onEditCategory(category);
  };

  const handleDeleteCategory = () => {
    if (isPageLocked) return;
    onDeleteCategory?.(category.id);
  };

  useEffect(() => {
    if (isPageLocked) {
      setActiveMenu(null);
    }
  }, [isPageLocked]);

  useEffect(() => {
    if (!activeMenu) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActiveMenu(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveMenu(null);
      }
    };

    const handleScroll = () => {
      setActiveMenu(null);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [activeMenu]);

  const handleSiteContextMenu = (e: React.MouseEvent, site: SiteItem) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 128;
    const menuHeight = 88;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8);
    setActiveMenu({ type: 'site', site, x, y });
  };

  const handleCategoryContextMenu = (e: React.MouseEvent) => {
    if (isPageLocked || category.id === 'uncategorized') return;
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 136;
    const menuHeight = 88;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8);
    setActiveMenu({ type: 'category', x, y });
  };

  // Category Title Color:
  // When board is in custom color mode or a custom boardTitle color is defined,
  // prioritize resolvedColors.boardTitle; otherwise fall back to category.color or preset palette.
  const isCustomBoardTitle =
    (settings.boardTextColorModeLight === 'custom' ||
     settings.boardTextColorModeDark === 'custom' ||
     settings.boardTextColorMode === 'custom' ||
     settings.textColorModeLight === 'custom' ||
     settings.textColorModeDark === 'custom' ||
     settings.textColorMode === 'custom' ||
     Boolean(settings.customTextColorsLight?.boardTitle) ||
     Boolean(settings.customTextColorsDark?.boardTitle) ||
     Boolean(settings.customTextColors?.boardTitle)) &&
    Boolean(resolvedColors?.boardTitle);

  const titleColor =
    (isCustomBoardTitle ? resolvedColors?.boardTitle : undefined) ||
    category.color ||
    resolvedColors?.boardTitle ||
    DEFAULT_CATEGORY_COLORS[index % DEFAULT_CATEGORY_COLORS.length];

  // Site text color: resolvedColors.boardText -> light/dark default
  const siteTextColor =
    resolvedColors?.boardText ||
    (isLight ? '#334155' : 'rgba(255, 255, 255, 0.88)');

  // Use centralized token list to decide dark-text vs light-text UI patterns
  const isDarkText = (BOARD_DARK_TEXT_TOKENS as readonly string[]).includes(siteTextColor);
  const titleAlign = settings.boardTitleAlign || 'left';
  const titleSize = settings.boardTitleSize ?? 15;
  const itemSpacing = settings.boardItemSpacing ?? 6;
  const alwaysShowIcons = settings.boardAlwaysShowIcons ?? false;
  const iconSize = settings.boardIconSize || 16;
  const siteFontSize = settings.boardSiteFontSize || 13;
  const iconTextGap = settings.boardIconTextGap || 7;

  const showCardBg = settings.boardShowCardBackground !== false;
  const boardOpacity = settings.boardCardOpacity ?? 0.20;

  // 与网格模式一致的纯净透明度机制：采用 rgba(255, 255, 255, opacity) 且不叠加高斯模糊滤镜，呈现真实通透的壁纸质感
  const cardBgStyle: React.CSSProperties = showCardBg
    ? {
        backgroundColor: `rgba(255, 255, 255, ${boardOpacity})`,
      }
    : {
        backgroundColor: 'transparent',
      };

  const isThisColTarget = dropTarget?.categoryId === category.id;

  return (
    <div
      style={cardBgStyle}
      onDragOver={(e) => {
        if (canEdit) {
          e.preventDefault();
          if (e.target === e.currentTarget) {
            onDragOverColumn?.(e, category.id);
          }
        }
      }}
      onDrop={(e) => {
        if (canEdit) {
          e.preventDefault();
          if (e.target === e.currentTarget) {
            onDrop?.(e, category.id);
          }
        }
      }}
      data-tour={index === 0 ? 'board-column' : undefined}
      className={`w-full flex flex-col rounded-2xl pt-3 px-3.5 pb-3 border duration-0 ${
        showCardBg
          ? isLight
            ? canEdit
              ? 'border-blue-500/30 ring-1 ring-blue-500/20 shadow-md shadow-black/[0.04]'
              : 'border-transparent hover:border-transparent shadow-md shadow-black/[0.04] hover:shadow-lg hover:shadow-black/10'
            : canEdit
              ? 'border-blue-400/30 ring-1 ring-blue-400/20 shadow-md shadow-black/20'
              : 'border-white/10 hover:border-white/30 shadow-md shadow-black/20 hover:shadow-lg hover:shadow-black/40'
          : canEdit
            ? isLight
              ? 'border border-dashed border-blue-500/40 bg-white/20'
              : 'border border-dashed border-blue-400/40 bg-white/[0.04]'
            : 'border-transparent'
      }`}
    >
      {/* Column Header */}
      <div
        onContextMenu={handleCategoryContextMenu}
        className={`group/header relative flex items-center pb-1.5 mb-1.5 border-b select-none ${isDarkText ? 'border-black/[0.06]' : 'border-white/10'} ${
          titleAlign === 'center'
            ? 'justify-center text-center'
            : titleAlign === 'right'
            ? 'justify-end text-right'
            : 'justify-between text-left'
        }`}
      >
        <h3
          style={{ fontSize: `${titleSize}px`, color: titleColor }}
          className={`font-bold tracking-wide truncate min-w-0 select-none cursor-default font-mono ${
            titleAlign === 'center'
              ? 'text-center w-full'
              : titleAlign === 'right'
              ? 'text-right flex-1'
              : 'text-left flex-1'
          }`}
          data-tooltip={getCategoryDisplayName(category, settings.language)}
        >
          {getCategoryDisplayName(category, settings.language)}
        </h3>

        {/* Category Actions: Only shown on hover during Edit Mode */}
        {canEdit && (
          <div
            className={`flex items-center gap-1 opacity-0 group-hover/header:opacity-100 transition-opacity duration-150 ${
              titleAlign === 'center'
                ? 'absolute right-0 top-0'
                : titleAlign === 'right'
                ? 'absolute left-0 top-0'
                : ''
            }`}
          >
            {category.id !== 'uncategorized' && (
              <button
                onClick={handleEditCategory}
                className={`p-1 rounded-md transition-colors cursor-pointer ${
                  isDarkText
                    ? 'hover:bg-black/5 text-slate-400 hover:text-slate-800'
                    : 'hover:bg-white/10 text-white/40 hover:text-white'
                }`}
                aria-label={t('editCategory', settings.language)}
                data-tooltip={t('editCategory', settings.language)}
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {!category.isDefault && onDeleteCategory && (
              <button
                onClick={handleDeleteCategory}
                className={`p-1 rounded-md transition-colors cursor-pointer ${
                  isDarkText
                    ? 'text-slate-400 hover:text-red-600 hover:bg-red-500/10'
                    : 'text-white/40 hover:text-red-400 hover:bg-red-500/10'
                }`}
                aria-label={t('deleteCategory', settings.language)}
                data-tooltip={t('deleteCategory', settings.language)}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Sites List */}
      <div
        className={`py-0.5 rounded-xl transition-colors duration-150 ${
          canEdit && isThisColTarget && sites.length === 0
            ? 'ring-2 ring-blue-500/50 bg-blue-500/[0.08]'
            : ''
        }`}
        onDragOver={(e) => {
          if (canEdit) {
            e.preventDefault();
            // Only handle column-level dragover when the pointer is directly on
            // the container background (not on any child item or indicator line).
            if (e.target === e.currentTarget) {
              onDragOverColumn?.(e, category.id);
            }
          }
        }}
        onDrop={(e) => {
          if (canEdit) {
            e.preventDefault();
            onDrop?.(e, category.id);
          }
        }}
      >
        {sites.length === 0 ? (
          <div
            className={`py-4 text-center text-xs rounded-lg transition-colors select-none border border-dashed ${
              canEdit && isThisColTarget
                ? 'border-blue-500/60 bg-blue-500/10 text-blue-500 font-medium'
                : 'border-transparent opacity-40'
            }`}
          >
            {t('emptyCategorySites', settings.language)}
          </div>
        ) : (
          sites.map((site, siteIdx) => {
            const targetUrl = resolveSiteUrl(site, settings.networkMode);
            const showBadge = settings.showNetworkBadge !== false;
            const hasDualUrl = showBadge && Boolean(site.url && site.urlLan);
            const isOnlyLan = showBadge && !site.url && Boolean(site.urlLan);
            const isCurrentLan = settings.networkMode === 'lan';
            const isBeingDragged = draggingSiteId === site.id;
            // Visual indicator conditions for drop target
            const showLineAbove = isThisColTarget && dropTarget?.index === siteIdx && !isBeingDragged;
            const showLineBelow =
              isThisColTarget &&
              dropTarget?.index === siteIdx + 1 &&
              siteIdx === sites.length - 1 &&
              !isBeingDragged;

            return (
              <div
                key={site.id}
                data-tour={index === 0 && siteIdx === 0 ? 'board-card' : undefined}
                draggable={canEdit}
                aria-label={site.title}
                aria-roledescription={canEdit ? 'draggable shortcut' : undefined}
                tabIndex={canEdit ? 0 : undefined}
                onDragStart={(e) => {
                  if (canEdit) {
                    setActiveMenu(null);
                    onDragStart?.(e, site.id, category.id);
                  }
                }}
                onContextMenu={(e) => handleSiteContextMenu(e, site)}
                onDragOver={(e) => {
                  if (canEdit) {
                    e.preventDefault();
                    e.stopPropagation();
                    onDragOverSite?.(e, site.id, category.id, siteIdx);
                  }
                }}
                onDrop={(e) => {
                  if (canEdit) {
                    e.preventDefault();
                    e.stopPropagation();
                    onDrop?.(e, category.id);
                  }
                }}
                onDragEnd={() => {
                  if (canEdit) {
                    onDragEnd?.();
                  }
                }}
                style={{
                  paddingTop: `${Math.max(1, itemSpacing / 2)}px`,
                  paddingBottom: `${Math.max(1, itemSpacing / 2)}px`,
                }}
                data-tooltip={
                  settings.boardShowTooltip !== false
                    ? (site.description?.trim() ? site.description : targetUrl)
                    : undefined
                }
                className={`group/item board-site-row relative flex items-center justify-between px-2 -mx-1 rounded-lg duration-0 transition-colors ${
                  canEdit && isBeingDragged ? 'opacity-30' : 'opacity-100'
                } ${
                  canEdit
                    ? 'cursor-grab active:cursor-grabbing select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400/60 rounded-lg'
                    : 'cursor-pointer'
                } ${
                  isDarkText
                    ? 'hover:bg-black/[0.06] active:bg-black/[0.10]'
                    : 'hover:bg-white/[0.14] active:bg-white/[0.18]'
                }`}
                onClick={() => {
                  if (!canEdit) {
                    onOpenSite(targetUrl);
                  }
                }}
              >
                {/* Zero-layout-shift Drop Indicator: Above
                   Rendered absolute inside the item row so the DOM layout never shifts during dragover */}
                {canEdit && showLineAbove && (
                  <div className="absolute -top-[1.5px] left-1 right-1 h-[3px] bg-blue-500 rounded-full shadow-sm shadow-blue-500/50 pointer-events-none z-20" />
                )}

                {/* Zero-layout-shift Drop Indicator: Below (only for the last item when appending to end) */}
                {canEdit && showLineBelow && (
                  <div className="absolute -bottom-[1.5px] left-1 right-1 h-[3px] bg-blue-500 rounded-full shadow-sm shadow-blue-500/50 pointer-events-none z-20" />
                )}

                {/* Grip Handle for visual drag affordance in Edit Mode */}
                {canEdit && (
                  <GripVertical className="w-3.5 h-3.5 -ml-1 mr-1 flex-shrink-0 opacity-25 group-hover/item:opacity-75 transition-opacity pointer-events-none" />
                )}

                {/* Site Icon */}
                <div
                  className="board-site-icon-box"
                  style={alwaysShowIcons ? {
                    width: `${iconSize + 4}px`,
                    height: `${iconSize + 4}px`,
                    opacity: 1,
                    marginRight: `${iconTextGap}px`,
                  } : undefined}
                >
                  <img
                    src={site.icon || generateFallbackIcon(site.title || targetUrl)}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="board-site-icon-img"
                    style={{
                      width: `${iconSize}px`,
                      height: `${iconSize}px`,
                      ...(alwaysShowIcons ? { transform: 'scale(1)' } : {}),
                    }}
                    onError={(e) => {
                      (e.target as HTMLElement).setAttribute('src', generateFallbackIcon(site.title || targetUrl));
                    }}
                  />
                </div>

                {/* Site Title with WAN / LAN Badge */}
                <div className="flex items-center gap-1.5 min-w-0 flex-1 pr-2 overflow-hidden">
                  <span
                    style={{
                      color: siteTextColor,
                      fontSize: `${siteFontSize}px`,
                    }}
                    className="font-medium tracking-tight truncate select-none transition-colors leading-tight pointer-events-none"
                  >
                    {site.title}
                  </span>

                  {/* Dual URL indicator badge */}
                  {hasDualUrl && (
                    <span
                      className={`shrink-0 px-1 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider ${
                        isCurrentLan
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                          : 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                      }`}
                      title={
                        isCurrentLan
                          ? `${t('networkModeLan', settings.language)}: ${site.urlLan}`
                          : `${t('networkModeWan', settings.language)}: ${site.url}`
                      }
                    >
                      {isCurrentLan ? 'LAN' : 'WAN'}
                    </span>
                  )}

                  {/* LAN-only indicator badge */}
                  {isOnlyLan && (
                    <span
                      className="shrink-0 px-1 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                      title={`${t('networkModeLan', settings.language)}: ${site.urlLan}`}
                    >
                      LAN
                    </span>
                  )}
                </div>

                {/* Site Action Icons: Only shown on hover during Edit Mode */}
                {canEdit && (
                  <div
                    className="flex items-center gap-0.5 opacity-0 group-hover/item:opacity-100 transition-opacity duration-150"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => handleEditSite(site)}
                      className={`p-0.5 rounded transition-colors cursor-pointer ${
                        isDarkText
                          ? 'text-slate-400 hover:text-slate-800 hover:bg-black/5'
                          : 'text-white/40 hover:text-white hover:bg-white/10'
                      }`}
                      aria-label={t('editSite', settings.language)}
                      data-tooltip={t('editSite', settings.language)}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => handleDeleteSite(site.id)}
                      className={`p-0.5 rounded transition-colors cursor-pointer ${
                        isDarkText
                          ? 'text-slate-400 hover:text-red-600 hover:bg-red-500/10'
                          : 'text-white/40 hover:text-red-400 hover:bg-red-500/10'
                      }`}
                      aria-label={t('deleteSite', settings.language)}
                      data-tooltip={t('deleteSite', settings.language)}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Quick Add Site Button: Only shown in Edit Mode (Minimalist '+' icon button) */}
      {canEdit && (
        <div className="mt-2 pt-1 border-t border-dashed border-black/10 dark:border-white/10 flex justify-center animate-fade-in">
          <button
            onClick={handleAddSite}
            className={`p-1.5 rounded-full transition-all duration-150 cursor-pointer group/add-site flex items-center justify-center ${
              isDarkText
                ? 'text-slate-400 hover:text-slate-800 hover:bg-black/[0.05] active:scale-95'
                : 'text-white/40 hover:text-white hover:bg-white/10 active:scale-95'
            }`}
            aria-label={t('addSiteToCategory', settings.language)}
            data-tooltip={t('addSiteToCategory', settings.language)}
          >
            <Plus className="w-4 h-4 transition-transform duration-150 group-hover/add-site:scale-110" />
          </button>
        </div>
      )}

      {/* Context Menu (Triggered by Right-Click on Any Site) */}
      {activeMenu && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          style={{
            top: `${activeMenu.y}px`,
            left: `${activeMenu.x}px`,
          }}
          className={`glass-dropdown fixed min-w-[170px] max-w-[220px] py-1.5 rounded-xl border shadow-2xl z-[9999] animate-scale-in text-xs font-medium overflow-hidden select-none ${
            isLight
              ? 'border-black/10 shadow-black/15 text-slate-800'
              : 'border-white/15 shadow-black/50 text-white'
          }`}
        >
          {activeMenu.type === 'site' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const targetUrl = resolveSiteUrl(activeMenu.site, settings.networkMode);
                  setActiveMenu(null);
                  window.open(targetUrl, '_blank', 'noopener,noreferrer');
                }}
                className={`flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                  isLight
                    ? 'text-slate-700 hover:bg-black/5 hover:text-slate-900'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t('openInNewTab', settings.language)}</span>
              </button>

              {activeMenu.site.url && (
                <button
                  type="button"
                  onClick={() => {
                    const wan = activeMenu.site.url;
                    setActiveMenu(null);
                    window.open(wan, '_blank', 'noopener,noreferrer');
                  }}
                  className={`flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                    isLight
                      ? 'text-slate-700 hover:bg-black/5 hover:text-slate-900'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 text-blue-500" />
                  <span className="truncate">{t('openWanUrl', settings.language)}</span>
                </button>
              )}

              {activeMenu.site.urlLan && (
                <button
                  type="button"
                  onClick={() => {
                    const lan = activeMenu.site.urlLan!;
                    setActiveMenu(null);
                    window.open(lan, '_blank', 'noopener,noreferrer');
                  }}
                  className={`flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                    isLight
                      ? 'text-slate-700 hover:bg-black/5 hover:text-slate-900'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Home className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="truncate">{t('openLanUrl', settings.language)}</span>
                </button>
              )}

              {!isPageLocked && (
                <div className={`my-1 border-t ${isLight ? 'border-black/5' : 'border-white/10'}`} />
              )}

              {!isPageLocked && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const siteToEdit = activeMenu.site;
                      setActiveMenu(null);
                      handleEditSite(siteToEdit);
                    }}
                    className={`flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                      isLight
                        ? 'text-slate-700 hover:bg-black/5 hover:text-slate-900'
                        : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{t('editSite', settings.language)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const siteIdToDelete = activeMenu.site.id;
                      setActiveMenu(null);
                      handleDeleteSite(siteIdToDelete);
                    }}
                    className={`flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                      isLight
                        ? 'text-red-600 hover:bg-red-50'
                        : 'text-red-400 hover:bg-red-500/10'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('deleteSite', settings.language)}</span>
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              {!isPageLocked && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMenu(null);
                      handleEditCategory();
                    }}
                    className={`flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                      isLight
                        ? 'text-slate-700 hover:bg-black/5 hover:text-slate-900'
                        : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{t('editCategory', settings.language)}</span>
                  </button>
                  {!category.isDefault && onDeleteCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMenu(null);
                        handleDeleteCategory();
                      }}
                      className={`flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                        isLight
                          ? 'text-red-600 hover:bg-red-50'
                          : 'text-red-400 hover:bg-red-500/10'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('deleteCategory', settings.language)}</span>
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>,
        document.body
      )}
    </div>
  );
});
