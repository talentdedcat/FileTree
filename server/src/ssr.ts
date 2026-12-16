/**
 * Shared SSR pre-hydration helpers for the FileTree MCP App and Sidecar backends.
 *
 * Specializes initial HTML with ONLY the user's active theme CSS, active locale,
 * active folder style SVGs, and compact warm bootstrap JSON so Frame 1 renders
 * immediately with minimal transfer size.
 */

import fsSync from 'node:fs';
import type { DirListing, UserPrefs } from './types.js';

export const THEME_CSS_PLACEHOLDER = '/*__FILETREE_THEME_CSS__*/';
export const I18N_PLACEHOLDER = '/*__FILETREE_I18N__*/null';
export const FOLDER_SVGS_PLACEHOLDER = '/*__FILETREE_FOLDER_SVGS__*/null';
export const BOOT_PLACEHOLDER = '/*__FILETREE_BOOT__*/null';
export const SIDECAR_SSR_PLACEHOLDER = '/*__FILETREE_SSR_JSON__*/null';

export interface UiAssetsBundle {
  codeThemes: Record<string, string>;
  folderThemes: Record<string, string>;
  allThemesCss: string;
  folderStyles: Record<string, [string, string]>;
  i18n: Record<'zh' | 'en', unknown>;
}

export interface ActiveSsrAssets {
  activeThemeCss: string;
  i18n: { lang: 'zh' | 'en'; raw: unknown };
  folderSvgs: Record<string, [string, string]> | null;
}

/**
 * Serialize JSON safely for embedding inside <script> tags without closing tag or separator breaks.
 */
export function serializeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Strip redundant absPath prefixes from root entries when inlining SSR JSON;
 * the client reconstructs `absPath = root + '/' + relPath` in <0.1 ms.
 */
export function compactBootstrapForSsr(payload: Record<string, unknown>, stale: boolean): Record<string, unknown> {
  const listing = payload.listing as DirListing | undefined;
  if (!listing || !Array.isArray(listing.entries)) {
    return stale ? { ...payload, _stale: true } : payload;
  }
  const compactEntries = listing.entries.map((e) => {
    const copy: Record<string, unknown> = { ...e };
    delete copy.absPath;
    return copy;
  });
  return {
    ...payload,
    ...(stale ? { _stale: true } : {}),
    listing: { ...listing, entries: compactEntries },
  };
}

/**
 * Synchronously load and parse ui_assets.json, returning null if unavailable.
 */
export function loadUiAssetsSync(assetsPath: string): UiAssetsBundle | null {
  try {
    return JSON.parse(fsSync.readFileSync(assetsPath, 'utf8')) as UiAssetsBundle;
  } catch {
    return null;
  }
}

/**
 * Extract only the CSS, locale, and folder SVGs needed for the user's active preferences.
 */
export function selectActiveSsrAssets(assets: UiAssetsBundle, prefs: UserPrefs): ActiveSsrAssets {
  const activeThemeCss =
    (assets.codeThemes[prefs.codeTheme] || '') +
    (assets.folderThemes[prefs.folderTheme] || '');
  const lang: 'zh' | 'en' = prefs.lang === 'en' ? 'en' : 'zh';
  const rawLocale = assets.i18n[lang] ?? assets.i18n.zh;
  const style = prefs.folderStyle || 'material';
  const pair = assets.folderStyles[style];
  const folderSvgs = pair && style !== 'material' && style !== 'minimal' ? { [style]: pair } : null;
  return {
    activeThemeCss,
    i18n: { lang, raw: rawLocale },
    folderSvgs,
  };
}
