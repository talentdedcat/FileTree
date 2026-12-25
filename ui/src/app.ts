/**
 * FileTree frontend controller.
 *
 * Pure TypeScript + fine-grained DOM rendering over the FileTree MCP App transport.
 * Zero framework overhead, exact Git-ignore visual styling, lazy tree browsing,
 * search, live editing, VS Code-style tabs, and chat citation.
 */

import {
  applyDomFindMarks,
  buildLineMatchMap,
  clearDomFindMarks,
  detectIsMacPlatform,
  findMatchesInText,
  findNearestMatchIndex,
  getShortcutLabels,
  matchShortcut,
  replaceAllMatches,
  replaceSingleMatch,
  type FindMatch,
  type LineFindSpan,
} from './find.js';
import {
  escapeHtml,
  getLanguageAccentColor,
  getLanguageDisplayName,
  hasHighlightKeywords,
  installHighlightKeywords,
  renderEditorHighlightHtml,
  renderHighlightedCode,
} from './highlight.js';
import { getMessages, hasLocale, installLocale, type Messages, type RawLocale } from './i18n.js';
import { fileIconHtml, getFolderBaseSvg, ICONS, installFolderStyleSvgs, renderFolderPreviewSvg } from './icons.js';
import { closeTabInList, promoteTab, recordTabVisit, remapTabHistoryPath, upsertTab } from './tabs.js';
import { pathToFileUri, type ChatAttachPayload, type FileTreeTransport } from './transport.js';
import type {
  ChangedFileItem,
  CodeTheme,
  DirListing,
  FileReadResult,
  FolderStyle,
  FolderTheme,
  GitBranchItem,
  GitBranchListResult,
  GitSummary,
  IgnoreMode,
  SearchContentMatch,
  SearchFileMatch,
  SortBy,
  SortDir,
  TreeEntry,
  UpdateCheckResult,
  UpgradeStatus,
  UserPrefs,
  WorkspaceItem,
} from './types.js';

interface VisibleRow {
  entry: TreeEntry;
  depth: number;
  parentRel: string;
}

type ViewerMode = 'edit' | 'code' | 'preview' | 'table' | 'diff';

interface OpenTab {
  absPath: string;
  relPath: string;
  name: string;
  ext: string;
  file: FileReadResult;
  /** True for single-click VS Code preview tabs (italicized, replaced on next single-click). */
  preview: boolean;
  viewerMode: ViewerMode;
  editDraft: string;
  dirty: boolean;
  highlightLine?: number;
  diffData: { relPath: string; hasDiff: boolean; diff: string; diffHtml?: string; truncated: boolean } | null;
  previewHtml?: string;
  previewSig?: string;
  scrollTop: number;
  selStart: number;
  selEnd: number;
  cursorLine: number;
  cursorCol: number;
}

type ModalState =
  | { kind: 'delete'; entry: TreeEntry; childCount?: number }
  | { kind: 'move'; entry: TreeEntry }
  | { kind: 'unsaved'; fileName: string; onDiscard: () => void }
  | { kind: 'conflict' };

type InlineOp =
  | { kind: 'rename'; entry: TreeEntry; depth: number }
  | { kind: 'create_file' | 'create_dir'; parentRel: string; depth: number };

type ContextMenuState =
  | { kind: 'tree'; x: number; y: number; entry: TreeEntry }
  | { kind: 'tab'; x: number; y: number; absPath: string }
  | { kind: 'editor'; x: number; y: number; file: FileReadResult; selection: string; lineRange?: [number, number] };

const CODE_THEME_CATALOG: Array<{
  id: CodeTheme;
  name: string;
  bgDark: string;
  bgLight: string;
  dots: [string, string, string, string];
}> = [
  { id: 'one', name: 'One Pro', bgDark: '#23272e', bgLight: '#f5f6f9', dots: ['#c678dd', '#61afef', '#98c379', '#d19a66'] },
  { id: 'catppuccin', name: 'Catppuccin', bgDark: '#1e1e2e', bgLight: '#eff1f5', dots: ['#cba6f7', '#89b4fa', '#a6e3a1', '#fab387'] },
  { id: 'tokyo', name: 'Tokyo Night', bgDark: '#1a1b26', bgLight: '#f4f5f9', dots: ['#bb9af7', '#7aa2f7', '#9ece6a', '#ff9e64'] },
  { id: 'vscode', name: 'VS Code+', bgDark: '#1f1f1f', bgLight: '#f8f8f8', dots: ['#c586c0', '#dcdcaa', '#ce9178', '#4ec9b0'] },
  { id: 'github', name: 'GitHub', bgDark: '#0d1117', bgLight: '#f6f8fa', dots: ['#ff7b72', '#d2a8ff', '#79c0ff', '#7ee787'] },
  { id: 'nord', name: 'Nord', bgDark: '#2e3440', bgLight: '#eceff4', dots: ['#81a1c1', '#88c0d0', '#a3be8c', '#b48ead'] },
  { id: 'rosepine', name: 'Rosé Pine', bgDark: '#232136', bgLight: '#faf4ed', dots: ['#3e8fb0', '#ea9a97', '#f6c177', '#c4a7e7'] },
  { id: 'dracula', name: 'Dracula', bgDark: '#282a36', bgLight: '#f9f8f4', dots: ['#ff79c6', '#50fa7b', '#f1fa8c', '#bd93f9'] },
  { id: 'gruvbox', name: 'Gruvbox', bgDark: '#282828', bgLight: '#fbf1c7', dots: ['#fb4934', '#8ec07c', '#b8bb26', '#fe8019'] },
  { id: 'solarized', name: 'Solarized', bgDark: '#002b36', bgLight: '#fdf6e3', dots: ['#859900', '#268bd2', '#2aa198', '#cb4b16'] },
];

const DEFAULT_PREFS: UserPrefs = {
  lang: 'zh',
  codeTheme: 'one',
  folderTheme: 'semantic',
  folderStyle: 'material',
  ignoreMode: 'dim',
  ignoreItalic: true,
  ignoreBlur: false,
  ignoreOpacity: 0.46,
  showHidden: true,
  showGitDir: false,
  showGitStatus: true,
  sortBy: 'name',
  sortDir: 'asc',
  foldersFirst: true,
  wordWrap: true,
  fontSize: 12.5,
  lastRoot: '',
  recentRoots: [],
  pinnedRoots: [],
  autoCheckUpdates: true,
  dismissedUpdateVersion: '',
};

const EMPTY_GIT: GitSummary = {
  isRepo: false,
  repoRoot: '',
  branch: '',
  isDetached: false,
  changedCount: 0,
  stagedCount: 0,
  untrackedCount: 0,
  conflictCount: 0,
};

let activeTransport!: FileTreeTransport;

const IS_MAC = detectIsMacPlatform();
const SHORTCUTS = getShortcutLabels(IS_MAC);

const state = {
  bootstrapped: false,
  loadingRoot: true,
  bootError: '',
  root: '',
  workspaces: [] as WorkspaceItem[],
  prefs: { ...DEFAULT_PREFS } as UserPrefs,
  git: { ...EMPTY_GIT } as GitSummary,
  gitFingerprint: '',
  dirCache: new Map<string, DirListing>(),
  expanded: new Set<string>(['']),
  loadingDirs: new Set<string>(),
  selectedPath: '',
  paneTab: 'files' as 'files' | 'changes' | 'search',
  treeFilter: '',
  changedFiles: [] as ChangedFileItem[],
  loadingChanges: false,
  searchMode: 'files' as 'files' | 'content',
  searchQuery: '',
  searchIncludeIgnored: false,
  searchCaseSensitive: false,
  searchLoading: false,
  searchFileMatches: [] as SearchFileMatch[],
  searchContentMatches: [] as SearchContentMatch[],
  searchTruncated: false,
  openTabs: [] as OpenTab[],
  tabHistory: [] as string[],
  activeTabPath: null as string | null,
  openFile: null as FileReadResult | null,
  loadingFile: false,
  viewerMode: 'edit' as ViewerMode,
  imageBackdrop: 'checker' as 'checker' | 'light' | 'dark',
  editDraft: '',
  dirty: false,
  saving: false,
  cursorLine: 1,
  cursorCol: 1,
  highlightLine: undefined as number | undefined,
  diffData: null as { relPath: string; hasDiff: boolean; diff: string; diffHtml?: string; truncated: boolean } | null,
  loadingDiff: false,
  previewHtml: null as string | null,
  loadingPreview: false,
  settingsOpen: false,
  branchOpen: false,
  branchAnchor: 'top' as 'top' | 'bottom',
  branchLoading: false,
  branchSwitching: false,
  branchFilter: '',
  branchError: '',
  branches: [] as GitBranchItem[],
  contextMenu: null as ContextMenuState | null,
  modal: null as ModalState | null,
  inlineOp: null as InlineOp | null,
  compact: false,
  showViewerInCompact: false,
  canUpdateContext: false,
  canOpenNative: false,
  visibleRows: [] as VisibleRow[],
  updateInfo: null as UpdateCheckResult | null,
  checkingUpdate: false,
  upgradePhase: 'idle' as 'idle' | 'downloading' | 'installing',
  upgradeTargetVersion: '',
};

const findState = {
  open: false,
  replaceOpen: false,
  query: '',
  replace: '',
  caseSensitive: false,
  wholeWord: false,
  useRegex: false,
  matches: [] as FindMatch[],
  total: 0,
  truncated: false,
  activeIdx: -1,
  error: null as string | null,
};

let searchTimer: ReturnType<typeof setTimeout> | null = null;
let toastSeq = 0;
let prefsDirtyLocally = false;
let settingsAssetsPromise: Promise<boolean> | null = null;
let editorAssetsPromise: Promise<boolean> | null = null;
let settingsToggleSeq = 0;
let gitSyncInFlight = false;
let lastGitSyncAt = 0;
const GIT_SYNC_INTERVAL_MS = 3000;
const GIT_SYNC_MIN_GAP_MS = 600;
let openFileReqSeq = 0;
let pendingOpen: { seq: number; relPath: string; preview: boolean; highlightLine?: number } | null = null;
const DBLCLICK_WINDOW_MS = 420;
let lastTreeFileClick: { rel: string; at: number } | null = null;
let lastFlatFileClick: { rel: string; at: number } | null = null;
let lastTabClick: { absPath: string; at: number } | null = null;
let upgradePollTimer: ReturnType<typeof setTimeout> | null = null;
const UPGRADE_POLL_MS = 450;

function ensureEditorAssetsLoaded(): Promise<boolean> {
  if (document.getElementById('ft-editor-css') && hasHighlightKeywords()) {
    return Promise.resolve(true);
  }
  if (editorAssetsPromise) return editorAssetsPromise;
  editorAssetsPromise = callAction<{
    editorCss?: string;
    highlightKeywords?: Record<string, string>;
  }>('ui_assets', { kind: 'editor' })
    .then((res) => {
      if (res.editorCss && !document.getElementById('ft-editor-css')) {
        const styleEl = document.createElement('style');
        styleEl.id = 'ft-editor-css';
        const baseStyle = document.getElementById('ft-base-css') as HTMLStyleElement | null;
        if (baseStyle?.nonce) styleEl.nonce = baseStyle.nonce;
        styleEl.textContent = res.editorCss;
        document.head.appendChild(styleEl);
      }
      if (res.highlightKeywords) {
        installHighlightKeywords(res.highlightKeywords);
      }
      // If a file was already open, refresh syntax overlay with the installed keyword tables.
      if (state.openFile) {
        const hl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
        if (hl && state.viewerMode === 'edit') {
          const lineMap =
            findState.open && findState.matches.length > 0
              ? buildLineMatchMap(state.editDraft, findState.matches, findState.activeIdx)
              : undefined;
          hl.innerHTML = renderEditorHighlightHtml(state.editDraft, state.openFile.ext, state.openFile.name, state.highlightLine, lineMap);
        } else if (state.viewerMode === 'code') {
          renderViewerPane();
        }
      }
      return Boolean(document.getElementById('ft-editor-css'));
    })
    .catch(() => {
      editorAssetsPromise = null;
      return false;
    });
  return editorAssetsPromise;
}

function ensureSettingsAssetsLoaded(): Promise<boolean> {
  if (settingsAssetsPromise) return settingsAssetsPromise;
  settingsAssetsPromise = callAction<{
    allThemesCss?: string;
    folderStyles?: Partial<Record<FolderStyle, [string, string]>>;
  }>('ui_assets', { kind: 'settings' })
    .then((res) => {
      if (res.allThemesCss && !document.getElementById('ft-extra-themes')) {
        const styleEl = document.createElement('style');
        styleEl.id = 'ft-extra-themes';
        const baseStyle = document.getElementById('ft-base-css') as HTMLStyleElement | null;
        if (baseStyle?.nonce) styleEl.nonce = baseStyle.nonce;
        styleEl.textContent = res.allThemesCss;
        document.head.appendChild(styleEl);
      }
      if (res.folderStyles) {
        installFolderStyleSvgs(res.folderStyles);
      }
      if (state.settingsOpen) renderOverlay();
      return Boolean(document.getElementById('ft-extra-themes'));
    })
    .catch((err) => {
      settingsAssetsPromise = null;
      showToast(err instanceof Error ? err.message : String(err), 'err');
      return false;
    });
  return settingsAssetsPromise;
}

async function ensureLocaleLoaded(lang: 'zh' | 'en'): Promise<void> {
  if (hasLocale(lang)) return;
  try {
    const res = await callAction<{ lang: 'zh' | 'en'; raw: RawLocale }>('ui_assets', { kind: 'lang', lang });
    if (res.raw) installLocale(res.lang || lang, res.raw);
  } catch {
    // Keep existing locale if fetch fails.
  }
}

function hydrateListingAbsPaths(root: string, listing: DirListing | undefined): DirListing | undefined {
  if (!listing || !Array.isArray(listing.entries)) return listing;
  const prefix = root.replace(/\/+$/, '');
  for (const entry of listing.entries) {
    if (!entry.absPath && entry.relPath) {
      entry.absPath = `${prefix}/${entry.relPath}`;
    }
  }
  return listing;
}

// DOM container refs
let elShell!: HTMLDivElement;
let elTopbar!: HTMLDivElement;
let elTreePane!: HTMLDivElement;
let elSash!: HTMLDivElement;
let elViewerPane!: HTMLDivElement;
let elStatusbar!: HTMLDivElement;
let elOverlay!: HTMLDivElement;
let elToasts!: HTMLDivElement;
let elTooltip!: HTMLDivElement;

// Delayed bilingual hover tooltip controller (VS Code-style cold/warm handoff)
const TOOLTIP_COLD_DELAY_MS = 420;
const TOOLTIP_WARM_DELAY_MS = 130;
const TOOLTIP_WARM_WINDOW_MS = 550;
let tipTimer: ReturnType<typeof setTimeout> | null = null;
let tipTarget: HTMLElement | null = null;
let tipVisible = false;
let tipLastHiddenAt = 0;

function hideTooltip(): void {
  if (tipTimer) {
    clearTimeout(tipTimer);
    tipTimer = null;
  }
  if (tipVisible && elTooltip) {
    elTooltip.classList.remove('visible');
    elTooltip.setAttribute('aria-hidden', 'true');
    tipVisible = false;
    tipLastHiddenAt = Date.now();
  }
  tipTarget = null;
}

function showTooltipFor(target: HTMLElement): void {
  if (!elTooltip || !target.isConnected) {
    hideTooltip();
    return;
  }
  const text = target.dataset.tip;
  if (!text) {
    hideTooltip();
    return;
  }
  elTooltip.textContent = text;
  elTooltip.classList.remove('visible');
  elTooltip.style.left = '0px';
  elTooltip.style.top = '0px';

  const rect = target.getBoundingClientRect();
  const tipRect = elTooltip.getBoundingClientRect();
  const margin = 8;
  const gap = 7;

  let top = rect.bottom + gap;
  if (top + tipRect.height > window.innerHeight - margin && rect.top - tipRect.height - gap >= margin) {
    top = rect.top - tipRect.height - gap;
  }
  top = Math.max(margin, Math.min(top, window.innerHeight - tipRect.height - margin));

  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));

  elTooltip.style.left = `${Math.round(left)}px`;
  elTooltip.style.top = `${Math.round(top)}px`;
  elTooltip.setAttribute('aria-hidden', 'false');
  elTooltip.classList.add('visible');
  tipVisible = true;
}

function scheduleTooltip(target: HTMLElement): void {
  if (tipTarget === target) return;
  const wasWarm = tipVisible || Date.now() - tipLastHiddenAt < TOOLTIP_WARM_WINDOW_MS;
  hideTooltip();
  tipTarget = target;
  const delay = wasWarm ? TOOLTIP_WARM_DELAY_MS : TOOLTIP_COLD_DELAY_MS;
  tipTimer = setTimeout(() => {
    tipTimer = null;
    if (tipTarget === target) {
      showTooltipFor(target);
    }
  }, delay);
}

function t(): Messages {
  return getMessages(state.prefs.lang);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatCompactSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}

function isDirEntry(e: TreeEntry): boolean {
  return e.kind === 'dir' || e.linkTargetKind === 'dir';
}

function parentOf(relPath: string): string {
  const idx = relPath.lastIndexOf('/');
  return idx < 0 ? '' : relPath.slice(0, idx);
}

function applyStyleVars(): void {
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--ignore-opacity', String(state.prefs.ignoreOpacity));
  rootStyle.setProperty('--code-font-size', `${state.prefs.fontSize}px`);
  rootStyle.setProperty('--code-line-height', `${Math.round(state.prefs.fontSize * 1.64)}px`);
  document.documentElement.dataset.codeTheme = state.prefs.codeTheme || 'one';
  document.documentElement.dataset.folderTheme = state.prefs.folderTheme || 'semantic';
}

function showToast(msg: string, kind: 'ok' | 'err' | 'info' = 'info', durationMs?: number): void {
  const id = ++toastSeq;
  const node = document.createElement('div');
  node.className = `toast ${kind}`;
  node.textContent = msg;
  node.dataset.toastId = String(id);
  elToasts.appendChild(node);
  setTimeout(() => {
    node.remove();
  }, durationMs ?? (kind === 'err' ? 4200 : 2400));
}

async function writeClipboardSilent(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      ta.remove();
    }
  }
}

async function copyText(text: string): Promise<void> {
  const ok = await writeClipboardSilent(text);
  showToast(ok ? t().toastCopied : 'Clipboard unavailable', ok ? 'ok' : 'err');
}

async function callAction<T = Record<string, unknown>>(action: string, args: Record<string, unknown>): Promise<T> {
  return activeTransport.call<T>(action, args);
}

function getActiveTab(): OpenTab | undefined {
  if (!state.activeTabPath) return undefined;
  return state.openTabs.find((tab) => tab.absPath === state.activeTabPath);
}

function snapshotActiveTab(): void {
  const tab = getActiveTab();
  if (!tab) return;
  tab.viewerMode = state.viewerMode;
  tab.editDraft = state.editDraft;
  tab.dirty = state.dirty;
  tab.diffData = state.diffData;
  tab.cursorLine = state.cursorLine;
  tab.cursorCol = state.cursorCol;
  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  if (ta) {
    tab.scrollTop = ta.scrollTop;
    tab.selStart = ta.selectionStart;
    tab.selEnd = ta.selectionEnd;
  } else {
    const sc = elViewerPane.querySelector<HTMLElement>('.code-view, .viewer-body, .csv-preview-wrap');
    if (sc) tab.scrollTop = sc.scrollTop;
  }
}

function syncStateFromTab(tab: OpenTab | null): void {
  if (!tab) {
    state.activeTabPath = null;
    state.openFile = null;
    state.viewerMode = 'edit';
    state.editDraft = '';
    state.dirty = false;
    state.diffData = null;
    state.previewHtml = null;
    state.loadingPreview = false;
    state.highlightLine = undefined;
    state.cursorLine = 1;
    state.cursorCol = 1;
    return;
  }
  state.activeTabPath = tab.absPath;
  state.openFile = tab.file;
  state.viewerMode = tab.viewerMode;
  state.editDraft = tab.editDraft;
  state.dirty = tab.dirty;
  state.diffData = tab.diffData;
  state.previewHtml = tab.previewHtml ?? null;
  state.loadingPreview = false;
  state.highlightLine = tab.highlightLine;
  state.cursorLine = tab.cursorLine;
  state.cursorCol = tab.cursorCol;
  state.selectedPath = tab.relPath;
}

function updateTreeSelectionDom(relPath: string): void {
  const prevRows = elTreePane.querySelectorAll<HTMLElement>('.tree-row.selected, .flat-item.selected');
  for (const el of prevRows) {
    const elRel = el.dataset.rel ?? el.dataset.openRel ?? '';
    if (elRel !== relPath) el.classList.remove('selected');
  }
  if (!relPath) return;
  const escaped = CSS.escape(relPath);
  if (state.paneTab === 'files') {
    elTreePane.querySelector<HTMLElement>(`.tree-row[data-rel="${escaped}"]`)?.classList.add('selected');
  } else if (state.paneTab === 'changes' || state.searchMode === 'files') {
    elTreePane.querySelector<HTMLElement>(`.flat-item[data-open-rel="${escaped}"]`)?.classList.add('selected');
  }
}

function promoteTabToKept(absPath: string): boolean {
  const res = promoteTab(state.openTabs, absPath);
  if (!res.changed || !res.tab) return false;
  state.openTabs = res.tabs;
  const tabEl = elViewerPane.querySelector<HTMLElement>(`.editor-tab[data-tab-abs="${CSS.escape(absPath)}"]`);
  if (tabEl) {
    tabEl.classList.remove('preview');
    tabEl.dataset.tip = t().tipTabItem(res.tab.relPath, res.tab.dirty, false);
  }
  return true;
}

function activateTab(absPath: string, opts: { highlightLine?: number; keepOpen?: boolean } = {}): void {
  const wasLoading = state.loadingFile;
  if (wasLoading) {
    openFileReqSeq++;
    pendingOpen = null;
    state.loadingFile = false;
  }
  if (opts.keepOpen) {
    promoteTabToKept(absPath);
  }
  if (state.activeTabPath === absPath && opts.highlightLine === undefined && !wasLoading) {
    state.tabHistory = recordTabVisit(state.tabHistory, absPath);
    if (state.compact) {
      state.showViewerInCompact = true;
      syncCompactClass();
    }
    return;
  }
  snapshotActiveTab();
  const tab = state.openTabs.find((x) => x.absPath === absPath);
  if (!tab) return;
  if (opts.highlightLine !== undefined) {
    tab.highlightLine = opts.highlightLine;
    tab.cursorLine = opts.highlightLine;
    tab.cursorCol = 1;
  }
  state.tabHistory = recordTabVisit(state.tabHistory, absPath);
  syncStateFromTab(tab);
  if (state.compact) {
    state.showViewerInCompact = true;
    syncCompactClass();
  }
  updateTreeSelectionDom(tab.relPath);
  renderViewerPane();
  renderStatusbar();
  requestAnimationFrame(() => {
    const activeTabEl = elViewerPane.querySelector<HTMLElement>('.editor-tab.active');
    activeTabEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (opts.highlightLine !== undefined) {
      scrollViewerToLine(opts.highlightLine);
    } else {
      restoreTabScroll(tab);
    }
  });
}

function scrollViewerToLine(line: number): void {
  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  if (ta) {
    const lineHeight = Math.round(state.prefs.fontSize * 1.64);
    ta.scrollTop = Math.max(0, (line - 4) * lineHeight);
    const hl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
    if (hl) hl.scrollTop = ta.scrollTop;
  } else {
    const lineEl = elViewerPane.querySelector(`.code-line[data-line="${line}"]`);
    lineEl?.scrollIntoView({ block: 'center' });
  }
}

function restoreTabScroll(tab: OpenTab): void {
  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  if (ta) {
    ta.scrollTop = tab.scrollTop;
    const hl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
    if (hl) hl.scrollTop = tab.scrollTop;
  } else {
    const sc = elViewerPane.querySelector<HTMLElement>('.code-view, .viewer-body, .csv-preview-wrap');
    if (sc) sc.scrollTop = tab.scrollTop;
  }
}

function forceCloseTab(absPath: string): void {
  const wasActive = state.activeTabPath === absPath;
  const closed = closeTabInList(state.openTabs, absPath, state.activeTabPath, state.tabHistory);
  if (closed.tabs === state.openTabs) return;
  state.openTabs = closed.tabs;
  state.tabHistory = closed.history;
  let next: OpenTab | null = null;
  if (wasActive) {
    next = closed.nextActiveAbsPath
      ? state.openTabs.find((x) => x.absPath === closed.nextActiveAbsPath) ?? null
      : null;
    syncStateFromTab(next);
    if (!next) {
      state.showViewerInCompact = false;
      syncCompactClass();
    }
  }
  updateTreeSelectionDom(state.selectedPath);
  renderViewerPane();
  renderStatusbar();
  if (wasActive && next) {
    const restored = next;
    requestAnimationFrame(() => restoreTabScroll(restored));
  }
}

function closeTab(absPath: string, afterClose?: () => void): void {
  snapshotActiveTab();
  const tab = state.openTabs.find((x) => x.absPath === absPath);
  if (!tab) {
    afterClose?.();
    return;
  }
  if (tab.dirty) {
    activateTab(absPath);
    state.modal = {
      kind: 'unsaved',
      fileName: tab.name,
      onDiscard: () => {
        forceCloseTab(absPath);
        afterClose?.();
      },
    };
    renderOverlay();
    return;
  }
  forceCloseTab(absPath);
  afterClose?.();
}

function closeTabsBatch(absPaths: string[]): void {
  snapshotActiveTab();
  const remaining = [...absPaths];
  const step = () => {
    while (remaining.length > 0) {
      const nextPath = remaining.shift()!;
      const tab = state.openTabs.find((x) => x.absPath === nextPath);
      if (!tab) continue;
      if (tab.dirty) {
        closeTab(nextPath, step);
        return;
      }
      forceCloseTab(nextPath);
    }
  };
  step();
}

function guardAllUnsaved(action: () => void): void {
  snapshotActiveTab();
  const dirtyTab = state.openTabs.find((x) => x.dirty);
  if (dirtyTab) {
    activateTab(dirtyTab.absPath);
    state.modal = {
      kind: 'unsaved',
      fileName: dirtyTab.name,
      onDiscard: () => {
        dirtyTab.dirty = false;
        dirtyTab.editDraft = dirtyTab.file.content ?? '';
        state.dirty = false;
        guardAllUnsaved(action);
      },
    };
    renderOverlay();
    return;
  }
  action();
}

function hasAnyUnsavedTab(): boolean {
  return state.dirty || state.openTabs.some((x) => x.dirty);
}

