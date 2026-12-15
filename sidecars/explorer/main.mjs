// server/src/sidecar.ts
import fs4 from "node:fs";
import os3 from "node:os";
import path4 from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { Response, SidecarApp } from "sidecar_sdk";

// server/src/fs_ops.ts
import fs2 from "node:fs/promises";
import os from "node:os";
import path2 from "node:path";
import { deflateRawSync } from "node:zlib";

// server/src/git.ts
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
var GIT_TIMEOUT_MS = 8e3;
var STATUS_CACHE_TTL_MS = 8e3;
var REPO_CACHE_TTL_MS = 2e4;
var MAX_GIT_BUFFER = 8 * 1024 * 1024;
var MAX_REPO_CACHE = 128;
var MAX_STATUS_CACHE = 32;
var repoCache = /* @__PURE__ */ new Map();
var statusCache = /* @__PURE__ */ new Map();
function setBounded(map, key, value, limit) {
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) {
    const oldest = map.keys().next().value;
    if (oldest !== void 0) map.delete(oldest);
  }
}
function canonicalPath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}
function repoRelativePosix(repoRoot, targetPath) {
  const direct = path.relative(repoRoot, targetPath);
  if (direct && !direct.startsWith("..") && !path.isAbsolute(direct)) {
    return toPosix(direct);
  }
  const canonParent = canonicalPath(path.dirname(targetPath));
  const canonTarget = path.join(canonParent, path.basename(targetPath));
  const canonRel = path.relative(repoRoot, canonTarget);
  if (canonRel && !canonRel.startsWith("..") && !path.isAbsolute(canonRel)) {
    return toPosix(canonRel);
  }
  return null;
}
var STATUS_PRIORITY = {
  conflict: 6,
  modified: 5,
  deleted: 4,
  renamed: 3,
  added: 2,
  copied: 2,
  untracked: 1
};
function toPosix(p) {
  return p.split(path.sep).join("/");
}
async function runGit(cwd, args, timeoutMs = GIT_TIMEOUT_MS) {
  try {
    const { stdout, stderr } = await execFileAsync("git", args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: MAX_GIT_BUFFER,
      windowsHide: true,
      env: { ...process.env, LC_ALL: "C", GIT_OPTIONAL_LOCKS: "0" }
    });
    return { stdout, stderr, code: 0 };
  } catch (err) {
    const e = err;
    const code = typeof e.code === "number" ? e.code : 128;
    return { stdout: e.stdout ?? "", stderr: e.stderr ?? "", code };
  }
}
function runGitWithStdin(cwd, args, input, timeoutMs = GIT_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const child = spawn("git", args, {
      cwd,
      windowsHide: true,
      env: { ...process.env, LC_ALL: "C", GIT_OPTIONAL_LOCKS: "0" },
      stdio: ["pipe", "pipe", "ignore"]
    });
    const chunks = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill("SIGKILL");
        resolve({ stdout: "", code: 124 });
      }
    }, timeoutMs);
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.on("error", () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: "", code: 128 });
      }
    });
    child.on("close", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: Buffer.concat(chunks).toString("utf8"), code: code ?? 128 });
      }
    });
    child.stdin.on("error", () => {
    });
    child.stdin.end(input, "utf8");
  });
}
function invalidateGitCache(repoRoot) {
  if (repoRoot) {
    statusCache.delete(path.resolve(repoRoot));
  } else {
    statusCache.clear();
    repoCache.clear();
  }
}
async function detectGitRepo(dirPath, forceRefresh = false) {
  const key = path.resolve(dirPath);
  const now = Date.now();
  if (!forceRefresh) {
    const cached = repoCache.get(key);
    if (cached && now - cached.fetchedAt < REPO_CACHE_TTL_MS) {
      return cached.value;
    }
  }
  const revRes = await runGit(key, ["rev-parse", "--show-toplevel", "--abbrev-ref", "HEAD"]);
  const lines = revRes.stdout.trim().split(/\r?\n/).filter(Boolean);
  if (revRes.code !== 0 || lines.length === 0) {
    const topOnly = await runGit(key, ["rev-parse", "--show-toplevel"]);
    if (topOnly.code !== 0 || !topOnly.stdout.trim()) {
      const value3 = { isRepo: false, repoRoot: "", branch: "", isDetached: false };
      setBounded(repoCache, key, { fetchedAt: now, value: value3 }, MAX_REPO_CACHE);
      return value3;
    }
    const repoRoot2 = canonicalPath(topOnly.stdout.trim());
    const sym = await runGit(repoRoot2, ["symbolic-ref", "--short", "HEAD"]);
    const value2 = {
      isRepo: true,
      repoRoot: repoRoot2,
      branch: sym.code === 0 && sym.stdout.trim() ? sym.stdout.trim() : "HEAD (unborn)",
      isDetached: false
    };
    setBounded(repoCache, key, { fetchedAt: now, value: value2 }, MAX_REPO_CACHE);
    return value2;
  }
  const repoRoot = canonicalPath(lines[0]);
  let branch = lines[1] || "";
  let isDetached = false;
  if (!branch || branch === "HEAD") {
    const shaRes = await runGit(repoRoot, ["rev-parse", "--short", "HEAD"]);
    if (shaRes.code === 0 && shaRes.stdout.trim()) {
      branch = shaRes.stdout.trim();
      isDetached = true;
    } else {
      branch = "HEAD";
    }
  }
  const value = { isRepo: true, repoRoot, branch, isDetached };
  setBounded(repoCache, key, { fetchedAt: now, value }, MAX_REPO_CACHE);
  return value;
}
function classifyPorcelain(x, y) {
  const pair = `${x}${y}`;
  if (x === "?" && y === "?") {
    return { code: "?", kind: "untracked", staged: false, unstaged: true };
  }
  if (x === "U" || y === "U" || x === "A" && y === "A" || x === "D" && y === "D") {
    return { code: "U", kind: "conflict", staged: false, unstaged: true };
  }
  const staged = x !== " " && x !== "?";
  const unstaged = y !== " " && y !== "?";
  if (y === "M" || x === "M") {
    return { code: staged && unstaged ? "MM" : "M", kind: "modified", staged, unstaged };
  }
  if (x === "A" || y === "A") {
    return { code: "A", kind: "added", staged, unstaged };
  }
  if (x === "D" || y === "D") {
    return { code: "D", kind: "deleted", staged, unstaged };
  }
  if (x === "R" || y === "R") {
    return { code: "R", kind: "renamed", staged, unstaged };
  }
  if (x === "C" || y === "C") {
    return { code: "C", kind: "copied", staged, unstaged };
  }
  return { code: pair.trim() || "M", kind: "modified", staged, unstaged };
}
function promoteDirStatus(dirs, relPath, kind) {
  const parts = relPath.split("/");
  for (let i = 1; i < parts.length; i++) {
    const ancestor = parts.slice(0, i).join("/");
    const prev = dirs.get(ancestor);
    if (!prev || STATUS_PRIORITY[kind] > STATUS_PRIORITY[prev]) {
      dirs.set(ancestor, kind);
    }
  }
}
async function getGitStatus(dirPath, forceRefresh = false) {
  const repo = await detectGitRepo(dirPath, forceRefresh);
  if (!repo.isRepo) {
    return { repo, snapshot: null };
  }
  const now = Date.now();
  if (!forceRefresh) {
    const cached = statusCache.get(repo.repoRoot);
    if (cached && now - cached.fetchedAt < STATUS_CACHE_TTL_MS) {
      return { repo, snapshot: cached };
    }
  }
  const res = await runGit(repo.repoRoot, ["status", "--porcelain=v1", "-z", "--untracked-files=normal"]);
  const files = /* @__PURE__ */ new Map();
  const dirs = /* @__PURE__ */ new Map();
  let changedCount = 0;
  let stagedCount = 0;
  let untrackedCount = 0;
  let conflictCount = 0;
  if (res.code === 0 && res.stdout) {
    const tokens = res.stdout.split("\0");
    let i = 0;
    while (i < tokens.length) {
      const token = tokens[i++];
      if (token.length < 4) continue;
      const x = token[0];
      const y = token[1];
      const rawPath = token.slice(3);
      if (x === "R" || x === "C" || y === "R" || y === "C") {
        i++;
      }
      if (x === "!" && y === "!") continue;
      const isDirMarker = rawPath.endsWith("/");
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
      if (badge.kind === "untracked") untrackedCount++;
      if (badge.kind === "conflict") conflictCount++;
    }
  }
  const snapshot = {
    fetchedAt: now,
    repoRoot: repo.repoRoot,
    branch: repo.branch,
    isDetached: repo.isDetached,
    files,
    dirs,
    changedCount,
    stagedCount,
    untrackedCount,
    conflictCount
  };
  setBounded(statusCache, repo.repoRoot, snapshot, MAX_STATUS_CACHE);
  return { repo, snapshot };
}
function buildGitSummary(repo, snapshot) {
  if (!repo.isRepo || !snapshot) {
    return {
      isRepo: false,
      repoRoot: "",
      branch: "",
      isDetached: false,
      changedCount: 0,
      stagedCount: 0,
      untrackedCount: 0,
      conflictCount: 0
    };
  }
  return {
    isRepo: true,
    repoRoot: repo.repoRoot,
    branch: repo.branch,
    isDetached: repo.isDetached,
    changedCount: snapshot.changedCount,
    stagedCount: snapshot.stagedCount,
    untrackedCount: snapshot.untrackedCount,
    conflictCount: snapshot.conflictCount
  };
}
async function checkIgnoredBatch(repoRoot, candidates) {
  const ignored = /* @__PURE__ */ new Set();
  if (!repoRoot || candidates.length === 0) return ignored;
  const queryToKey = /* @__PURE__ */ new Map();
  const inputs = [];
  for (const item of candidates) {
    const posix = repoRelativePosix(repoRoot, item.absPath);
    if (!posix) continue;
    if (posix === ".git" || posix.startsWith(".git/")) continue;
    const query = item.isDir ? `${posix}/` : posix;
    queryToKey.set(query, item.key);
    inputs.push(query);
  }
  if (inputs.length === 0) return ignored;
  const stdinPayload = inputs.join("\0") + "\0";
  const res = await runGitWithStdin(repoRoot, ["check-ignore", "--stdin", "-z"], stdinPayload);
  if (res.code !== 0 || !res.stdout) return ignored;
  for (const match of res.stdout.split("\0")) {
    if (!match) continue;
    const key = queryToKey.get(match) ?? queryToKey.get(match.replace(/\/$/, ""));
    if (key) ignored.add(key);
  }
  return ignored;
}
async function explainGitIgnore(repoRoot, absPath, isDir) {
  if (!repoRoot) return void 0;
  const posix = repoRelativePosix(repoRoot, absPath);
  if (!posix || posix === ".git" || posix.startsWith(".git/")) return void 0;
  const query = isDir ? `${posix}/` : posix;
  const res = await runGitWithStdin(repoRoot, ["check-ignore", "-v", "-z", "--stdin"], `${query}\0`);
  if (res.code !== 0 || !res.stdout) return void 0;
  const parts = res.stdout.split("\0");
  if (parts.length < 4) return void 0;
  const source = parts[0] || "";
  const line = Number.parseInt(parts[1] || "0", 10) || 0;
  const pattern = parts[2] || "";
  if (!pattern || pattern.startsWith("!")) return void 0;
  return { ignored: true, source, line, pattern };
}
function listChangedFilesUnderRoot(workspaceRoot, snapshot) {
  if (!snapshot) return [];
  const rootCanonical = canonicalPath(workspaceRoot);
  const items = [];
  for (const [repoRel, status] of snapshot.files.entries()) {
    const absPath = path.resolve(snapshot.repoRoot, ...repoRel.split("/"));
    const relFromWs = path.relative(rootCanonical, absPath);
    if (relFromWs.startsWith("..") || path.isAbsolute(relFromWs) || !relFromWs) continue;
    const relPosix = toPosix(relFromWs);
    const dir = path.posix.dirname(relPosix);
    items.push({
      relPath: relPosix,
      absPath,
      name: path.posix.basename(relPosix),
      dir: dir === "." ? "" : dir,
      status
    });
  }
  items.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return items;
}
async function getGitDiff(repoRoot, absPath) {
  const MAX_DIFF_CHARS = 2e5;
  const posix = repoRelativePosix(repoRoot, absPath);
  if (!posix) {
    return { hasDiff: false, diff: "", truncated: false };
  }
  const [unstaged, staged] = await Promise.all([
    runGit(repoRoot, ["diff", "--no-color", "--", posix]),
    runGit(repoRoot, ["diff", "--cached", "--no-color", "--", posix])
  ]);
  const sections = [];
  if (staged.code === 0 && staged.stdout.trim()) {
    sections.push(unstaged.stdout.trim() ? "# Staged changes\n" + staged.stdout.trimEnd() : staged.stdout.trimEnd());
  }
  if (unstaged.code === 0 && unstaged.stdout.trim()) {
    sections.push(staged.stdout.trim() ? "# Unstaged changes\n" + unstaged.stdout.trimEnd() : unstaged.stdout.trimEnd());
  }
  if (sections.length === 0) {
    return { hasDiff: false, diff: "", truncated: false };
  }
  const joined = sections.join("\n\n");
  if (joined.length > MAX_DIFF_CHARS) {
    return { hasDiff: true, diff: joined.slice(0, MAX_DIFF_CHARS), truncated: true };
  }
  return { hasDiff: true, diff: joined, truncated: false };
}
async function listGitTrackedAndUntracked(repoRoot, workspaceRoot) {
  const relSub = path.relative(repoRoot, canonicalPath(workspaceRoot));
  if (relSub.startsWith("..") || path.isAbsolute(relSub)) return null;
  const args = ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
  if (relSub) args.push("--", toPosix(relSub));
  const res = await runGit(repoRoot, args, 1e4);
  if (res.code !== 0) return null;
  const prefix = relSub ? `${toPosix(relSub)}/` : "";
  const out = [];
  for (const item of res.stdout.split("\0")) {
    if (!item) continue;
    if (prefix) {
      if (item.startsWith(prefix)) out.push(item.slice(prefix.length));
    } else {
      out.push(item);
    }
  }
  return out;
}
async function gitGrepSearch(repoRoot, workspaceRoot, query, caseSensitive, limit) {
  const relSub = path.relative(repoRoot, canonicalPath(workspaceRoot));
  if (relSub.startsWith("..") || path.isAbsolute(relSub)) return null;
  const args = ["grep", "-n", "-I", "--no-color", "-F", "-z", "--max-count", "20"];
  if (!caseSensitive) args.push("-i");
  args.push("-e", query, "--");
  if (relSub) args.push(toPosix(relSub));
  const res = await runGit(repoRoot, args, 1e4);
  if (res.code === 1) return [];
  if (res.code !== 0) return null;
  const prefix = relSub ? `${toPosix(relSub)}/` : "";
  const matches = [];
  for (const rawLine of res.stdout.split("\n")) {
    if (!rawLine) continue;
    const firstNul = rawLine.indexOf("\0");
    if (firstNul <= 0) continue;
    const secondNul = rawLine.indexOf("\0", firstNul + 1);
    if (secondNul <= firstNul) continue;
    const repoPath = rawLine.slice(0, firstNul);
    const lineNum = Number.parseInt(rawLine.slice(firstNul + 1, secondNul), 10);
    if (!Number.isFinite(lineNum)) continue;
    const preview = rawLine.slice(secondNul + 1).slice(0, 240);
    const relPath = prefix ? repoPath.startsWith(prefix) ? repoPath.slice(prefix.length) : repoPath : repoPath;
    matches.push({ relPath, line: lineNum, preview });
    if (matches.length >= limit) break;
  }
  return matches;
}

