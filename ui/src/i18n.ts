/**
 * Lightweight runtime i18n wrapper for FileTree.
 *
 * The server inlines ONLY the active locale JSON into window.__FILETREE_I18N__
 * on resources/read; switching languages in Settings lazy-loads the other table.
 */

import type { RawLocale } from './i18n_locales.js';
import type { Lang } from './types.js';

export type { RawLocale };

export interface Messages {
  appName: string;
  loading: string;
  openPathPlaceholder: string;
  switchWorkspace: string;
  goPath: string;
  parentDir: string;
  tabFiles: string;
  tabChanges: string;
  tabSearch: string;
  filterTreePlaceholder: string;
  searchFilesPlaceholder: string;
  searchContentPlaceholder: string;
  searchModeFiles: string;
  searchModeContent: string;
  includeIgnored: string;
  caseSensitive: string;
  newFile: string;
  newFolder: string;
  refresh: string;
  collapseAll: string;
  settings: string;
  gitSettingsTitle: string;
  ignoreModeLabel: string;
  ignoreModeDim: string;
  ignoreModeHide: string;
  ignoreModeNormal: string;
  ignoreItalicLabel: string;
  ignoreBlurLabel: string;
  ignoreOpacityLabel: string;
  displayOptionsTitle: string;
  showHiddenLabel: string;
  showGitDirLabel: string;
  showGitStatusLabel: string;
  foldersFirstLabel: string;
  sortByLabel: string;
  sortName: string;
  sortMtime: string;
  sortSize: string;
  sortAsc: string;
  sortDesc: string;
  languageLabel: string;
  codeThemeLabel: string;
  folderThemeLabel: string;
  folderStyleLabel: string;
  folderStyleMaterial: string;
  folderStyleCatppuccin: string;
  folderStyleSymbols: string;
  folderStyleBearded: string;
  folderStyleMacos: string;
  folderStyleVscode: string;
  folderStyleOutline: string;
  folderStyleMinimal: string;
  themeSectionTitle: string;
  folderThemeSemantic: string;
  folderThemeVibrant: string;
  folderThemePastel: string;
  folderThemeNordic: string;
  folderThemeAmber: string;
  folderThemeMono: string;
  emptyDir: string;
  noMatches: string;
  noGitRepo: string;
  noGitChanges: string;
  selectFileHint: string;
  backToTree: string;
  previewMdBtn: string;
  tablePreviewBtn: string;
  sourceBtn: string;
  diffBtn: string;
  saveBtn: string;
  savingBtn: string;
  revertBtn: string;
  copyAtPath: string;
  copyPath: string;
  copyRelPath: string;
  openNativeTab: string;
  attachToChat: string;
  citeSelectionToChat: (range?: [number, number]) => string;
  floatCiteLabel: (range?: [number, number]) => string;
  citeFileToChat: string;
  copySelectionText: string;
  clearCitedContext: (count: number) => string;
  toastAlreadyCited: (name: string) => string;
  toastClearedContext: string;
  closeTab: string;
  closeOtherTabs: string;
  closeTabsRight: string;
  closeAllTabs: string;
  keepTabOpen: string;
  imgBackdropChecker: string;
  imgBackdropLight: string;
  imgBackdropDark: string;
  rename: string;
  move: string;
  duplicate: string;
  delete: string;
  expandAllLoaded: string;
  loadMoreEntries: (shown: number, total: number) => string;
  loadFullFile: string;
  truncatedBanner: (loaded: string, total: string) => string;
  binaryFileNotice: string;
  readonlyBadge: string;
  unsavedBadge: string;
  ignoredBadge: string;
  ignoredRuleTooltip: (source: string, line: number, pattern: string) => string;
  noDiffNotice: string;
  deleteConfirmTitle: string;
  deleteConfirmFile: (relPath: string) => string;
  deleteConfirmDir: (relPath: string, childCount?: number) => string;
  moveModalTitle: string;
  moveModalLabel: string;
  unsavedModalTitle: string;
  unsavedModalBody: (name: string) => string;
  saveAndContinue: string;
  conflictModalTitle: string;
  conflictModalBody: string;
  reloadFromDisk: string;
  forceOverwrite: string;
  discardChanges: string;
  cancel: string;
  confirm: string;
  confirmDelete: string;
  toastSaved: (name: string) => string;
  toastCreated: (relPath: string) => string;
  toastRenamed: (newRel: string) => string;
  toastDuplicated: (newRel: string) => string;
  toastDeleted: (relPath: string) => string;
  toastCopied: string;
  toastAttached: (name: string) => string;
  toastAttachedUpdated: (name: string) => string;
  toastCitedCopied: (name: string) => string;
  toastAttachUnsupported: string;
  toastNativeUnsupported: string;
  statusItems: (count: number) => string;
  statusLines: (count: number) => string;
  statusCursor: (line: number, col: number) => string;
  workspaceGroupProjects: string;
  workspaceGroupRecent: string;
  newFilePlaceholder: string;
  newFolderPlaceholder: string;
  searchPromptHint: string;
  searching: string;
  searchCount: (n: number, truncated: boolean) => string;
  tipSwitchWorkspace: string;
  tipPathInput: string;
  tipParentDir: string;
  tipGitPill: (branch: string, changedCount: number, repoRoot: string) => string;
  tipSettings: string;
  tipTabFiles: string;
  tipTabChanges: (count: number) => string;
  tipTabSearch: string;
  tipNewFile: string;
  tipNewFolder: string;
  tipRowNewFile: string;
  tipCollapseAll: string;
  tipRefresh: string;
  tipClearFilter: string;
  tipClearSearch: string;
  tipSearchModeFiles: string;
  tipSearchModeContent: string;
  tipIncludeIgnored: string;
  tipCaseSensitive: string;
  tipChevExpand: string;
  tipChevCollapse: string;
  tipSymlink: (target?: string) => string;
  tipIgnoredEntry: string;
  tipReadonlyBadge: string;
  tipGitStatus: (code: string, kind: string) => string;
  tipGitDirStatus: (kind: string) => string;
  tipFileSize: (sizeText: string) => string;
  tipAttachToChat: string;
  tipRename: string;
  tipDelete: string;
  tipBackToTree: string;
  tipCrumbDir: (dir: string) => string;
  tipCrumbFile: (absPath: string) => string;
  tipTabItem: (relPath: string, dirty: boolean, preview: boolean) => string;
  tipCloseTab: string;
  tipSaveBtn: string;
  tipRevertBtn: string;
  tipSourceBtn: string;
  tipPreviewMdBtn: string;
  tipSvgPreviewBtn: string;
  tipTablePreviewBtn: string;
  tipDiffBtn: string;
  tipCopyAtPath: string;
  tipOpenNative: string;
  tipImgBackdrop: (mode: 'checker' | 'light' | 'dark') => string;
  tipStatusItems: string;
  tipStatusIgnore: string;
  tipStatusLang: (langName: string) => string;
  tipStatusCursor: string;
  tipStatusLines: string;
  tipStatusEol: (eol: string) => string;
  tipStatusSize: string;
  tipFontDec: string;
  tipFontInc: string;
  tipIgnoreModeDim: string;
  tipIgnoreModeHide: string;
  tipIgnoreModeNormal: string;
  notGitBadge: string;
  statusNotGit: string;
  tipNotGitBadge: string;
  settingsNotGitNote: string;
  branchPopoverTitle: string;
  branchDetachedBadge: string;
  branchSearchPlaceholder: string;
  branchLocalGroup: string;
  branchRemoteGroup: string;
  branchRemoteTag: string;
  branchLoading: string;
  branchEmpty: string;
  branchCreateFromHead: (name: string) => string;
  branchSwitching: string;
  branchViewChanges: (count: number) => string;
  toastBranchSwitched: (name: string) => string;
  toastBranchTabClosed: (count: number) => string;
  tipStatusBranch: (branch: string, isDetached: boolean) => string;
  tipBranchRefresh: string;
  tipBranchItemLocal: (name: string, current: boolean, sha: string, track?: string, subject?: string) => string;
  tipBranchItemRemote: (name: string, sha: string, subject?: string) => string;
  tipBranchCreate: (name: string) => string;
  upgradeBtn: string;
  upgradingBtn: string;
  upgradingInstallBtn: string;
  upgradeNowToBtn: (ver: string) => string;
  updateSectionTitle: string;
  updateAutoCheckLabel: string;
  updateCheckNowBtn: string;
  updateChecking: string;
  updateStatusLatest: string;
  updateStatusAvail: (ver: string) => string;
  updateStatusError: string;
  updateStatusDisabled: string;
  toastUpdateUpToDate: (ver: string) => string;
  toastUpdateFound: (ver: string) => string;
  toastUpdateError: (err: string) => string;
  toastUpgradeStarted: (ver: string) => string;
  toastUpgradeReadyMcp: (ver: string) => string;
  toastUpgradeFailed: (err: string) => string;
  tipUpgradePill: (cur: string, next: string) => string;
  tipUpgradingPill: (ver: string) => string;
  findInFilePlaceholder: string;
  replaceInFilePlaceholder: string;
  findNoResults: string;
  findMatchCount: (cur: number, total: number, truncated: boolean) => string;
  tipFindInFile: (shortcut: string) => string;
  tipToggleReplace: (shortcut: string) => string;
  tipFindCase: string;
  tipFindWholeWord: string;
  tipFindRegex: string;
  tipFindPrev: (shortcut: string) => string;
  tipFindNext: (shortcut: string) => string;
  tipFindClose: string;
  tipReplaceOne: string;
  tipReplaceAll: string;
  replaceBtn: string;
  replaceAllBtn: string;
  toastReplacedAll: (count: number) => string;
  findRegexError: (err: string) => string;
}