function isFileEditable(file: FileReadResult | null): boolean {
  if (!file) return false;
  return (
    !file.readonly &&
    !file.truncated &&
    (file.fileKind === 'text' || (file.fileKind === 'image' && file.ext === '.svg' && file.content !== undefined))
  );
}

function isActiveEditorMounted(): boolean {
  const file = state.openFile;
  if (!file || !isFileEditable(file)) return false;
  return (
    state.viewerMode !== 'preview' &&
    state.viewerMode !== 'table' &&
    state.viewerMode !== 'diff' &&
    !(file.fileKind === 'image' && state.viewerMode !== 'edit')
  );
}

function canSearchActiveFile(): boolean {
  const file = state.openFile;
  if (!file || state.loadingFile || file.fileKind === 'binary') return false;
  if (file.fileKind === 'image' && state.viewerMode !== 'edit') return false;
  if ((state.viewerMode === 'preview' || state.viewerMode === 'table') && state.loadingPreview) return false;
  if (state.viewerMode === 'diff' && (state.loadingDiff || !state.diffData?.hasDiff)) return false;
  return true;
}

function updateFindWidgetStatusDom(): void {
  const f = findState;
  const toolbarBtn = elViewerPane.querySelector<HTMLButtonElement>('[data-vact="find-in-file"]');
  if (toolbarBtn) toolbarBtn.classList.toggle('active', f.open && canSearchActiveFile());
  const widget = elViewerPane.querySelector<HTMLElement>('#find-widget');
  if (!widget) return;

  const msg = t();
  const countEl = widget.querySelector<HTMLElement>('#find-count');
  if (countEl) {
    const noMatch = Boolean(f.query) && (Boolean(f.error) || f.total === 0);
    countEl.textContent = !f.query ? '' : noMatch ? msg.findNoResults : msg.findMatchCount(Math.max(1, f.activeIdx + 1), f.total, f.truncated);
    countEl.classList.toggle('no-match', noMatch);
  }
  widget.querySelector<HTMLElement>('[data-find-box="query"]')?.classList.toggle('has-error', Boolean(f.error));
  const errEl = widget.querySelector<HTMLElement>('#find-error-line');
  if (errEl) {
    errEl.textContent = f.error ? msg.findRegexError(f.error) : '';
    errEl.hidden = !f.error;
  }
  const disabled = f.total <= 0;
  for (const btn of widget.querySelectorAll<HTMLButtonElement>('[data-find-act="prev"],[data-find-act="next"],[data-find-act="replace-one"],[data-find-act="replace-all"]')) {
    btn.disabled = disabled;
  }
  widget.querySelector<HTMLElement>('[data-find-act="toggle-case"]')?.classList.toggle('active', f.caseSensitive);
  widget.querySelector<HTMLElement>('[data-find-act="toggle-word"]')?.classList.toggle('active', f.wholeWord);
  widget.querySelector<HTMLElement>('[data-find-act="toggle-regex"]')?.classList.toggle('active', f.useRegex);
}

function renderFindWidget(): void {
  const f = findState;
  const widget = elViewerPane.querySelector<HTMLElement>('#find-widget');
  if (!widget) return;

  const visible = f.open && canSearchActiveFile();
  widget.hidden = !visible;
  elViewerPane.querySelector<HTMLButtonElement>('[data-vact="find-in-file"]')?.classList.toggle('active', visible);
  if (!visible) {
    widget.innerHTML = '';
    return;
  }

  const msg = t();
  const editable = isActiveEditorMounted();
  const showReplace = editable && f.replaceOpen;
  const noMatch = Boolean(f.query) && (Boolean(f.error) || f.total === 0);
  const countText = !f.query ? '' : noMatch ? msg.findNoResults : msg.findMatchCount(Math.max(1, f.activeIdx + 1), f.total, f.truncated);
  const dis = f.total > 0 ? '' : ' disabled';

  widget.innerHTML =
    (editable
      ? `<button class="find-expand-btn" data-find-act="toggle-replace" data-tip="${escapeHtml(msg.tipToggleReplace(SHORTCUTS.replace))}">${showReplace ? ICONS.chevronDown : ICONS.chevronRight}</button>`
      : '') +
    `<div class="find-rows"><div class="find-row"><div class="find-input-box${f.error ? ' has-error' : ''}" data-find-box="query">` +
    `<input class="find-input" id="find-query-input" type="text" value="${escapeHtml(f.query)}" placeholder="${escapeHtml(msg.findInFilePlaceholder)}" spellcheck="false" autocomplete="off"/>` +
    `<button class="find-opt-btn${f.caseSensitive ? ' active' : ''}" data-find-act="toggle-case" data-tip="${escapeHtml(msg.tipFindCase)}">Aa</button>` +
    `<button class="find-opt-btn${f.wholeWord ? ' active' : ''}" data-find-act="toggle-word" data-tip="${escapeHtml(msg.tipFindWholeWord)}">\\b</button>` +
    `<button class="find-opt-btn${f.useRegex ? ' active' : ''}" data-find-act="toggle-regex" data-tip="${escapeHtml(msg.tipFindRegex)}">.*</button>` +
    `</div><span class="find-count${noMatch ? ' no-match' : ''}" id="find-count">${escapeHtml(countText)}</span>` +
    `<button class="find-nav-btn" data-find-act="prev" data-tip="${escapeHtml(msg.tipFindPrev(SHORTCUTS.findPrev))}"${dis}>${ICONS.up}</button>` +
    `<button class="find-nav-btn" data-find-act="next" data-tip="${escapeHtml(msg.tipFindNext(SHORTCUTS.findNext))}"${dis}>${ICONS.down}</button>` +
    `<button class="find-nav-btn" data-find-act="close" data-tip="${escapeHtml(msg.tipFindClose)}">${ICONS.close}</button></div>` +
    (showReplace
      ? `<div class="find-row"><div class="find-input-box" data-find-box="replace"><input class="find-input" id="find-replace-input" type="text" value="${escapeHtml(f.replace)}" placeholder="${escapeHtml(msg.replaceInFilePlaceholder)}" spellcheck="false" autocomplete="off"/></div>` +
        `<button class="find-act-btn" data-find-act="replace-one" data-tip="${escapeHtml(msg.tipReplaceOne)}"${dis}>${escapeHtml(msg.replaceBtn)}</button>` +
        `<button class="find-act-btn" data-find-act="replace-all" data-tip="${escapeHtml(msg.tipReplaceAll)}"${dis}>${escapeHtml(msg.replaceAllBtn)}</button></div>`
      : '') +
    `<div class="find-error-line" id="find-error-line"${f.error ? '' : ' hidden'}>${f.error ? escapeHtml(msg.findRegexError(f.error)) : ''}</div></div>`;
}

function scrollToActiveFindMatch(): void {
  const f = findState;
  if (!f.open || f.total <= 0 || f.activeIdx < 0) return;
  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  if (ta) {
    const hl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
    const activeMark = hl?.querySelector<HTMLElement>('mark.find-hit.active');
    if (hl && activeMark) {
      // Keep top margin above the match so it is never obscured behind the floating find bar.
      const topGuard = f.replaceOpen ? 82 : 52;
      const markTop = activeMark.offsetTop;
      if (markTop < ta.scrollTop + topGuard || markTop > ta.scrollTop + ta.clientHeight - 36) {
        const targetTop = Math.max(0, markTop - Math.round(ta.clientHeight * 0.38));
        ta.scrollTop = targetTop;
        hl.scrollTop = targetTop;
      }
      return;
    }
    const match = f.matches[f.activeIdx];
    if (match) {
      ta.scrollTop = Math.max(0, (match.line - 4) * Math.round(state.prefs.fontSize * 1.64));
      if (!elViewerPane.querySelector('#find-widget')?.contains(document.activeElement)) {
        ta.setSelectionRange(match.start, match.end);
      }
    }
    return;
  }
  elViewerPane.querySelector<HTMLElement>('.viewer-content-wrap mark.find-hit.active')?.scrollIntoView({ block: 'center', inline: 'nearest' });
}

function recomputeFindMatches(opts: { keepActive?: boolean; scroll?: boolean; anchorOffset?: number } = {}): void {
  const f = findState;
  if (!f.open || !canSearchActiveFile()) {
    f.matches = [];
    f.total = 0;
    f.truncated = false;
    f.activeIdx = -1;
    f.error = null;
    updateFindWidgetStatusDom();
    return;
  }

  const findOpts = { caseSensitive: f.caseSensitive, wholeWord: f.wholeWord, useRegex: f.useRegex };
  const file = state.openFile!;
  const isEditor = isActiveEditorMounted();
  const isCode = !isEditor && state.viewerMode !== 'preview' && state.viewerMode !== 'table' && state.viewerMode !== 'diff';

  if (isEditor || isCode) {
    const text = isEditor ? state.editDraft : (file.content ?? '');
    const res = findMatchesInText(text, f.query, findOpts);
    f.matches = res.matches;
    f.total = res.matches.length;
    f.truncated = res.truncated;
    f.error = res.error;
    f.activeIdx =
      res.matches.length === 0
        ? -1
        : opts.anchorOffset !== undefined
          ? findNearestMatchIndex(res.matches, opts.anchorOffset)
          : opts.keepActive && f.activeIdx >= 0
            ? Math.min(f.activeIdx, res.matches.length - 1)
            : 0;

    const lineMap = res.matches.length > 0 ? buildLineMatchMap(text, res.matches, f.activeIdx) : undefined;
    if (isEditor) {
      const hl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
      const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
      if (hl) {
        hl.innerHTML = renderEditorHighlightHtml(text, file.ext, file.name, state.highlightLine, lineMap);
        if (ta) {
          hl.scrollTop = ta.scrollTop;
          hl.scrollLeft = ta.scrollLeft;
        }
      }
    } else {
      const codeView = elViewerPane.querySelector<HTMLElement>('.code-view');
      if (codeView) {
        const prevTop = codeView.scrollTop;
        codeView.innerHTML = renderHighlightedCode(text, file.ext, file.name, state.highlightLine, lineMap);
        codeView.scrollTop = prevTop;
      }
    }
  } else {
    const container = elViewerPane.querySelector<HTMLElement>('.code-view, .viewer-body, .csv-preview-wrap');
    if (container) {
      const nextIdx = opts.keepActive && f.activeIdx >= 0 ? f.activeIdx : 0;
      const res = applyDomFindMarks(container, f.query, findOpts, nextIdx);
      f.matches = [];
      f.total = res.total;
      f.truncated = res.truncated;
      f.error = res.error;
      f.activeIdx = res.total > 0 ? ((nextIdx % res.total) + res.total) % res.total : -1;
    } else {
      f.matches = [];
      f.total = 0;
      f.truncated = false;
      f.activeIdx = -1;
      f.error = null;
    }
  }

  updateFindWidgetStatusDom();
  if (opts.scroll && f.activeIdx >= 0) scrollToActiveFindMatch();
}

function stepFindMatch(delta: 1 | -1): void {
  const f = findState;
  if (!f.open || f.total <= 0) return;
  const nextIdx = f.activeIdx < 0 ? (delta > 0 ? 0 : f.total - 1) : (f.activeIdx + delta + f.total) % f.total;
  f.activeIdx = nextIdx;

  // Toggle only the active highlight class in O(1) without re-highlighting the entire document.
  const wrap = elViewerPane.querySelector<HTMLElement>('.viewer-content-wrap');
  if (wrap) {
    for (const el of wrap.querySelectorAll<HTMLElement>('mark.find-hit.active')) el.classList.remove('active');
    for (const el of wrap.querySelectorAll<HTMLElement>(`mark.find-hit[data-find-idx="${nextIdx}"]`)) el.classList.add('active');
  }
  updateFindWidgetStatusDom();
  scrollToActiveFindMatch();
}

function openFindWidget(opts: { replace?: boolean } = {}): void {
  if (!canSearchActiveFile() || (state.compact && !state.showViewerInCompact)) return;
  hideSelectionFloat();
  const f = findState;

  // Seed query from single-line editor/viewer selection unless focus is already inside the find bar.
  if (!elViewerPane.querySelector('#find-widget')?.contains(document.activeElement)) {
    const sel = getActiveViewerSelection();
    if (sel && !sel.text.includes('\n') && sel.text.length <= 200) f.query = sel.text;
  }

  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  const anchorOffset = ta ? Math.min(ta.selectionStart, ta.selectionEnd) : undefined;
  f.open = true;
  if (opts.replace && isActiveEditorMounted()) f.replaceOpen = true;

  renderFindWidget();
  recomputeFindMatches({ anchorOffset, scroll: true });

  const focusReplace = Boolean(opts.replace && isActiveEditorMounted() && f.query);
  const input = elViewerPane.querySelector<HTMLInputElement>(focusReplace ? '#find-replace-input' : '#find-query-input');
  if (input) {
    input.focus();
    input.select();
  }
}

function closeFindWidget(restoreEditorFocus = true): void {
  const f = findState;
  if (!f.open) return;
  const lastMatch = f.activeIdx >= 0 ? f.matches[f.activeIdx] : null;
  f.open = false;
  f.matches = [];
  f.total = 0;
  f.truncated = false;
  f.activeIdx = -1;
  f.error = null;
  renderFindWidget();

  const file = state.openFile;
  const hl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  if (hl && file && isActiveEditorMounted()) {
    hl.innerHTML = renderEditorHighlightHtml(state.editDraft, file.ext, file.name, state.highlightLine);
    if (ta) {
      hl.scrollTop = ta.scrollTop;
      hl.scrollLeft = ta.scrollLeft;
    }
  } else {
    const wrap = elViewerPane.querySelector<HTMLElement>('.viewer-content-wrap');
    if (wrap) clearDomFindMarks(wrap);
  }

  if (restoreEditorFocus && ta) {
    ta.focus({ preventScroll: true });
    if (lastMatch && lastMatch.end <= ta.value.length) {
      ta.setSelectionRange(lastMatch.start, lastMatch.end);
      const lines = ta.value.slice(0, lastMatch.start).split('\n');
      state.cursorLine = lines.length;
      state.cursorCol = lines[lines.length - 1].length + 1;
      renderStatusbar();
    }
  }
}

function syncEditorDirtyUi(prevDirty: boolean): void {
  if (prevDirty === state.dirty) return;
  const curTab = getActiveTab();
  const activeTabEl = elViewerPane.querySelector<HTMLElement>('.editor-tab.active');
  if (activeTabEl) {
    activeTabEl.classList.toggle('dirty', state.dirty);
    if (curTab) activeTabEl.dataset.tip = t().tipTabItem(curTab.relPath, state.dirty, curTab.preview);
  }
  const toolbar = elViewerPane.querySelector<HTMLElement>('.viewer-toolbar');
  if (!toolbar) return;
  const existingSave = toolbar.querySelector<HTMLButtonElement>('[data-vact="save"]');
  const existingRevert = toolbar.querySelector<HTMLButtonElement>('[data-vact="revert"]');
  if (state.dirty) {
    if (!existingSave) {
      const saveEl = document.createElement('button');
      saveEl.className = 'btn btn-primary btn-xs';
      saveEl.dataset.vact = 'save';
      saveEl.dataset.tip = t().tipSaveBtn;
      saveEl.innerHTML = `${ICONS.save} ${escapeHtml(t().saveBtn)}`;
      const revEl = document.createElement('button');
      revEl.className = 'btn btn-xs';
      revEl.dataset.vact = 'revert';
      revEl.dataset.tip = t().tipRevertBtn;
      revEl.innerHTML = `${ICONS.undo} ${escapeHtml(t().revertBtn)}`;
      toolbar.prepend(revEl);
      toolbar.prepend(saveEl);
    }
  } else {
    existingSave?.remove();
    existingRevert?.remove();
  }
}

function applyEditorDraftMutation(nextValue: string, nextCursor?: number): void {
  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  const prevTop = ta?.scrollTop ?? 0;
  const prevLeft = ta?.scrollLeft ?? 0;
  const prevDirty = state.dirty;

  state.editDraft = nextValue;
  state.highlightLine = undefined;
  state.dirty = state.editDraft !== (state.openFile?.content ?? '');
  const activeTab = getActiveTab();
  if (activeTab) {
    activeTab.editDraft = state.editDraft;
    activeTab.dirty = state.dirty;
    if (activeTab.preview) promoteTabToKept(activeTab.absPath);
  }
  if (ta) {
    ta.value = nextValue;
    ta.scrollTop = prevTop;
    ta.scrollLeft = prevLeft;
    if (nextCursor !== undefined) {
      const clamped = Math.max(0, Math.min(nextValue.length, nextCursor));
      ta.selectionStart = ta.selectionEnd = clamped;
      const lines = nextValue.slice(0, clamped).split('\n');
      state.cursorLine = lines.length;
      state.cursorCol = lines[lines.length - 1].length + 1;
    }
  }
  syncEditorDirtyUi(prevDirty);
  renderStatusbar();
}

function executeReplace(all: boolean): void {
  const f = findState;
  if (!f.open || !isActiveEditorMounted() || !f.query) return;
  const findOpts = { caseSensitive: f.caseSensitive, wholeWord: f.wholeWord, useRegex: f.useRegex };
  if (all) {
    const res = replaceAllMatches(state.editDraft, f.query, f.replace, findOpts);
    if (res.error || res.count === 0) return;
    applyEditorDraftMutation(res.text);
    showToast(t().toastReplacedAll(res.count), 'ok');
    recomputeFindMatches({ scroll: false });
    return;
  }
  if (f.total <= 0 || f.activeIdx < 0) return;
  const match = f.matches[f.activeIdx];
  if (!match) return;
  const { text, nextCursor } = replaceSingleMatch(state.editDraft, match, f.query, f.replace, findOpts);
  applyEditorDraftMutation(text, nextCursor);
  recomputeFindMatches({ anchorOffset: nextCursor, scroll: true });
}

async function navigateToTreeDir(dirRel: string): Promise<void> {
  state.paneTab = 'files';
  state.showViewerInCompact = false;
  syncCompactClass();

  if (dirRel) {
    const parts = dirRel.split('/').filter(Boolean);
    let cur = '';
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      state.expanded.add(cur);
      if (!state.dirCache.has(cur)) {
        await loadDir(cur);
      }
    }
    state.selectedPath = dirRel;
  } else {
    state.expanded.add('');
    state.selectedPath = '';
  }

  renderTreePane();
  requestAnimationFrame(() => {
    const scroll = elTreePane.querySelector<HTMLDivElement>('.tree-scroll');
    if (!scroll) return;
    if (!dirRel) {
      scroll.scrollTop = 0;
    } else {
      const targetRow = scroll.querySelector<HTMLElement>(`.tree-row[data-rel="${CSS.escape(dirRel)}"]`);
      targetRow?.scrollIntoView({ block: 'center' });
    }
  });
}

// ---------------------------------------------------------------------------
// Data operations
// ---------------------------------------------------------------------------

function hydrateBootstrap(payload: Record<string, unknown>): void {
  if (payload.kind !== 'bootstrap' && payload.kind !== 'root_state') return;
  const root = String(payload.root || '');
  const workspaces = (payload.workspaces as WorkspaceItem[]) || [];
  const prefs = { ...DEFAULT_PREFS, ...((payload.prefs as Partial<UserPrefs>) || {}) };
  const listing = hydrateListingAbsPaths(root, payload.listing as DirListing | undefined);
  const initialFileRel = typeof payload.initialFileRel === 'string' ? payload.initialFileRel : '';

  // When SSR preboot already rendered this exact root, merge fresh server state
  // seamlessly without discarding user clicks, expanded folders, or open tabs.
  if (state.bootstrapped && state.root === root && payload.kind === 'bootstrap') {
    state.loadingRoot = false;
    state.bootError = '';
    state.workspaces = workspaces;
    if (!prefsDirtyLocally) state.prefs = prefs;
    if (listing) {
      state.git = listing.git ?? state.git;
      state.gitFingerprint = state.git.fingerprint ?? state.gitFingerprint;
      state.dirCache.set('', listing);
    }
    if (!state.git.isRepo && state.paneTab === 'changes') {
      state.paneTab = 'files';
    }
    applyStyleVars();
    renderTopbar();
    renderTreePane();
    renderStatusbar();
    if (initialFileRel) {
      void revealAndOpenFile(initialFileRel);
    }
    return;
  }

  state.bootstrapped = true;
  state.loadingRoot = false;
  state.bootError = '';
  state.root = root;
  state.workspaces = workspaces;
  state.prefs = prefs;
  state.git = listing?.git ?? { ...EMPTY_GIT };
  state.gitFingerprint = state.git.fingerprint ?? '';
  if (!state.git.isRepo && state.paneTab === 'changes') {
    state.paneTab = 'files';
  }
  state.branchOpen = false;
  state.branchFilter = '';
  state.branchError = '';
  state.branches = [];
  state.dirCache.clear();
  if (listing) state.dirCache.set('', listing);
  state.expanded = new Set(['']);
  state.selectedPath = '';
  state.inlineOp = null;
  state.contextMenu = null;
  state.changedFiles = [];
  openFileReqSeq++;
  pendingOpen = null;
  state.openTabs = [];
  state.tabHistory = [];
  syncStateFromTab(null);
  state.showViewerInCompact = false;

  applyStyleVars();
  const folderName = root.split('/').filter(Boolean).pop() || '';
  activeTransport.setTabTitle(folderName ? `FileTree · ${folderName}` : 'FileTree');
  renderAll();

  if (initialFileRel) {
    void revealAndOpenFile(initialFileRel);
  }
}

async function switchRoot(newRoot: string): Promise<void> {
  const trimmed = newRoot.trim();
  if (!trimmed) return;
  guardAllUnsaved(async () => {
    state.loadingRoot = true;
    renderAll();
    try {
      const data = await callAction<Record<string, unknown>>('switch_root', { root: trimmed });
      hydrateBootstrap(data);
    } catch (err) {
      state.loadingRoot = false;
      renderAll();
      showToast(err instanceof Error ? err.message : String(err), 'err');
    }
  });
}

function renderTopbarSafe(): void {
  if (!elTopbar.contains(document.activeElement)) {
    renderTopbar();
  }
}

async function loadDir(
  relPath: string,
  opts: { limit?: number; forceGitRefresh?: boolean; silent?: boolean } = {},
): Promise<void> {
  const reqRoot = state.root;
  const silent = Boolean(opts.silent);
  if (!silent) {
    state.loadingDirs.add(relPath);
    if (relPath === '') renderTreePane();
  }
  try {
    const res = await callAction<{ listing: DirListing }>('list_dir', {
      root: reqRoot,
      relPath,
      showHidden: state.prefs.showHidden,
      showGitDir: state.prefs.showGitDir,
      ignoreMode: state.prefs.ignoreMode,
      sortBy: state.prefs.sortBy,
      sortDir: state.prefs.sortDir,
      foldersFirst: state.prefs.foldersFirst,
      limit: opts.limit,
      forceGitRefresh: opts.forceGitRefresh ?? false,
    });
    if (state.root !== reqRoot) return;
    state.dirCache.set(relPath, res.listing);
    state.git = res.listing.git;
    if (res.listing.git.fingerprint) {
      state.gitFingerprint = res.listing.git.fingerprint;
    }
  } catch (err) {
    if (silent) {
      // Quietly prune subdirectories removed externally (e.g. after git checkout or terminal rm).
      if (relPath) {
        state.expanded.delete(relPath);
        state.dirCache.delete(relPath);
      }
      return;
    }
    showToast(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    if (!silent) state.loadingDirs.delete(relPath);
    if (state.root === reqRoot) {
      if (silent) renderTopbarSafe();
      else renderTopbar();
      renderTreePane();
      renderStatusbar();
    }
  }
}

async function refreshExpandedDirs(forceGitRefresh = true, silent = false): Promise<void> {
  const targets = [...state.expanded];
  if (!targets.includes('')) targets.unshift('');
  // Evict collapsed cached directories so re-expanding them never shows stale Git badges.
  for (const key of [...state.dirCache.keys()]) {
    if (key !== '' && !state.expanded.has(key)) {
      state.dirCache.delete(key);
    }
  }
  await loadDir('', { forceGitRefresh, silent });
  const subTargets = targets.filter((p) => p !== '');
  await Promise.all(subTargets.map((p) => loadDir(p, { forceGitRefresh: false, silent })));
  if (state.paneTab === 'changes' && !silent) {
    await loadChangedFiles(false);
  }
}

async function toggleDir(relPath: string): Promise<void> {
  if (state.expanded.has(relPath)) {
    state.expanded.delete(relPath);
    renderTreePane();
    return;
  }
  state.expanded.add(relPath);
  if (!state.dirCache.has(relPath)) {
    await loadDir(relPath);
  } else {
    renderTreePane();
  }
}

async function revealAndOpenFile(
  relPath: string,
  highlightLine?: number,
  opts: { preview?: boolean } = {},
): Promise<void> {
  const parts = relPath.split('/').filter(Boolean);
  let cur = '';
  let expandedChanged = false;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = cur ? `${cur}/${parts[i]}` : parts[i];
    if (!state.expanded.has(cur)) {
      state.expanded.add(cur);
      expandedChanged = true;
    }
    if (!state.dirCache.has(cur)) {
      expandedChanged = true;
      await loadDir(cur);
    }
  }
  state.selectedPath = relPath;
  if (expandedChanged && state.paneTab === 'files') {
    renderTreePane();
  } else {
    updateTreeSelectionDom(relPath);
  }
  await openFileRel(relPath, { highlightLine, preview: opts.preview });
}

