/**
 * FileTree shared frontend controller.
 *
 * Pure TypeScript + fine-grained DOM rendering with a pluggable transport
 * (zero-bloat loopback HTTP Sidecar or MCP App). Zero framework overhead,
 * exact Git-ignore visual styling, lazy tree browsing, search, viewing, editing, and CRUD.
 */

import {
  escapeHtml,
  getLanguageDisplayName,
  renderDiffHtml,
  renderEditorHighlightHtml,
  renderHighlightedCode,
  renderMarkdownPreview,
} from './highlight.js';
import { getMessages, type Messages } from './i18n.js';
import { fileIconHtml, ICONS } from './icons.js';
import type { ChatAttachPayload, FileTreeTransport } from './transport.js';
import type {
  ChangedFileItem,
  CodeTheme,
  DirListing,
  FileReadResult,
  FolderStyle,
  FolderTheme,
  GitSummary,
  IgnoreMode,
  SearchContentMatch,
  SearchFileMatch,
  SortBy,
  SortDir,
  TreeEntry,
  UserPrefs,
  WorkspaceItem,
} from './types.js';

interface VisibleRow {
  entry: TreeEntry;
  depth: number;
  parentRel: string;
}

type ModalState =
  | { kind: 'delete'; entry: TreeEntry; childCount?: number }
  | { kind: 'move'; entry: TreeEntry }
  | { kind: 'unsaved'; onDiscard: () => void }
  | { kind: 'conflict' };

type InlineOp =
  | { kind: 'rename'; entry: TreeEntry; depth: number }
  | { kind: 'create_file' | 'create_dir'; parentRel: string; depth: number };

interface ContextMenuState {
  x: number;
  y: number;
  entry: TreeEntry;
}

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
  wordWrap: false,
  fontSize: 12.5,
  lastRoot: '',
  recentRoots: [],
  pinnedRoots: [],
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

const state = {
  bootstrapped: false,
  loadingRoot: true,
  bootError: '',
  root: '',
  workspaces: [] as WorkspaceItem[],
  prefs: { ...DEFAULT_PREFS } as UserPrefs,
  git: { ...EMPTY_GIT } as GitSummary,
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
  openFile: null as FileReadResult | null,
  loadingFile: false,
  viewerMode: 'code' as 'code' | 'edit' | 'preview' | 'diff',
  editDraft: '',
  dirty: false,
  saving: false,
  cursorLine: 1,
  cursorCol: 1,
  highlightLine: undefined as number | undefined,
  diffData: null as { relPath: string; hasDiff: boolean; diff: string; truncated: boolean } | null,
  loadingDiff: false,
  settingsOpen: false,
  contextMenu: null as ContextMenuState | null,
  modal: null as ModalState | null,
  inlineOp: null as InlineOp | null,
  compact: false,
  showViewerInCompact: false,
  canUpdateContext: false,
  canOpenNative: false,
  visibleRows: [] as VisibleRow[],
};

let searchTimer: ReturnType<typeof setTimeout> | null = null;
let toastSeq = 0;

// DOM container refs
let elShell!: HTMLDivElement;
let elTopbar!: HTMLDivElement;
let elTreePane!: HTMLDivElement;
let elSash!: HTMLDivElement;
let elViewerPane!: HTMLDivElement;
let elStatusbar!: HTMLDivElement;
let elOverlay!: HTMLDivElement;
let elToasts!: HTMLDivElement;

function t(): Messages {
  return getMessages(state.prefs.lang);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  rootStyle.setProperty('--code-line-height', `${Math.round(state.prefs.fontSize * 1.55)}px`);
  document.documentElement.dataset.codeTheme = state.prefs.codeTheme || 'one';
  document.documentElement.dataset.folderTheme = state.prefs.folderTheme || 'semantic';
}

function showToast(msg: string, kind: 'ok' | 'err' | 'info' = 'info'): void {
  const id = ++toastSeq;
  const node = document.createElement('div');
  node.className = `toast ${kind}`;
  node.textContent = msg;
  node.dataset.toastId = String(id);
  elToasts.appendChild(node);
  setTimeout(() => {
    node.remove();
  }, kind === 'err' ? 4200 : 2400);
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showToast(t().toastCopied, 'ok');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(t().toastCopied, 'ok');
    } catch {
      showToast('Clipboard unavailable', 'err');
    } finally {
      ta.remove();
    }
  }
}

async function callAction<T = Record<string, unknown>>(action: string, args: Record<string, unknown>): Promise<T> {
  return activeTransport.call<T>(action, args);
}

function guardUnsaved(action: () => void): void {
  if (state.dirty && state.openFile) {
    state.modal = { kind: 'unsaved', onDiscard: action };
    renderOverlay();
    return;
  }
  action();
}

function isFileEditable(file: FileReadResult | null): boolean {
  if (!file) return false;
  return (
    !file.readonly &&
    !file.truncated &&
    (file.fileKind === 'text' || (file.fileKind === 'image' && file.ext === '.svg' && file.content !== undefined))
  );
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
  const listing = payload.listing as DirListing;

  state.bootstrapped = true;
  state.loadingRoot = false;
  state.bootError = '';
  state.root = root;
  state.workspaces = workspaces;
  state.prefs = prefs;
  state.git = listing?.git ?? { ...EMPTY_GIT };
  state.dirCache.clear();
  if (listing) state.dirCache.set('', listing);
  state.expanded = new Set(['']);
  state.selectedPath = '';
  state.inlineOp = null;
  state.contextMenu = null;
  state.changedFiles = [];
  state.openFile = null;
  state.dirty = false;
  state.diffData = null;
  state.showViewerInCompact = false;

  applyStyleVars();
  const folderName = root.split('/').filter(Boolean).pop() || '';
  activeTransport.setTabTitle(folderName ? `FileTree · ${folderName}` : 'FileTree');
  renderAll();

  const initialFileRel = typeof payload.initialFileRel === 'string' ? payload.initialFileRel : '';
  if (initialFileRel) {
    void revealAndOpenFile(initialFileRel);
  }
}

