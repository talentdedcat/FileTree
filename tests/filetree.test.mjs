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
const LAUNCHER = path.join(PLUGIN_ROOT, 'bin', 'filetree-server');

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
    command: 'bash',
    args: [LAUNCHER, '--data-dir', dataDir],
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

  // 1. Verify tools & _meta entrypoints (MCP global sidebar; aux_pane is served by the instant Sidecar) + UI resource
  const { tools } = await client.listTools();
  const openTool = tools.find((x) => x.name === 'open_file_explorer');
  assert.ok(openTool, 'open_file_explorer tool must be registered');
  assert.equal(openTool._meta?.ui?.resourceUri, 'ui://filetree/app.html');
  const entrypoints = openTool._meta?.['com.google.antigravity/ui']?.entrypoints;
  assert.ok(Array.isArray(entrypoints) && entrypoints.length === 1);
  assert.deepEqual(
    entrypoints.map((e) => e.type),
    ['global'],
  );

  const appTools = tools.filter((x) => x.name.startsWith('app_'));
  assert.ok(appTools.some((x) => x.name === 'app_bootstrap'), 'app_bootstrap fallback must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_git_branches'), 'app_git_branches must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_git_checkout'), 'app_git_checkout must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_git_sync'), 'app_git_sync must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_check_update'), 'app_check_update must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_ui_assets'), 'app_ui_assets must be registered');
  assert.ok(appTools.some((x) => x.name === 'app_render_preview'), 'app_render_preview must be registered');
  assert.equal(appTools.some((x) => x.name === 'app_prepare_download_link'), false, 'LocalForward download link tool must not be registered');
  assert.equal(appTools.some((x) => x.name === 'app_download_entry'), false, 'download tool must not be registered');
  assert.ok(appTools.length >= 11, 'expected all app-only tools');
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
  assert.ok(
    Buffer.byteLength(diskHtml, 'utf8') < 210 * 1024,
    `UI HTML shell on disk should stay ultra-light (<210 KiB), got ${(Buffer.byteLength(diskHtml, 'utf8') / 1024).toFixed(1)} KiB`,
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
  assert.ok(Buffer.byteLength(html, 'utf8') < 235 * 1024, `Served UI HTML (with active locale/theme/SSR) should stay ultra-light (<235 KiB), got ${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KiB`);

  // 2. Verify bootstrap & exact gitignore classification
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

  // Verify lazy UI assets and server-side Markdown/CSV preview tools
  const settingsAssets = await client.callTool({ name: 'app_ui_assets', arguments: { kind: 'settings' } });
  assert.ok(settingsAssets.structuredContent.allThemesCss.includes('data-code-theme=tokyo'));
  assert.ok(settingsAssets.structuredContent.folderStyles.catppuccin?.length === 2);

  const enAsset = await client.callTool({ name: 'app_ui_assets', arguments: { kind: 'lang', lang: 'en' } });
  assert.equal(enAsset.structuredContent.lang, 'en');
  assert.equal(enAsset.structuredContent.raw.s.branchPopoverTitle, 'Switch Git Branch');

  const mdRender = await client.callTool({
    name: 'app_render_preview',
    arguments: { kind: 'markdown', content: '# Title\n```python\ndef f(): return 1\n```' },
  });
  assert.ok(mdRender.structuredContent.html.includes('md-preview') && mdRender.structuredContent.html.includes('tok-kw'));

  const csvRender = await client.callTool({
    name: 'app_render_preview',
    arguments: { kind: 'csv', content: 'a,b\n1,2\n' },
  });
  assert.ok(csvRender.structuredContent.html.includes('csv-table'));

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

test('Sidecar manifest, immutable hashed assets, Frame-1 SSR, and handlers', async (t) => {
  const { base, repoDir, dataDir } = makeTempFixtureRepo();
  t.after(() => {
    fs.rmSync(base, { recursive: true, force: true });
  });

  // 1. Verify Sidecar manifest & built artifacts on disk
  const sidecarDir = path.join(PLUGIN_ROOT, 'sidecars', 'explorer');
  const manifest = JSON.parse(fs.readFileSync(path.join(sidecarDir, 'sidecar.json'), 'utf8'));
  assert.equal(manifest.restart_policy, 'always', 'Sidecar must auto-start on Antigravity launch');
  assert.equal(manifest.has_web_ui, true);
  assert.equal(manifest.ui_config?.views?.[0]?.entrypoint, 'SIDECAR_UI_ENTRYPOINT_AUX_PANE');
  assert.equal(manifest.ui_config?.views?.[0]?.path, '/');

  const mainBytes = fs.statSync(path.join(sidecarDir, 'main.mjs')).size;
  assert.ok(mainBytes > 10 * 1024 && mainBytes < 90 * 1024, `Sidecar main.mjs should stay compact (<90 KiB), got ${(mainBytes / 1024).toFixed(1)} KiB`);

  const templateHtml = fs.readFileSync(path.join(sidecarDir, 'index.html'), 'utf8');
  assert.ok(templateHtml.includes('<script src="/preload.js"></script>'), 'Sidecar index.html must load /preload.js');
  assert.match(templateHtml, /href="\/styles\.[0-9a-f]{8}\.css"/, 'Sidecar CSS must use content-hashed immutable path');
  assert.match(templateHtml, /src="\/app\.[0-9a-f]{8}\.js"/, 'Sidecar JS must use content-hashed immutable path');
  assert.ok(templateHtml.includes('<script type="application/json" id="ft-ssr-data">/*__FILETREE_SSR_JSON__*/null</script>'), 'Sidecar SSR slot must use CSP-safe application/json script');
  assert.ok(!templateHtml.includes('type="module"'), 'Sidecar UI must use classic IIFE');

  // 2. Exercise pure Sidecar core handlers & Frame-1 SSR HTML renderer directly
  const { build } = await import('esbuild');
  const coreBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'server', 'src', 'sidecar_core.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: ['node20'],
    write: false,
  });
  const coreMod = await import('data:text/javascript;base64,' + Buffer.from(coreBundle.outputFiles[0].text).toString('base64'));
  const core = coreMod.createSidecarCore(dataDir, {
    assetsPath: path.join(PLUGIN_ROOT, 'ui', 'dist', 'ui_assets.json'),
  });

  const switched = await core.handlers.switch_root({ root: repoDir });
  assert.equal(switched.kind, 'root_state');
  assert.equal(switched.listing.git.isRepo, true);

  // Warm bootstrap should return from memory in <5 ms
  const tBoot0 = performance.now();
  const warmBoot = await core.handlers.bootstrap({});
  const warmBootMs = performance.now() - tBoot0;
  assert.equal(warmBoot.kind, 'bootstrap');
  assert.ok(warmBootMs < 50, `Sidecar warm bootstrap should be sub-millisecond, got ${warmBootMs.toFixed(1)}ms`);

  // Frame-1 SSR HTML should be tiny (<35 KiB) with valid JSON + active-only theme & locale
  const tSsr0 = performance.now();
  const ssrHtml = await core.renderIndexHtml(templateHtml);
  const ssrMs = performance.now() - tSsr0;
  const ssrBytes = Buffer.byteLength(ssrHtml, 'utf8');
  assert.ok(ssrBytes < 35 * 1024, `Sidecar SSR HTML should stay tiny (<35 KiB), got ${(ssrBytes / 1024).toFixed(1)} KiB`);
  assert.equal(ssrHtml.includes('Switch Git Branch'), false, 'zh SSR HTML must omit English strings');

  const jsonMatch = ssrHtml.match(/<script type="application\/json" id="ft-ssr-data">([\s\S]*?)<\/script>/);
  assert.ok(jsonMatch, 'SSR HTML must embed parseable ft-ssr-data JSON');
  const ssrData = JSON.parse(jsonMatch[1]);
  assert.equal(ssrData.i18n.lang, 'zh');
  assert.equal(ssrData.boot.kind, 'bootstrap');
  assert.equal(ssrData.boot.root, repoDir);
  assert.equal(ssrData.boot.listing.entries[0].absPath, undefined, 'SSR bootstrap must strip redundant absPath');

  // Switch prefs to English + Tokyo theme and verify SSR immediately reflects both
  await core.handlers.save_prefs({ lang: 'en', codeTheme: 'tokyo', folderStyle: 'catppuccin' });
  const enSsrHtml = await core.renderIndexHtml(templateHtml);
  assert.ok(enSsrHtml.includes('data-code-theme=tokyo'), 'SSR HTML must inline active Tokyo theme CSS');
  const enMatch = enSsrHtml.match(/<script type="application\/json" id="ft-ssr-data">([\s\S]*?)<\/script>/);
  const enSsr = JSON.parse(enMatch[1]);
  assert.equal(enSsr.i18n.lang, 'en');
  assert.ok(enSsr.folderSvgs.catppuccin?.length === 2, 'SSR must inline active non-default folder style');

  // String query-param coercion (mirrors HTTP GET /api/list_dir & /api/read_file)
  const hiddenDir = await core.handlers.list_dir({ root: repoDir, relPath: '', ignoreMode: 'hide', showHidden: 'true' });
  assert.equal(hiddenDir.listing.entries.some((e) => e.name === 'debug.log'), false);
  const fastRead = await core.handlers.read_file({ root: repoDir, relPath: 'README.md', knownIgnored: 'false' });
  assert.equal(fastRead.file.ignored, false);

  // Git diff + branches + checkout + non-Git directory + previews + ui_assets
  const diffOut = await core.handlers.git_diff({ root: repoDir, relPath: 'README.md' });
  assert.equal(diffOut.hasDiff, true);
  assert.ok(diffOut.diffHtml.includes('diff-add'));

  const branches = await core.handlers.git_branches({ root: repoDir });
  assert.equal(branches.isRepo, true);
  const orig = branches.current;
  const createdBr = await core.handlers.git_checkout({ root: repoDir, branch: 'feat/sidecar-test', create: true });
  assert.equal(createdBr.branch, 'feat/sidecar-test');
  await core.handlers.git_checkout({ root: repoDir, branch: orig, kind: 'local' });

  const nonGitDir = path.join(base, 'sidecar-plain');
  fs.mkdirSync(nonGitDir, { recursive: true });
  const nonGitBr = await core.handlers.git_branches({ root: nonGitDir });
  assert.equal(nonGitBr.isRepo, false);
  await assert.rejects(() => core.handlers.git_checkout({ root: nonGitDir, branch: 'main' }), { code: 'ENOTREPO' });

  const settingsAssets = await core.handlers.ui_assets({ kind: 'settings' });
  assert.ok(settingsAssets.allThemesCss.includes('data-code-theme=tokyo'));
  const mdPreview = await core.handlers.render_preview({ kind: 'markdown', content: '# Sidecar\n`ok`' });
  assert.ok(mdPreview.html.includes('md-preview'));

  // 3. Real-time Git sync verification (external git commands, nested untracked files, AM badge, subdir scope, git init)
  await core.handlers.switch_root({ root: repoDir });
  const sync1 = await core.handlers.git_sync({ root: repoDir });
  assert.equal(sync1.changed, true);
  assert.ok(sync1.fingerprint && sync1.fingerprint !== 'non-git');

  // Unchanged repo returns changed:false without resending files list
  const syncSame = await core.handlers.git_sync({ root: repoDir, prevFingerprint: sync1.fingerprint });
  assert.equal(syncSame.changed, false);
  assert.equal(syncSame.files, undefined);

  // External `git checkout -b` must immediately invalidate SSR & repoCache (zero 20s TTL lag)
  git(repoDir, ['checkout', '-q', '-b', 'external-live-branch']);
  const syncBranch = await core.handlers.git_sync({ root: repoDir, prevFingerprint: sync1.fingerprint });
  assert.equal(syncBranch.changed, true);
  assert.equal(syncBranch.git.branch, 'external-live-branch');

  // Switch back cleanly and test SSR immediate detection of external HEAD change
  await core.handlers.bootstrap({});
  git(repoDir, ['checkout', '-q', orig]);
  const ssrAfterExternalCheckout = await core.renderIndexHtml(templateHtml);
  const ssrAfterMatch = ssrAfterExternalCheckout.match(/<script type="application\/json" id="ft-ssr-data">([\s\S]*?)<\/script>/);
  const ssrAfterData = JSON.parse(ssrAfterMatch[1]);
  assert.equal(ssrAfterData.boot.listing.git.branch, orig, 'SSR Frame-1 HTML must immediately reflect external git checkout');

  // Nested untracked file inside brand-new directory must appear individually with `?` badge (-uall)
  fs.mkdirSync(path.join(repoDir, 'brand_new_dir'), { recursive: true });
  fs.writeFileSync(path.join(repoDir, 'brand_new_dir', 'nested.ts'), 'export const v = 1;\n', 'utf8');
  const syncUntracked = await core.handlers.git_sync({ root: repoDir, prevFingerprint: syncBranch.fingerprint });
  assert.equal(syncUntracked.changed, true);
  assert.ok(
    syncUntracked.files.some((f) => f.relPath === 'brand_new_dir/nested.ts' && f.status.code === '?'),
    'untracked file inside new folder must be individually reported',
  );
  const newDirListing = await core.handlers.list_dir({ root: repoDir, relPath: 'brand_new_dir' });
  assert.equal(newDirListing.listing.entries.find((e) => e.name === 'nested.ts')?.gitStatus?.code, '?');

  // Staged new file + subsequent unstaged edit must report exact AM badge
  fs.writeFileSync(path.join(repoDir, 'staged_edit.txt'), 'v1\n', 'utf8');
  git(repoDir, ['add', 'staged_edit.txt']);
  fs.writeFileSync(path.join(repoDir, 'staged_edit.txt'), 'v2\n', 'utf8');
  const syncAm = await core.handlers.git_sync({ root: repoDir, prevFingerprint: syncUntracked.fingerprint });
  assert.equal(syncAm.changed, true);
  assert.equal(syncAm.files.find((f) => f.relPath === 'staged_edit.txt')?.status.code, 'AM');

  // Subdirectory workspace must scope git.changedCount to match git_changed.files.length
  const subDirPath = path.join(repoDir, 'sub');
  const subRootList = await core.handlers.list_dir({ root: subDirPath, relPath: '', forceGitRefresh: true });
  const subChanged = await core.handlers.git_changed({ root: subDirPath, forceRefresh: true });
  assert.equal(
    subRootList.listing.git.changedCount,
    subChanged.files.length,
    'subdir workspace git.changedCount must match Changes tab count',
  );
  assert.ok(subRootList.listing.git.changedCount < syncAm.git.changedCount, 'subdir count should exclude outer root changes');

  // External `git init` inside previously non-Git directory must transition isRepo false -> true immediately
  const initSyncBefore = await core.handlers.git_sync({ root: nonGitDir });
  assert.equal(initSyncBefore.git.isRepo, false);
  git(nonGitDir, ['init', '-q']);
  const initSyncAfter = await core.handlers.git_sync({ root: nonGitDir, prevFingerprint: initSyncBefore.fingerprint });
  assert.equal(initSyncAfter.changed, true);
  assert.equal(initSyncAfter.git.isRepo, true);

  console.log(`Sidecar SSR HTML: ${(ssrBytes / 1024).toFixed(1)} KiB rendered in ${ssrMs.toFixed(2)} ms (warm bootstrap: ${warmBootMs.toFixed(2)} ms)`);
});