async function openFileRel(
  relPath: string,
  opts: { maxBytes?: number; highlightLine?: number; forceReload?: boolean; preview?: boolean } = {},
): Promise<void> {
  const preview = opts.preview ?? true;

  // Coalesce double-clicks arriving while the initial single-click read_file is still in flight.
  if (pendingOpen && pendingOpen.relPath === relPath && !opts.maxBytes && !opts.forceReload) {
    if (!preview) pendingOpen.preview = false;
    if (opts.highlightLine !== undefined) pendingOpen.highlightLine = opts.highlightLine;
    return;
  }

  const existing = state.openTabs.find((tab) => tab.relPath === relPath);
  if (existing && !opts.maxBytes && !opts.forceReload) {
    activateTab(existing.absPath, { highlightLine: opts.highlightLine, keepOpen: !preview });
    return;
  }

  const reqRoot = state.root;
  const seq = ++openFileReqSeq;
  pendingOpen = { seq, relPath, preview, highlightLine: opts.highlightLine };

  snapshotActiveTab();
  state.loadingFile = true;
  if (state.compact) state.showViewerInCompact = true;
  syncCompactClass();
  renderViewerPane();
  renderStatusbar();
  try {
    const knownEntry = findEntryByRel(relPath);
    const [res] = await Promise.all([
      callAction<{ file: FileReadResult }>('read_file', {
        root: reqRoot,
        relPath,
        maxBytes: opts.maxBytes,
        knownIgnored: knownEntry ? knownEntry.ignored : undefined,
      }),
      ensureEditorAssetsLoaded(),
    ]);
    if (seq !== openFileReqSeq || state.root !== reqRoot) return;
    const finalPreview = pendingOpen?.seq === seq ? pendingOpen.preview : preview;
    const finalHighlightLine = pendingOpen?.seq === seq ? pendingOpen.highlightLine : opts.highlightLine;
    pendingOpen = null;

    const file = res.file;
    const defaultMode: ViewerMode =
      file.fileKind === 'text' && !file.readonly && !file.truncated ? 'edit' : 'code';

    const prevExisting = state.openTabs.find((tab) => tab.absPath === file.absPath);
    const nextTab: OpenTab = {
      absPath: file.absPath,
      relPath: file.relPath,
      name: file.name,
      ext: file.ext,
      file,
      preview: prevExisting && opts.forceReload ? prevExisting.preview && finalPreview : finalPreview,
      viewerMode: prevExisting && opts.forceReload ? prevExisting.viewerMode : defaultMode,
      editDraft: file.content ?? '',
      dirty: false,
      highlightLine: finalHighlightLine,
      diffData: null,
      scrollTop: 0,
      selStart: 0,
      selEnd: 0,
      cursorLine: finalHighlightLine ?? 1,
      cursorCol: 1,
    };
    const upserted = upsertTab(state.openTabs, nextTab);
    state.openTabs = upserted.tabs;
    const insertedTab = state.openTabs[upserted.index];
    state.tabHistory = recordTabVisit(state.tabHistory, insertedTab.absPath, upserted.replacedAbsPath);
    syncStateFromTab(insertedTab);
  } catch (err) {
    if (seq === openFileReqSeq) {
      pendingOpen = null;
      showToast(err instanceof Error ? err.message : String(err), 'err');
    }
  } finally {
    if (seq === openFileReqSeq) {
      state.loadingFile = false;
      updateTreeSelectionDom(state.selectedPath);
      renderViewerPane();
      renderStatusbar();
      const hlLine = state.highlightLine;
      requestAnimationFrame(() => {
        elViewerPane.querySelector<HTMLElement>('.editor-tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (hlLine) {
          scrollViewerToLine(hlLine);
        }
      });
    }
  }
}

async function saveCurrentFile(force = false): Promise<boolean> {
  const file = state.openFile;
  if (!file || state.saving) return false;
  state.saving = true;
  renderViewerPane();
  let savedOk = false;
  try {
    const res = await callAction<{
      result: { relPath: string; size: number; mtimeMs: number; lineCount: number; gitStatus?: FileReadResult['gitStatus'] };
    }>('write_file', {
      root: state.root,
      relPath: file.relPath,
      content: state.editDraft,
      expectedMtimeMs: force ? undefined : file.mtimeMs,
      force,
    });
    file.content = state.editDraft;
    if (file.fileKind === 'image' && file.ext === '.svg') {
      file.dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(state.editDraft)}`;
    }
    file.size = res.result.size;
    file.mtimeMs = res.result.mtimeMs;
    file.lineCount = res.result.lineCount;
    file.gitStatus = res.result.gitStatus;
    file.truncated = false;
    state.dirty = false;
    state.diffData = null;
    const activeTab = getActiveTab();
    if (activeTab) {
      activeTab.editDraft = state.editDraft;
      activeTab.dirty = false;
      activeTab.diffData = null;
    }
    savedOk = true;
    showToast(t().toastSaved(file.name), 'ok');
    void refreshExpandedDirs(true);
  } catch (err) {
    const e = err as Error & { code?: string };
    if (e.code === 'ECONFLICT') {
      state.modal = { kind: 'conflict' };
      renderOverlay();
    } else {
      showToast(e.message || String(err), 'err');
    }
  } finally {
    state.saving = false;
    renderViewerPane();
    renderStatusbar();
  }
  return savedOk;
}

async function loadCurrentDiff(silent = false): Promise<void> {
  const file = state.openFile;
  if (!file) return;
  const reqAbs = file.absPath;
  const reqRoot = state.root;
  state.viewerMode = 'diff';
  const activeTab = getActiveTab();
  if (activeTab) activeTab.viewerMode = 'diff';
  if (!silent) {
    state.loadingDiff = true;
    renderViewerPane();
  }
  try {
    const res = await callAction<{ relPath: string; hasDiff: boolean; diff: string; diffHtml?: string; truncated: boolean }>(
      'git_diff',
      { root: reqRoot, relPath: file.relPath },
    );
    if (state.root !== reqRoot || state.openFile?.absPath !== reqAbs) return;
    state.diffData = res;
    if (activeTab && activeTab.absPath === reqAbs) activeTab.diffData = res;
  } catch (err) {
    if (!silent) showToast(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    if (!silent) state.loadingDiff = false;
    if (state.openFile?.absPath === reqAbs) renderViewerPane();
  }
}

async function loadCurrentPreview(kind: 'markdown' | 'csv' | 'tsv'): Promise<void> {
  const file = state.openFile;
  if (!file) return;
  const mode: ViewerMode = kind === 'markdown' ? 'preview' : 'table';
  state.viewerMode = mode;
  const activeTab = getActiveTab();
  if (activeTab) activeTab.viewerMode = mode;

  const content = state.editDraft;
  const sig = `${kind}\0${content.length}\0${content.slice(0, 128)}\0${content.slice(-128)}`;
  if (activeTab && activeTab.previewSig === sig && activeTab.previewHtml !== undefined) {
    state.previewHtml = activeTab.previewHtml;
    state.loadingPreview = false;
    renderViewerPane();
    return;
  }

  state.loadingPreview = true;
  renderViewerPane();
  try {
    const res = await callAction<{ html: string; css?: string }>('render_preview', { kind, content });
    if (res.css && !document.getElementById('ft-preview-css')) {
      const styleEl = document.createElement('style');
      styleEl.id = 'ft-preview-css';
      const baseStyle = document.getElementById('ft-base-css') as HTMLStyleElement | null;
      if (baseStyle?.nonce) styleEl.nonce = baseStyle.nonce;
      styleEl.textContent = res.css;
      document.head.appendChild(styleEl);
    }
    if (state.openFile?.absPath !== file.absPath) return;
    state.previewHtml = res.html ?? '';
    if (activeTab && activeTab.absPath === file.absPath) {
      activeTab.previewHtml = state.previewHtml;
      activeTab.previewSig = sig;
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    state.loadingPreview = false;
    renderViewerPane();
  }
}

async function loadChangedFiles(forceRefresh = true): Promise<void> {
  const reqRoot = state.root;
  state.loadingChanges = true;
  renderTreePane();
  try {
    const res = await callAction<{ git: GitSummary; files: ChangedFileItem[] }>('git_changed', {
      root: reqRoot,
      forceRefresh,
    });
    if (state.root !== reqRoot) return;
    state.git = res.git;
    if (res.git.fingerprint) state.gitFingerprint = res.git.fingerprint;
    state.changedFiles = res.files;
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    state.loadingChanges = false;
    renderTopbarSafe();
    renderTreePane();
    renderStatusbar();
  }
}

async function reloadCleanOpenTabsAfterExternalBranchChange(): Promise<void> {
  const cleanTabs = state.openTabs.filter((tab) => !tab.dirty);
  if (cleanTabs.length === 0) return;
  const reqRoot = state.root;
  const missingAbs: string[] = [];
  for (const tab of cleanTabs) {
    try {
      const res = await callAction<{ file: FileReadResult }>('read_file', {
        root: reqRoot,
        relPath: tab.relPath,
      });
      if (state.root !== reqRoot) return;
      if (tab.dirty) continue;
      tab.file = res.file;
      tab.editDraft = res.file.content ?? '';
      tab.diffData = null;
      if (state.activeTabPath === tab.absPath) {
        syncStateFromTab(tab);
      }
    } catch {
      if (!tab.dirty) missingAbs.push(tab.absPath);
    }
  }
  for (const abs of missingAbs) {
    forceCloseTab(abs);
  }
  renderViewerPane();
  renderStatusbar();
}

/**
 * Lightweight background/focus Git synchronization.
 * Skips DOM work completely when the repository fingerprint is unchanged, and
 * refreshes expanded folders, branch badges, Changes list, and open Diff view
 * smoothly whenever external Git commands or edits occur.
 */
async function syncGitState(opts: { immediate?: boolean } = {}): Promise<void> {
  if (gitSyncInFlight || !state.bootstrapped || !state.root || state.loadingRoot) return;
  if (state.branchSwitching || state.saving || state.inlineOp || state.modal) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  const now = Date.now();
  if (!opts.immediate && now - lastGitSyncAt < GIT_SYNC_MIN_GAP_MS) return;

  const reqRoot = state.root;
  gitSyncInFlight = true;
  lastGitSyncAt = now;
  try {
    const res = await callAction<{
      changed: boolean;
      fingerprint: string;
      git: GitSummary;
      files?: ChangedFileItem[];
    }>('git_sync', {
      root: reqRoot,
      prevFingerprint: state.gitFingerprint || undefined,
      forceRefresh: true,
    });
    if (state.root !== reqRoot) return;
    if (!res.changed) {
      if (res.fingerprint) state.gitFingerprint = res.fingerprint;
      return;
    }

    const prevRepo = state.git.isRepo;
    const prevBranch = state.git.branch;
    const prevDetached = state.git.isDetached;
    const branchChanged =
      prevRepo &&
      res.git.isRepo &&
      (prevBranch !== res.git.branch || prevDetached !== res.git.isDetached);

    state.git = res.git;
    state.gitFingerprint = res.fingerprint || res.git.fingerprint || '';
    const prevOpenFileGitKey = state.openFile?.gitStatus
      ? `${state.openFile.gitStatus.code}:${state.openFile.gitStatus.staged ? 1 : 0}${state.openFile.gitStatus.unstaged ? 1 : 0}`
      : '';
    if (Array.isArray(res.files)) {
      state.changedFiles = res.files;
      const byRel = new Map(res.files.map((item) => [item.relPath, item.status]));
      for (const tab of state.openTabs) {
        tab.file.gitStatus = byRel.get(tab.relPath);
        tab.diffData = null;
      }
      if (state.openFile) {
        state.openFile.gitStatus = byRel.get(state.openFile.relPath);
      }
    }
    const nextOpenFileGitKey = state.openFile?.gitStatus
      ? `${state.openFile.gitStatus.code}:${state.openFile.gitStatus.staged ? 1 : 0}${state.openFile.gitStatus.unstaged ? 1 : 0}`
      : '';
    if (!state.git.isRepo && state.paneTab === 'changes') {
      state.paneTab = 'files';
    }

    renderTopbarSafe();
    renderStatusbar();
    const editingNow = document.activeElement?.id === 'editor-textarea';
    if (state.openFile && !editingNow && (prevRepo !== state.git.isRepo || prevOpenFileGitKey !== nextOpenFileGitKey)) {
      renderViewerPane();
    }
    if (state.paneTab === 'changes') renderTreePane();

    // Refresh expanded tree listings silently using the fresh status snapshot just populated by git_sync.
    const followUps: Promise<unknown>[] = [refreshExpandedDirs(false, true)];
    if (state.branchOpen && state.git.isRepo) {
      followUps.push(loadGitBranches());
    }
    if (state.viewerMode === 'diff' && state.openFile) {
      followUps.push(loadCurrentDiff(true));
    }
    if (branchChanged) {
      followUps.push(reloadCleanOpenTabsAfterExternalBranchChange());
    }
    await Promise.all(followUps);
  } catch {
    // Keep current UI intact on transient background sync errors.
  } finally {
    gitSyncInFlight = false;
  }
}

async function loadGitBranches(): Promise<void> {
  if (!state.git.isRepo) return;
  state.branchLoading = true;
  state.branchError = '';
  renderOverlay();
  try {
    const res = await callAction<GitBranchListResult>('git_branches', { root: state.root });
    state.branches = res.branches ?? [];
    if (res.isRepo && res.current) {
      state.git = { ...state.git, branch: res.current, isDetached: res.isDetached };
    }
  } catch (err) {
    state.branchError = err instanceof Error ? err.message : String(err);
  } finally {
    state.branchLoading = false;
    renderTopbar();
    renderStatusbar();
    renderOverlay();
  }
}

function toggleBranchPopover(anchor: 'top' | 'bottom'): void {
  if (!state.git.isRepo) return;
  if (state.branchOpen && state.branchAnchor === anchor) {
    state.branchOpen = false;
    renderTopbar();
    renderStatusbar();
    renderOverlay();
    return;
  }
  state.settingsOpen = false;
  state.contextMenu = null;
  state.branchOpen = true;
  state.branchAnchor = anchor;
  state.branchFilter = '';
  state.branchError = '';
  renderTopbar();
  renderStatusbar();
  renderOverlay();
  requestAnimationFrame(() => elOverlay.querySelector<HTMLInputElement>('#branch-filter-input')?.focus());
  void loadGitBranches();
}

async function reloadOpenTabsAfterBranchSwitch(): Promise<void> {
  if (state.openTabs.length === 0) return;
  const snapshot = [...state.openTabs];
  const missingAbs: string[] = [];
  for (const tab of snapshot) {
    try {
      const res = await callAction<{ file: FileReadResult }>('read_file', {
        root: state.root,
        relPath: tab.relPath,
      });
      tab.file = res.file;
      tab.editDraft = res.file.content ?? '';
      tab.dirty = false;
      tab.diffData = null;
      if (state.activeTabPath === tab.absPath) {
        syncStateFromTab(tab);
      }
    } catch {
      missingAbs.push(tab.absPath);
    }
  }
  for (const abs of missingAbs) {
    forceCloseTab(abs);
  }
  if (missingAbs.length > 0) {
    showToast(t().toastBranchTabClosed(missingAbs.length), 'info');
  }
  renderViewerPane();
  renderStatusbar();
}

function switchGitBranch(branch: string, opts: { kind?: 'local' | 'remote'; create?: boolean } = {}): void {
  const target = branch.trim();
  if (!target || state.branchSwitching || !state.git.isRepo) return;
  if (!opts.create && opts.kind !== 'remote' && target === state.git.branch && !state.git.isDetached) {
    state.branchOpen = false;
    renderTopbar();
    renderStatusbar();
    renderOverlay();
    return;
  }
  guardAllUnsaved(() => {
    void (async () => {
      state.branchSwitching = true;
      state.branchError = '';
      renderOverlay();
      try {
        const res = await callAction<{ branch: string; git: GitSummary }>('git_checkout', {
          root: state.root,
          branch: target,
          kind: opts.kind,
          create: opts.create,
        });
        state.git = res.git;
        state.gitFingerprint = res.git.fingerprint ?? '';
        state.branchOpen = false;
        state.branchSwitching = false;
        state.branchFilter = '';
        state.branchError = '';
        state.dirCache.clear();
        state.changedFiles = [];
        renderTopbar();
        renderStatusbar();
        renderOverlay();
        showToast(t().toastBranchSwitched(res.branch), 'ok');
        await Promise.all([refreshExpandedDirs(true), reloadOpenTabsAfterBranchSwitch()]);
      } catch (err) {
        state.branchSwitching = false;
        state.branchError = err instanceof Error ? err.message : String(err);
        renderOverlay();
      }
    })();
  });
}

async function runSearch(): Promise<void> {
  const q = state.searchQuery.trim();
  if (!q) {
    state.searchFileMatches = [];
    state.searchContentMatches = [];
    state.searchTruncated = false;
    state.searchLoading = false;
    renderTreePane();
    return;
  }
  state.searchLoading = true;
  renderTreePane();
  try {
    const res = await callAction<{
      mode: 'files' | 'content';
      fileMatches?: SearchFileMatch[];
      contentMatches?: SearchContentMatch[];
      truncated: boolean;
    }>('search', {
      root: state.root,
      query: q,
      mode: state.searchMode,
      includeIgnored: state.searchIncludeIgnored,
      caseSensitive: state.searchCaseSensitive,
      limit: 80,
    });
    // Ignore stale results if user kept typing.
    if (state.searchQuery.trim() !== q) return;
    state.searchFileMatches = res.fileMatches ?? [];
    state.searchContentMatches = res.contentMatches ?? [];
    state.searchTruncated = res.truncated;
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    state.searchLoading = false;
    renderTreePane();
  }
}

async function updatePrefs(patch: Partial<UserPrefs>, reloadTree = false): Promise<void> {
  prefsDirtyLocally = true;
  if (patch.lang) {
    await ensureLocaleLoaded(patch.lang);
  }
  state.prefs = { ...state.prefs, ...patch };
  applyStyleVars();

  const cssOnlyKeys = new Set(['codeTheme', 'folderTheme', 'ignoreOpacity']);
  const isCssOnly = Object.keys(patch).length > 0 && Object.keys(patch).every((k) => cssOnlyKeys.has(k));

  if (!isCssOnly) {
    renderTopbar();
    renderTreePane();
    renderViewerPane();
    renderStatusbar();
  }
  if (state.settingsOpen) renderOverlay();

  try {
    const res = await callAction<{ prefs: UserPrefs }>('save_prefs', patch as Record<string, unknown>);
    state.prefs = res.prefs;
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  }

  if (reloadTree) {
    await refreshExpandedDirs(false);
  }
}

async function submitCreateEntry(kind: 'file' | 'dir', parentRel: string, name: string): Promise<void> {
  const trimmed = name.trim();
  state.inlineOp = null;
  if (!trimmed) {
    renderTreePane();
    return;
  }
  try {
    const res = await callAction<{ created: { relPath: string; kind: 'file' | 'dir' } }>('create_entry', {
      root: state.root,
      parentRel,
      name: trimmed,
      kind,
    });
    showToast(t().toastCreated(res.created.relPath), 'ok');
    state.expanded.add(parentRel);
    await refreshExpandedDirs(true);
    state.selectedPath = res.created.relPath;
    if (res.created.kind === 'file') {
      await revealAndOpenFile(res.created.relPath, undefined, { preview: false });
    } else {
      state.expanded.add(res.created.relPath);
      await loadDir(res.created.relPath);
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
    renderTreePane();
  }
}

async function submitRenameEntry(entry: TreeEntry, newValue: string, isFullRelPath = false): Promise<void> {
  const trimmed = newValue.trim();
  state.inlineOp = null;
  if (!trimmed) {
    renderTreePane();
    return;
  }
  const parent = parentOf(entry.relPath);
  const newRel = isFullRelPath
    ? trimmed.replace(/^\/+/, '')
    : trimmed.includes('/')
      ? (parent ? `${parent}/${trimmed}` : trimmed)
      : parent
        ? `${parent}/${trimmed}`
        : trimmed;

  if (newRel === entry.relPath) {
    renderTreePane();
    return;
  }

  try {
    const res = await callAction<{ renamed: { oldRel: string; newRel: string; absPath: string } }>('rename_entry', {
      root: state.root,
      oldRel: entry.relPath,
      newRel,
    });
    showToast(t().toastRenamed(res.renamed.newRel), 'ok');
    const oldPrefix = `${entry.relPath}/`;
    const nextExpanded = new Set<string>();
    for (const p of state.expanded) {
      if (p === entry.relPath) nextExpanded.add(res.renamed.newRel);
      else if (p.startsWith(oldPrefix)) nextExpanded.add(`${res.renamed.newRel}/${p.slice(oldPrefix.length)}`);
      else nextExpanded.add(p);
    }
    state.expanded = nextExpanded;
    for (const key of [...state.dirCache.keys()]) {
      if (key === entry.relPath || key.startsWith(oldPrefix)) {
        state.dirCache.delete(key);
      }
    }
    // Remap all affected open tabs cleanly.
    for (const tab of state.openTabs) {
      if (tab.relPath === entry.relPath) {
        const oldAbs = tab.absPath;
        tab.relPath = res.renamed.newRel;
        tab.absPath = res.renamed.absPath;
        tab.name = res.renamed.newRel.split('/').pop() || tab.name;
        tab.ext = tab.name.includes('.') ? tab.name.slice(tab.name.lastIndexOf('.')).toLowerCase() : '';
        tab.file.relPath = tab.relPath;
        tab.file.absPath = tab.absPath;
        tab.file.name = tab.name;
        tab.file.ext = tab.ext;
        if (state.activeTabPath === oldAbs) state.activeTabPath = tab.absPath;
        state.tabHistory = remapTabHistoryPath(state.tabHistory, oldAbs, tab.absPath);
      } else if (tab.relPath.startsWith(oldPrefix)) {
        const oldAbs = tab.absPath;
        const suffix = tab.relPath.slice(oldPrefix.length);
        tab.relPath = `${res.renamed.newRel}/${suffix}`;
        tab.absPath = `${res.renamed.absPath}/${suffix}`;
        tab.file.relPath = tab.relPath;
        tab.file.absPath = tab.absPath;
        if (state.activeTabPath === oldAbs) state.activeTabPath = tab.absPath;
        state.tabHistory = remapTabHistoryPath(state.tabHistory, oldAbs, tab.absPath);
      }
    }
    state.selectedPath = res.renamed.newRel;
    await refreshExpandedDirs(true);
    renderViewerPane();
    renderStatusbar();
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
    renderTreePane();
  }
}

async function submitDuplicateEntry(entry: TreeEntry): Promise<void> {
  try {
    const res = await callAction<{ duplicated: { relPath: string } }>('duplicate_entry', {
      root: state.root,
      relPath: entry.relPath,
    });
    showToast(t().toastDuplicated(res.duplicated.relPath), 'ok');
    state.selectedPath = res.duplicated.relPath;
    await refreshExpandedDirs(true);
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  }
}

async function submitDeleteEntry(entry: TreeEntry, recursive = false): Promise<void> {
  try {
    const res = await callAction<{
      deleted: { deleted: boolean; relPath: string; requiresRecursive?: boolean; childCount?: number };
    }>('delete_entry', {
      root: state.root,
      relPath: entry.relPath,
      recursive,
    });
    if (res.deleted.requiresRecursive) {
      state.modal = { kind: 'delete', entry, childCount: res.deleted.childCount };
      renderOverlay();
      return;
    }
    state.modal = null;
    renderOverlay();
    showToast(t().toastDeleted(entry.relPath), 'ok');
    const delPrefix = `${entry.relPath}/`;
    for (const p of [...state.expanded]) {
      if (p === entry.relPath || p.startsWith(delPrefix)) state.expanded.delete(p);
    }
    for (const key of [...state.dirCache.keys()]) {
      if (key === entry.relPath || key.startsWith(delPrefix)) state.dirCache.delete(key);
    }
    const doomedTabs = state.openTabs
      .filter((tab) => tab.relPath === entry.relPath || tab.relPath.startsWith(delPrefix))
      .map((tab) => tab.absPath);
    for (const absPath of doomedTabs) {
      forceCloseTab(absPath);
    }
    if (state.selectedPath === entry.relPath) state.selectedPath = '';
    await refreshExpandedDirs(true);
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  }
}

async function openInNativeTab(absPath: string): Promise<void> {
  const ok = await activeTransport.openNativeFile(absPath);
  if (!ok) {
    showToast(t().toastNativeUnsupported, 'info');
  }
}

function getActiveViewerSelection(): { text: string; lineRange?: [number, number] } | null {
  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  if (ta && ta.selectionStart !== ta.selectionEnd) {
    const start = Math.min(ta.selectionStart, ta.selectionEnd);
    const end = Math.max(ta.selectionStart, ta.selectionEnd);
    const selected = ta.value.slice(start, end);
    if (selected.trim()) {
      const startLine = ta.value.slice(0, start).split('\n').length;
      const effectiveEnd = selected.endsWith('\n') && end > start ? end - 1 : end;
      const endLine = ta.value.slice(0, effectiveEnd).split('\n').length;
      return { text: selected, lineRange: [startLine, Math.max(startLine, endLine)] };
    }
  }
  const codeView = elViewerPane.querySelector<HTMLElement>('.code-view');
  const selObj = window.getSelection();
  const domSel = selObj?.toString() ?? '';
  if (
    codeView &&
    domSel.trim() &&
    selObj &&
    selObj.rangeCount > 0 &&
    codeView.contains(selObj.getRangeAt(0).commonAncestorContainer)
  ) {
    const anchorLine = (selObj.anchorNode instanceof Element ? selObj.anchorNode : selObj.anchorNode?.parentElement)
      ?.closest<HTMLElement>('.code-line[data-line]')?.dataset.line;
    const focusLine = (selObj.focusNode instanceof Element ? selObj.focusNode : selObj.focusNode?.parentElement)
      ?.closest<HTMLElement>('.code-line[data-line]')?.dataset.line;
    if (anchorLine && focusLine) {
      const a = Number(anchorLine);
      const b = Number(focusLine);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        return { text: domSel, lineRange: [Math.min(a, b), Math.max(a, b)] };
      }
    }
    return { text: domSel };
  }
  return null;
}

let citeFlashTimer: ReturnType<typeof setTimeout> | null = null;

function flashCitedToolbarButton(): void {
  const btn = elViewerPane.querySelector<HTMLButtonElement>('[data-vact="attach-chat"]');
  if (!btn) return;
  if (citeFlashTimer) clearTimeout(citeFlashTimer);
  btn.classList.add('just-cited');
  citeFlashTimer = setTimeout(() => {
    citeFlashTimer = null;
    btn.classList.remove('just-cited');
  }, 550);
}

async function runAttachPayload(
  payload: ChatAttachPayload,
): Promise<'attached' | 'updated' | 'already_present' | 'copied' | 'unsupported' | 'error'> {
  const refText = buildCopyRefText(payload);
  const displayLabel = payload.lineRange
    ? `${payload.name}:L${payload.lineRange[0]}-${payload.lineRange[1]}`
    : payload.name;
  try {
    const outcome = await activeTransport.citeToChat(payload);
    const isWholeFile = !payload.selection;
    if (outcome === 'attached') {
      void writeClipboardSilent(refText);
      showToast(t().toastAttached(displayLabel), 'ok');
      if (isWholeFile) flashCitedToolbarButton();
    } else if (outcome === 'updated') {
      void writeClipboardSilent(refText);
      showToast(t().toastAttachedUpdated(displayLabel), 'ok');
      if (isWholeFile) flashCitedToolbarButton();
    } else if (outcome === 'copied') {
      await writeClipboardSilent(refText);
      showToast(t().toastCitedCopied(displayLabel), 'ok');
      if (isWholeFile) flashCitedToolbarButton();
    } else if (outcome === 'already_present') {
      showToast(t().toastAlreadyCited(displayLabel), 'info', 1800);
    } else {
      await writeClipboardSilent(refText);
      showToast(t().toastAttachUnsupported, 'info');
    }
    return outcome;
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
    return 'error';
  }
}

async function clearAllCitedContext(): Promise<void> {
  try {
    await activeTransport.clearAttachedChat();
    showToast(t().toastClearedContext, 'info');
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  }
}

function buildCopyRefText(payload: Pick<ChatAttachPayload, 'relPath' | 'selection' | 'lineRange'>): string {
  const range = payload.lineRange ? `:${payload.lineRange[0]}-${payload.lineRange[1]}` : '';
  const base = `@${payload.relPath}${range}`;
  if (payload.selection && payload.selection.trim()) {
    return `${base}\n\`\`\`\n${payload.selection.slice(0, 8000)}\n\`\`\``;
  }
  return base;
}

