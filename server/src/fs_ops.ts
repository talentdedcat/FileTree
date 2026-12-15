/**
 * Safe, lightweight filesystem operations for the FileTree MCP App server.
 *
 * Enforces root containment, conflict-checked atomic writes, bounded directory
 * pagination, binary/large-file protection, and fast filename/content search.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import {
  buildGitSummary,
  checkIgnoredBatch,
  detectGitRepo,
  explainGitIgnore,
  getGitStatus,
  gitGrepSearch,
  invalidateGitCache,
  listGitTrackedAndUntracked,
  repoRelativePosix,
} from './git.js';
import type {
  DirListing,
  FileReadResult,
  FileWriteResult,
  SearchContentMatch,
  SearchFileMatch,
  SortBy,
  SortDir,
  TreeEntry,
} from './types.js';

const DEFAULT_DIR_LIMIT = 600;
const MAX_DIR_LIMIT = 2000;
const DEFAULT_READ_BYTES = 512 * 1024;
const MAX_READ_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const DEFAULT_DOWNLOAD_BYTES = 50 * 1024 * 1024;
const MAX_ZIP_FILES = 2000;
const MAX_SEARCH_WALK_FILES = 15000;
const STAT_CONCURRENCY = 48;

const DOWNLOAD_MIME_BY_EXT: Record<string, string> = {
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.py': 'text/x-python; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.tar': 'application/x-tar',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
};

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
};

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

export function validateRootDir(rawRoot: string): string {
  if (!rawRoot || rawRoot.includes('\0')) {
    throw new Error('Invalid workspace root path.');
  }
  const expanded = rawRoot.trim().replace(/^~(?=\/|$)/, os.homedir());
  return path.resolve(expanded);
}

/**
 * Resolve a relative POSIX path inside `root`, rejecting traversal outside `root`.
 */
export function resolveInsideRoot(root: string, relPath: string): { absPath: string; normRel: string } {
  if (relPath.includes('\0')) {
    throw new Error('Path contains invalid NUL character.');
  }
  const clean = relPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  const rootResolved = path.resolve(root);
  if (!clean || clean === '.') {
    return { absPath: rootResolved, normRel: '' };
  }
  const absPath = path.resolve(rootResolved, ...clean.split('/'));
  const backRel = path.relative(rootResolved, absPath);
  if (backRel.startsWith('..') || path.isAbsolute(backRel)) {
    throw new Error(`Path escapes workspace root: ${relPath}`);
  }
  return { absPath, normRel: toPosix(backRel) };
}

function validateRelativeSegments(inputPath: string): string[] {
  if (!inputPath || inputPath.includes('\0')) {
    throw new Error('Name cannot be empty or contain NUL characters.');
  }
  const normalized = inputPath.replace(/\\/g, '/').trim().replace(/^\/+/, '').replace(/\/+$/, '');
  if (!normalized) {
    throw new Error('Name cannot be empty.');
  }
  const segments = normalized.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      throw new Error(`Invalid path segment: "${seg}"`);
    }
  }
  return segments;
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workerCount = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < items.length) {
        const idx = nextIdx++;
        results[idx] = await fn(items[idx]);
      }
    }),
  );
  return results;
}

function isBinaryBuffer(buf: Buffer): boolean {
  const checkLen = Math.min(buf.length, 8192);
  let suspicious = 0;
  for (let i = 0; i < checkLen; i++) {
    const byte = buf[i];
    if (byte === 0) return true;
    if (byte < 7 || (byte > 14 && byte < 32 && byte !== 27)) {
      suspicious++;
    }
  }
  return checkLen > 0 && suspicious / checkLen > 0.15;
}

export interface ListDirOptions {
  showHidden?: boolean;
  showGitDir?: boolean;
  ignoreMode?: 'dim' | 'hide' | 'normal';
  sortBy?: SortBy;
  sortDir?: SortDir;
  foldersFirst?: boolean;
  limit?: number;
  forceGitRefresh?: boolean;
}

/**
 * List one directory lazily with exact Git-ignore detection and Git status badges.
 */
