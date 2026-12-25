import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const SERVER_BUNDLE = path.join(PLUGIN_ROOT, 'server', 'dist', 'server.mjs');

function git(cwd, args) {
  execFileSync('git', args, {
    cwd,
    stdio: 'pipe',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test User',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test User',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
}

function makeTempFixtureRepo() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'filetree-test-'));
  const repoDir = path.join(base, 'repo');
  const dataDir = path.join(base, 'data');
  fs.mkdirSync(repoDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });

  git(repoDir, ['init', '-q']);
  fs.writeFileSync(path.join(repoDir, '.gitignore'), '*.log\n!important.log\nbuild/\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Hello FileTree\n\nInitial line.\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'tracked.log'), 'force-tracked log\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'important.log'), 'unignored log\n', 'utf8');
  fs.mkdirSync(path.join(repoDir, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(repoDir, 'sub', '.gitignore'), '*.tmp\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'sub', 'keep.txt'), 'needle token alpha\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'sub', '中文笔记.txt'), 'unicode needle beta\n', 'utf8');

  git(repoDir, ['add', '.gitignore', 'README.md', 'important.log', 'sub/.gitignore', 'sub/keep.txt', 'sub/中文笔记.txt']);
  git(repoDir, ['add', '-f', 'tracked.log']);
  git(repoDir, ['commit', '-q', '-m', 'init']);

  // Create ignored, untracked, modified, binary, and image files after commit.
  fs.writeFileSync(path.join(repoDir, 'debug.log'), 'ignored debug output\n', 'utf8');
  fs.mkdirSync(path.join(repoDir, 'build'), { recursive: true });
  fs.writeFileSync(path.join(repoDir, 'build', 'artifact.js'), 'console.log(1);\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'sub', 'cache.tmp'), 'nested ignored temp\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, '.git', 'info', 'exclude'), 'local.secret\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'local.secret'), 'excluded locally\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Hello FileTree\n\nModified line.\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'sub', 'new_untracked.ts'), 'export const answer = 42;\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'sample.bin'), Buffer.from([0x89, 0x00, 0x01, 0x02, 0x00, 0xff]));
  // Tiny 1x1 transparent PNG
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  fs.writeFileSync(path.join(repoDir, 'pixel.png'), tinyPng);

  return { base, repoDir, dataDir };
}

async function connectClient(dataDir) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_BUNDLE, '--data-dir', dataDir],
    stderr: 'pipe',
  });
  const client = new Client({ name: 'filetree-test-client', version: '1.0.0' });
  await client.connect(transport);
  return { client, transport };
}

