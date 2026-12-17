/**
 * Pure request handlers and Frame-1 SSR HTML renderer for the FileTree Sidecar.
 *
 * Kept free of sidecar_sdk imports so both the live Sidecar HTTP server and
 * standalone Node tests exercise the exact same handlers, warm-cache semantics,
 * and active-only SSR specialization.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createEntry,
  deleteEntry,
  duplicateEntry,
  listDirectory,
  readFileEntry,
  renameEntry,
  resolveInsideRoot,
  searchWorkspace,
  validateRootDir,
  writeFileEntry,
} from './fs_ops.js';
import {
  buildGitSummary,
  checkoutGitBranch,
  detectGitRepo,
  explainGitIgnore,
  getGitDiff,
  getGitStatus,
  hasGitMarkerUpwards,
  listChangedFilesUnderRoot,
  listGitBranches,
  readRepoMetaSignature,
  syncGitWorkspace,
} from './git.js';
import { discoverWorkspaces, PrefsStore, resolveDefaultRoot } from './prefs.js';
import { renderCsvTablePreview, renderDiffHtml, renderMarkdownPreview } from './preview.js';
import {
  compactBootstrapForSsr,
  loadUiAssetsSync,
  selectActiveSsrAssets,
  serializeInlineJson,
  SIDECAR_SSR_PLACEHOLDER,
  THEME_CSS_PLACEHOLDER,
  type UiAssetsBundle,
} from './ssr.js';
import type { IgnoreMode, SortBy, SortDir, UserPrefs } from './types.js';
import { UpdateChecker, type UpdateCheckerOptions } from './updates.js';

export const SIDECAR_READ_ACTIONS = new Set([
  'bootstrap',
  'list_dir',
  'read_file',
  'search',
  'git_changed',
  'git_sync',
  'git_diff',
  'git_branches',
  'explain_ignore',
  'ui_assets',
  'check_update',
  'upgrade_status',
  'version',
]);

const WARM_FRESH_TTL_MS = 5000;
const DEFAULT_ASSETS_PATH = import.meta.url.startsWith('file://')
  ? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ui', 'dist', 'ui_assets.json')
  : '';

function asString(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v === undefined || v === null) return '';
  return String(v);
}

function asBool(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return undefined;
}

function asNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export type SidecarActionHandler = (data: Record<string, unknown>) => Promise<Record<string, unknown>>;

export interface SidecarCore {
  handlers: Record<string, SidecarActionHandler>;
  renderIndexHtml(templateHtml: string): Promise<string>;
  warmBootstrapNow(): Promise<void>;
  invalidateAssetsCache(): void;
  waitForUpgrade(): Promise<Record<string, unknown>>;
}

/**
 * Create the complete FileTree Sidecar handler table and SSR HTML renderer backed by dataDir.
 */
