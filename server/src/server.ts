/**
 * MCP App stdio server for the FileTree Antigravity plugin.
 *
 * Exposes a lightweight, Git-aware file explorer as an Antigravity MCP App
 * (side pane + full-page sidebar + inline chat) with lazy tree loading,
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

const APP_URI = 'ui://filetree/app.html';

const PANE_META = {
  ui: { resourceUri: APP_URI },
  'com.google.antigravity/ui': {
    entrypoints: [
      { type: 'global', title: 'FileTree' },
    ],
  },
} as const;

const APP_ONLY_META = {
  ui: { visibility: ['app'] },
} as const;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_HTML_PATH = path.join(PLUGIN_ROOT, 'ui', 'dist', 'app.html');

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

  const server = new McpServer({
    name: 'filetree',
    version: '1.1.0',
  });

  server.registerResource(
    'FileTree App',
    APP_URI,
    {
      description: 'Lightweight Git-aware file explorer, viewer, and editor UI.',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: { ui: { prefersBorder: false } },
    },
    async () => {
      const htmlPath = process.env.FILETREE_APP_HTML || DEFAULT_HTML_PATH;
      let html: string;
      try {
        html = await fs.readFile(htmlPath, 'utf8');
      } catch {
        html =
          '<!doctype html><html><body style="font-family:sans-serif;padding:16px">' +
          '<h3>FileTree UI bundle missing</h3><p>Run <code>npm run build</code> to generate ui/dist/app.html.</p>' +
          '</body></html>';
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
  // Public entrypoint tool (visible to the model & side pane / sidebar menus)
  // -------------------------------------------------------------------------
  server.registerTool(
    'open_file_explorer',
    {
      title: 'FileTree',
      description:
        'Open the lightweight Git-aware FileTree explorer in the side pane or sidebar to browse, view, edit, rename, create, search, and delete workspace files with gitignore styling.',
      inputSchema: z.object({
        root: z.string().optional().describe('Optional workspace directory path to open.'),
        file: z.string().optional().describe('Optional relative or absolute file path to open immediately.'),
      }),
      _meta: PANE_META,
    },
    async (args) => {
      try {
        let prefs = await prefsStore.load();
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

        const root = await resolveDefaultRoot(requestedRoot || undefined, prefs);
        if (requestedRoot) {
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

        const gitLabel = listing.git.isRepo
          ? `git:${listing.git.branch} (${listing.git.changedCount} changed)`
          : 'non-git directory';
        const text = `Opened FileTree at ${root} (${listing.totalCount} entries, ${gitLabel}).${
          initialFileRel ? ` Selected file: ${initialFileRel}.` : ''
        }`;

        return okResult(text, {
          kind: 'bootstrap',
          root,
          workspaces,
          prefs,
          listing,
          downloadDefaults,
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
        const prefs = await prefsStore.load();
        const root = await resolveDefaultRoot(requestedRoot || undefined, prefs);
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
        return okResult('ok', { kind: 'bootstrap', root, workspaces, prefs, listing, downloadDefaults });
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
        const root = await resolveDefaultRoot(rawRoot, await prefsStore.load());
        const prefs = await prefsStore.rememberRoot(root);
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
        return okResult('ok', { kind: 'root_state', root, workspaces, prefs, listing, downloadDefaults });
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
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, relPath, maxBytes }) => {
      try {
        const file = await readFileEntry(root, relPath, { maxBytes });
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
          git: buildGitSummary(repo, snapshot),
          files,
        });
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
          return okResult('ok', { kind: 'git_diff', relPath: normRel, hasDiff: false, diff: '', truncated: false });
        }
        const res = await getGitDiff(repo.repoRoot, absPath);
        return okResult('ok', { kind: 'git_diff', relPath: normRel, ...res });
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
        folderTheme: z.enum(['semantic', 'vibrant', 'pastel', 'nordic', 'mono']).optional(),
        folderStyle: z.enum(['material', 'outline', 'minimal']).optional(),
        downloadMode: z.enum(['browser', 'path']).optional(),
        downloadDir: z.string().optional(),
        downloadAskPath: z.boolean().optional(),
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
      }),
      _meta: APP_ONLY_META,
    },
    async (patch) => {
      try {
        const prefs = await prefsStore.update(patch);
        return okResult('ok', { kind: 'prefs', prefs });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_download_entry',
    {
      description: 'Read raw file bytes (or zipped folder archive) as base64 for local download.',
      inputSchema: z.object({
        root: z.string().min(1),
        relPath: z.string().default(''),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, relPath }) => {
      try {
        const dl = await prepareDownloadEntry(root, relPath, { maxBytes: 8 * 1024 * 1024 });
        return okResult('ok', {
          kind: 'download',
          filename: dl.filename,
          mimeType: dl.mimeType,
          base64: dl.data.toString('base64'),
          size: dl.size,
          isArchive: dl.isArchive,
          fileCount: dl.fileCount,
        });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_list_subfolders',
    {
      description: 'List immediate subdirectories for the download destination picker.',
      inputSchema: z.object({
        dir: z.string().default(''),
        showHidden: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ dir, showHidden }) => {
      try {
        const res = await listSubfolders(dir, showHidden ?? false);
        return okResult('ok', { kind: 'subfolders', ...res });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_save_download',
    {
      description: 'Save a workspace file or zipped folder directly into a chosen destination directory.',
      inputSchema: z.object({
        root: z.string().min(1),
        relPath: z.string().default(''),
        destDir: z.string().min(1),
        filename: z.string().optional(),
        inlineContent: z.string().optional(),
        overwrite: z.boolean().optional(),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root, relPath, destDir, filename, inlineContent, overwrite }) => {
      try {
        const saved = await saveDownloadToPath(root, relPath, destDir, {
          filename,
          inlineContent,
          overwrite,
        });
        return okResult('saved', { kind: 'download_saved', ...saved });
      } catch (err) {
        return errResult(err);
      }
    },
  );

  server.registerTool(
    'app_toggle_pin',
    {
      description: 'Pin or unpin a workspace directory in the quick switcher.',
      inputSchema: z.object({
        root: z.string().min(1),
      }),
      _meta: APP_ONLY_META,
    },
    async ({ root }) => {
      try {
        const validRoot = validateRootDir(root);
        const prefs = await prefsStore.togglePinnedRoot(validRoot);
        const workspaces = await discoverWorkspaces(prefs);
        return okResult('ok', { kind: 'pin_updated', prefs, workspaces });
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