function fmt(tpl: string | undefined, ...args: Array<string | number>): string {
  if (!tpl) return '';
  return tpl.replace(/\{(\d+)\}/g, (_, idx) => String(args[Number(idx)] ?? ''));
}

export function buildMessages(raw: RawLocale): Messages {
  const s = raw.s || {};
  const gitCode = raw.gitCode || {};
  const gitKind = raw.gitKind || {};
  const gitDir = raw.gitDir || {};

  const out: Record<string, unknown> = { ...s };
  Object.assign(out, {
    citeSelectionToChat: (range?: [number, number]) =>
      range ? fmt(s.citeSelectionRange, range[0], range[1]) : s.citeSelectionPlain || '',
    floatCiteLabel: (range?: [number, number]) =>
      range
        ? range[0] === range[1]
          ? fmt(s.floatCiteSingle, range[0])
          : fmt(s.floatCiteRange, range[0], range[1])
        : s.floatCitePlain || '',
    clearCitedContext: (count: number) => fmt(s.clearCitedContext, count),
    toastAlreadyCited: (name: string) => fmt(s.toastAlreadyCited, name),
    loadMoreEntries: (shown: number, total: number) => fmt(s.loadMoreEntries, shown, total),
    truncatedBanner: (loaded: string, total: string) => fmt(s.truncatedBanner, loaded, total),
    ignoredRuleTooltip: (source: string, line: number, pattern: string) =>
      fmt(s.ignoredRuleTooltip, source, line, pattern),
    deleteConfirmFile: (relPath: string) => fmt(s.deleteConfirmFile, relPath),
    deleteConfirmDir: (relPath: string, childCount?: number) =>
      childCount && childCount > 0
        ? fmt(s.deleteConfirmDirNonEmpty, relPath, childCount)
        : fmt(s.deleteConfirmDirEmpty, relPath),
    unsavedModalBody: (name: string) => fmt(s.unsavedModalBody, name),
    toastSaved: (name: string) => fmt(s.toastSaved, name),
    toastCreated: (relPath: string) => fmt(s.toastCreated, relPath),
    toastRenamed: (newRel: string) => fmt(s.toastRenamed, newRel),
    toastDuplicated: (newRel: string) => fmt(s.toastDuplicated, newRel),
    toastDeleted: (relPath: string) => fmt(s.toastDeleted, relPath),
    toastAttached: (name: string) => fmt(s.toastAttached, name),
    toastAttachedUpdated: (name: string) => fmt(s.toastAttachedUpdated, name),
    toastCitedCopied: (name: string) => fmt(s.toastCitedCopied, name),
    statusItems: (count: number) => fmt(s.statusItems, count),
    statusLines: (count: number) => fmt(s.statusLines, count),
    statusCursor: (line: number, col: number) => fmt(s.statusCursor, line, col),
    searchCount: (n: number, truncated: boolean) =>
      truncated ? fmt(s.searchCountTrunc, n) : fmt(s.searchCountFull, n),
    tipGitPill: (branch: string, changedCount: number, repoRoot: string) =>
      changedCount > 0
        ? fmt(s.tipGitPillDirty, branch, changedCount, repoRoot)
        : fmt(s.tipGitPillClean, branch, changedCount, repoRoot),
    tipTabChanges: (count: number) =>
      count > 0 ? fmt(s.tipTabChangesCount, count) : s.tipTabChangesPlain || '',
    tipSymlink: (target?: string) => (target ? fmt(s.tipSymlinkTarget, target) : s.tipSymlinkPlain || ''),
    tipGitStatus: (code: string, kind: string) =>
      gitCode[code] || fmt(s.tipGitStatusFallback, code, gitKind[kind] || kind),
    tipGitDirStatus: (kind: string) => gitDir[kind] || s.tipGitDirFallback || '',
    tipFileSize: (sizeText: string) => fmt(s.tipFileSize, sizeText),
    tipCrumbDir: (dir: string) => fmt(s.tipCrumbDir, dir),
    tipCrumbFile: (absPath: string) => fmt(s.tipCrumbFile, absPath),
    tipTabItem: (relPath: string, dirty: boolean, preview: boolean) =>
      dirty
        ? fmt(s.tipTabItemDirty, relPath)
        : preview
          ? fmt(s.tipTabItemPreview, relPath)
          : fmt(s.tipTabItemClean, relPath),
    tipImgBackdrop: (mode: 'checker' | 'light' | 'dark') =>
      mode === 'checker'
        ? s.tipImgBackdropChecker || ''
        : mode === 'light'
          ? s.tipImgBackdropLight || ''
          : s.tipImgBackdropDark || '',
    tipStatusLang: (langName: string) => fmt(s.tipStatusLang, langName),
    tipStatusEol: (eol: string) => fmt(s.tipStatusEol, eol),
    branchCreateFromHead: (name: string) => fmt(s.branchCreateFromHead, name),
    branchViewChanges: (count: number) => fmt(s.branchViewChanges, count),
    toastBranchSwitched: (name: string) => fmt(s.toastBranchSwitched, name),
    toastBranchTabClosed: (count: number) => fmt(s.toastBranchTabClosed, count),
    tipStatusBranch: (branch: string, isDetached: boolean) =>
      isDetached ? fmt(s.tipStatusBranchDetached, branch) : fmt(s.tipStatusBranchNormal, branch),
    tipBranchItemLocal: (name: string, current: boolean, sha: string, track?: string, subject?: string) => {
      const parts = [current ? fmt(s.tipBranchLocalCur, name, sha) : fmt(s.tipBranchLocalOther, name, sha)];
      if (track) parts.push(fmt(s.tipBranchTrackLine, track));
      if (subject) parts.push(fmt(s.tipBranchSubjectLine, subject));
      return parts.join('\n');
    },
    tipBranchItemRemote: (name: string, sha: string, subject?: string) => {
      const parts = [fmt(s.tipBranchRemoteHead, name, sha)];
      if (subject) parts.push(fmt(s.tipBranchSubjectLine, subject));
      return parts.join('\n');
    },
    tipBranchCreate: (name: string) => fmt(s.tipBranchCreate, name),
    upgradeNowToBtn: (ver: string) => fmt(s.upgradeNowToBtn, ver),
    updateStatusAvail: (ver: string) => fmt(s.updateStatusAvail, ver),
    toastUpdateUpToDate: (ver: string) => fmt(s.toastUpdateUpToDate, ver),
    toastUpdateFound: (ver: string) => fmt(s.toastUpdateFound, ver),
    toastUpdateError: (err: string) => fmt(s.toastUpdateError, err),
    toastUpgradeStarted: (ver: string) => fmt(s.toastUpgradeStarted, ver),
    toastUpgradeReadyMcp: (ver: string) => fmt(s.toastUpgradeReadyMcp, ver),
    toastUpgradeFailed: (err: string) => fmt(s.toastUpgradeFailed, err),
    tipUpgradePill: (cur: string, next: string) => fmt(s.tipUpgradePill, cur, next),
    tipUpgradingPill: (ver: string) => fmt(s.tipUpgradingPill, ver),
    findMatchCount: (cur: number, total: number, truncated: boolean) =>
      truncated ? fmt(s.findMatchCountTrunc, cur, total) : fmt(s.findMatchCountFull, cur, total),
    tipFindInFile: (shortcut: string) => fmt(s.tipFindInFile, shortcut),
    tipToggleReplace: (shortcut: string) => fmt(s.tipToggleReplace, shortcut),
    tipFindPrev: (shortcut: string) => fmt(s.tipFindPrev, shortcut),
    tipFindNext: (shortcut: string) => fmt(s.tipFindNext, shortcut),
    toastReplacedAll: (count: number) => fmt(s.toastReplacedAll, count),
    findRegexError: (err: string) => fmt(s.findRegexError, err),
  });

  return out as unknown as Messages;
}

const EMPTY_MESSAGES = buildMessages({ s: { appName: 'FileTree', loading: 'Loading…' }, gitCode: {}, gitKind: {}, gitDir: {} });
const loadedLocales = new Map<Lang, Messages>();

if (typeof window !== 'undefined') {
  const preloaded = (window as unknown as { __FILETREE_I18N__?: { lang: Lang; raw: RawLocale } | null }).__FILETREE_I18N__;
  if (preloaded && preloaded.lang && preloaded.raw) {
    loadedLocales.set(preloaded.lang, buildMessages(preloaded.raw));
  }
}

export function installLocale(lang: Lang, raw: RawLocale): void {
  loadedLocales.set(lang, buildMessages(raw));
}

export function hasLocale(lang: Lang): boolean {
  return loadedLocales.has(lang);
}

export function getMessages(lang: Lang): Messages {
  return loadedLocales.get(lang) ?? loadedLocales.values().next().value ?? EMPTY_MESSAGES;
}
