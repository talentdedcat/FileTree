/**
 * Native Antigravity Sidecar HTTP backend for FileTree.
 *
 * Hosts a warm, loopback-only SidecarApp server providing sub-10ms right-pane
 * file browsing, exact Git-ignore detection, viewing, editing, diffing, search,
 * and CRUD. Read routes accept both GET (zero auth/preflight overhead, matching
 * swarm_board) and POST; mutation routes require POST with X-Sidecar-Token.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';
import {
  createEntry,
  deleteEntry,
  duplicateEntry,
  listDirectory,
  listSubfolders,
  prepareDownloadEntry,
  readFileEntry,
  renameEntry,
  resolveInsideRoot,
  saveDownloadToPath,
  searchWorkspace,
  validateRootDir,
  writeFileEntry,
} from './fs_ops.js';
import {
  buildGitSummary,
  detectGitRepo,
  explainGitIgnore,
  getGitDiff,
  getGitStatus,
  listChangedFilesUnderRoot,
} from './git.js';
import { discoverWorkspaces, getDownloadDefaults, PrefsStore, resolveDefaultRoot } from './prefs.js';
import type { SortBy, SortDir } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ApiHandler = (data: Record<string, unknown>) => Promise<Record<string, unknown>>;

const READ_ACTIONS = new Set([
  'bootstrap',
  'list_dir',
  'list_subfolders',
  'read_file',
  'search',
  'git_changed',
  'git_diff',
  'explain_ignore',
]);

const WARM_BOOTSTRAP_TTL_MS = 4000;

function errPayload(err: unknown): Record<string, unknown> {
  const e = err as { message?: string; code?: string };
  return {
    kind: 'error',
    code: e?.code || 'ERROR',
    message: e?.message || String(err),
  };
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asBool(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const low = v.trim().toLowerCase();
    if (low === 'true' || low === '1') return true;
    if (low === 'false' || low === '0') return false;
  }
  return undefined;
}

function asNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function createCachedStaticReader(filePath: string) {
  let cachedMtime = -1;
  let cachedContent = '';
  return (): string => {
    try {
      const st = fs.statSync(filePath);
      if (st.mtimeMs !== cachedMtime) {
        cachedContent = fs.readFileSync(filePath, 'utf8');
        cachedMtime = st.mtimeMs;
      }
    } catch {
      // Return last good content if file is momentarily being replaced during rebuild.
    }
    return cachedContent;
  };
}

export function createSidecarHandlers(dataDir: string): Record<string, ApiHandler> {
  const prefsStore = new PrefsStore(dataDir);
  let warmBootstrap: { at: number; root: string; payload: Record<string, unknown> } | null = null;
  let inFlightBootstrap: Promise<Record<string, unknown>> | null = null;

  function clearWarmCache(): void {
    warmBootstrap = null;
    inFlightBootstrap = null;
  }

  async function buildRootPayload(requestedRoot: string | undefined, remember: boolean): Promise<Record<string, unknown>> {
    const now = Date.now();
    if (!remember && !requestedRoot) {
      if (warmBootstrap && now - warmBootstrap.at < WARM_BOOTSTRAP_TTL_MS) {
        return warmBootstrap.payload;
      }
      if (inFlightBootstrap) {
        return inFlightBootstrap;
      }
    }

    const compute = async (): Promise<Record<string, unknown>> => {
      let prefs = await prefsStore.load();
      const root = await resolveDefaultRoot(requestedRoot || undefined, prefs);
      if (!remember && warmBootstrap && warmBootstrap.root === root && Date.now() - warmBootstrap.at < WARM_BOOTSTRAP_TTL_MS) {
        return warmBootstrap.payload;
      }

      if (remember && requestedRoot) {
        prefs = await prefsStore.rememberRoot(root);
      }

      const [workspaces, listing, downloadDefaults] = await Promise.all([
        discoverWorkspaces(prefs),
        listDirectory(root, '', {
          showHidden: prefs.showHidden,
          showGitDir: prefs.showGitDir,
          ignoreMode: prefs.ignoreMode,
          sortBy: prefs.sortBy,
          sortDir: prefs.sortDir,
          foldersFirst: prefs.foldersFirst,
          forceGitRefresh: false,
        }),
        getDownloadDefaults(),
      ]);

      const payload = { kind: remember ? 'root_state' : 'bootstrap', root, workspaces, prefs, listing, downloadDefaults };
      if (!requestedRoot || remember) {
        warmBootstrap = { at: Date.now(), root, payload: { ...payload, kind: 'bootstrap' } };
      }
      return payload;
    };

    if (!remember && !requestedRoot) {
      const p = compute().finally(() => {
        if (inFlightBootstrap === p) inFlightBootstrap = null;
      });
      inFlightBootstrap = p;
      return p;
    }
    return compute();
  }

  return {
    bootstrap: async (data) => {
      const requested = asString(data.root).trim() || undefined;
      return buildRootPayload(requested, false);
    },

    switch_root: async (data) => {
      const requested = asString(data.root).trim();
      if (!requested) throw new Error('root is required');
      clearWarmCache();
      return buildRootPayload(requested, true);
    },

    list_dir: async (data) => {
      const prefs = await prefsStore.load();
      const root = asString(data.root).trim();
      const relPath = asString(data.relPath, '');
      const forceGitRefresh = asBool(data.forceGitRefresh) ?? false;
      if (forceGitRefresh) clearWarmCache();

      const ignoreMode =
        data.ignoreMode === 'dim' || data.ignoreMode === 'hide' || data.ignoreMode === 'normal'
          ? data.ignoreMode
          : prefs.ignoreMode;
      const sortBy = (data.sortBy === 'name' || data.sortBy === 'mtime' || data.sortBy === 'size'
        ? data.sortBy
        : prefs.sortBy) as SortBy;
      const sortDir = (data.sortDir === 'asc' || data.sortDir === 'desc' ? data.sortDir : prefs.sortDir) as SortDir;

      const listing = await listDirectory(root, relPath, {
        showHidden: asBool(data.showHidden) ?? prefs.showHidden,
        showGitDir: asBool(data.showGitDir) ?? prefs.showGitDir,
        ignoreMode,
        sortBy,
        sortDir,
        foldersFirst: asBool(data.foldersFirst) ?? prefs.foldersFirst,
        limit: asNumber(data.limit),
        forceGitRefresh,
      });
      return { kind: 'dir_listing', listing };
    },

    read_file: async (data) => {
      const file = await readFileEntry(asString(data.root), asString(data.relPath), {
        maxBytes: asNumber(data.maxBytes),
      });
      return { kind: 'file_read', file };
    },

    write_file: async (data) => {
      clearWarmCache();
      const result = await writeFileEntry(asString(data.root), asString(data.relPath), asString(data.content), {
        expectedMtimeMs: asNumber(data.expectedMtimeMs),
        force: asBool(data.force),
      });
      return { kind: 'file_write', result };
    },

    create_entry: async (data) => {
      clearWarmCache();
      const kind = data.kind === 'dir' ? 'dir' : 'file';
      const created = await createEntry(
        asString(data.root),
        asString(data.parentRel, ''),
        asString(data.name),
        kind,
        asString(data.content, ''),
      );
      return { kind: 'entry_created', created };
    },

    rename_entry: async (data) => {
      clearWarmCache();
      const renamed = await renameEntry(asString(data.root), asString(data.oldRel), asString(data.newRel));
      return { kind: 'entry_renamed', renamed };
    },

    duplicate_entry: async (data) => {
      clearWarmCache();
      const duplicated = await duplicateEntry(asString(data.root), asString(data.relPath));
      return { kind: 'entry_duplicated', duplicated };
    },

    delete_entry: async (data) => {
      clearWarmCache();
      const deleted = await deleteEntry(asString(data.root), asString(data.relPath), asBool(data.recursive) ?? false);
      return { kind: 'entry_deleted', deleted };
    },

    search: async (data) => {
      const mode = data.mode === 'content' ? 'content' : 'files';
      const result = await searchWorkspace(asString(data.root), asString(data.query), {
        mode,
        includeIgnored: asBool(data.includeIgnored),
        caseSensitive: asBool(data.caseSensitive),
        limit: asNumber(data.limit),
      });
      return { kind: 'search', ...result };
    },

    git_changed: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const { repo, snapshot } = await getGitStatus(validRoot, asBool(data.forceRefresh) ?? true);
      const files = listChangedFilesUnderRoot(validRoot, snapshot);
      return { kind: 'git_changed', git: buildGitSummary(repo, snapshot), files };
    },

    git_diff: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const { absPath, normRel } = resolveInsideRoot(validRoot, asString(data.relPath));
      const repo = await detectGitRepo(validRoot);
      if (!repo.isRepo) {
        return { kind: 'git_diff', relPath: normRel, hasDiff: false, diff: '', truncated: false };
      }
      const res = await getGitDiff(repo.repoRoot, absPath);
      return { kind: 'git_diff', relPath: normRel, ...res };
    },

    explain_ignore: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const { absPath, normRel } = resolveInsideRoot(validRoot, asString(data.relPath));
      const repo = await detectGitRepo(validRoot);
      const rule = repo.isRepo ? await explainGitIgnore(repo.repoRoot, absPath, asBool(data.isDir) ?? false) : undefined;
      return { kind: 'ignore_rule', relPath: normRel, rule: rule ?? null };
    },

    save_prefs: async (data) => {
      clearWarmCache();
      const prefs = await prefsStore.update(data);
      return { kind: 'prefs', prefs };
    },

    toggle_pin: async (data) => {
      clearWarmCache();
      const validRoot = validateRootDir(asString(data.root));
      const prefs = await prefsStore.togglePinnedRoot(validRoot);
      const workspaces = await discoverWorkspaces(prefs);
      return { kind: 'pin_updated', prefs, workspaces };
    },

    list_subfolders: async (data) => {
      const res = await listSubfolders(asString(data.dir), asBool(data.showHidden) ?? false);
      return { kind: 'subfolders', ...res };
    },

    save_download: async (data) => {
      const saved = await saveDownloadToPath(
        asString(data.root),
        asString(data.relPath),
        asString(data.destDir),
        {
          filename: typeof data.filename === 'string' ? data.filename : undefined,
          inlineContent: typeof data.inlineContent === 'string' ? data.inlineContent : undefined,
          overwrite: asBool(data.overwrite) ?? false,
        },
      );
      return { kind: 'download_saved', ...saved };
    },
  };
}

function resolveSidecarDataDir(): string {
  const sharedPluginData = path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'filetree');
  if (process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR) {
    return path.resolve(process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR);
  }
  return sharedPluginData;
}

function startSidecar(): void {
  const app = new SidecarApp();
  const dataDir = resolveSidecarDataDir();
  const handlers = createSidecarHandlers(dataDir);

  const readIndex = createCachedStaticReader(path.join(__dirname, 'index.html'));
  const readCss = createCachedStaticReader(path.join(__dirname, 'styles.css'));
  const readJs = createCachedStaticReader(path.join(__dirname, 'app.js'));

  // Warm readers immediately at startup.
  readIndex();
  readCss();
  readJs();

  // Match swarm_board route layout: app.page('/', ...) + app.api(..., 'GET') for static assets.
  app.page('/', () => readIndex());
  app.page('/index.html', () => readIndex());
  app.api('/styles.css', () => new Response(readCss(), { contentType: 'text/css; charset=utf-8' }), 'GET');
  app.api('/app.js', () => new Response(readJs(), { contentType: 'application/javascript; charset=utf-8' }), 'GET');

  // Raw binary download endpoint for files and zipped folders (supports remote Sidecar gateway).
  const handleDownload = async (data: Record<string, unknown>) => {
    try {
      const dl = await prepareDownloadEntry(asString(data.root), asString(data.relPath));
      const asciiName = dl.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
      const utf8Name = encodeURIComponent(dl.filename);
      return new Response(dl.data, {
        contentType: dl.mimeType,
        headers: {
          'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
          'Content-Length': String(dl.size),
          'Cache-Control': 'no-store',
          'X-FileTree-Filename': utf8Name,
          'X-FileTree-Archive': dl.isArchive ? '1' : '0',
        },
      });
    } catch (err) {
      const payload = errPayload(err);
      console.error(`[filetree] download error: ${String(payload.message)}`);
      return new Response(JSON.stringify(payload), {
        contentType: 'application/json; charset=utf-8',
        status: 400,
      });
    }
  };
  app.api('/api/download', handleDownload, 'GET');
  app.api('/api/download', handleDownload, 'POST');

  for (const [action, fn] of Object.entries(handlers)) {
    const wrapped = async (data: Record<string, unknown>) => {
      const t0 = performance.now();
      try {
        const out = await fn(data ?? {});
        if (action === 'bootstrap') {
          console.log(`[filetree] bootstrap -> ${String(out.root || '')} (${(performance.now() - t0).toFixed(1)}ms)`);
        }
        return out;
      } catch (err) {
        const payload = errPayload(err);
        console.error(`[filetree] ${action} error: ${String(payload.message)}`);
        return new Response(JSON.stringify(payload), {
          contentType: 'application/json; charset=utf-8',
          status: 400,
        });
      }
    };

    app.api(`/api/${action}`, wrapped, 'POST');
    if (READ_ACTIONS.has(action)) {
      app.api(`/api/${action}`, wrapped, 'GET');
    }
  }

  void app.run().then(() => {
    void handlers.bootstrap({}).catch((err) => {
      console.error(`[filetree] warm bootstrap failed: ${err instanceof Error ? err.message : String(err)}`);
    });
  });
}

function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(__filename);
  }
}

if (isMainModule()) {
  startSidecar();
}