export async function listDirectory(rawRoot: string, relPath = '', opts: ListDirOptions = {}): Promise<DirListing> {
  const root = validateRootDir(rawRoot);
  const { absPath, normRel } = resolveInsideRoot(root, relPath);
  const st = await fs.stat(absPath);
  if (!st.isDirectory()) {
    throw new Error(`Not a directory: ${absPath}`);
  }

  const showHidden = opts.showHidden ?? true;
  const showGitDir = opts.showGitDir ?? false;
  const ignoreMode = opts.ignoreMode ?? 'dim';
  const sortBy = opts.sortBy ?? 'name';
  const sortDir = opts.sortDir ?? 'asc';
  const foldersFirst = opts.foldersFirst ?? true;
  const limit = Math.min(MAX_DIR_LIMIT, Math.max(50, opts.limit ?? DEFAULT_DIR_LIMIT));

  const [dirents, gitRes] = await Promise.all([
    fs.readdir(absPath, { withFileTypes: true }),
    getGitStatus(root, opts.forceGitRefresh ?? false),
  ]);

  const { repo, snapshot } = gitRes;
  const filteredDirents = dirents.filter((d) => {
    if (d.name === '.git' && !showGitDir) return false;
    if (!showHidden && d.name.startsWith('.')) return false;
    return true;
  });

  // For massive directories when sorting by name, pre-sort dirents before statting the slice.
  const canPreSlice = sortBy === 'name' && ignoreMode !== 'hide' && filteredDirents.length > limit * 2;
  let workingDirents = filteredDirents;
  if (canPreSlice) {
    const dirMul = sortDir === 'desc' ? -1 : 1;
    workingDirents = [...filteredDirents].sort((a, b) => {
      if (foldersFirst) {
        const aDir = a.isDirectory() ? 0 : 1;
        const bDir = b.isDirectory() ? 0 : 1;
        if (aDir !== bDir) return aDir - bDir;
      }
      return dirMul * a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
  }

  const sliceForStat = canPreSlice ? workingDirents.slice(0, limit) : workingDirents;

  const rawEntries = await mapWithConcurrency(sliceForStat, STAT_CONCURRENCY, async (d): Promise<TreeEntry> => {
    const entryAbs = path.join(absPath, d.name);
    const entryRel = normRel ? `${normRel}/${d.name}` : d.name;
    let kind: TreeEntry['kind'] = d.isDirectory() ? 'dir' : d.isSymbolicLink() ? 'symlink' : 'file';
    let linkTarget: string | undefined;
    let linkTargetKind: TreeEntry['linkTargetKind'];
    let size = 0;
    let mtimeMs = 0;

    try {
      const lst = await fs.lstat(entryAbs);
      size = lst.size;
      mtimeMs = lst.mtimeMs;
      if (lst.isSymbolicLink()) {
        kind = 'symlink';
        try {
          linkTarget = await fs.readlink(entryAbs);
        } catch {
          // Ignore unreadable symlink target.
        }
        try {
          const targetStat = await fs.stat(entryAbs);
          linkTargetKind = targetStat.isDirectory() ? 'dir' : 'file';
          if (targetStat.isFile()) size = targetStat.size;
        } catch {
          linkTargetKind = 'broken';
        }
      } else if (lst.isDirectory()) {
        kind = 'dir';
      } else {
        kind = 'file';
      }
    } catch {
      // Keep minimal dirent metadata if lstat fails on transient files.
    }

    const ext = kind === 'dir' ? '' : path.extname(d.name).toLowerCase();
    return {
      name: d.name,
      relPath: entryRel,
      absPath: entryAbs,
      kind,
      linkTarget,
      linkTargetKind,
      size,
      mtimeMs,
      ext,
      hidden: d.name.startsWith('.'),
      ignored: false,
    };
  });

  // Batch gitignore check across all entries in one single git call.
  if (repo.isRepo && rawEntries.length > 0) {
    const ignoredSet = await checkIgnoredBatch(
      repo.repoRoot,
      rawEntries.map((e) => ({
        key: e.relPath,
        absPath: e.absPath,
        isDir: e.kind === 'dir' || e.linkTargetKind === 'dir',
      })),
    );
    for (const entry of rawEntries) {
      entry.ignored = ignoredSet.has(entry.relPath);
      if (snapshot) {
        const repoRel = repoRelativePosix(repo.repoRoot, entry.absPath);
        if (repoRel) {
          const direct = snapshot.files.get(repoRel);
          if (direct) entry.gitStatus = direct;
          if (entry.kind === 'dir' || entry.linkTargetKind === 'dir') {
            const dirKind = snapshot.dirs.get(repoRel);
            if (dirKind) entry.gitDirStatus = dirKind;
          }
        }
      }
    }
  }

  let visible = ignoreMode === 'hide' ? rawEntries.filter((e) => !e.ignored) : rawEntries;

  const dirMul = sortDir === 'desc' ? -1 : 1;
  visible.sort((a, b) => {
    if (foldersFirst) {
      const aIsDir = a.kind === 'dir' || a.linkTargetKind === 'dir' ? 0 : 1;
      const bIsDir = b.kind === 'dir' || b.linkTargetKind === 'dir' ? 0 : 1;
      if (aIsDir !== bIsDir) return aIsDir - bIsDir;
    }
    if (sortBy === 'mtime') {
      if (a.mtimeMs !== b.mtimeMs) return dirMul * (a.mtimeMs - b.mtimeMs);
    } else if (sortBy === 'size') {
      if (a.size !== b.size) return dirMul * (a.size - b.size);
    }
    return dirMul * a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });

  const totalCount = canPreSlice ? filteredDirents.length : visible.length;
  const truncated = totalCount > limit;
  if (visible.length > limit) {
    visible = visible.slice(0, limit);
  }

  return {
    root,
    relPath: normRel,
    absPath,
    entries: visible,
    totalCount,
    truncated,
    git: buildGitSummary(repo, snapshot),
  };
}

/**
 * Read a file safely for preview or editing, including Git status and ignore-rule explanation.
 */
export async function readFileEntry(
  rawRoot: string,
  relPath: string,
  opts: { maxBytes?: number } = {},
): Promise<FileReadResult> {
  const root = validateRootDir(rawRoot);
  const { absPath, normRel } = resolveInsideRoot(root, relPath);
  if (!normRel) throw new Error('Cannot read a directory as a file.');

  const st = await fs.stat(absPath);
  if (!st.isFile()) {
    throw new Error(`Path is not a regular file: ${normRel}`);
  }

  const name = path.basename(absPath);
  const ext = path.extname(name).toLowerCase();
  const maxBytes = Math.min(MAX_READ_BYTES, Math.max(4096, opts.maxBytes ?? DEFAULT_READ_BYTES));
  const imageMime = IMAGE_MIME_BY_EXT[ext];
  const isSmallImage = Boolean(imageMime && st.size <= MAX_IMAGE_BYTES);
  const toRead = Math.min(st.size, maxBytes);

  // Run writability check, Git metadata + ignore lookup, and file I/O concurrently.
  const [readonly, gitMeta, buf] = await Promise.all([
    fs.access(absPath, fs.constants.W_OK).then(() => false, () => true),
    (async () => {
      const { repo, snapshot } = await getGitStatus(root, false);
      if (!repo.isRepo) return { gitStatus: undefined, ignored: false, ignoreRule: undefined };
      const repoRel = repoRelativePosix(repo.repoRoot, absPath);
      if (!repoRel) return { gitStatus: undefined, ignored: false, ignoreRule: undefined };
      const gitStatus = snapshot?.files.get(repoRel);
      // Tracked/modified files cannot be gitignored; skip check-ignore spawn for them.
      if (gitStatus && gitStatus.kind !== 'untracked') {
        return { gitStatus, ignored: false, ignoreRule: undefined };
      }
      const ignoreRule = await explainGitIgnore(repo.repoRoot, absPath, false);
      return { gitStatus, ignored: Boolean(ignoreRule?.ignored), ignoreRule };
    })(),
    isSmallImage
      ? fs.readFile(absPath)
      : (async () => {
          const handle = await fs.open(absPath, 'r');
          try {
            const b = Buffer.alloc(toRead);
            const { bytesRead } = await handle.read(b, 0, toRead, 0);
            return b.subarray(0, bytesRead);
          } finally {
            await handle.close();
          }
        })(),
  ]);

  const { gitStatus, ignored, ignoreRule } = gitMeta;

  if (isSmallImage && imageMime) {
    if (ext === '.svg') {
      const svgText = buf.toString('utf8');
      return {
        root,
        relPath: normRel,
        absPath,
        name,
        ext,
        size: st.size,
        mtimeMs: st.mtimeMs,
        readonly,
        fileKind: 'image',
        mimeType: imageMime,
        dataUri: `data:${imageMime};base64,${buf.toString('base64')}`,
        content: svgText,
        lineCount: svgText.split('\n').length,
        gitStatus,
        ignored,
        ignoreRule,
      };
    }
    return {
      root,
      relPath: normRel,
      absPath,
      name,
      ext,
      size: st.size,
      mtimeMs: st.mtimeMs,
      readonly,
      fileKind: 'image',
      mimeType: imageMime,
      dataUri: `data:${imageMime};base64,${buf.toString('base64')}`,
      gitStatus,
      ignored,
      ignoreRule,
    };
  }

  if (isBinaryBuffer(buf)) {
    return {
      root,
      relPath: normRel,
      absPath,
      name,
      ext,
      size: st.size,
      mtimeMs: st.mtimeMs,
      readonly,
      fileKind: 'binary',
      gitStatus,
      ignored,
      ignoreRule,
    };
  }

  const content = buf.toString('utf8');
  const eol: 'LF' | 'CRLF' = content.includes('\r\n') ? 'CRLF' : 'LF';
  const lineCount = content.length === 0 ? 0 : content.split('\n').length;

  return {
    root,
    relPath: normRel,
    absPath,
    name,
    ext,
    size: st.size,
    mtimeMs: st.mtimeMs,
    readonly,
    fileKind: 'text',
    content,
    lineCount,
    truncated: st.size > toRead,
    loadedBytes: toRead,
    eol,
    gitStatus,
    ignored,
    ignoreRule,
  };
}

/**
 * Write UTF-8 text atomically with optional mtime conflict detection.
 */
export async function writeFileEntry(
  rawRoot: string,
  relPath: string,
  content: string,
  opts: { expectedMtimeMs?: number; force?: boolean } = {},
): Promise<FileWriteResult> {
  const root = validateRootDir(rawRoot);
  const { absPath, normRel } = resolveInsideRoot(root, relPath);
  if (!normRel) throw new Error('Cannot write to workspace root as a file.');

  const st = await fs.stat(absPath);
  if (!st.isFile()) {
    throw new Error(`Not a regular file: ${normRel}`);
  }
  if (!opts.force && typeof opts.expectedMtimeMs === 'number' && Math.abs(st.mtimeMs - opts.expectedMtimeMs) > 20) {
    const err = new Error('File was modified on disk since it was opened. Reload or force save.');
    (err as Error & { code?: string }).code = 'ECONFLICT';
    throw err;
  }

  const lst = await fs.lstat(absPath);
  if (lst.isSymbolicLink()) {
    // Write through symlink target directly so we do not replace the symlink with a regular file.
    await fs.writeFile(absPath, content, 'utf8');
  } else {
    const parentDir = path.dirname(absPath);
    const tmpPath = path.join(parentDir, `.filetree-tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
    try {
      await fs.writeFile(tmpPath, content, { encoding: 'utf8', mode: st.mode & 0o777 });
      await fs.rename(tmpPath, absPath);
    } catch {
      await fs.rm(tmpPath, { force: true }).catch(() => {});
      // Fall back to direct in-place write when directory forbids temp sibling creation.
      await fs.writeFile(absPath, content, 'utf8');
    }
  }

  const newStat = await fs.stat(absPath);
  const repo = await detectGitRepo(root, false);
  if (repo.isRepo) invalidateGitCache(repo.repoRoot);
  const { snapshot } = await getGitStatus(root, true);
  let gitStatus = undefined;
  if (repo.isRepo && snapshot) {
    const repoRel = repoRelativePosix(repo.repoRoot, absPath);
    if (repoRel) gitStatus = snapshot.files.get(repoRel);
  }

  return {
    relPath: normRel,
    absPath,
    size: newStat.size,
    mtimeMs: newStat.mtimeMs,
    lineCount: content.length === 0 ? 0 : content.split('\n').length,
    gitStatus,
  };
}

/**
 * Create a new file or folder (supporting nested relative paths like `sub/file.ts`).
 */
export async function createEntry(
  rawRoot: string,
  parentRel: string,
  name: string,
  kind: 'file' | 'dir',
  initialContent = '',
): Promise<{ relPath: string; absPath: string; kind: 'file' | 'dir' }> {
  const root = validateRootDir(rawRoot);
  const segments = validateRelativeSegments(name);
  const joinedRel = parentRel ? `${parentRel}/${segments.join('/')}` : segments.join('/');
  const { absPath, normRel } = resolveInsideRoot(root, joinedRel);

  try {
    await fs.lstat(absPath);
    throw new Error(`Already exists: ${normRel}`);
  } catch (err: unknown) {
    const e = err as { code?: string };
    if (e.code !== 'ENOENT') throw err;
  }

  if (kind === 'dir') {
    await fs.mkdir(absPath, { recursive: true });
  } else {
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, initialContent, { encoding: 'utf8', flag: 'wx' });
  }

  const repo = await detectGitRepo(root, false);
  if (repo.isRepo) invalidateGitCache(repo.repoRoot);

  return { relPath: normRel, absPath, kind };
}

/**
 * Rename or move a file/directory within the workspace without clobbering existing targets.
 */
export async function renameEntry(
  rawRoot: string,
  oldRel: string,
  newRel: string,
): Promise<{ oldRel: string; newRel: string; absPath: string }> {
  const root = validateRootDir(rawRoot);
  const src = resolveInsideRoot(root, oldRel);
  if (!src.normRel) throw new Error('Cannot rename workspace root.');

  const targetSegments = validateRelativeSegments(newRel);
  const dst = resolveInsideRoot(root, targetSegments.join('/'));
  if (!dst.normRel) throw new Error('Invalid destination path.');
  if (src.absPath === dst.absPath) {
    return { oldRel: src.normRel, newRel: dst.normRel, absPath: dst.absPath };
  }
  if (dst.absPath.startsWith(`${src.absPath}${path.sep}`)) {
    throw new Error('Cannot move a directory into itself.');
  }

  await fs.lstat(src.absPath);
  try {
    await fs.lstat(dst.absPath);
    throw new Error(`Destination already exists: ${dst.normRel}`);
  } catch (err: unknown) {
    const e = err as { code?: string };
    if (e.code !== 'ENOENT') throw err;
  }

  await fs.mkdir(path.dirname(dst.absPath), { recursive: true });
  await fs.rename(src.absPath, dst.absPath);

  const repo = await detectGitRepo(root, false);
  if (repo.isRepo) invalidateGitCache(repo.repoRoot);

  return { oldRel: src.normRel, newRel: dst.normRel, absPath: dst.absPath };
}

/**
 * Duplicate a file or directory beside the original with a non-colliding suffix.
 */
export async function duplicateEntry(rawRoot: string, relPath: string): Promise<{ relPath: string; absPath: string }> {
  const root = validateRootDir(rawRoot);
  const src = resolveInsideRoot(root, relPath);
  if (!src.normRel) throw new Error('Cannot duplicate workspace root.');

  const st = await fs.lstat(src.absPath);
  const dir = path.dirname(src.absPath);
  const base = path.basename(src.absPath);
  const ext = st.isDirectory() ? '' : path.extname(base);
  const stem = ext ? base.slice(0, -ext.length) : base;

  let candidateName = `${stem} copy${ext}`;
  let idx = 2;
  while (true) {
    const candidateAbs = path.join(dir, candidateName);
    try {
      await fs.lstat(candidateAbs);
      candidateName = `${stem} copy ${idx++}${ext}`;
      if (idx > 999) throw new Error('Too many duplicate copies.');
    } catch (err: unknown) {
      const e = err as { code?: string };
      if (e.code === 'ENOENT') {
        await fs.cp(src.absPath, candidateAbs, { recursive: true, force: false, errorOnExist: true });
        const repo = await detectGitRepo(root, false);
        if (repo.isRepo) invalidateGitCache(repo.repoRoot);
        const newRel = toPosix(path.relative(root, candidateAbs));
        return { relPath: newRel, absPath: candidateAbs };
      }
      throw err;
    }
  }
}

/**
 * Delete a file, symlink, or directory safely. Refuses root/home deletions.
 */
export async function deleteEntry(
  rawRoot: string,
  relPath: string,
  recursive = false,
): Promise<{ deleted: boolean; relPath: string; requiresRecursive?: boolean; childCount?: number }> {
  const root = validateRootDir(rawRoot);
  const target = resolveInsideRoot(root, relPath);
  if (!target.normRel) throw new Error('Cannot delete workspace root.');

  const forbidden = new Set([path.parse(target.absPath).root, path.resolve(os.homedir())]);
  if (forbidden.has(target.absPath)) {
    throw new Error(`Refusing to delete protected directory: ${target.absPath}`);
  }

  const st = await fs.lstat(target.absPath);
  if (st.isSymbolicLink() || st.isFile()) {
    await fs.unlink(target.absPath);
  } else if (st.isDirectory()) {
    const children = await fs.readdir(target.absPath);
    if (children.length > 0 && !recursive) {
      return {
        deleted: false,
        relPath: target.normRel,
        requiresRecursive: true,
        childCount: children.length,
      };
    }
    await fs.rm(target.absPath, { recursive: true, force: false });
  } else {
    await fs.rm(target.absPath, { force: false });
  }

  const repo = await detectGitRepo(root, false);
  if (repo.isRepo) invalidateGitCache(repo.repoRoot);

  return { deleted: true, relPath: target.normRel };
}

function scoreFileMatch(relPath: string, queryLower: string): number {
  const lower = relPath.toLowerCase();
  const base = path.posix.basename(lower);
  if (base === queryLower) return 1000;
  if (base.startsWith(queryLower)) return 800 - base.length;
  const baseIdx = base.indexOf(queryLower);
  if (baseIdx >= 0) return 600 - baseIdx * 2 - base.length;
  const fullIdx = lower.indexOf(queryLower);
  if (fullIdx >= 0) return 400 - fullIdx;

  // Lightweight subsequence fuzzy match.
  let qi = 0;
  let score = 100;
  let consecutive = 0;
  for (let i = 0; i < lower.length && qi < queryLower.length; i++) {
    if (lower[i] === queryLower[qi]) {
      qi++;
      consecutive++;
      score += consecutive * 6;
    } else {
      consecutive = 0;
    }
  }
  return qi === queryLower.length ? score - lower.length * 0.2 : -1;
}

async function walkFilesBfs(
  root: string,
  repoRoot: string,
  includeIgnored: boolean,
  maxFiles: number,
): Promise<Array<{ relPath: string; ignored: boolean }>> {
  const out: Array<{ relPath: string; ignored: boolean }> = [];
  const queue: Array<{ absDir: string; relDir: string; parentIgnored: boolean }> = [
    { absDir: root, relDir: '', parentIgnored: false },
  ];

  while (queue.length > 0 && out.length < maxFiles) {
    const current = queue.shift()!;
    let dirents;
    try {
      dirents = await fs.readdir(current.absDir, { withFileTypes: true });
    } catch {
      continue;
    }
    const candidates = dirents
      .filter((d) => d.name !== '.git')
      .map((d) => {
        const rel = current.relDir ? `${current.relDir}/${d.name}` : d.name;
        return {
          name: d.name,
          rel,
          abs: path.join(current.absDir, d.name),
          isDir: d.isDirectory(),
          isSymlink: d.isSymbolicLink(),
        };
      });

    let ignoredSet = new Set<string>();
    if (repoRoot && !current.parentIgnored && candidates.length > 0) {
      ignoredSet = await checkIgnoredBatch(
        repoRoot,
        candidates.map((c) => ({ key: c.rel, absPath: c.abs, isDir: c.isDir })),
      );
    }

    for (const c of candidates) {
      const isIgnored = current.parentIgnored || ignoredSet.has(c.rel);
      if (isIgnored && !includeIgnored) continue;
      if (c.isDir && !c.isSymlink) {
        queue.push({ absDir: c.abs, relDir: c.rel, parentIgnored: isIgnored });
      } else {
        out.push({ relPath: c.rel, ignored: isIgnored });
        if (out.length >= maxFiles) break;
      }
    }
  }
  return out;
}

/**
 * Search files by fuzzy filename match or text content across the workspace.
 */
export async function searchWorkspace(
  rawRoot: string,
  query: string,
  opts: { mode?: 'files' | 'content'; includeIgnored?: boolean; caseSensitive?: boolean; limit?: number } = {},
): Promise<{
  mode: 'files' | 'content';
  query: string;
  fileMatches?: SearchFileMatch[];
  contentMatches?: SearchContentMatch[];
  truncated: boolean;
}> {
  const root = validateRootDir(rawRoot);
  const trimmed = query.trim();
  const mode = opts.mode ?? 'files';
  const includeIgnored = opts.includeIgnored ?? false;
  const caseSensitive = opts.caseSensitive ?? false;
  const limit = Math.min(200, Math.max(10, opts.limit ?? 80));

  if (!trimmed) {
    return { mode, query: '', fileMatches: [], contentMatches: [], truncated: false };
  }

  const { repo, snapshot } = await getGitStatus(root, false);

  if (mode === 'files') {
    let pool: Array<{ relPath: string; ignored: boolean }>;
    if (repo.isRepo && !includeIgnored) {
      const gitFiles = await listGitTrackedAndUntracked(repo.repoRoot, root);
      if (gitFiles !== null) {
        pool = gitFiles.map((relPath) => ({ relPath, ignored: false }));
      } else {
        pool = await walkFilesBfs(root, repo.repoRoot, false, MAX_SEARCH_WALK_FILES);
      }
    } else {
      pool = await walkFilesBfs(root, repo.isRepo ? repo.repoRoot : '', includeIgnored, MAX_SEARCH_WALK_FILES);
    }

    const qLower = trimmed.toLowerCase();
    const scored: Array<{ item: { relPath: string; ignored: boolean }; score: number }> = [];
    for (const item of pool) {
      const score = scoreFileMatch(item.relPath, qLower);
      if (score >= 0) scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || a.item.relPath.localeCompare(b.item.relPath));

    const truncated = scored.length > limit;
    const fileMatches: SearchFileMatch[] = scored.slice(0, limit).map(({ item }) => {
      const absPath = path.resolve(root, ...item.relPath.split('/'));
      const dir = path.posix.dirname(item.relPath);
      const repoRel = repo.isRepo ? repoRelativePosix(repo.repoRoot, absPath) : null;
      return {
        relPath: item.relPath,
        absPath,
        name: path.posix.basename(item.relPath),
        dir: dir === '.' ? '' : dir,
        ignored: item.ignored,
        gitStatus: repoRel ? snapshot?.files.get(repoRel) : undefined,
      };
    });

    return { mode: 'files', query: trimmed, fileMatches, truncated };
  }

  // Content search: fast git grep when available, otherwise bounded Node.js scan.
  if (repo.isRepo && !includeIgnored) {
    const grepMatches = await gitGrepSearch(repo.repoRoot, root, trimmed, caseSensitive, limit + 1);
    if (grepMatches !== null) {
      const truncated = grepMatches.length > limit;
      const contentMatches: SearchContentMatch[] = grepMatches.slice(0, limit).map((m) => ({
        relPath: m.relPath,
        absPath: path.resolve(root, ...m.relPath.split('/')),
        name: path.posix.basename(m.relPath),
        line: m.line,
        preview: m.preview,
        ignored: false,
      }));
      return { mode: 'content', query: trimmed, contentMatches, truncated };
    }
  }

  const files = await walkFilesBfs(root, repo.isRepo ? repo.repoRoot : '', includeIgnored, 3000);
  const needle = caseSensitive ? trimmed : trimmed.toLowerCase();
  const matches: SearchContentMatch[] = [];
  let truncated = false;

  for (const file of files) {
    if (matches.length >= limit) {
      truncated = true;
      break;
    }
    const absPath = path.resolve(root, ...file.relPath.split('/'));
    try {
      const st = await fs.stat(absPath);
      if (st.size > 512 * 1024) continue;
      const buf = await fs.readFile(absPath);
      if (isBinaryBuffer(buf)) continue;
      const lines = buf.toString('utf8').split('\n');
      let fileHits = 0;
      for (let i = 0; i < lines.length; i++) {
        const hay = caseSensitive ? lines[i] : lines[i].toLowerCase();
        if (hay.includes(needle)) {
          matches.push({
            relPath: file.relPath,
            absPath,
            name: path.posix.basename(file.relPath),
            line: i + 1,
            preview: lines[i].slice(0, 240),
            ignored: file.ignored,
          });
          fileHits++;
          if (matches.length >= limit || fileHits >= 15) break;
        }
      }
    } catch {
      // Skip unreadable files.
    }
  }

  return { mode: 'content', query: trimmed, contentMatches: matches, truncated };
}

// ---------------------------------------------------------------------------
// Local file & folder (.zip) download support (zero external dependencies)
// ---------------------------------------------------------------------------

const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(mtimeMs: number): { time: number; date: number } {
  const d = new Date(mtimeMs || Date.now());
  const year = Math.max(1980, Math.min(2107, d.getFullYear()));
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f);
  const date = (((year - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
  return { time, date };
}

interface ZipInputEntry {
  name: string;
  data: Buffer;
  mtimeMs: number;
  isDir?: boolean;
}

function buildZipBuffer(entries: ZipInputEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const raw = entry.data;
    const checksum = crc32(raw);
    const { time, date } = toDosTimeDate(entry.mtimeMs);

    let method = 0;
    let payload = raw;
    if (!entry.isDir && raw.length > 64) {
      const deflated = deflateRawSync(raw, { level: 6 });
      if (deflated.length < raw.length) {
        method = 8;
        payload = deflated;
      }
    }

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(entry.isDir ? 0x10 : 0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export interface DownloadPayload {
  filename: string;
  mimeType: string;
  data: Buffer;
  size: number;
  isArchive: boolean;
  fileCount: number;
}

/**
 * Prepare a workspace file (raw exact bytes) or directory (standard .zip archive) for local download.
 */
export async function prepareDownloadEntry(
  rawRoot: string,
  relPath: string,
  opts: { maxBytes?: number } = {},
): Promise<DownloadPayload> {
  const root = validateRootDir(rawRoot);
  const { absPath, normRel } = resolveInsideRoot(root, relPath);
  const maxBytes = Math.max(64 * 1024, opts.maxBytes ?? DEFAULT_DOWNLOAD_BYTES);

  const st = await fs.stat(absPath);
  const baseName = path.basename(absPath) || 'workspace';

  if (st.isFile()) {
    if (st.size > maxBytes) {
      throw new Error(
        `File exceeds download limit (${(st.size / (1024 * 1024)).toFixed(1)} MB > ${(maxBytes / (1024 * 1024)).toFixed(0)} MB).`,
      );
    }
    const data = await fs.readFile(absPath);
    const ext = path.extname(baseName).toLowerCase();
    const mimeType = DOWNLOAD_MIME_BY_EXT[ext] ?? 'application/octet-stream';
    return {
      filename: baseName,
      mimeType,
      data,
      size: data.length,
      isArchive: false,
      fileCount: 1,
    };
  }

  if (!st.isDirectory()) {
    throw new Error(`Unsupported entry type for download: ${normRel || baseName}`);
  }

  // Package directory recursively into a standard UTF-8 ZIP archive (skipping .git internals & symlink loops).
  const zipEntries: ZipInputEntry[] = [];
  let totalBytes = 0;
  let fileCount = 0;
  const rootPrefix = `${baseName}/`;

  const walk = async (dirAbs: string, relPrefix: string): Promise<void> => {
    const dirents = await fs.readdir(dirAbs, { withFileTypes: true });
    let hasAdded = false;
    for (const d of dirents) {
      if (d.name === '.git') continue;
      if (d.isSymbolicLink()) continue;
      const childAbs = path.join(dirAbs, d.name);
      const childZipPath = `${relPrefix}${d.name}`;
      if (d.isDirectory()) {
        hasAdded = true;
        await walk(childAbs, `${childZipPath}/`);
      } else if (d.isFile()) {
        fileCount++;
        if (fileCount > MAX_ZIP_FILES) {
          throw new Error(`Folder contains too many files to zip (limit: ${MAX_ZIP_FILES} files).`);
        }
        const fst = await fs.stat(childAbs);
        totalBytes += fst.size;
        if (totalBytes > maxBytes) {
          throw new Error(
            `Folder exceeds download size limit (${(maxBytes / (1024 * 1024)).toFixed(0)} MB uncompressed).`,
          );
        }
        const buf = await fs.readFile(childAbs);
        zipEntries.push({ name: childZipPath, data: buf, mtimeMs: fst.mtimeMs });
        hasAdded = true;
      }
    }
    if (!hasAdded) {
      zipEntries.push({ name: relPrefix, data: Buffer.alloc(0), mtimeMs: st.mtimeMs, isDir: true });
    }
  };

  await walk(absPath, rootPrefix);
  const zipBuf = buildZipBuffer(zipEntries);
  return {
    filename: `${baseName}.zip`,
    mimeType: 'application/zip',
    data: zipBuf,
    size: zipBuf.length,
    isArchive: true,
    fileCount,
  };
}

function sanitizeOutputFilename(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.includes('\0') || trimmed.includes('/') || trimmed.includes('\\') || trimmed === '.' || trimmed === '..') {
    throw new Error(`Invalid output filename: "${rawName}"`);
  }
  return trimmed;
}

async function resolveNonCollidingPath(destDir: string, filename: string, overwrite: boolean): Promise<{ absPath: string; finalName: string }> {
  const first = path.join(destDir, filename);
  if (overwrite) {
    return { absPath: first, finalName: filename };
  }
  try {
    await fs.lstat(first);
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === 'ENOENT') {
      return { absPath: first, finalName: filename };
    }
    throw err;
  }

  const ext = path.extname(filename);
  const stem = ext ? filename.slice(0, -ext.length) : filename;
  for (let i = 1; i <= 999; i++) {
    const candidateName = `${stem} (${i})${ext}`;
    const candidatePath = path.join(destDir, candidateName);
    try {
      await fs.lstat(candidatePath);
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === 'ENOENT') {
        return { absPath: candidatePath, finalName: candidateName };
      }
      throw err;
    }
  }
  throw new Error('Too many conflicting filenames in destination directory.');
}

/**
 * Save a workspace file (exact bytes or live draft) or zipped folder directly to a user-chosen local directory.
 */
export async function saveDownloadToPath(
  rawRoot: string,
  relPath: string,
  rawDestDir: string,
  opts: { filename?: string; inlineContent?: string; overwrite?: boolean; maxBytes?: number } = {},
): Promise<{ savedPath: string; filename: string; size: number; isArchive: boolean; fileCount: number }> {
  if (!rawDestDir || rawDestDir.includes('\0')) {
    throw new Error('Destination directory is required.');
  }
  const destDir = path.resolve(rawDestDir.trim().replace(/^~(?=\/|$)/, os.homedir()));
  if (destDir === path.parse(destDir).root) {
    throw new Error(`Refusing to save directly into filesystem root: ${destDir}`);
  }
  const destStat = await fs.stat(destDir).catch(() => null);
  if (!destStat || !destStat.isDirectory()) {
    throw new Error(`Destination directory not found: ${destDir}`);
  }

  let data: Buffer;
  let defaultName: string;
  let isArchive = false;
  let fileCount = 1;

  if (typeof opts.inlineContent === 'string') {
    const root = validateRootDir(rawRoot);
    const { absPath } = resolveInsideRoot(root, relPath);
    data = Buffer.from(opts.inlineContent, 'utf8');
    defaultName = path.basename(absPath) || 'download.txt';
  } else {
    const dl = await prepareDownloadEntry(rawRoot, relPath, { maxBytes: opts.maxBytes });
    data = dl.data;
    defaultName = dl.filename;
    isArchive = dl.isArchive;
    fileCount = dl.fileCount;
  }

  const desiredName = sanitizeOutputFilename(opts.filename?.trim() || defaultName);
  const { absPath: targetPath, finalName } = await resolveNonCollidingPath(destDir, desiredName, Boolean(opts.overwrite));

  const tmpPath = path.join(destDir, `.filetree-dl-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
  try {
    await fs.writeFile(tmpPath, data);
    await fs.rename(tmpPath, targetPath);
  } catch {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
    await fs.writeFile(targetPath, data);
  }

  return {
    savedPath: targetPath,
    filename: finalName,
    size: data.length,
    isArchive,
    fileCount,
  };
}

/**
 * List immediate subdirectories of a filesystem path for the download destination picker.
 */
export async function listSubfolders(
  rawDir: string,
  showHidden = false,
): Promise<{ dir: string; parent: string | null; folders: Array<{ name: string; path: string }> }> {
  const expanded = (rawDir?.trim() || os.homedir()).replace(/^~(?=\/|$)/, os.homedir());
  const dir = path.resolve(expanded);
  const st = await fs.stat(dir);
  if (!st.isDirectory()) {
    throw new Error(`Not a directory: ${dir}`);
  }
  const dirents = await fs.readdir(dir, { withFileTypes: true });
  const folders: Array<{ name: string; path: string }> = [];
  for (const d of dirents) {
    if (!showHidden && d.name.startsWith('.')) continue;
    const childPath = path.join(dir, d.name);
    if (d.isDirectory()) {
      folders.push({ name: d.name, path: childPath });
    } else if (d.isSymbolicLink()) {
      try {
        const targetStat = await fs.stat(childPath);
        if (targetStat.isDirectory()) folders.push({ name: d.name, path: childPath });
      } catch {
        // Ignore broken symlink.
      }
    }
  }
  folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  const parsedRoot = path.parse(dir).root;
  const parent = dir === parsedRoot ? null : path.dirname(dir);
  return { dir, parent, folders: folders.slice(0, 300) };
}