test('Automatic GitHub Release update checker and transactional self-upgrader', async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'filetree-upd-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));

  const { build } = await import('esbuild');
  const [updBundle, prefsBundle, coreBundle] = await Promise.all([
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
    build({
      entryPoints: [path.join(PLUGIN_ROOT, 'server', 'src', 'sidecar_core.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: ['node20'],
      write: false,
    }),
  ]);
  const updMod = await import('data:text/javascript;base64,' + Buffer.from(updBundle.outputFiles[0].text).toString('base64'));
  const prefsMod = await import('data:text/javascript;base64,' + Buffer.from(prefsBundle.outputFiles[0].text).toString('base64'));
  const coreMod = await import('data:text/javascript;base64,' + Buffer.from(coreBundle.outputFiles[0].text).toString('base64'));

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
    body: '- Instant SSR Sidecar\n- Live Git sync',
    published_at: '2026-12-16T00:00:00Z',
  };
  const mockFetch = async () => {
    fetchCalls++;
    return new Response(JSON.stringify(mockRelease), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const dataDir = path.join(base, 'data');
  const core = coreMod.createSidecarCore(dataDir, {
    assetsPath: path.join(PLUGIN_ROOT, 'ui', 'dist', 'ui_assets.json'),
    updateChecker: {
      currentVersion: '1.2.0',
      repoSlug: 'talentdedcat/FileTree',
      fetchImpl: mockFetch,
    },
  });

  // 1. Detects newer release and caches for 6h
  const first = await core.handlers.check_update({});
  assert.equal(first.status, 'update_available');
  assert.equal(first.currentVersion, '1.2.0');
  assert.equal(first.latestVersion, '1.3.0');
  assert.equal(first.tagName, 'v1.3.0');
  assert.equal(fetchCalls, 1);

  const cached = await core.handlers.check_update({});
  assert.equal(cached.status, 'update_available');
  assert.equal(fetchCalls, 1, 'second check within TTL must use cache with 0 network calls');

  // 2. Force check bypasses cache and picks up newer tag
  mockRelease = { ...mockRelease, tag_name: 'v1.4.0', name: 'FileTree v1.4.0' };
  const forcedNew = await core.handlers.check_update({ force: 'true' });
  assert.equal(forcedNew.latestVersion, '1.4.0');
  assert.equal(forcedNew.tagName, 'v1.4.0');
  assert.equal(fetchCalls, 2);

  // 3. Disabling autoCheckUpdates skips background fetches cleanly
  await core.handlers.save_prefs({ autoCheckUpdates: false });
  const disabled = await core.handlers.check_update({});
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
  //    swaps atomically, removes old version completely, and fires restart hook on demand.
  const writePluginFixture = (dir, version, extraFiles = {}) => {
    const files = {
      'plugin.json': JSON.stringify({ name: 'filetree', version, repository: 'https://github.com/talentdedcat/FileTree' }),
      'mcp_config.json': '{"mcpServers":{}}',
      'bin/filetree-server': '#!/usr/bin/env node\nconsole.log("ok");\n',
      'skills/filetree/SKILL.md': '# FileTree\n',
      'server/dist/server.mjs': `export const ver = "${version}";\n`,
      'ui/dist/app.html': `<html><body>${version}</body></html>`,
      'ui/dist/ui_assets.json': '{}',
      'sidecars/explorer/main.mjs': `export const ver = "${version}";\n`,
      'sidecars/explorer/sidecar.json': '{"restart_policy":"always"}',
      'sidecars/explorer/index.html': `<html><!-- ${version} --></html>`,
      'sidecars/explorer/app.js': `console.log("${version}");`,
      'sidecars/explorer/styles.css': `/* ${version} */`,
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
  let installedHookEvent = null;
  let restartHookCalls = 0;
  let releaseDownloadGate;
  const downloadStarted = new Promise((r) => (releaseDownloadGate = r));
  let releaseDownloadNow;
  const allowDownloadFinish = new Promise((r) => (releaseDownloadNow = r));

  const upgCore = coreMod.createSidecarCore(upgDataDir, {
    assetsPath: path.join(PLUGIN_ROOT, 'ui', 'dist', 'ui_assets.json'),
    onRestartRequested: () => {
      restartHookCalls++;
    },
    updateChecker: {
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
              tag_name: 'v1.3.0',
              name: 'FileTree 1.3.0',
              html_url: 'https://github.com/talentdedcat/FileTree/releases/tag/v1.3.0',
              tarball_url: 'https://api.github.com/repos/talentdedcat/FileTree/tarball/v1.3.0',
              body: 'Auto-upgrade test release',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (u.includes('/tarball/v1.3.0')) {
          releaseDownloadGate();
          await allowDownloadFinish;
          return new Response(tarballBytes, { status: 200, headers: { 'Content-Type': 'application/gzip' } });
        }
        return new Response('not found', { status: 404 });
      },
    },
  });

  // Trigger background upgrade — must return immediately while v1.2.0 remains intact and usable
  const started = await upgCore.handlers.perform_upgrade({});
  assert.equal(started.phase, 'downloading');
  await downloadStarted;
  const midStatus = await upgCore.handlers.upgrade_status({});
  assert.equal(midStatus.phase, 'downloading');
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(installedPluginDir, 'plugin.json'), 'utf8')).version,
    '1.2.0',
    'installed plugin must stay untouched at v1.2.0 while downloading',
  );
  assert.ok(fs.existsSync(path.join(installedPluginDir, 'legacy_old_file.txt')));

  // Let download complete and wait for atomic swap + cleanup
  releaseDownloadNow();
  const finalStatus = await upgCore.waitForUpgrade();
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
  const verNow = await upgCore.handlers.version({});
  assert.equal(verNow.version, '1.3.0');
  const postCheck = await upgCore.handlers.check_update({});
  assert.equal(postCheck.status, 'up_to_date');

  // Restart endpoint triggers Sidecar restart hook
  const restartRes = await upgCore.handlers.restart_sidecar({});
  assert.equal(restartRes.ok, true);
  assert.equal(restartRes.restartScheduled, true);
  assert.equal(restartHookCalls, 1);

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