test('FileTree MCP server handshake, gitignore semantics, CRUD, diff, and search', async (t) => {
  const { base, repoDir, dataDir } = makeTempFixtureRepo();
  const { client, transport } = await connectClient(dataDir);

  t.after(async () => {
    await client.close().catch(() => {});
    await transport.close().catch(() => {});
    fs.rmSync(base, { recursive: true, force: true });
  });

  // 0. Verify boot-time eager MCP config (direct node launch, zero bash wrapper, no duplicate Sidecar)
  const mcpCfg = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'mcp_config.json'), 'utf8'));
  assert.equal(mcpCfg.mcpServers?.explorer?.command, 'node', 'mcp_config must invoke node directly for bundled runtime fallback');
  assert.equal(mcpCfg.mcpServers?.explorer?.tools?.open_file_explorer?.eager, true, 'open_file_explorer must be eager-loaded on Antigravity launch');
  assert.equal(fs.existsSync(path.join(PLUGIN_ROOT, 'sidecars')), false, 'superseded sidecars directory must not exist');

  // 1. Verify tools & _meta entrypoints (right-hand aux_pane only, no left-sidebar global) + UI resource
  const { tools } = await client.listTools();
  const openTool = tools.find((x) => x.name === 'open_file_explorer');
  assert.ok(openTool, 'open_file_explorer tool must be registered');
  assert.equal(openTool._meta?.ui?.resourceUri, 'ui://filetree/app.html');
  const entrypoints = openTool._meta?.['com.google.antigravity/ui']?.entrypoints;
  assert.ok(Array.isArray(entrypoints) && entrypoints.length === 1);
  assert.deepEqual(
    entrypoints.map((e) => e.type),
    ['aux_pane'],
  );

  const appTools = tools.filter((x) => x.name.startsWith('app_'));
  assert.ok(appTools.some((x) => x.name === 'app_bootstrap'), 'app_bootstrap fallback must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_git_branches'), 'app_git_branches must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_git_checkout'), 'app_git_checkout must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_git_sync'), 'app_git_sync must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_check_update'), 'app_check_update must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_perform_upgrade'), 'app_perform_upgrade must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_upgrade_status'), 'app_upgrade_status must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_version'), 'app_version must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_ui_assets'), 'app_ui_assets must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_render_preview'), 'app_render_preview must be registered');
  assert.equal(appTools.some((x) => x.name === 'app_prepare_download_link'), false, 'LocalForward download link tool must not be registered');
  assert.equal(appTools.some((x) => x.name === 'app_download_entry'), false, 'download tool must not be registered');
  assert.ok(appTools.length >= 14, 'expected all app-only tools');
  for (const tool of appTools) {
    assert.deepEqual(tool._meta?.ui?.visibility, ['app'], `${tool.name} must be app-only`);
  }

  const { resources } = await client.listResources();
  const uiRes = resources.find((r) => r.uri === 'ui://filetree/app.html');
  assert.ok(uiRes, 'UI resource must be registered');
  assert.equal(uiRes.mimeType, 'text/html;profile=mcp-app');

  const diskHtml = fs.readFileSync(path.join(PLUGIN_ROOT, 'ui', 'dist', 'app.html'), 'utf8');
  assert.ok(diskHtml.includes('window.__FILETREE_BOOT__=/*__FILETREE_BOOT__*/null;'), 'disk app.html must keep clean SSR placeholder');
  assert.ok(diskHtml.includes('window.__FILETREE_I18N__=/*__FILETREE_I18N__*/null;'), 'disk app.html must keep clean i18n placeholder');
  assert.ok(diskHtml.includes('/*__FILETREE_THEME_CSS__*/'), 'disk app.html must keep clean active-theme CSS slot');
  assert.equal(diskHtml.includes('.md-preview{'), false, 'lazy preview CSS must be omitted from initial app.html');
  assert.equal(diskHtml.includes('.theme-grid{'), false, 'lazy settings popover CSS must be omitted from initial app.html');
  assert.equal(diskHtml.includes('.editor-shell{'), false, 'lazy editor CSS must be omitted from initial app.html');
  assert.ok(
    Buffer.byteLength(diskHtml, 'utf8') < 200 * 1024,
    `UI HTML shell on disk should stay slim (<200 KiB), got ${(Buffer.byteLength(diskHtml, 'utf8') / 1024).toFixed(1)} KiB`,
  );

  const resContent = await client.readResource({ uri: 'ui://filetree/app.html' });
  const html = resContent.contents[0]?.text ?? '';
  assert.ok(html.includes('<!doctype html>') && html.includes('.is-ignored'), 'UI HTML bundle must be populated');
  assert.ok(html.includes('.sel-float-btn') && html.includes('.just-cited'), 'UI HTML must include floating cite chip and transient flash styles');
  assert.ok(html.includes('.ft-tooltip') && html.includes('data-tip'), 'UI HTML must include delayed bilingual tooltip support');
  assert.ok(html.includes('.branch-popover') && html.includes('.not-git'), 'UI HTML must include Git branch switcher and non-Git indicator styles');
  assert.ok(html.includes('window.__FILETREE_I18N__={"lang":"zh"'), 'resources/read must inline ONLY the active language pack');
  assert.equal(html.includes('Switch Git Branch'), false, 'zh-specialized HTML must omit unused English strings');
  assert.equal(html.includes('LocalForward'), false, 'UI HTML must not contain SSH LocalForward instructions');
  assert.ok(!html.includes('type="module"'), 'UI HTML must use classic inline IIFE script');
  assert.ok(Buffer.byteLength(html, 'utf8') < 225 * 1024, `Served UI HTML (with active locale/theme/SSR) should stay slim (<225 KiB), got ${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KiB`);

  // 2. Verify bootstrap & exact gitignore classification
  // Manual no-arg side-pane open returns slim bootstrap_ack (avoids duplicating SSR listing over SSH)
  const manualOpenRes = await client.callTool({ name: 'open_file_explorer', arguments: {} });
  assert.equal(manualOpenRes.structuredContent.kind, 'bootstrap_ack');
  assert.equal(manualOpenRes.structuredContent.listing, undefined);
  assert.ok(manualOpenRes.content[0]?.text?.startsWith('Opened FileTree at '));

  // Explicit root/file agent call still returns full bootstrap payload to update the pane in place
  const bootRes = await client.callTool({ name: 'open_file_explorer', arguments: { root: repoDir } });
  const boot = bootRes.structuredContent;
  assert.equal(boot.kind, 'bootstrap');
  assert.equal(boot.listing.git.isRepo, true);

  // Verify warm SSR pre-hydration injects bootstrap JSON directly into ui://filetree/app.html
  const warmHtmlRes = await client.readResource({ uri: 'ui://filetree/app.html' });
  const warmHtml = warmHtmlRes.contents[0]?.text ?? '';
  assert.ok(
    warmHtml.includes('window.__FILETREE_BOOT__={"kind":"bootstrap"'),
    'warm resources/read must inline SSR bootstrap JSON for Frame-1 paint',
  );

  const byName = new Map(boot.listing.entries.map((e) => [e.name, e]));
  assert.equal(byName.get('debug.log')?.ignored, true, '*.log should be ignored');
  assert.equal(byName.get('build')?.ignored, true, 'build/ dir should be ignored');
  assert.equal(byName.get('local.secret')?.ignored, true, '.git/info/exclude should be honored');
  assert.equal(byName.get('important.log')?.ignored, false, '!important.log negation should be unignored');
  assert.equal(byName.get('tracked.log')?.ignored, false, 'already-tracked file must NOT be marked ignored');
  assert.equal(byName.get('README.md')?.gitStatus?.code, 'M', 'modified file should carry M badge');
  assert.equal(byName.get('sub')?.gitDirStatus, 'untracked', 'parent dir should propagate child untracked status');

  // Nested .gitignore check
  const subListRes = await client.callTool({
    name: 'app_list_dir',
    arguments: { root: repoDir, relPath: 'sub' },
  });
  const subByName = new Map(subListRes.structuredContent.listing.entries.map((e) => [e.name, e]));
  assert.equal(subByName.get('cache.tmp')?.ignored, true, 'nested sub/.gitignore should ignore *.tmp');
  assert.equal(subByName.get('keep.txt')?.ignored, false);
  assert.equal(subByName.get('new_untracked.ts')?.gitStatus?.code, '?');

  // Hide-ignored mode check
  const hiddenListRes = await client.callTool({
    name: 'app_list_dir',
    arguments: { root: repoDir, relPath: '', ignoreMode: 'hide' },
  });
  const hiddenNames = new Set(hiddenListRes.structuredContent.listing.entries.map((e) => e.name));
  assert.equal(hiddenNames.has('debug.log'), false, 'hide mode must omit ignored files');
  assert.equal(hiddenNames.has('build'), false, 'hide mode must omit ignored dirs');
  assert.equal(hiddenNames.has('important.log'), true, 'hide mode must keep negated files');

  // 3. Verify read file (text + ignoreRule explanation + binary + image)
  const ignoredRead = await client.callTool({
    name: 'app_read_file',
    arguments: { root: repoDir, relPath: 'debug.log' },
  });
  assert.equal(ignoredRead.structuredContent.file.ignored, true);
  assert.equal(ignoredRead.structuredContent.file.ignoreRule?.pattern, '*.log');
  assert.equal(ignoredRead.structuredContent.file.ignoreRule?.source, '.gitignore');

  const negatedRead = await client.callTool({
    name: 'app_read_file',
    arguments: { root: repoDir, relPath: 'important.log' },
  });
  assert.equal(negatedRead.structuredContent.file.ignored, false, 'negated !important.log must not report ignored on read');

  const binRead = await client.callTool({
    name: 'app_read_file',
    arguments: { root: repoDir, relPath: 'sample.bin' },
  });
  assert.equal(binRead.structuredContent.file.fileKind, 'binary');

  const imgRead = await client.callTool({
    name: 'app_read_file',
    arguments: { root: repoDir, relPath: 'pixel.png' },
  });
  assert.equal(imgRead.structuredContent.file.fileKind, 'image');
  assert.ok(imgRead.structuredContent.file.dataUri.startsWith('data:image/png;base64,'));

  // 4. Verify Git diff & changed files list
  const changedRes = await client.callTool({
    name: 'app_git_changed',
    arguments: { root: repoDir, forceRefresh: true },
  });
  assert.ok(changedRes.structuredContent.files.some((f) => f.relPath === 'README.md'));
  const diffRes = await client.callTool({
    name: 'app_git_diff',
    arguments: { root: repoDir, relPath: 'README.md' },
  });
  assert.equal(diffRes.structuredContent.hasDiff, true);
  assert.ok(diffRes.structuredContent.diff.includes('+Modified line.'));
  assert.ok(diffRes.structuredContent.diffHtml.includes('diff-add'), 'app_git_diff must return pre-rendered diffHtml');

  // Verify lazy UI assets (including Settings popover CSS) and server-side Markdown/CSV preview tools
  const settingsAssets = await client.callTool({ name: 'app_ui_assets', arguments: { kind: 'settings' } });
  assert.ok(settingsAssets.structuredContent.allThemesCss.includes('data-code-theme=tokyo'));
  assert.ok(
    settingsAssets.structuredContent.allThemesCss.includes('.popover{') &&
      settingsAssets.structuredContent.allThemesCss.includes('.theme-grid'),
    'lazy settings bundle must carry settings popover CSS',
  );
  assert.ok(settingsAssets.structuredContent.folderStyles.catppuccin?.length === 2);

  const editorAssets = await client.callTool({ name: 'app_ui_assets', arguments: { kind: 'editor' } });
  assert.equal(editorAssets.structuredContent.kind, 'ui_assets_editor');
  assert.ok(editorAssets.structuredContent.editorCss.includes('.editor-shell{'), 'lazy editor bundle must carry editor CSS');
  assert.ok(editorAssets.structuredContent.highlightKeywords?.py?.includes('def'), 'lazy editor bundle must carry keyword dictionaries');

  const enAsset = await client.callTool({ name: 'app_ui_assets', arguments: { kind: 'lang', lang: 'en' } });
  assert.equal(enAsset.structuredContent.lang, 'en');
  assert.equal(enAsset.structuredContent.raw.s.branchPopoverTitle, 'Switch Git Branch');

  const mdRender = await client.callTool({
    name: 'app_render_preview',
    arguments: { kind: 'markdown', content: '# Title\n```python\ndef f(): return 1\n```' },
  });
  assert.ok(mdRender.structuredContent.html.includes('md-preview') && mdRender.structuredContent.html.includes('tok-kw'));
  assert.ok(mdRender.structuredContent.css.includes('.md-preview{'), 'app_render_preview must return lazy preview CSS');

  const csvRender = await client.callTool({
    name: 'app_render_preview',
    arguments: { kind: 'csv', content: 'a,b\n1,2\n' },
  });
  assert.ok(csvRender.structuredContent.html.includes('csv-table'));
  assert.ok(csvRender.structuredContent.css.includes('.csv-table{'), 'app_render_preview must include CSV table CSS');

  // Fast-path file read skipping git check-ignore when caller passes knownIgnored: false
  const fastRead = await client.callTool({
    name: 'app_read_file',
    arguments: { root: repoDir, relPath: 'README.md', knownIgnored: false },
  });
  assert.equal(fastRead.structuredContent.file.ignored, false);

  // 4b. Verify Git branch listing, creation, switching, and validation
  const branchesInit = await client.callTool({
    name: 'app_git_branches',
    arguments: { root: repoDir },
  });
  assert.equal(branchesInit.structuredContent.isRepo, true);
  const origBranch = branchesInit.structuredContent.current;
  assert.ok(origBranch && branchesInit.structuredContent.branches.some((b) => b.name === origBranch && b.current));

  const createBranchRes = await client.callTool({
    name: 'app_git_checkout',
    arguments: { root: repoDir, branch: 'feat/branch-switcher', create: true },
  });
  assert.equal(createBranchRes.isError, undefined);
  assert.equal(createBranchRes.structuredContent.branch, 'feat/branch-switcher');
  assert.equal(createBranchRes.structuredContent.git.branch, 'feat/branch-switcher');

  const branchesAfter = await client.callTool({
    name: 'app_git_branches',
    arguments: { root: repoDir },
  });
  assert.equal(branchesAfter.structuredContent.current, 'feat/branch-switcher');
  assert.ok(branchesAfter.structuredContent.branches.some((b) => b.name === origBranch && !b.current));

  const switchBackRes = await client.callTool({
    name: 'app_git_checkout',
    arguments: { root: repoDir, branch: origBranch, kind: 'local' },
  });
  assert.equal(switchBackRes.isError, undefined);
  assert.equal(switchBackRes.structuredContent.branch, origBranch);

  const badBranchRes = await client.callTool({
    name: 'app_git_checkout',
    arguments: { root: repoDir, branch: '-invalid', create: true },
  });
  assert.equal(badBranchRes.isError, true);

  // 4c. Verify graceful non-Git directory handling
  const nonGitDir = path.join(base, 'plain-folder');
  fs.mkdirSync(nonGitDir, { recursive: true });
  fs.writeFileSync(path.join(nonGitDir, 'notes.txt'), 'not a git repository\n', 'utf8');

  const nonGitList = await client.callTool({
    name: 'app_list_dir',
    arguments: { root: nonGitDir, relPath: '' },
  });
  assert.equal(nonGitList.isError, undefined);
  assert.equal(nonGitList.structuredContent.listing.git.isRepo, false);
  assert.equal(nonGitList.structuredContent.listing.git.branch, '');
  assert.ok(nonGitList.structuredContent.listing.entries.some((e) => e.name === 'notes.txt' && !e.ignored));

  const nonGitBranches = await client.callTool({
    name: 'app_git_branches',
    arguments: { root: nonGitDir },
  });
  assert.equal(nonGitBranches.isError, undefined);
  assert.equal(nonGitBranches.structuredContent.isRepo, false);
  assert.deepEqual(nonGitBranches.structuredContent.branches, []);

  const nonGitCheckout = await client.callTool({
    name: 'app_git_checkout',
    arguments: { root: nonGitDir, branch: 'main' },
  });
  assert.equal(nonGitCheckout.isError, true);
  assert.equal(nonGitCheckout.structuredContent.code, 'ENOTREPO');

  // 5. Verify Create, Write + Conflict Guard, Rename, Duplicate, Delete
  const createdRes = await client.callTool({
    name: 'app_create_entry',
    arguments: { root: repoDir, parentRel: '', name: 'nested/demo.ts', kind: 'file', content: 'const x = 1;\n' },
  });
  assert.equal(createdRes.structuredContent.created.relPath, 'nested/demo.ts');

  const readDemo = await client.callTool({
    name: 'app_read_file',
    arguments: { root: repoDir, relPath: 'nested/demo.ts' },
  });
  const mtime1 = readDemo.structuredContent.file.mtimeMs;

  // Simulate external disk edit and confirm conflict protection blocks stale write
  const futureTime = new Date(Date.now() + 5000);
  fs.writeFileSync(path.join(repoDir, 'nested', 'demo.ts'), 'const x = 99;\n', 'utf8');
  fs.utimesSync(path.join(repoDir, 'nested', 'demo.ts'), futureTime, futureTime);

  const conflictWrite = await client.callTool({
    name: 'app_write_file',
    arguments: { root: repoDir, relPath: 'nested/demo.ts', content: 'const x = 2;\n', expectedMtimeMs: mtime1 },
  });
  assert.equal(conflictWrite.isError, true);
  assert.equal(conflictWrite.structuredContent.code, 'ECONFLICT');

  const forceWrite = await client.callTool({
    name: 'app_write_file',
    arguments: { root: repoDir, relPath: 'nested/demo.ts', content: 'const x = 2;\n', force: true },
  });
  assert.equal(forceWrite.isError, undefined);
  assert.equal(fs.readFileSync(path.join(repoDir, 'nested', 'demo.ts'), 'utf8'), 'const x = 2;\n');

  // Path escape protection
  const escapeRes = await client.callTool({
    name: 'app_read_file',
    arguments: { root: repoDir, relPath: '../../etc/passwd' },
  });
  assert.equal(escapeRes.isError, true);

  // Rename & Duplicate
  const renRes = await client.callTool({
    name: 'app_rename_entry',
    arguments: { root: repoDir, oldRel: 'nested/demo.ts', newRel: 'nested/renamed.ts' },
  });
  assert.equal(renRes.structuredContent.renamed.newRel, 'nested/renamed.ts');

  const dupRes = await client.callTool({
    name: 'app_duplicate_entry',
    arguments: { root: repoDir, relPath: 'nested/renamed.ts' },
  });
  assert.equal(dupRes.structuredContent.duplicated.relPath, 'nested/renamed copy.ts');

  // Safe non-empty dir delete requires recursive confirmation
  const delNonEmpty = await client.callTool({
    name: 'app_delete_entry',
    arguments: { root: repoDir, relPath: 'nested', recursive: false },
  });
  assert.equal(delNonEmpty.structuredContent.deleted.deleted, false);
  assert.equal(delNonEmpty.structuredContent.deleted.requiresRecursive, true);
  assert.equal(delNonEmpty.structuredContent.deleted.childCount, 2);

  const delRecursive = await client.callTool({
    name: 'app_delete_entry',
    arguments: { root: repoDir, relPath: 'nested', recursive: true },
  });
  assert.equal(delRecursive.structuredContent.deleted.deleted, true);
  assert.equal(fs.existsSync(path.join(repoDir, 'nested')), false);

  // 6. Search (files + content)
  const fileSearchNoIgn = await client.callTool({
    name: 'app_search',
    arguments: { root: repoDir, query: 'debug', mode: 'files', includeIgnored: false },
  });
  assert.equal(fileSearchNoIgn.structuredContent.fileMatches.length, 0, 'default file search skips ignored');

  const fileSearchWithIgn = await client.callTool({
    name: 'app_search',
    arguments: { root: repoDir, query: 'debug', mode: 'files', includeIgnored: true },
  });
  assert.ok(fileSearchWithIgn.structuredContent.fileMatches.some((m) => m.relPath === 'debug.log' && m.ignored));

  const contentSearch = await client.callTool({
    name: 'app_search',
    arguments: { root: repoDir, query: 'needle token', mode: 'content' },
  });
  assert.ok(contentSearch.structuredContent.contentMatches.some((m) => m.relPath === 'sub/keep.txt' && m.line === 1));

  // Unicode / Chinese filename content search via git grep -z
  const cjkSearch = await client.callTool({
    name: 'app_search',
    arguments: { root: repoDir, query: 'unicode needle', mode: 'content' },
  });
  assert.ok(
    cjkSearch.structuredContent.contentMatches.some((m) => m.relPath === 'sub/中文笔记.txt' && m.line === 1),
    'git grep -z must return unquoted UTF-8 CJK paths',
  );

  // 7. Preferences persistence (including code & folder themes + new VS Code folder styles)
  const prefRes = await client.callTool({
    name: 'app_save_prefs',
    arguments: {
      ignoreBlur: true,
      ignoreOpacity: 0.38,
      lang: 'en',
      codeTheme: 'rosepine',
      folderTheme: 'amber',
      folderStyle: 'macos',
    },
  });
  assert.equal(prefRes.structuredContent.prefs.ignoreBlur, true);
  assert.equal(prefRes.structuredContent.prefs.ignoreOpacity, 0.38);
  assert.equal(prefRes.structuredContent.prefs.lang, 'en');
  assert.equal(prefRes.structuredContent.prefs.codeTheme, 'rosepine');
  assert.equal(prefRes.structuredContent.prefs.folderTheme, 'amber');
  assert.equal(prefRes.structuredContent.prefs.folderStyle, 'macos');

  for (const style of ['material', 'catppuccin', 'symbols', 'bearded', 'macos', 'vscode', 'outline', 'minimal']) {
    const styleRes = await client.callTool({
      name: 'app_save_prefs',
      arguments: { folderStyle: style },
    });
    assert.equal(styleRes.structuredContent.prefs.folderStyle, style, `folderStyle=${style} must persist`);
  }

  // 8. Performance smoke check on a synthetic 200-entry repo (zero machine-local paths)
  const perfDir = path.join(base, 'perf-repo');
  fs.mkdirSync(perfDir, { recursive: true });
  git(perfDir, ['init', '-q']);
  fs.writeFileSync(path.join(perfDir, '.gitignore'), 'node_modules/\ndist/\n*.log\n', 'utf8');
  fs.mkdirSync(path.join(perfDir, 'node_modules', 'pkg'), { recursive: true });
  fs.mkdirSync(path.join(perfDir, 'dist'), { recursive: true });
  for (let i = 0; i < 60; i++) {
    fs.writeFileSync(path.join(perfDir, `file_${String(i).padStart(3, '0')}.ts`), `export const n = ${i};\n`, 'utf8');
  }
  for (let i = 0; i < 20; i++) {
    fs.writeFileSync(path.join(perfDir, `trace_${i}.log`), 'ignored log\n', 'utf8');
  }
  git(perfDir, ['add', '.gitignore', 'file_000.ts']);
  git(perfDir, ['commit', '-q', '-m', 'seed']);

  // Also test through a symlinked workspace root (mirrors macOS /var -> /private/var)
  const symlinkRoot = path.join(base, 'perf-link');
  fs.symlinkSync(perfDir, symlinkRoot);

  const t0 = performance.now();
  const perfRes = await client.callTool({
    name: 'app_list_dir',
    arguments: { root: symlinkRoot, relPath: '', forceGitRefresh: true },
  });
  const elapsedMs = performance.now() - t0;
  assert.equal(perfRes.isError, undefined);
  const perfEntries = perfRes.structuredContent.listing.entries;
  assert.ok(perfEntries.length >= 80);
  assert.equal(perfEntries.find((e) => e.name === 'node_modules')?.ignored, true, 'symlinked workspace must still detect gitignored dirs');
  assert.equal(perfEntries.find((e) => e.name === 'trace_0.log')?.ignored, true, 'symlinked workspace must still detect gitignored files');
  assert.ok(elapsedMs < 1000, `synthetic repo listing took too long: ${elapsedMs.toFixed(1)}ms`);
  // Warm bootstrap cache check
  const tWarm0 = performance.now();
  const warmRes = await client.callTool({ name: 'app_bootstrap', arguments: {} });
  const warmMs = performance.now() - tWarm0;
  assert.equal(warmRes.isError, undefined);
  assert.equal(warmRes.structuredContent.kind, 'bootstrap');
  console.log(`Synthetic 80+ entry symlinked repo listing: ${perfEntries.length} entries in ${elapsedMs.toFixed(1)} ms (warm bootstrap: ${warmMs.toFixed(1)} ms)`);
});

