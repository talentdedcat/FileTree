/**
 * Persistent preferences and Antigravity workspace discovery for FileTree.
 *
 * Reads registered Antigravity projects from ~/.gemini/config/projects/*.json
 * and atomically persists plugin state in ${PLUGIN_DATA}/state.json.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CodeTheme,
  FolderStyle,
  FolderTheme,
  IgnoreMode,
  Lang,
  SortBy,
  SortDir,
  UserPrefs,
  WorkspaceItem,
} from './types.js';

const MAX_RECENT_ROOTS = 10;

const VALID_CODE_THEMES = new Set<CodeTheme>([
  'one', 'catppuccin', 'github', 'tokyo', 'dracula', 'nord', 'solarized', 'gruvbox', 'rosepine', 'vscode',
]);
const VALID_FOLDER_THEMES = new Set<FolderTheme>(['semantic', 'vibrant', 'pastel', 'nordic', 'amber', 'mono']);
const VALID_FOLDER_STYLES = new Set<FolderStyle>([
  'material', 'catppuccin', 'symbols', 'bearded', 'macos', 'vscode', 'outline', 'minimal',
]);

export const DEFAULT_PREFS: UserPrefs = {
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

function clampOpacity(val: unknown): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return DEFAULT_PREFS.ignoreOpacity;
  return Math.min(0.85, Math.max(0.2, Math.round(num * 100) / 100));
}

function clampFontSize(val: unknown): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return DEFAULT_PREFS.fontSize;
  return Math.min(20, Math.max(10, Math.round(num * 2) / 2));
}

function normalizePathList(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const resolved = path.resolve(item.trim());
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    out.push(resolved);
    if (out.length >= max) break;
  }
  return out;
}

export function sanitizePrefs(raw: Record<string, unknown> | null | undefined, base: UserPrefs = DEFAULT_PREFS): UserPrefs {
  if (!raw || typeof raw !== 'object') return { ...base };
  const lang: Lang = raw.lang === 'en' || raw.lang === 'zh' ? raw.lang : base.lang;
  const codeTheme: CodeTheme =
    typeof raw.codeTheme === 'string' && VALID_CODE_THEMES.has(raw.codeTheme as CodeTheme)
      ? (raw.codeTheme as CodeTheme)
      : base.codeTheme;
  const folderTheme: FolderTheme =
    typeof raw.folderTheme === 'string' && VALID_FOLDER_THEMES.has(raw.folderTheme as FolderTheme)
      ? (raw.folderTheme as FolderTheme)
      : base.folderTheme;
  const folderStyle: FolderStyle =
    typeof raw.folderStyle === 'string' && VALID_FOLDER_STYLES.has(raw.folderStyle as FolderStyle)
      ? (raw.folderStyle as FolderStyle)
      : base.folderStyle;
  const ignoreMode: IgnoreMode =
    raw.ignoreMode === 'dim' || raw.ignoreMode === 'hide' || raw.ignoreMode === 'normal'
      ? raw.ignoreMode
      : base.ignoreMode;
  const sortBy: SortBy =
    raw.sortBy === 'name' || raw.sortBy === 'mtime' || raw.sortBy === 'size' ? raw.sortBy : base.sortBy;
  const sortDir: SortDir = raw.sortDir === 'asc' || raw.sortDir === 'desc' ? raw.sortDir : base.sortDir;

  return {
    lang,
    codeTheme,
    folderTheme,
    folderStyle,
    ignoreMode,
    ignoreItalic: typeof raw.ignoreItalic === 'boolean' ? raw.ignoreItalic : base.ignoreItalic,
    ignoreBlur: typeof raw.ignoreBlur === 'boolean' ? raw.ignoreBlur : base.ignoreBlur,
    ignoreOpacity: raw.ignoreOpacity !== undefined ? clampOpacity(raw.ignoreOpacity) : base.ignoreOpacity,
    showHidden: typeof raw.showHidden === 'boolean' ? raw.showHidden : base.showHidden,
    showGitDir: typeof raw.showGitDir === 'boolean' ? raw.showGitDir : base.showGitDir,
    showGitStatus: typeof raw.showGitStatus === 'boolean' ? raw.showGitStatus : base.showGitStatus,
    sortBy,
    sortDir,
    foldersFirst: typeof raw.foldersFirst === 'boolean' ? raw.foldersFirst : base.foldersFirst,
    wordWrap: typeof raw.wordWrap === 'boolean' ? raw.wordWrap : base.wordWrap,
    fontSize: raw.fontSize !== undefined ? clampFontSize(raw.fontSize) : base.fontSize,
    lastRoot: typeof raw.lastRoot === 'string' && raw.lastRoot.trim() ? path.resolve(raw.lastRoot.trim()) : base.lastRoot,
    recentRoots: raw.recentRoots !== undefined ? normalizePathList(raw.recentRoots, MAX_RECENT_ROOTS) : [...base.recentRoots],
    pinnedRoots: raw.pinnedRoots !== undefined ? normalizePathList(raw.pinnedRoots, 20) : [...base.pinnedRoots],
    autoCheckUpdates: typeof raw.autoCheckUpdates === 'boolean' ? raw.autoCheckUpdates : base.autoCheckUpdates,
    dismissedUpdateVersion:
      typeof raw.dismissedUpdateVersion === 'string'
        ? raw.dismissedUpdateVersion.trim().slice(0, 64)
        : base.dismissedUpdateVersion,
  };
}

export class PrefsStore {
  private readonly statePath: string;
  private cache: UserPrefs | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(dataDir: string) {
    this.statePath = path.join(dataDir, 'state.json');
  }

  async load(): Promise<UserPrefs> {
    if (this.cache) return { ...this.cache, recentRoots: [...this.cache.recentRoots], pinnedRoots: [...this.cache.pinnedRoots] };
    try {
      const raw = await fs.readFile(this.statePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      this.cache = sanitizePrefs(parsed, DEFAULT_PREFS);
    } catch {
      this.cache = { ...DEFAULT_PREFS, recentRoots: [], pinnedRoots: [] };
    }
    return { ...this.cache, recentRoots: [...this.cache.recentRoots], pinnedRoots: [...this.cache.pinnedRoots] };
  }

  async update(patch: Partial<UserPrefs>): Promise<UserPrefs> {
    const current = await this.load();
    const next = sanitizePrefs(patch as Record<string, unknown>, current);
    this.cache = next;
    await this.persist(next);
    return { ...next, recentRoots: [...next.recentRoots], pinnedRoots: [...next.pinnedRoots] };
  }

  async rememberRoot(rootPath: string): Promise<UserPrefs> {
    const resolved = path.resolve(rootPath);
    const current = await this.load();
    const recentRoots = [resolved, ...current.recentRoots.filter((r) => r !== resolved)].slice(0, MAX_RECENT_ROOTS);
    cachedWorkspaces = null;
    return this.update({ lastRoot: resolved, recentRoots });
  }

  private persist(prefs: UserPrefs): Promise<void> {
    const doWrite = async () => {
      const dir = path.dirname(this.statePath);
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      const tmp = `${this.statePath}.tmp.${process.pid}.${Date.now()}`;
      const payload = JSON.stringify(prefs, null, 2) + '\n';
      await fs.writeFile(tmp, payload, { encoding: 'utf8', mode: 0o600 });
      await fs.rename(tmp, this.statePath);
    };
    this.writeChain = this.writeChain.then(doWrite, doWrite);
    return this.writeChain;
  }
}

function uriToFsPath(uri: string): string | null {
  if (!uri) return null;
  try {
    if (uri.startsWith('file://')) {
      return fileURLToPath(uri);
    }
    if (path.isAbsolute(uri)) return path.resolve(uri);
  } catch {
    return null;
  }
  return null;
}

async function isExistingDir(dirPath: string): Promise<boolean> {
  try {
    const st = await fs.stat(dirPath);
    return st.isDirectory();
  } catch {
    return false;
  }
}

const WORKSPACES_FRESH_TTL_MS = 30_000;
let cachedWorkspaces: { at: number; key: string; items: WorkspaceItem[] } | null = null;
let inFlightWorkspaces: Promise<WorkspaceItem[]> | null = null;

/**
 * Discover Antigravity workspaces from ~/.gemini/config/projects/*.json
 * merged with pinned, recent, and process working directory candidates.
 * Uses indefinite stale-while-revalidate so repeated opens never block on disk I/O.
 */