async function switchRoot(newRoot: string): Promise<void> {
  const trimmed = newRoot.trim();
  if (!trimmed) return;
  guardUnsaved(async () => {
    state.dirty = false;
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

async function loadDir(relPath: string, opts: { limit?: number; forceGitRefresh?: boolean } = {}): Promise<void> {
  state.loadingDirs.add(relPath);
  if (relPath === '') renderTreePane();
  try {
    const res = await callAction<{ listing: DirListing }>('list_dir', {
      root: state.root,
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
    state.dirCache.set(relPath, res.listing);
    state.git = res.listing.git;
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    state.loadingDirs.delete(relPath);
    renderTopbar();
    renderTreePane();
    renderStatusbar();
  }
}

async function refreshExpandedDirs(forceGitRefresh = true): Promise<void> {
  const targets = [...state.expanded];
  if (!targets.includes('')) targets.unshift('');
  await loadDir('', { forceGitRefresh });
  const subTargets = targets.filter((p) => p !== '');
  await Promise.all(subTargets.map((p) => loadDir(p, { forceGitRefresh: false })));
  if (state.paneTab === 'changes') {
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

async function revealAndOpenFile(relPath: string, highlightLine?: number): Promise<void> {
  const parts = relPath.split('/').filter(Boolean);
  let cur = '';
  for (let i = 0; i < parts.length - 1; i++) {
    cur = cur ? `${cur}/${parts[i]}` : parts[i];
    state.expanded.add(cur);
    if (!state.dirCache.has(cur)) {
      await loadDir(cur);
    }
  }
  state.selectedPath = relPath;
  renderTreePane();
  await openFileRel(relPath, { highlightLine });
}

async function openFileRel(
  relPath: string,
  opts: { maxBytes?: number; highlightLine?: number; keepMode?: boolean; forceMode?: 'code' | 'edit' } = {},
): Promise<void> {
  const execute = async () => {
    state.loadingFile = true;
    state.dirty = false;
    state.diffData = null;
    state.highlightLine = opts.highlightLine;
    if (state.compact) state.showViewerInCompact = true;
    syncCompactClass();
    renderViewerPane();
    renderStatusbar();
    try {
      const res = await callAction<{ file: FileReadResult }>('read_file', {
        root: state.root,
        relPath,
        maxBytes: opts.maxBytes,
      });
      state.openFile = res.file;
      state.editDraft = res.file.content ?? '';
      state.dirty = false;
      state.cursorLine = opts.highlightLine ?? 1;
      state.cursorCol = 1;
      if (opts.forceMode === 'code') {
        state.viewerMode = 'code';
      } else if (opts.forceMode === 'edit' && isFileEditable(res.file)) {
        state.viewerMode = 'edit';
      } else if (!opts.keepMode) {
        if (res.file.fileKind === 'text' && !res.file.readonly && !res.file.truncated) {
          state.viewerMode = 'edit';
        } else {
          state.viewerMode = 'code';
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'err');
    } finally {
      state.loadingFile = false;
      renderViewerPane();
      renderStatusbar();
      if (opts.highlightLine) {
        const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
        if (ta) {
          const lineHeight = Math.round(state.prefs.fontSize * 1.55);
          ta.scrollTop = Math.max(0, (opts.highlightLine - 4) * lineHeight);
          const hl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
          const gt = elViewerPane.querySelector<HTMLDivElement>('#editor-gutter');
          if (hl) hl.scrollTop = ta.scrollTop;
          if (gt) gt.scrollTop = ta.scrollTop;
        } else {
          const lineEl = elViewerPane.querySelector(`.code-line[data-line="${opts.highlightLine}"]`);
          lineEl?.scrollIntoView({ block: 'center' });
        }
      }
    }
  };

  if (state.openFile?.relPath === relPath && state.dirty && !opts.maxBytes) {
    if (state.compact) {
      state.showViewerInCompact = true;
      syncCompactClass();
    }
    return;
  }

  if (state.openFile?.relPath !== relPath) {
    guardUnsaved(() => {
      void execute();
    });
  } else {
    await execute();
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

async function loadCurrentDiff(): Promise<void> {
  const file = state.openFile;
  if (!file) return;
  state.viewerMode = 'diff';
  state.loadingDiff = true;
  renderViewerPane();
  try {
    const res = await callAction<{ relPath: string; hasDiff: boolean; diff: string; truncated: boolean }>(
      'git_diff',
      { root: state.root, relPath: file.relPath },
    );
    state.diffData = res;
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    state.loadingDiff = false;
    renderViewerPane();
  }
}

async function loadChangedFiles(forceRefresh = true): Promise<void> {
  state.loadingChanges = true;
  renderTreePane();
  try {
    const res = await callAction<{ git: GitSummary; files: ChangedFileItem[] }>('git_changed', {
      root: state.root,
      forceRefresh,
    });
    state.git = res.git;
    state.changedFiles = res.files;
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    state.loadingChanges = false;
    renderTopbar();
    renderTreePane();
    renderStatusbar();
  }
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

async function togglePinCurrentRoot(): Promise<void> {
  if (!state.root) return;
  try {
    const res = await callAction<{ prefs: UserPrefs; workspaces: WorkspaceItem[] }>('toggle_pin', {
      root: state.root,
    });
    state.prefs = res.prefs;
    state.workspaces = res.workspaces;
    renderTopbar();
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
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
      await revealAndOpenFile(res.created.relPath);
      state.viewerMode = 'edit';
      renderViewerPane();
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
    // Remap all expanded descendant folders and drop stale dirCache keys under the moved path.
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
    state.selectedPath = res.renamed.newRel;
    await refreshExpandedDirs(true);
    if (state.openFile?.relPath === entry.relPath) {
      if (state.dirty) {
        // Keep unsaved draft intact while updating path metadata so Save writes to the renamed file.
        state.openFile.relPath = res.renamed.newRel;
        state.openFile.absPath = res.renamed.absPath;
        state.openFile.name = res.renamed.newRel.split('/').pop() || state.openFile.name;
        renderViewerPane();
      } else {
        await openFileRel(res.renamed.newRel, { keepMode: true });
      }
    } else if (state.openFile && state.openFile.relPath.startsWith(oldPrefix)) {
      const subSuffix = state.openFile.relPath.slice(oldPrefix.length);
      state.openFile.relPath = `${res.renamed.newRel}/${subSuffix}`;
      state.openFile.absPath = `${res.renamed.absPath}/${subSuffix}`;
      renderViewerPane();
    }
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
    if (state.openFile && (state.openFile.relPath === entry.relPath || state.openFile.relPath.startsWith(`${entry.relPath}/`))) {
      state.openFile = null;
      state.dirty = false;
      state.showViewerInCompact = false;
      syncCompactClass();
      renderViewerPane();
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
      const endLine = ta.value.slice(0, end).split('\n').length;
      return { text: selected, lineRange: [startLine, endLine] };
    }
  }
  const domSel = window.getSelection()?.toString() ?? '';
  if (domSel.trim()) {
    return { text: domSel };
  }
  return null;
}

function syncAttachButtonState(): void {
  const file = state.openFile;
  if (!file) return;
  const btn = elViewerPane.querySelector<HTMLButtonElement>('[data-vact="attach-chat"]');
  if (!btn) return;
  const isAttached = activeTransport.getAttachedPaths().has(file.absPath);
  btn.classList.toggle('attached', isAttached);
  btn.title = isAttached ? t().detachFromChat : t().attachToChat;
}

async function runAttachPayload(payload: ChatAttachPayload): Promise<void> {
  try {
    const outcome = await activeTransport.toggleAttachToChat(payload);
    if (outcome === 'attached') {
      showToast(t().toastAttached(payload.name), 'ok');
    } else if (outcome === 'updated') {
      showToast(t().toastAttachedUpdated(payload.name), 'ok');
    } else if (outcome === 'detached') {
      showToast(t().toastDetached(payload.name), 'info');
    } else {
      await copyText(payload.absPath);
      showToast(t().toastAttachUnsupported, 'info');
    }
    syncAttachButtonState();
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  }
}

async function attachFileToChat(file: FileReadResult): Promise<void> {
  const liveContent =
    state.openFile?.absPath === file.absPath && (state.viewerMode === 'edit' || state.dirty)
      ? state.editDraft
      : file.content;
  const sel = state.openFile?.absPath === file.absPath ? getActiveViewerSelection() : null;
  await runAttachPayload({
    absPath: file.absPath,
    relPath: file.relPath,
    name: file.name,
    fileKind: file.fileKind,
    size: file.size,
    content: liveContent,
    selection: sel?.text,
    lineRange: sel?.lineRange,
  });
}

async function attachEntryToChat(entry: TreeEntry): Promise<void> {
  if (state.openFile?.absPath === entry.absPath) {
    await attachFileToChat(state.openFile);
    return;
  }
  if (activeTransport.getAttachedPaths().has(entry.absPath)) {
    await runAttachPayload({
      absPath: entry.absPath,
      relPath: entry.relPath,
      name: entry.name,
      fileKind: 'text',
      size: entry.size,
    });
    return;
  }
  try {
    const res = await callAction<{ file: FileReadResult }>('read_file', {
      root: state.root,
      relPath: entry.relPath,
    });
    await attachFileToChat(res.file);
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  }
}

async function downloadTreeEntry(entry: TreeEntry): Promise<void> {
  try {
    const isDirtyOpen =
      state.openFile?.absPath === entry.absPath &&
      state.dirty &&
      state.openFile.fileKind === 'text';
    const res = await activeTransport.downloadEntry(
      state.root,
      entry.relPath,
      isDirtyOpen ? { inlineContent: state.editDraft, filename: entry.name } : undefined,
    );
    showToast(t().toastDownloaded(res.filename), 'ok');
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  }
}

async function downloadOpenFile(file: FileReadResult): Promise<void> {
  try {
    const isDirtyText = state.dirty && (file.fileKind === 'text' || file.ext === '.svg');
    const res = await activeTransport.downloadEntry(
      state.root,
      file.relPath,
      isDirtyText
        ? {
            inlineContent: state.editDraft,
            filename: file.name,
            mimeType: file.ext === '.svg' ? 'image/svg+xml; charset=utf-8' : 'text/plain; charset=utf-8',
          }
        : undefined,
    );
    showToast(t().toastDownloaded(res.filename), 'ok');
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), 'err');
  }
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

function renderAll(): void {
  syncCompactClass();
  renderTopbar();
  renderTreePane();
  renderViewerPane();
  renderStatusbar();
  renderOverlay();
}

function renderTopbar(): void {
  const msg = t();
  const isPinned = state.prefs.pinnedRoots.includes(state.root);

  const grouped = {
    pinned: state.workspaces.filter((w) => state.prefs.pinnedRoots.includes(w.path)),
    projects: state.workspaces.filter((w) => w.source === 'antigravity' && !state.prefs.pinnedRoots.includes(w.path)),
    recent: state.workspaces.filter((w) => w.source !== 'antigravity' && !state.prefs.pinnedRoots.includes(w.path)),
  };

  const renderOpt = (w: WorkspaceItem) =>
    `<option value="${escapeHtml(w.path)}" ${w.path === state.root ? 'selected' : ''}>${escapeHtml(w.name)}${w.exists ? '' : ' (missing)'}</option>`;

  let optionsHtml = '';
  const hasCurrent = state.workspaces.some((w) => w.path === state.root);
  if (state.root && !hasCurrent) {
    const base = state.root.split('/').filter(Boolean).pop() || state.root;
    optionsHtml += `<option value="${escapeHtml(state.root)}" selected>${escapeHtml(base)}</option>`;
  }
  if (grouped.pinned.length) {
    optionsHtml += `<optgroup label="${escapeHtml(msg.workspaceGroupPinned)}">${grouped.pinned.map(renderOpt).join('')}</optgroup>`;
  }
  if (grouped.projects.length) {
    optionsHtml += `<optgroup label="${escapeHtml(msg.workspaceGroupProjects)}">${grouped.projects.map(renderOpt).join('')}</optgroup>`;
  }
  if (grouped.recent.length) {
    optionsHtml += `<optgroup label="${escapeHtml(msg.workspaceGroupRecent)}">${grouped.recent.map(renderOpt).join('')}</optgroup>`;
  }

  const gitPillHtml = state.git.isRepo
    ? `<button class="git-pill${state.git.changedCount > 0 ? ' has-changes' : ''}" data-action="open-changes" title="${escapeHtml(state.git.repoRoot)}">
        ${ICONS.gitBranch}
        <span>${escapeHtml(state.git.branch)}</span>
        ${state.git.changedCount > 0 ? `<span class="git-count">${state.git.changedCount}</span>` : ''}
      </button>`
    : '';

  elTopbar.innerHTML = `
    <div class="ws-picker">
      <select class="ws-select" id="ws-select" title="${escapeHtml(msg.switchWorkspace)}">
        ${optionsHtml}
      </select>
      <div class="path-input-wrap">
        <input class="path-input" id="path-input" type="text" value="${escapeHtml(state.root)}" placeholder="${escapeHtml(msg.openPathPlaceholder)}" spellcheck="false" />
        <button class="icon-btn" data-action="parent-dir" title="${escapeHtml(msg.parentDir)}">${ICONS.up}</button>
      </div>
    </div>
    ${gitPillHtml}
    <button class="icon-btn${isPinned ? ' pinned' : ''}" data-action="toggle-pin" title="${escapeHtml(isPinned ? msg.unpinRoot : msg.pinRoot)}">${ICONS.pin}</button>
    <button class="icon-btn${state.settingsOpen ? ' active' : ''}" data-action="toggle-settings" title="${escapeHtml(msg.settings)}">${ICONS.sliders}</button>
  `;
}

function renderInlineCreateRow(op: Extract<InlineOp, { kind: 'create_file' | 'create_dir' }>): string {
  const msg = t();
  const guides = Array.from({ length: op.depth }, () => '<span class="indent-guide"></span>').join('');
  const icon =
    op.kind === 'create_dir'
      ? state.prefs.folderStyle === 'outline'
        ? ICONS.folderOutlineClosed
        : ICONS.folderClosed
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
    ? `<span class="chev-slot">${state.loadingDirs.has(entry.relPath) ? '·' : isExpanded ? ICONS.chevronDown : ICONS.chevronRight}</span>`
    : '<span class="chev-slot"></span>';

  let gitDecor = '';
  if (state.prefs.showGitStatus) {
    if (entry.gitStatus) {
      gitDecor = `<span class="git-badge gs-${entry.gitStatus.kind}">${escapeHtml(entry.gitStatus.code)}</span>`;
    } else if (isFolder && entry.gitDirStatus) {
      gitDecor = `<span class="git-dir-dot gs-${entry.gitDirStatus}"></span>`;
    }
  }
  const ignoredTag =
    entry.ignored && state.prefs.ignoreMode === 'normal'
      ? `<span class="pill pill-ignored">${escapeHtml(msg.ignoredBadge)}</span>`
      : '';

  const titleParts = [entry.relPath];
  if (entry.ignored) titleParts.push(`[${msg.ignoredBadge}]`);
  if (entry.linkTarget) titleParts.push(`→ ${entry.linkTarget}`);
  if (entry.kind === 'file') titleParts.push(formatBytes(entry.size));

  const folderCreateBtn = isFolder
    ? `<button class="row-mini-btn" data-row-act="new-file" title="${escapeHtml(msg.newFile)}">${ICONS.newFile}</button>`
    : state.canOpenNative
      ? `<button class="row-mini-btn" data-row-act="native" title="${escapeHtml(msg.openNativeTab)}">${ICONS.external}</button>`
      : '';
  const downloadTitle = isFolder ? msg.downloadZip : msg.downloadLocal;

  return `
    <div class="${classes.join(' ')}" data-rel="${escapeHtml(entry.relPath)}" data-kind="${entry.kind}" data-isdir="${isFolder ? '1' : '0'}" title="${escapeHtml(titleParts.join(' · '))}">
      <span class="indent-guides">${guides}</span>
      <div class="row-inner">
        ${chevHtml}
        ${fileIconHtml(entry.name, entry.ext, entry.kind, isExpanded, entry.linkTargetKind, state.prefs.folderStyle)}
        <span class="row-name">${escapeHtml(entry.name)}</span>
        ${ignoredTag}
        ${gitDecor}
      </div>
      <div class="row-hover-actions">
        ${folderCreateBtn}
        <button class="row-mini-btn" data-row-act="download" title="${escapeHtml(downloadTitle)}">${ICONS.download}</button>
        <button class="row-mini-btn" data-row-act="rename" title="${escapeHtml(msg.rename)} (F2)">${ICONS.rename}</button>
        <button class="row-mini-btn danger" data-row-act="delete" title="${escapeHtml(msg.delete)}">${ICONS.trash}</button>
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
        <button class="pane-tab${state.paneTab === 'files' ? ' active' : ''}" data-tab="files">${escapeHtml(msg.tabFiles)}</button>
        <button class="pane-tab${state.paneTab === 'changes' ? ' active' : ''}" data-tab="changes">
          ${escapeHtml(msg.tabChanges)}
          ${state.git.changedCount > 0 ? `<span class="tab-badge">${state.git.changedCount}</span>` : ''}
        </button>
        <button class="pane-tab${state.paneTab === 'search' ? ' active' : ''}" data-tab="search">${escapeHtml(msg.tabSearch)}</button>
      </div>
      <div class="tree-actions">
        <button class="icon-btn" data-action="new-file" title="${escapeHtml(msg.newFile)}">${ICONS.newFile}</button>
        <button class="icon-btn" data-action="new-folder" title="${escapeHtml(msg.newFolder)}">${ICONS.newFolder}</button>
        <button class="icon-btn" data-action="collapse-all" title="${escapeHtml(msg.collapseAll)}">${ICONS.collapseAll}</button>
        <button class="icon-btn" data-action="refresh" title="${escapeHtml(msg.refresh)}">${ICONS.refresh}</button>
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
          ${state.treeFilter ? `<button class="row-mini-btn" data-action="clear-filter">${ICONS.close}</button>` : ''}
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
                <span class="git-badge gs-${f.status.kind}">${escapeHtml(f.status.code)}</span>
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
                    ${m.gitStatus ? `<span class="git-badge gs-${m.gitStatus.kind}">${escapeHtml(m.gitStatus.code)}</span>` : ''}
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
          ${state.searchQuery ? `<button class="row-mini-btn" data-action="clear-search">${ICONS.close}</button>` : ''}
        </div>
        <div class="search-opts">
          <button class="chip-toggle${state.searchMode === 'files' ? ' active' : ''}" data-search-mode="files">${escapeHtml(msg.searchModeFiles)}</button>
          <button class="chip-toggle${state.searchMode === 'content' ? ' active' : ''}" data-search-mode="content">${escapeHtml(msg.searchModeContent)}</button>
          <button class="chip-toggle${state.searchIncludeIgnored ? ' active' : ''}" data-search-toggle="ignored">${escapeHtml(msg.includeIgnored)}</button>
          ${state.searchMode === 'content' ? `<button class="chip-toggle${state.searchCaseSensitive ? ' active' : ''}" data-search-toggle="case">${escapeHtml(msg.caseSensitive)}</button>` : ''}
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

function buildLineNumbers(text: string): string {
  const count = text.length === 0 ? 1 : text.split('\n').length;
  const arr = new Array<string>(count);
  for (let i = 0; i < count; i++) arr[i] = String(i + 1);
  return arr.join('\n');
}

let lastRenderedViewerKey = '';

function renderViewerPane(): void {
  const msg = t();
  const file = state.openFile;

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
  if (sameView) {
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
      const prevCode = elViewerPane.querySelector<HTMLElement>('.code-view, .viewer-body');
      if (prevCode) savedCodeScrollTop = prevCode.scrollTop;
    }
  }

  if (state.loadingFile) {
    lastRenderedViewerKey = '';
    elViewerPane.innerHTML = `<div class="empty-state">${escapeHtml(msg.loading)}</div>`;
    return;
  }

  if (!file) {
    lastRenderedViewerKey = '';
    elViewerPane.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${ICONS.folderOpen}</div>
        <div class="empty-title">${escapeHtml(msg.selectFileHint)}</div>
        <div class="empty-sub">${escapeHtml(msg.selectFileSub)}</div>
        <div class="kbd-hints">
          <span><kbd>Ctrl/⌘ P</kbd> ${escapeHtml(msg.tabSearch)}</span>
          <span><kbd>F2</kbd> ${escapeHtml(msg.rename)}</span>
          <span><kbd>Del</kbd> ${escapeHtml(msg.delete)}</span>
          <span><kbd>Ctrl/⌘ S</kbd> ${escapeHtml(msg.saveBtn)}</span>
        </div>
      </div>
    `;
    return;
  }

  const dirPart = parentOf(file.relPath);
  const dirSegments = dirPart ? dirPart.split('/').filter(Boolean) : [];
  const rootName = state.root.split('/').filter(Boolean).pop() || '/';
  const isMarkdown = file.ext === '.md' || file.ext === '.mdx';
  const canEdit = isFileEditable(file);
  const useHighlightOverlay = state.editDraft.split('\n').length <= 3500;

  const ignoreTitle = file.ignoreRule
    ? msg.ignoredRuleTooltip(file.ignoreRule.source, file.ignoreRule.line, file.ignoreRule.pattern)
    : msg.ignoredBadge;

  const badgesHtml = [
    file.ignored ? `<span class="pill pill-ignored" title="${escapeHtml(ignoreTitle)}">${escapeHtml(msg.ignoredBadge)}</span>` : '',
    file.gitStatus ? `<span class="git-badge gs-${file.gitStatus.kind}">${escapeHtml(file.gitStatus.code)}</span>` : '',
    file.readonly ? `<span class="pill pill-readonly">${escapeHtml(msg.readonlyBadge)}</span>` : '',
    state.dirty ? `<span class="pill pill-unsaved">● ${escapeHtml(msg.unsavedBadge)}</span>` : '',
  ].join('');

  const modeButtons: string[] = [];
  if (canEdit && (state.viewerMode === 'edit' || state.dirty)) {
    modeButtons.push(
      `<button class="btn${state.dirty ? ' btn-primary' : ''} btn-xs" data-vact="save" ${state.saving || !state.dirty ? 'disabled' : ''}>${ICONS.save} ${escapeHtml(state.saving ? msg.savingBtn : msg.saveBtn)}</button>`,
    );
    if (state.dirty) {
      modeButtons.push(
        `<button class="btn btn-xs" data-vact="revert">${ICONS.undo} ${escapeHtml(msg.revertBtn)}</button>`,
      );
    }
  }
  if (canEdit && file.fileKind === 'image' && state.viewerMode !== 'edit') {
    modeButtons.push(
      `<button class="btn btn-xs" data-vact="enter-edit">${ICONS.code} ${escapeHtml(msg.sourceBtn)}</button>`,
    );
  }
  if (file.fileKind === 'image' && state.viewerMode === 'edit') {
    modeButtons.push(
      `<button class="btn btn-xs" data-vact="exit-edit">${ICONS.eye} ${escapeHtml(msg.previewMdBtn)}</button>`,
    );
  }
  if (isMarkdown && file.fileKind === 'text') {
    const active = state.viewerMode === 'preview';
    modeButtons.push(
      `<button class="btn btn-xs${active ? ' btn-primary' : ''}" data-vact="toggle-md-preview">${active ? ICONS.code : ICONS.eye} ${escapeHtml(active ? msg.sourceBtn : msg.previewMdBtn)}</button>`,
    );
  }
  if (state.git.isRepo && file.fileKind === 'text') {
    const active = state.viewerMode === 'diff';
    modeButtons.push(
      `<button class="btn btn-xs${active ? ' btn-primary' : ''}" data-vact="toggle-diff">${ICONS.diff} ${escapeHtml(msg.diffBtn)}</button>`,
    );
  }

  const isAttached = activeTransport.getAttachedPaths().has(file.absPath);
  const toolButtons = `
    <button class="icon-btn${state.prefs.wordWrap ? ' active' : ''}" data-vact="toggle-wrap" title="${escapeHtml(msg.wrapBtn)}">${ICONS.wrap}</button>
    <button class="icon-btn" data-vact="copy-content" title="${escapeHtml(msg.copyContent)}">${ICONS.copy}</button>
    <button class="icon-btn" data-vact="download" title="${escapeHtml(msg.downloadLocal)}">${ICONS.download}</button>
    ${state.canUpdateContext ? `<button class="icon-btn${isAttached ? ' attached' : ''}" data-vact="attach-chat" title="${escapeHtml(isAttached ? msg.detachFromChat : msg.attachToChat)}">${ICONS.chatAttach}</button>` : ''}
    ${state.canOpenNative ? `<button class="icon-btn" data-vact="open-native" title="${escapeHtml(msg.openNativeTab)}">${ICONS.external}</button>` : ''}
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
        <div class="empty-title">${escapeHtml(file.name)}</div>
        <div class="empty-sub">${escapeHtml(msg.binaryFileNotice)} (${formatBytes(file.size)})</div>
      </div>
    `;
  } else if (file.fileKind === 'image' && state.viewerMode !== 'edit') {
    bodyHtml = `
      <div class="image-preview-wrap">
        <div class="image-frame"><img src="${escapeHtml(file.dataUri || '')}" alt="${escapeHtml(file.name)}" /></div>
        <div class="image-meta">${escapeHtml(file.mimeType || '')} · ${formatBytes(file.size)}</div>
      </div>
    `;
  } else if (state.viewerMode === 'edit' && canEdit) {
    const highlightHtml = useHighlightOverlay
      ? renderEditorHighlightHtml(state.editDraft, file.ext, file.name, state.highlightLine)
      : '';
    bodyHtml = `
      <div class="editor-shell">
        <div class="editor-gutter" id="editor-gutter">${buildLineNumbers(state.editDraft)}</div>
        <div class="editor-stage">
          <div class="editor-active-line" id="editor-active-line"></div>
          ${useHighlightOverlay ? `<pre class="editor-highlight${state.prefs.wordWrap ? ' wrap' : ''}" id="editor-highlight" aria-hidden="true">${highlightHtml}</pre>` : ''}
          <textarea class="editor-textarea${state.prefs.wordWrap ? ' wrap' : ''}${useHighlightOverlay ? '' : ' plain-fallback'}" id="editor-textarea" spellcheck="false" autocomplete="off" autocapitalize="off">${escapeHtml(state.editDraft)}</textarea>
        </div>
      </div>
    `;
  } else if (state.viewerMode === 'preview' && isMarkdown) {
    bodyHtml = `<div class="viewer-body">${renderMarkdownPreview(state.editDraft)}</div>`;
  } else if (state.viewerMode === 'diff') {
    if (state.loadingDiff) {
      bodyHtml = `<div class="empty-state">${escapeHtml(msg.loading)}</div>`;
    } else if (!state.diffData?.hasDiff) {
      bodyHtml = `<div class="empty-state">${escapeHtml(msg.noDiffNotice)}</div>`;
    } else {
      bodyHtml = `<div class="code-view${state.prefs.wordWrap ? ' wrap' : ''}">${renderDiffHtml(state.diffData.diff)}</div>`;
    }
  } else {
    bodyHtml = `<div class="code-view${state.prefs.wordWrap ? ' wrap' : ''}">${renderHighlightedCode(file.content ?? '', file.ext, file.name, state.highlightLine)}</div>`;
  }

  // Clickable parent path breadcrumbs: clicking any folder segment jumps right to that folder in the tree.
  const crumbParts: string[] = [
    `<button class="crumb-btn" data-crumb-dir="" title="${escapeHtml(state.root)}">${escapeHtml(rootName)}</button>`,
  ];
  let accDir = '';
  for (const seg of dirSegments) {
    accDir = accDir ? `${accDir}/${seg}` : seg;
    crumbParts.push(
      `<span class="crumb-sep">/</span><button class="crumb-btn" data-crumb-dir="${escapeHtml(accDir)}" title="${escapeHtml(accDir)}">${escapeHtml(seg)}</button>`,
    );
  }
  crumbParts.push(
    `<span class="crumb-sep">/</span><span class="crumb-file${file.ignored ? ' is-ignored' : ''}">${escapeHtml(file.name)}</span>`,
  );

  elViewerPane.innerHTML = `
    <div class="viewer-header">
      <div class="viewer-title-group">
        <button class="icon-btn back-btn" data-vact="back-tree" title="${escapeHtml(msg.backToTree)}">${ICONS.back}</button>
        <div class="breadcrumb" title="${escapeHtml(file.absPath)}">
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
    ${bodyHtml}
  `;

  lastRenderedViewerKey = nextKey;

  if (state.viewerMode === 'edit' && canEdit) {
    bindEditorEvents(useHighlightOverlay);
    if (savedEditorState) {
      const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
      const hl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
      const gt = elViewerPane.querySelector<HTMLDivElement>('#editor-gutter');
      if (ta) {
        ta.scrollTop = savedEditorState.scrollTop;
        ta.scrollLeft = savedEditorState.scrollLeft;
        if (hl) {
          hl.scrollTop = savedEditorState.scrollTop;
          hl.scrollLeft = savedEditorState.scrollLeft;
        }
        if (gt) gt.scrollTop = savedEditorState.scrollTop;
        if (savedEditorState.focused) {
          ta.focus({ preventScroll: true });
          ta.setSelectionRange(savedEditorState.selStart, savedEditorState.selEnd);
        }
      }
    }
  } else if (savedCodeScrollTop !== null) {
    const codeEl = elViewerPane.querySelector<HTMLElement>('.code-view, .viewer-body');
    if (codeEl) codeEl.scrollTop = savedCodeScrollTop;
  }
}

let highlightRaf: number | null = null;

function bindEditorEvents(useHighlightOverlay: boolean): void {
  const ta = elViewerPane.querySelector<HTMLTextAreaElement>('#editor-textarea');
  const gutter = elViewerPane.querySelector<HTMLDivElement>('#editor-gutter');
  const highlightEl = elViewerPane.querySelector<HTMLPreElement>('#editor-highlight');
  const activeLineEl = elViewerPane.querySelector<HTMLDivElement>('#editor-active-line');
  if (!ta || !gutter) return;

  const updateActiveLine = () => {
    if (!activeLineEl) return;
    if (state.prefs.wordWrap) {
      activeLineEl.style.display = 'none';
      return;
    }
    const lineHeight = Math.round(state.prefs.fontSize * 1.55);
    const y = 10 + (state.cursorLine - 1) * lineHeight - ta.scrollTop;
    activeLineEl.style.display = 'block';
    activeLineEl.style.transform = `translateY(${y}px)`;
  };

  const syncScroll = () => {
    gutter.scrollTop = ta.scrollTop;
    if (highlightEl) {
      highlightEl.scrollTop = ta.scrollTop;
      highlightEl.scrollLeft = ta.scrollLeft;
    }
    updateActiveLine();
  };

  const syncCursor = () => {
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, pos);
    const lines = before.split('\n');
    state.cursorLine = lines.length;
    state.cursorCol = lines[lines.length - 1].length + 1;
    updateActiveLine();
    renderStatusbar();
  };

  updateActiveLine();

  const updateHighlight = () => {
    if (!useHighlightOverlay || !highlightEl || !state.openFile) return;
    const f = state.openFile;
    const renderNow = () => {
      highlightEl.innerHTML = renderEditorHighlightHtml(state.editDraft, f.ext, f.name);
      syncScroll();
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

  ta.addEventListener('scroll', syncScroll);

  ta.addEventListener('input', () => {
    const prevDirty = state.dirty;
    state.editDraft = ta.value;
    state.highlightLine = undefined;
    state.dirty = state.editDraft !== (state.openFile?.content ?? '');
    gutter.textContent = buildLineNumbers(state.editDraft);
    updateHighlight();
    syncCursor();
    if (prevDirty !== state.dirty) {
      const saveBtn = elViewerPane.querySelector<HTMLButtonElement>('[data-vact="save"]');
      if (saveBtn) {
        saveBtn.disabled = !state.dirty || state.saving;
        saveBtn.classList.toggle('btn-primary', state.dirty);
      }
      const toolbar = elViewerPane.querySelector('.viewer-toolbar');
      const existingRevert = toolbar?.querySelector<HTMLButtonElement>('[data-vact="revert"]');
      if (state.dirty && !existingRevert && saveBtn) {
        const rev = document.createElement('button');
        rev.className = 'btn btn-xs';
        rev.dataset.vact = 'revert';
        rev.innerHTML = `${ICONS.undo} ${escapeHtml(t().revertBtn)}`;
        saveBtn.insertAdjacentElement('afterend', rev);
      } else if (!state.dirty && existingRevert) {
        existingRevert.remove();
      }
      const titleGroup = elViewerPane.querySelector('.viewer-title-group');
      const existingPill = titleGroup?.querySelector('.pill-unsaved');
      if (state.dirty && !existingPill && titleGroup) {
        const pill = document.createElement('span');
        pill.className = 'pill pill-unsaved';
        pill.textContent = `● ${t().unsavedBadge}`;
        titleGroup.appendChild(pill);
      } else if (!state.dirty && existingPill) {
        existingPill.remove();
      }
    }
  });

  ta.addEventListener('keyup', syncCursor);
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
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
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
  if (rootListing) {
    leftItems.push(`<span class="status-item">${escapeHtml(msg.statusItems(rootListing.totalCount))}</span>`);
  }
  if (state.git.isRepo) {
    leftItems.push(`<span class="status-item">gitignore: ${escapeHtml(ignoreLabel)}</span>`);
  }

  const rightItems: string[] = [];
  if (state.openFile) {
    rightItems.push(
      `<span class="status-item">${escapeHtml(getLanguageDisplayName(state.openFile.ext, state.openFile.name))}</span>`,
    );
    if (state.viewerMode === 'edit') {
      rightItems.push(`<span class="status-item">${escapeHtml(msg.statusCursor(state.cursorLine, state.cursorCol))}</span>`);
    }
    if (state.openFile.lineCount !== undefined) {
      const liveLines = state.viewerMode === 'edit' ? (state.editDraft ? state.editDraft.split('\n').length : 0) : state.openFile.lineCount;
      rightItems.push(`<span class="status-item">${escapeHtml(msg.statusLines(liveLines))}</span>`);
    }
    if (state.openFile.eol) {
      rightItems.push(`<span class="status-item">${state.openFile.eol}</span>`);
    }
    rightItems.push(`<span class="status-item">${formatBytes(state.openFile.size)}</span>`);
  }
  rightItems.push(
    `<span class="status-item" style="cursor:pointer" data-status-act="font-dec" title="A-">A-</span>`,
    `<span class="status-item" style="cursor:pointer" data-status-act="font-inc" title="A+">A+</span>`,
  );

  elStatusbar.innerHTML = `
    <div class="status-group">${leftItems.join('')}</div>
    <div class="status-group">${rightItems.join('')}</div>
  `;
}

function renderOverlay(): void {
  const msg = t();
  const parts: string[] = [];

  if (state.settingsOpen) {
    const p = state.prefs;
    const isDarkHost = document.documentElement.dataset.theme === 'dark';
    const opacityPct = Math.round(p.ignoreOpacity * 100);
    const folderThemes: Array<{ id: FolderTheme; label: string; dots: [string, string, string] }> = [
      { id: 'semantic', label: msg.folderThemeSemantic, dots: ['#4caf50', '#42a5f5', '#ffa726'] },
      { id: 'pastel', label: msg.folderThemePastel, dots: ['#a6e3a1', '#89b4fa', '#f5c2e7'] },
      { id: 'vibrant', label: msg.folderThemeVibrant, dots: ['#22c55e', '#3b82f6', '#f59e0b'] },
      { id: 'nordic', label: msg.folderThemeNordic, dots: ['#8fbcbb', '#81a1c1', '#ebcb8b'] },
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
          <div class="seg-group">
            <button class="seg-btn${p.folderStyle === 'material' ? ' active' : ''}" data-pref-folder-style="material">${escapeHtml(msg.folderStyleMaterial)}</button>
            <button class="seg-btn${p.folderStyle === 'outline' ? ' active' : ''}" data-pref-folder-style="outline">${escapeHtml(msg.folderStyleOutline)}</button>
            <button class="seg-btn${p.folderStyle === 'minimal' ? ' active' : ''}" data-pref-folder-style="minimal">${escapeHtml(msg.folderStyleMinimal)}</button>
          </div>
          <div style="font-size:11px;color:var(--txt-2);margin-top:4px">${escapeHtml(msg.folderThemeLabel)}</div>
          <div class="theme-grid">${folderThemeChips}</div>
        </div>
        <div class="pop-section">
          <div class="pop-title">${escapeHtml(msg.gitSettingsTitle)}</div>
          <div class="seg-group">
            <button class="seg-btn${p.ignoreMode === 'dim' ? ' active' : ''}" data-pref-ignore="dim">${escapeHtml(msg.ignoreModeDim)}</button>
            <button class="seg-btn${p.ignoreMode === 'hide' ? ' active' : ''}" data-pref-ignore="hide">${escapeHtml(msg.ignoreModeHide)}</button>
            <button class="seg-btn${p.ignoreMode === 'normal' ? ' active' : ''}" data-pref-ignore="normal">${escapeHtml(msg.ignoreModeNormal)}</button>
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
      </div>
    `);
  }

  if (state.contextMenu) {
    const { x, y, entry } = state.contextMenu;
    const isFolder = isDirEntry(entry);
    const isEntryAttached = !isFolder && activeTransport.getAttachedPaths().has(entry.absPath);
    const left = Math.min(x, Math.max(8, window.innerWidth - 220));
    const top = Math.min(y, Math.max(8, window.innerHeight - 360));
    parts.push(`
      <div class="ctx-menu" id="ctx-menu" style="left:${left}px;top:${top}px">
        ${
          !isFolder
            ? `<button class="ctx-item" data-ctx="open"><span class="ctx-left">${ICONS.eye} ${escapeHtml(msg.viewBtn)}</span></button>
               <button class="ctx-item" data-ctx="edit"><span class="ctx-left">${ICONS.edit} ${escapeHtml(msg.editBtn)}</span></button>
               ${state.canOpenNative ? `<button class="ctx-item" data-ctx="native"><span class="ctx-left">${ICONS.external} ${escapeHtml(msg.openNativeTab)}</span></button>` : ''}
               ${state.canUpdateContext ? `<button class="ctx-item${isEntryAttached ? ' active' : ''}" data-ctx="attach-chat"><span class="ctx-left">${ICONS.chatAttach} ${escapeHtml(isEntryAttached ? msg.detachFromChat : msg.attachToChat)}</span></button>` : ''}
               <button class="ctx-item" data-ctx="download"><span class="ctx-left">${ICONS.download} ${escapeHtml(msg.downloadLocal)}</span></button>
               <div class="ctx-sep"></div>`
            : `<button class="ctx-item" data-ctx="new-file"><span class="ctx-left">${ICONS.newFile} ${escapeHtml(msg.newFile)}</span></button>
               <button class="ctx-item" data-ctx="new-folder"><span class="ctx-left">${ICONS.newFolder} ${escapeHtml(msg.newFolder)}</span></button>
               <button class="ctx-item" data-ctx="download"><span class="ctx-left">${ICONS.download} ${escapeHtml(msg.downloadZip)}</span></button>
               <div class="ctx-sep"></div>`
        }
        <button class="ctx-item" data-ctx="rename"><span class="ctx-left">${ICONS.rename} ${escapeHtml(msg.rename)}</span><span class="ctx-key">F2</span></button>
        <button class="ctx-item" data-ctx="move"><span class="ctx-left">${ICONS.external} ${escapeHtml(msg.move)}</span></button>
        <button class="ctx-item" data-ctx="duplicate"><span class="ctx-left">${ICONS.duplicate} ${escapeHtml(msg.duplicate)}</span></button>
        <div class="ctx-sep"></div>
        <button class="ctx-item" data-ctx="copy-rel"><span class="ctx-left">${ICONS.copy} ${escapeHtml(msg.copyRelPath)}</span></button>
        <button class="ctx-item" data-ctx="copy-abs"><span class="ctx-left">${ICONS.copy} ${escapeHtml(msg.copyPath)}</span></button>
        <div class="ctx-sep"></div>
        <button class="ctx-item danger" data-ctx="delete"><span class="ctx-left">${ICONS.trash} ${escapeHtml(msg.delete)}</span><span class="ctx-key">Del</span></button>
      </div>
    `);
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
            <div class="modal-body">${escapeHtml(msg.unsavedModalBody(state.openFile?.name || ''))}</div>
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
  if (state.modal?.kind === 'move') {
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
    if (act === 'parent-dir' && state.root) {
      const parent = state.root.replace(/\/+$/, '').split('/').slice(0, -1).join('/') || '/';
      if (parent !== state.root) void switchRoot(parent);
    } else if (act === 'toggle-pin') {
      void togglePinCurrentRoot();
    } else if (act === 'toggle-settings') {
      state.settingsOpen = !state.settingsOpen;
      state.contextMenu = null;
      renderTopbar();
      renderOverlay();
    } else if (act === 'open-changes') {
      guardUnsaved(() => {
        state.paneTab = 'changes';
        state.showViewerInCompact = false;
        syncCompactClass();
        void loadChangedFiles(true);
      });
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
      else if (act === 'native') void openInNativeTab(entry.absPath);
      else if (act === 'download') void downloadTreeEntry(entry);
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
      void revealAndOpenFile(rel, line);
      return;
    }

    const treeRow = target.closest<HTMLElement>('.tree-row');
    if (treeRow && treeRow.dataset.rel) {
      const rel = treeRow.dataset.rel;
      state.selectedPath = rel;
      const isDir = treeRow.dataset.isdir === '1';
      if (isDir) {
        void toggleDir(rel);
      } else {
        renderTreePane();
        void openFileRel(rel);
      }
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
    state.contextMenu = { x: ev.clientX, y: ev.clientY, entry };
    renderTreePane();
    renderOverlay();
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
      } else if (ev.key === 'Enter' && idx >= 0) {
        ev.preventDefault();
        const cur = rows[idx].entry;
        if (isDirEntry(cur)) void toggleDir(cur.relPath);
        else void openFileRel(cur.relPath);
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

  // Preserve text selection inside the viewer/editor when clicking Attach to Chat.
  elViewerPane.addEventListener('mousedown', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.closest('[data-vact="attach-chat"]')) {
      ev.preventDefault();
    }
  });

  // Viewer actions & clickable breadcrumb directory navigation
  elViewerPane.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;

    const crumbBtn = target.closest<HTMLElement>('[data-crumb-dir]');
    if (crumbBtn) {
      const targetDir = crumbBtn.dataset.crumbDir ?? '';
      guardUnsaved(() => {
        void navigateToTreeDir(targetDir);
      });
      return;
    }

    const btn = target.closest<HTMLElement>('[data-vact]');
    if (!btn) return;
    const act = btn.dataset.vact;
    const file = state.openFile;
    if (act === 'back-tree') {
      guardUnsaved(() => {
        const parentDir = file ? parentOf(file.relPath) : '';
        void navigateToTreeDir(parentDir);
      });
      return;
    }
    if (!file) return;
    if (act === 'enter-edit') {
      state.editDraft = file.content ?? '';
      state.dirty = false;
      state.viewerMode = 'edit';
      renderViewerPane();
      renderStatusbar();
    } else if (act === 'exit-edit') {
      guardUnsaved(() => {
        state.dirty = false;
        state.viewerMode = 'code';
        renderViewerPane();
        renderStatusbar();
      });
    } else if (act === 'save') {
      void saveCurrentFile();
    } else if (act === 'revert') {
      state.editDraft = file.content ?? '';
      state.dirty = false;
      renderViewerPane();
      renderStatusbar();
    } else if (act === 'toggle-md-preview') {
      state.viewerMode = state.viewerMode === 'preview' ? (isFileEditable(file) ? 'edit' : 'code') : 'preview';
      renderViewerPane();
    } else if (act === 'toggle-diff') {
      if (state.viewerMode === 'diff') {
        state.viewerMode = isFileEditable(file) ? 'edit' : 'code';
        renderViewerPane();
      } else {
        void loadCurrentDiff();
      }
    } else if (act === 'toggle-wrap') {
      void updatePrefs({ wordWrap: !state.prefs.wordWrap }, false);
    } else if (act === 'copy-content') {
      void copyText(state.viewerMode === 'edit' ? state.editDraft : file.content ?? '');
    } else if (act === 'download') {
      void downloadOpenFile(file);
    } else if (act === 'attach-chat') {
      void attachFileToChat(file);
    } else if (act === 'open-native') {
      void openInNativeTab(file.absPath);
    } else if (act === 'load-full') {
      void openFileRel(file.relPath, { maxBytes: 2 * 1024 * 1024 });
    }
  });

  // Statusbar font size controls
  elStatusbar.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-status-act]');
    if (!btn) return;
    const act = btn.dataset.statusAct;
    if (act === 'font-inc') void updatePrefs({ fontSize: Math.min(20, state.prefs.fontSize + 1) }, false);
    else if (act === 'font-dec') void updatePrefs({ fontSize: Math.max(10, state.prefs.fontSize - 1) }, false);
  });

  // Overlay events (settings popover, context menu, modals)
  elOverlay.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;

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

    const langBtn = target.closest<HTMLElement>('[data-pref-lang]');
    if (langBtn) {
      void updatePrefs({ lang: langBtn.dataset.prefLang as 'zh' | 'en' }, false);
      return;
    }

    const ctxBtn = target.closest<HTMLElement>('[data-ctx]');
    if (ctxBtn && state.contextMenu) {
      const entry = state.contextMenu.entry;
      const act = ctxBtn.dataset.ctx;
      state.contextMenu = null;
      renderOverlay();
      if (act === 'open') void openFileRel(entry.relPath, { forceMode: 'code' });
      else if (act === 'edit') void openFileRel(entry.relPath, { forceMode: 'edit' });
      else if (act === 'native') void openInNativeTab(entry.absPath);
      else if (act === 'attach-chat') void attachEntryToChat(entry);
      else if (act === 'download') void downloadTreeEntry(entry);
      else if (act === 'new-file') startCreateInTarget('file', entry.relPath);
      else if (act === 'new-folder') startCreateInTarget('dir', entry.relPath);
      else if (act === 'rename') startRename(entry);
      else if (act === 'move') {
        state.modal = { kind: 'move', entry };
        renderOverlay();
      } else if (act === 'duplicate') void submitDuplicateEntry(entry);
      else if (act === 'copy-rel') void copyText(entry.relPath);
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
        renderOverlay();
        renderViewerPane();
        cb();
      } else if (modalAct === 'conflict-reload' && state.openFile) {
        state.modal = null;
        state.dirty = false;
        renderOverlay();
        void openFileRel(state.openFile.relPath, { keepMode: true });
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
    }
  });

  elOverlay.addEventListener('keydown', (ev) => {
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

  // Dismiss popover / context menu when clicking outside
  document.addEventListener('mousedown', (ev) => {
    const target = ev.target as HTMLElement;
    if (state.contextMenu && !target.closest('#ctx-menu')) {
      state.contextMenu = null;
      renderOverlay();
    }
    if (state.settingsOpen && !target.closest('#settings-popover') && !target.closest('[data-action="toggle-settings"]')) {
      state.settingsOpen = false;
      renderTopbar();
      renderOverlay();
    }
  });

  // Global keyboard shortcuts
  window.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'p') {
      ev.preventDefault();
      state.paneTab = 'search';
      state.showViewerInCompact = false;
      syncCompactClass();
      renderTreePane();
      requestAnimationFrame(() => elTreePane.querySelector<HTMLInputElement>('#global-search-input')?.focus());
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's' && state.openFile) {
      ev.preventDefault();
      if (state.dirty) void saveCurrentFile();
    } else if (ev.key === 'Escape' && (state.modal || state.contextMenu || state.settingsOpen)) {
      state.modal = null;
      state.contextMenu = null;
      state.settingsOpen = false;
      renderTopbar();
      renderOverlay();
    }
  });

  window.addEventListener('beforeunload', (ev) => {
    if (state.dirty) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  });
}

// ---------------------------------------------------------------------------
// App bootstrap with pluggable transport (Sidecar HTTP or MCP App)
// ---------------------------------------------------------------------------

export async function startFileTreeApp(transport: FileTreeTransport): Promise<void> {
  activeTransport = transport;
  mountShell();
  applyStyleVars();
  renderAll();

  await transport.connect({
    onLoading: () => {
      state.loadingRoot = true;
      renderTreePane();
    },
    onBootstrap: (payload) => {
      hydrateBootstrap(payload);
    },
    onWorkspaceChange: (fsPath) => {
      if (fsPath && fsPath !== state.root && !state.dirty) {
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
      renderTreePane();
      renderViewerPane();
    },
    onAttachedChange: () => {
      syncAttachButtonState();
      if (state.contextMenu) renderOverlay();
    },
  });
}