test('Multi-language stateful comment/docstring highlighter and VS Code SVG icons', async () => {
  const { build } = await import('esbuild');
  const hlBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'highlight.ts')],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const hlKwBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'highlight_keywords.ts')],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const previewBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'server', 'src', 'preview.ts')],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const icBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'icons.ts')],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const fsStylesBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'folder_styles.ts')],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const i18nBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'i18n.ts')],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const localesBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'i18n_locales.ts')],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const hl = await import('data:text/javascript;base64,' + Buffer.from(hlBundle.outputFiles[0].text).toString('base64'));
  const hlKw = await import('data:text/javascript;base64,' + Buffer.from(hlKwBundle.outputFiles[0].text).toString('base64'));
  hl.installHighlightKeywords(hlKw.HIGHLIGHT_KEYWORD_GROUPS);
  const prev = await import('data:text/javascript;base64,' + Buffer.from(previewBundle.outputFiles[0].text).toString('base64'));
  const ic = await import('data:text/javascript;base64,' + Buffer.from(icBundle.outputFiles[0].text).toString('base64'));
  const fsStyles = await import('data:text/javascript;base64,' + Buffer.from(fsStylesBundle.outputFiles[0].text).toString('base64'));
  const i18n = await import('data:text/javascript;base64,' + Buffer.from(i18nBundle.outputFiles[0].text).toString('base64'));
  const locales = await import('data:text/javascript;base64,' + Buffer.from(localesBundle.outputFiles[0].text).toString('base64'));
  ic.installFolderStyleSvgs(fsStyles.FOLDER_STYLE_SVGS);
  i18n.installLocale('zh', locales.ZH_RAW);
  i18n.installLocale('en', locales.EN_RAW);

  // Python multi-line docstring, # comments, string containing #, function & constant tokens
  const pyLines = hl.highlightLines(
    '"""Module docstring\nwith for and import keywords inside\n"""\nFORMAT = "gc2"\ndef run(x):\n  url = "http://x#notcmt" # trailing\n  return True',
    '.py',
    'demo.py',
  );
  assert.ok(pyLines[0].includes('tok-cmt') && !pyLines[1].includes('tok-kw'));
  assert.ok(pyLines[3].includes('tok-const') && pyLines[3].includes('tok-str'));
  assert.ok(pyLines[4].includes('tok-kw') && pyLines[4].includes('tok-fn'));
  assert.ok(pyLines[5].includes('<span class="tok-str">&quot;http://x#notcmt&quot;</span>'));
  assert.ok(pyLines[5].includes('<span class="tok-cmt"># trailing</span>'));
  assert.ok(pyLines[6].includes('tok-const'));

  // C/TS block comments, SQL --, Lua --[[...]], HTML <!--...-->, SystemVerilog
  const tsLines = hl.highlightLines('/* multi\nconst x = 1;\n*/\nconst u = "https://a"; // real', '.ts', 'a.ts');
  assert.ok(!tsLines[1].includes('tok-kw') && tsLines[1].includes('tok-cmt'));
  assert.ok(tsLines[3].includes('<span class="tok-cmt">// real</span>'));
  assert.ok(hl.highlightLines('-- sql comment\nSELECT 1;', '.sql')[0].includes('tok-cmt'));
  assert.ok(hl.highlightLines('--[[\nlocal a\n]]', '.lua')[1].includes('tok-cmt'));
  assert.ok(hl.highlightLines('<!--\n<div>\n-->', '.html')[1].includes('tok-cmt'));
  assert.equal(hl.getLanguageDisplayName('.sv', 'top.sv'), 'SystemVerilog');
  assert.equal(hl.getLanguageDisplayName('.rs', 'lib.rs'), 'Rust');

  // Markdown fenced code block language aliases & inline code underscore protection (__init__.py)
  const mdPreview = prev.renderMarkdownPreview('Use `__init__.py` and `a * b * c`.\n```python\ndef hello():\n  return True\n```\n```typescript\nconst n = 1;\n```');
  assert.ok(mdPreview.includes('<code>__init__.py</code>'), 'inline code spans must not convert __ to <strong>');
  assert.ok(mdPreview.includes('<code>a * b * c</code>'), 'inline code spans must not convert * to <em>');
  assert.ok(mdPreview.includes('tok-kw') && mdPreview.includes('tok-fn') && mdPreview.includes('tok-num'));
  assert.ok(mdPreview.includes('md-code-block') && mdPreview.includes('md-code-lang'));

  // CSV/TSV preview table and Linguist accent color
  const csvHtml = prev.renderCsvTablePreview('name,note\n"Alice, Jr.",<script>\nBob,42\n', false);
  assert.ok(csvHtml.includes('csv-table') && csvHtml.includes('Alice, Jr.') && csvHtml.includes('&lt;script&gt;'));
  assert.equal(hl.getLanguageAccentColor('.py', 'main.py').toLowerCase(), '#3572a5');
  assert.equal(hl.getLanguageAccentColor('.ts', 'index.ts').toLowerCase(), '#3178c6');

  // VS Code-style icons & CSS-tokenized folders (all 8 VS Code folder styles)
  const pyIcon = ic.fileIconHtml('app.py', '.py', 'file');
  assert.ok(pyIcon.includes('#3776AB') && pyIcon.includes('#FFD43B'));
  const csvIcon = ic.fileIconHtml('metrics.csv', '.csv', 'file');
  assert.ok(csvIcon.includes('#10B981'));
  const envIcon = ic.fileIconHtml('.env.local', '.local', 'file');
  assert.ok(envIcon.includes('#EAB308'));
  const nbIcon = ic.fileIconHtml('exp.ipynb', '.ipynb', 'file');
  assert.ok(nbIcon.includes('#F97316'));
  const licIcon = ic.fileIconHtml('LICENSE', '', 'file');
  assert.ok(licIcon.includes('#F59E0B'));
  const pycacheDir = ic.fileIconHtml('__pycache__', '', 'dir', false, undefined, 'material');
  assert.ok(pycacheDir.includes('fd-py') && pycacheDir.includes('folder-mini-emblem'));
  const srcDir = ic.fileIconHtml('src', '', 'dir', true, undefined, 'material');
  assert.ok(srcDir.includes('fd-src') && srcDir.includes('folder-mini-emblem'));
  const srcOutline = ic.fileIconHtml('src', '', 'dir', false, undefined, 'outline');
  assert.ok(srcOutline.includes('fs-outline') && !srcOutline.includes('folder-mini-emblem'));
  const srcMacos = ic.fileIconHtml('src', '', 'dir', false, undefined, 'macos');
  assert.ok(srcMacos.includes('fs-macos') && srcMacos.includes('folder-macos-glyph'));
  const srcVscode = ic.fileIconHtml('data', '', 'dir', false, undefined, 'vscode');
  assert.ok(srcVscode.includes('fs-vscode') && srcVscode.includes('fd-data') && srcVscode.includes('folder-mini-emblem'));
  for (const style of ['catppuccin', 'symbols', 'bearded', 'minimal']) {
    const closedHtml = ic.fileIconHtml('utils', '', 'dir', false, undefined, style);
    const openHtml = ic.fileIconHtml('utils', '', 'dir', true, undefined, style);
    assert.ok(closedHtml.includes(`fs-${style}`) && closedHtml.includes('fd-util'));
    assert.ok(openHtml.includes(`fs-${style}`) && closedHtml !== openHtml, `${style} closed/open SVGs must differ`);
  }

  // Bilingual delayed tooltips (zh & en) + symlink tooltip attribute
  const zh = i18n.getMessages('zh');
  const en = i18n.getMessages('en');
  assert.ok(zh.tipGitStatus('M', 'modified').includes('已修改'));
  assert.ok(en.tipGitStatus('M', 'modified').includes('Modified'));
  assert.ok(zh.tipGitDirStatus('untracked').includes('未跟踪'));
  assert.ok(en.tipGitDirStatus('untracked').includes('untracked'));
  assert.ok(zh.tipAttachToChat.includes('对话') && en.tipAttachToChat.includes('chat'));
  const symIcon = ic.fileIconHtml('latest', '', 'symlink', false, 'file', 'material', zh.tipSymlink('/tmp/a'));
  assert.ok(symIcon.includes('sym-dot') && symIcon.includes('data-tip="符号链接'));
});