export async function discoverWorkspaces(prefs: UserPrefs): Promise<WorkspaceItem[]> {
  const cacheKey = `${prefs.pinnedRoots.join('|')}\0${prefs.recentRoots.join('|')}`;
  if (cachedWorkspaces && cachedWorkspaces.key === cacheKey) {
    if (Date.now() - cachedWorkspaces.at >= WORKSPACES_FRESH_TTL_MS && !inFlightWorkspaces) {
      void scanWorkspaces(prefs, cacheKey).catch(() => {});
    }
    return cachedWorkspaces.items;
  }
  if (inFlightWorkspaces) return inFlightWorkspaces;
  return scanWorkspaces(prefs, cacheKey);
}

async function scanWorkspaces(prefs: UserPrefs, cacheKey: string): Promise<WorkspaceItem[]> {
  const task = (async (): Promise<WorkspaceItem[]> => {
    const byPath = new Map<string, WorkspaceItem>();
    const projectsDir = path.join(os.homedir(), '.gemini', 'config', 'projects');

    try {
      const files = await fs.readdir(projectsDir);
      await Promise.all(
        files
          .filter((f) => f.endsWith('.json'))
          .map(async (file) => {
            try {
              const raw = await fs.readFile(path.join(projectsDir, file), 'utf8');
              const doc = JSON.parse(raw) as {
                id?: string;
                name?: string;
                projectResources?: {
                  resources?: Array<{
                    gitFolder?: { folderUri?: string; defaultBranch?: string };
                    localFolder?: { folderUri?: string };
                    folderUri?: string;
                  }>;
                };
              };
              const resources = doc.projectResources?.resources ?? [];
              for (const res of resources) {
                const uri = res.gitFolder?.folderUri ?? res.localFolder?.folderUri ?? res.folderUri ?? '';
                const fsPath = uriToFsPath(uri);
                if (!fsPath) continue;
                const resolved = path.resolve(fsPath);
                const exists = await isExistingDir(resolved);
                if (!byPath.has(resolved)) {
                  byPath.set(resolved, {
                    id: doc.id || resolved,
                    name: doc.name || path.basename(resolved) || resolved,
                    path: resolved,
                    source: 'antigravity',
                    exists,
                    defaultBranch: res.gitFolder?.defaultBranch,
                  });
                }
              }
            } catch {
              // Skip malformed project manifests quietly.
            }
          }),
      );
    } catch {
      // ~/.gemini/config/projects may not exist in minimal environments.
    }

    for (const pinned of prefs.pinnedRoots) {
      const resolved = path.resolve(pinned);
      if (!byPath.has(resolved)) {
        byPath.set(resolved, {
          id: `pinned:${resolved}`,
          name: path.basename(resolved) || resolved,
          path: resolved,
          source: 'pinned',
          exists: await isExistingDir(resolved),
        });
      }
    }

    for (const recent of prefs.recentRoots) {
      const resolved = path.resolve(recent);
      if (!byPath.has(resolved)) {
        byPath.set(resolved, {
          id: `recent:${resolved}`,
          name: path.basename(resolved) || resolved,
          path: resolved,
          source: 'recent',
          exists: await isExistingDir(resolved),
        });
      }
    }

    const cwd = path.resolve(process.cwd());
    const geminiInternalPrefix = path.resolve(os.homedir(), '.gemini') + path.sep;
    if (!cwd.startsWith(geminiInternalPrefix) && !byPath.has(cwd) && (await isExistingDir(cwd))) {
      byPath.set(cwd, {
        id: `cwd:${cwd}`,
        name: path.basename(cwd) || cwd,
        path: cwd,
        source: 'cwd',
        exists: true,
      });
    }

    const priority = { pinned: 0, antigravity: 1, recent: 2, cwd: 3 };
    const items = [...byPath.values()].sort((a, b) => {
      const aPinned = prefs.pinnedRoots.includes(a.path) ? 0 : 1;
      const bPinned = prefs.pinnedRoots.includes(b.path) ? 0 : 1;
      if (aPinned !== bPinned) return aPinned - bPinned;
      if (a.exists !== b.exists) return a.exists ? -1 : 1;
      if (priority[a.source] !== priority[b.source]) return priority[a.source] - priority[b.source];
      return a.name.localeCompare(b.name);
    });
    cachedWorkspaces = { at: Date.now(), key: cacheKey, items };
    return items;
  })().finally(() => {
    if (inFlightWorkspaces === task) inFlightWorkspaces = null;
  });

  inFlightWorkspaces = task;
  return task;
}

/**
 * Choose the initial root directory when the explorer opens with empty args.
 */
export async function resolveDefaultRoot(requestedRoot: string | undefined, prefs: UserPrefs): Promise<string> {
  if (requestedRoot && requestedRoot.trim()) {
    const expanded = requestedRoot.trim().replace(/^~(?=\/|$)/, os.homedir());
    const resolved = path.resolve(expanded);
    if (await isExistingDir(resolved)) return resolved;
    throw new Error(`Directory not found: ${resolved}`);
  }

  if (prefs.lastRoot && (await isExistingDir(prefs.lastRoot))) {
    return prefs.lastRoot;
  }

  const workspaces = await discoverWorkspaces(prefs);
  const firstValid = workspaces.find((w) => w.exists);
  if (firstValid) return firstValid.path;

  return os.homedir();
}
