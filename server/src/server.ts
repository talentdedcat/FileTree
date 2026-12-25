/**
 * MCP App stdio server for the FileTree Antigravity plugin.
 *
 * Exposes a lightweight, Git-aware file explorer as an Antigravity MCP App
 * (right-hand side pane `aux_pane` + inline chat) with lazy tree loading,
 * exact gitignore evaluation, file viewing/editing, diffing, search, and CRUD.
 */

import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod/v4';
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
  BOOT_PLACEHOLDER,
  compactBootstrapForSsr,
  FOLDER_SVGS_PLACEHOLDER,
  I18N_PLACEHOLDER,
  loadUiAssetsSync,
  selectActiveSsrAssets,
  serializeInlineJson,
  THEME_CSS_PLACEHOLDER,
  type UiAssetsBundle,
} from './ssr.js';
import type { UserPrefs } from './types.js';
import { UpdateChecker } from './updates.js';

const APP_URI = 'ui://filetree/app.html';

const PANE_META = {
  ui: { resourceUri: APP_URI },
  'com.google.antigravity/ui': {
    entrypoints: [{ type: 'aux_pane', title: 'FileTree' }],
  },
} as const;

const APP_ONLY_META = {
  ui: { visibility: ['app'] },
} as const;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_HTML_PATH = path.join(PLUGIN_ROOT, 'ui', 'dist', 'app.html');
const DEFAULT_ASSETS_PATH = path.join(PLUGIN_ROOT, 'ui', 'dist', 'ui_assets.json');

function okResult(text: string, structured: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent: structured,
  };
}

function errResult(err: unknown) {
  const e = err as { message?: string; code?: string };
  const message = e?.message || String(err);
  const code = e?.code || 'ERROR';
  return {
    content: [{ type: 'text' as const, text: message }],
    structuredContent: { kind: 'error', code, message },
    isError: true,
  };
}

function parseDataDir(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--data-dir' && argv[i + 1]) {
      return path.resolve(argv[i + 1]);
    }
    if (arg.startsWith('--data-dir=')) {
      return path.resolve(arg.slice('--data-dir='.length));
    }
  }
  if (process.env.PLUGIN_DATA) {
    return path.resolve(process.env.PLUGIN_DATA);
  }
  const xdg = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
  return path.join(xdg, 'filetree');
}