export function createSidecarCore(
  dataDir: string,
  opts?: {
    assetsPath?: string;
    updateChecker?: UpdateCheckerOptions;
    onRestartRequested?: () => void;
  },
): SidecarCore {
  const prefsStore = new PrefsStore(dataDir);
  const updateChecker = new UpdateChecker(dataDir, prefsStore, opts?.updateChecker);
  const assetsPath = opts?.assetsPath ?? DEFAULT_ASSETS_PATH;
  let warmBootstrap: {
    at: number;
    root: string;
    repoRoot: string;
    gitMetaSig: string;
    payload: Record<string, unknown>;
  } | null = null;
  let inFlightBootstrap: Promise<Record<string, unknown>> | null = null;
  let cachedUiAssets: UiAssetsBundle | null = loadUiAssetsSync(assetsPath);

  function isWarmGitMetaStale(): boolean {
    if (!warmBootstrap) return false;
    if (!warmBootstrap.repoRoot) {
      return hasGitMarkerUpwards(warmBootstrap.root);
    }
    const curSig = readRepoMetaSignature(warmBootstrap.repoRoot)?.sig ?? '';
    return curSig !== warmBootstrap.gitMetaSig;
  }

  function loadUiAssets(): UiAssetsBundle | null {
    if (cachedUiAssets) return cachedUiAssets;
    cachedUiAssets = loadUiAssetsSync(assetsPath);
    return cachedUiAssets;
  }

  function markWarmStale(triggerRewarm = true): void {
    if (warmBootstrap) {
      warmBootstrap.at = 0;
    }
    inFlightBootstrap = null;
    if (triggerRewarm) {
      void computeBootstrap(undefined, false, true).catch(() => {});
    }
  }

  function computeBootstrap(
    requestedRoot?: string,
    remember = false,
    forceGitRefresh = false,
  ): Promise<Record<string, unknown>> {
    const compute = async (): Promise<Record<string, unknown>> => {
      let prefs = await prefsStore.load();
      const candidateRoot = requestedRoot?.trim() || undefined;
      const root = await resolveDefaultRoot(candidateRoot, prefs);
      if (
        !remember &&
        !forceGitRefresh &&
        warmBootstrap &&
        warmBootstrap.root === root &&
        !isWarmGitMetaStale() &&
        Date.now() - warmBootstrap.at < WARM_FRESH_TTL_MS
      ) {
        return warmBootstrap.payload;
      }
      if (remember && requestedRoot) {
        prefs = await prefsStore.rememberRoot(root);
      }
      const [workspaces, listing] = await Promise.all([
        discoverWorkspaces(prefs),
        listDirectory(root, '', {
          showHidden: prefs.showHidden,
          showGitDir: prefs.showGitDir,
          ignoreMode: prefs.ignoreMode,
          sortBy: prefs.sortBy,
          sortDir: prefs.sortDir,
          foldersFirst: prefs.foldersFirst,
          forceGitRefresh,
        }),
      ]);
      const payload: Record<string, unknown> = {
        kind: remember ? 'root_state' : 'bootstrap',
        root,
        workspaces,
        prefs,
        listing,
      };
      if (!requestedRoot || remember) {
        const repoRoot = listing.git.isRepo ? listing.git.repoRoot : '';
        const gitMetaSig = repoRoot ? (readRepoMetaSignature(repoRoot)?.sig ?? '') : '';
        warmBootstrap = {
          at: Date.now(),
          root,
          repoRoot,
          gitMetaSig,
          payload: { ...payload, kind: 'bootstrap' },
        };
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

  async function buildBootstrapPayload(requestedRoot?: string, remember = false): Promise<Record<string, unknown>> {
    const now = Date.now();
    if (!remember && !requestedRoot) {
      if (warmBootstrap) {
        const metaChanged = isWarmGitMetaStale();
        const age = now - warmBootstrap.at;
        if (!metaChanged && age < WARM_FRESH_TTL_MS) {
          return warmBootstrap.payload;
        }
        // Forever stale-while-revalidate: serve cached snapshot in <0.5 ms and refresh in background.
        if (!inFlightBootstrap) {
          void computeBootstrap(undefined, false, true).catch(() => {});
        }
        return { ...warmBootstrap.payload, _stale: true };
      }
      if (inFlightBootstrap) {
        return inFlightBootstrap;
      }
    }
    return computeBootstrap(requestedRoot, remember, false);
  }

  async function renderIndexHtml(templateHtml: string): Promise<string> {
    let bootPayload: Record<string, unknown> | null = null;
    let bootStale = false;
    if (warmBootstrap) {
      const metaChanged = isWarmGitMetaStale();
      const age = Date.now() - warmBootstrap.at;
      if (metaChanged) {
        // Git HEAD/index/.gitignore changed externally: try a quick 60 ms inline refresh so
        // Frame 1 paints the brand-new branch & status directly; fall back to SWR if slower.
        const freshPromise = inFlightBootstrap ?? computeBootstrap(undefined, false, true);
        const quick = await Promise.race([
          freshPromise.catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 60)),
        ]);
        if (quick) {
          bootPayload = quick;
          bootStale = false;
        } else {
          bootPayload = warmBootstrap.payload;
          bootStale = true;
        }
      } else {
        bootPayload = warmBootstrap.payload;
        if (age >= WARM_FRESH_TTL_MS) {
          bootStale = true;
          if (!inFlightBootstrap) {
            void computeBootstrap(undefined, false, true).catch(() => {});
          }
        }
      }
    } else {
      try {
        bootPayload = await Promise.race([
          buildBootstrapPayload(undefined, false),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 80)),
        ]);
      } catch {
        bootPayload = null;
      }
    }

    const activePrefs: UserPrefs = (bootPayload?.prefs as UserPrefs | undefined) ?? (await prefsStore.load());
    const assets = loadUiAssets();
    let html = templateHtml;

    if (assets) {
      const active = selectActiveSsrAssets(assets, activePrefs);
      if (html.includes(THEME_CSS_PLACEHOLDER)) {
        html = html.replace(THEME_CSS_PLACEHOLDER, () => active.activeThemeCss);
      }
      if (html.includes(SIDECAR_SSR_PLACEHOLDER)) {
        const ssrData = {
          i18n: active.i18n,
          folderSvgs: active.folderSvgs,
          boot: bootPayload ? compactBootstrapForSsr(bootPayload, bootStale) : null,
        };
        html = html.replace(SIDECAR_SSR_PLACEHOLDER, () => serializeInlineJson(ssrData));
      }
    } else if (bootPayload && html.includes(SIDECAR_SSR_PLACEHOLDER)) {
      html = html.replace(SIDECAR_SSR_PLACEHOLDER, () =>
        serializeInlineJson({ boot: compactBootstrapForSsr(bootPayload!, bootStale) }),
      );
    }

    return html;
  }

  const handlers: Record<string, SidecarActionHandler> = {
    bootstrap: async (data) => {
      const requestedRoot = asString(data.root).trim() || undefined;
      const payload = await buildBootstrapPayload(requestedRoot, false);
      return { ...payload, kind: 'bootstrap' };
    },

    switch_root: async (data) => {
      const rawRoot = asString(data.root).trim();
      if (!rawRoot) throw new Error('Missing root path.');
      markWarmStale(false);
      const payload = await buildBootstrapPayload(rawRoot, true);
      return { ...payload, kind: 'root_state' };
    },

    list_dir: async (data) => {
      const prefs = await prefsStore.load();
      const root = asString(data.root);
      const relPath = asString(data.relPath);
      const rawIgnoreMode = asString(data.ignoreMode);
      const rawSortBy = asString(data.sortBy);
      const rawSortDir = asString(data.sortDir);
      const listing = await listDirectory(root, relPath, {
        showHidden: asBool(data.showHidden) ?? prefs.showHidden,
        showGitDir: asBool(data.showGitDir) ?? prefs.showGitDir,
        ignoreMode:
          rawIgnoreMode === 'dim' || rawIgnoreMode === 'hide' || rawIgnoreMode === 'normal'
            ? (rawIgnoreMode as IgnoreMode)
            : prefs.ignoreMode,
        sortBy:
          rawSortBy === 'name' || rawSortBy === 'mtime' || rawSortBy === 'size'
            ? (rawSortBy as SortBy)
            : prefs.sortBy,
        sortDir: rawSortDir === 'asc' || rawSortDir === 'desc' ? (rawSortDir as SortDir) : prefs.sortDir,
        foldersFirst: asBool(data.foldersFirst) ?? prefs.foldersFirst,
        limit: asNumber(data.limit),
        forceGitRefresh: asBool(data.forceGitRefresh) ?? false,
      });
      return { kind: 'dir_listing', listing };
    },

    read_file: async (data) => {
      const file = await readFileEntry(asString(data.root), asString(data.relPath), {
        maxBytes: asNumber(data.maxBytes),
        knownIgnored: asBool(data.knownIgnored),
      });
      return { kind: 'file_read', file };
    },

    write_file: async (data) => {
      markWarmStale(true);
      const result = await writeFileEntry(asString(data.root), asString(data.relPath), asString(data.content), {
        expectedMtimeMs: asNumber(data.expectedMtimeMs),
        force: asBool(data.force),
      });
      return { kind: 'file_write', result };
    },

    create_entry: async (data) => {
      const kind = asString(data.kind);
      if (kind !== 'file' && kind !== 'dir') {
        throw new Error('Invalid entry kind (expected file or dir).');
      }
      markWarmStale(true);
      const created = await createEntry(
        asString(data.root),
        asString(data.parentRel),
        asString(data.name),
        kind,
        asString(data.content),
      );
      return { kind: 'entry_created', created };
    },

    rename_entry: async (data) => {
      markWarmStale(true);
      const renamed = await renameEntry(asString(data.root), asString(data.oldRel), asString(data.newRel));
      return { kind: 'entry_renamed', renamed };
    },

    duplicate_entry: async (data) => {
      markWarmStale(true);
      const duplicated = await duplicateEntry(asString(data.root), asString(data.relPath));
      return { kind: 'entry_duplicated', duplicated };
    },

    delete_entry: async (data) => {
      markWarmStale(true);
      const deleted = await deleteEntry(asString(data.root), asString(data.relPath), asBool(data.recursive) ?? false);
      return { kind: 'entry_deleted', deleted };
    },

    search: async (data) => {
      const rawMode = asString(data.mode);
      const mode: 'files' | 'content' = rawMode === 'content' ? 'content' : 'files';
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
      return {
        kind: 'git_changed',
        git: buildGitSummary(repo, snapshot, validRoot),
        files,
      };
    },

    git_sync: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const prevFingerprint = asString(data.prevFingerprint).trim() || undefined;
      const forceRefresh = asBool(data.forceRefresh) ?? true;
      const res = await syncGitWorkspace(validRoot, prevFingerprint, forceRefresh);
      if (res.changed && warmBootstrap && warmBootstrap.root === validRoot) {
        markWarmStale(true);
      }
      return { kind: 'git_sync', ...res };
    },

    git_diff: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const { absPath, normRel } = resolveInsideRoot(validRoot, asString(data.relPath));
      const repo = await detectGitRepo(validRoot);
      if (!repo.isRepo) {
        return { kind: 'git_diff', relPath: normRel, hasDiff: false, diff: '', diffHtml: '', truncated: false };
      }
      const res = await getGitDiff(repo.repoRoot, absPath);
      const diffHtml = res.hasDiff ? renderDiffHtml(res.diff) : '';
      return { kind: 'git_diff', relPath: normRel, ...res, diffHtml };
    },

    git_branches: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const result = await listGitBranches(validRoot);
      return { kind: 'git_branches', ...result };
    },

    git_checkout: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const branch = asString(data.branch).trim();
      if (!branch) throw new Error('Branch name is required.');
      const rawKind = asString(data.kind);
      const kind = rawKind === 'local' || rawKind === 'remote' ? rawKind : undefined;
      markWarmStale(true);
      const result = await checkoutGitBranch(validRoot, {
        branch,
        kind,
        create: asBool(data.create),
      });
      return { kind: 'git_checkout', ...result };
    },

    explain_ignore: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const { absPath, normRel } = resolveInsideRoot(validRoot, asString(data.relPath));
      const repo = await detectGitRepo(validRoot);
      const rule = repo.isRepo ? await explainGitIgnore(repo.repoRoot, absPath, asBool(data.isDir) ?? false) : undefined;
      return { kind: 'ignore_rule', relPath: normRel, rule: rule ?? null };
    },

    save_prefs: async (data) => {
      const patch = data as Partial<UserPrefs>;
      const prefs = await prefsStore.update(patch);
      if (warmBootstrap) {
        warmBootstrap.payload = { ...warmBootstrap.payload, prefs };
        const affectsListing =
          patch.showHidden !== undefined ||
          patch.showGitDir !== undefined ||
          patch.ignoreMode !== undefined ||
          patch.sortBy !== undefined ||
          patch.sortDir !== undefined ||
          patch.foldersFirst !== undefined;
        if (affectsListing) {
          markWarmStale(true);
        }
      }
      return { kind: 'prefs', prefs };
    },

    ui_assets: async (data) => {
      const assets = loadUiAssets();
      if (!assets) {
        throw new Error('UI assets bundle missing.');
      }
      const kind = asString(data.kind);
      if (kind === 'settings') {
        return {
          kind: 'ui_assets_settings',
          allThemesCss: assets.allThemesCss,
          folderStyles: assets.folderStyles,
        };
      }
      if (kind === 'lang') {
        const targetLang: 'zh' | 'en' = asString(data.lang) === 'en' ? 'en' : 'zh';
        return {
          kind: 'ui_assets_lang',
          lang: targetLang,
          raw: assets.i18n[targetLang] ?? assets.i18n.zh,
        };
      }
      throw new Error(`Unknown ui_assets kind: ${kind}`);
    },

    render_preview: async (data) => {
      const kind = asString(data.kind);
      const content = asString(data.content);
      if (kind !== 'markdown' && kind !== 'csv' && kind !== 'tsv') {
        throw new Error(`Unsupported preview kind: ${kind}`);
      }
      const html =
        kind === 'markdown'
          ? renderMarkdownPreview(content)
          : renderCsvTablePreview(content, kind === 'tsv');
      return { kind: 'preview_html', html };
    },

    check_update: async (data) => {
      const result = await updateChecker.check(asBool(data.force) ?? false);
      return { kind: 'update_check', ...result };
    },

    perform_upgrade: async () => {
      const status = updateChecker.startUpgrade();
      return { kind: 'upgrade_status', ...status };
    },

    upgrade_status: async () => {
      const status = updateChecker.getUpgradeStatus();
      return { kind: 'upgrade_status', ...status };
    },

    version: async () => ({
      kind: 'version',
      version: updateChecker.getCurrentVersion(),
      pid: process.pid,
    }),

    restart_sidecar: async () => {
      const status = updateChecker.getUpgradeStatus();
      if (status.phase !== 'ready') {
        throw new Error('No upgraded version is ready to activate.');
      }
      opts?.onRestartRequested?.();
      return {
        kind: 'restarting',
        ok: true,
        version: updateChecker.getCurrentVersion(),
        pid: process.pid,
        restartScheduled: Boolean(opts?.onRestartRequested),
      };
    },
  };

  return {
    handlers,
    renderIndexHtml,
    async warmBootstrapNow(): Promise<void> {
      await buildBootstrapPayload(undefined, false);
    },
    invalidateAssetsCache(): void {
      cachedUiAssets = null;
      markWarmStale(true);
    },
    async waitForUpgrade(): Promise<Record<string, unknown>> {
      const status = await updateChecker.waitForUpgrade();
      return { kind: 'upgrade_status', ...status };
    },
  };
}