test('MCP server live Git sync, RAM pre-baked SSR invalidation, and external git transitions', async (t) => {
  const { base, repoDir, dataDir } = makeTempFixtureRepo();
  const { client, transport } = await connectClient(dataDir);

  t.after(async () => {
    await client.close().catch(() => {});
    await transport.close().catch(() => {});
    fs.rmSync(base, { recursive: true, force: true });
  });

  // Switch active workspace root and measure RAM pre-baked resources/read hit
  await client.callTool({ name: 'app_switch_root', arguments: { root: repoDir } });
  const tSsr0 = performance.now();
  const ssrRes = await client.readResource({ uri: 'ui://filetree/app.html' });
  const ssrMs = performance.now() - tSsr0;
  const ssrHtml = ssrRes.contents[0]?.text ?? '';
  assert.ok(ssrHtml.includes('window.__FILETREE_BOOT__={"kind":"bootstrap"'), 'SSR must inline warm bootstrap payload');

  // Switch prefs to English + Tokyo theme + Catppuccin folders and verify pre-baked SSR updates immediately
  await client.callTool({
    name: 'app_save_prefs',
    arguments: { lang: 'en', codeTheme: 'tokyo', folderStyle: 'catppuccin' },
  });
  const enSsrRes = await client.readResource({ uri: 'ui://filetree/app.html' });
  const enSsrHtml = enSsrRes.contents[0]?.text ?? '';
  assert.ok(enSsrHtml.includes('data-code-theme=tokyo'), 'SSR HTML must inline active Tokyo theme CSS');
  assert.ok(enSsrHtml.includes('window.__FILETREE_I18N__={"lang":"en"'), 'SSR HTML must immediately reflect language switch');
  assert.ok(enSsrHtml.includes('window.__FILETREE_FOLDER_SVGS__={"catppuccin"'), 'SSR must inline active non-default folder style');

  // Real-time Git sync verification
  const sync1 = (await client.callTool({ name: 'app_git_sync', arguments: { root: repoDir } })).structuredContent;
  assert.equal(sync1.changed, true);
  assert.ok(sync1.fingerprint && sync1.fingerprint !== 'non-git');

  const orig = sync1.git.branch;
  const syncSame = (
    await client.callTool({ name: 'app_git_sync', arguments: { root: repoDir, prevFingerprint: sync1.fingerprint } })
  ).structuredContent;
  assert.equal(syncSame.changed, false);
  assert.equal(syncSame.files, undefined);

  // External `git checkout -b` must immediately invalidate SSR & repoCache (zero 20s TTL lag)
  git(repoDir, ['checkout', '-q', '-b', 'external-live-branch']);
  const syncBranch = (
    await client.callTool({ name: 'app_git_sync', arguments: { root: repoDir, prevFingerprint: sync1.fingerprint } })
  ).structuredContent;
  assert.equal(syncBranch.changed, true);
  assert.equal(syncBranch.git.branch, 'external-live-branch');

  // Switch back cleanly and test SSR immediate detection of external HEAD change
  await client.callTool({ name: 'app_bootstrap', arguments: {} });
  git(repoDir, ['checkout', '-q', orig]);
  const ssrAfterCheckout = (await client.readResource({ uri: 'ui://filetree/app.html' })).contents[0]?.text ?? '';
  assert.ok(
    ssrAfterCheckout.includes(`"branch":"${orig}"`),
    'SSR Frame-1 HTML must immediately reflect external git checkout',
  );

  // Nested untracked file inside brand-new directory must appear individually with `?` badge (-uall)
  fs.mkdirSync(path.join(repoDir, 'brand_new_dir'), { recursive: true });
  fs.writeFileSync(path.join(repoDir, 'brand_new_dir', 'nested.ts'), 'export const v = 1;\n', 'utf8');
  const syncUntracked = (
    await client.callTool({ name: 'app_git_sync', arguments: { root: repoDir, prevFingerprint: syncBranch.fingerprint } })
  ).structuredContent;
  assert.equal(syncUntracked.changed, true);
  assert.ok(
    syncUntracked.files.some((f) => f.relPath === 'brand_new_dir/nested.ts' && f.status.code === '?'),
    'untracked file inside new folder must be individually reported',
  );
  const newDirListing = (
    await client.callTool({ name: 'app_list_dir', arguments: { root: repoDir, relPath: 'brand_new_dir' } })
  ).structuredContent;
  assert.equal(newDirListing.listing.entries.find((e) => e.name === 'nested.ts')?.gitStatus?.code, '?');

  // Staged new file + subsequent unstaged edit must report exact AM badge
  fs.writeFileSync(path.join(repoDir, 'staged_edit.txt'), 'v1\n', 'utf8');
  git(repoDir, ['add', 'staged_edit.txt']);
  fs.writeFileSync(path.join(repoDir, 'staged_edit.txt'), 'v2\n', 'utf8');
  const syncAm = (
    await client.callTool({ name: 'app_git_sync', arguments: { root: repoDir, prevFingerprint: syncUntracked.fingerprint } })
  ).structuredContent;
  assert.equal(syncAm.changed, true);
  assert.equal(syncAm.files.find((f) => f.relPath === 'staged_edit.txt')?.status.code, 'AM');

  // Subdirectory workspace must scope git.changedCount to match git_changed.files.length
  const subDirPath = path.join(repoDir, 'sub');
  const subRootList = (
    await client.callTool({ name: 'app_list_dir', arguments: { root: subDirPath, relPath: '', forceGitRefresh: true } })
  ).structuredContent;
  const subChanged = (
    await client.callTool({ name: 'app_git_changed', arguments: { root: subDirPath, forceRefresh: true } })
  ).structuredContent;
  assert.equal(
    subRootList.listing.git.changedCount,
    subChanged.files.length,
    'subdir workspace git.changedCount must match Changes tab count',
  );
  assert.ok(subRootList.listing.git.changedCount < syncAm.git.changedCount, 'subdir count should exclude outer root changes');

  // External `git init` inside previously non-Git directory must transition isRepo false -> true immediately
  const nonGitDir = path.join(base, 'mcp-plain-init');
  fs.mkdirSync(nonGitDir, { recursive: true });
  const initSyncBefore = (await client.callTool({ name: 'app_git_sync', arguments: { root: nonGitDir } })).structuredContent;
  assert.equal(initSyncBefore.git.isRepo, false);
  git(nonGitDir, ['init', '-q']);
  const initSyncAfter = (
    await client.callTool({ name: 'app_git_sync', arguments: { root: nonGitDir, prevFingerprint: initSyncBefore.fingerprint } })
  ).structuredContent;
  assert.equal(initSyncAfter.changed, true);
  assert.equal(initSyncAfter.git.isRepo, true);

  console.log(`Pre-baked MCP SSR HTML: ${(Buffer.byteLength(ssrHtml, 'utf8') / 1024).toFixed(1)} KiB served in ${ssrMs.toFixed(2)} ms`);
});

