/**
 * Git repository inspection, exact gitignore evaluation, status caching, and diff helpers.
 *
 * Uses `execFile('git', ...)` without shell interpolation so arbitrary filenames
 * (spaces, quotes, unicode, leading dashes) are handled safely and fast.
 */

import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  ChangedFileItem,
  GitBranchItem,
  GitBranchListResult,
  GitIgnoreRuleInfo,
  GitStatusBadge,
  GitStatusKind,
  GitSummary,
} from './types.js';

const execFileAsync = promisify(execFile);

const GIT_TIMEOUT_MS = 8000;
const STATUS_CACHE_TTL_MS = 1500;
const REPO_CACHE_TTL_MS = 20000;
const NON_REPO_CACHE_TTL_MS = 2500;
const MAX_GIT_BUFFER = 8 * 1024 * 1024;

export interface RepoContext {
  isRepo: boolean;
  repoRoot: string;
  branch: string;
  isDetached: boolean;
}

export interface GitStatusSnapshot {
  fetchedAt: number;
  repoRoot: string;
  branch: string;
  isDetached: boolean;
  /** Lightweight filesystem signature of .git/HEAD, index, refs, and .gitignore. */
  metaSig: string;
  /** Short hash of raw git status --porcelain output. */
  porcelainHash: string;
  /** Map from repo-relative POSIX path (no trailing slash) -> badge. */
  files: Map<string, GitStatusBadge>;
  /** Map from repo-relative POSIX dir path -> highest-priority descendant status. */
  dirs: Map<string, GitStatusKind>;
  changedCount: number;
  stagedCount: number;
  untrackedCount: number;
  conflictCount: number;
}

const MAX_REPO_CACHE = 128;
const MAX_STATUS_CACHE = 32;
const repoCache = new Map<string, { fetchedAt: number; head: string; value: RepoContext }>();
const statusCache = new Map<string, GitStatusSnapshot>();

function setBounded<K, V>(map: Map<K, V>, key: K, value: V, limit: number): void {
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

function canonicalPath(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

/**
 * Compute a repo-relative POSIX path resilient to workspace symlinks (e.g. macOS /var -> /private/var).
 */
export function repoRelativePosix(repoRoot: string, targetPath: string): string | null {
  const direct = path.relative(repoRoot, targetPath);
  if (direct && !direct.startsWith('..') && !path.isAbsolute(direct)) {
    return toPosix(direct);
  }
  // Fall back to canonical realpath of parent dir + basename so symlinked workspace roots match repoRoot.
  const canonParent = canonicalPath(path.dirname(targetPath));
  const canonTarget = path.join(canonParent, path.basename(targetPath));
  const canonRel = path.relative(repoRoot, canonTarget);
  if (canonRel && !canonRel.startsWith('..') && !path.isAbsolute(canonRel)) {
    return toPosix(canonRel);
  }
  return null;
}

const STATUS_PRIORITY: Record<GitStatusKind, number> = {
  conflict: 6,
  modified: 5,
  deleted: 4,
  renamed: 3,
  added: 2,
  copied: 2,
  untracked: 1,
};

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

async function runGit(cwd: string, args: string[], timeoutMs = GIT_TIMEOUT_MS): Promise<{ stdout: string; stderr: string; code: number }> {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: MAX_GIT_BUFFER,
      windowsHide: true,
      env: { ...process.env, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' },
    });
    return { stdout, stderr, code: 0 };
  } catch (err: unknown) {
    const e = err as { code?: number | string; stdout?: string; stderr?: string };
    const code = typeof e.code === 'number' ? e.code : 128;
    return { stdout: e.stdout ?? '', stderr: e.stderr ?? '', code };
  }
}

function runGitWithStdin(cwd: string, args: string[], input: string, timeoutMs = GIT_TIMEOUT_MS): Promise<{ stdout: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn('git', args, {
      cwd,
      windowsHide: true,
      env: { ...process.env, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const chunks: Buffer[] = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        resolve({ stdout: '', code: 124 });
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: '', code: 128 });
      }
    });
    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: Buffer.concat(chunks).toString('utf8'), code: code ?? 128 });
      }
    });

    child.stdin.on('error', () => {
      // Ignore EPIPE when git exits early.
    });
    child.stdin.end(input, 'utf8');
  });
}