/**
 * Cite a file (or an explicit selected code range) to chat context.
 * Defaults to the whole file so toolbar/tree/tab cite actions never hijack an
 * active editor selection; selected regions are cited exclusively via the
 * floating selection chip or editor selection context menu.
 */
function attachFileToChat(
  file: FileReadResult,
  explicitSel: { text: string; lineRange?: [number, number] } | null = null,
): Promise<'attached' | 'updated' | 'already_present' | 'copied' | 'unsupported' | 'error'> {
  return runAttachPayload({
    absPath: file.absPath,
    relPath: file.relPath,
    name: file.name,
    fileKind: file.fileKind,
    size: file.size,
    selection: explicitSel?.text,
    lineRange: explicitSel?.lineRange,
  });
}

function attachEntryToChat(entry: TreeEntry): void {
  if (state.openFile?.absPath === entry.absPath) {
    void attachFileToChat(state.openFile, null);
    return;
  }
  void runAttachPayload({
    absPath: entry.absPath,
    relPath: entry.relPath,
    name: entry.name,
    fileKind: isDirEntry(entry) ? 'dir' : 'text',
    size: entry.size,
  });
}

function copyFileAtRef(file: FileReadResult): void {
  void copyText(`@${file.relPath}`);
}

// ---------------------------------------------------------------------------
// Floating selection cite chip (positioned at top-right of selected code)
// ---------------------------------------------------------------------------

let elSelFloat: HTMLButtonElement | null = null;
let selFloatHideTimer: ReturnType<typeof setTimeout> | null = null;

function hideSelectionFloat(): void {
  if (selFloatHideTimer) {
    clearTimeout(selFloatHideTimer);
    selFloatHideTimer = null;
  }
  if (elSelFloat) {
    elSelFloat.remove();
    elSelFloat = null;
  }
}

function measureTextareaSelectionTopRight(
  ta: HTMLTextAreaElement,
): { top: number; right: number; bounds: DOMRect } | null {
  const start = Math.min(ta.selectionStart, ta.selectionEnd);
  const end = Math.max(ta.selectionStart, ta.selectionEnd);
  if (start === end) return null;

  const taRect = ta.getBoundingClientRect();
  if (taRect.width <= 0 || taRect.height <= 0) return null;

  const cs = window.getComputedStyle(ta);
  const mirror = document.createElement('div');
  const s = mirror.style;
  s.position = 'fixed';
  s.top = '0';
  s.left = '-99999px';
  s.visibility = 'hidden';
  s.pointerEvents = 'none';
  s.boxSizing = 'border-box';
  // Match inner client width (excluding scrollbar) so word-wrap aligns with textarea.
  s.width = `${ta.clientWidth}px`;
  s.paddingTop = cs.paddingTop;
  s.paddingRight = cs.paddingRight;
  s.paddingBottom = cs.paddingBottom;
  s.paddingLeft = cs.paddingLeft;
  s.fontFamily = cs.fontFamily;
  s.fontSize = cs.fontSize;
  s.fontWeight = cs.fontWeight;
  s.fontStyle = cs.fontStyle;
  s.lineHeight = cs.lineHeight;
  s.fontVariantLigatures = cs.fontVariantLigatures;
  s.letterSpacing = cs.letterSpacing;
  s.wordSpacing = cs.wordSpacing;
  s.tabSize = cs.tabSize;
  s.whiteSpace = cs.whiteSpace;
  s.wordBreak = cs.wordBreak;
  s.overflowWrap = cs.overflowWrap;
  s.direction = cs.direction;

  mirror.appendChild(document.createTextNode(ta.value.slice(0, start)));
  const span = document.createElement('span');
  span.textContent = ta.value.slice(start, end);
  mirror.appendChild(span);
  mirror.appendChild(document.createTextNode('\u200b'));

  document.body.appendChild(mirror);
  try {
    const mirrorRect = mirror.getBoundingClientRect();
    const rawRects = Array.from(span.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
    const usable = rawRects.length > 0 ? rawRects : [span.getBoundingClientRect()];
    const visible = usable
      .map((r) => ({
        top: taRect.top + (r.top - mirrorRect.top) - ta.scrollTop,
        bottom: taRect.top + (r.bottom - mirrorRect.top) - ta.scrollTop,
        right: taRect.left + (r.right - mirrorRect.left) - ta.scrollLeft,
      }))
      .filter((r) => r.bottom > taRect.top && r.top < taRect.bottom);
    if (visible.length === 0) return null;
    const top = Math.max(taRect.top, Math.min(...visible.map((r) => r.top)));
    const right = Math.max(...visible.map((r) => r.right));
    return { top, right, bounds: taRect };
  } finally {
    mirror.remove();
  }
}

function measureCodeViewSelectionTopRight(): { top: number; right: number; bounds: DOMRect } | null {
  const codeView = elViewerPane.querySelector<HTMLElement>('.code-view');
  if (!codeView) return null;
  const selObj = window.getSelection();
  if (!selObj || selObj.rangeCount === 0 || selObj.isCollapsed) return null;
  const range = selObj.getRangeAt(0);
  if (!codeView.contains(range.commonAncestorContainer)) return null;
  const viewRect = codeView.getBoundingClientRect();
  const rects = Array.from(range.getClientRects()).filter(
    (r) => r.width > 0 && r.height > 0 && r.bottom > viewRect.top && r.top < viewRect.bottom,
  );
  if (rects.length === 0) return null;
  const top = Math.max(viewRect.top, Math.min(...rects.map((r) => r.top)));
  const right = Math.max(...rects.map((r) => r.right));
  return { top, right, bounds: viewRect };
}

function updateSelectionFloat(): void {
  const file = state.openFile;
  if (!file || state.contextMenu || state.modal) {
    hideSelectionFloat();
    return;
  }
  const sel = getActiveViewerSelection();
  if (!sel) {
    hideSelectionFloat();
    return;
  }

  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  const anchor =
    ta && ta.selectionStart !== ta.selectionEnd
      ? measureTextareaSelectionTopRight(ta)
      : measureCodeViewSelectionTopRight();
  if (!anchor) {
    hideSelectionFloat();
    return;
  }

  hideSelectionFloat();
  const btn = document.createElement('button');
  btn.id = 'sel-float-btn';
  btn.type = 'button';
  btn.className = 'sel-float-btn';
  btn.dataset.tip = t().citeSelectionToChat(sel.lineRange);
  btn.innerHTML = `${ICONS.chatAttach}<span>${escapeHtml(t().floatCiteLabel(sel.lineRange))}</span>`;
  btn.style.visibility = 'hidden';
  elShell.appendChild(btn);
  elSelFloat = btn;

  const chipRect = btn.getBoundingClientRect();
  const pad = 8;
  const rightMargin = 14;
  const minLeft = anchor.bounds.left + pad;
  const maxLeft = Math.max(minLeft, anchor.bounds.right - chipRect.width - rightMargin);

  let chipTop = anchor.top - chipRect.height - 6;
  let chipLeft: number;
  if (chipTop >= anchor.bounds.top + 2) {
    chipLeft = Math.max(minLeft, Math.min(anchor.right - chipRect.width, maxLeft));
  } else {
    chipTop = anchor.bounds.top + 4;
    const rightOutside = anchor.right + 8;
    chipLeft = rightOutside <= maxLeft ? rightOutside : maxLeft;
  }
  chipTop = Math.max(anchor.bounds.top + 2, Math.min(chipTop, anchor.bounds.bottom - chipRect.height - 4));

  btn.style.left = `${Math.round(chipLeft)}px`;
  btn.style.top = `${Math.round(chipTop)}px`;
  btn.style.visibility = '';

  btn.addEventListener('mousedown', (ev) => {
    // Keep editor selection intact until click completes.
    ev.preventDefault();
    ev.stopPropagation();
  });

  btn.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const capturedFile = file;
    const capturedSel = sel;
    void attachFileToChat(capturedFile, capturedSel).then((outcome) => {
      if (elSelFloat !== btn) return;
      if (outcome === 'attached' || outcome === 'updated' || outcome === 'copied') {
        btn.classList.add('cited');
        btn.innerHTML = `${ICONS.check}<span>${escapeHtml(t().floatCiteLabel(capturedSel.lineRange))}</span>`;
        selFloatHideTimer = setTimeout(() => hideSelectionFloat(), 380);
      } else {
        hideSelectionFloat();
      }
    });
  });
}

function startCreateInTarget(kind: 'file' | 'dir', explicitParentRel?: string): void {
  let parentRel = explicitParentRel;
  if (parentRel === undefined) {
    const selected = findEntryByRel(state.selectedPath);
    if (selected && isDirEntry(selected)) {
      parentRel = selected.relPath;
    } else if (selected) {
      parentRel = parentOf(selected.relPath);
    } else {
      parentRel = '';
    }
  }
  state.paneTab = 'files';
  state.expanded.add(parentRel);
  const depth = parentRel ? parentRel.split('/').length : 0;
  state.inlineOp = { kind: kind === 'file' ? 'create_file' : 'create_dir', parentRel, depth };
  if (!state.dirCache.has(parentRel)) {
    void loadDir(parentRel).then(() => {
      renderTreePane();
      focusInlineInput();
    });
  } else {
    renderTreePane();
    focusInlineInput();
  }
}

function startRename(entry: TreeEntry): void {
  const depth = entry.relPath.split('/').length - 1;
  state.paneTab = 'files';
  state.inlineOp = { kind: 'rename', entry, depth };
  renderTreePane();
  focusInlineInput(entry.kind === 'file' ? entry.name.lastIndexOf('.') : -1);
}

function focusInlineInput(selectEndIdx = -1): void {
  requestAnimationFrame(() => {
    const input = elTreePane.querySelector<HTMLInputElement>('.inline-input');
    if (!input) return;
    input.focus();
    if (selectEndIdx > 0) {
      input.setSelectionRange(0, selectEndIdx);
    } else {
      input.select();
    }
  });
}

function findEntryByRel(relPath: string): TreeEntry | undefined {
  if (!relPath) return undefined;
  const parent = parentOf(relPath);
  return state.dirCache.get(parent)?.entries.find((e) => e.relPath === relPath);
}

// ---------------------------------------------------------------------------
// Flattened visible tree rows
// ---------------------------------------------------------------------------

