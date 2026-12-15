import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const LAUNCHER = path.join(PLUGIN_ROOT, 'bin', 'filetree-server');
const SIDECAR_MAIN = path.join(PLUGIN_ROOT, 'sidecars', 'explorer', 'main.mjs');
const SIDECAR_LOADER = path.join(os.homedir(), '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk', 'register_loader.js');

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

  // 1. Verify tools & _meta entrypoints + UI resource
  const { tools } = await client.listTools();
  const openTool = tools.find((x) => x.name === 'open_file_explorer');
  assert.ok(openTool, 'open_file_explorer tool must be registered');
  assert.equal(openTool._meta?.ui?.resourceUri, 'ui://filetree/app.html');
  const entrypoints = openTool._meta?.['com.google.antigravity/ui']?.entrypoints;
  assert.ok(Array.isArray(entrypoints) && entrypoints.length === 1);
  assert.equal(entrypoints[0].type, 'global');

  const appTools = tools.filter((x) => x.name.startsWith('app_'));
  assert.ok(appTools.some((x) => x.name === 'app_bootstrap'), 'app_bootstrap fallback must be registered');
  assert.ok(appTools.length >= 11, 'expected all app-only tools');
  for (const tool of appTools) {
    assert.deepEqual(tool._meta?.ui?.visibility, ['app'], `${tool.name} must be app-only`);
  }

  const { resources } = await client.listResources();
  const uiRes = resources.find((r) => r.uri === 'ui://filetree/app.html');
  assert.ok(uiRes, 'UI resource must be registered');
  assert.equal(uiRes.mimeType, 'text/html;profile=mcp-app');

  const resContent = await client.readResource({ uri: 'ui://filetree/app.html' });
  const html = resContent.contents[0]?.text ?? '';
  assert.ok(html.includes('<!doctype html>') && html.includes('.is-ignored'), 'UI HTML bundle must be populated');
  assert.ok(Buffer.byteLength(html, 'utf8') < 10 * 1024 * 1024, 'UI HTML must be under 10 MiB');

  // 2. Verify bootstrap & exact gitignore classification
  const bootRes = await client.callTool({ name: 'open_file_explorer', arguments: { root: repoDir } });
  const boot = bootRes.structuredContent;
  assert.equal(boot.kind, 'bootstrap');
  assert.equal(boot.listing.git.isRepo, true);
  assert.ok(typeof boot.downloadDefaults?.defaultDir === 'string' && boot.downloadDefaults.defaultDir.length > 0);
  assert.ok(Array.isArray(boot.downloadDefaults?.quickDirs) && boot.downloadDefaults.quickDirs.length >= 1);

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

  // 6b. MCP Download (binary file exact bytes + folder .zip archive + escape rejection)
  const dlBin = await client.callTool({
    name: 'app_download_entry',
    arguments: { root: repoDir, relPath: 'sample.bin' },
  });
  assert.equal(dlBin.isError, undefined);
  assert.equal(dlBin.structuredContent.filename, 'sample.bin');
  assert.equal(dlBin.structuredContent.isArchive, false);
  assert.deepEqual(
    Buffer.from(dlBin.structuredContent.base64, 'base64'),
    Buffer.from([0x89, 0x00, 0x01, 0x02, 0x00, 0xff]),
    'binary download must preserve exact raw bytes',
  );

  const dlFolder = await client.callTool({
    name: 'app_download_entry',
    arguments: { root: repoDir, relPath: 'sub' },
  });
  assert.equal(dlFolder.isError, undefined);
  assert.equal(dlFolder.structuredContent.filename, 'sub.zip');
  assert.equal(dlFolder.structuredContent.isArchive, true);
  const mcpZipBuf = Buffer.from(dlFolder.structuredContent.base64, 'base64');
  assert.equal(mcpZipBuf.readUInt32LE(0), 0x04034b50, 'folder download must start with valid ZIP local header');
  assert.ok(mcpZipBuf.includes(Buffer.from('sub/keep.txt', 'utf8')));
  assert.ok(mcpZipBuf.includes(Buffer.from('sub/中文笔记.txt', 'utf8')));

  const dlEscape = await client.callTool({
    name: 'app_download_entry',
    arguments: { root: repoDir, relPath: '../../etc/passwd' },
  });
  assert.equal(dlEscape.isError, true);

  // 6c. MCP Save-to-Path Download & Subfolder Browser
  const dlDest = path.join(base, 'downloads-out');
  fs.mkdirSync(path.join(dlDest, 'alpha'), { recursive: true });
  fs.mkdirSync(path.join(dlDest, 'beta'), { recursive: true });

  const subRes = await client.callTool({
    name: 'app_list_subfolders',
    arguments: { dir: dlDest },
  });
  assert.equal(subRes.isError, undefined);
  assert.equal(subRes.structuredContent.dir, dlDest);
  assert.deepEqual(
    subRes.structuredContent.folders.map((f) => f.name),
    ['alpha', 'beta'],
  );

  const savedBin1 = await client.callTool({
    name: 'app_save_download',
    arguments: { root: repoDir, relPath: 'sample.bin', destDir: dlDest },
  });
  assert.equal(savedBin1.isError, undefined);
  assert.equal(savedBin1.structuredContent.filename, 'sample.bin');
  assert.deepEqual(
    fs.readFileSync(savedBin1.structuredContent.savedPath),
    Buffer.from([0x89, 0x00, 0x01, 0x02, 0x00, 0xff]),
  );

  // Second save to same dir auto-renames without clobbering existing file
  const savedBin2 = await client.callTool({
    name: 'app_save_download',
    arguments: { root: repoDir, relPath: 'sample.bin', destDir: dlDest },
  });
  assert.equal(savedBin2.isError, undefined);
  assert.equal(savedBin2.structuredContent.filename, 'sample (1).bin');

  // Inline live draft save
  const savedInline = await client.callTool({
    name: 'app_save_download',
    arguments: {
      root: repoDir,
      relPath: 'README.md',
      destDir: dlDest,
      filename: 'draft.md',
      inlineContent: '# Unsaved Live Draft\n',
    },
  });
  assert.equal(savedInline.isError, undefined);
  assert.equal(fs.readFileSync(savedInline.structuredContent.savedPath, 'utf8'), '# Unsaved Live Draft\n');

  // Folder .zip save + traversal filename rejection
  const savedZip = await client.callTool({
    name: 'app_save_download',
    arguments: { root: repoDir, relPath: 'sub', destDir: dlDest },
  });
  assert.equal(savedZip.isError, undefined);
  assert.equal(savedZip.structuredContent.isArchive, true);
  assert.equal(savedZip.structuredContent.filename, 'sub.zip');
  assert.equal(fs.readFileSync(savedZip.structuredContent.savedPath).readUInt32LE(0), 0x04034b50);

  const badSaveName = await client.callTool({
    name: 'app_save_download',
    arguments: { root: repoDir, relPath: 'sample.bin', destDir: dlDest, filename: '../evil.bin' },
  });
  assert.equal(badSaveName.isError, true);

  // 7. Preferences persistence (including code & folder themes, folder icon style, and download settings)
  const prefRes = await client.callTool({
    name: 'app_save_prefs',
    arguments: {
      ignoreBlur: true,
      ignoreOpacity: 0.38,
      lang: 'en',
      codeTheme: 'rosepine',
      folderTheme: 'pastel',
      folderStyle: 'outline',
      downloadMode: 'browser',
      downloadDir: dlDest,
      downloadAskPath: false,
    },
  });
  assert.equal(prefRes.structuredContent.prefs.ignoreBlur, true);
  assert.equal(prefRes.structuredContent.prefs.ignoreOpacity, 0.38);
  assert.equal(prefRes.structuredContent.prefs.lang, 'en');
  assert.equal(prefRes.structuredContent.prefs.codeTheme, 'rosepine');
  assert.equal(prefRes.structuredContent.prefs.folderTheme, 'pastel');
  assert.equal(prefRes.structuredContent.prefs.folderStyle, 'outline');
  assert.equal(prefRes.structuredContent.prefs.downloadMode, 'browser');
  assert.equal(prefRes.structuredContent.prefs.downloadDir, dlDest);
  assert.equal(prefRes.structuredContent.prefs.downloadAskPath, false);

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
  console.log(`Synthetic 80+ entry symlinked repo listing: ${perfEntries.length} entries in ${elapsedMs.toFixed(1)} ms`);
});

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