function statToken(filePath: string): string {
  try {
    const st = fs.statSync(filePath);
    return `${Math.trunc(st.mtimeMs)}:${st.size}`;
  } catch {
    return '-';
  }
}

function resolveGitDirs(repoRoot: string): { gitDir: string; commonDir: string } | null {
  const dotGit = path.join(repoRoot, '.git');
  let st: fs.Stats;
  try {
    st = fs.lstatSync(dotGit);
  } catch {
    return null;
  }
  if (st.isDirectory()) {
    return { gitDir: dotGit, commonDir: dotGit };
  }
  if (st.isFile()) {
    try {
      const content = fs.readFileSync(dotGit, 'utf8');
      const m = content.match(/^gitdir:\s*(.+)$/im);
      if (!m) return null;
      const gitDir = path.resolve(repoRoot, m[1].trim());
      let commonDir = gitDir;
      try {
        const commonRel = fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim();
        if (commonRel) commonDir = path.resolve(gitDir, commonRel);
      } catch {
        // Non-worktree gitfile (e.g. submodule) shares gitDir as commonDir.
      }
      return { gitDir, commonDir };
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Compute an ultra-fast (<0.2 ms) filesystem signature of Git HEAD, current ref,
 * index, refs/heads, packed-refs, and root .gitignore without spawning git.
 */
export function readRepoMetaSignature(repoRoot: string): { head: string; sig: string } | null {
  if (!repoRoot) return null;
  const dirs = resolveGitDirs(repoRoot);
  if (!dirs) return null;
  const { gitDir, commonDir } = dirs;

  let head = '';
  try {
    head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
  } catch {
    return null;
  }

  let headRefTok = '-';
  if (head.startsWith('ref:')) {
    const refPath = head.slice(4).trim();
    if (refPath && !refPath.includes('..')) {
      headRefTok = statToken(path.join(commonDir, refPath));
    }
  }

  const sig = [
    head,
    headRefTok,
    statToken(path.join(gitDir, 'index')),
    statToken(path.join(gitDir, 'MERGE_HEAD')),
    statToken(path.join(gitDir, 'REBASE_HEAD')),
    statToken(path.join(commonDir, 'packed-refs')),
    statToken(path.join(commonDir, 'refs', 'heads')),
    statToken(path.join(repoRoot, '.gitignore')),
    statToken(path.join(commonDir, 'info', 'exclude')),
  ].join('|');

  return { head, sig };
}

/**
 * Quickly inspect whether a directory (or an ancestor) has a .git marker on disk.
 */
export function hasGitMarkerUpwards(dirPath: string): boolean {
  let cur = path.resolve(dirPath);
  for (let i = 0; i < 32; i++) {
    if (fs.existsSync(path.join(cur, '.git'))) return true;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return false;
}

export function invalidateGitCache(repoRoot?: string): void {
  if (repoRoot) {
    const resolved = path.resolve(repoRoot);
    statusCache.delete(resolved);
    for (const [k, entry] of repoCache.entries()) {
      if (entry.value.repoRoot === resolved || k === resolved) {
        repoCache.delete(k);
      }
    }
  } else {
    statusCache.clear();
    repoCache.clear();
  }
}

export async function detectGitRepo(dirPath: string, forceRefresh = false): Promise<RepoContext> {
  const key = path.resolve(dirPath);
  const now = Date.now();
  if (!forceRefresh) {
    const cached = repoCache.get(key);
    if (cached) {
      if (cached.value.isRepo) {
        const meta = readRepoMetaSignature(cached.value.repoRoot);
        if (meta && meta.head === cached.head && now - cached.fetchedAt < REPO_CACHE_TTL_MS) {
          return cached.value;
        }
      } else if (now - cached.fetchedAt < NON_REPO_CACHE_TTL_MS && !hasGitMarkerUpwards(key)) {
        return cached.value;
      }
    }
  }

  // Resolve toplevel and current branch in a single git invocation.
  const revRes = await runGit(key, ['rev-parse', '--show-toplevel', '--abbrev-ref', 'HEAD']);
  const lines = revRes.stdout.trim().split(/\r?\n/).filter(Boolean);
  if (revRes.code !== 0 || lines.length === 0) {
    // Handle brand-new unborn repo where HEAD does not exist yet.
    const topOnly = await runGit(key, ['rev-parse', '--show-toplevel']);
    if (topOnly.code !== 0 || !topOnly.stdout.trim()) {
      const value: RepoContext = { isRepo: false, repoRoot: '', branch: '', isDetached: false };
      setBounded(repoCache, key, { fetchedAt: now, head: '', value }, MAX_REPO_CACHE);
      return value;
    }
    const repoRoot = canonicalPath(topOnly.stdout.trim());
    const sym = await runGit(repoRoot, ['symbolic-ref', '--short', 'HEAD']);
    const value: RepoContext = {
      isRepo: true,
      repoRoot,
      branch: sym.code === 0 && sym.stdout.trim() ? sym.stdout.trim() : 'HEAD (unborn)',
      isDetached: false,
    };
    const head = readRepoMetaSignature(repoRoot)?.head ?? '';
    setBounded(repoCache, key, { fetchedAt: now, head, value }, MAX_REPO_CACHE);
    return value;
  }

  const repoRoot = canonicalPath(lines[0]);
  let branch = lines[1] || '';
  let isDetached = false;
  if (!branch || branch === 'HEAD') {
    const shaRes = await runGit(repoRoot, ['rev-parse', '--short', 'HEAD']);
    if (shaRes.code === 0 && shaRes.stdout.trim()) {
      branch = shaRes.stdout.trim();
      isDetached = true;
    } else {
      branch = 'HEAD';
    }
  }

  const value: RepoContext = { isRepo: true, repoRoot, branch, isDetached };
  const head = readRepoMetaSignature(repoRoot)?.head ?? '';
  setBounded(repoCache, key, { fetchedAt: now, head, value }, MAX_REPO_CACHE);
  return value;
}

function classifyPorcelain(x: string, y: string): GitStatusBadge {
  const pair = `${x}${y}`;
  if (x === '?' && y === '?') {
    return { code: '?', kind: 'untracked', staged: false, unstaged: true };
  }
  if (
    x === 'U' ||
    y === 'U' ||
    (x === 'A' && y === 'A') ||
    (x === 'D' && y === 'D')
  ) {
    return { code: 'U', kind: 'conflict', staged: false, unstaged: true };
  }

  const staged = x !== ' ' && x !== '?';
  const unstaged = y !== ' ' && y !== '?';

  if (x === 'A' && y === 'M') {
    return { code: 'AM', kind: 'added', staged: true, unstaged: true };
  }
  if (y === 'M' || x === 'M') {
    return { code: staged && unstaged ? 'MM' : 'M', kind: 'modified', staged, unstaged };
  }
  if (x === 'A' || y === 'A') {
    return { code: 'A', kind: 'added', staged, unstaged };
  }
  if (x === 'D' || y === 'D') {
    return { code: 'D', kind: 'deleted', staged, unstaged };
  }
  if (x === 'R' || y === 'R') {
    return { code: 'R', kind: 'renamed', staged, unstaged };
  }
  if (x === 'C' || y === 'C') {
    return { code: 'C', kind: 'copied', staged, unstaged };
  }
  return { code: pair.trim() || 'M', kind: 'modified', staged, unstaged };
}

function promoteDirStatus(dirs: Map<string, GitStatusKind>, relPath: string, kind: GitStatusKind): void {
  const parts = relPath.split('/');
  for (let i = 1; i < parts.length; i++) {
    const ancestor = parts.slice(0, i).join('/');
    const prev = dirs.get(ancestor);
    if (!prev || STATUS_PRIORITY[kind] > STATUS_PRIORITY[prev]) {
      dirs.set(ancestor, kind);
    }
  }
}

export async function getGitStatus(dirPath: string, forceRefresh = false): Promise<{ repo: RepoContext; snapshot: GitStatusSnapshot | null }> {
  const repo = await detectGitRepo(dirPath, forceRefresh);
  if (!repo.isRepo) {
    return { repo, snapshot: null };
  }

  const now = Date.now();
  const metaSig = readRepoMetaSignature(repo.repoRoot)?.sig ?? '';
  if (!forceRefresh) {
    const cached = statusCache.get(repo.repoRoot);
    if (cached && cached.metaSig === metaSig && now - cached.fetchedAt < STATUS_CACHE_TTL_MS) {
      return { repo, snapshot: cached };
    }
  }

  const res = await runGit(repo.repoRoot, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (res.code !== 0 && !readRepoMetaSignature(repo.repoRoot)) {
    invalidateGitCache(repo.repoRoot);
    return {
      repo: { isRepo: false, repoRoot: '', branch: '', isDetached: false },
      snapshot: null,
    };
  }
  const files = new Map<string, GitStatusBadge>();
  const dirs = new Map<string, GitStatusKind>();
  let changedCount = 0;
  let stagedCount = 0;
  let untrackedCount = 0;
  let conflictCount = 0;

  if (res.code === 0 && res.stdout) {
    const tokens = res.stdout.split('\0');
    let i = 0;
    while (i < tokens.length) {
      const token = tokens[i++];
      if (token.length < 4) continue;
      const x = token[0];
      const y = token[1];
      const rawPath = token.slice(3);
      // Rename/copy entries carry an extra NUL-terminated source path.
      if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
        i++;
      }
      if (x === '!' && y === '!') continue;

      const isDirMarker = rawPath.endsWith('/');
      const normPath = isDirMarker ? rawPath.slice(0, -1) : rawPath;
      if (!normPath) continue;

      const badge = classifyPorcelain(x, y);
      files.set(normPath, badge);
      if (isDirMarker) {
        const prev = dirs.get(normPath);
        if (!prev || STATUS_PRIORITY[badge.kind] > STATUS_PRIORITY[prev]) {
          dirs.set(normPath, badge.kind);
        }
      }
      promoteDirStatus(dirs, normPath, badge.kind);

      changedCount++;
      if (badge.staged) stagedCount++;
      if (badge.kind === 'untracked') untrackedCount++;
      if (badge.kind === 'conflict') conflictCount++;
    }
  }

  const porcelainHash = createHash('sha1').update(res.stdout).digest('hex').slice(0, 16);
  const snapshot: GitStatusSnapshot = {
    fetchedAt: now,
    repoRoot: repo.repoRoot,
    branch: repo.branch,
    isDetached: repo.isDetached,
    metaSig,
    porcelainHash,
    files,
    dirs,
    changedCount,
    stagedCount,
    untrackedCount,
    conflictCount,
  };
  setBounded(statusCache, repo.repoRoot, snapshot, MAX_STATUS_CACHE);
  return { repo, snapshot };
}

export function buildGitSummary(repo: RepoContext, snapshot: GitStatusSnapshot | null, workspaceRoot?: string): GitSummary {
  if (!repo.isRepo || !snapshot) {
    return {
      isRepo: false,
      repoRoot: '',
      branch: '',
      isDetached: false,
      changedCount: 0,
      stagedCount: 0,
      untrackedCount: 0,
      conflictCount: 0,
      fingerprint: 'non-git',
    };
  }

  let changedCount = snapshot.changedCount;
  let stagedCount = snapshot.stagedCount;
  let untrackedCount = snapshot.untrackedCount;
  let conflictCount = snapshot.conflictCount;
  let scopeDigest = snapshot.porcelainHash;

  // When viewing a subdirectory of a Git repository, scope counts and fingerprint to that folder
  // so the topbar badge always matches the Changes tab list.
  if (workspaceRoot) {
    const canonWs = canonicalPath(workspaceRoot);
    if (canonWs !== snapshot.repoRoot) {
      const scoped = listChangedFilesUnderRoot(workspaceRoot, snapshot);
      changedCount = scoped.length;
      stagedCount = 0;
      untrackedCount = 0;
      conflictCount = 0;
      const hash = createHash('sha1');
      for (const item of scoped) {
        if (item.status.staged) stagedCount++;
        if (item.status.kind === 'untracked') untrackedCount++;
        if (item.status.kind === 'conflict') conflictCount++;
        hash.update(`${item.relPath}:${item.status.code}:${item.status.staged ? 1 : 0}${item.status.unstaged ? 1 : 0}\0`);
      }
      scopeDigest = hash.digest('hex').slice(0, 16);
    }
  }

  const fingerprint = createHash('sha1')
    .update(`${repo.repoRoot}\0${repo.branch}\0${repo.isDetached ? 1 : 0}\0${snapshot.metaSig}\0${scopeDigest}`)
    .digest('hex')
    .slice(0, 20);

  return {
    isRepo: true,
    repoRoot: repo.repoRoot,
    branch: repo.branch,
    isDetached: repo.isDetached,
    changedCount,
    stagedCount,
    untrackedCount,
    conflictCount,
    fingerprint,
  };
}

/**
 * Synchronize live Git state for a workspace root, returning changed files only
 * when the computed fingerprint differs from the caller's previous fingerprint.
 */
export async function syncGitWorkspace(
  workspaceRoot: string,
  prevFingerprint?: string,
  forceRefresh = true,
): Promise<{
  changed: boolean;
  fingerprint: string;
  git: GitSummary;
  files?: ChangedFileItem[];
}> {
  const { repo, snapshot } = await getGitStatus(workspaceRoot, forceRefresh);
  const git = buildGitSummary(repo, snapshot, workspaceRoot);
  const fingerprint = git.fingerprint ?? 'non-git';
  const changed = !prevFingerprint || prevFingerprint !== fingerprint;
  if (!changed) {
    return { changed: false, fingerprint, git };
  }
  return {
    changed: true,
    fingerprint,
    git,
    files: listChangedFilesUnderRoot(workspaceRoot, snapshot),
  };
}

/**
 * Evaluate exact gitignore membership for a batch of entries in one git invocation.
 * Honors nested .gitignore, negated rules (!), .git/info/exclude, and global core.excludesFile,
 * while respecting tracked files (tracked files are never reported as ignored).
 */
export async function checkIgnoredBatch(
  repoRoot: string,
  candidates: Array<{ key: string; absPath: string; isDir: boolean }>,
): Promise<Set<string>> {
  const ignored = new Set<string>();
  if (!repoRoot || candidates.length === 0) return ignored;

  const queryToKey = new Map<string, string>();
  const inputs: string[] = [];

  for (const item of candidates) {
    const posix = repoRelativePosix(repoRoot, item.absPath);
    if (!posix) continue;
    if (posix === '.git' || posix.startsWith('.git/')) continue;
    const query = item.isDir ? `${posix}/` : posix;
    queryToKey.set(query, item.key);
    inputs.push(query);
  }

  if (inputs.length === 0) return ignored;

  const stdinPayload = inputs.join('\0') + '\0';
  const res = await runGitWithStdin(repoRoot, ['check-ignore', '--stdin', '-z'], stdinPayload);
  // Exit code 0 = at least one ignored, 1 = none ignored, 128 = error.
  if (res.code !== 0 || !res.stdout) return ignored;

  for (const match of res.stdout.split('\0')) {
    if (!match) continue;
    const key = queryToKey.get(match) ?? queryToKey.get(match.replace(/\/$/, ''));
    if (key) ignored.add(key);
  }
  return ignored;
}

/**
 * Return the exact gitignore source file, line number, and pattern explaining why a path is ignored.
 */
export async function explainGitIgnore(repoRoot: string, absPath: string, isDir: boolean): Promise<GitIgnoreRuleInfo | undefined> {
  if (!repoRoot) return undefined;
  const posix = repoRelativePosix(repoRoot, absPath);
  if (!posix || posix === '.git' || posix.startsWith('.git/')) return undefined;
  const query = isDir ? `${posix}/` : posix;

  const res = await runGitWithStdin(repoRoot, ['check-ignore', '-v', '-z', '--stdin'], `${query}\0`);
  if (res.code !== 0 || !res.stdout) return undefined;

  const parts = res.stdout.split('\0');
  if (parts.length < 4) return undefined;
  const source = parts[0] || '';
  const line = Number.parseInt(parts[1] || '0', 10) || 0;
  const pattern = parts[2] || '';
  // A negated pattern (`!foo`) unignores the path; do not report it as ignored.
  if (!pattern || pattern.startsWith('!')) return undefined;
  return { ignored: true, source, line, pattern };
}

/**
 * List changed files within a workspace root from the cached git status snapshot.
 */
export function listChangedFilesUnderRoot(workspaceRoot: string, snapshot: GitStatusSnapshot | null): ChangedFileItem[] {
  if (!snapshot) return [];
  const rootCanonical = canonicalPath(workspaceRoot);
  const items: ChangedFileItem[] = [];
  for (const [repoRel, status] of snapshot.files.entries()) {
    const absPath = path.resolve(snapshot.repoRoot, ...repoRel.split('/'));
    const relFromWs = path.relative(rootCanonical, absPath);
    if (relFromWs.startsWith('..') || path.isAbsolute(relFromWs) || !relFromWs) continue;
    const relPosix = toPosix(relFromWs);
    const dir = path.posix.dirname(relPosix);
    items.push({
      relPath: relPosix,
      absPath,
      name: path.posix.basename(relPosix),
      dir: dir === '.' ? '' : dir,
      status,
    });
  }
  items.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return items;
}

/**
 * Fetch unified diff for a file (combining staged and unstaged changes if both exist).
 */
export async function getGitDiff(repoRoot: string, absPath: string): Promise<{ hasDiff: boolean; diff: string; truncated: boolean }> {
  const MAX_DIFF_CHARS = 200_000;
  const posix = repoRelativePosix(repoRoot, absPath);
  if (!posix) {
    return { hasDiff: false, diff: '', truncated: false };
  }
  const [unstaged, staged] = await Promise.all([
    runGit(repoRoot, ['diff', '--no-color', '--', posix]),
    runGit(repoRoot, ['diff', '--cached', '--no-color', '--', posix]),
  ]);

  const sections: string[] = [];
  if (staged.code === 0 && staged.stdout.trim()) {
    sections.push(unstaged.stdout.trim() ? '# Staged changes\n' + staged.stdout.trimEnd() : staged.stdout.trimEnd());
  }
  if (unstaged.code === 0 && unstaged.stdout.trim()) {
    sections.push(staged.stdout.trim() ? '# Unstaged changes\n' + unstaged.stdout.trimEnd() : unstaged.stdout.trimEnd());
  }
  if (sections.length === 0) {
    return { hasDiff: false, diff: '', truncated: false };
  }
  const joined = sections.join('\n\n');
  if (joined.length > MAX_DIFF_CHARS) {
    return { hasDiff: true, diff: joined.slice(0, MAX_DIFF_CHARS), truncated: true };
  }
  return { hasDiff: true, diff: joined, truncated: false };
}

/**
 * List non-ignored files under a workspace directory using `git ls-files` for instant fuzzy search.
 */
export async function listGitTrackedAndUntracked(repoRoot: string, workspaceRoot: string): Promise<string[] | null> {
  const relSub = path.relative(repoRoot, canonicalPath(workspaceRoot));
  if (relSub.startsWith('..') || path.isAbsolute(relSub)) return null;
  const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  if (relSub) args.push('--', toPosix(relSub));
  const res = await runGit(repoRoot, args, 10000);
  if (res.code !== 0) return null;
  const prefix = relSub ? `${toPosix(relSub)}/` : '';
  const out: string[] = [];
  for (const item of res.stdout.split('\0')) {
    if (!item) continue;
    if (prefix) {
      if (item.startsWith(prefix)) out.push(item.slice(prefix.length));
    } else {
      out.push(item);
    }
  }
  return out;
}

/**
 * Fast git-grep content search inside a repository.
 */
export async function gitGrepSearch(
  repoRoot: string,
  workspaceRoot: string,
  query: string,
  caseSensitive: boolean,
  limit: number,
): Promise<Array<{ relPath: string; line: number; preview: string }> | null> {
  const relSub = path.relative(repoRoot, canonicalPath(workspaceRoot));
  if (relSub.startsWith('..') || path.isAbsolute(relSub)) return null;

  const args = ['grep', '-n', '-I', '--no-color', '-F', '-z', '--max-count', '20'];
  if (!caseSensitive) args.push('-i');
  args.push('-e', query, '--');
  if (relSub) args.push(toPosix(relSub));

  const res = await runGit(repoRoot, args, 10000);
  if (res.code === 1) return [];
  if (res.code !== 0) return null;

  const prefix = relSub ? `${toPosix(relSub)}/` : '';
  const matches: Array<{ relPath: string; line: number; preview: string }> = [];
  for (const rawLine of res.stdout.split('\n')) {
    if (!rawLine) continue;
    // With `-z`, git grep separates filename, line number, and content with NUL bytes,
    // avoiding both colon-in-filename ambiguity and C-quoting of UTF-8 / CJK paths.
    const firstNul = rawLine.indexOf('\0');
    if (firstNul <= 0) continue;
    const secondNul = rawLine.indexOf('\0', firstNul + 1);
    if (secondNul <= firstNul) continue;
    const repoPath = rawLine.slice(0, firstNul);
    const lineNum = Number.parseInt(rawLine.slice(firstNul + 1, secondNul), 10);
    if (!Number.isFinite(lineNum)) continue;
    const preview = rawLine.slice(secondNul + 1).slice(0, 240);
    const relPath = prefix ? (repoPath.startsWith(prefix) ? repoPath.slice(prefix.length) : repoPath) : repoPath;
    matches.push({ relPath, line: lineNum, preview });
    if (matches.length >= limit) break;
  }
  return matches;
}

/**
 * List local and switchable remote Git branches sorted by most recent commit date.
 */
export async function listGitBranches(dirPath: string): Promise<GitBranchListResult> {
  const repo = await detectGitRepo(dirPath, true);
  if (!repo.isRepo) {
    return {
      isRepo: false,
      repoRoot: '',
      current: '',
      isDetached: false,
      branches: [],
    };
  }

  const res = await runGit(repo.repoRoot, [
    'for-each-ref',
    '--sort=-committerdate',
    '--format=%(HEAD)%09%(refname)%09%(refname:short)%09%(objectname:short)%09%(upstream:short)%09%(upstream:track,nobracket)%09%(subject)',
    'refs/heads',
    'refs/remotes',
  ]);

  const localBranches: GitBranchItem[] = [];
  const remoteBranches: GitBranchItem[] = [];
  const localNames = new Set<string>();

  if (res.code === 0 && res.stdout) {
    for (const rawLine of res.stdout.split(/\r?\n/)) {
      if (!rawLine) continue;
      const parts = rawLine.split('\t');
      if (parts.length < 4) continue;
      const headMark = parts[0];
      const fullRef = parts[1];
      const shortName = parts[2];
      const shortSha = parts[3] || '';
      const upstream = parts[4] || undefined;
      const track = parts[5] || undefined;
      const subject = parts.slice(6).join('\t').slice(0, 120) || undefined;

      if (fullRef.startsWith('refs/heads/')) {
        localNames.add(shortName);
        localBranches.push({
          name: shortName,
          ref: fullRef,
          kind: 'local',
          current: headMark === '*',
          shortSha,
          upstream,
          track,
          subject,
        });
      } else if (fullRef.startsWith('refs/remotes/')) {
        // Skip symbolic remote HEAD pointers like refs/remotes/origin/HEAD.
        if (fullRef.endsWith('/HEAD') || shortName.endsWith('/HEAD')) continue;
        remoteBranches.push({
          name: shortName,
          ref: fullRef,
          kind: 'remote',
          current: false,
          shortSha,
          subject,
        });
      }
    }
  }

  // Keep current branch pinned at the top of local branches.
  localBranches.sort((a, b) => (a.current === b.current ? 0 : a.current ? -1 : 1));

  // Exclude remote branches that already have a local branch of the same short name.
  const filteredRemotes = remoteBranches.filter((b) => {
    const slash = b.name.indexOf('/');
    const shortLocal = slash >= 0 ? b.name.slice(slash + 1) : b.name;
    return !localNames.has(shortLocal);
  });

  const branches = [...localBranches, ...filteredRemotes].slice(0, 200);
  return {
    isRepo: true,
    repoRoot: repo.repoRoot,
    current: repo.branch,
    isDetached: repo.isDetached,
    branches,
  };
}

/**
 * Safely switch to an existing local/remote branch or create a new branch from HEAD.
 * Never force-discards uncommitted changes; returns Git's error verbatim on conflicts.
 */
export async function checkoutGitBranch(
  dirPath: string,
  opts: { branch: string; kind?: 'local' | 'remote'; create?: boolean },
): Promise<{ branch: string; git: GitSummary }> {
  const repo = await detectGitRepo(dirPath, true);
  if (!repo.isRepo) {
    const err = new Error('Current directory is not a Git repository.');
    (err as Error & { code?: string }).code = 'ENOTREPO';
    throw err;
  }

  const branch = opts.branch.trim();
  if (!branch || branch.startsWith('-') || /[\0\r\n]/.test(branch)) {
    const err = new Error('Invalid branch name.');
    (err as Error & { code?: string }).code = 'EINVAL';
    throw err;
  }

  let res: { stdout: string; stderr: string; code: number };

  if (opts.create) {
    const valid = await runGit(repo.repoRoot, ['check-ref-format', '--branch', branch]);
    if (valid.code !== 0) {
      const err = new Error(`Invalid Git branch name: ${branch}`);
      (err as Error & { code?: string }).code = 'EINVAL';
      throw err;
    }
    res = await runGit(repo.repoRoot, ['checkout', '-b', branch]);
  } else if (opts.kind === 'remote') {
    const verify = await runGit(repo.repoRoot, ['show-ref', '--verify', '--quiet', `refs/remotes/${branch}`]);
    if (verify.code !== 0) {
      const err = new Error(`Remote branch not found: ${branch}`);
      (err as Error & { code?: string }).code = 'ENOENT';
      throw err;
    }
    const slash = branch.indexOf('/');
    const localName = slash >= 0 ? branch.slice(slash + 1) : branch;
    const hasLocal = await runGit(repo.repoRoot, ['show-ref', '--verify', '--quiet', `refs/heads/${localName}`]);
    res =
      hasLocal.code === 0
        ? await runGit(repo.repoRoot, ['checkout', localName])
        : await runGit(repo.repoRoot, ['checkout', '-b', localName, '--track', branch]);
  } else {
    const verify = await runGit(repo.repoRoot, ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]);
    if (verify.code !== 0) {
      const err = new Error(`Local branch not found: ${branch}`);
      (err as Error & { code?: string }).code = 'ENOENT';
      throw err;
    }
    res = await runGit(repo.repoRoot, ['checkout', branch]);
  }

  if (res.code !== 0) {
    const detail = (res.stderr || res.stdout || 'Failed to switch branch').trim();
    const err = new Error(detail);
    (err as Error & { code?: string }).code = 'EGITCHECKOUT';
    throw err;
  }

  invalidateGitCache();
  const { repo: nextRepo, snapshot } = await getGitStatus(dirPath, true);
  return {
    branch: nextRepo.branch,
    git: buildGitSummary(nextRepo, snapshot, dirPath),
  };
}