function computeVisibleRows(): VisibleRow[] {
  const rows: VisibleRow[] = [];
  const filter = state.treeFilter.trim().toLowerCase();

  function walk(parentRel: string, depth: number): void {
    const listing = state.dirCache.get(parentRel);
    if (!listing) return;
    for (const entry of listing.entries) {
      const matchesFilter = !filter || entry.name.toLowerCase().includes(filter) || entry.relPath.toLowerCase().includes(filter);
      const isFolder = isDirEntry(entry);
      const isExpanded = isFolder && state.expanded.has(entry.relPath);

      if (filter) {
        const subRows: VisibleRow[] = [];
        if (isExpanded) {
          const before = rows.length;
          walk(entry.relPath, depth + 1);
          subRows.push(...rows.splice(before));
        }
        if (matchesFilter || subRows.length > 0) {
          rows.push({ entry, depth, parentRel });
          rows.push(...subRows);
        }
      } else {
        rows.push({ entry, depth, parentRel });
        if (isExpanded) {
          walk(entry.relPath, depth + 1);
        }
      }
    }
  }

  walk('', 0);
  state.visibleRows = rows;
  return rows;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function syncCompactClass(): void {
  elShell.classList.toggle('compact', state.compact);
  elShell.classList.toggle('show-viewer', state.compact && state.showViewerInCompact);
}

function stopUpgradePolling(): void {
  if (upgradePollTimer !== null) {
    clearTimeout(upgradePollTimer);
    upgradePollTimer = null;
  }
}

async function checkForPluginUpdate(force = false): Promise<void> {
  if (state.checkingUpdate) return;
  if (!force && !state.prefs.autoCheckUpdates) return;
  state.checkingUpdate = true;
  if (state.settingsOpen) renderOverlay();
  try {
    const res = await callAction<UpdateCheckResult>('check_update', { force });
    state.updateInfo = res;
    if (force) {
      if (res.status === 'update_available') {
        showToast(t().toastUpdateFound(res.latestVersion), 'ok');
      } else if (res.status === 'up_to_date') {
        showToast(t().toastUpdateUpToDate(res.currentVersion), 'info');
      } else if (res.status === 'error') {
        showToast(t().toastUpdateError(res.error || 'network'), 'err');
      }
    }
  } catch (err) {
    if (force) {
      showToast(t().toastUpdateError(err instanceof Error ? err.message : String(err)), 'err');
    }
  } finally {
    state.checkingUpdate = false;
    renderTopbarSafe();
    if (state.settingsOpen) renderOverlay();
  }
}

function handleUpgradeStatusUpdate(status: UpgradeStatus): void {
  if (status.phase === 'downloading' || status.phase === 'installing') {
    const prevPhase = state.upgradePhase;
    state.upgradePhase = status.phase;
    state.upgradeTargetVersion = status.targetVersion || state.upgradeTargetVersion;
    if (prevPhase !== state.upgradePhase) {
      renderTopbarSafe();
      if (state.settingsOpen) renderOverlay();
    }
    stopUpgradePolling();
    upgradePollTimer = setTimeout(() => {
      upgradePollTimer = null;
      void pollUpgradeStatus();
    }, UPGRADE_POLL_MS);
    return;
  }

  stopUpgradePolling();

  if (status.phase === 'ready') {
    const installedVer = status.installedVersion || status.targetVersion || state.upgradeTargetVersion;
    state.upgradeTargetVersion = installedVer;
    state.upgradePhase = 'idle';
    state.updateInfo = {
      status: 'up_to_date',
      currentVersion: installedVer,
      latestVersion: installedVer,
      tagName: `v${installedVer}`,
      releaseName: `v${installedVer}`,
      releaseUrl: state.updateInfo?.releaseUrl || 'https://github.com/talentdedcat/FileTree/releases',
      releaseNotes: '',
      publishedAt: '',
      checkedAt: Date.now(),
    };
    renderTopbarSafe();
    if (state.settingsOpen) renderOverlay();
    showToast(t().toastUpgradeReadyMcp(installedVer), 'ok', 4200);
    return;
  }

  if (status.phase === 'error') {
    state.upgradePhase = 'idle';
    renderTopbarSafe();
    if (state.settingsOpen) renderOverlay();
    showToast(t().toastUpgradeFailed(status.error || 'unknown'), 'err', 4500);
    return;
  }

  // Idle (e.g. already up to date).
  state.upgradePhase = 'idle';
  renderTopbarSafe();
  if (state.settingsOpen) renderOverlay();
}

async function pollUpgradeStatus(): Promise<void> {
  try {
    const status = await callAction<UpgradeStatus>('upgrade_status', {});
    handleUpgradeStatusUpdate(status);
  } catch {
    // Transient network error during poll; retry briefly while active.
    if (state.upgradePhase === 'downloading' || state.upgradePhase === 'installing') {
      stopUpgradePolling();
      upgradePollTimer = setTimeout(() => {
        upgradePollTimer = null;
        void pollUpgradeStatus();
      }, 900);
    }
  }
}

async function startAutoUpgrade(): Promise<void> {
  if (state.upgradePhase !== 'idle') return;
  const targetVer = state.updateInfo?.latestVersion || '';
  state.upgradePhase = 'downloading';
  state.upgradeTargetVersion = targetVer;
  state.settingsOpen = false;
  renderTopbarSafe();
  renderOverlay();
  if (targetVer) {
    showToast(t().toastUpgradeStarted(targetVer), 'info', 3000);
  }
  try {
    const status = await callAction<UpgradeStatus>('perform_upgrade', {});
    handleUpgradeStatusUpdate(status);
  } catch (err) {
    stopUpgradePolling();
    state.upgradePhase = 'idle';
    renderTopbarSafe();
    if (state.settingsOpen) renderOverlay();
    showToast(t().toastUpgradeFailed(err instanceof Error ? err.message : String(err)), 'err', 4500);
  }
}

function renderAll(): void {
  syncCompactClass();
  renderTopbar();
  renderTreePane();
  renderViewerPane();
  renderStatusbar();
  renderOverlay();
}

function renderUpgradePill(): string {
  const msg = t();
  const ver = state.upgradeTargetVersion || state.updateInfo?.latestVersion || '';
  if (state.upgradePhase === 'downloading' || state.upgradePhase === 'installing') {
    const label = state.upgradePhase === 'installing' ? msg.upgradingInstallBtn : msg.upgradingBtn;
    return `<button class="upgrade-pill is-busy" disabled data-tip="${escapeHtml(msg.tipUpgradingPill(ver))}"><span class="upgrade-spinner" aria-hidden="true"></span><span>${escapeHtml(label)}</span></button>`;
  }
  const info = state.updateInfo;
  if (info?.status === 'update_available') {
    return `<button class="upgrade-pill" data-action="upgrade-now" data-tip="${escapeHtml(msg.tipUpgradePill(info.currentVersion, info.latestVersion))}">${ICONS.updateArrow}<span>${escapeHtml(msg.upgradeBtn)}</span></button>`;
  }
  return '';
}

function renderTopbar(): void {
  const msg = t();

  const grouped = {
    projects: state.workspaces.filter((w) => w.source === 'antigravity'),
    recent: state.workspaces.filter((w) => w.source !== 'antigravity'),
  };

  const renderOpt = (w: WorkspaceItem) =>
    `<option value="${escapeHtml(w.path)}" ${w.path === state.root ? 'selected' : ''}>${escapeHtml(w.name)}${w.exists ? '' : ' (missing)'}</option>`;

  let optionsHtml = '';
  const hasCurrent = state.workspaces.some((w) => w.path === state.root);
  if (state.root && !hasCurrent) {
    const base = state.root.split('/').filter(Boolean).pop() || state.root;
    optionsHtml += `<option value="${escapeHtml(state.root)}" selected>${escapeHtml(base)}</option>`;
  }
  if (grouped.projects.length) {
    optionsHtml += `<optgroup label="${escapeHtml(msg.workspaceGroupProjects)}">${grouped.projects.map(renderOpt).join('')}</optgroup>`;
  }
  if (grouped.recent.length) {
    optionsHtml += `<optgroup label="${escapeHtml(msg.workspaceGroupRecent)}">${grouped.recent.map(renderOpt).join('')}</optgroup>`;
  }

  const gitPillHtml = state.git.isRepo
    ? `<button class="git-pill${state.git.changedCount > 0 ? ' has-changes' : ''}${state.branchOpen ? ' active' : ''}" data-action="toggle-branches" data-tip="${escapeHtml(msg.tipGitPill(state.git.branch, state.git.changedCount, state.git.repoRoot))}">
        ${ICONS.gitBranch}
        <span class="git-pill-name">${escapeHtml(state.git.branch)}</span>
        ${state.git.changedCount > 0 ? `<span class="git-count">${state.git.changedCount}</span>` : ''}
        ${ICONS.chevronDown}
      </button>`
    : state.bootstrapped && !state.loadingRoot
      ? `<span class="git-pill not-git" data-tip="${escapeHtml(msg.tipNotGitBadge)}">
          ${ICONS.folderPlain}
          <span>${escapeHtml(msg.notGitBadge)}</span>
        </span>`
      : '';

  const upgradePillHtml = renderUpgradePill();

  elTopbar.innerHTML = `
    <div class="ws-picker">
      <select class="ws-select" id="ws-select" data-tip="${escapeHtml(msg.tipSwitchWorkspace)}">
        ${optionsHtml}
      </select>
      <div class="path-input-wrap">
        <input class="path-input" id="path-input" type="text" value="${escapeHtml(state.root)}" placeholder="${escapeHtml(msg.openPathPlaceholder)}" data-tip="${escapeHtml(msg.tipPathInput)}" spellcheck="false" />
        <button class="icon-btn" data-action="parent-dir" data-tip="${escapeHtml(msg.tipParentDir)}">${ICONS.up}</button>
      </div>
    </div>
    ${gitPillHtml}
    ${upgradePillHtml}
    <button class="icon-btn${state.settingsOpen ? ' active' : ''}" data-action="toggle-settings" data-tip="${escapeHtml(msg.tipSettings)}">${ICONS.sliders}</button>
  `;
}

function renderInlineCreateRow(op: Extract<InlineOp, { kind: 'create_file' | 'create_dir' }>): string {
  const msg = t();
  const guides = Array.from({ length: op.depth }, () => '<span class="indent-guide"></span>').join('');
  const icon =
    op.kind === 'create_dir'
      ? `<span class="folder-svg-wrap fd-default fs-${state.prefs.folderStyle}">${getFolderBaseSvg(false, state.prefs.folderStyle)}</span>`
      : fileIconHtml('file', '', 'file');
  const ph = op.kind === 'create_dir' ? msg.newFolderPlaceholder : msg.newFilePlaceholder;
  return `
    <div class="inline-input-row" data-inline-op="${op.kind}">
      <span class="indent-guides">${guides}</span>
      <span class="chev-slot"></span>
      <span class="row-icon">${icon}</span>
      <input class="inline-input" type="text" value="" placeholder="${escapeHtml(ph)}" spellcheck="false" />
    </div>
  `;
}

function renderTreeRow(row: VisibleRow): string {
  const { entry, depth } = row;
  const msg = t();
  const op = state.inlineOp;

  if (op?.kind === 'rename' && op.entry.relPath === entry.relPath) {
    const guides = Array.from({ length: depth }, () => '<span class="indent-guide"></span>').join('');
    return `
      <div class="inline-input-row" data-inline-op="rename">
        <span class="indent-guides">${guides}</span>
        <span class="chev-slot"></span>
        ${fileIconHtml(entry.name, entry.ext, entry.kind, state.expanded.has(entry.relPath), entry.linkTargetKind, state.prefs.folderStyle)}
        <input class="inline-input" type="text" value="${escapeHtml(entry.name)}" spellcheck="false" />
      </div>
    `;
  }

  const isFolder = isDirEntry(entry);
  const isExpanded = isFolder && state.expanded.has(entry.relPath);
  const isSelected = state.selectedPath === entry.relPath;
  const guides = Array.from({ length: depth }, () => '<span class="indent-guide"></span>').join('');

  const classes = ['tree-row'];
  if (isSelected) classes.push('selected');
  if (entry.hidden) classes.push('is-hidden');
  if (entry.ignored && state.prefs.ignoreMode === 'dim') {
    classes.push('is-ignored');
    if (state.prefs.ignoreItalic) classes.push('ignored-italic');
    if (state.prefs.ignoreBlur) classes.push('ignored-blur');
  }
  if (state.prefs.showGitStatus && entry.gitStatus) {
    classes.push(`git-name-${entry.gitStatus.kind}`);
  }

  const chevHtml = isFolder
    ? `<span class="chev-slot" data-tip="${escapeHtml(isExpanded ? msg.tipChevCollapse : msg.tipChevExpand)}">${state.loadingDirs.has(entry.relPath) ? '·' : isExpanded ? ICONS.chevronDown : ICONS.chevronRight}</span>`
    : '<span class="chev-slot"></span>';

  let gitDecor = '';
  if (state.prefs.showGitStatus) {
    if (entry.gitStatus) {
      gitDecor = `<span class="git-badge gs-${entry.gitStatus.kind}" data-tip="${escapeHtml(msg.tipGitStatus(entry.gitStatus.code, entry.gitStatus.kind))}">${escapeHtml(entry.gitStatus.code)}</span>`;
    } else if (isFolder && entry.gitDirStatus) {
      gitDecor = `<span class="git-dir-dot gs-${entry.gitDirStatus}" data-tip="${escapeHtml(msg.tipGitDirStatus(entry.gitDirStatus))}"></span>`;
    }
  }
  const ignoredTag =
    entry.ignored && state.prefs.ignoreMode === 'normal'
      ? `<span class="pill pill-ignored" data-tip="${escapeHtml(msg.tipIgnoredEntry)}">${escapeHtml(msg.ignoredBadge)}</span>`
      : '';

  const titleParts = [entry.relPath];
  if (entry.ignored) titleParts.push(`[${msg.ignoredBadge}]`);
  if (entry.linkTarget) titleParts.push(`→ ${entry.linkTarget}`);
  if (entry.kind === 'file') titleParts.push(formatBytes(entry.size));

  const symTip = entry.kind === 'symlink' ? msg.tipSymlink(entry.linkTarget) : undefined;

  const rowPrimaryBtn = isFolder
    ? `<button class="row-mini-btn" data-row-act="new-file" data-tip="${escapeHtml(msg.tipRowNewFile)}">${ICONS.newFile}</button>`
    : `<button class="row-mini-btn" data-row-act="attach-chat" data-tip="${escapeHtml(msg.tipAttachToChat)}">${ICONS.chatAttach}</button>`;

  const sizeHint =
    !isFolder && entry.kind === 'file'
      ? `<span class="row-size" data-tip="${escapeHtml(msg.tipFileSize(formatBytes(entry.size)))}">${formatCompactSize(entry.size)}</span>`
      : '';

  return `
    <div class="${classes.join(' ')}" draggable="true" data-rel="${escapeHtml(entry.relPath)}" data-abs="${escapeHtml(entry.absPath)}" data-kind="${entry.kind}" data-isdir="${isFolder ? '1' : '0'}" data-tip="${escapeHtml(titleParts.join(' · '))}">
      <span class="indent-guides">${guides}</span>
      <div class="row-inner">
        ${chevHtml}
        ${fileIconHtml(entry.name, entry.ext, entry.kind, isExpanded, entry.linkTargetKind, state.prefs.folderStyle, symTip)}
        <span class="row-name">${escapeHtml(entry.name)}</span>
        ${ignoredTag}
        ${sizeHint}
        ${gitDecor}
      </div>
      <div class="row-hover-actions">
        ${rowPrimaryBtn}
        <button class="row-mini-btn" data-row-act="rename" data-tip="${escapeHtml(msg.tipRename)}">${ICONS.rename}</button>
        <button class="row-mini-btn danger" data-row-act="delete" data-tip="${escapeHtml(msg.tipDelete)}">${ICONS.trash}</button>
      </div>
    </div>
  `;
}

function renderTreePane(): void {
  const msg = t();
  const prevScroll = elTreePane.querySelector<HTMLDivElement>('.tree-scroll')?.scrollTop ?? 0;
  const activeEl = document.activeElement;
  const wasFilterFocused = activeEl?.id === 'tree-filter-input';
  const wasSearchFocused = activeEl?.id === 'global-search-input';
  const wasTreeFocused = activeEl?.classList.contains('tree-scroll') ?? false;
  const selStart = activeEl instanceof HTMLInputElement ? activeEl.selectionStart : null;

  const headerHtml = `
    <div class="tree-header">
      <div class="pane-tabs">
        <button class="pane-tab${state.paneTab === 'files' ? ' active' : ''}" data-tab="files" data-tip="${escapeHtml(msg.tipTabFiles)}">${escapeHtml(msg.tabFiles)}</button>
        ${
          state.git.isRepo
            ? `<button class="pane-tab${state.paneTab === 'changes' ? ' active' : ''}" data-tab="changes" data-tip="${escapeHtml(msg.tipTabChanges(state.git.changedCount))}">
                ${escapeHtml(msg.tabChanges)}
                ${state.git.changedCount > 0 ? `<span class="tab-badge">${state.git.changedCount}</span>` : ''}
              </button>`
            : ''
        }
        <button class="pane-tab${state.paneTab === 'search' ? ' active' : ''}" data-tab="search" data-tip="${escapeHtml(msg.tipTabSearch)}">${escapeHtml(msg.tabSearch)}</button>
      </div>
      <div class="tree-actions">
        <button class="icon-btn" data-action="new-file" data-tip="${escapeHtml(msg.tipNewFile)}">${ICONS.newFile}</button>
        <button class="icon-btn" data-action="new-folder" data-tip="${escapeHtml(msg.tipNewFolder)}">${ICONS.newFolder}</button>
        <button class="icon-btn" data-action="collapse-all" data-tip="${escapeHtml(msg.tipCollapseAll)}">${ICONS.collapseAll}</button>
        <button class="icon-btn" data-action="refresh" data-tip="${escapeHtml(msg.tipRefresh)}">${ICONS.refresh}</button>
      </div>
    </div>
  `;

  let bodyHtml = '';

  if (state.paneTab === 'files') {
    const rows = computeVisibleRows();
    const rootListing = state.dirCache.get('');
    const chunks: string[] = [];

    if (state.inlineOp && state.inlineOp.kind !== 'rename' && state.inlineOp.parentRel === '') {
      chunks.push(renderInlineCreateRow(state.inlineOp));
    }

    for (const row of rows) {
      chunks.push(renderTreeRow(row));
      if (
        state.inlineOp &&
        state.inlineOp.kind !== 'rename' &&
        isDirEntry(row.entry) &&
        state.inlineOp.parentRel === row.entry.relPath
      ) {
        chunks.push(renderInlineCreateRow(state.inlineOp));
      }
      if (isDirEntry(row.entry) && state.expanded.has(row.entry.relPath)) {
        const sub = state.dirCache.get(row.entry.relPath);
        if (sub && sub.entries.length === 0 && !state.loadingDirs.has(row.entry.relPath)) {
          const guides = Array.from({ length: row.depth + 1 }, () => '<span class="indent-guide"></span>').join('');
          chunks.push(
            `<div class="tree-row is-hidden" style="cursor:default"><span class="indent-guides">${guides}</span><span class="chev-slot"></span><span class="row-sub" style="font-style:italic">${escapeHtml(msg.emptyDir)}</span></div>`,
          );
        } else if (sub?.truncated) {
          chunks.push(
            `<button class="load-more-row" data-load-more="${escapeHtml(row.entry.relPath)}" data-next-limit="${sub.entries.length + 600}">${escapeHtml(msg.loadMoreEntries(sub.entries.length, sub.totalCount))}</button>`,
          );
        }
      }
    }

    if (rootListing?.truncated) {
      chunks.push(
        `<button class="load-more-row" data-load-more="" data-next-limit="${rootListing.entries.length + 600}">${escapeHtml(msg.loadMoreEntries(rootListing.entries.length, rootListing.totalCount))}</button>`,
      );
    }

    const listContent = state.loadingRoot
      ? `<div class="empty-state">${escapeHtml(msg.loading)}</div>`
      : state.bootError && !state.bootstrapped
        ? `<div class="empty-state"><div>${escapeHtml(state.bootError)}</div><button class="btn btn-primary btn-xs" data-action="retry-boot" style="margin-top:8px">${escapeHtml(msg.refresh)}</button></div>`
        : chunks.length > 0
          ? chunks.join('')
          : `<div class="empty-state">${escapeHtml(state.treeFilter ? msg.noMatches : msg.emptyDir)}</div>`;

    bodyHtml = `
      <div class="filter-bar">
        <div class="filter-input-box">
          ${ICONS.search}
          <input class="filter-input" id="tree-filter-input" type="text" value="${escapeHtml(state.treeFilter)}" placeholder="${escapeHtml(msg.filterTreePlaceholder)}" spellcheck="false" />
          ${state.treeFilter ? `<button class="row-mini-btn" data-action="clear-filter" data-tip="${escapeHtml(msg.tipClearFilter)}">${ICONS.close}</button>` : ''}
        </div>
      </div>
      <div class="tree-scroll" tabindex="0">${listContent}</div>
    `;
  } else if (state.paneTab === 'changes') {
    let listContent = '';
    if (!state.git.isRepo) {
      listContent = `<div class="empty-state">${escapeHtml(msg.noGitRepo)}</div>`;
    } else if (state.loadingChanges) {
      listContent = `<div class="empty-state">${escapeHtml(msg.loading)}</div>`;
    } else if (state.changedFiles.length === 0) {
      listContent = `<div class="empty-state">${escapeHtml(msg.noGitChanges)}</div>`;
    } else {
      listContent = state.changedFiles
        .map((f) => {
          const ext = f.name.includes('.') ? f.name.slice(f.name.lastIndexOf('.')).toLowerCase() : '';
          const selected = state.openFile?.relPath === f.relPath;
          return `
            <div class="flat-item${selected ? ' selected' : ''}" data-open-rel="${escapeHtml(f.relPath)}">
              <div class="flat-head">
                ${fileIconHtml(f.name, ext, 'file')}
                <span class="flat-name gs-${f.status.kind}">${escapeHtml(f.name)}</span>
                <span class="flat-dir">${escapeHtml(f.dir)}</span>
                <span class="git-badge gs-${f.status.kind}" data-tip="${escapeHtml(msg.tipGitStatus(f.status.code, f.status.kind))}">${escapeHtml(f.status.code)}</span>
              </div>
            </div>
          `;
        })
        .join('');
    }
    bodyHtml = `<div class="tree-scroll">${listContent}</div>`;
  } else {
    let resultsHtml = '';
    if (!state.searchQuery.trim()) {
      resultsHtml = `<div class="empty-state">${escapeHtml(msg.searchPromptHint)}</div>`;
    } else if (state.searchLoading) {
      resultsHtml = `<div class="empty-state">${escapeHtml(msg.searching)}</div>`;
    } else if (state.searchMode === 'files') {
      if (state.searchFileMatches.length === 0) {
        resultsHtml = `<div class="empty-state">${escapeHtml(msg.noMatches)}</div>`;
      } else {
        const countBar = `<div style="padding:2px 8px 6px;font-size:11px;color:var(--txt-3)">${escapeHtml(msg.searchCount(state.searchFileMatches.length, state.searchTruncated))}</div>`;
        resultsHtml =
          countBar +
          state.searchFileMatches
            .map((m) => {
              const ext = m.name.includes('.') ? m.name.slice(m.name.lastIndexOf('.')).toLowerCase() : '';
              const ignCls =
                m.ignored && state.prefs.ignoreMode === 'dim'
                  ? ` is-ignored${state.prefs.ignoreItalic ? ' ignored-italic' : ''}`
                  : '';
              return `
                <div class="flat-item${ignCls}${state.openFile?.relPath === m.relPath ? ' selected' : ''}" data-open-rel="${escapeHtml(m.relPath)}">
                  <div class="flat-head">
                    ${fileIconHtml(m.name, ext, 'file')}
                    <span class="flat-name">${escapeHtml(m.name)}</span>
                    <span class="flat-dir">${escapeHtml(m.dir)}</span>
                    ${m.gitStatus ? `<span class="git-badge gs-${m.gitStatus.kind}" data-tip="${escapeHtml(msg.tipGitStatus(m.gitStatus.code, m.gitStatus.kind))}">${escapeHtml(m.gitStatus.code)}</span>` : ''}
                  </div>
                </div>
              `;
            })
            .join('');
      }
    } else {
      if (state.searchContentMatches.length === 0) {
        resultsHtml = `<div class="empty-state">${escapeHtml(msg.noMatches)}</div>`;
      } else {
        const countBar = `<div style="padding:2px 8px 6px;font-size:11px;color:var(--txt-3)">${escapeHtml(msg.searchCount(state.searchContentMatches.length, state.searchTruncated))}</div>`;
        resultsHtml =
          countBar +
          state.searchContentMatches
            .map((m) => {
              const ext = m.name.includes('.') ? m.name.slice(m.name.lastIndexOf('.')).toLowerCase() : '';
              const ignCls =
                m.ignored && state.prefs.ignoreMode === 'dim'
                  ? ` is-ignored${state.prefs.ignoreItalic ? ' ignored-italic' : ''}`
                  : '';
              return `
                <div class="flat-item${ignCls}" data-open-rel="${escapeHtml(m.relPath)}" data-open-line="${m.line}">
                  <div class="flat-head">
                    ${fileIconHtml(m.name, ext, 'file')}
                    <span class="flat-name">${escapeHtml(m.name)}</span>
                    <span class="flat-dir">:${m.line} · ${escapeHtml(m.relPath)}</span>
                  </div>
                  <div class="flat-preview">${escapeHtml(m.preview.trim())}</div>
                </div>
              `;
            })
            .join('');
      }
    }

    bodyHtml = `
      <div class="search-controls">
        <div class="filter-input-box">
          ${ICONS.search}
          <input class="filter-input" id="global-search-input" type="text" value="${escapeHtml(state.searchQuery)}" placeholder="${escapeHtml(state.searchMode === 'files' ? msg.searchFilesPlaceholder : msg.searchContentPlaceholder)}" spellcheck="false" />
          ${state.searchQuery ? `<button class="row-mini-btn" data-action="clear-search" data-tip="${escapeHtml(msg.tipClearSearch)}">${ICONS.close}</button>` : ''}
        </div>
        <div class="search-opts">
          <button class="chip-toggle${state.searchMode === 'files' ? ' active' : ''}" data-search-mode="files" data-tip="${escapeHtml(msg.tipSearchModeFiles)}">${escapeHtml(msg.searchModeFiles)}</button>
          <button class="chip-toggle${state.searchMode === 'content' ? ' active' : ''}" data-search-mode="content" data-tip="${escapeHtml(msg.tipSearchModeContent)}">${escapeHtml(msg.searchModeContent)}</button>
          <button class="chip-toggle${state.searchIncludeIgnored ? ' active' : ''}" data-search-toggle="ignored" data-tip="${escapeHtml(msg.tipIncludeIgnored)}">${escapeHtml(msg.includeIgnored)}</button>
          ${state.searchMode === 'content' ? `<button class="chip-toggle${state.searchCaseSensitive ? ' active' : ''}" data-search-toggle="case" data-tip="${escapeHtml(msg.tipCaseSensitive)}">${escapeHtml(msg.caseSensitive)}</button>` : ''}
        </div>
      </div>
      <div class="tree-scroll">${resultsHtml}</div>
    `;
  }

  elTreePane.innerHTML = headerHtml + bodyHtml;

  const newScroll = elTreePane.querySelector<HTMLDivElement>('.tree-scroll');
  if (newScroll) newScroll.scrollTop = prevScroll;

  if (wasFilterFocused) {
    const inp = elTreePane.querySelector<HTMLInputElement>('#tree-filter-input');
    if (inp) {
      inp.focus();
      if (selStart !== null) inp.setSelectionRange(selStart, selStart);
    }
  } else if (wasSearchFocused) {
    const inp = elTreePane.querySelector<HTMLInputElement>('#global-search-input');
    if (inp) {
      inp.focus();
      if (selStart !== null) inp.setSelectionRange(selStart, selStart);
    }
  } else if (wasTreeFocused && newScroll && !state.inlineOp) {
    newScroll.focus({ preventScroll: true });
    const selRow = newScroll.querySelector<HTMLElement>('.tree-row.selected');
    selRow?.scrollIntoView({ block: 'nearest' });
  }
}

function renderTabsBar(): string {
  if (state.openTabs.length === 0) return '';
  const msg = t();
  const nameCount = new Map<string, number>();
  for (const tab of state.openTabs) {
    nameCount.set(tab.name, (nameCount.get(tab.name) ?? 0) + 1);
  }
  const items = state.openTabs
    .map((tab) => {
      const isActive = tab.absPath === state.activeTabPath;
      const showDir = (nameCount.get(tab.name) ?? 0) > 1;
      const dirHint = showDir ? parentOf(tab.relPath) : '';
      const cls = ['editor-tab'];
      if (isActive) cls.push('active');
      if (tab.preview) cls.push('preview');
      if (tab.dirty) cls.push('dirty');
      if (tab.file.ignored) cls.push('is-ignored');
      return `
        <div class="${cls.join(' ')}" draggable="true" data-tab-abs="${escapeHtml(tab.absPath)}" data-tab-rel="${escapeHtml(tab.relPath)}" data-tip="${escapeHtml(msg.tipTabItem(tab.relPath, tab.dirty, tab.preview))}">
          ${fileIconHtml(tab.name, tab.ext, 'file')}
          <span class="tab-name">${escapeHtml(tab.name)}</span>
          ${dirHint ? `<span class="tab-dir">${escapeHtml(dirHint)}</span>` : ''}
          <span class="tab-close-slot">
            <span class="tab-dirty-dot"></span>
            <button class="tab-close" data-tab-close="${escapeHtml(tab.absPath)}" data-tip="${escapeHtml(msg.tipCloseTab)}">${ICONS.close}</button>
          </span>
        </div>
      `;
    })
    .join('');
  return `<div class="tabs-bar" id="tabs-bar">${items}</div>`;
}

let lastRenderedViewerKey = '';

function renderViewerPane(): void {
  hideSelectionFloat();
  const msg = t();
  const file = state.openFile;
  const tabsHtml = renderTabsBar();

  // Capture current scroll & editor cursor/focus before re-rendering the same file+mode.
  const nextKey = file ? `${file.absPath}\0${state.viewerMode}` : '';
  const sameView = Boolean(nextKey && nextKey === lastRenderedViewerKey);
  let savedEditorState: {
    scrollTop: number;
    scrollLeft: number;
    selStart: number;
    selEnd: number;
    focused: boolean;
  } | null = null;
  let savedCodeScrollTop: number | null = null;
  let savedFindFocus: { id: 'find-query-input' | 'find-replace-input'; selStart: number; selEnd: number } | null = null;
  if (sameView) {
    const ae = document.activeElement;
    if (findState.open && ae instanceof HTMLInputElement && (ae.id === 'find-query-input' || ae.id === 'find-replace-input')) {
      savedFindFocus = {
        id: ae.id,
        selStart: ae.selectionStart ?? ae.value.length,
        selEnd: ae.selectionEnd ?? ae.value.length,
      };
    }
    const prevTa = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
    if (prevTa) {
      savedEditorState = {
        scrollTop: prevTa.scrollTop,
        scrollLeft: prevTa.scrollLeft,
        selStart: prevTa.selectionStart,
        selEnd: prevTa.selectionEnd,
        focused: document.activeElement === prevTa,
      };
    } else {
      const prevCode = elViewerPane.querySelector<HTMLElement>('.code-view, .viewer-body, .csv-preview-wrap');
      if (prevCode) savedCodeScrollTop = prevCode.scrollTop;
    }
  }

  if (state.loadingFile) {
    lastRenderedViewerKey = '';
    elViewerPane.innerHTML = `${tabsHtml}<div class="empty-state">${escapeHtml(msg.loading)}</div>`;
    return;
  }

  if (!file) {
    lastRenderedViewerKey = '';
    findState.open = false;
    elViewerPane.innerHTML = `
      ${tabsHtml}
      <div class="empty-state">
        <div class="empty-icon">${ICONS.folderOpen}</div>
        <div class="empty-title">${escapeHtml(msg.selectFileHint)}</div>
        <div class="kbd-hints">
          <span><kbd>${escapeHtml(SHORTCUTS.globalSearch)}</kbd> ${escapeHtml(msg.tabSearch)}</span>
          <span><kbd>${escapeHtml(SHORTCUTS.find)}</kbd> ${escapeHtml(msg.findInFilePlaceholder.replace(/…$/, ''))}</span>
          <span><kbd>${escapeHtml(SHORTCUTS.save)}</kbd> ${escapeHtml(msg.saveBtn)}</span>
          <span><kbd>F2</kbd> ${escapeHtml(msg.rename)}</span>
        </div>
      </div>
    `;
    return;
  }

  const dirPart = parentOf(file.relPath);
  const dirSegments = dirPart ? dirPart.split('/').filter(Boolean) : [];
  const rootName = state.root.split('/').filter(Boolean).pop() || '/';
  const isMarkdown = file.ext === '.md' || file.ext === '.mdx';
  const isCsv = file.ext === '.csv' || file.ext === '.tsv';
  const isSvg = file.fileKind === 'image' && file.ext === '.svg' && isFileEditable(file);
  const canEdit = isFileEditable(file);
  const useHighlightOverlay = state.editDraft.split('\n').length <= 3500;

  const ignoreTitle = file.ignoreRule
    ? msg.ignoredRuleTooltip(file.ignoreRule.source, file.ignoreRule.line, file.ignoreRule.pattern)
    : msg.tipIgnoredEntry;

  const badgesHtml = [
    file.ignored ? `<span class="pill pill-ignored" data-tip="${escapeHtml(ignoreTitle)}">${escapeHtml(msg.ignoredBadge)}</span>` : '',
    file.gitStatus ? `<span class="git-badge gs-${file.gitStatus.kind}" data-tip="${escapeHtml(msg.tipGitStatus(file.gitStatus.code, file.gitStatus.kind))}">${escapeHtml(file.gitStatus.code)}</span>` : '',
    file.readonly ? `<span class="pill pill-readonly" data-tip="${escapeHtml(msg.tipReadonlyBadge)}">${escapeHtml(msg.readonlyBadge)}</span>` : '',
  ].join('');

  // Only render format-specific switches (Markdown Preview, CSV Table, SVG Source, Git Diff);
  // all writable text files are always directly editable with no read-only toggle.
  const segItems: string[] = [];
  if (isSvg) {
    segItems.push(
      `<button class="mode-seg-btn${state.viewerMode !== 'edit' ? ' active' : ''}" data-vact="svg-preview" data-tip="${escapeHtml(msg.tipSvgPreviewBtn)}">${ICONS.eye} ${escapeHtml(msg.previewMdBtn)}</button>`,
      `<button class="mode-seg-btn${state.viewerMode === 'edit' ? ' active' : ''}" data-vact="svg-source" data-tip="${escapeHtml(msg.tipSourceBtn)}">${ICONS.code} ${escapeHtml(msg.sourceBtn)}</button>`,
    );
  } else {
    if (isMarkdown && file.fileKind === 'text') {
      segItems.push(
        `<button class="mode-seg-btn${state.viewerMode === 'edit' || state.viewerMode === 'code' ? ' active' : ''}" data-vact="show-source" data-tip="${escapeHtml(msg.tipSourceBtn)}">${ICONS.code} ${escapeHtml(msg.sourceBtn)}</button>`,
        `<button class="mode-seg-btn${state.viewerMode === 'preview' ? ' active' : ''}" data-vact="toggle-md-preview" data-tip="${escapeHtml(msg.tipPreviewMdBtn)}">${ICONS.eye} ${escapeHtml(msg.previewMdBtn)}</button>`,
      );
    } else if (isCsv && file.fileKind === 'text') {
      segItems.push(
        `<button class="mode-seg-btn${state.viewerMode === 'edit' || state.viewerMode === 'code' ? ' active' : ''}" data-vact="show-source" data-tip="${escapeHtml(msg.tipSourceBtn)}">${ICONS.code} ${escapeHtml(msg.sourceBtn)}</button>`,
        `<button class="mode-seg-btn${state.viewerMode === 'table' ? ' active' : ''}" data-vact="toggle-table-preview" data-tip="${escapeHtml(msg.tipTablePreviewBtn)}">${ICONS.table} ${escapeHtml(msg.tablePreviewBtn)}</button>`,
      );
    }
    if (state.git.isRepo && file.fileKind === 'text') {
      segItems.push(
        `<button class="mode-seg-btn${state.viewerMode === 'diff' ? ' active' : ''}" data-vact="toggle-diff" data-tip="${escapeHtml(msg.tipDiffBtn)}">${ICONS.diff} ${escapeHtml(msg.diffBtn)}</button>`,
      );
    }
  }

  const modeButtons: string[] = [];
  if (canEdit && state.dirty) {
    modeButtons.push(
      `<button class="btn btn-primary btn-xs" data-vact="save" data-tip="${escapeHtml(msg.tipSaveBtn)}" ${state.saving ? 'disabled' : ''}>${ICONS.save} ${escapeHtml(state.saving ? msg.savingBtn : msg.saveBtn)}</button>`,
      `<button class="btn btn-xs" data-vact="revert" data-tip="${escapeHtml(msg.tipRevertBtn)}">${ICONS.undo} ${escapeHtml(msg.revertBtn)}</button>`,
    );
  }
  if (segItems.length > 0) {
    modeButtons.push(`<div class="mode-seg">${segItems.join('')}</div>`);
  }

  const searchable = canSearchActiveFile();
  const toolButtons = `
    ${modeButtons.length > 0 ? '<span class="toolbar-sep"></span>' : ''}
    ${searchable ? `<button class="icon-btn${findState.open ? ' active' : ''}" data-vact="find-in-file" data-tip="${escapeHtml(msg.tipFindInFile(SHORTCUTS.find))}">${ICONS.search}</button>` : ''}
    <button class="icon-btn" data-vact="attach-chat" data-tip="${escapeHtml(msg.tipAttachToChat)}">${ICONS.chatAttach}</button>
    <button class="icon-btn" data-vact="copy-ref" data-tip="${escapeHtml(msg.tipCopyAtPath)}">${ICONS.atSign}</button>
    ${state.canOpenNative ? `<button class="icon-btn" data-vact="open-native" data-tip="${escapeHtml(msg.tipOpenNative)}">${ICONS.external}</button>` : ''}
  `;

  let noticeHtml = '';
  if (file.truncated) {
    noticeHtml = `
      <div class="notice-bar">
        <span>${escapeHtml(msg.truncatedBanner(formatBytes(file.loadedBytes ?? 0), formatBytes(file.size)))}</span>
        ${file.size <= 2 * 1024 * 1024 ? `<button class="btn btn-xs" data-vact="load-full">${escapeHtml(msg.loadFullFile)}</button>` : ''}
      </div>
    `;
  } else if (file.ignored && file.ignoreRule) {
    noticeHtml = `
      <div class="notice-bar info">
        <span>${escapeHtml(ignoreTitle)}</span>
      </div>
    `;
  }

  let bodyHtml = '';
  if (file.fileKind === 'binary') {
    bodyHtml = `
      <div class="empty-state">
        <div class="binary-card">
          ${fileIconHtml(file.name, file.ext, 'file')}
          <div class="empty-title">${escapeHtml(file.name)}</div>
          <div class="empty-sub">${escapeHtml(msg.binaryFileNotice)} (${formatBytes(file.size)})</div>
          <div class="binary-actions">
            ${state.canOpenNative ? `<button class="btn btn-primary" data-vact="open-native">${ICONS.external} ${escapeHtml(msg.openNativeTab)}</button>` : ''}
          </div>
        </div>
      </div>
    `;
  } else if (file.fileKind === 'image' && state.viewerMode !== 'edit') {
    const bgCls = state.imageBackdrop === 'light' ? ' bg-light' : state.imageBackdrop === 'dark' ? ' bg-dark' : '';
    bodyHtml = `
      <div class="image-preview-wrap">
        <div class="image-controls">
          <div class="mode-seg">
            <button class="mode-seg-btn${state.imageBackdrop === 'checker' ? ' active' : ''}" data-img-bg="checker" data-tip="${escapeHtml(msg.tipImgBackdrop('checker'))}">${escapeHtml(msg.imgBackdropChecker)}</button>
            <button class="mode-seg-btn${state.imageBackdrop === 'light' ? ' active' : ''}" data-img-bg="light" data-tip="${escapeHtml(msg.tipImgBackdrop('light'))}">${escapeHtml(msg.imgBackdropLight)}</button>
            <button class="mode-seg-btn${state.imageBackdrop === 'dark' ? ' active' : ''}" data-img-bg="dark" data-tip="${escapeHtml(msg.tipImgBackdrop('dark'))}">${escapeHtml(msg.imgBackdropDark)}</button>
          </div>
          <span class="image-meta" id="img-dim-meta">${escapeHtml(file.mimeType || '')} · ${formatBytes(file.size)}</span>
        </div>
        <div class="image-frame${bgCls}"><img id="preview-img" src="${escapeHtml(file.dataUri || '')}" alt="${escapeHtml(file.name)}" /></div>
      </div>
    `;
  } else if (state.viewerMode === 'preview' && isMarkdown) {
    bodyHtml = state.loadingPreview
      ? `<div class="empty-state">${escapeHtml(msg.loading)}</div>`
      : `<div class="viewer-body">${state.previewHtml ?? ''}</div>`;
  } else if (state.viewerMode === 'table' && isCsv) {
    bodyHtml = state.loadingPreview
      ? `<div class="empty-state">${escapeHtml(msg.loading)}</div>`
      : state.previewHtml ?? '';
  } else if (state.viewerMode === 'diff') {
    if (state.loadingDiff) {
      bodyHtml = `<div class="empty-state">${escapeHtml(msg.loading)}</div>`;
    } else if (!state.diffData?.hasDiff) {
      bodyHtml = `<div class="empty-state">${escapeHtml(msg.noDiffNotice)}</div>`;
    } else {
      bodyHtml = `<div class="code-view">${state.diffData.diffHtml || `<pre>${escapeHtml(state.diffData.diff)}</pre>`}</div>`;
    }
  } else if (canEdit) {
    const highlightHtml = useHighlightOverlay
      ? renderEditorHighlightHtml(state.editDraft, file.ext, file.name, state.highlightLine)
      : '';
    bodyHtml = `
      <div class="editor-shell">
        <div class="editor-stage">
          ${useHighlightOverlay ? `<pre class="editor-highlight" id="editor-highlight" aria-hidden="true">${highlightHtml}</pre>` : ''}
          <textarea class="editor-textarea${useHighlightOverlay ? '' : ' plain-fallback'}" id="editor-textarea" spellcheck="false" autocomplete="off" autocapitalize="off">${escapeHtml(state.editDraft)}</textarea>
        </div>
      </div>
    `;
  } else {
    bodyHtml = `<div class="code-view">${renderHighlightedCode(file.content ?? '', file.ext, file.name, state.highlightLine)}</div>`;
  }

  // Clickable parent path breadcrumbs; filename is draggable into Gemini chat.
  const crumbParts: string[] = [
    `<button class="crumb-btn" data-crumb-dir="" data-tip="${escapeHtml(msg.tipCrumbDir(state.root))}">${escapeHtml(rootName)}</button>`,
  ];
  let accDir = '';
  for (const seg of dirSegments) {
    accDir = accDir ? `${accDir}/${seg}` : seg;
    crumbParts.push(
      `<span class="crumb-sep">/</span><button class="crumb-btn" data-crumb-dir="${escapeHtml(accDir)}" data-tip="${escapeHtml(msg.tipCrumbDir(accDir))}">${escapeHtml(seg)}</button>`,
    );
  }
  crumbParts.push(
    `<span class="crumb-sep">/</span><span class="crumb-file${file.ignored ? ' is-ignored' : ''}" draggable="true" data-drag-abs="${escapeHtml(file.absPath)}" data-drag-rel="${escapeHtml(file.relPath)}" data-tip="${escapeHtml(msg.tipCrumbFile(file.absPath))}">${escapeHtml(file.name)}</span>`,
  );

  elViewerPane.innerHTML = `
    ${tabsHtml}
    <div class="viewer-header">
      <div class="viewer-title-group">
        <button class="icon-btn back-btn" data-vact="back-tree" data-tip="${escapeHtml(msg.tipBackToTree)}">${ICONS.back}</button>
        <div class="breadcrumb">
          ${crumbParts.join('')}
        </div>
        ${badgesHtml}
      </div>
      <div class="viewer-toolbar">
        ${modeButtons.join('')}
        ${toolButtons}
      </div>
    </div>
    ${noticeHtml}
    <div class="viewer-content-wrap">
      ${bodyHtml}
      <div class="find-widget" id="find-widget"${findState.open && searchable ? '' : ' hidden'}></div>
    </div>
  `;

  lastRenderedViewerKey = nextKey;

  const previewImg = elViewerPane.querySelector<HTMLImageElement>('#preview-img');
  if (previewImg) {
    const updateDims = () => {
      const dimEl = elViewerPane.querySelector<HTMLSpanElement>('#img-dim-meta');
      if (dimEl && previewImg.naturalWidth > 0) {
        dimEl.textContent = `${previewImg.naturalWidth} × ${previewImg.naturalHeight} px · ${file.mimeType || ''} · ${formatBytes(file.size)}`;
      }
    };
    if (previewImg.complete) updateDims();
    else previewImg.addEventListener('load', updateDims, { once: true });
  }

  const isEditorMounted = isActiveEditorMounted();
  if (isEditorMounted) {
    bindEditorEvents(useHighlightOverlay);
    if (savedEditorState) {
      const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
      const hl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
      if (ta) {
        ta.scrollTop = savedEditorState.scrollTop;
        ta.scrollLeft = savedEditorState.scrollLeft;
        if (hl) {
          hl.scrollTop = savedEditorState.scrollTop;
          hl.scrollLeft = savedEditorState.scrollLeft;
        }
        if (savedEditorState.focused) {
          ta.focus({ preventScroll: true });
          ta.setSelectionRange(savedEditorState.selStart, savedEditorState.selEnd);
        }
      }
    }
  } else {
    const codeEl = elViewerPane.querySelector<HTMLElement>('.code-view, .viewer-body, .csv-preview-wrap');
    if (codeEl) {
      if (savedCodeScrollTop !== null) codeEl.scrollTop = savedCodeScrollTop;
      codeEl.addEventListener('scroll', hideSelectionFloat, { passive: true });
    }
  }

  if (findState.open && searchable) {
    renderFindWidget();
    recomputeFindMatches({ keepActive: sameView, scroll: false });
    if (savedFindFocus) {
      const inp = elViewerPane.querySelector<HTMLInputElement>(`#${savedFindFocus.id}`);
      if (inp) {
        inp.focus();
        inp.setSelectionRange(savedFindFocus.selStart, savedFindFocus.selEnd);
      }
    }
  }
}

let highlightRaf: number | null = null;

function bindEditorEvents(useHighlightOverlay: boolean): void {
  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  const highlightEl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
  if (!ta) return;

  const syncScroll = () => {
    if (highlightEl) {
      highlightEl.scrollTop = ta.scrollTop;
      highlightEl.scrollLeft = ta.scrollLeft;
    }
  };

  const syncCursor = () => {
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, pos);
    const lines = before.split('\n');
    state.cursorLine = lines.length;
    state.cursorCol = lines[lines.length - 1].length + 1;
    renderStatusbar();
  };

  const updateHighlight = () => {
    if (!state.openFile) return;
    if (!useHighlightOverlay || !highlightEl) {
      if (findState.open) recomputeFindMatches({ keepActive: true, scroll: false });
      return;
    }
    const f = state.openFile;
    const renderNow = () => {
      if (findState.open) {
        recomputeFindMatches({ keepActive: true, scroll: false });
      } else {
        highlightEl.innerHTML = renderEditorHighlightHtml(state.editDraft, f.ext, f.name);
        syncScroll();
      }
    };
    if (state.editDraft.length < 40_000) {
      renderNow();
    } else {
      if (highlightRaf !== null) cancelAnimationFrame(highlightRaf);
      highlightRaf = requestAnimationFrame(() => {
        highlightRaf = null;
        renderNow();
      });
    }
  };

  ta.addEventListener('scroll', () => {
    syncScroll();
    hideSelectionFloat();
  });

  ta.addEventListener('mousedown', () => {
    hideSelectionFloat();
  });

  ta.addEventListener('blur', () => {
    hideSelectionFloat();
  });

  ta.addEventListener('input', () => {
    hideSelectionFloat();
    const prevDirty = state.dirty;
    state.editDraft = ta.value;
    state.highlightLine = undefined;
    state.dirty = state.editDraft !== (state.openFile?.content ?? '');
    const activeTab = getActiveTab();
    if (activeTab) {
      activeTab.editDraft = state.editDraft;
      activeTab.dirty = state.dirty;
      if (activeTab.preview) {
        promoteTabToKept(activeTab.absPath);
      }
    }
    updateHighlight();
    syncCursor();
    syncEditorDirtyUi(prevDirty);
  });

  ta.addEventListener('keyup', () => {
    syncCursor();
    if (ta.selectionStart !== ta.selectionEnd) {
      requestAnimationFrame(() => updateSelectionFloat());
    } else {
      hideSelectionFloat();
    }
  });
  ta.addEventListener('click', syncCursor);

  ta.addEventListener('keydown', (ev) => {
    if (ev.key === 'Tab') {
      ev.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      if (ev.shiftKey) {
        const lineStart = ta.value.lastIndexOf('\n', start - 1) + 1;
        if (ta.value.slice(lineStart, lineStart + 2) === '  ') {
          ta.value = ta.value.slice(0, lineStart) + ta.value.slice(lineStart + 2);
          ta.selectionStart = Math.max(lineStart, start - 2);
          ta.selectionEnd = Math.max(lineStart, end - 2);
          ta.dispatchEvent(new Event('input'));
        }
      } else {
        ta.value = ta.value.slice(0, start) + '  ' + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = start + 2;
        ta.dispatchEvent(new Event('input'));
      }
    } else if (matchShortcut(ev, 'find', IS_MAC)) {
      ev.preventDefault();
      ev.stopPropagation();
      openFindWidget({ replace: false });
    } else if (matchShortcut(ev, 'replace', IS_MAC)) {
      ev.preventDefault();
      ev.stopPropagation();
      openFindWidget({ replace: true });
    } else if (matchShortcut(ev, 'save', IS_MAC)) {
      ev.preventDefault();
      ev.stopPropagation();
      if (state.dirty) void saveCurrentFile();
    }
  });
}