// server/src/fs_ops.ts
var DEFAULT_DIR_LIMIT = 600;
var MAX_DIR_LIMIT = 2e3;
var DEFAULT_READ_BYTES = 512 * 1024;
var MAX_READ_BYTES = 2 * 1024 * 1024;
var MAX_IMAGE_BYTES = 4 * 1024 * 1024;
var DEFAULT_DOWNLOAD_BYTES = 50 * 1024 * 1024;
var MAX_ZIP_FILES = 2e3;
var MAX_SEARCH_WALK_FILES = 15e3;
var STAT_CONCURRENCY = 48;
var DOWNLOAD_MIME_BY_EXT = {
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".ts": "text/plain; charset=utf-8",
  ".py": "text/x-python; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".yaml": "text/yaml; charset=utf-8",
  ".yml": "text/yaml; charset=utf-8",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".gz": "application/gzip",
  ".tar": "application/x-tar",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".bmp": "image/bmp"
};
var IMAGE_MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".bmp": "image/bmp"
};
function toPosix2(p) {
  return p.split(path2.sep).join("/");
}
function validateRootDir(rawRoot) {
  if (!rawRoot || rawRoot.includes("\0")) {
    throw new Error("Invalid workspace root path.");
  }
  const expanded = rawRoot.trim().replace(/^~(?=\/|$)/, os.homedir());
  return path2.resolve(expanded);
}
function resolveInsideRoot(root, relPath) {
  if (relPath.includes("\0")) {
    throw new Error("Path contains invalid NUL character.");
  }
  const clean = relPath.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
  const rootResolved = path2.resolve(root);
  if (!clean || clean === ".") {
    return { absPath: rootResolved, normRel: "" };
  }
  const absPath = path2.resolve(rootResolved, ...clean.split("/"));
  const backRel = path2.relative(rootResolved, absPath);
  if (backRel.startsWith("..") || path2.isAbsolute(backRel)) {
    throw new Error(`Path escapes workspace root: ${relPath}`);
  }
  return { absPath, normRel: toPosix2(backRel) };
}
function validateRelativeSegments(inputPath) {
  if (!inputPath || inputPath.includes("\0")) {
    throw new Error("Name cannot be empty or contain NUL characters.");
  }
  const normalized = inputPath.replace(/\\/g, "/").trim().replace(/^\/+/, "").replace(/\/+$/, "");
  if (!normalized) {
    throw new Error("Name cannot be empty.");
  }
  const segments = normalized.split("/");
  for (const seg of segments) {
    if (!seg || seg === "." || seg === "..") {
      throw new Error(`Invalid path segment: "${seg}"`);
    }
  }
  return segments;
}
async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const workerCount = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < items.length) {
        const idx = nextIdx++;
        results[idx] = await fn(items[idx]);
      }
    })
  );
  return results;
}
function isBinaryBuffer(buf) {
  const checkLen = Math.min(buf.length, 8192);
  let suspicious = 0;
  for (let i = 0; i < checkLen; i++) {
    const byte = buf[i];
    if (byte === 0) return true;
    if (byte < 7 || byte > 14 && byte < 32 && byte !== 27) {
      suspicious++;
    }
  }
  return checkLen > 0 && suspicious / checkLen > 0.15;
}
async function listDirectory(rawRoot, relPath = "", opts = {}) {
  const root = validateRootDir(rawRoot);
  const { absPath, normRel } = resolveInsideRoot(root, relPath);
  const st = await fs2.stat(absPath);
  if (!st.isDirectory()) {
    throw new Error(`Not a directory: ${absPath}`);
  }
  const showHidden = opts.showHidden ?? true;
  const showGitDir = opts.showGitDir ?? false;
  const ignoreMode = opts.ignoreMode ?? "dim";
  const sortBy = opts.sortBy ?? "name";
  const sortDir = opts.sortDir ?? "asc";
  const foldersFirst = opts.foldersFirst ?? true;
  const limit = Math.min(MAX_DIR_LIMIT, Math.max(50, opts.limit ?? DEFAULT_DIR_LIMIT));
  const [dirents, gitRes] = await Promise.all([
    fs2.readdir(absPath, { withFileTypes: true }),
    getGitStatus(root, opts.forceGitRefresh ?? false)
  ]);
  const { repo, snapshot } = gitRes;
  const filteredDirents = dirents.filter((d) => {
    if (d.name === ".git" && !showGitDir) return false;
    if (!showHidden && d.name.startsWith(".")) return false;
    return true;
  });
  const canPreSlice = sortBy === "name" && ignoreMode !== "hide" && filteredDirents.length > limit * 2;
  let workingDirents = filteredDirents;
  if (canPreSlice) {
    const dirMul2 = sortDir === "desc" ? -1 : 1;
    workingDirents = [...filteredDirents].sort((a, b) => {
      if (foldersFirst) {
        const aDir = a.isDirectory() ? 0 : 1;
        const bDir = b.isDirectory() ? 0 : 1;
        if (aDir !== bDir) return aDir - bDir;
      }
      return dirMul2 * a.name.localeCompare(b.name, void 0, { numeric: true, sensitivity: "base" });
    });
  }
  const sliceForStat = canPreSlice ? workingDirents.slice(0, limit) : workingDirents;
  const rawEntries = await mapWithConcurrency(sliceForStat, STAT_CONCURRENCY, async (d) => {
    const entryAbs = path2.join(absPath, d.name);
    const entryRel = normRel ? `${normRel}/${d.name}` : d.name;
    let kind = d.isDirectory() ? "dir" : d.isSymbolicLink() ? "symlink" : "file";
    let linkTarget;
    let linkTargetKind;
    let size = 0;
    let mtimeMs = 0;
    try {
      const lst = await fs2.lstat(entryAbs);
      size = lst.size;
      mtimeMs = lst.mtimeMs;
      if (lst.isSymbolicLink()) {
        kind = "symlink";
        try {
          linkTarget = await fs2.readlink(entryAbs);
        } catch {
        }
        try {
          const targetStat = await fs2.stat(entryAbs);
          linkTargetKind = targetStat.isDirectory() ? "dir" : "file";
          if (targetStat.isFile()) size = targetStat.size;
        } catch {
          linkTargetKind = "broken";
        }
      } else if (lst.isDirectory()) {
        kind = "dir";
      } else {
        kind = "file";
      }
    } catch {
    }
    const ext = kind === "dir" ? "" : path2.extname(d.name).toLowerCase();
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
      hidden: d.name.startsWith("."),
      ignored: false
    };
  });
  if (repo.isRepo && rawEntries.length > 0) {
    const ignoredSet = await checkIgnoredBatch(
      repo.repoRoot,
      rawEntries.map((e) => ({
        key: e.relPath,
        absPath: e.absPath,
        isDir: e.kind === "dir" || e.linkTargetKind === "dir"
      }))
    );
    for (const entry of rawEntries) {
      entry.ignored = ignoredSet.has(entry.relPath);
      if (snapshot) {
        const repoRel = repoRelativePosix(repo.repoRoot, entry.absPath);
        if (repoRel) {
          const direct = snapshot.files.get(repoRel);
          if (direct) entry.gitStatus = direct;
          if (entry.kind === "dir" || entry.linkTargetKind === "dir") {
            const dirKind = snapshot.dirs.get(repoRel);
            if (dirKind) entry.gitDirStatus = dirKind;
          }
        }
      }
    }
  }
  let visible = ignoreMode === "hide" ? rawEntries.filter((e) => !e.ignored) : rawEntries;
  const dirMul = sortDir === "desc" ? -1 : 1;
  visible.sort((a, b) => {
    if (foldersFirst) {
      const aIsDir = a.kind === "dir" || a.linkTargetKind === "dir" ? 0 : 1;
      const bIsDir = b.kind === "dir" || b.linkTargetKind === "dir" ? 0 : 1;
      if (aIsDir !== bIsDir) return aIsDir - bIsDir;
    }
    if (sortBy === "mtime") {
      if (a.mtimeMs !== b.mtimeMs) return dirMul * (a.mtimeMs - b.mtimeMs);
    } else if (sortBy === "size") {
      if (a.size !== b.size) return dirMul * (a.size - b.size);
    }
    return dirMul * a.name.localeCompare(b.name, void 0, { numeric: true, sensitivity: "base" });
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
    git: buildGitSummary(repo, snapshot)
  };
}
async function readFileEntry(rawRoot, relPath, opts = {}) {
  const root = validateRootDir(rawRoot);
  const { absPath, normRel } = resolveInsideRoot(root, relPath);
  if (!normRel) throw new Error("Cannot read a directory as a file.");
  const st = await fs2.stat(absPath);
  if (!st.isFile()) {
    throw new Error(`Path is not a regular file: ${normRel}`);
  }
  const name = path2.basename(absPath);
  const ext = path2.extname(name).toLowerCase();
  const maxBytes = Math.min(MAX_READ_BYTES, Math.max(4096, opts.maxBytes ?? DEFAULT_READ_BYTES));
  const imageMime = IMAGE_MIME_BY_EXT[ext];
  const isSmallImage = Boolean(imageMime && st.size <= MAX_IMAGE_BYTES);
  const toRead = Math.min(st.size, maxBytes);
  const [readonly, gitMeta, buf] = await Promise.all([
    fs2.access(absPath, fs2.constants.W_OK).then(() => false, () => true),
    (async () => {
      const { repo, snapshot } = await getGitStatus(root, false);
      if (!repo.isRepo) return { gitStatus: void 0, ignored: false, ignoreRule: void 0 };
      const repoRel = repoRelativePosix(repo.repoRoot, absPath);
      if (!repoRel) return { gitStatus: void 0, ignored: false, ignoreRule: void 0 };
      const gitStatus2 = snapshot?.files.get(repoRel);
      if (gitStatus2 && gitStatus2.kind !== "untracked") {
        return { gitStatus: gitStatus2, ignored: false, ignoreRule: void 0 };
      }
      const ignoreRule2 = await explainGitIgnore(repo.repoRoot, absPath, false);
      return { gitStatus: gitStatus2, ignored: Boolean(ignoreRule2?.ignored), ignoreRule: ignoreRule2 };
    })(),
    isSmallImage ? fs2.readFile(absPath) : (async () => {
      const handle = await fs2.open(absPath, "r");
      try {
        const b = Buffer.alloc(toRead);
        const { bytesRead } = await handle.read(b, 0, toRead, 0);
        return b.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
    })()
  ]);
  const { gitStatus, ignored, ignoreRule } = gitMeta;
  if (isSmallImage && imageMime) {
    if (ext === ".svg") {
      const svgText = buf.toString("utf8");
      return {
        root,
        relPath: normRel,
        absPath,
        name,
        ext,
        size: st.size,
        mtimeMs: st.mtimeMs,
        readonly,
        fileKind: "image",
        mimeType: imageMime,
        dataUri: `data:${imageMime};base64,${buf.toString("base64")}`,
        content: svgText,
        lineCount: svgText.split("\n").length,
        gitStatus,
        ignored,
        ignoreRule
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
      fileKind: "image",
      mimeType: imageMime,
      dataUri: `data:${imageMime};base64,${buf.toString("base64")}`,
      gitStatus,
      ignored,
      ignoreRule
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
      fileKind: "binary",
      gitStatus,
      ignored,
      ignoreRule
    };
  }
  const content = buf.toString("utf8");
  const eol = content.includes("\r\n") ? "CRLF" : "LF";
  const lineCount = content.length === 0 ? 0 : content.split("\n").length;
  return {
    root,
    relPath: normRel,
    absPath,
    name,
    ext,
    size: st.size,
    mtimeMs: st.mtimeMs,
    readonly,
    fileKind: "text",
    content,
    lineCount,
    truncated: st.size > toRead,
    loadedBytes: toRead,
    eol,
    gitStatus,
    ignored,
    ignoreRule
  };
}
async function writeFileEntry(rawRoot, relPath, content, opts = {}) {
  const root = validateRootDir(rawRoot);
  const { absPath, normRel } = resolveInsideRoot(root, relPath);
  if (!normRel) throw new Error("Cannot write to workspace root as a file.");
  const st = await fs2.stat(absPath);
  if (!st.isFile()) {
    throw new Error(`Not a regular file: ${normRel}`);
  }
  if (!opts.force && typeof opts.expectedMtimeMs === "number" && Math.abs(st.mtimeMs - opts.expectedMtimeMs) > 20) {
    const err = new Error("File was modified on disk since it was opened. Reload or force save.");
    err.code = "ECONFLICT";
    throw err;
  }
  const lst = await fs2.lstat(absPath);
  if (lst.isSymbolicLink()) {
    await fs2.writeFile(absPath, content, "utf8");
  } else {
    const parentDir = path2.dirname(absPath);
    const tmpPath = path2.join(parentDir, `.filetree-tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
    try {
      await fs2.writeFile(tmpPath, content, { encoding: "utf8", mode: st.mode & 511 });
      await fs2.rename(tmpPath, absPath);
    } catch {
      await fs2.rm(tmpPath, { force: true }).catch(() => {
      });
      await fs2.writeFile(absPath, content, "utf8");
    }
  }
  const newStat = await fs2.stat(absPath);
  const repo = await detectGitRepo(root, false);
  if (repo.isRepo) invalidateGitCache(repo.repoRoot);
  const { snapshot } = await getGitStatus(root, true);
  let gitStatus = void 0;
  if (repo.isRepo && snapshot) {
    const repoRel = repoRelativePosix(repo.repoRoot, absPath);
    if (repoRel) gitStatus = snapshot.files.get(repoRel);
  }
  return {
    relPath: normRel,
    absPath,
    size: newStat.size,
    mtimeMs: newStat.mtimeMs,
    lineCount: content.length === 0 ? 0 : content.split("\n").length,
    gitStatus
  };
}
async function createEntry(rawRoot, parentRel, name, kind, initialContent = "") {
  const root = validateRootDir(rawRoot);
  const segments = validateRelativeSegments(name);
  const joinedRel = parentRel ? `${parentRel}/${segments.join("/")}` : segments.join("/");
  const { absPath, normRel } = resolveInsideRoot(root, joinedRel);
  try {
    await fs2.lstat(absPath);
    throw new Error(`Already exists: ${normRel}`);
  } catch (err) {
    const e = err;
    if (e.code !== "ENOENT") throw err;
  }
  if (kind === "dir") {
    await fs2.mkdir(absPath, { recursive: true });
  } else {
    await fs2.mkdir(path2.dirname(absPath), { recursive: true });
    await fs2.writeFile(absPath, initialContent, { encoding: "utf8", flag: "wx" });
  }
  const repo = await detectGitRepo(root, false);
  if (repo.isRepo) invalidateGitCache(repo.repoRoot);
  return { relPath: normRel, absPath, kind };
}
async function renameEntry(rawRoot, oldRel, newRel) {
  const root = validateRootDir(rawRoot);
  const src = resolveInsideRoot(root, oldRel);
  if (!src.normRel) throw new Error("Cannot rename workspace root.");
  const targetSegments = validateRelativeSegments(newRel);
  const dst = resolveInsideRoot(root, targetSegments.join("/"));
  if (!dst.normRel) throw new Error("Invalid destination path.");
  if (src.absPath === dst.absPath) {
    return { oldRel: src.normRel, newRel: dst.normRel, absPath: dst.absPath };
  }
  if (dst.absPath.startsWith(`${src.absPath}${path2.sep}`)) {
    throw new Error("Cannot move a directory into itself.");
  }
  await fs2.lstat(src.absPath);
  try {
    await fs2.lstat(dst.absPath);
    throw new Error(`Destination already exists: ${dst.normRel}`);
  } catch (err) {
    const e = err;
    if (e.code !== "ENOENT") throw err;
  }
  await fs2.mkdir(path2.dirname(dst.absPath), { recursive: true });
  await fs2.rename(src.absPath, dst.absPath);
  const repo = await detectGitRepo(root, false);
  if (repo.isRepo) invalidateGitCache(repo.repoRoot);
  return { oldRel: src.normRel, newRel: dst.normRel, absPath: dst.absPath };
}
async function duplicateEntry(rawRoot, relPath) {
  const root = validateRootDir(rawRoot);
  const src = resolveInsideRoot(root, relPath);
  if (!src.normRel) throw new Error("Cannot duplicate workspace root.");
  const st = await fs2.lstat(src.absPath);
  const dir = path2.dirname(src.absPath);
  const base = path2.basename(src.absPath);
  const ext = st.isDirectory() ? "" : path2.extname(base);
  const stem = ext ? base.slice(0, -ext.length) : base;
  let candidateName = `${stem} copy${ext}`;
  let idx = 2;
  while (true) {
    const candidateAbs = path2.join(dir, candidateName);
    try {
      await fs2.lstat(candidateAbs);
      candidateName = `${stem} copy ${idx++}${ext}`;
      if (idx > 999) throw new Error("Too many duplicate copies.");
    } catch (err) {
      const e = err;
      if (e.code === "ENOENT") {
        await fs2.cp(src.absPath, candidateAbs, { recursive: true, force: false, errorOnExist: true });
        const repo = await detectGitRepo(root, false);
        if (repo.isRepo) invalidateGitCache(repo.repoRoot);
        const newRel = toPosix2(path2.relative(root, candidateAbs));
        return { relPath: newRel, absPath: candidateAbs };
      }
      throw err;
    }
  }
}
async function deleteEntry(rawRoot, relPath, recursive = false) {
  const root = validateRootDir(rawRoot);
  const target = resolveInsideRoot(root, relPath);
  if (!target.normRel) throw new Error("Cannot delete workspace root.");
  const forbidden = /* @__PURE__ */ new Set([path2.parse(target.absPath).root, path2.resolve(os.homedir())]);
  if (forbidden.has(target.absPath)) {
    throw new Error(`Refusing to delete protected directory: ${target.absPath}`);
  }
  const st = await fs2.lstat(target.absPath);
  if (st.isSymbolicLink() || st.isFile()) {
    await fs2.unlink(target.absPath);
  } else if (st.isDirectory()) {
    const children = await fs2.readdir(target.absPath);
    if (children.length > 0 && !recursive) {
      return {
        deleted: false,
        relPath: target.normRel,
        requiresRecursive: true,
        childCount: children.length
      };
    }
    await fs2.rm(target.absPath, { recursive: true, force: false });
  } else {
    await fs2.rm(target.absPath, { force: false });
  }
  const repo = await detectGitRepo(root, false);
  if (repo.isRepo) invalidateGitCache(repo.repoRoot);
  return { deleted: true, relPath: target.normRel };
}
function scoreFileMatch(relPath, queryLower) {
  const lower = relPath.toLowerCase();
  const base = path2.posix.basename(lower);
  if (base === queryLower) return 1e3;
  if (base.startsWith(queryLower)) return 800 - base.length;
  const baseIdx = base.indexOf(queryLower);
  if (baseIdx >= 0) return 600 - baseIdx * 2 - base.length;
  const fullIdx = lower.indexOf(queryLower);
  if (fullIdx >= 0) return 400 - fullIdx;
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
async function walkFilesBfs(root, repoRoot, includeIgnored, maxFiles) {
  const out = [];
  const queue = [
    { absDir: root, relDir: "", parentIgnored: false }
  ];
  while (queue.length > 0 && out.length < maxFiles) {
    const current = queue.shift();
    let dirents;
    try {
      dirents = await fs2.readdir(current.absDir, { withFileTypes: true });
    } catch {
      continue;
    }
    const candidates = dirents.filter((d) => d.name !== ".git").map((d) => {
      const rel = current.relDir ? `${current.relDir}/${d.name}` : d.name;
      return {
        name: d.name,
        rel,
        abs: path2.join(current.absDir, d.name),
        isDir: d.isDirectory(),
        isSymlink: d.isSymbolicLink()
      };
    });
    let ignoredSet = /* @__PURE__ */ new Set();
    if (repoRoot && !current.parentIgnored && candidates.length > 0) {
      ignoredSet = await checkIgnoredBatch(
        repoRoot,
        candidates.map((c) => ({ key: c.rel, absPath: c.abs, isDir: c.isDir }))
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
async function searchWorkspace(rawRoot, query, opts = {}) {
  const root = validateRootDir(rawRoot);
  const trimmed = query.trim();
  const mode = opts.mode ?? "files";
  const includeIgnored = opts.includeIgnored ?? false;
  const caseSensitive = opts.caseSensitive ?? false;
  const limit = Math.min(200, Math.max(10, opts.limit ?? 80));
  if (!trimmed) {
    return { mode, query: "", fileMatches: [], contentMatches: [], truncated: false };
  }
  const { repo, snapshot } = await getGitStatus(root, false);
  if (mode === "files") {
    let pool;
    if (repo.isRepo && !includeIgnored) {
      const gitFiles = await listGitTrackedAndUntracked(repo.repoRoot, root);
      if (gitFiles !== null) {
        pool = gitFiles.map((relPath) => ({ relPath, ignored: false }));
      } else {
        pool = await walkFilesBfs(root, repo.repoRoot, false, MAX_SEARCH_WALK_FILES);
      }
    } else {
      pool = await walkFilesBfs(root, repo.isRepo ? repo.repoRoot : "", includeIgnored, MAX_SEARCH_WALK_FILES);
    }
    const qLower = trimmed.toLowerCase();
    const scored = [];
    for (const item of pool) {
      const score = scoreFileMatch(item.relPath, qLower);
      if (score >= 0) scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || a.item.relPath.localeCompare(b.item.relPath));
    const truncated2 = scored.length > limit;
    const fileMatches = scored.slice(0, limit).map(({ item }) => {
      const absPath = path2.resolve(root, ...item.relPath.split("/"));
      const dir = path2.posix.dirname(item.relPath);
      const repoRel = repo.isRepo ? repoRelativePosix(repo.repoRoot, absPath) : null;
      return {
        relPath: item.relPath,
        absPath,
        name: path2.posix.basename(item.relPath),
        dir: dir === "." ? "" : dir,
        ignored: item.ignored,
        gitStatus: repoRel ? snapshot?.files.get(repoRel) : void 0
      };
    });
    return { mode: "files", query: trimmed, fileMatches, truncated: truncated2 };
  }
  if (repo.isRepo && !includeIgnored) {
    const grepMatches = await gitGrepSearch(repo.repoRoot, root, trimmed, caseSensitive, limit + 1);
    if (grepMatches !== null) {
      const truncated2 = grepMatches.length > limit;
      const contentMatches = grepMatches.slice(0, limit).map((m) => ({
        relPath: m.relPath,
        absPath: path2.resolve(root, ...m.relPath.split("/")),
        name: path2.posix.basename(m.relPath),
        line: m.line,
        preview: m.preview,
        ignored: false
      }));
      return { mode: "content", query: trimmed, contentMatches, truncated: truncated2 };
    }
  }
  const files = await walkFilesBfs(root, repo.isRepo ? repo.repoRoot : "", includeIgnored, 3e3);
  const needle = caseSensitive ? trimmed : trimmed.toLowerCase();
  const matches = [];
  let truncated = false;
  for (const file of files) {
    if (matches.length >= limit) {
      truncated = true;
      break;
    }
    const absPath = path2.resolve(root, ...file.relPath.split("/"));
    try {
      const st = await fs2.stat(absPath);
      if (st.size > 512 * 1024) continue;
      const buf = await fs2.readFile(absPath);
      if (isBinaryBuffer(buf)) continue;
      const lines = buf.toString("utf8").split("\n");
      let fileHits = 0;
      for (let i = 0; i < lines.length; i++) {
        const hay = caseSensitive ? lines[i] : lines[i].toLowerCase();
        if (hay.includes(needle)) {
          matches.push({
            relPath: file.relPath,
            absPath,
            name: path2.posix.basename(file.relPath),
            line: i + 1,
            preview: lines[i].slice(0, 240),
            ignored: file.ignored
          });
          fileHits++;
          if (matches.length >= limit || fileHits >= 15) break;
        }
      }
    } catch {
    }
  }
  return { mode: "content", query: trimmed, contentMatches: matches, truncated };
}
var CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();
function crc32(buf) {
  let c = 4294967295;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 255] ^ c >>> 8;
  }
  return (c ^ 4294967295) >>> 0;
}
function toDosTimeDate(mtimeMs) {
  const d = new Date(mtimeMs || Date.now());
  const year = Math.max(1980, Math.min(2107, d.getFullYear()));
  const time = (d.getHours() & 31) << 11 | (d.getMinutes() & 63) << 5 | d.getSeconds() >> 1 & 31;
  const date = (year - 1980 & 127) << 9 | (d.getMonth() + 1 & 15) << 5 | d.getDate() & 31;
  return { time, date };
}
function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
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
    local.writeUInt32LE(67324752, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(2048, 6);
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
    central.writeUInt32LE(33639248, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(2048, 8);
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
    central.writeUInt32LE(entry.isDir ? 16 : 0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + payload.length;
  }
  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(101010256, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralDir, eocd]);
}
async function prepareDownloadEntry(rawRoot, relPath, opts = {}) {
  const root = validateRootDir(rawRoot);
  const { absPath, normRel } = resolveInsideRoot(root, relPath);
  const maxBytes = Math.max(64 * 1024, opts.maxBytes ?? DEFAULT_DOWNLOAD_BYTES);
  const st = await fs2.stat(absPath);
  const baseName = path2.basename(absPath) || "workspace";
  if (st.isFile()) {
    if (st.size > maxBytes) {
      throw new Error(
        `File exceeds download limit (${(st.size / (1024 * 1024)).toFixed(1)} MB > ${(maxBytes / (1024 * 1024)).toFixed(0)} MB).`
      );
    }
    const data = await fs2.readFile(absPath);
    const ext = path2.extname(baseName).toLowerCase();
    const mimeType = DOWNLOAD_MIME_BY_EXT[ext] ?? "application/octet-stream";
    return {
      filename: baseName,
      mimeType,
      data,
      size: data.length,
      isArchive: false,
      fileCount: 1
    };
  }
  if (!st.isDirectory()) {
    throw new Error(`Unsupported entry type for download: ${normRel || baseName}`);
  }
  const zipEntries = [];
  let totalBytes = 0;
  let fileCount = 0;
  const rootPrefix = `${baseName}/`;
  const walk = async (dirAbs, relPrefix) => {
    const dirents = await fs2.readdir(dirAbs, { withFileTypes: true });
    let hasAdded = false;
    for (const d of dirents) {
      if (d.name === ".git") continue;
      if (d.isSymbolicLink()) continue;
      const childAbs = path2.join(dirAbs, d.name);
      const childZipPath = `${relPrefix}${d.name}`;
      if (d.isDirectory()) {
        hasAdded = true;
        await walk(childAbs, `${childZipPath}/`);
      } else if (d.isFile()) {
        fileCount++;
        if (fileCount > MAX_ZIP_FILES) {
          throw new Error(`Folder contains too many files to zip (limit: ${MAX_ZIP_FILES} files).`);
        }
        const fst = await fs2.stat(childAbs);
        totalBytes += fst.size;
        if (totalBytes > maxBytes) {
          throw new Error(
            `Folder exceeds download size limit (${(maxBytes / (1024 * 1024)).toFixed(0)} MB uncompressed).`
          );
        }
        const buf = await fs2.readFile(childAbs);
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
    mimeType: "application/zip",
    data: zipBuf,
    size: zipBuf.length,
    isArchive: true,
    fileCount
  };
}
function sanitizeOutputFilename(rawName) {
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.includes("\0") || trimmed.includes("/") || trimmed.includes("\\") || trimmed === "." || trimmed === "..") {
    throw new Error(`Invalid output filename: "${rawName}"`);
  }
  return trimmed;
}
async function resolveNonCollidingPath(destDir, filename, overwrite) {
  const first = path2.join(destDir, filename);
  if (overwrite) {
    return { absPath: first, finalName: filename };
  }
  try {
    await fs2.lstat(first);
  } catch (err) {
    if (err?.code === "ENOENT") {
      return { absPath: first, finalName: filename };
    }
    throw err;
  }
  const ext = path2.extname(filename);
  const stem = ext ? filename.slice(0, -ext.length) : filename;
  for (let i = 1; i <= 999; i++) {
    const candidateName = `${stem} (${i})${ext}`;
    const candidatePath = path2.join(destDir, candidateName);
    try {
      await fs2.lstat(candidatePath);
    } catch (err) {
      if (err?.code === "ENOENT") {
        return { absPath: candidatePath, finalName: candidateName };
      }
      throw err;
    }
  }
  throw new Error("Too many conflicting filenames in destination directory.");
}
async function saveDownloadToPath(rawRoot, relPath, rawDestDir, opts = {}) {
  if (!rawDestDir || rawDestDir.includes("\0")) {
    throw new Error("Destination directory is required.");
  }
  const destDir = path2.resolve(rawDestDir.trim().replace(/^~(?=\/|$)/, os.homedir()));
  if (destDir === path2.parse(destDir).root) {
    throw new Error(`Refusing to save directly into filesystem root: ${destDir}`);
  }
  const destStat = await fs2.stat(destDir).catch(() => null);
  if (!destStat || !destStat.isDirectory()) {
    throw new Error(`Destination directory not found: ${destDir}`);
  }
  let data;
  let defaultName;
  let isArchive = false;
  let fileCount = 1;
  if (typeof opts.inlineContent === "string") {
    const root = validateRootDir(rawRoot);
    const { absPath } = resolveInsideRoot(root, relPath);
    data = Buffer.from(opts.inlineContent, "utf8");
    defaultName = path2.basename(absPath) || "download.txt";
  } else {
    const dl = await prepareDownloadEntry(rawRoot, relPath, { maxBytes: opts.maxBytes });
    data = dl.data;
    defaultName = dl.filename;
    isArchive = dl.isArchive;
    fileCount = dl.fileCount;
  }
  const desiredName = sanitizeOutputFilename(opts.filename?.trim() || defaultName);
  const { absPath: targetPath, finalName } = await resolveNonCollidingPath(destDir, desiredName, Boolean(opts.overwrite));
  const tmpPath = path2.join(destDir, `.filetree-dl-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
  try {
    await fs2.writeFile(tmpPath, data);
    await fs2.rename(tmpPath, targetPath);
  } catch {
    await fs2.rm(tmpPath, { force: true }).catch(() => {
    });
    await fs2.writeFile(targetPath, data);
  }
  return {
    savedPath: targetPath,
    filename: finalName,
    size: data.length,
    isArchive,
    fileCount
  };
}
async function listSubfolders(rawDir, showHidden = false) {
  const expanded = (rawDir?.trim() || os.homedir()).replace(/^~(?=\/|$)/, os.homedir());
  const dir = path2.resolve(expanded);
  const st = await fs2.stat(dir);
  if (!st.isDirectory()) {
    throw new Error(`Not a directory: ${dir}`);
  }
  const dirents = await fs2.readdir(dir, { withFileTypes: true });
  const folders = [];
  for (const d of dirents) {
    if (!showHidden && d.name.startsWith(".")) continue;
    const childPath = path2.join(dir, d.name);
    if (d.isDirectory()) {
      folders.push({ name: d.name, path: childPath });
    } else if (d.isSymbolicLink()) {
      try {
        const targetStat = await fs2.stat(childPath);
        if (targetStat.isDirectory()) folders.push({ name: d.name, path: childPath });
      } catch {
      }
    }
  }
  folders.sort((a, b) => a.name.localeCompare(b.name, void 0, { numeric: true, sensitivity: "base" }));
  const parsedRoot = path2.parse(dir).root;
  const parent = dir === parsedRoot ? null : path2.dirname(dir);
  return { dir, parent, folders: folders.slice(0, 300) };
}

// server/src/prefs.ts
import fs3 from "node:fs/promises";
import os2 from "node:os";
import path3 from "node:path";
import { fileURLToPath } from "node:url";
var MAX_RECENT_ROOTS = 10;
var VALID_CODE_THEMES = /* @__PURE__ */ new Set([
  "one",
  "catppuccin",
  "github",
  "tokyo",
  "dracula",
  "nord",
  "solarized",
  "gruvbox",
  "rosepine",
  "vscode"
]);
var VALID_FOLDER_THEMES = /* @__PURE__ */ new Set(["semantic", "vibrant", "pastel", "nordic", "mono"]);
var VALID_FOLDER_STYLES = /* @__PURE__ */ new Set(["material", "outline", "minimal"]);
var DEFAULT_PREFS = {
  lang: "zh",
  codeTheme: "one",
  folderTheme: "semantic",
  folderStyle: "material",
  downloadMode: "path",
  downloadDir: "",
  downloadAskPath: true,
  ignoreMode: "dim",
  ignoreItalic: true,
  ignoreBlur: false,
  ignoreOpacity: 0.46,
  showHidden: true,
  showGitDir: false,
  showGitStatus: true,
  sortBy: "name",
  sortDir: "asc",
  foldersFirst: true,
  wordWrap: true,
  fontSize: 12.5,
  lastRoot: "",
  recentRoots: [],
  pinnedRoots: []
};
function clampOpacity(val) {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return DEFAULT_PREFS.ignoreOpacity;
  return Math.min(0.85, Math.max(0.2, Math.round(num * 100) / 100));
}
function clampFontSize(val) {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return DEFAULT_PREFS.fontSize;
  return Math.min(20, Math.max(10, Math.round(num * 2) / 2));
}
function normalizePathList(raw, max) {
  if (!Array.isArray(raw)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== "string" || !item.trim()) continue;
    const resolved = path3.resolve(item.trim());
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    out.push(resolved);
    if (out.length >= max) break;
  }
  return out;
}
function sanitizePrefs(raw, base = DEFAULT_PREFS) {
  if (!raw || typeof raw !== "object") return { ...base };
  const lang = raw.lang === "en" || raw.lang === "zh" ? raw.lang : base.lang;
  const codeTheme = typeof raw.codeTheme === "string" && VALID_CODE_THEMES.has(raw.codeTheme) ? raw.codeTheme : base.codeTheme;
  const folderTheme = typeof raw.folderTheme === "string" && VALID_FOLDER_THEMES.has(raw.folderTheme) ? raw.folderTheme : base.folderTheme;
  const folderStyle = typeof raw.folderStyle === "string" && VALID_FOLDER_STYLES.has(raw.folderStyle) ? raw.folderStyle : base.folderStyle;
  const downloadMode = raw.downloadMode === "browser" || raw.downloadMode === "path" ? raw.downloadMode : base.downloadMode;
  const downloadDir = typeof raw.downloadDir === "string" ? raw.downloadDir.trim() ? path3.resolve(raw.downloadDir.trim().replace(/^~(?=\/|$)/, os2.homedir())) : "" : base.downloadDir;
  const ignoreMode = raw.ignoreMode === "dim" || raw.ignoreMode === "hide" || raw.ignoreMode === "normal" ? raw.ignoreMode : base.ignoreMode;
  const sortBy = raw.sortBy === "name" || raw.sortBy === "mtime" || raw.sortBy === "size" ? raw.sortBy : base.sortBy;
  const sortDir = raw.sortDir === "asc" || raw.sortDir === "desc" ? raw.sortDir : base.sortDir;
  return {
    lang,
    codeTheme,
    folderTheme,
    folderStyle,
    downloadMode,
    downloadDir,
    downloadAskPath: typeof raw.downloadAskPath === "boolean" ? raw.downloadAskPath : base.downloadAskPath,
    ignoreMode,
    ignoreItalic: typeof raw.ignoreItalic === "boolean" ? raw.ignoreItalic : base.ignoreItalic,
    ignoreBlur: typeof raw.ignoreBlur === "boolean" ? raw.ignoreBlur : base.ignoreBlur,
    ignoreOpacity: raw.ignoreOpacity !== void 0 ? clampOpacity(raw.ignoreOpacity) : base.ignoreOpacity,
    showHidden: typeof raw.showHidden === "boolean" ? raw.showHidden : base.showHidden,
    showGitDir: typeof raw.showGitDir === "boolean" ? raw.showGitDir : base.showGitDir,
    showGitStatus: typeof raw.showGitStatus === "boolean" ? raw.showGitStatus : base.showGitStatus,
    sortBy,
    sortDir,
    foldersFirst: typeof raw.foldersFirst === "boolean" ? raw.foldersFirst : base.foldersFirst,
    wordWrap: typeof raw.wordWrap === "boolean" ? raw.wordWrap : base.wordWrap,
    fontSize: raw.fontSize !== void 0 ? clampFontSize(raw.fontSize) : base.fontSize,
    lastRoot: typeof raw.lastRoot === "string" && raw.lastRoot.trim() ? path3.resolve(raw.lastRoot.trim()) : base.lastRoot,
    recentRoots: raw.recentRoots !== void 0 ? normalizePathList(raw.recentRoots, MAX_RECENT_ROOTS) : [...base.recentRoots],
    pinnedRoots: raw.pinnedRoots !== void 0 ? normalizePathList(raw.pinnedRoots, 20) : [...base.pinnedRoots]
  };
}
var PrefsStore = class {
  statePath;
  cache = null;
  writeChain = Promise.resolve();
  constructor(dataDir) {
    this.statePath = path3.join(dataDir, "state.json");
  }
  async load() {
    if (this.cache) return { ...this.cache, recentRoots: [...this.cache.recentRoots], pinnedRoots: [...this.cache.pinnedRoots] };
    try {
      const raw = await fs3.readFile(this.statePath, "utf8");
      const parsed = JSON.parse(raw);
      this.cache = sanitizePrefs(parsed, DEFAULT_PREFS);
    } catch {
      this.cache = { ...DEFAULT_PREFS, recentRoots: [], pinnedRoots: [] };
    }
    return { ...this.cache, recentRoots: [...this.cache.recentRoots], pinnedRoots: [...this.cache.pinnedRoots] };
  }
  async update(patch) {
    const current = await this.load();
    const next = sanitizePrefs(patch, current);
    this.cache = next;
    await this.persist(next);
    return { ...next, recentRoots: [...next.recentRoots], pinnedRoots: [...next.pinnedRoots] };
  }
  async rememberRoot(rootPath) {
    const resolved = path3.resolve(rootPath);
    const current = await this.load();
    const recentRoots = [resolved, ...current.recentRoots.filter((r) => r !== resolved)].slice(0, MAX_RECENT_ROOTS);
    return this.update({ lastRoot: resolved, recentRoots });
  }
  async togglePinnedRoot(rootPath) {
    const resolved = path3.resolve(rootPath);
    const current = await this.load();
    const exists = current.pinnedRoots.includes(resolved);
    const pinnedRoots = exists ? current.pinnedRoots.filter((r) => r !== resolved) : [resolved, ...current.pinnedRoots].slice(0, 20);
    return this.update({ pinnedRoots });
  }
  persist(prefs) {
    const doWrite = async () => {
      const dir = path3.dirname(this.statePath);
      await fs3.mkdir(dir, { recursive: true, mode: 448 });
      const tmp = `${this.statePath}.tmp.${process.pid}.${Date.now()}`;
      const payload = JSON.stringify(prefs, null, 2) + "\n";
      await fs3.writeFile(tmp, payload, { encoding: "utf8", mode: 384 });
      await fs3.rename(tmp, this.statePath);
    };
    this.writeChain = this.writeChain.then(doWrite, doWrite);
    return this.writeChain;
  }
};
function uriToFsPath(uri) {
  if (!uri) return null;
  try {
    if (uri.startsWith("file://")) {
      return fileURLToPath(uri);
    }
    if (path3.isAbsolute(uri)) return path3.resolve(uri);
  } catch {
    return null;
  }
  return null;
}
async function isExistingDir(dirPath) {
  try {
    const st = await fs3.stat(dirPath);
    return st.isDirectory();
  } catch {
    return false;
  }
}
async function discoverWorkspaces(prefs) {
  const byPath = /* @__PURE__ */ new Map();
  const projectsDir = path3.join(os2.homedir(), ".gemini", "config", "projects");
  try {
    const files = await fs3.readdir(projectsDir);
    await Promise.all(
      files.filter((f) => f.endsWith(".json")).map(async (file) => {
        try {
          const raw = await fs3.readFile(path3.join(projectsDir, file), "utf8");
          const doc = JSON.parse(raw);
          const resources = doc.projectResources?.resources ?? [];
          for (const res of resources) {
            const uri = res.gitFolder?.folderUri ?? res.localFolder?.folderUri ?? res.folderUri ?? "";
            const fsPath = uriToFsPath(uri);
            if (!fsPath) continue;
            const resolved = path3.resolve(fsPath);
            const exists = await isExistingDir(resolved);
            if (!byPath.has(resolved)) {
              byPath.set(resolved, {
                id: doc.id || resolved,
                name: doc.name || path3.basename(resolved) || resolved,
                path: resolved,
                source: "antigravity",
                exists,
                defaultBranch: res.gitFolder?.defaultBranch
              });
            }
          }
        } catch {
        }
      })
    );
  } catch {
  }
  for (const pinned of prefs.pinnedRoots) {
    const resolved = path3.resolve(pinned);
    if (!byPath.has(resolved)) {
      byPath.set(resolved, {
        id: `pinned:${resolved}`,
        name: path3.basename(resolved) || resolved,
        path: resolved,
        source: "pinned",
        exists: await isExistingDir(resolved)
      });
    }
  }
  for (const recent of prefs.recentRoots) {
    const resolved = path3.resolve(recent);
    if (!byPath.has(resolved)) {
      byPath.set(resolved, {
        id: `recent:${resolved}`,
        name: path3.basename(resolved) || resolved,
        path: resolved,
        source: "recent",
        exists: await isExistingDir(resolved)
      });
    }
  }
  const cwd = path3.resolve(process.cwd());
  const geminiInternalPrefix = path3.resolve(os2.homedir(), ".gemini") + path3.sep;
  if (!cwd.startsWith(geminiInternalPrefix) && !byPath.has(cwd) && await isExistingDir(cwd)) {
    byPath.set(cwd, {
      id: `cwd:${cwd}`,
      name: path3.basename(cwd) || cwd,
      path: cwd,
      source: "cwd",
      exists: true
    });
  }
  const priority = { pinned: 0, antigravity: 1, recent: 2, cwd: 3 };
  return [...byPath.values()].sort((a, b) => {
    const aPinned = prefs.pinnedRoots.includes(a.path) ? 0 : 1;
    const bPinned = prefs.pinnedRoots.includes(b.path) ? 0 : 1;
    if (aPinned !== bPinned) return aPinned - bPinned;
    if (a.exists !== b.exists) return a.exists ? -1 : 1;
    if (priority[a.source] !== priority[b.source]) return priority[a.source] - priority[b.source];
    return a.name.localeCompare(b.name);
  });
}
async function resolveDefaultRoot(requestedRoot, prefs) {
  if (requestedRoot && requestedRoot.trim()) {
    const expanded = requestedRoot.trim().replace(/^~(?=\/|$)/, os2.homedir());
    const resolved = path3.resolve(expanded);
    if (await isExistingDir(resolved)) return resolved;
    throw new Error(`Directory not found: ${resolved}`);
  }
  if (prefs.lastRoot && await isExistingDir(prefs.lastRoot)) {
    return prefs.lastRoot;
  }
  const workspaces = await discoverWorkspaces(prefs);
  const firstValid = workspaces.find((w) => w.exists);
  if (firstValid) return firstValid.path;
  return os2.homedir();
}
async function getDownloadDefaults() {
  const home = path3.resolve(os2.homedir());
  const candidates = [
    { label: "Downloads", dir: path3.join(home, "Downloads") },
    { label: "Desktop", dir: path3.join(home, "Desktop") },
    { label: "Documents", dir: path3.join(home, "Documents") },
    { label: "Home", dir: home }
  ];
  const quickDirs = [];
  for (const c of candidates) {
    if (await isExistingDir(c.dir)) {
      quickDirs.push({ label: c.label, path: c.dir });
    }
  }
  const defaultDir = quickDirs[0]?.path || home;
  return { defaultDir, quickDirs };
}

// server/src/sidecar.ts
var __filename = fileURLToPath2(import.meta.url);
var __dirname = path4.dirname(__filename);
var READ_ACTIONS = /* @__PURE__ */ new Set([
  "bootstrap",
  "list_dir",
  "list_subfolders",
  "read_file",
  "search",
  "git_changed",
  "git_diff",
  "explain_ignore"
]);
var WARM_BOOTSTRAP_TTL_MS = 4e3;
function errPayload(err) {
  const e = err;
  return {
    kind: "error",
    code: e?.code || "ERROR",
    message: e?.message || String(err)
  };
}
function asString(v, fallback = "") {
  return typeof v === "string" ? v : fallback;
}
function asBool(v) {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const low = v.trim().toLowerCase();
    if (low === "true" || low === "1") return true;
    if (low === "false" || low === "0") return false;
  }
  return void 0;
}
function asNumber(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return void 0;
}
function createCachedStaticReader(filePath) {
  let cachedMtime = -1;
  let cachedContent = "";
  return () => {
    try {
      const st = fs4.statSync(filePath);
      if (st.mtimeMs !== cachedMtime) {
        cachedContent = fs4.readFileSync(filePath, "utf8");
        cachedMtime = st.mtimeMs;
      }
    } catch {
    }
    return cachedContent;
  };
}
function createSidecarHandlers(dataDir) {
  const prefsStore = new PrefsStore(dataDir);
  let warmBootstrap = null;
  let inFlightBootstrap = null;
  function clearWarmCache() {
    warmBootstrap = null;
    inFlightBootstrap = null;
  }
  async function buildRootPayload(requestedRoot, remember) {
    const now = Date.now();
    if (!remember && !requestedRoot) {
      if (warmBootstrap && now - warmBootstrap.at < WARM_BOOTSTRAP_TTL_MS) {
        return warmBootstrap.payload;
      }
      if (inFlightBootstrap) {
        return inFlightBootstrap;
      }
    }
    const compute = async () => {
      let prefs = await prefsStore.load();
      const root = await resolveDefaultRoot(requestedRoot || void 0, prefs);
      if (!remember && warmBootstrap && warmBootstrap.root === root && Date.now() - warmBootstrap.at < WARM_BOOTSTRAP_TTL_MS) {
        return warmBootstrap.payload;
      }
      if (remember && requestedRoot) {
        prefs = await prefsStore.rememberRoot(root);
      }
      const [workspaces, listing, downloadDefaults] = await Promise.all([
        discoverWorkspaces(prefs),
        listDirectory(root, "", {
          showHidden: prefs.showHidden,
          showGitDir: prefs.showGitDir,
          ignoreMode: prefs.ignoreMode,
          sortBy: prefs.sortBy,
          sortDir: prefs.sortDir,
          foldersFirst: prefs.foldersFirst,
          forceGitRefresh: false
        }),
        getDownloadDefaults()
      ]);
      const payload = { kind: remember ? "root_state" : "bootstrap", root, workspaces, prefs, listing, downloadDefaults };
      if (!requestedRoot || remember) {
        warmBootstrap = { at: Date.now(), root, payload: { ...payload, kind: "bootstrap" } };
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
      const requested = asString(data.root).trim() || void 0;
      return buildRootPayload(requested, false);
    },
    switch_root: async (data) => {
      const requested = asString(data.root).trim();
      if (!requested) throw new Error("root is required");
      clearWarmCache();
      return buildRootPayload(requested, true);
    },
    list_dir: async (data) => {
      const prefs = await prefsStore.load();
      const root = asString(data.root).trim();
      const relPath = asString(data.relPath, "");
      const forceGitRefresh = asBool(data.forceGitRefresh) ?? false;
      if (forceGitRefresh) clearWarmCache();
      const ignoreMode = data.ignoreMode === "dim" || data.ignoreMode === "hide" || data.ignoreMode === "normal" ? data.ignoreMode : prefs.ignoreMode;
      const sortBy = data.sortBy === "name" || data.sortBy === "mtime" || data.sortBy === "size" ? data.sortBy : prefs.sortBy;
      const sortDir = data.sortDir === "asc" || data.sortDir === "desc" ? data.sortDir : prefs.sortDir;
      const listing = await listDirectory(root, relPath, {
        showHidden: asBool(data.showHidden) ?? prefs.showHidden,
        showGitDir: asBool(data.showGitDir) ?? prefs.showGitDir,
        ignoreMode,
        sortBy,
        sortDir,
        foldersFirst: asBool(data.foldersFirst) ?? prefs.foldersFirst,
        limit: asNumber(data.limit),
        forceGitRefresh
      });
      return { kind: "dir_listing", listing };
    },
    read_file: async (data) => {
      const file = await readFileEntry(asString(data.root), asString(data.relPath), {
        maxBytes: asNumber(data.maxBytes)
      });
      return { kind: "file_read", file };
    },
    write_file: async (data) => {
      clearWarmCache();
      const result = await writeFileEntry(asString(data.root), asString(data.relPath), asString(data.content), {
        expectedMtimeMs: asNumber(data.expectedMtimeMs),
        force: asBool(data.force)
      });
      return { kind: "file_write", result };
    },
    create_entry: async (data) => {
      clearWarmCache();
      const kind = data.kind === "dir" ? "dir" : "file";
      const created = await createEntry(
        asString(data.root),
        asString(data.parentRel, ""),
        asString(data.name),
        kind,
        asString(data.content, "")
      );
      return { kind: "entry_created", created };
    },
    rename_entry: async (data) => {
      clearWarmCache();
      const renamed = await renameEntry(asString(data.root), asString(data.oldRel), asString(data.newRel));
      return { kind: "entry_renamed", renamed };
    },
    duplicate_entry: async (data) => {
      clearWarmCache();
      const duplicated = await duplicateEntry(asString(data.root), asString(data.relPath));
      return { kind: "entry_duplicated", duplicated };
    },
    delete_entry: async (data) => {
      clearWarmCache();
      const deleted = await deleteEntry(asString(data.root), asString(data.relPath), asBool(data.recursive) ?? false);
      return { kind: "entry_deleted", deleted };
    },
    search: async (data) => {
      const mode = data.mode === "content" ? "content" : "files";
      const result = await searchWorkspace(asString(data.root), asString(data.query), {
        mode,
        includeIgnored: asBool(data.includeIgnored),
        caseSensitive: asBool(data.caseSensitive),
        limit: asNumber(data.limit)
      });
      return { kind: "search", ...result };
    },
    git_changed: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const { repo, snapshot } = await getGitStatus(validRoot, asBool(data.forceRefresh) ?? true);
      const files = listChangedFilesUnderRoot(validRoot, snapshot);
      return { kind: "git_changed", git: buildGitSummary(repo, snapshot), files };
    },
    git_diff: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const { absPath, normRel } = resolveInsideRoot(validRoot, asString(data.relPath));
      const repo = await detectGitRepo(validRoot);
      if (!repo.isRepo) {
        return { kind: "git_diff", relPath: normRel, hasDiff: false, diff: "", truncated: false };
      }
      const res = await getGitDiff(repo.repoRoot, absPath);
      return { kind: "git_diff", relPath: normRel, ...res };
    },
    explain_ignore: async (data) => {
      const validRoot = validateRootDir(asString(data.root));
      const { absPath, normRel } = resolveInsideRoot(validRoot, asString(data.relPath));
      const repo = await detectGitRepo(validRoot);
      const rule = repo.isRepo ? await explainGitIgnore(repo.repoRoot, absPath, asBool(data.isDir) ?? false) : void 0;
      return { kind: "ignore_rule", relPath: normRel, rule: rule ?? null };
    },
    save_prefs: async (data) => {
      clearWarmCache();
      const prefs = await prefsStore.update(data);
      return { kind: "prefs", prefs };
    },
    toggle_pin: async (data) => {
      clearWarmCache();
      const validRoot = validateRootDir(asString(data.root));
      const prefs = await prefsStore.togglePinnedRoot(validRoot);
      const workspaces = await discoverWorkspaces(prefs);
      return { kind: "pin_updated", prefs, workspaces };
    },
    list_subfolders: async (data) => {
      const res = await listSubfolders(asString(data.dir), asBool(data.showHidden) ?? false);
      return { kind: "subfolders", ...res };
    },
    save_download: async (data) => {
      const saved = await saveDownloadToPath(
        asString(data.root),
        asString(data.relPath),
        asString(data.destDir),
        {
          filename: typeof data.filename === "string" ? data.filename : void 0,
          inlineContent: typeof data.inlineContent === "string" ? data.inlineContent : void 0,
          overwrite: asBool(data.overwrite) ?? false
        }
      );
      return { kind: "download_saved", ...saved };
    }
  };
}
function resolveSidecarDataDir() {
  const sharedPluginData = path4.join(os3.homedir(), ".gemini", "antigravity", "plugin_data", "filetree");
  if (process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR) {
    return path4.resolve(process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR);
  }
  return sharedPluginData;
}
function startSidecar() {
  const app = new SidecarApp();
  const dataDir = resolveSidecarDataDir();
  const handlers = createSidecarHandlers(dataDir);
  const readIndex = createCachedStaticReader(path4.join(__dirname, "index.html"));
  const readCss = createCachedStaticReader(path4.join(__dirname, "styles.css"));
  const readJs = createCachedStaticReader(path4.join(__dirname, "app.js"));
  readIndex();
  readCss();
  readJs();
  app.page("/", () => readIndex());
  app.page("/index.html", () => readIndex());
  app.api("/styles.css", () => new Response(readCss(), { contentType: "text/css; charset=utf-8" }), "GET");
  app.api("/app.js", () => new Response(readJs(), { contentType: "application/javascript; charset=utf-8" }), "GET");
  const handleDownload = async (data) => {
    try {
      const dl = await prepareDownloadEntry(asString(data.root), asString(data.relPath));
      const asciiName = dl.filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
      const utf8Name = encodeURIComponent(dl.filename);
      return new Response(dl.data, {
        contentType: dl.mimeType,
        headers: {
          "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
          "Content-Length": String(dl.size),
          "Cache-Control": "no-store",
          "X-FileTree-Filename": utf8Name,
          "X-FileTree-Archive": dl.isArchive ? "1" : "0"
        }
      });
    } catch (err) {
      const payload = errPayload(err);
      console.error(`[filetree] download error: ${String(payload.message)}`);
      return new Response(JSON.stringify(payload), {
        contentType: "application/json; charset=utf-8",
        status: 400
      });
    }
  };
  app.api("/api/download", handleDownload, "GET");
  app.api("/api/download", handleDownload, "POST");
  for (const [action, fn] of Object.entries(handlers)) {
    const wrapped = async (data) => {
      const t0 = performance.now();
      try {
        const out = await fn(data ?? {});
        if (action === "bootstrap") {
          console.log(`[filetree] bootstrap -> ${String(out.root || "")} (${(performance.now() - t0).toFixed(1)}ms)`);
        }
        return out;
      } catch (err) {
        const payload = errPayload(err);
        console.error(`[filetree] ${action} error: ${String(payload.message)}`);
        return new Response(JSON.stringify(payload), {
          contentType: "application/json; charset=utf-8",
          status: 400
        });
      }
    };
    app.api(`/api/${action}`, wrapped, "POST");
    if (READ_ACTIONS.has(action)) {
      app.api(`/api/${action}`, wrapped, "GET");
    }
  }
  void app.run().then(() => {
    void handlers.bootstrap({}).catch((err) => {
      console.error(`[filetree] warm bootstrap failed: ${err instanceof Error ? err.message : String(err)}`);
    });
  });
}
function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs4.realpathSync(process.argv[1]) === fs4.realpathSync(__filename);
  } catch {
    return path4.resolve(process.argv[1]) === path4.resolve(__filename);
  }
}
if (isMainModule()) {
  startSidecar();
}
export {
  createSidecarHandlers
};