test('FileTree native Sidecar HTTP server serves UI, enforces auth, and executes fast API calls', async (t) => {
  if (!fs.existsSync(SIDECAR_LOADER)) {
    t.skip('Antigravity sidecar_sdk not present on host');
    return;
  }

  const { base, repoDir, dataDir } = makeTempFixtureRepo();
  const port = await getFreePort();
  const token = 'test-sidecar-token-123';

  const child = spawn(process.execPath, ['--import', SIDECAR_LOADER, SIDECAR_MAIN], {
    cwd: path.dirname(SIDECAR_MAIN),
    env: {
      ...process.env,
      ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5387',
      ANTIGRAVITY_CSRF_TOKEN: 'dummy',
      ANTIGRAVITY_SIDECAR_WEB_PORT: String(port),
      ANTIGRAVITY_SIDECAR_UI_TOKEN: token,
      ANTIGRAVITY_EXECUTABLE_DATA_DIR: dataDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  t.after(() => {
    child.kill('SIGTERM');
    fs.rmSync(base, { recursive: true, force: true });
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Sidecar startup timeout')), 5000);
    child.stdout.on('data', (chunk) => {
      if (chunk.toString('utf8').includes('listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Sidecar exited early with code ${code}`));
    });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const postApi = async (action, body) => {
    const res = await fetch(`${baseUrl}/api/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sidecar-Token': token },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };

  // Static pages & assets load cleanly
  const [idxRes, jsRes, cssRes, preloadRes] = await Promise.all([
    fetch(`${baseUrl}/`),
    fetch(`${baseUrl}/app.js`),
    fetch(`${baseUrl}/styles.css`),
    fetch(`${baseUrl}/preload.js`),
  ]);
  assert.equal(idxRes.status, 200);
  assert.equal(jsRes.status, 200);
  assert.equal(cssRes.status, 200);
  assert.equal(preloadRes.status, 200);
  const indexHtml = await idxRes.text();
  assert.ok(indexHtml.includes('/preload.js'));
  assert.ok(indexHtml.includes('<script src="/app.js"></script>'), 'Sidecar must use classic script tag, not type="module"');
  assert.ok(!indexHtml.includes('type="module"'), 'Sidecar index.html must not use type="module"');

  // Auth token enforcement on POST mutations, while GET reads work without token (matching swarm_board)
  const unauthPost = await fetch(`${baseUrl}/api/write_file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ root: repoDir, relPath: 'README.md', content: 'x' }),
  });
  assert.equal(unauthPost.status, 401);

  // Fast GET bootstrap (no token required) & exact gitignore
  const t0 = performance.now();
  const getBootRes = await fetch(`${baseUrl}/api/bootstrap?root=${encodeURIComponent(repoDir)}`);
  const boot = { status: getBootRes.status, data: await getBootRes.json() };
  const ms = performance.now() - t0;
  assert.equal(boot.status, 200);
  assert.equal(boot.data.kind, 'bootstrap');

  // Warm cache second GET bootstrap should be sub-5ms
  const tWarm0 = performance.now();
  const warmRes = await fetch(`${baseUrl}/api/bootstrap?root=${encodeURIComponent(repoDir)}`);
  assert.equal(warmRes.status, 200);
  await warmRes.json();
  const warmMs = performance.now() - tWarm0;
  console.log(`Sidecar GET bootstrap: cold=${ms.toFixed(1)} ms, warm=${warmMs.toFixed(1)} ms`);
  const byName = new Map(boot.data.listing.entries.map((e) => [e.name, e]));
  assert.equal(byName.get('debug.log')?.ignored, true);
  assert.equal(byName.get('important.log')?.ignored, false);
  assert.equal(byName.get('tracked.log')?.ignored, false);

  // CRUD over Sidecar HTTP
  const cr = await postApi('create_entry', { root: repoDir, parentRel: '', name: 'sidecar_note.md', kind: 'file', content: '# Sidecar\n' });
  assert.equal(cr.status, 200);
  const rd = await postApi('read_file', { root: repoDir, relPath: 'sidecar_note.md' });
  assert.equal(rd.data.file.content, '# Sidecar\n');
  const wr = await postApi('write_file', { root: repoDir, relPath: 'sidecar_note.md', content: '# Updated\n', expectedMtimeMs: rd.data.file.mtimeMs });
  assert.equal(wr.status, 200);
  const dl = await postApi('delete_entry', { root: repoDir, relPath: 'sidecar_note.md' });
  assert.equal(dl.data.deleted.deleted, true);

  // Raw binary file download and folder .zip download over Sidecar GET /api/download
  const dlFileRes = await fetch(
    `${baseUrl}/api/download?root=${encodeURIComponent(repoDir)}&relPath=${encodeURIComponent('sample.bin')}`,
  );
  assert.equal(dlFileRes.status, 200);
  assert.ok(dlFileRes.headers.get('content-disposition')?.includes('attachment'));
  assert.equal(decodeURIComponent(dlFileRes.headers.get('x-filetree-filename') || ''), 'sample.bin');
  const dlFileBytes = Buffer.from(await dlFileRes.arrayBuffer());
  assert.deepEqual(dlFileBytes, Buffer.from([0x89, 0x00, 0x01, 0x02, 0x00, 0xff]));

  const dlZipRes = await fetch(
    `${baseUrl}/api/download?root=${encodeURIComponent(repoDir)}&relPath=${encodeURIComponent('sub')}`,
  );
  assert.equal(dlZipRes.status, 200);
  assert.equal(dlZipRes.headers.get('x-filetree-archive'), '1');
  assert.equal(decodeURIComponent(dlZipRes.headers.get('x-filetree-filename') || ''), 'sub.zip');
  const zipBytes = Buffer.from(await dlZipRes.arrayBuffer());
  assert.equal(zipBytes.readUInt32LE(0), 0x04034b50, 'Sidecar folder download must produce a valid ZIP archive');
  // Verify standard unzip/zipfile compatibility via Python stdlib if available
  const zipCheckOut = execFileSync(
    'python3',
    ['-c', 'import io, sys, zipfile; z = zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; print("\\n".join(sorted(z.namelist())))'],
    { input: zipBytes, encoding: 'utf8' },
  );
  assert.ok(zipCheckOut.includes('sub/keep.txt') && zipCheckOut.includes('sub/中文笔记.txt'));

  const dlBadRes = await fetch(
    `${baseUrl}/api/download?root=${encodeURIComponent(repoDir)}&relPath=${encodeURIComponent('../../etc/passwd')}`,
  );
  assert.equal(dlBadRes.status, 400);

  // Sidecar GET /api/list_subfolders and token-protected POST /api/save_download
  const sidecarDlDir = path.join(base, 'sidecar-dl');
  fs.mkdirSync(path.join(sidecarDlDir, 'nested'), { recursive: true });
  const subListRes = await fetch(`${baseUrl}/api/list_subfolders?dir=${encodeURIComponent(sidecarDlDir)}`);
  assert.equal(subListRes.status, 200);
  const subListData = await subListRes.json();
  assert.equal(subListData.dir, sidecarDlDir);
  assert.deepEqual(
    subListData.folders.map((f) => f.name),
    ['nested'],
  );

  const unauthSaveDl = await fetch(`${baseUrl}/api/save_download`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ root: repoDir, relPath: 'sample.bin', destDir: sidecarDlDir }),
  });
  assert.equal(unauthSaveDl.status, 401);

  const sidecarSaved = await postApi('save_download', {
    root: repoDir,
    relPath: 'sub',
    destDir: sidecarDlDir,
    filename: 'exported.zip',
  });
  assert.equal(sidecarSaved.status, 200);
  assert.equal(sidecarSaved.data.filename, 'exported.zip');
  assert.equal(sidecarSaved.data.isArchive, true);
  assert.ok(fs.existsSync(sidecarSaved.data.savedPath));

  console.log(`Sidecar HTTP bootstrap + gitignore completed in ${ms.toFixed(1)} ms`);
});

test('Multi-language stateful comment/docstring highlighter and VS Code SVG icons', async () => {
  const { build } = await import('esbuild');
  const hlBundle = await build({
    entryPoints: [path.join(PLUGIN_ROOT, 'ui', 'src', 'highlight.ts')],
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
  const hl = await import('data:text/javascript;base64,' + Buffer.from(hlBundle.outputFiles[0].text).toString('base64'));
  const ic = await import('data:text/javascript;base64,' + Buffer.from(icBundle.outputFiles[0].text).toString('base64'));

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

  // Markdown fenced code block language aliases & header bar (python, typescript, rust)
  const mdPreview = hl.renderMarkdownPreview('```python\ndef hello():\n  return True\n```\n```typescript\nconst n = 1;\n```');
  assert.ok(mdPreview.includes('tok-kw') && mdPreview.includes('tok-fn') && mdPreview.includes('tok-num'));
  assert.ok(mdPreview.includes('md-code-block') && mdPreview.includes('md-code-lang'));

  // CSV/TSV preview table and Linguist accent color
  const csvHtml = hl.renderCsvTablePreview('name,note\n"Alice, Jr.",<script>\nBob,42\n', false);
  assert.ok(csvHtml.includes('csv-table') && csvHtml.includes('Alice, Jr.') && csvHtml.includes('&lt;script&gt;'));
  assert.equal(hl.getLanguageAccentColor('.py', 'main.py').toLowerCase(), '#3572a5');
  assert.equal(hl.getLanguageAccentColor('.ts', 'index.ts').toLowerCase(), '#3178c6');

  // VS Code-style icons & CSS-tokenized folders (Material badges, outline, minimal)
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
});