function renderStatusbar(): void {
  const msg = t();
  const rootListing = state.dirCache.get('');
  const ignoreLabel =
    state.prefs.ignoreMode === 'dim'
      ? `${msg.ignoreModeDim}${state.prefs.ignoreItalic ? ' · Italic' : ''}${state.prefs.ignoreBlur ? ' · Blur' : ''}`
      : state.prefs.ignoreMode === 'hide'
        ? msg.ignoreModeHide
        : msg.ignoreModeNormal;

  const leftItems: string[] = [];
  if (state.git.isRepo) {
    leftItems.push(
      `<span class="status-item status-branch${state.branchOpen ? ' active' : ''}" data-status-act="toggle-branches" data-tip="${escapeHtml(msg.tipStatusBranch(state.git.branch, state.git.isDetached))}">${ICONS.gitBranch} ${escapeHtml(state.git.branch)}${state.git.isDetached ? ` (${escapeHtml(msg.branchDetachedBadge)})` : ''}</span>`,
    );
  } else if (state.bootstrapped && !state.loadingRoot) {
    leftItems.push(
      `<span class="status-item status-nongit" data-tip="${escapeHtml(msg.tipNotGitBadge)}">${escapeHtml(msg.statusNotGit)}</span>`,
    );
  }
  if (rootListing) {
    leftItems.push(`<span class="status-item" data-tip="${escapeHtml(msg.tipStatusItems)}">${escapeHtml(msg.statusItems(rootListing.totalCount))}</span>`);
  }
  if (state.git.isRepo) {
    leftItems.push(`<span class="status-item" data-tip="${escapeHtml(msg.tipStatusIgnore)}">gitignore: ${escapeHtml(ignoreLabel)}</span>`);
  }

  const rightItems: string[] = [];
  if (state.openFile) {
    const langColor = getLanguageAccentColor(state.openFile.ext, state.openFile.name);
    const langName = state.openFile.fileKind === 'image' ? (state.openFile.mimeType || 'Image') : getLanguageDisplayName(state.openFile.ext, state.openFile.name);
    rightItems.push(
      `<span class="status-item" data-tip="${escapeHtml(msg.tipStatusLang(langName))}"><span class="lang-dot" style="background:${langColor}"></span>${escapeHtml(langName)}</span>`,
    );
    if (state.viewerMode === 'edit' && isFileEditable(state.openFile)) {
      rightItems.push(`<span class="status-item" data-tip="${escapeHtml(msg.tipStatusCursor)}">${escapeHtml(msg.statusCursor(state.cursorLine, state.cursorCol))}</span>`);
    }
    if (state.openFile.lineCount !== undefined) {
      const liveLines = isFileEditable(state.openFile) ? (state.editDraft ? state.editDraft.split('\n').length : 0) : state.openFile.lineCount;
      rightItems.push(`<span class="status-item" data-tip="${escapeHtml(msg.tipStatusLines)}">${escapeHtml(msg.statusLines(liveLines))}</span>`);
    }
    if (state.openFile.eol) {
      rightItems.push(`<span class="status-item" data-tip="${escapeHtml(msg.tipStatusEol(state.openFile.eol))}">${state.openFile.eol}</span>`);
    }
    rightItems.push(`<span class="status-item" data-tip="${escapeHtml(msg.tipStatusSize)}">${formatBytes(state.openFile.size)}</span>`);
  }
  rightItems.push(
    `<span class="status-item" style="cursor:pointer" data-status-act="font-dec" data-tip="${escapeHtml(msg.tipFontDec)}">A-</span>`,
    `<span class="status-item" style="cursor:pointer" data-status-act="font-inc" data-tip="${escapeHtml(msg.tipFontInc)}">A+</span>`,
  );

  elStatusbar.innerHTML = `
    <div class="status-group">${leftItems.join('')}</div>
    <div class="status-group">${rightItems.join('')}</div>
  `;
}

function renderOverlay(): void {
  if (state.contextMenu || state.modal) hideTooltip();
  const activeEl = document.activeElement;
  const wasBranchInputFocused = activeEl?.id === 'branch-filter-input';
  const branchSelStart = activeEl instanceof HTMLInputElement ? activeEl.selectionStart : null;
  const msg = t();
  const parts: string[] = [];

  if (state.settingsOpen) {
    const p = state.prefs;
    const isDarkHost = document.documentElement.dataset.theme === 'dark';
    const opacityPct = Math.round(p.ignoreOpacity * 100);
    const folderStyles: Array<{ id: FolderStyle; label: string }> = [
      { id: 'material', label: msg.folderStyleMaterial },
      { id: 'catppuccin', label: msg.folderStyleCatppuccin },
      { id: 'symbols', label: msg.folderStyleSymbols },
      { id: 'bearded', label: msg.folderStyleBearded },
      { id: 'macos', label: msg.folderStyleMacos },
      { id: 'vscode', label: msg.folderStyleVscode },
      { id: 'outline', label: msg.folderStyleOutline },
      { id: 'minimal', label: msg.folderStyleMinimal },
    ];
    const folderThemes: Array<{ id: FolderTheme; label: string; dots: [string, string, string] }> = [
      { id: 'semantic', label: msg.folderThemeSemantic, dots: ['#4caf50', '#42a5f5', '#ffa726'] },
      { id: 'pastel', label: msg.folderThemePastel, dots: ['#a6e3a1', '#89b4fa', '#f5c2e7'] },
      { id: 'vibrant', label: msg.folderThemeVibrant, dots: ['#22c55e', '#3b82f6', '#f59e0b'] },
      { id: 'nordic', label: msg.folderThemeNordic, dots: ['#8fbcbb', '#81a1c1', '#ebcb8b'] },
      { id: 'amber', label: msg.folderThemeAmber, dots: ['#e5a93c', '#5294e2', '#4ea898'] },
      { id: 'mono', label: msg.folderThemeMono, dots: ['#6e829c', '#7b8ba1', '#8b96a6'] },
    ];
    const codeThemeChips = CODE_THEME_CATALOG.map(
      (th) => `
        <button class="theme-chip${p.codeTheme === th.id ? ' active' : ''}" data-pref-code-theme="${th.id}">
          <span class="theme-chip-main">
            <span class="theme-bg-dot" style="background:${isDarkHost ? th.bgDark : th.bgLight}"></span>
            <span class="theme-chip-name">${escapeHtml(th.name)}</span>
          </span>
          <span class="swatches">${th.dots.map((c) => `<span class="swatch-dot" style="background:${c}"></span>`).join('')}</span>
        </button>
      `,
    ).join('');
    const folderStyleChips = folderStyles
      .map(
        (fsItem) => `
        <button class="folder-style-chip${p.folderStyle === fsItem.id ? ' active' : ''}" data-pref-folder-style="${fsItem.id}">
          ${renderFolderPreviewSvg(fsItem.id)}
          <span class="theme-chip-name">${escapeHtml(fsItem.label)}</span>
        </button>
      `,
      )
      .join('');
    const folderThemeChips = folderThemes
      .map(
        (ft) => `
        <button class="theme-chip${p.folderTheme === ft.id ? ' active' : ''}" data-pref-folder-theme="${ft.id}">
          <span class="theme-chip-name">${escapeHtml(ft.label)}</span>
          <span class="swatches">${ft.dots.map((c) => `<span class="swatch-dot" style="background:${c}"></span>`).join('')}</span>
        </button>
      `,
      )
      .join('');
    parts.push(`
      <div class="popover" id="settings-popover">
        <div class="pop-section">
          <div class="pop-title">${escapeHtml(msg.themeSectionTitle)}</div>
          <div style="font-size:11px;color:var(--txt-2)">${escapeHtml(msg.codeThemeLabel)}</div>
          <div class="theme-grid">${codeThemeChips}</div>
          <div style="font-size:11px;color:var(--txt-2);margin-top:4px">${escapeHtml(msg.folderStyleLabel)}</div>
          <div class="folder-style-grid">${folderStyleChips}</div>
          <div style="font-size:11px;color:var(--txt-2);margin-top:4px">${escapeHtml(msg.folderThemeLabel)}</div>
          <div class="theme-grid">${folderThemeChips}</div>
        </div>
        <div class="pop-section${state.bootstrapped && !state.git.isRepo ? ' is-inactive' : ''}">
          <div class="pop-title">${escapeHtml(msg.gitSettingsTitle)}</div>
          ${state.bootstrapped && !state.git.isRepo ? `<div class="pop-note">${escapeHtml(msg.settingsNotGitNote)}</div>` : ''}
          <div class="seg-group">
            <button class="seg-btn${p.ignoreMode === 'dim' ? ' active' : ''}" data-pref-ignore="dim" data-tip="${escapeHtml(msg.tipIgnoreModeDim)}">${escapeHtml(msg.ignoreModeDim)}</button>
            <button class="seg-btn${p.ignoreMode === 'hide' ? ' active' : ''}" data-pref-ignore="hide" data-tip="${escapeHtml(msg.tipIgnoreModeHide)}">${escapeHtml(msg.ignoreModeHide)}</button>
            <button class="seg-btn${p.ignoreMode === 'normal' ? ' active' : ''}" data-pref-ignore="normal" data-tip="${escapeHtml(msg.tipIgnoreModeNormal)}">${escapeHtml(msg.ignoreModeNormal)}</button>
          </div>
          ${
            p.ignoreMode === 'dim'
              ? `
            <div class="pop-row"><label><span>${escapeHtml(msg.ignoreItalicLabel)}</span><input type="checkbox" data-pref-bool="ignoreItalic" ${p.ignoreItalic ? 'checked' : ''} /></label></div>
            <div class="pop-row"><label><span>${escapeHtml(msg.ignoreBlurLabel)}</span><input type="checkbox" data-pref-bool="ignoreBlur" ${p.ignoreBlur ? 'checked' : ''} /></label></div>
            <div class="pop-range">
              <span style="font-size:11.5px;color:var(--txt-2)">${escapeHtml(msg.ignoreOpacityLabel)}</span>
              <input type="range" id="ignore-opacity-range" min="0.25" max="0.75" step="0.03" value="${p.ignoreOpacity}" />
              <span style="font-family:var(--mono);font-size:11px;width:32px;text-align:right">${opacityPct}%</span>
            </div>
          `
              : ''
          }
          <div class="pop-row"><label><span>${escapeHtml(msg.showGitStatusLabel)}</span><input type="checkbox" data-pref-bool="showGitStatus" ${p.showGitStatus ? 'checked' : ''} /></label></div>
        </div>
        <div class="pop-section">
          <div class="pop-title">${escapeHtml(msg.displayOptionsTitle)}</div>
          <div class="pop-row"><label><span>${escapeHtml(msg.showHiddenLabel)}</span><input type="checkbox" data-pref-bool="showHidden" ${p.showHidden ? 'checked' : ''} /></label></div>
          <div class="pop-row"><label><span>${escapeHtml(msg.showGitDirLabel)}</span><input type="checkbox" data-pref-bool="showGitDir" ${p.showGitDir ? 'checked' : ''} /></label></div>
          <div class="pop-row"><label><span>${escapeHtml(msg.foldersFirstLabel)}</span><input type="checkbox" data-pref-bool="foldersFirst" ${p.foldersFirst ? 'checked' : ''} /></label></div>
          <div class="pop-select-row">
            <select class="pop-select" id="sort-by-select">
              <option value="name" ${p.sortBy === 'name' ? 'selected' : ''}>${escapeHtml(msg.sortName)}</option>
              <option value="mtime" ${p.sortBy === 'mtime' ? 'selected' : ''}>${escapeHtml(msg.sortMtime)}</option>
              <option value="size" ${p.sortBy === 'size' ? 'selected' : ''}>${escapeHtml(msg.sortSize)}</option>
            </select>
            <select class="pop-select" id="sort-dir-select" style="max-width:84px">
              <option value="asc" ${p.sortDir === 'asc' ? 'selected' : ''}>${escapeHtml(msg.sortAsc)}</option>
              <option value="desc" ${p.sortDir === 'desc' ? 'selected' : ''}>${escapeHtml(msg.sortDesc)}</option>
            </select>
          </div>
          <div class="pop-row">
            <span>${escapeHtml(msg.languageLabel)}</span>
            <div class="seg-group" style="grid-template-columns:1fr 1fr;width:110px">
              <button class="seg-btn${p.lang === 'zh' ? ' active' : ''}" data-pref-lang="zh">中文</button>
              <button class="seg-btn${p.lang === 'en' ? ' active' : ''}" data-pref-lang="en">EN</button>
            </div>
          </div>
        </div>
        <div class="pop-section">
          <div class="pop-title">${escapeHtml(msg.updateSectionTitle)}</div>
          <div class="update-settings-row">
            <div class="update-settings-meta">
              <span class="update-ver-line">
                <span>v${escapeHtml(state.updateInfo?.currentVersion || '1.2.6')}</span>
                ${
                  state.checkingUpdate
                    ? `<span class="update-status-pill">${escapeHtml(msg.updateChecking)}</span>`
                    : state.updateInfo?.status === 'update_available'
                      ? `<span class="update-status-pill avail">${escapeHtml(msg.updateStatusAvail(state.updateInfo.latestVersion))}</span>`
                      : state.updateInfo?.status === 'up_to_date'
                        ? `<span class="update-status-pill ok">${escapeHtml(msg.updateStatusLatest)}</span>`
                        : state.updateInfo?.status === 'error'
                          ? `<span class="update-status-pill err">${escapeHtml(msg.updateStatusError)}</span>`
                          : state.updateInfo?.status === 'disabled'
                            ? `<span class="update-status-pill">${escapeHtml(msg.updateStatusDisabled)}</span>`
                            : ''
                }
              </span>
            </div>
            <button class="upd-btn" data-upd-act="check-now" ${state.checkingUpdate ? 'disabled' : ''}>${escapeHtml(state.checkingUpdate ? msg.updateChecking : msg.updateCheckNowBtn)}</button>
          </div>
          ${
            state.upgradePhase === 'downloading' || state.upgradePhase === 'installing'
              ? `<button class="upd-btn primary" style="width:100%;justify-content:center" disabled><span class="upgrade-spinner" aria-hidden="true"></span> ${escapeHtml(state.upgradePhase === 'installing' ? msg.upgradingInstallBtn : msg.upgradingBtn)}</button>`
              : state.updateInfo?.status === 'update_available'
                ? `<button class="upd-btn primary" style="width:100%;justify-content:center" data-upd-act="upgrade-now">${ICONS.updateArrow} ${escapeHtml(msg.upgradeNowToBtn(state.updateInfo.latestVersion))}</button>`
                : ''
          }
          <div class="pop-row"><label><span>${escapeHtml(msg.updateAutoCheckLabel)}</span><input type="checkbox" data-pref-bool="autoCheckUpdates" ${p.autoCheckUpdates ? 'checked' : ''} /></label></div>
        </div>
      </div>
    `);
  }

  if (state.branchOpen && state.git.isRepo) {
    const q = state.branchFilter.trim();
    const qLower = q.toLowerCase();
    const localList = state.branches.filter((b) => b.kind === 'local' && (!qLower || b.name.toLowerCase().includes(qLower)));
    const remoteList = state.branches.filter((b) => b.kind === 'remote' && (!qLower || b.name.toLowerCase().includes(qLower)));
    const exactLocalExists = q ? state.branches.some((b) => b.kind === 'local' && b.name === q) : false;
    const canOfferCreate = Boolean(q && !exactLocalExists && !/\s/.test(q) && !q.startsWith('-'));

    const renderBranchItem = (b: GitBranchItem) => {
      const tip =
        b.kind === 'local'
          ? msg.tipBranchItemLocal(b.name, b.current, b.shortSha, b.track, b.subject)
          : msg.tipBranchItemRemote(b.name, b.shortSha, b.subject);
      return `
        <button class="branch-item${b.current ? ' current' : ''}" data-branch-pick="${escapeHtml(b.name)}" data-branch-kind="${b.kind}" data-tip="${escapeHtml(tip)}" ${state.branchSwitching ? 'disabled' : ''}>
          <span class="branch-item-left">
            ${b.current ? ICONS.check : ICONS.gitBranch}
            <span class="branch-name">${escapeHtml(b.name)}</span>
          </span>
          <span class="branch-meta">
            ${b.track ? `<span class="branch-track">${escapeHtml(b.track)}</span>` : ''}
            ${b.kind === 'remote' ? `<span class="branch-remote-tag">${escapeHtml(msg.branchRemoteTag)}</span>` : ''}
            ${b.shortSha ? `<span class="branch-sha">${escapeHtml(b.shortSha)}</span>` : ''}
          </span>
        </button>
      `;
    };

    let listHtml = '';
    if (state.branchLoading && state.branches.length === 0) {
      listHtml = `<div class="branch-empty">${escapeHtml(msg.branchLoading)}</div>`;
    } else {
      const blocks: string[] = [];
      if (localList.length > 0) {
        blocks.push(`<div class="branch-group-label">${escapeHtml(msg.branchLocalGroup)}</div>`);
        blocks.push(localList.map(renderBranchItem).join(''));
      }
      if (remoteList.length > 0) {
        blocks.push(`<div class="branch-group-label">${escapeHtml(msg.branchRemoteGroup)}</div>`);
        blocks.push(remoteList.map(renderBranchItem).join(''));
      }
      if (blocks.length === 0 && !canOfferCreate) {
        blocks.push(`<div class="branch-empty">${escapeHtml(msg.branchEmpty)}</div>`);
      }
      if (canOfferCreate) {
        blocks.push(`
          <button class="branch-item branch-create" data-branch-create="${escapeHtml(q)}" data-tip="${escapeHtml(msg.tipBranchCreate(q))}" ${state.branchSwitching ? 'disabled' : ''}>
            <span class="branch-item-left">${ICONS.plus}<span class="branch-name">${escapeHtml(msg.branchCreateFromHead(q))}</span></span>
          </button>
        `);
      }
      listHtml = blocks.join('');
    }

    parts.push(`
      <div class="branch-popover${state.branchAnchor === 'bottom' ? ' anchor-bottom' : ''}" id="branch-popover">
        <div class="branch-pop-head">
          <span class="branch-pop-title">
            ${ICONS.gitBranch}
            <span>${escapeHtml(state.branchSwitching ? msg.branchSwitching : msg.branchPopoverTitle)}</span>
            ${state.git.isDetached ? `<span class="branch-detached-tag">${escapeHtml(msg.branchDetachedBadge)}</span>` : ''}
          </span>
          <span class="branch-pop-actions">
            ${state.git.changedCount > 0 ? `<button class="branch-changes-link" data-branch-act="open-changes" data-tip="${escapeHtml(msg.tipTabChanges(state.git.changedCount))}">${escapeHtml(msg.branchViewChanges(state.git.changedCount))}</button>` : ''}
            <button class="row-mini-btn" data-branch-act="refresh" data-tip="${escapeHtml(msg.tipBranchRefresh)}">${ICONS.refresh}</button>
          </span>
        </div>
        <div class="filter-input-box">
          ${ICONS.search}
          <input class="filter-input" id="branch-filter-input" type="text" value="${escapeHtml(state.branchFilter)}" placeholder="${escapeHtml(msg.branchSearchPlaceholder)}" spellcheck="false" />
        </div>
        ${state.branchError ? `<div class="branch-err">${escapeHtml(state.branchError)}</div>` : ''}
        <div class="branch-list">${listHtml}</div>
      </div>
    `);
  }

  if (state.contextMenu) {
    const left = Math.min(state.contextMenu.x, Math.max(8, window.innerWidth - 240));
    const top = Math.min(state.contextMenu.y, Math.max(8, window.innerHeight - 360));
    const citedCount = activeTransport.getAttachedCount();
    if (state.contextMenu.kind === 'editor') {
      const m = state.contextMenu;
      parts.push(`
        <div class="ctx-menu" id="ctx-menu" style="left:${left}px;top:${top}px">
          <button class="ctx-item active" data-ed-ctx="cite-sel"><span class="ctx-left">${ICONS.chatAttach} ${escapeHtml(msg.citeSelectionToChat(m.lineRange))}</span></button>
          <button class="ctx-item" data-ed-ctx="cite-file"><span class="ctx-left">${ICONS.chatAttach} ${escapeHtml(msg.citeFileToChat)}</span></button>
          <div class="ctx-sep"></div>
          <button class="ctx-item" data-ed-ctx="copy-ref"><span class="ctx-left">${ICONS.atSign} ${escapeHtml(msg.copyAtPath)}</span></button>
          <button class="ctx-item" data-ed-ctx="copy-sel"><span class="ctx-left">${ICONS.copy} ${escapeHtml(msg.copySelectionText)}</span></button>
          ${citedCount > 0 ? `<div class="ctx-sep"></div><button class="ctx-item danger" data-ed-ctx="clear-cited"><span class="ctx-left">${ICONS.close} ${escapeHtml(msg.clearCitedContext(citedCount))}</span></button>` : ''}
        </div>
      `);
    } else if (state.contextMenu.kind === 'tab') {
      const targetTab = state.openTabs.find((x) => x.absPath === (state.contextMenu as { absPath: string }).absPath);
      if (targetTab) {
        parts.push(`
          <div class="ctx-menu" id="ctx-menu" style="left:${left}px;top:${top}px">
            <button class="ctx-item" data-tab-ctx="close"><span class="ctx-left">${ICONS.close} ${escapeHtml(msg.closeTab)}</span></button>
            <button class="ctx-item" data-tab-ctx="close-others"><span class="ctx-left">${escapeHtml(msg.closeOtherTabs)}</span></button>
            <button class="ctx-item" data-tab-ctx="close-right"><span class="ctx-left">${escapeHtml(msg.closeTabsRight)}</span></button>
            <button class="ctx-item" data-tab-ctx="close-all"><span class="ctx-left">${escapeHtml(msg.closeAllTabs)}</span></button>
            ${targetTab.preview ? `<div class="ctx-sep"></div><button class="ctx-item" data-tab-ctx="keep-open"><span class="ctx-left">${ICONS.check} ${escapeHtml(msg.keepTabOpen)}</span></button>` : ''}
            <div class="ctx-sep"></div>
            <button class="ctx-item" data-tab-ctx="attach-chat"><span class="ctx-left">${ICONS.chatAttach} ${escapeHtml(msg.attachToChat)}</span></button>
            ${citedCount > 0 ? `<button class="ctx-item danger" data-tab-ctx="clear-cited"><span class="ctx-left">${ICONS.close} ${escapeHtml(msg.clearCitedContext(citedCount))}</span></button>` : ''}
            <button class="ctx-item" data-tab-ctx="copy-rel"><span class="ctx-left">${ICONS.atSign} ${escapeHtml(msg.copyRelPath)}</span></button>
            <button class="ctx-item" data-tab-ctx="copy-abs"><span class="ctx-left">${ICONS.copy} ${escapeHtml(msg.copyPath)}</span></button>
          </div>
        `);
      }
    } else {
      const { entry } = state.contextMenu;
      const isFolder = isDirEntry(entry);
      parts.push(`
        <div class="ctx-menu" id="ctx-menu" style="left:${left}px;top:${top}px">
          ${
            !isFolder
              ? `${state.canOpenNative ? `<button class="ctx-item" data-ctx="native"><span class="ctx-left">${ICONS.external} ${escapeHtml(msg.openNativeTab)}</span></button>` : ''}
                 <button class="ctx-item" data-ctx="attach-chat"><span class="ctx-left">${ICONS.chatAttach} ${escapeHtml(msg.attachToChat)}</span></button>
                 ${citedCount > 0 ? `<button class="ctx-item danger" data-ctx="clear-cited"><span class="ctx-left">${ICONS.close} ${escapeHtml(msg.clearCitedContext(citedCount))}</span></button>` : ''}
                 <div class="ctx-sep"></div>`
              : `<button class="ctx-item" data-ctx="new-file"><span class="ctx-left">${ICONS.newFile} ${escapeHtml(msg.newFile)}</span></button>
                 <button class="ctx-item" data-ctx="new-folder"><span class="ctx-left">${ICONS.newFolder} ${escapeHtml(msg.newFolder)}</span></button>
                 <button class="ctx-item" data-ctx="attach-chat"><span class="ctx-left">${ICONS.chatAttach} ${escapeHtml(msg.attachToChat)}</span></button>
                 ${citedCount > 0 ? `<button class="ctx-item danger" data-ctx="clear-cited"><span class="ctx-left">${ICONS.close} ${escapeHtml(msg.clearCitedContext(citedCount))}</span></button>` : ''}
                 <div class="ctx-sep"></div>`
          }
          <button class="ctx-item" data-ctx="rename"><span class="ctx-left">${ICONS.rename} ${escapeHtml(msg.rename)}</span><span class="ctx-key">F2</span></button>
          <button class="ctx-item" data-ctx="move"><span class="ctx-left">${ICONS.external} ${escapeHtml(msg.move)}</span></button>
          <button class="ctx-item" data-ctx="duplicate"><span class="ctx-left">${ICONS.duplicate} ${escapeHtml(msg.duplicate)}</span></button>
          <div class="ctx-sep"></div>
          <button class="ctx-item" data-ctx="copy-rel"><span class="ctx-left">${ICONS.atSign} ${escapeHtml(msg.copyRelPath)}</span></button>
          <button class="ctx-item" data-ctx="copy-abs"><span class="ctx-left">${ICONS.copy} ${escapeHtml(msg.copyPath)}</span></button>
          <div class="ctx-sep"></div>
          <button class="ctx-item danger" data-ctx="delete"><span class="ctx-left">${ICONS.trash} ${escapeHtml(msg.delete)}</span><span class="ctx-key">Del</span></button>
        </div>
      `);
    }
  }

  if (state.modal) {
    if (state.modal.kind === 'delete') {
      const { entry, childCount } = state.modal;
      const body = isDirEntry(entry)
        ? msg.deleteConfirmDir(entry.relPath, childCount)
        : msg.deleteConfirmFile(entry.relPath);
      parts.push(`
        <div class="modal-backdrop" data-modal-close="1">
          <div class="modal-card">
            <div class="modal-title">${escapeHtml(msg.deleteConfirmTitle)}</div>
            <div class="modal-body">${escapeHtml(body)}</div>
            <div class="modal-actions">
              <button class="btn" data-modal-act="cancel">${escapeHtml(msg.cancel)}</button>
              <button class="btn btn-danger" data-modal-act="confirm-delete">${escapeHtml(msg.confirmDelete)}</button>
            </div>
          </div>
        </div>
      `);
    } else if (state.modal.kind === 'move') {
      const { entry } = state.modal;
      parts.push(`
        <div class="modal-backdrop" data-modal-close="1">
          <div class="modal-card">
            <div class="modal-title">${escapeHtml(msg.moveModalTitle)}</div>
            <div class="modal-body">${escapeHtml(msg.moveModalLabel)}</div>
            <input class="modal-input" id="move-modal-input" type="text" value="${escapeHtml(entry.relPath)}" spellcheck="false" />
            <div class="modal-actions">
              <button class="btn" data-modal-act="cancel">${escapeHtml(msg.cancel)}</button>
              <button class="btn btn-primary" data-modal-act="confirm-move">${escapeHtml(msg.confirm)}</button>
            </div>
          </div>
        </div>
      `);
    } else if (state.modal.kind === 'unsaved') {
      parts.push(`
        <div class="modal-backdrop" data-modal-close="1">
          <div class="modal-card">
            <div class="modal-title">${escapeHtml(msg.unsavedModalTitle)}</div>
            <div class="modal-body">${escapeHtml(msg.unsavedModalBody(state.modal.fileName || state.openFile?.name || ''))}</div>
            <div class="modal-actions">
              <button class="btn" data-modal-act="cancel">${escapeHtml(msg.cancel)}</button>
              <button class="btn btn-danger" data-modal-act="confirm-discard">${escapeHtml(msg.discardChanges)}</button>
              <button class="btn btn-primary" data-modal-act="confirm-save">${ICONS.save} ${escapeHtml(msg.saveAndContinue)}</button>
            </div>
          </div>
        </div>
      `);
    } else if (state.modal.kind === 'conflict') {
      parts.push(`
        <div class="modal-backdrop" data-modal-close="1">
          <div class="modal-card">
            <div class="modal-title">${escapeHtml(msg.conflictModalTitle)}</div>
            <div class="modal-body">${escapeHtml(msg.conflictModalBody)}</div>
            <div class="modal-actions">
              <button class="btn" data-modal-act="cancel">${escapeHtml(msg.cancel)}</button>
              <button class="btn" data-modal-act="conflict-reload">${escapeHtml(msg.reloadFromDisk)}</button>
              <button class="btn btn-danger" data-modal-act="conflict-force">${escapeHtml(msg.forceOverwrite)}</button>
            </div>
          </div>
        </div>
      `);
    }
  }

  elOverlay.innerHTML = parts.join('');
  if (wasBranchInputFocused && state.branchOpen) {
    const inp = elOverlay.querySelector<HTMLInputElement>('#branch-filter-input');
    if (inp) {
      inp.focus();
      if (branchSelStart !== null) inp.setSelectionRange(branchSelStart, branchSelStart);
    }
  } else if (state.modal?.kind === 'move') {
    requestAnimationFrame(() => {
      const inp = elOverlay.querySelector<HTMLInputElement>('#move-modal-input');
      inp?.focus();
      inp?.select();
    });
  }
}