test('MCP App updateModelContext citations (sequential pills, dedupe, turn reset, handshake wait, global fallback)', async () => {
  const { build } = await import('esbuild');
  const transportBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'transport_mcp.ts')],
    bundle: true,
    format: 'esm',
    target: ['es2020'],
    write: false,
  });

  // Minimal browser global shim for testing transport_mcp in Node.
  const listeners = new Map();
  const prevWindow = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type) {
      for (const fn of listeners.get(type) ?? []) fn();
    },
  };
  globalThis.document = {
    documentElement: {
      dataset: {},
      style: { colorScheme: '', setProperty() {} },
      setAttribute() {},
    },
  };

  try {
    const mod = await import('data:text/javascript;base64,' + Buffer.from(transportBundle.outputFiles[0].text).toString('base64'));
    const contextCalls = [];
    let releaseConnect;
    const connectGate = new Promise((r) => (releaseConnect = r));

    const mockBridge = {
      async connect() {
        await connectGate;
      },
      getHostContext() {
        return { theme: 'dark' };
      },
      getHostCapabilities() {
        return { updateModelContext: {}, message: {} };
      },
      async updateModelContext(params) {
        contextCalls.push(params.content);
        return {};
      },
      async callServerTool() {
        return { structuredContent: { kind: 'bootstrap' } };
      },
      async request() {
        return {};
      },
    };

    const transport = mod.createMcpTransport(mockBridge);
    const noop = () => {};
    const connectPromise = transport.connect({
      onLoading: noop,
      onBootstrap: noop,
      onWorkspaceChange: noop,
      onError: noop,
      onCapabilitiesChange: noop,
      onAttachedChange: noop,
    });

    // 1. Instant click at t = 0 ms (before connect resolves) must wait for handshake and attach cleanly
    const firstCitePromise = transport.citeToChat({
      absPath: '/repo/src/a.ts',
      relPath: 'src/a.ts',
      name: 'a.ts',
      fileKind: 'text',
      size: 100,
    });
    releaseConnect();
    await connectPromise;
    assert.equal(await firstCitePromise, 'attached');
    assert.equal(contextCalls.length, 1);
    assert.equal(contextCalls[0].length, 1);
    assert.equal(contextCalls[0][0]._meta['com.google.antigravity/ui'].label, 'src/a.ts');
    assert.equal(contextCalls[0][0].text, '@src/a.ts\nPath: /repo/src/a.ts');

    // 2. Duplicate click on same file in same turn skips re-adding without deleting
    assert.equal(
      await transport.citeToChat({
        absPath: '/repo/src/a.ts',
        relPath: 'src/a.ts',
        name: 'a.ts',
        fileKind: 'text',
        size: 100,
      }),
      'already_present',
    );
    assert.equal(contextCalls.length, 1);

    // 3. Sequential second file + selected code range produce 3 distinct pills in order
    assert.equal(
      await transport.citeToChat({
        absPath: '/repo/src/b.py',
        relPath: 'src/b.py',
        name: 'b.py',
        fileKind: 'text',
        size: 50,
      }),
      'attached',
    );
    assert.equal(
      await transport.citeToChat({
        absPath: '/repo/src/a.ts',
        relPath: 'src/a.ts',
        name: 'a.ts',
        fileKind: 'text',
        size: 100,
        selection: 'const x = 1;',
        lineRange: [10, 12],
      }),
      'attached',
    );
    assert.deepEqual(
      contextCalls.at(-1).map((b) => b._meta['com.google.antigravity/ui'].label),
      ['src/a.ts', 'src/b.py', 'src/a.ts:10-12'],
    );
    assert.ok(contextCalls.at(-1)[2].text.includes('```ts\nconst x = 1;\n```'));

    // 4. Editing selected content on the same range returns 'updated'
    assert.equal(
      await transport.citeToChat({
        absPath: '/repo/src/a.ts',
        relPath: 'src/a.ts',
        name: 'a.ts',
        fileKind: 'text',
        size: 100,
        selection: 'const x = 2;',
        lineRange: [10, 12],
      }),
      'updated',
    );

    // 5. Instant focus glitch (<120ms) preserves the active batch
    const origNow = Date.now;
    let fakeNow = origNow();
    Date.now = () => fakeNow;
    try {
      globalThis.window.dispatch('blur');
      fakeNow += 40;
      globalThis.window.dispatch('focus');
      assert.equal(
        await transport.citeToChat({
          absPath: '/repo/src/a.ts',
          relPath: 'src/a.ts',
          name: 'a.ts',
          fileKind: 'text',
          size: 100,
        }),
        'already_present',
      );

      // 6. Leaving FileTree for the chat composer (>=120ms, e.g. dismissing a selection pill
      //    with × or sending a quick message) resets the batch cleanly even if click fires before focus,
      //    so previously cited selections NEVER resurrect when citing a whole file later.
      globalThis.window.dispatch('blur');
      fakeNow += 250;
      assert.equal(
        await transport.citeToChat({
          absPath: '/repo/src/a.ts',
          relPath: 'src/a.ts',
          name: 'a.ts',
          fileKind: 'text',
          size: 100,
        }),
        'attached',
      );
      assert.deepEqual(
        contextCalls.at(-1).map((b) => b._meta['com.google.antigravity/ui'].label),
        ['src/a.ts'],
        'prior selection src/a.ts:10-12 must not resurrect after returning from composer',
      );
    } finally {
      Date.now = origNow;
    }

    // 7. Clear sends empty content array
    await transport.clearAttachedChat();
    assert.deepEqual(contextCalls.at(-1), []);
    assert.equal(transport.getAttachedCount(), 0);

    // 8. bootstrap_ack after SSR pre-hydration skips redundant second onBootstrap render
    let ackBootCount = 0;
    let ackStaleCount = 0;
    const ackBridge = {
      ontoolresult: null,
      async connect() {},
      getHostContext() {
        return { theme: 'dark' };
      },
      getHostCapabilities() {
        return { updateModelContext: {} };
      },
      async updateModelContext() {
        return {};
      },
      async callServerTool() {
        return { structuredContent: { kind: 'bootstrap' } };
      },
      async request() {
        return {};
      },
    };
    globalThis.window.__FILETREE_BOOT__ = { kind: 'bootstrap', root: '/repo', _stale: false };
    const ackTransport = mod.createMcpTransport(ackBridge);
    await ackTransport.connect({
      onLoading: noop,
      onBootstrap: () => ackBootCount++,
      onWorkspaceChange: noop,
      onError: noop,
      onCapabilitiesChange: noop,
      onAttachedChange: noop,
      onStaleRefresh: () => ackStaleCount++,
    });
    assert.equal(ackBootCount, 1);
    ackBridge.ontoolresult?.({ structuredContent: { kind: 'bootstrap_ack', root: '/repo', stale: false } });
    assert.equal(ackBootCount, 1, 'bootstrap_ack must not trigger duplicate onBootstrap render');
    assert.equal(ackStaleCount, 0);
    ackBridge.ontoolresult?.({ structuredContent: { kind: 'bootstrap_ack', root: '/repo', stale: true } });
    assert.equal(ackStaleCount, 1, 'stale bootstrap_ack must trigger one silent background refresh');

    // 9. Surface without updateModelContext returns 'unsupported'
    const globalTransport = mod.createMcpTransport({
      async connect() {},
      getHostContext() {
        return { theme: 'light' };
      },
      getHostCapabilities() {
        return {};
      },
      async updateModelContext() {
        throw new Error('must not be called on global view');
      },
      async callServerTool() {
        return { structuredContent: { kind: 'bootstrap' } };
      },
      async request() {
        return {};
      },
    });
    await globalTransport.connect({
      onLoading: noop,
      onBootstrap: noop,
      onWorkspaceChange: noop,
      onError: noop,
      onCapabilitiesChange: noop,
      onAttachedChange: noop,
    });
    assert.equal(globalTransport.canAttachToChat(), false);
    assert.equal(
      await globalTransport.citeToChat({
        absPath: '/repo/src/a.ts',
        relPath: 'src/a.ts',
        name: 'a.ts',
        fileKind: 'text',
        size: 100,
      }),
      'unsupported',
    );
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
  }
});