export function createFileTreeServer(dataDir: string): McpServer {
  const prefsStore = new PrefsStore(dataDir);
  let cachedDefaultHtml: string | null = null;
  let cachedDefaultHtmlMtimeMs = 0;
  let cachedUiAssets: UiAssetsBundle | null = null;
  let cachedServedHtml: {
    htmlMtimeMs: number;
    warmAt: number;
    prefsKey: string;
    freshHtml: string;
    staleHtml: string;
  } | null = null;
  const updateChecker = new UpdateChecker(dataDir, prefsStore, {
    onUpgradeInstalled: () => {
      cachedDefaultHtml = null;
      cachedDefaultHtmlMtimeMs = 0;
      cachedUiAssets = null;
      cachedServedHtml = null;
      markWarmStale(true);
    },
  });
  const WARM_FRESH_TTL_MS = 5000;
  let warmBootstrap: {
    at: number;
    root: string;
    repoRoot: string;
    gitMetaSig: string;
    payload: Record<string, unknown>;
  } | null = null;
  let warmEpoch = 0;
  let inFlightBootstrap: Promise<Record<string, unknown>> | null = null;
  let cachedClientRoot: { resolved: boolean; value: string | undefined } = { resolved: false, value: undefined };

  function isWarmGitMetaStale(): boolean {
    if (!warmBootstrap) return false;
    if (!warmBootstrap.repoRoot) {
      return hasGitMarkerUpwards(warmBootstrap.root);
    }
    const curSig = readRepoMetaSignature(warmBootstrap.repoRoot)?.sig ?? '';
    return curSig !== warmBootstrap.gitMetaSig;
  }

  try {
    if (!process.env.FILETREE_APP_HTML) {
      cachedDefaultHtmlMtimeMs = fsSync.statSync(DEFAULT_HTML_PATH).mtimeMs;
      cachedDefaultHtml = fsSync.readFileSync(DEFAULT_HTML_PATH, 'utf8');
    }
  } catch {
    cachedDefaultHtml = null;
    cachedDefaultHtmlMtimeMs = 0;
  }

  cachedUiAssets = loadUiAssetsSync(DEFAULT_ASSETS_PATH);

  function refreshDiskBundlesIfUpgraded(): void {
    if (process.env.FILETREE_APP_HTML) return;
    try {
      const mtime = fsSync.statSync(DEFAULT_HTML_PATH).mtimeMs;
      if (mtime !== cachedDefaultHtmlMtimeMs) {
        cachedDefaultHtmlMtimeMs = mtime;
        cachedDefaultHtml = null;
        cachedUiAssets = null;
        cachedServedHtml = null;
        updateChecker.refreshCurrentVersionFromDisk();
      }
    } catch {
      // Keep existing cache if stat fails transiently.
    }
  }

  function loadUiAssets(): UiAssetsBundle | null {
    if (cachedUiAssets) return cachedUiAssets;
    cachedUiAssets = loadUiAssetsSync(DEFAULT_ASSETS_PATH);
    return cachedUiAssets;
  }

  function prefsCacheKey(prefs: UserPrefs): string {
    return `${prefs.lang}|${prefs.codeTheme}|${prefs.folderTheme}|${prefs.folderStyle}`;
  }

  function renderSpecializedHtml(
    templateHtml: string,
    activePrefs: UserPrefs,
    bootPayload: Record<string, unknown> | null,
    bootStale: boolean,
  ): string {
    let html = templateHtml;
    const assets = loadUiAssets();
    if (assets) {
      const active = selectActiveSsrAssets(assets, activePrefs);
      if (html.includes(THEME_CSS_PLACEHOLDER)) {
        html = html.replace(THEME_CSS_PLACEHOLDER, () => active.activeThemeCss);
      }
      if (html.includes(I18N_PLACEHOLDER)) {
        html = html.replace(I18N_PLACEHOLDER, () => serializeInlineJson(active.i18n));
      }
      if (active.folderSvgs && html.includes(FOLDER_SVGS_PLACEHOLDER)) {
        html = html.replace(FOLDER_SVGS_PLACEHOLDER, () => serializeInlineJson(active.folderSvgs));
      }
    }
    if (bootPayload && html.includes(BOOT_PLACEHOLDER)) {
      html = html.replace(BOOT_PLACEHOLDER, () => serializeInlineJson(compactBootstrapForSsr(bootPayload, bootStale)));
    }
    return html;
  }

  function prebakeServedHtmlFromWarm(): void {
    if (process.env.FILETREE_APP_HTML || cachedDefaultHtml === null || !warmBootstrap) return;
    const activePrefs = warmBootstrap.payload.prefs as UserPrefs | undefined;
    if (!activePrefs) return;
    cachedServedHtml = {
      htmlMtimeMs: cachedDefaultHtmlMtimeMs,
      warmAt: warmBootstrap.at,
      prefsKey: prefsCacheKey(activePrefs),
      freshHtml: renderSpecializedHtml(cachedDefaultHtml, activePrefs, warmBootstrap.payload, false),
      staleHtml: renderSpecializedHtml(cachedDefaultHtml, activePrefs, warmBootstrap.payload, true),
    };
  }

  function markWarmStale(triggerRewarm = true): void {
    warmEpoch++;
    if (warmBootstrap) {
      warmBootstrap.at = 0;
    }
    cachedServedHtml = null;
    inFlightBootstrap = null;
    if (triggerRewarm) {
      void computeBootstrap(undefined, false, true).catch(() => {});
    }
  }

  function clearWarmCache(): void {
    markWarmStale(true);
  }

  const server = new McpServer({
    name: 'filetree',
    version: '1.2.7',
  });

  // Re-evaluate host workspace roots as soon as Antigravity completes MCP initialize
  // so boot-time pre-warming targets the actual active workspace immediately.
  server.server.oninitialized = () => {
    cachedClientRoot = { resolved: false, value: undefined };
    void detectClientRootUri()
      .then((clientRoot) => {
        if (clientRoot && warmBootstrap?.root !== clientRoot) {
          markWarmStale(true);
        } else if (!warmBootstrap) {
          void buildBootstrapPayload(undefined, false).catch(() => {});
        }
      })
      .catch(() => {});
  };

  async function detectClientRootUri(): Promise<string | undefined> {
    if (cachedClientRoot.resolved) {
      return cachedClientRoot.value;
    }
    // Only lock in `resolved = true` once MCP initialize has completed; before handshake
    // finishes, client capabilities are not yet populated.
    const initialized = Boolean(server.server.getClientVersion());
    const clientCaps = server.server.getClientCapabilities();
    if (!clientCaps?.roots) {
      if (initialized) {
        cachedClientRoot = { resolved: true, value: undefined };
      }
      return undefined;
    }
    try {
      const result = await Promise.race([
        server.server.listRoots().catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 100)),
      ]);
      const firstUri = result?.roots?.[0]?.uri;
      let resolved: string | undefined;
      if (firstUri?.startsWith('file://')) {
        resolved = decodeURIComponent(new URL(firstUri).pathname);
      } else if (firstUri && path.isAbsolute(firstUri)) {
        resolved = firstUri;
      }
      cachedClientRoot = { resolved: true, value: resolved };
      return resolved;
    } catch {
      if (initialized) {
        cachedClientRoot = { resolved: true, value: undefined };
      }
      return undefined;
    }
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
        // Indefinite stale-while-revalidate: return cached snapshot in <0.5 ms even after
        // hours idle and refresh in background; `_stale: true` triggers silent client reconcile.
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

  function computeBootstrap(
    requestedRoot?: string,
    remember = false,
    forceGitRefresh = false,
  ): Promise<Record<string, unknown>> {
    const startEpoch = warmEpoch;
    const compute = async (): Promise<Record<string, unknown>> => {
      let prefs = await prefsStore.load();
      let candidateRoot = requestedRoot?.trim() || undefined;
      if (!candidateRoot) {
        candidateRoot = await detectClientRootUri();
      }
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
      if (remember || (!requestedRoot && startEpoch === warmEpoch)) {
        if (remember) warmEpoch++;
        const repoRoot = listing.git.isRepo ? listing.git.repoRoot : '';
        const gitMetaSig = repoRoot ? (readRepoMetaSignature(repoRoot)?.sig ?? '') : '';
        warmBootstrap = {
          at: Date.now(),
          root,
          repoRoot,
          gitMetaSig,
          payload: { ...payload, kind: 'bootstrap' },
        };
        prebakeServedHtmlFromWarm();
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

  // Warm workspace + root listing cache eagerly in background so opening the side pane is instant.
  void buildBootstrapPayload(undefined, false).catch(() => {});

  server.registerResource(
    'FileTree App',
    APP_URI,
    {
      description: 'Lightweight Git-aware file explorer, viewer, and editor UI.',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: { ui: { prefersBorder: false } },
    },
    async () => {
      refreshDiskBundlesIfUpgraded();
      const envHtmlPath = process.env.FILETREE_APP_HTML;

      // Fast path (<0.1 ms): return RAM pre-baked specialized SSR HTML immediately when
      // disk bundle, prefs, and .git metadata are unchanged (with forever stale-while-revalidate).
      const warmPrefs = warmBootstrap?.payload.prefs as UserPrefs | undefined;
      if (
        !envHtmlPath &&
        warmBootstrap &&
        warmPrefs &&
        cachedServedHtml &&
        cachedServedHtml.htmlMtimeMs === cachedDefaultHtmlMtimeMs &&
        cachedServedHtml.warmAt === warmBootstrap.at &&
        cachedServedHtml.prefsKey === prefsCacheKey(warmPrefs)
      ) {
        const metaChanged = isWarmGitMetaStale();
        if (!metaChanged) {
          const age = Date.now() - warmBootstrap.at;
          if (age < WARM_FRESH_TTL_MS) {
            return {
              contents: [
                {
                  uri: APP_URI,
                  mimeType: RESOURCE_MIME_TYPE,
                  text: cachedServedHtml.freshHtml,
                  _meta: { ui: { prefersBorder: false } },
                },
              ],
            };
          }
          if (!inFlightBootstrap) {
            void computeBootstrap(undefined, false, true).catch(() => {});
          }
          return {
            contents: [
              {
                uri: APP_URI,
                mimeType: RESOURCE_MIME_TYPE,
                text: cachedServedHtml.staleHtml,
                _meta: { ui: { prefersBorder: false } },
              },
            ],
          };
        }
      }

      let templateHtml: string;
      if (!envHtmlPath && cachedDefaultHtml !== null) {
        templateHtml = cachedDefaultHtml;
      } else {
        const htmlPath = envHtmlPath || DEFAULT_HTML_PATH;
        try {
          templateHtml = await fs.readFile(htmlPath, 'utf8');
          if (!envHtmlPath) {
            cachedDefaultHtml = templateHtml;
            try {
              cachedDefaultHtmlMtimeMs = fsSync.statSync(htmlPath).mtimeMs;
            } catch {
              // Non-fatal.
            }
          }
        } catch {
          templateHtml =
            '<!doctype html><html><body style="font-family:sans-serif;padding:16px">' +
            '<h3>FileTree UI bundle missing</h3><p>Run <code>npm run build</code> to generate ui/dist/app.html.</p>' +
            '</body></html>';
        }
      }

      // Inject ONLY active theme CSS, active locale, active folder icon style, and compact
      // warm SSR bootstrap JSON so Remote SSH transfer stays minimal and Frame 1 paints at 0 ms.
      let bootPayload: Record<string, unknown> | null = null;
      let bootStale = false;
      if (warmBootstrap) {
        const metaChanged = isWarmGitMetaStale();
        const age = Date.now() - warmBootstrap.at;
        if (metaChanged) {
          // Always start a fresh scan when .git metadata changed; never reuse an
          // in-flight bootstrap started under the previous HEAD/index state.
          const freshPromise = computeBootstrap(undefined, false, true);
          const quick = await Promise.race([
            freshPromise.catch(() => null),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 250)),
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
      const html = renderSpecializedHtml(templateHtml, activePrefs, bootPayload, bootStale);
      if (!envHtmlPath && warmBootstrap && bootPayload === warmBootstrap.payload) {
        prebakeServedHtmlFromWarm();
      }

      return {
        contents: [
          {
            uri: APP_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: html,
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      };
    },
  );

  // -------------------------------------------------------------------------
  // Public entrypoint tool (visible to the model & right-hand side pane menu)
  // -------------------------------------------------------------------------
  server.registerTool(
    'open_file_explorer',
    {
      title: 'FileTree',
      description:
        'Open the lightweight Git-aware FileTree explorer in the right-hand side pane to browse, view, edit, rename, create, search, and delete workspace files with gitignore styling.',
      inputSchema: z.object({
        root: z.string().optional().describe('Optional workspace directory path to open.'),
        file: z.string().optional().describe('Optional relative or absolute file path to open immediately.'),
      }),
      _meta: PANE_META,
    },
    async (args) => {
      try {
        let requestedRoot = args?.root?.trim() || '';
        let initialFileRel = '';

        if (args?.file?.trim()) {
          const rawFile = args.file.trim().replace(/^~(?=\/|$)/, os.homedir());
          if (path.isAbsolute(rawFile)) {
            const absFile = path.resolve(rawFile);
            if (!requestedRoot) {
              const repo = await detectGitRepo(path.dirname(absFile));
              requestedRoot = repo.isRepo ? repo.repoRoot : path.dirname(absFile);
            }
            const rootResolved = validateRootDir(requestedRoot);
            const rel = path.relative(rootResolved, absFile);
            if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
              initialFileRel = rel.split(path.sep).join('/');
            }
          } else {
            initialFileRel = rawFile.replace(/\\/g, '/').replace(/^\/+/, '');
          }
        }

        const payload = await buildBootstrapPayload(requestedRoot || undefined, Boolean(requestedRoot));
        const listing = payload.listing as { totalCount: number; git: { isRepo: boolean; branch: string; changedCount: number } };
        const root = String(payload.root);

        const gitLabel = listing.git.isRepo
          ? `git:${listing.git.branch} (${listing.git.changedCount} changed)`
          : 'non-git directory';
        const text = `Opened FileTree at ${root} (${listing.totalCount} entries, ${gitLabel}).${
          initialFileRel ? ` Selected file: ${initialFileRel}.` : ''
        }`;

        // Manual side-pane opens pass `{}` while `ui://filetree/app.html` already
        // inlines the warm SSR bootstrap payload; avoid sending a duplicate full
        // directory listing over Remote SSH and triggering a second full render.
        if (!requestedRoot && !initialFileRel) {
          return okResult(text, {
            kind: 'bootstrap_ack',
            root,
            stale: Boolean(payload._stale),
          });
        }

        return okResult(text, {
          ...payload,
          kind: 'bootstrap',
          initialFileRel: initialFileRel || undefined,
        });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  // -------------------------------------------------------------------------
  // App-only interactive tools (hidden from model, called by the UI via RPC)
  // -------------------------------------------------------------------------

  server.registerTool(
    'app_bootstrap',
    {
      description: 'Self-bootstrap fallback returning default workspace root, workspaces, prefs, and listing.',
      inputSchema: z.object({
        root: z.string().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root: requestedRoot }) => {
      try {
        const payload = await buildBootstrapPayload(requestedRoot || undefined, false);
        return okResult('ok', { ...payload, kind: 'bootstrap' });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_switch_root',
    {
      description: 'Switch workspace root directory and return fresh root listing and workspaces.',
      inputSchema: z.object({
        root: z.string().min(1),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root: rawRoot }) => {
      try {
        markWarmStale(false);
        const payload = await buildBootstrapPayload(rawRoot, true);
        return okResult('ok', { ...payload, kind: 'root_state' });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_list_dir',
    {
      description: 'List directory entries lazily with exact gitignore and git status metadata.',
      inputSchema: z.object({
        root: z.string().min(1),
        relPath: z.string().default(''),
        showHidden: z.boolean().optional(),
        showGitDir: z.boolean().optional(),
        ignoreMode: z.enum(['dim', 'hide', 'normal']).optional(),
        sortBy: z.enum(['name', 'mtime', 'size']).optional(),
        sortDir: z.enum(['asc', 'desc']).optional(),
        foldersFirst: z.boolean().optional(),
        limit: z.number().int().min(50).max(2000).optional(),
        forceGitRefresh: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const prefs = await prefsStore.load();
        const listing = await listDirectory(args.root, args.relPath, {
          showHidden: args.showHidden ?? prefs.showHidden,
          showGitDir: args.showGitDir ?? prefs.showGitDir,
          ignoreMode: args.ignoreMode ?? prefs.ignoreMode,
          sortBy: args.sortBy ?? prefs.sortBy,
          sortDir: args.sortDir ?? prefs.sortDir,
          foldersFirst: args.foldersFirst ?? prefs.foldersFirst,
          limit: args.limit,
          forceGitRefresh: args.forceGitRefresh ?? false,
        });
        return okResult('ok', { kind: 'dir_listing', listing });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_read_file',
    {
      description: 'Read a file for preview or inline editing, including gitignore rule details.',
      inputSchema: z.object({
        root: z.string().min(1),
        relPath: z.string().min(1),
        maxBytes: z.number().int().min(4096).max(2 * 1024 * 1024).optional(),
        knownIgnored: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, relPath, maxBytes, knownIgnored }) => {
      try {
        const file = await readFileEntry(root, relPath, { maxBytes, knownIgnored });
        return okResult('ok', { kind: 'file_read', file });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_write_file',
    {
      description: 'Save UTF-8 text content to an existing file atomically with mtime conflict protection.',
      inputSchema: z.object({
        root: z.string().min(1),
        relPath: z.string().min(1),
        content: z.string(),
        expectedMtimeMs: z.number().optional(),
        force: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, relPath, content, expectedMtimeMs, force }) => {
      try {
        const result = await writeFileEntry(root, relPath, content, { expectedMtimeMs, force });
        clearWarmCache();
        return okResult('saved', { kind: 'file_write', result });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_create_entry',
    {
      description: 'Create a new file or folder inside the workspace.',
      inputSchema: z.object({
        root: z.string().min(1),
        parentRel: z.string().default(''),
        name: z.string().min(1),
        kind: z.enum(['file', 'dir']),
        content: z.string().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, parentRel, name, kind, content }) => {
      try {
        const created = await createEntry(root, parentRel, name, kind, content ?? '');
        clearWarmCache();
        return okResult('created', { kind: 'entry_created', created });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_rename_entry',
    {
      description: 'Rename or move a file or folder within the workspace.',
      inputSchema: z.object({
        root: z.string().min(1),
        oldRel: z.string().min(1),
        newRel: z.string().min(1),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, oldRel, newRel }) => {
      try {
        const renamed = await renameEntry(root, oldRel, newRel);
        clearWarmCache();
        return okResult('renamed', { kind: 'entry_renamed', renamed });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_duplicate_entry',
    {
      description: 'Duplicate a file or folder next to the original.',
      inputSchema: z.object({
        root: z.string().min(1),
        relPath: z.string().min(1),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, relPath }) => {
      try {
        const duplicated = await duplicateEntry(root, relPath);
        clearWarmCache();
        return okResult('duplicated', { kind: 'entry_duplicated', duplicated });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_delete_entry',
    {
      description: 'Delete a file, symlink, or directory safely.',
      inputSchema: z.object({
        root: z.string().min(1),
        relPath: z.string().min(1),
        recursive: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, relPath, recursive }) => {
      try {
        const deleted = await deleteEntry(root, relPath, recursive ?? false);
        clearWarmCache();
        return okResult('ok', { kind: 'entry_deleted', deleted });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_search',
    {
      description: 'Search files by fuzzy filename or text content across the workspace.',
      inputSchema: z.object({
        root: z.string().min(1),
        query: z.string(),
        mode: z.enum(['files', 'content']).default('files'),
        includeIgnored: z.boolean().optional(),
        caseSensitive: z.boolean().optional(),
        limit: z.number().int().min(10).max(200).optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, query, mode, includeIgnored, caseSensitive, limit }) => {
      try {
        const result = await searchWorkspace(root, query, {
          mode,
          includeIgnored,
          caseSensitive,
          limit,
        });
        return okResult('ok', { kind: 'search', ...result });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_git_changed',
    {
      description: 'Return all Git-modified, staged, conflicted, and untracked files under the workspace.',
      inputSchema: z.object({
        root: z.string().min(1),
        forceRefresh: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, forceRefresh }) => {
      try {
        const validRoot = validateRootDir(root);
        const { repo, snapshot } = await getGitStatus(validRoot, forceRefresh ?? true);
        const files = listChangedFilesUnderRoot(validRoot, snapshot);
        return okResult('ok', {
          kind: 'git_changed',
          git: buildGitSummary(repo, snapshot, validRoot),
          files,
        });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_git_sync',
    {
      description: 'Lightweight Git state synchronization returning changed files only when fingerprint changed.',
      inputSchema: z.object({
        root: z.string().min(1),
        prevFingerprint: z.string().optional(),
        forceRefresh: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, prevFingerprint, forceRefresh }) => {
      try {
        const validRoot = validateRootDir(root);
        const res = await syncGitWorkspace(validRoot, prevFingerprint || undefined, forceRefresh ?? true);
        if (res.changed && warmBootstrap && warmBootstrap.root === validRoot) {
          markWarmStale(true);
        }
        return okResult('ok', { kind: 'git_sync', ...res });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_git_diff',
    {
      description: 'Return unified Git diff for a workspace file.',
      inputSchema: z.object({
        root: z.string().min(1),
        relPath: z.string().min(1),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, relPath }) => {
      try {
        const validRoot = validateRootDir(root);
        const { absPath, normRel } = resolveInsideRoot(validRoot, relPath);
        const repo = await detectGitRepo(validRoot);
        if (!repo.isRepo) {
          return okResult('ok', { kind: 'git_diff', relPath: normRel, hasDiff: false, diff: '', diffHtml: '', truncated: false });
        }
        const res = await getGitDiff(repo.repoRoot, absPath);
        const diffHtml = res.hasDiff ? renderDiffHtml(res.diff) : '';
        return okResult('ok', { kind: 'git_diff', relPath: normRel, ...res, diffHtml });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_git_branches',
    {
      description: 'List local and remote Git branches for the workspace repository.',
      inputSchema: z.object({
        root: z.string().min(1),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root }) => {
      try {
        const validRoot = validateRootDir(root);
        const result = await listGitBranches(validRoot);
        return okResult('ok', { kind: 'git_branches', ...result });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_git_checkout',
    {
      description: 'Switch to an existing local/remote Git branch or create a new branch from HEAD.',
      inputSchema: z.object({
        root: z.string().min(1),
        branch: z.string().min(1),
        kind: z.enum(['local', 'remote']).optional(),
        create: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, branch, kind, create }) => {
      try {
        const validRoot = validateRootDir(root);
        const result = await checkoutGitBranch(validRoot, { branch, kind, create });
        clearWarmCache();
        return okResult(`Switched to ${result.branch}`, { kind: 'git_checkout', ...result });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_explain_ignore',
    {
      description: 'Explain which .gitignore rule and source file causes a path to be ignored.',
      inputSchema: z.object({
        root: z.string().min(1),
        relPath: z.string().min(1),
        isDir: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, relPath, isDir }) => {
      try {
        const validRoot = validateRootDir(root);
        const { absPath, normRel } = resolveInsideRoot(validRoot, relPath);
        const repo = await detectGitRepo(validRoot);
        const rule = repo.isRepo ? await explainGitIgnore(repo.repoRoot, absPath, isDir ?? false) : undefined;
        return okResult('ok', { kind: 'ignore_rule', relPath: normRel, rule: rule ?? null });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_save_prefs',
    {
      description: 'Persist display, sorting, and Git-ignore styling preferences.',
      inputSchema: z.object({
        lang: z.enum(['zh', 'en']).optional(),
        codeTheme: z.enum(['one', 'catppuccin', 'github', 'tokyo', 'dracula', 'nord', 'solarized', 'gruvbox', 'rosepine', 'vscode']).optional(),
        folderTheme: z.enum(['semantic', 'vibrant', 'pastel', 'nordic', 'amber', 'mono']).optional(),
        folderStyle: z.enum(['material', 'catppuccin', 'symbols', 'bearded', 'macos', 'vscode', 'outline', 'minimal']).optional(),
        ignoreMode: z.enum(['dim', 'hide', 'normal']).optional(),
        ignoreItalic: z.boolean().optional(),
        ignoreBlur: z.boolean().optional(),
        ignoreOpacity: z.number().min(0.2).max(0.85).optional(),
        showHidden: z.boolean().optional(),
        showGitDir: z.boolean().optional(),
        showGitStatus: z.boolean().optional(),
        sortBy: z.enum(['name', 'mtime', 'size']).optional(),
        sortDir: z.enum(['asc', 'desc']).optional(),
        foldersFirst: z.boolean().optional(),
        wordWrap: z.boolean().optional(),
        fontSize: z.number().min(10).max(20).optional(),
        autoCheckUpdates: z.boolean().optional(),
        dismissedUpdateVersion: z.string().max(64).optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async (patch) => {
      try {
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
          } else {
            prebakeServedHtmlFromWarm();
          }
        }
        return okResult('ok', { kind: 'prefs', prefs });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_ui_assets',
    {
      description: 'Return lazy-loaded UI assets (all theme CSS + folder styles for Settings, editor CSS + syntax keywords, or secondary language pack).',
      inputSchema: z.object({
        kind: z.enum(['settings', 'lang', 'editor']),
        lang: z.enum(['zh', 'en']).optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ kind, lang }) => {
      try {
        const assets = loadUiAssets();
        if (!assets) {
          throw new Error('UI assets bundle missing.');
        }
        if (kind === 'settings') {
          return okResult('ok', {
            kind: 'ui_assets_settings',
            allThemesCss: assets.allThemesCss,
            folderStyles: assets.folderStyles,
          });
        }
        if (kind === 'editor') {
          return okResult('ok', {
            kind: 'ui_assets_editor',
            editorCss: assets.editorCss ?? '',
            highlightKeywords: assets.highlightKeywords ?? {},
          });
        }
        const targetLang = lang === 'en' ? 'en' : 'zh';
        return okResult('ok', {
          kind: 'ui_assets_lang',
          lang: targetLang,
          raw: assets.i18n[targetLang] ?? assets.i18n.zh,
        });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_render_preview',
    {
      description: 'Render Markdown or CSV/TSV text into XSS-safe HTML on the server.',
      inputSchema: z.object({
        kind: z.enum(['markdown', 'csv', 'tsv']),
        content: z.string(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ kind, content }) => {
      try {
        const html =
          kind === 'markdown'
            ? renderMarkdownPreview(content)
            : renderCsvTablePreview(content, kind === 'tsv');
        return okResult('ok', { kind: 'preview_html', html, css: loadUiAssets()?.previewCss ?? '' });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_check_update',
    {
      description: 'Check GitHub Releases for a newer version of FileTree (6-hour cache unless force=true).',
      inputSchema: z.object({
        force: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ force }) => {
      try {
        updateChecker.refreshCurrentVersionFromDisk();
        const result = await updateChecker.check(force ?? false);
        return okResult('ok', { kind: 'update_check', ...result });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_perform_upgrade',
    {
      description: 'Start a non-blocking background self-upgrade to the latest GitHub Release.',
      inputSchema: z.object({}),
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const status = updateChecker.startUpgrade();
        return okResult('ok', { kind: 'upgrade_status', ...status });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_upgrade_status',
    {
      description: 'Read current background self-upgrade progress.',
      inputSchema: z.object({}),
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const status = updateChecker.getUpgradeStatus();
        return okResult('ok', { kind: 'upgrade_status', ...status });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_version',
    {
      description: 'Return the currently installed FileTree version.',
      inputSchema: z.object({}),
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        updateChecker.refreshCurrentVersionFromDisk();
        return okResult('ok', { kind: 'version', version: updateChecker.getCurrentVersion(), pid: process.pid });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  return server;
}

async function main() {
  const dataDir = parseDataDir(process.argv.slice(2));
  const server = createFileTreeServer(dataDir);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

// Run stdio server only when executed directly as main entrypoint (symlink-safe).
function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    return fsSync.realpathSync(process.argv[1]) === fsSync.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isMainModule()) {
  main().catch((err) => {
    process.stderr.write(`filetree-server fatal: ${err instanceof Error ? err.stack || err.message : String(err)}\n`);
    process.exit(1);
  });
}