// ---------------------------------------------------------------------------
// Event delegation & keyboard shortcuts
// ---------------------------------------------------------------------------

function mountShell(): void {
  const root = document.getElementById('root')!;
  root.innerHTML = `
    <div class="shell" id="shell">
      <div class="topbar" id="topbar"></div>
      <div class="main-area">
        <div class="tree-pane" id="tree-pane"></div>
        <div class="sash" id="sash"></div>
        <div class="viewer-pane" id="viewer-pane"></div>
      </div>
      <div class="statusbar" id="statusbar"></div>
      <div id="overlay-layer"></div>
      <div class="toast-container" id="toast-layer"></div>
      <div class="ft-tooltip" id="ft-tooltip" role="tooltip" aria-hidden="true"></div>
    </div>
  `;

  elShell = document.getElementById('shell') as HTMLDivElement;
  elTopbar = document.getElementById('topbar') as HTMLDivElement;
  elTreePane = document.getElementById('tree-pane') as HTMLDivElement;
  elSash = document.getElementById('sash') as HTMLDivElement;
  elViewerPane = document.getElementById('viewer-pane') as HTMLDivElement;
  elStatusbar = document.getElementById('statusbar') as HTMLDivElement;
  elOverlay = document.getElementById('overlay-layer') as HTMLDivElement;
  elToasts = document.getElementById('toast-layer') as HTMLDivElement;
  elTooltip = document.getElementById('ft-tooltip') as HTMLDivElement;

  // Delegated delayed bilingual hover tooltip listeners
  document.addEventListener('mouseover', (ev) => {
    const el = ev.target instanceof Element ? ev.target : null;
    const target = el?.closest<HTMLElement>('[data-tip]');
    if (!target || !target.dataset.tip) {
      hideTooltip();
      return;
    }
    scheduleTooltip(target);
  });
  document.addEventListener('mouseout', (ev) => {
    if (!tipTarget) return;
    const rel = ev.relatedTarget instanceof Element ? ev.relatedTarget : null;
    if (rel && tipTarget.contains(rel)) {
      // If moving into a nested element that has its own [data-tip], switch immediately.
      const nested = rel.closest<HTMLElement>('[data-tip]');
      if (nested && nested !== tipTarget) {
        scheduleTooltip(nested);
      }
      return;
    }
    hideTooltip();
  });
  document.addEventListener('scroll', hideTooltip, true);
  window.addEventListener('resize', hideTooltip);
  window.addEventListener('blur', hideTooltip);

  // Responsive width observer
  const ro = new ResizeObserver((entries) => {
    const w = entries[0]?.contentRect.width ?? window.innerWidth;
    const nextCompact = w < 620;
    if (nextCompact !== state.compact) {
      state.compact = nextCompact;
      syncCompactClass();
    }
  });
  ro.observe(elShell);

  // Split-pane drag resize
  elSash.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    elSash.classList.add('dragging');
    elSash.setPointerCapture(ev.pointerId);
    const onMove = (m: PointerEvent) => {
      const clamped = Math.max(190, Math.min(window.innerWidth * 0.68, m.clientX));
      document.documentElement.style.setProperty('--tree-width', `${Math.round(clamped)}px`);
    };
    const onUp = () => {
      elSash.classList.remove('dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  // Topbar events
  elTopbar.addEventListener('change', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.id === 'ws-select') {
      void switchRoot((target as HTMLSelectElement).value);
    }
  });
  elTopbar.addEventListener('keydown', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.id === 'path-input' && ev.key === 'Enter') {
      ev.preventDefault();
      void switchRoot((target as HTMLInputElement).value);
    }
  });
  elTopbar.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!btn) return;
    const act = btn.dataset.action;
    if (act === 'upgrade-now') {
      void startAutoUpgrade();
    } else if (act === 'parent-dir' && state.root) {
      const parent = state.root.replace(/\/+$/, '').split('/').slice(0, -1).join('/') || '/';
      if (parent !== state.root) void switchRoot(parent);
    } else if (act === 'toggle-settings') {
      const seq = ++settingsToggleSeq;
      if (state.settingsOpen) {
        state.settingsOpen = false;
        renderTopbar();
        renderStatusbar();
        renderOverlay();
      } else {
        state.branchOpen = false;
        state.contextMenu = null;
        void ensureSettingsAssetsLoaded().then((ok) => {
          if (!ok || seq !== settingsToggleSeq || state.branchOpen || state.modal) return;
          state.settingsOpen = true;
          renderTopbar();
          renderStatusbar();
          renderOverlay();
        });
      }
    } else if (act === 'toggle-branches') {
      toggleBranchPopover('top');
    } else if (act === 'open-changes') {
      state.paneTab = 'changes';
      state.showViewerInCompact = false;
      syncCompactClass();
      void loadChangedFiles(true);
    }
  });

  // Tree pane events
  elTreePane.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;

    const tabBtn = target.closest<HTMLElement>('[data-tab]');
    if (tabBtn) {
      const next = tabBtn.dataset.tab as 'files' | 'changes' | 'search';
      state.paneTab = next;
      state.inlineOp = null;
      if (next === 'changes') {
        void loadChangedFiles(true);
      } else {
        renderTreePane();
        if (next === 'search') {
          requestAnimationFrame(() => elTreePane.querySelector<HTMLInputElement>('#global-search-input')?.focus());
        }
      }
      return;
    }

    const actBtn = target.closest<HTMLElement>('[data-action]');
    if (actBtn) {
      const act = actBtn.dataset.action;
      if (act === 'new-file') startCreateInTarget('file');
      else if (act === 'new-folder') startCreateInTarget('dir');
      else if (act === 'retry-boot') {
        state.bootError = '';
        state.loadingRoot = true;
        renderTreePane();
        void callAction<Record<string, unknown>>('bootstrap', {})
          .then((payload) => hydrateBootstrap(payload))
          .catch((err) => {
            state.loadingRoot = false;
            state.bootError = err instanceof Error ? err.message : String(err);
            renderTreePane();
          });
      } else if (act === 'refresh') void refreshExpandedDirs(true);
      else if (act === 'collapse-all') {
        state.expanded = new Set(['']);
        renderTreePane();
      } else if (act === 'clear-filter') {
        state.treeFilter = '';
        renderTreePane();
      } else if (act === 'clear-search') {
        state.searchQuery = '';
        state.searchFileMatches = [];
        state.searchContentMatches = [];
        renderTreePane();
      }
      return;
    }

    const searchModeBtn = target.closest<HTMLElement>('[data-search-mode]');
    if (searchModeBtn) {
      state.searchMode = searchModeBtn.dataset.searchMode as 'files' | 'content';
      renderTreePane();
      void runSearch();
      return;
    }

    const searchToggleBtn = target.closest<HTMLElement>('[data-search-toggle]');
    if (searchToggleBtn) {
      const kind = searchToggleBtn.dataset.searchToggle;
      if (kind === 'ignored') state.searchIncludeIgnored = !state.searchIncludeIgnored;
      if (kind === 'case') state.searchCaseSensitive = !state.searchCaseSensitive;
      renderTreePane();
      void runSearch();
      return;
    }

    const loadMoreBtn = target.closest<HTMLElement>('[data-load-more]');
    if (loadMoreBtn) {
      const rel = loadMoreBtn.dataset.loadMore ?? '';
      const nextLimit = Number(loadMoreBtn.dataset.nextLimit || '1200');
      void loadDir(rel, { limit: nextLimit });
      return;
    }

    const rowActBtn = target.closest<HTMLElement>('[data-row-act]');
    if (rowActBtn) {
      ev.stopPropagation();
      const rowEl = rowActBtn.closest<HTMLElement>('.tree-row');
      const rel = rowEl?.dataset.rel;
      const entry = rel ? findEntryByRel(rel) : undefined;
      if (!entry) return;
      const act = rowActBtn.dataset.rowAct;
      if (act === 'new-file') startCreateInTarget('file', entry.relPath);
      else if (act === 'attach-chat') attachEntryToChat(entry);
      else if (act === 'rename') startRename(entry);
      else if (act === 'delete') {
        state.modal = { kind: 'delete', entry };
        renderOverlay();
      }
      return;
    }

    const flatItem = target.closest<HTMLElement>('[data-open-rel]');
    if (flatItem) {
      const rel = flatItem.dataset.openRel!;
      const line = flatItem.dataset.openLine ? Number(flatItem.dataset.openLine) : undefined;
      const now = Date.now();
      const isDbl =
        ev.detail >= 2 ||
        (lastFlatFileClick !== null && lastFlatFileClick.rel === rel && now - lastFlatFileClick.at < DBLCLICK_WINDOW_MS);
      lastFlatFileClick = isDbl ? null : { rel, at: now };
      void revealAndOpenFile(rel, line, { preview: !isDbl });
      return;
    }

    const treeRow = target.closest<HTMLElement>('.tree-row');
    if (treeRow && treeRow.dataset.rel) {
      const rel = treeRow.dataset.rel;
      state.selectedPath = rel;
      const isDir = treeRow.dataset.isdir === '1';
      if (isDir) {
        lastTreeFileClick = null;
        void toggleDir(rel);
      } else {
        const now = Date.now();
        const isDbl =
          ev.detail >= 2 ||
          (lastTreeFileClick !== null && lastTreeFileClick.rel === rel && now - lastTreeFileClick.at < DBLCLICK_WINDOW_MS);
        lastTreeFileClick = isDbl ? null : { rel, at: now };
        updateTreeSelectionDom(rel);
        void openFileRel(rel, { preview: !isDbl });
      }
    }
  });

  // Double-click any file in tree, Changes, or Search to keep its tab open (VS Code behavior).
  elTreePane.addEventListener('dblclick', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.closest('[data-row-act], .inline-input, button, input')) return;
    const flatItem = target.closest<HTMLElement>('[data-open-rel]');
    if (flatItem?.dataset.openRel) {
      const rel = flatItem.dataset.openRel;
      const line = flatItem.dataset.openLine ? Number(flatItem.dataset.openLine) : undefined;
      lastFlatFileClick = null;
      void revealAndOpenFile(rel, line, { preview: false });
      return;
    }
    const treeRow = target.closest<HTMLElement>('.tree-row');
    if (treeRow && treeRow.dataset.rel && treeRow.dataset.isdir !== '1') {
      lastTreeFileClick = null;
      void openFileRel(treeRow.dataset.rel, { preview: false });
    }
  });

  // Right-click context menu on tree rows
  elTreePane.addEventListener('contextmenu', (ev) => {
    const treeRow = (ev.target as HTMLElement).closest<HTMLElement>('.tree-row');
    if (!treeRow?.dataset.rel) return;
    ev.preventDefault();
    const entry = findEntryByRel(treeRow.dataset.rel);
    if (!entry) return;
    state.selectedPath = entry.relPath;
    state.settingsOpen = false;
    state.branchOpen = false;
    state.contextMenu = { kind: 'tree', x: ev.clientX, y: ev.clientY, entry };
    renderTopbar();
    renderStatusbar();
    renderTreePane();
    renderOverlay();
  });

  // Drag any tree file or folder directly into the Gemini chat composer.
  elTreePane.addEventListener('dragstart', (ev) => {
    const treeRow = (ev.target as HTMLElement).closest<HTMLElement>('.tree-row[data-abs]');
    if (!treeRow?.dataset.abs || !ev.dataTransfer) return;
    const absPath = treeRow.dataset.abs;
    const relPath = treeRow.dataset.rel || absPath;
    ev.dataTransfer.effectAllowed = 'copy';
    ev.dataTransfer.setData('text/uri-list', pathToFileUri(absPath));
    ev.dataTransfer.setData('text/plain', `@${relPath}`);
  });

  // Tree filter, search, and inline input events
  elTreePane.addEventListener('input', (ev) => {
    const target = ev.target as HTMLInputElement;
    if (target.id === 'tree-filter-input') {
      state.treeFilter = target.value;
      renderTreePane();
    } else if (target.id === 'global-search-input') {
      state.searchQuery = target.value;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => void runSearch(), 180);
    }
  });

  elTreePane.addEventListener('keydown', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.classList.contains('inline-input')) {
      const inp = target as HTMLInputElement;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        const op = state.inlineOp;
        if (!op) return;
        if (op.kind === 'rename') void submitRenameEntry(op.entry, inp.value);
        else void submitCreateEntry(op.kind === 'create_dir' ? 'dir' : 'file', op.parentRel, inp.value);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        state.inlineOp = null;
        renderTreePane();
      }
      return;
    }

    if (target.id === 'global-search-input' && ev.key === 'Enter') {
      ev.preventDefault();
      if (searchTimer) clearTimeout(searchTimer);
      void runSearch();
      return;
    }

    // Keyboard tree navigation when tree list is focused
    if (target.classList.contains('tree-scroll') && state.paneTab === 'files') {
      const rows = state.visibleRows;
      if (rows.length === 0) return;
      const idx = rows.findIndex((r) => r.entry.relPath === state.selectedPath);
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        const next = rows[Math.min(rows.length - 1, idx + 1)];
        state.selectedPath = next.entry.relPath;
        renderTreePane();
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        const prev = rows[Math.max(0, idx <= 0 ? 0 : idx - 1)];
        state.selectedPath = prev.entry.relPath;
        renderTreePane();
      } else if (ev.key === 'ArrowRight' && idx >= 0) {
        ev.preventDefault();
        const cur = rows[idx].entry;
        if (isDirEntry(cur) && !state.expanded.has(cur.relPath)) void toggleDir(cur.relPath);
      } else if (ev.key === 'ArrowLeft' && idx >= 0) {
        ev.preventDefault();
        const cur = rows[idx].entry;
        if (isDirEntry(cur) && state.expanded.has(cur.relPath)) {
          void toggleDir(cur.relPath);
        } else {
          const parent = parentOf(cur.relPath);
          if (parent) {
            state.selectedPath = parent;
            renderTreePane();
          }
        }
      } else if (ev.key === ' ' && idx >= 0) {
        ev.preventDefault();
        const cur = rows[idx].entry;
        if (isDirEntry(cur)) void toggleDir(cur.relPath);
        else void openFileRel(cur.relPath, { preview: true });
      } else if (ev.key === 'Enter' && idx >= 0) {
        ev.preventDefault();
        const cur = rows[idx].entry;
        if (isDirEntry(cur)) {
          void toggleDir(cur.relPath);
        } else {
          const keep =
            ev.shiftKey ||
            ev.ctrlKey ||
            ev.metaKey ||
            (state.openFile?.relPath === cur.relPath && Boolean(getActiveTab()?.preview));
          void openFileRel(cur.relPath, { preview: !keep });
        }
      } else if (ev.key === 'F2' && idx >= 0) {
        ev.preventDefault();
        startRename(rows[idx].entry);
      } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && idx >= 0) {
        ev.preventDefault();
        state.modal = { kind: 'delete', entry: rows[idx].entry };
        renderOverlay();
      }
    }
  });

  // Cancel inline input on blur
  elTreePane.addEventListener(
    'focusout',
    (ev) => {
      const target = ev.target as HTMLElement;
      if (target.classList.contains('inline-input') && state.inlineOp) {
        state.inlineOp = null;
        renderTreePane();
      }
    },
    true,
  );

  let pointerDownInCode = false;
  elViewerPane.addEventListener('mousedown', (ev) => {
    const target = ev.target as HTMLElement;
    const taTarget = target.closest<HTMLTextAreaElement>('#editor-textarea');
    pointerDownInCode = Boolean(
      (taTarget && ev.clientX < taTarget.getBoundingClientRect().left + taTarget.clientWidth) ||
        target.closest('.code-view'),
    );
    if (target.closest('.code-view')) {
      hideSelectionFloat();
    }
  });

  // Middle-click on any VS Code editor tab closes it.
  elViewerPane.addEventListener('auxclick', (ev) => {
    if (ev.button !== 1) return;
    const tabEl = (ev.target as HTMLElement).closest<HTMLElement>('.editor-tab[data-tab-abs]');
    if (!tabEl?.dataset.tabAbs) return;
    ev.preventDefault();
    closeTab(tabEl.dataset.tabAbs);
  });

  // Right-click on a tab or on selected code in the editor opens the context menu.
  elViewerPane.addEventListener('contextmenu', (ev) => {
    hideSelectionFloat();
    const target = ev.target as HTMLElement;
    const tabEl = target.closest<HTMLElement>('.editor-tab[data-tab-abs]');
    if (tabEl?.dataset.tabAbs) {
      ev.preventDefault();
      state.settingsOpen = false;
      state.branchOpen = false;
      state.contextMenu = { kind: 'tab', x: ev.clientX, y: ev.clientY, absPath: tabEl.dataset.tabAbs };
      renderTopbar();
      renderStatusbar();
      renderOverlay();
      return;
    }

    if (state.openFile && target.closest('#editor-textarea, .code-view')) {
      const sel = getActiveViewerSelection();
      if (sel) {
        ev.preventDefault();
        state.settingsOpen = false;
        state.branchOpen = false;
        state.contextMenu = {
          kind: 'editor',
          x: ev.clientX,
          y: ev.clientY,
          file: state.openFile,
          selection: sel.text,
          lineRange: sel.lineRange,
        };
        renderTopbar();
        renderStatusbar();
        renderOverlay();
      }
    }
  });

  // Horizontal mouse-wheel scrolling on the tabs bar.
  elViewerPane.addEventListener(
    'wheel',
    (ev) => {
      const bar = (ev.target as HTMLElement).closest<HTMLElement>('#tabs-bar');
      if (!bar || Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
      bar.scrollLeft += ev.deltaY;
      ev.preventDefault();
    },
    { passive: false },
  );

  // Drag an open tab or breadcrumb filename directly into Gemini chat.
  elViewerPane.addEventListener('dragstart', (ev) => {
    const target = ev.target as HTMLElement;
    const el = target.closest<HTMLElement>('[data-tab-abs], [data-drag-abs]');
    if (!el || !ev.dataTransfer) return;
    const absPath = el.dataset.tabAbs || el.dataset.dragAbs || '';
    const relPath = el.dataset.tabRel || el.dataset.dragRel || absPath;
    if (!absPath) return;
    ev.dataTransfer.effectAllowed = 'copy';
    ev.dataTransfer.setData('text/uri-list', pathToFileUri(absPath));
    ev.dataTransfer.setData('text/plain', `@${relPath}`);
  });

  // In-file Find & Replace input and keyboard handlers (delegated on elViewerPane)
  elViewerPane.addEventListener('input', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.id === 'find-query-input') {
      findState.query = (target as HTMLInputElement).value;
      const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
      recomputeFindMatches({ keepActive: false, scroll: true, anchorOffset: ta ? Math.min(ta.selectionStart, ta.selectionEnd) : undefined });
    } else if (target.id === 'find-replace-input') {
      findState.replace = (target as HTMLInputElement).value;
    }
  });

  elViewerPane.addEventListener('keydown', (ev) => {
    if (ev.isComposing) return;
    const target = ev.target as HTMLElement;
    if (target.id === 'find-query-input') {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        stepFindMatch(ev.shiftKey ? -1 : 1);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        closeFindWidget(true);
      }
    } else if (target.id === 'find-replace-input') {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        executeReplace(ev.metaKey || ev.ctrlKey);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        closeFindWidget(true);
      }
    }
  });

  // Viewer actions, editor tabs, in-file Find controls, and clickable breadcrumb navigation
  elViewerPane.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;

    const findAct = target.closest<HTMLElement>('[data-find-act]')?.dataset.findAct;
    if (findAct) {
      if (findAct === 'toggle-replace') {
        findState.replaceOpen = !findState.replaceOpen;
        renderFindWidget();
        elViewerPane.querySelector<HTMLInputElement>(findState.replaceOpen ? '#find-replace-input' : '#find-query-input')?.focus();
      } else if (findAct === 'toggle-case' || findAct === 'toggle-word' || findAct === 'toggle-regex') {
        if (findAct === 'toggle-case') findState.caseSensitive = !findState.caseSensitive;
        else if (findAct === 'toggle-word') findState.wholeWord = !findState.wholeWord;
        else findState.useRegex = !findState.useRegex;
        const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
        recomputeFindMatches({ keepActive: false, scroll: true, anchorOffset: ta ? Math.min(ta.selectionStart, ta.selectionEnd) : undefined });
        elViewerPane.querySelector<HTMLInputElement>('#find-query-input')?.focus();
      } else if (findAct === 'prev') stepFindMatch(-1);
      else if (findAct === 'next') stepFindMatch(1);
      else if (findAct === 'close') closeFindWidget(true);
      else if (findAct === 'replace-one') executeReplace(false);
      else if (findAct === 'replace-all') executeReplace(true);
      return;
    }

    const closeTabBtn = target.closest<HTMLElement>('[data-tab-close]');
    if (closeTabBtn?.dataset.tabClose) {
      ev.stopPropagation();
      closeTab(closeTabBtn.dataset.tabClose);
      return;
    }

    const tabEl = target.closest<HTMLElement>('.editor-tab[data-tab-abs]');
    if (tabEl?.dataset.tabAbs) {
      const absPath = tabEl.dataset.tabAbs;
      const now = Date.now();
      const isDbl =
        ev.detail >= 2 ||
        (lastTabClick !== null && lastTabClick.absPath === absPath && now - lastTabClick.at < DBLCLICK_WINDOW_MS);
      lastTabClick = isDbl ? null : { absPath, at: now };
      activateTab(absPath, { keepOpen: isDbl });
      return;
    }

    const crumbBtn = target.closest<HTMLElement>('[data-crumb-dir]');
    if (crumbBtn) {
      snapshotActiveTab();
      void navigateToTreeDir(crumbBtn.dataset.crumbDir ?? '');
      return;
    }

    const imgBgBtn = target.closest<HTMLElement>('[data-img-bg]');
    if (imgBgBtn) {
      state.imageBackdrop = imgBgBtn.dataset.imgBg as 'checker' | 'light' | 'dark';
      renderViewerPane();
      return;
    }

    const btn = target.closest<HTMLElement>('[data-vact]');
    if (!btn) return;
    const act = btn.dataset.vact;
    const file = state.openFile;
    if (act === 'back-tree') {
      snapshotActiveTab();
      const parentDir = file ? parentOf(file.relPath) : '';
      void navigateToTreeDir(parentDir);
      return;
    }
    if (!file) return;
    if (act === 'show-source' || act === 'svg-source') {
      state.viewerMode = isFileEditable(file) ? 'edit' : 'code';
      const activeTab = getActiveTab();
      if (activeTab) activeTab.viewerMode = state.viewerMode;
      renderViewerPane();
      renderStatusbar();
    } else if (act === 'svg-preview') {
      state.viewerMode = 'code';
      const activeTab = getActiveTab();
      if (activeTab) activeTab.viewerMode = 'code';
      renderViewerPane();
      renderStatusbar();
    } else if (act === 'save') {
      void saveCurrentFile();
    } else if (act === 'revert') {
      state.editDraft = file.content ?? '';
      state.dirty = false;
      const activeTab = getActiveTab();
      if (activeTab) {
        activeTab.editDraft = state.editDraft;
        activeTab.dirty = false;
      }
      renderViewerPane();
      renderStatusbar();
    } else if (act === 'toggle-md-preview') {
      if (state.viewerMode === 'preview') {
        state.viewerMode = isFileEditable(file) ? 'edit' : 'code';
        const activeTab = getActiveTab();
        if (activeTab) activeTab.viewerMode = state.viewerMode;
        renderViewerPane();
      } else {
        void loadCurrentPreview('markdown');
      }
    } else if (act === 'toggle-table-preview') {
      if (state.viewerMode === 'table') {
        state.viewerMode = isFileEditable(file) ? 'edit' : 'code';
        const activeTab = getActiveTab();
        if (activeTab) activeTab.viewerMode = state.viewerMode;
        renderViewerPane();
      } else {
        void loadCurrentPreview(file.ext === '.tsv' ? 'tsv' : 'csv');
      }
    } else if (act === 'toggle-diff') {
      if (state.viewerMode === 'diff') {
        state.viewerMode = isFileEditable(file) ? 'edit' : 'code';
        const activeTab = getActiveTab();
        if (activeTab) activeTab.viewerMode = state.viewerMode;
        renderViewerPane();
      } else {
        void loadCurrentDiff();
      }
    } else if (act === 'find-in-file') {
      if (findState.open) closeFindWidget(true);
      else openFindWidget({ replace: false });
    } else if (act === 'copy-ref') {
      hideSelectionFloat();
      copyFileAtRef(file);
    } else if (act === 'attach-chat') {
      // Top-right Cite button always cites the entire file; selected code ranges
      // are cited exclusively via the floating chip at the top-right of the selection.
      hideSelectionFloat();
      void attachFileToChat(file, null);
    } else if (act === 'open-native') {
      void openInNativeTab(file.absPath);
    } else if (act === 'load-full') {
      void openFileRel(file.relPath, { maxBytes: 2 * 1024 * 1024, forceReload: true });
    }
  });

  // Double-click any preview tab in the tab bar to pin/keep it open.
  elViewerPane.addEventListener('dblclick', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.closest('[data-tab-close]')) return;
    const tabEl = target.closest<HTMLElement>('.editor-tab[data-tab-abs]');
    if (tabEl?.dataset.tabAbs) {
      lastTabClick = null;
      activateTab(tabEl.dataset.tabAbs, { keepOpen: true });
    }
  });

  // Statusbar font size & branch switcher controls
  elStatusbar.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-status-act]');
    if (!btn) return;
    const act = btn.dataset.statusAct;
    if (act === 'font-inc') void updatePrefs({ fontSize: Math.min(20, state.prefs.fontSize + 1) }, false);
    else if (act === 'font-dec') void updatePrefs({ fontSize: Math.max(10, state.prefs.fontSize - 1) }, false);
    else if (act === 'toggle-branches') toggleBranchPopover('bottom');
  });

  // Overlay events (settings popover, branch switcher, context menu, modals)
  elOverlay.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;

    const branchPick = target.closest<HTMLElement>('[data-branch-pick]');
    if (branchPick?.dataset.branchPick) {
      switchGitBranch(branchPick.dataset.branchPick, {
        kind: (branchPick.dataset.branchKind as 'local' | 'remote') || 'local',
      });
      return;
    }

    const branchCreate = target.closest<HTMLElement>('[data-branch-create]');
    if (branchCreate?.dataset.branchCreate) {
      switchGitBranch(branchCreate.dataset.branchCreate, { create: true });
      return;
    }

    const branchAct = target.closest<HTMLElement>('[data-branch-act]')?.dataset.branchAct;
    if (branchAct) {
      if (branchAct === 'refresh') {
        void loadGitBranches();
      } else if (branchAct === 'open-changes') {
        state.branchOpen = false;
        state.paneTab = 'changes';
        state.showViewerInCompact = false;
        syncCompactClass();
        renderTopbar();
        renderStatusbar();
        renderOverlay();
        void loadChangedFiles(true);
      }
      return;
    }

    const ignoreBtn = target.closest<HTMLElement>('[data-pref-ignore]');
    if (ignoreBtn) {
      const mode = ignoreBtn.dataset.prefIgnore as IgnoreMode;
      const needsReload = state.prefs.ignoreMode === 'hide' || mode === 'hide';
      void updatePrefs({ ignoreMode: mode }, needsReload);
      return;
    }

    const codeThemeBtn = target.closest<HTMLElement>('[data-pref-code-theme]');
    if (codeThemeBtn) {
      void updatePrefs({ codeTheme: codeThemeBtn.dataset.prefCodeTheme as CodeTheme }, false);
      return;
    }

    const folderThemeBtn = target.closest<HTMLElement>('[data-pref-folder-theme]');
    if (folderThemeBtn) {
      void updatePrefs({ folderTheme: folderThemeBtn.dataset.prefFolderTheme as FolderTheme }, false);
      return;
    }

    const folderStyleBtn = target.closest<HTMLElement>('[data-pref-folder-style]');
    if (folderStyleBtn) {
      void updatePrefs({ folderStyle: folderStyleBtn.dataset.prefFolderStyle as FolderStyle }, false);
      return;
    }

    const updAct = target.closest<HTMLElement>('[data-upd-act]')?.dataset.updAct;
    if (updAct) {
      if (updAct === 'check-now') {
        void checkForPluginUpdate(true);
      } else if (updAct === 'upgrade-now') {
        void startAutoUpgrade();
      }
      return;
    }

    const langBtn = target.closest<HTMLElement>('[data-pref-lang]');
    if (langBtn) {
      void updatePrefs({ lang: langBtn.dataset.prefLang as 'zh' | 'en' }, false);
      return;
    }

    const edCtxBtn = target.closest<HTMLElement>('[data-ed-ctx]');
    if (edCtxBtn && state.contextMenu?.kind === 'editor') {
      const m = state.contextMenu;
      const act = edCtxBtn.dataset.edCtx;
      state.contextMenu = null;
      renderOverlay();
      if (act === 'cite-sel') {
        attachFileToChat(m.file, { text: m.selection, lineRange: m.lineRange });
      } else if (act === 'cite-file') {
        attachFileToChat(m.file, null);
      } else if (act === 'copy-ref') {
        void copyText(buildCopyRefText({ relPath: m.file.relPath, selection: m.selection, lineRange: m.lineRange }));
      } else if (act === 'copy-sel') {
        void copyText(m.selection);
      } else if (act === 'clear-cited') {
        void clearAllCitedContext();
      }
      return;
    }

    const tabCtxBtn = target.closest<HTMLElement>('[data-tab-ctx]');
    if (tabCtxBtn && state.contextMenu?.kind === 'tab') {
      const targetAbs = state.contextMenu.absPath;
      const act = tabCtxBtn.dataset.tabCtx;
      state.contextMenu = null;
      renderOverlay();
      const idx = state.openTabs.findIndex((x) => x.absPath === targetAbs);
      const tab = idx >= 0 ? state.openTabs[idx] : undefined;
      if (!tab) return;
      if (act === 'close') closeTab(targetAbs);
      else if (act === 'close-others') closeTabsBatch(state.openTabs.filter((x) => x.absPath !== targetAbs).map((x) => x.absPath));
      else if (act === 'close-right') closeTabsBatch(state.openTabs.slice(idx + 1).map((x) => x.absPath));
      else if (act === 'close-all') closeTabsBatch(state.openTabs.map((x) => x.absPath));
      else if (act === 'keep-open') promoteTabToKept(targetAbs);
      else if (act === 'attach-chat') attachFileToChat(tab.file, null);
      else if (act === 'clear-cited') void clearAllCitedContext();
      else if (act === 'copy-rel') void copyText(`@${tab.relPath}`);
      else if (act === 'copy-abs') void copyText(tab.absPath);
      return;
    }

    const ctxBtn = target.closest<HTMLElement>('[data-ctx]');
    if (ctxBtn && state.contextMenu?.kind === 'tree') {
      const entry = state.contextMenu.entry;
      const act = ctxBtn.dataset.ctx;
      state.contextMenu = null;
      renderOverlay();
      if (act === 'native') void openInNativeTab(entry.absPath);
      else if (act === 'attach-chat') attachEntryToChat(entry);
      else if (act === 'clear-cited') void clearAllCitedContext();
      else if (act === 'new-file') startCreateInTarget('file', entry.relPath);
      else if (act === 'new-folder') startCreateInTarget('dir', entry.relPath);
      else if (act === 'rename') startRename(entry);
      else if (act === 'move') {
        state.modal = { kind: 'move', entry };
        renderOverlay();
      } else if (act === 'duplicate') void submitDuplicateEntry(entry);
      else if (act === 'copy-rel') void copyText(`@${entry.relPath}`);
      else if (act === 'copy-abs') void copyText(entry.absPath);
      else if (act === 'delete') {
        state.modal = { kind: 'delete', entry };
        renderOverlay();
      }
      return;
    }

    const modalAct = target.closest<HTMLElement>('[data-modal-act]')?.dataset.modalAct;
    if (modalAct) {
      const modal = state.modal;
      if (modalAct === 'cancel') {
        state.modal = null;
        renderOverlay();
      } else if (modalAct === 'confirm-delete' && modal?.kind === 'delete') {
        void submitDeleteEntry(modal.entry, modal.childCount !== undefined);
      } else if (modalAct === 'confirm-move' && modal?.kind === 'move') {
        const inp = elOverlay.querySelector<HTMLInputElement>('#move-modal-input');
        const val = inp?.value ?? '';
        state.modal = null;
        renderOverlay();
        void submitRenameEntry(modal.entry, val, true);
      } else if (modalAct === 'confirm-save' && modal?.kind === 'unsaved') {
        const cb = modal.onDiscard;
        state.modal = null;
        renderOverlay();
        void saveCurrentFile().then((ok) => {
          if (ok) cb();
        });
      } else if (modalAct === 'confirm-discard' && modal?.kind === 'unsaved') {
        const cb = modal.onDiscard;
        state.modal = null;
        state.editDraft = state.openFile?.content ?? '';
        state.dirty = false;
        const activeTab = getActiveTab();
        if (activeTab) {
          activeTab.editDraft = state.editDraft;
          activeTab.dirty = false;
        }
        renderOverlay();
        renderViewerPane();
        cb();
      } else if (modalAct === 'conflict-reload' && state.openFile) {
        state.modal = null;
        state.dirty = false;
        renderOverlay();
        void openFileRel(state.openFile.relPath, { forceReload: true });
      } else if (modalAct === 'conflict-force') {
        state.modal = null;
        renderOverlay();
        void saveCurrentFile(true);
      }
      return;
    }

    if (target.dataset.modalClose === '1') {
      state.modal = null;
      renderOverlay();
    }
  });

  elOverlay.addEventListener('change', (ev) => {
    const target = ev.target as HTMLInputElement | HTMLSelectElement;
    if (target.dataset.prefBool) {
      const key = target.dataset.prefBool as keyof UserPrefs;
      const checked = (target as HTMLInputElement).checked;
      const reload = key === 'showHidden' || key === 'showGitDir' || key === 'foldersFirst';
      void updatePrefs({ [key]: checked } as Partial<UserPrefs>, reload);
    } else if (target.id === 'sort-by-select') {
      void updatePrefs({ sortBy: target.value as SortBy }, true);
    } else if (target.id === 'sort-dir-select') {
      void updatePrefs({ sortDir: target.value as SortDir }, true);
    } else if (target.id === 'ignore-opacity-range') {
      void updatePrefs({ ignoreOpacity: Number(target.value) }, false);
    }
  });

  elOverlay.addEventListener('input', (ev) => {
    const target = ev.target as HTMLInputElement;
    if (target.id === 'ignore-opacity-range') {
      state.prefs.ignoreOpacity = Number(target.value);
      applyStyleVars();
      const label = target.nextElementSibling;
      if (label) label.textContent = `${Math.round(state.prefs.ignoreOpacity * 100)}%`;
    } else if (target.id === 'branch-filter-input') {
      state.branchFilter = target.value;
      state.branchError = '';
      renderOverlay();
    }
  });

  elOverlay.addEventListener('keydown', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.id === 'branch-filter-input') {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        const q = state.branchFilter.trim();
        if (!q) return;
        const exact = state.branches.find((b) => b.name === q);
        if (exact) {
          switchGitBranch(exact.name, { kind: exact.kind });
          return;
        }
        const filtered = state.branches.filter((b) => b.name.toLowerCase().includes(q.toLowerCase()));
        if (filtered.length === 1) {
          switchGitBranch(filtered[0].name, { kind: filtered[0].kind });
        } else if (!/\s/.test(q) && !q.startsWith('-')) {
          switchGitBranch(q, { create: true });
        }
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        state.branchOpen = false;
        renderTopbar();
        renderStatusbar();
        renderOverlay();
      }
      return;
    }
    if (ev.key === 'Enter' && state.modal?.kind === 'move') {
      ev.preventDefault();
      const inp = elOverlay.querySelector<HTMLInputElement>('#move-modal-input');
      const entry = state.modal.entry;
      const val = inp?.value ?? '';
      state.modal = null;
      renderOverlay();
      void submitRenameEntry(entry, val, true);
    } else if (ev.key === 'Escape' && state.modal) {
      ev.preventDefault();
      state.modal = null;
      renderOverlay();
    }
  });

  // Dismiss popover / context menu / floating cite chip / tooltip when clicking outside
  document.addEventListener('mousedown', (ev) => {
    hideTooltip();
    const target = ev.target as HTMLElement;
    if (elSelFloat && !target.closest('#sel-float-btn')) {
      hideSelectionFloat();
    }
    if (state.contextMenu && !target.closest('#ctx-menu')) {
      state.contextMenu = null;
      renderOverlay();
    }
    if (state.settingsOpen && !target.closest('#settings-popover') && !target.closest('[data-action="toggle-settings"]')) {
      state.settingsOpen = false;
      renderTopbar();
      renderOverlay();
    }
    if (
      state.branchOpen &&
      !target.closest('#branch-popover') &&
      !target.closest('[data-action="toggle-branches"]') &&
      !target.closest('[data-status-act="toggle-branches"]')
    ) {
      state.branchOpen = false;
      renderTopbar();
      renderStatusbar();
      renderOverlay();
    }
  });

  // Show floating cite chip at top-right of selected code after drag or double/triple click.
  window.addEventListener('mouseup', (ev) => {
    const wasCodeDrag = pointerDownInCode;
    pointerDownInCode = false;
    if (ev.button !== 0 || !wasCodeDrag) return;
    if (!state.openFile || state.contextMenu || state.modal) return;
    requestAnimationFrame(() => updateSelectionFloat());
  });

  window.addEventListener('resize', hideSelectionFloat);
  window.addEventListener('blur', hideSelectionFloat);

  // Global keyboard shortcuts (strictly OS-aware via single shortcut definition)
  window.addEventListener('keydown', (ev) => {
    hideTooltip();
    if (matchShortcut(ev, 'find', IS_MAC) && canSearchActiveFile() && (!state.compact || state.showViewerInCompact)) {
      ev.preventDefault();
      openFindWidget({ replace: false });
    } else if (matchShortcut(ev, 'replace', IS_MAC) && canSearchActiveFile() && (!state.compact || state.showViewerInCompact)) {
      ev.preventDefault();
      openFindWidget({ replace: isActiveEditorMounted() });
    } else if (findState.open && matchShortcut(ev, 'findNext', IS_MAC)) {
      ev.preventDefault();
      stepFindMatch(1);
    } else if (findState.open && matchShortcut(ev, 'findPrev', IS_MAC)) {
      ev.preventDefault();
      stepFindMatch(-1);
    } else if (matchShortcut(ev, 'globalSearch', IS_MAC)) {
      ev.preventDefault();
      hideSelectionFloat();
      state.paneTab = 'search';
      state.showViewerInCompact = false;
      syncCompactClass();
      renderTreePane();
      requestAnimationFrame(() => elTreePane.querySelector<HTMLInputElement>('#global-search-input')?.focus());
    } else if (matchShortcut(ev, 'save', IS_MAC) && state.openFile) {
      ev.preventDefault();
      if (state.dirty) void saveCurrentFile();
    } else if (ev.key === 'Escape' && (state.modal || state.contextMenu || state.settingsOpen || state.branchOpen || elSelFloat)) {
      hideSelectionFloat();
      state.modal = null;
      state.contextMenu = null;
      state.settingsOpen = false;
      state.branchOpen = false;
      renderTopbar();
      renderStatusbar();
      renderOverlay();
    } else if (ev.key === 'Escape' && findState.open) {
      ev.preventDefault();
      closeFindWidget(true);
    }
  });

  window.addEventListener('beforeunload', (ev) => {
    if (hasAnyUnsavedTab()) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  });

  // Live Git synchronization: refresh immediately on tab return/focus and gently while visible.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void syncGitState({ immediate: true });
    }
  });
  window.addEventListener('focus', () => {
    void syncGitState();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      void syncGitState();
    }
  }, GIT_SYNC_INTERVAL_MS);
}