test('Automatic GitHub Release update checker and transactional self-upgrader', async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'filetree-upd-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));

  const { build } = await import('esbuild');
  const [updBundle, prefsBundle] = await Promise.all([
    build({
      entryPoints: [path.join(PLUGIN_ROOT, 'server', 'src', 'updates.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: ['node20'],
      write: false,
    }),
    build({
      entryPoints: [path.join(PLUGIN_ROOT, 'server', 'src', 'prefs.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: ['node20'],
      write: false,
    }),
  ]);
  const updMod = await import('data:text/javascript;base64,' + Buffer.from(updBundle.outputFiles[0].text).toString('base64'));
  const prefsMod = await import('data:text/javascript;base64,' + Buffer.from(prefsBundle.outputFiles[0].text).toString('base64'));

  // Semver comparison edge cases
  assert.ok(updMod.compareSemver('v1.3.0', '1.2.0') > 0);
  assert.ok(updMod.compareSemver('1.2.1', 'v1.2.0') > 0);
  assert.ok(updMod.compareSemver('1.2.0', '1.2.0-rc.1') > 0);
  assert.equal(updMod.compareSemver('v1.2.0', '1.2.0'), 0);
  assert.ok(updMod.compareSemver('1.1.9', '1.2.0') < 0);
  assert.equal(updMod.parseGitHubRepoSlug('https://github.com/talentdedcat/FileTree.git'), 'talentdedcat/FileTree');

  let fetchCalls = 0;
  let mockRelease = {
    tag_name: 'v1.3.0',
    name: 'FileTree v1.3.0',
    html_url: 'https://github.com/talentdedcat/FileTree/releases/tag/v1.3.0',
    body: '- Boot-pre-warmed MCP App\n- Live Git sync',
    published_at: '2026-12-16T00:00:00Z',
  };
  const mockFetch = async () => {
    fetchCalls++;
    return new Response(JSON.stringify(mockRelease), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const dataDir = path.join(base, 'data');
  const prefsStore = new prefsMod.PrefsStore(dataDir);
  const checker = new updMod.UpdateChecker(dataDir, prefsStore, {
    currentVersion: '1.2.0',
    repoSlug: 'talentdedcat/FileTree',
    fetchImpl: mockFetch,
  });

  // 1. Detects newer release and caches for 6h
  const first = await checker.check(false);
  assert.equal(first.status, 'update_available');
  assert.equal(first.currentVersion, '1.2.0');
  assert.equal(first.latestVersion, '1.3.0');
  assert.equal(first.tagName, 'v1.3.0');
  assert.equal(fetchCalls, 1);

  const cached = await checker.check(false);
  assert.equal(cached.status, 'update_available');
  assert.equal(fetchCalls, 1, 'second check within TTL must use cache with 0 network calls');

  // 2. Force check bypasses cache and picks up newer tag
  mockRelease = { ...mockRelease, tag_name: 'v1.4.0', name: 'FileTree v1.4.0' };
  const forcedNew = await checker.check(true);
  assert.equal(forcedNew.latestVersion, '1.4.0');
  assert.equal(forcedNew.tagName, 'v1.4.0');
  assert.equal(fetchCalls, 2);

  // 3. Disabling autoCheckUpdates skips background fetches cleanly
  await prefsStore.update({ autoCheckUpdates: false });
  const disabled = await checker.check(false);
  assert.equal(disabled.status, 'disabled');
  assert.equal(fetchCalls, 2);

  // 4. Offline error handling on manual force check
  const offlineStore = new prefsMod.PrefsStore(path.join(base, 'offline'));
  const offlineChecker = new updMod.UpdateChecker(path.join(base, 'offline'), offlineStore, {
    currentVersion: '1.2.0',
    repoSlug: 'talentdedcat/FileTree',
    fetchImpl: async () => {
      throw new Error('network unreachable');
    },
  });
  const offlineRes = await offlineChecker.check(true);
  assert.equal(offlineRes.status, 'error');
  assert.match(offlineRes.error, /network unreachable/);

  // 5. Full transactional self-upgrade: stages v1.3.0 tarball while v1.2.0 stays intact,
  //    swaps atomically, and removes old version completely.
  const writePluginFixture = (dir, version, extraFiles = {}) => {
    const files = {
      'plugin.json': JSON.stringify({ name: 'filetree', version, repository: 'https://github.com/talentdedcat/FileTree' }),
      'mcp_config.json': '{"mcpServers":{}}',
      'skills/filetree/SKILL.md': '# FileTree\n',
      'server/dist/server.mjs': `export const ver = "${version}";\n`,
      'ui/dist/app.html': `<html><body>${version}</body></html>`,
      'ui/dist/ui_assets.json': '{}',
      ...extraFiles,
    };
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
  };

  const installedPluginDir = path.join(base, 'installed_filetree');
  writePluginFixture(installedPluginDir, '1.2.0', {
    'legacy_old_file.txt': 'must be removed after upgrade',
  });

  const releaseSrcParent = path.join(base, 'rel_src');
  const releaseFolder = path.join(releaseSrcParent, 'talentdedcat-FileTree-abc1234');
  writePluginFixture(releaseFolder, '1.3.0', {
    'new_v130_marker.txt': 'brand new release file',
  });
  const tarballPath = path.join(base, 'v1.3.0.tar.gz');
  execFileSync('tar', ['-czf', tarballPath, '-C', releaseSrcParent, 'talentdedcat-FileTree-abc1234']);
  const tarballBytes = fs.readFileSync(tarballPath);

  const upgDataDir = path.join(base, 'upg_data');
  const upgPrefsStore = new prefsMod.PrefsStore(upgDataDir);
  let installedHookEvent = null;
  let releaseDownloadGate;
  const downloadStarted = new Promise((r) => (releaseDownloadGate = r));
  let releaseDownloadNow;
  const allowDownloadFinish = new Promise((r) => (releaseDownloadNow = r));

  let activeReleaseTag = 'v1.3.0';
  let activeTarballBytes = tarballBytes;

  const upgChecker = new updMod.UpdateChecker(upgDataDir, upgPrefsStore, {
    pluginRoot: installedPluginDir,
    repoSlug: 'talentdedcat/FileTree',
    onUpgradeInstalled: (ev) => {
      installedHookEvent = ev;
    },
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.endsWith('/releases/latest')) {
        return new Response(
          JSON.stringify({
            tag_name: activeReleaseTag,
            name: `FileTree ${activeReleaseTag}`,
            html_url: `https://github.com/talentdedcat/FileTree/releases/tag/${activeReleaseTag}`,
            tarball_url: `https://api.github.com/repos/talentdedcat/FileTree/tarball/${activeReleaseTag}`,
            body: 'Auto-upgrade test release',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (u.includes('/tarball/v1.3.0')) {
        releaseDownloadGate();
        await allowDownloadFinish;
        return new Response(activeTarballBytes, { status: 200, headers: { 'Content-Type': 'application/gzip' } });
      }
      if (u.includes('/tarball/v1.4.0')) {
        return new Response(activeTarballBytes, { status: 200, headers: { 'Content-Type': 'application/gzip' } });
      }
      return new Response('not found', { status: 404 });
    },
  });

  // Trigger background upgrade — must return immediately while v1.2.0 remains intact and usable
  const started = upgChecker.startUpgrade();
  assert.equal(started.phase, 'downloading');
  await downloadStarted;
  const midStatus = upgChecker.getUpgradeStatus();
  assert.equal(midStatus.phase, 'downloading');
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(installedPluginDir, 'plugin.json'), 'utf8')).version,
    '1.2.0',
    'installed plugin must stay untouched at v1.2.0 while downloading',
  );
  assert.ok(fs.existsSync(path.join(installedPluginDir, 'legacy_old_file.txt')));

  // Let download complete and wait for atomic swap + cleanup
  releaseDownloadNow();
  const finalStatus = await upgChecker.waitForUpgrade();
  assert.equal(finalStatus.phase, 'ready');
  assert.equal(finalStatus.installedVersion, '1.3.0');
  assert.equal(installedHookEvent?.fromVersion, '1.2.0');
  assert.equal(installedHookEvent?.toVersion, '1.3.0');

  // Verify new version is live, old version file is gone, and staging backup was completely removed
  assert.equal(JSON.parse(fs.readFileSync(path.join(installedPluginDir, 'plugin.json'), 'utf8')).version, '1.3.0');
  assert.ok(fs.existsSync(path.join(installedPluginDir, 'new_v130_marker.txt')));
  assert.equal(
    fs.existsSync(path.join(installedPluginDir, 'legacy_old_file.txt')),
    false,
    'old version files must be completely removed after upgrade',
  );
  assert.equal(
    fs.existsSync(path.join(upgDataDir, 'upgrade_staging')),
    false,
    'staging & old-version backup directory must be removed after swap',
  );
  assert.equal(upgChecker.getCurrentVersion(), '1.3.0');
  const postCheck = await upgChecker.check(false);
  assert.equal(postCheck.status, 'up_to_date');

  // 5b. Subsequent upgrade in the same long-lived MCP process must work after a prior 'ready' phase
  const rel140Parent = path.join(base, 'rel_src_140');
  const rel140Folder = path.join(rel140Parent, 'talentdedcat-FileTree-def5678');
  writePluginFixture(rel140Folder, '1.4.0', { 'v140_marker.txt': 'ok' });
  const tarball140Path = path.join(base, 'v1.4.0.tar.gz');
  execFileSync('tar', ['-czf', tarball140Path, '-C', rel140Parent, 'talentdedcat-FileTree-def5678']);
  activeReleaseTag = 'v1.4.0';
  activeTarballBytes = fs.readFileSync(tarball140Path);
  const check140 = await upgChecker.check(true);
  assert.equal(check140.status, 'update_available');
  assert.equal(check140.latestVersion, '1.4.0');
  const start140 = upgChecker.startUpgrade();
  assert.equal(start140.phase, 'downloading', 'startUpgrade must not stay stuck at prior ready phase');
  const done140 = await upgChecker.waitForUpgrade();
  assert.equal(done140.phase, 'ready');
  assert.equal(done140.installedVersion, '1.4.0');
  assert.equal(JSON.parse(fs.readFileSync(path.join(installedPluginDir, 'plugin.json'), 'utf8')).version, '1.4.0');
  assert.equal(fs.existsSync(path.join(installedPluginDir, 'new_v130_marker.txt')), false);
  assert.ok(fs.existsSync(path.join(installedPluginDir, 'v140_marker.txt')));

  // 5c. Managed `agy plugin install <github-url>` git clone under `.../.gemini/config/plugins/filetree`
  //     must auto-upgrade cleanly and remove the old `.git` directory.
  const managedCloneDir = path.join(base, '.gemini', 'config', 'plugins', 'filetree');
  writePluginFixture(managedCloneDir, '1.2.2', { 'old_clone_marker.txt': 'remove me' });
  git(managedCloneDir, ['init', '-q']);
  git(managedCloneDir, ['add', '.']);
  git(managedCloneDir, ['commit', '-q', '-m', 'installed via agy plugin install']);
  assert.ok(fs.existsSync(path.join(managedCloneDir, '.git')));

  const cloneDataDir = path.join(base, 'clone_upg_data');
  const clonePrefsStore = new prefsMod.PrefsStore(cloneDataDir);
  const cloneChecker = new updMod.UpdateChecker(cloneDataDir, clonePrefsStore, {
    pluginRoot: managedCloneDir,
    repoSlug: 'talentdedcat/FileTree',
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.endsWith('/releases/latest')) {
        return new Response(
          JSON.stringify({
            tag_name: 'v1.3.0',
            name: 'FileTree v1.3.0',
            html_url: 'https://github.com/talentdedcat/FileTree/releases/tag/v1.3.0',
            tarball_url: 'https://api.github.com/repos/talentdedcat/FileTree/tarball/v1.3.0',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(tarballBytes, { status: 200, headers: { 'Content-Type': 'application/gzip' } });
    },
  });
  cloneChecker.startUpgrade();
  const cloneDone = await cloneChecker.waitForUpgrade();
  assert.equal(cloneDone.phase, 'ready', `managed agy clone must upgrade cleanly, got: ${cloneDone.error ?? cloneDone.phase}`);
  assert.equal(cloneDone.installedVersion, '1.3.0');
  assert.equal(JSON.parse(fs.readFileSync(path.join(managedCloneDir, 'plugin.json'), 'utf8')).version, '1.3.0');
  assert.equal(fs.existsSync(path.join(managedCloneDir, '.git')), false, 'old .git clone metadata must be removed on swap');
  assert.equal(fs.existsSync(path.join(managedCloneDir, 'old_clone_marker.txt')), false);
  assert.equal(fs.existsSync(path.join(cloneDataDir, 'upgrade_staging')), false);

  // 6. Failure safety: corrupt archive & .git dev checkout leave current installation 100% intact
  const failPluginDir = path.join(base, 'fail_filetree');
  writePluginFixture(failPluginDir, '1.2.0', { 'keep_me.txt': 'intact' });
  const failStore = new prefsMod.PrefsStore(path.join(base, 'fail_data'));
  const failChecker = new updMod.UpdateChecker(path.join(base, 'fail_data'), failStore, {
    pluginRoot: failPluginDir,
    repoSlug: 'talentdedcat/FileTree',
    fetchImpl: async (url) => {
      if (String(url).endsWith('/releases/latest')) {
        return new Response(
          JSON.stringify({
            tag_name: 'v1.3.0',
            tarball_url: 'https://api.github.com/repos/talentdedcat/FileTree/tarball/v1.3.0',
          }),
          { status: 200 },
        );
      }
      return new Response(Buffer.from('not-a-valid-gzip'), { status: 200 });
    },
  });
  failChecker.startUpgrade();
  const failFinal = await failChecker.waitForUpgrade();
  assert.equal(failFinal.phase, 'error');
  assert.equal(JSON.parse(fs.readFileSync(path.join(failPluginDir, 'plugin.json'), 'utf8')).version, '1.2.0');
  assert.ok(fs.existsSync(path.join(failPluginDir, 'keep_me.txt')), 'current version must stay intact on failed upgrade');

  // .git dev checkout refusal guard
  fs.mkdirSync(path.join(failPluginDir, '.git'));
  failChecker.startUpgrade();
  const devGuard = await failChecker.waitForUpgrade();
  assert.equal(devGuard.phase, 'error');
  assert.match(devGuard.error, /Git development checkout/i);
});

test('VS Code preview tabs (single-click replace, double-click/edit promote, MRU close)', async () => {
  const { build } = await import('esbuild');
  const tabsBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'tabs.ts')],
    bundle: true,
    format: 'esm',
    target: ['es2020'],
    write: false,
  });
  const tabsMod = await import('data:text/javascript;base64,' + Buffer.from(tabsBundle.outputFiles[0].text).toString('base64'));

  const makeTab = (absPath, preview = true, dirty = false) => ({ absPath, preview, dirty });

  let tabs = [];
  let history = [];

  // 1. Single-click A opens as preview
  let res = tabsMod.upsertTab(tabs, makeTab('/a.ts', true));
  tabs = res.tabs;
  history = tabsMod.recordTabVisit(history, '/a.ts', res.replacedAbsPath);
  assert.deepEqual(tabs.map((t) => [t.absPath, t.preview]), [['/a.ts', true]]);

  // 2. Single-click B replaces preview A in place (A is NOT kept in tab strip)
  res = tabsMod.upsertTab(tabs, makeTab('/b.ts', true));
  tabs = res.tabs;
  history = tabsMod.recordTabVisit(history, '/b.ts', res.replacedAbsPath);
  assert.equal(res.replacedAbsPath, '/a.ts');
  assert.deepEqual(tabs.map((t) => [t.absPath, t.preview]), [['/b.ts', true]]);
  assert.deepEqual(history, ['/b.ts']);

  // 3. Double-click B promotes it to kept/permanent
  const prom = tabsMod.promoteTab(tabs, '/b.ts');
  assert.equal(prom.changed, true);
  tabs = prom.tabs;
  assert.deepEqual(tabs.map((t) => [t.absPath, t.preview]), [['/b.ts', false]]);

  // 4. Single-click C opens as a new preview tab alongside kept B
  res = tabsMod.upsertTab(tabs, makeTab('/c.ts', true));
  tabs = res.tabs;
  history = tabsMod.recordTabVisit(history, '/c.ts', res.replacedAbsPath);
  assert.equal(res.replacedAbsPath, null);
  assert.deepEqual(tabs.map((t) => [t.absPath, t.preview]), [
    ['/b.ts', false],
    ['/c.ts', true],
  ]);

  // 5. Single-click D replaces C* in place while keeping B untouched
  res = tabsMod.upsertTab(tabs, makeTab('/d.ts', true));
  tabs = res.tabs;
  history = tabsMod.recordTabVisit(history, '/d.ts', res.replacedAbsPath);
  assert.equal(res.replacedAbsPath, '/c.ts');
  assert.equal(res.index, 1);
  assert.deepEqual(tabs.map((t) => [t.absPath, t.preview]), [
    ['/b.ts', false],
    ['/d.ts', true],
  ]);

  // 6. Single-clicking an already-kept tab B never downgrades it back to preview
  res = tabsMod.upsertTab(tabs, makeTab('/b.ts', true));
  tabs = res.tabs;
  history = tabsMod.recordTabVisit(history, '/b.ts', res.replacedAbsPath);
  assert.equal(res.promoted, false);
  assert.equal(tabs[0].preview, false);

  // 7. Creating/opening a permanent tab E appends without clobbering D*
  res = tabsMod.upsertTab(tabs, makeTab('/e.ts', false));
  tabs = res.tabs;
  history = tabsMod.recordTabVisit(history, '/e.ts', res.replacedAbsPath);
  assert.deepEqual(tabs.map((t) => [t.absPath, t.preview]), [
    ['/b.ts', false],
    ['/d.ts', true],
    ['/e.ts', false],
  ]);

  // 8. Single-clicking F replaces D* IN PLACE at index 1
  res = tabsMod.upsertTab(tabs, makeTab('/f.ts', true));
  tabs = res.tabs;
  history = tabsMod.recordTabVisit(history, '/f.ts', res.replacedAbsPath);
  assert.equal(res.index, 1);
  assert.equal(res.replacedAbsPath, '/d.ts');
  assert.deepEqual(tabs.map((t) => [t.absPath, t.preview]), [
    ['/b.ts', false],
    ['/f.ts', true],
    ['/e.ts', false],
  ]);

  // 9. Rename remaps MRU history and closing active tab restores MRU neighbor
  history = tabsMod.remapTabHistoryPath(history, '/e.ts', '/e2.ts');
  tabs[2] = { ...tabs[2], absPath: '/e2.ts' };
  // Visit order right now: /b.ts -> /e2.ts -> /f.ts; active = /f.ts
  let closed = tabsMod.closeTabInList(tabs, '/f.ts', '/f.ts', history);
  assert.equal(closed.nextActiveAbsPath, '/e2.ts');
  tabs = closed.tabs;
  history = closed.history;
  closed = tabsMod.closeTabInList(tabs, '/e2.ts', '/e2.ts', history);
  assert.equal(closed.nextActiveAbsPath, '/b.ts');

  // 10. Defensive: a dirty preview tab is never overwritten by a new preview click
  const dirtyTabs = [makeTab('/dirty.ts', true, true)];
  const dirtyRes = tabsMod.upsertTab(dirtyTabs, makeTab('/other.ts', true));
  assert.equal(dirtyRes.replacedAbsPath, null);
  assert.equal(dirtyRes.tabs.length, 2);
});

test('OS-aware shortcuts and in-file Find & Replace engine', async () => {
  const { build } = await import('esbuild');
  const [findBundle, hlBundle] = await Promise.all([
    build({
      entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'find.ts')],
      bundle: true,
      format: 'esm',
      target: ['es2020'],
      write: false,
    }),
    build({
      entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'highlight.ts')],
      bundle: true,
      format: 'esm',
      target: ['es2020'],
      write: false,
    }),
  ]);
  const findMod = await import('data:text/javascript;base64,' + Buffer.from(findBundle.outputFiles[0].text).toString('base64'));
  const hlMod = await import('data:text/javascript;base64,' + Buffer.from(hlBundle.outputFiles[0].text).toString('base64'));

  // 1. Local OS platform detection & single shortcut definitions
  assert.equal(findMod.detectIsMacPlatform('MacIntel'), true);
  assert.equal(findMod.detectIsMacPlatform('macOS'), true);
  assert.equal(findMod.detectIsMacPlatform('Win32'), false);
  assert.equal(findMod.detectIsMacPlatform('Linux x86_64'), false);

  const macLabels = findMod.getShortcutLabels(true);
  const winLabels = findMod.getShortcutLabels(false);
  assert.equal(macLabels.find, '⌘F');
  assert.equal(macLabels.replace, '⌥⌘F');
  assert.equal(winLabels.find, 'Ctrl+F');
  assert.equal(winLabels.replace, 'Ctrl+H');

  const keyEv = (patch) => ({ key: '', code: '', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...patch });

  // macOS strictly accepts Cmd+F / Option+Cmd+F (including macOS dead-key "ƒ" via code KeyF) and leaves Ctrl+F alone
  assert.equal(findMod.matchShortcut(keyEv({ key: 'f', metaKey: true }), 'find', true), true);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'f', ctrlKey: true }), 'find', true), false);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'ƒ', code: 'KeyF', metaKey: true, altKey: true }), 'replace', true), true);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'h', ctrlKey: true }), 'replace', true), false);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'g', metaKey: true }), 'findNext', true), true);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'g', metaKey: true, shiftKey: true }), 'findPrev', true), true);

  // Windows/Linux strictly accepts Ctrl+F / Ctrl+H and leaves Meta+F alone
  assert.equal(findMod.matchShortcut(keyEv({ key: 'f', ctrlKey: true }), 'find', false), true);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'f', metaKey: true }), 'find', false), false);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'h', ctrlKey: true }), 'replace', false), true);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'f', metaKey: true, altKey: true }), 'replace', false), false);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'F3' }), 'findNext', false), true);
  assert.equal(findMod.matchShortcut(keyEv({ key: 'F3', shiftKey: true }), 'findPrev', false), true);

  // 2. Plain, case-sensitive, whole-word, regex, error, zero-length, and capped matches
  const sample = 'const foo = "Foo";\nconst foobar = foo + 1;\n// foo_bar & foo\n';
  const ci = findMod.findMatchesInText(sample, 'foo', { caseSensitive: false, wholeWord: false, useRegex: false });
  assert.equal(ci.error, null);
  assert.equal(ci.matches.length, 6);
  assert.deepEqual(
    ci.matches.map((m) => [m.line, m.col]),
    [
      [1, 7],
      [1, 14],
      [2, 7],
      [2, 16],
      [3, 4],
      [3, 14],
    ],
  );

  const csWord = findMod.findMatchesInText(sample, 'foo', { caseSensitive: true, wholeWord: true, useRegex: false });
  assert.equal(csWord.matches.length, 3);
  assert.deepEqual(
    csWord.matches.map((m) => [m.line, m.col]),
    [
      [1, 7],
      [2, 16],
      [3, 14],
    ],
  );

  const badRegex = findMod.findMatchesInText(sample, '[unclosed', { caseSensitive: false, wholeWord: false, useRegex: true });
  assert.ok(badRegex.error && badRegex.error.length > 0);
  assert.equal(badRegex.matches.length, 0);

  // Zero-length regex must terminate safely without infinite looping
  const zeroLen = findMod.findMatchesInText('abc\ndef', '^', { caseSensitive: false, wholeWord: false, useRegex: true });
  assert.equal(zeroLen.error, null);
  assert.equal(zeroLen.matches.length, 0);

  // Bounded cap sets truncated
  const capped = findMod.findMatchesInText('a'.repeat(50), 'a', { caseSensitive: false, wholeWord: false, useRegex: false }, 10);
  assert.equal(capped.matches.length, 10);
  assert.equal(capped.truncated, true);

  // Nearest match wraps cleanly from end back to 0
  assert.equal(findMod.findNearestMatchIndex(csWord.matches, 0), 0);
  assert.equal(findMod.findNearestMatchIndex(csWord.matches, csWord.matches[0].end), 1);
  assert.equal(findMod.findNearestMatchIndex(csWord.matches, sample.length), 0);

  // 3. Literal vs Regex Replace and Replace All
  const litRep = findMod.replaceSingleMatch(
    'a = foo + foo;',
    { start: 4, end: 7, line: 1, col: 5 },
    'foo',
    '$1bar',
    { caseSensitive: true, wholeWord: false, useRegex: false },
  );
  assert.equal(litRep.text, 'a = $1bar + foo;', 'literal replace must not interpret $1');
  assert.equal(litRep.nextCursor, 9);

  const regAll = findMod.replaceAllMatches(
    'item_1, item_22',
    'item_(\\d+)',
    'id:$1',
    { caseSensitive: true, wholeWord: false, useRegex: true },
  );
  assert.equal(regAll.count, 2);
  assert.equal(regAll.text, 'id:1, id:22');

  // 4. Syntax-safe HTML highlight injection (preserving spans, HTML entities, and multi-line matches)
  const code = 'const msg = "a & b < c";\nconst next = "a & b";';
  const hitRes = findMod.findMatchesInText(code, 'a & b', { caseSensitive: true, wholeWord: false, useRegex: false });
  assert.equal(hitRes.matches.length, 2);
  const lineMap = findMod.buildLineMatchMap(code, hitRes.matches, 1);
  const edHtml = hlMod.renderEditorHighlightHtml(code, '.ts', 'demo.ts', undefined, lineMap);
  assert.ok(edHtml.includes('<mark class="find-hit" data-find-idx="0">a &amp; b</mark>'), 'must keep &amp; entity intact');
  assert.ok(edHtml.includes('<mark class="find-hit active" data-find-idx="1">a &amp; b</mark>'), 'active match must get .active class');

  const roHtml = hlMod.renderHighlightedCode(code, '.ts', 'demo.ts', undefined, lineMap);
  assert.ok(roHtml.includes('data-find-idx="0"') && roHtml.includes('class="find-hit active"'));

  // Cross-token match (e.g. across span boundary) must produce strictly nested <mark> tags
  const cross = findMod.injectFindMarksInLineHtml(
    '<span class="tok-kw">fun</span><span class="tok-fn">ction</span>',
    [{ start: 2, end: 5, matchIndex: 0, active: true }],
  );
  assert.equal(
    cross,
    '<span class="tok-kw">fu<mark class="find-hit active" data-find-idx="0">n</mark></span><span class="tok-fn"><mark class="find-hit active" data-find-idx="0">ct</mark>ion</span>',
  );
});