// ---------------------------------------------------------------------------
// App bootstrap over MCP App transport
// ---------------------------------------------------------------------------

export async function startFileTreeApp(transport: FileTreeTransport): Promise<void> {
  activeTransport = transport;
  mountShell();
  applyStyleVars();

  const connectPromise = transport.connect({
    onLoading: () => {
      state.loadingRoot = true;
      renderTreePane();
    },
    onBootstrap: (payload) => {
      hydrateBootstrap(payload);
    },
    onWorkspaceChange: (fsPath) => {
      if (fsPath && fsPath !== state.root && !hasAnyUnsavedTab()) {
        void switchRoot(fsPath);
      }
    },
    onError: (message) => {
      state.loadingRoot = false;
      if (!state.bootstrapped) state.bootError = message;
      showToast(message, 'err');
      renderAll();
    },
    onCapabilitiesChange: () => {
      state.canUpdateContext = transport.canAttachToChat();
      state.canOpenNative = transport.canOpenNativeFile();
      if (state.openFile) renderViewerPane();
    },
    onAttachedChange: () => {
      if (state.contextMenu) renderOverlay();
    },
    onStaleRefresh: () => {
      if (state.root) void refreshExpandedDirs(true, true);
    },
  });

  // Skip an empty "Loading…" first paint when server-inlined SSR bootstrap already hydrated Frame 1.
  if (!state.bootstrapped) {
    renderAll();
  }

  await connectPromise;

  // Silently pre-warm editor CSS + syntax keyword dictionaries right after Frame 1 paints
  // so opening the first code file still highlights in 0 ms while keeping initial HTML slim.
  setTimeout(() => {
    if (state.bootstrapped) {
      void ensureEditorAssetsLoaded();
    }
  }, 100);

  // Resume tracking any in-flight background upgrade if the pane was reopened mid-upgrade.
  setTimeout(() => {
    if (!state.bootstrapped) return;
    void callAction<UpgradeStatus>('upgrade_status', {})
      .then((st) => {
        if (st.phase === 'downloading' || st.phase === 'installing') {
          handleUpgradeStatusUpdate(st);
        }
      })
      .catch(() => {});
  }, 350);

  // Non-blocking background release check (delayed so initial paint & interaction stay at 0 ms cost).
  setTimeout(() => {
    if (state.bootstrapped && state.prefs.autoCheckUpdates && state.upgradePhase === 'idle') {
      void checkForPluginUpdate(false);
    }
  }, 1500);
}
