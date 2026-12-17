/**
 * Lightweight, privacy-safe GitHub Release update checker and transactional
 * self-upgrader for FileTree.
 *
 * Checks GitHub's public `/releases/latest` endpoint asynchronously with a
 * 6-hour disk cache (`${dataDir}/update_cache.json`), and supports zero-downtime
 * background upgrades: downloads, extracts, and validates the new release into
 * an isolated staging folder while the current version stays fully usable,
 * swaps atomically into the installed plugin directory, and deletes the old
 * version immediately.
 */

import { execFile } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { PrefsStore } from './prefs.js';
import type { UpdateCheckResult, UpgradeStatus } from './types.js';

const execFileAsync = promisify(execFile);

const CHECK_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FETCH_TIMEOUT_MS = 4500;
const DOWNLOAD_TIMEOUT_MS = 60_000;
const TAR_TIMEOUT_MS = 30_000;
const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 3000;
const MAX_NOTES_CHARS = 1200;
const FALLBACK_REPO_SLUG = 'talentdedcat/FileTree';
const FALLBACK_VERSION = '1.2.5';

const REQUIRED_RELEASE_FILES = [
  'plugin.json',
  'mcp_config.json',
  'skills/filetree/SKILL.md',
  'server/dist/server.mjs',
  'ui/dist/app.html',
  'ui/dist/ui_assets.json',
] as const;

const DEFAULT_PLUGIN_ROOT = import.meta.url.startsWith('file://')
  ? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
  : '';

interface PersistedUpdateCache {
  repoSlug: string;
  checkedAt: number;
  latestVersion: string;
  tagName: string;
  tarballUrl: string;
  releaseName: string;
  releaseUrl: string;
  releaseNotes: string;
  publishedAt: string;
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = raw.trim().replace(/^[vV]/, '');
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(cleaned);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: m[3] ? Number(m[3]) : 0,
    prerelease: m[4] || '',
  };
}

/**
 * Compare two semantic version strings (accepts optional leading `v`).
 * Returns > 0 if `a > b`, < 0 if `a < b`, and 0 if equal or unparseable.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  // A stable release (no prerelease tag) outranks a prerelease of the same version.
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  return pa.prerelease.localeCompare(pb.prerelease);
}

/**
 * Extract `owner/repo` from a GitHub HTTPS repository URL.
 */
export function parseGitHubRepoSlug(repoField: unknown): string | null {
  const raw =
    typeof repoField === 'string'
      ? repoField
      : repoField && typeof repoField === 'object' && typeof (repoField as { url?: unknown }).url === 'string'
        ? (repoField as { url: string }).url
        : '';
  if (!raw) return null;
  const m = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i.exec(raw.trim());
  return m ? m[1] : null;
}

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, '');
}

function isManagedPluginInstallRoot(root: string): boolean {
  const segments = path
    .resolve(root)
    .split(path.sep)
    .filter(Boolean)
    .map((s) => s.toLowerCase());
  if (segments.length < 3) return false;
  const dirName = segments[segments.length - 1];
  const parentName = segments[segments.length - 2];
  const grandParentName = segments[segments.length - 3];
  if (dirName !== 'filetree' || parentName !== 'plugins') return false;
  return (
    grandParentName === 'config' ||
    grandParentName === '.gemini' ||
    grandParentName === 'antigravity' ||
    grandParentName === '.agents' ||
    grandParentName === '_agents'
  );
}

function readPluginMeta(pluginJsonPath: string): { name: string; version: string; repoSlug: string } {
  if (pluginJsonPath) {
    try {
      const doc = JSON.parse(fsSync.readFileSync(pluginJsonPath, 'utf8')) as {
        name?: unknown;
        version?: unknown;
        repository?: unknown;
        homepage?: unknown;
      };
      const name = typeof doc.name === 'string' ? doc.name.trim() : '';
      const version = typeof doc.version === 'string' && doc.version.trim() ? doc.version.trim() : FALLBACK_VERSION;
      const repoSlug = parseGitHubRepoSlug(doc.repository) || parseGitHubRepoSlug(doc.homepage) || FALLBACK_REPO_SLUG;
      return { name, version, repoSlug };
    } catch {
      // Fall back to defaults below.
    }
  }
  return { name: '', version: FALLBACK_VERSION, repoSlug: FALLBACK_REPO_SLUG };
}

async function assertNoSymlinks(dirPath: string): Promise<void> {
  const entries = await fs.readdir(dirPath);
  for (const name of entries) {
    const full = path.join(dirPath, name);
    const st = await fs.lstat(full);
    if (st.isSymbolicLink()) {
      throw new Error(`Release archive contains unsupported symlink: ${name}`);
    }
    if (st.isDirectory()) {
      await assertNoSymlinks(full);
    }
  }
}

async function locateStagedPluginRoot(extractDir: string): Promise<string> {
  if (fsSync.existsSync(path.join(extractDir, 'plugin.json'))) {
    return extractDir;
  }
  const entries = await fs.readdir(extractDir);
  const dirs: string[] = [];
  for (const name of entries) {
    const full = path.join(extractDir, name);
    const st = await fs.lstat(full);
    if (st.isDirectory()) dirs.push(full);
  }
  if (dirs.length === 1 && fsSync.existsSync(path.join(dirs[0], 'plugin.json'))) {
    return dirs[0];
  }
  throw new Error('Release archive does not contain a valid FileTree plugin root.');
}

async function validateStagedRelease(stagedRoot: string, currentVersion: string): Promise<string> {
  await assertNoSymlinks(stagedRoot);

  const metaRaw = await fs.readFile(path.join(stagedRoot, 'plugin.json'), 'utf8');
  const meta = JSON.parse(metaRaw) as { name?: unknown; version?: unknown };
  if (meta.name !== 'filetree') {
    throw new Error(`Unexpected plugin manifest name: ${String(meta.name || '')}`);
  }
  const stagedVersion = typeof meta.version === 'string' ? normalizeVersion(meta.version) : '';
  if (!stagedVersion || !parseSemver(stagedVersion)) {
    throw new Error(`Invalid version in downloaded plugin.json: ${String(meta.version || '')}`);
  }
  if (compareSemver(stagedVersion, currentVersion) <= 0) {
    throw new Error(`Downloaded version v${stagedVersion} is not newer than current v${currentVersion}.`);
  }

  for (const rel of REQUIRED_RELEASE_FILES) {
    const full = path.join(stagedRoot, rel);
    let st: fsSync.Stats;
    try {
      st = await fs.lstat(full);
    } catch {
      throw new Error(`Downloaded release is missing required file: ${rel}`);
    }
    if (!st.isFile() || st.size === 0) {
      throw new Error(`Downloaded release file is invalid or empty: ${rel}`);
    }
  }

  return stagedVersion;
}

/**
 * Cross-device fallback mirror: writes every file from `srcDir` into `dstDir`
 * atomically and removes any stale files/folders left over from the old version.
 */
async function mirrorDirectoryClean(srcDir: string, dstDir: string): Promise<void> {
  await fs.mkdir(dstDir, { recursive: true });
  const srcEntries = await fs.readdir(srcDir);
  const srcSet = new Set(srcEntries);

  for (const name of srcEntries) {
    const srcPath = path.join(srcDir, name);
    const dstPath = path.join(dstDir, name);
    const st = await fs.lstat(srcPath);
    if (st.isDirectory()) {
      try {
        const dstSt = await fs.lstat(dstPath);
        if (!dstSt.isDirectory()) await fs.rm(dstPath, { recursive: true, force: true });
      } catch {
        // Destination does not exist yet.
      }
      await mirrorDirectoryClean(srcPath, dstPath);
    } else if (st.isFile()) {
      const tmpPath = `${dstPath}.ft-upg.${process.pid}.${Date.now()}`;
      await fs.copyFile(srcPath, tmpPath);
      await fs.chmod(tmpPath, st.mode & 0o777).catch(() => {});
      await fs.rename(tmpPath, dstPath);
    }
  }

  // Delete every obsolete entry that belonged only to the previous version.
  const dstEntries = await fs.readdir(dstDir);
  for (const name of dstEntries) {
    if (!srcSet.has(name)) {
      await fs.rm(path.join(dstDir, name), { recursive: true, force: true });
    }
  }
}

export interface UpgradeInstalledEvent {
  fromVersion: string;
  toVersion: string;
  pluginRoot: string;
}

export interface UpdateCheckerOptions {
  pluginRoot?: string;
  pluginJsonPath?: string;
  currentVersion?: string;
  repoSlug?: string;
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  ttlMs?: number;
  onUpgradeInstalled?: (info: UpgradeInstalledEvent) => Promise<void> | void;
}

/**
 * Cached, rate-limit-friendly GitHub Release checker & atomic self-upgrader
 * scoped to a plugin data directory.
 */
export class UpdateChecker {
  private readonly cachePath: string;
  private readonly stagingBaseDir: string;
  private readonly pluginRoot: string;
  private readonly pluginJsonPath: string;
  private currentVersion: string;
  private readonly repoSlug: string;
  private readonly apiBaseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly ttlMs: number;
  private readonly onUpgradeInstalled?: (info: UpgradeInstalledEvent) => Promise<void> | void;
  private memCache: PersistedUpdateCache | null = null;
  private inFlight: Promise<PersistedUpdateCache | null> | null = null;
  private upgradeTask: Promise<UpgradeStatus> | null = null;
  private upgradeStatus: UpgradeStatus;

  constructor(
    private readonly dataDir: string,
    private readonly prefsStore: PrefsStore,
    opts?: UpdateCheckerOptions,
  ) {
    this.cachePath = path.join(dataDir, 'update_cache.json');
    this.stagingBaseDir = path.join(dataDir, 'upgrade_staging');
    this.pluginRoot = opts?.pluginRoot ? path.resolve(opts.pluginRoot) : DEFAULT_PLUGIN_ROOT;
    this.pluginJsonPath =
      opts?.pluginJsonPath ?? (this.pluginRoot ? path.join(this.pluginRoot, 'plugin.json') : '');
    const meta = readPluginMeta(this.pluginJsonPath);
    this.currentVersion = normalizeVersion(opts?.currentVersion ?? meta.version);
    this.repoSlug = opts?.repoSlug ?? meta.repoSlug;
    this.apiBaseUrl = (opts?.apiBaseUrl ?? 'https://api.github.com').replace(/\/+$/, '');
    this.fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
    this.ttlMs = opts?.ttlMs ?? CHECK_TTL_MS;
    this.onUpgradeInstalled = opts?.onUpgradeInstalled;
    this.upgradeStatus = {
      phase: 'idle',
      currentVersion: this.currentVersion,
      targetVersion: this.currentVersion,
      pid: process.pid,
    };
  }

  /** Return the currently running plugin version. */
  getCurrentVersion(): string {
    return this.currentVersion;
  }

  /** Re-read plugin.json from disk to pick up upgrades applied out-of-band. */
  refreshCurrentVersionFromDisk(): string {
    if (!this.pluginJsonPath) return this.currentVersion;
    const meta = readPluginMeta(this.pluginJsonPath);
    const next = normalizeVersion(meta.version);
    if (next && parseSemver(next)) {
      this.currentVersion = next;
      if (this.upgradeStatus.phase === 'idle') {
        this.upgradeStatus.currentVersion = next;
        this.upgradeStatus.targetVersion = next;
      }
    }
    return this.currentVersion;
  }

  /** Return the current background upgrade phase without blocking. */
  getUpgradeStatus(): UpgradeStatus {
    return { ...this.upgradeStatus };
  }

  private resolveSafeTarballUrl(rawUrl: string, tagName: string): string {
    const trimmed = rawUrl.trim();
    const allowedPrefixes = [
      `${this.apiBaseUrl}/repos/${this.repoSlug}/tarball/`,
      `https://api.github.com/repos/${this.repoSlug}/tarball/`,
      `https://github.com/${this.repoSlug}/archive/`,
    ];
    if (trimmed && allowedPrefixes.some((p) => trimmed.startsWith(p))) {
      return trimmed;
    }
    const safeTag = tagName || `v${this.currentVersion}`;
    return `${this.apiBaseUrl}/repos/${this.repoSlug}/tarball/${encodeURIComponent(safeTag)}`;
  }

  private buildResultFromCache(cache: PersistedUpdateCache): UpdateCheckResult {
    const latest = normalizeVersion(cache.latestVersion);
    const isNewer = Boolean(latest) && compareSemver(latest, this.currentVersion) > 0;
    return {
      status: isNewer ? 'update_available' : 'up_to_date',
      currentVersion: this.currentVersion,
      latestVersion: latest || this.currentVersion,
      tagName: cache.tagName || (latest ? `v${latest}` : `v${this.currentVersion}`),
      releaseName: cache.releaseName || (latest ? `v${latest}` : `v${this.currentVersion}`),
      releaseUrl: cache.releaseUrl || `https://github.com/${this.repoSlug}/releases`,
      releaseNotes: cache.releaseNotes || '',
      publishedAt: cache.publishedAt || '',
      checkedAt: cache.checkedAt,
    };
  }

  private async readDiskCache(): Promise<PersistedUpdateCache | null> {
    if (this.memCache) return this.memCache;
    try {
      const raw = await fs.readFile(this.cachePath, 'utf8');
      const doc = JSON.parse(raw) as Partial<PersistedUpdateCache>;
      if (
        doc &&
        doc.repoSlug === this.repoSlug &&
        typeof doc.checkedAt === 'number' &&
        typeof doc.latestVersion === 'string'
      ) {
        const tagName =
          typeof doc.tagName === 'string' && doc.tagName.trim()
            ? doc.tagName.trim()
            : `v${normalizeVersion(doc.latestVersion)}`;
        this.memCache = {
          repoSlug: doc.repoSlug,
          checkedAt: doc.checkedAt,
          latestVersion: doc.latestVersion,
          tagName,
          tarballUrl: typeof doc.tarballUrl === 'string' ? doc.tarballUrl : '',
          releaseName: typeof doc.releaseName === 'string' ? doc.releaseName : '',
          releaseUrl: typeof doc.releaseUrl === 'string' ? doc.releaseUrl : '',
          releaseNotes: typeof doc.releaseNotes === 'string' ? doc.releaseNotes : '',
          publishedAt: typeof doc.publishedAt === 'string' ? doc.publishedAt : '',
        };
        return this.memCache;
      }
    } catch {
      // Cache absent or malformed; ignore and refetch.
    }
    return null;
  }

  private async writeDiskCache(cache: PersistedUpdateCache): Promise<void> {
    this.memCache = cache;
    try {
      await fs.mkdir(this.dataDir, { recursive: true, mode: 0o700 });
      const tmp = `${this.cachePath}.tmp.${process.pid}.${Date.now()}`;
      await fs.writeFile(tmp, JSON.stringify(cache, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
      await fs.rename(tmp, this.cachePath);
    } catch {
      // Non-fatal if cache cannot be written.
    }
  }

  private fetchLatestRelease(): Promise<PersistedUpdateCache | null> {
    if (this.inFlight) return this.inFlight;
    const task = (async (): Promise<PersistedUpdateCache | null> => {
      if (typeof this.fetchImpl !== 'function') {
        throw new Error('Fetch API unavailable.');
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const url = `${this.apiBaseUrl}/repos/${this.repoSlug}/releases/latest`;
        const res = await this.fetchImpl(url, {
          method: 'GET',
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': `FileTree/${this.currentVersion}`,
          },
          signal: controller.signal,
        });
        if (res.status === 404) {
          const empty: PersistedUpdateCache = {
            repoSlug: this.repoSlug,
            checkedAt: Date.now(),
            latestVersion: this.currentVersion,
            tagName: `v${this.currentVersion}`,
            tarballUrl: '',
            releaseName: `v${this.currentVersion}`,
            releaseUrl: `https://github.com/${this.repoSlug}/releases`,
            releaseNotes: '',
            publishedAt: '',
          };
          await this.writeDiskCache(empty);
          return empty;
        }
        if (!res.ok) {
          throw new Error(`GitHub API HTTP ${res.status}`);
        }
        const doc = (await res.json()) as Record<string, unknown>;
        const rawTag = typeof doc.tag_name === 'string' ? doc.tag_name.trim() : '';
        const version = normalizeVersion(rawTag);
        if (!version) {
          throw new Error('Missing tag_name in GitHub release response.');
        }
        const rawUrl = typeof doc.html_url === 'string' ? doc.html_url.trim() : '';
        const safeUrl = rawUrl.startsWith('https://github.com/')
          ? rawUrl
          : `https://github.com/${this.repoSlug}/releases/tag/${encodeURIComponent(rawTag)}`;
        const rawTarball = typeof doc.tarball_url === 'string' ? doc.tarball_url.trim() : '';
        const rawNotes = typeof doc.body === 'string' ? doc.body.trim() : '';
        const cache: PersistedUpdateCache = {
          repoSlug: this.repoSlug,
          checkedAt: Date.now(),
          latestVersion: version,
          tagName: rawTag,
          tarballUrl: this.resolveSafeTarballUrl(rawTarball, rawTag),
          releaseName: typeof doc.name === 'string' && doc.name.trim() ? doc.name.trim() : rawTag,
          releaseUrl: safeUrl,
          releaseNotes: rawNotes.length > MAX_NOTES_CHARS ? `${rawNotes.slice(0, MAX_NOTES_CHARS)}…` : rawNotes,
          publishedAt: typeof doc.published_at === 'string' ? doc.published_at : '',
        };
        await this.writeDiskCache(cache);
        return cache;
      } finally {
        clearTimeout(timer);
      }
    })().finally(() => {
      if (this.inFlight === task) this.inFlight = null;
    });
    this.inFlight = task;
    return task;
  }

  /**
   * Check whether a newer GitHub Release exists, honoring the 6-hour cache unless `force` is true.
   */
  async check(force = false): Promise<UpdateCheckResult> {
    const prefs = await this.prefsStore.load();
    const fallbackUrl = `https://github.com/${this.repoSlug}/releases`;

    if (!force && !prefs.autoCheckUpdates) {
      return {
        status: 'disabled',
        currentVersion: this.currentVersion,
        latestVersion: this.currentVersion,
        tagName: `v${this.currentVersion}`,
        releaseName: `v${this.currentVersion}`,
        releaseUrl: fallbackUrl,
        releaseNotes: '',
        publishedAt: '',
        checkedAt: 0,
      };
    }

    const existing = await this.readDiskCache();
    if (!force && existing && Date.now() - existing.checkedAt < this.ttlMs) {
      return this.buildResultFromCache(existing);
    }

    try {
      const fresh = await this.fetchLatestRelease();
      if (fresh) {
        return this.buildResultFromCache(fresh);
      }
    } catch (err) {
      if (!force && existing) {
        return this.buildResultFromCache(existing);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: 'error',
        currentVersion: this.currentVersion,
        latestVersion: existing ? normalizeVersion(existing.latestVersion) : this.currentVersion,
        tagName: existing?.tagName || `v${this.currentVersion}`,
        releaseName: existing?.releaseName || `v${this.currentVersion}`,
        releaseUrl: existing?.releaseUrl || fallbackUrl,
        releaseNotes: existing?.releaseNotes || '',
        publishedAt: existing?.publishedAt || '',
        checkedAt: existing?.checkedAt || 0,
        error: msg,
      };
    }

    return {
      status: 'up_to_date',
      currentVersion: this.currentVersion,
      latestVersion: this.currentVersion,
      tagName: `v${this.currentVersion}`,
      releaseName: `v${this.currentVersion}`,
      releaseUrl: fallbackUrl,
      releaseNotes: '',
      publishedAt: '',
      checkedAt: Date.now(),
    };
  }

  private assertUpgradablePluginRoot(): void {
    const root = this.pluginRoot;
    if (!root || !path.isAbsolute(root) || root === '/' || root === path.parse(root).root || root === os.homedir()) {
      throw new Error('Cannot determine installed FileTree plugin directory.');
    }
    // `agy plugin install <github-url>` creates a git clone under Antigravity's
    // managed `.../plugins/filetree` directory; allow upgrading those installs
    // while still protecting local developer checkouts elsewhere on disk.
    if (fsSync.existsSync(path.join(root, '.git')) && !isManagedPluginInstallRoot(root)) {
      throw new Error('Cannot auto-upgrade a Git development checkout.');
    }
    const meta = readPluginMeta(path.join(root, 'plugin.json'));
    if (meta.name !== 'filetree') {
      throw new Error('Installed plugin directory verification failed.');
    }
  }

  private async downloadTarball(tarballUrl: string, archivePath: string): Promise<void> {
    if (typeof this.fetchImpl !== 'function') {
      throw new Error('Fetch API unavailable.');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(tarballUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          Accept: 'application/octet-stream, application/gzip, */*',
          'User-Agent': `FileTree/${this.currentVersion}`,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Release download failed (HTTP ${res.status}).`);
      }

      const chunks: Buffer[] = [];
      let total = 0;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          total += value.byteLength;
          if (total > MAX_ARCHIVE_BYTES) {
            await reader.cancel().catch(() => {});
            throw new Error('Release archive exceeds 50 MiB safety limit.');
          }
          chunks.push(Buffer.from(value));
        }
      } else {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.byteLength > MAX_ARCHIVE_BYTES) {
          throw new Error('Release archive exceeds 50 MiB safety limit.');
        }
        chunks.push(buf);
      }

      if (chunks.length === 0 || (chunks.length === 1 && chunks[0].byteLength === 0)) {
        throw new Error('Downloaded release archive is empty.');
      }
      await fs.writeFile(archivePath, Buffer.concat(chunks), { mode: 0o600 });
    } finally {
      clearTimeout(timer);
    }
  }

  private async extractTarballSafely(archivePath: string, extractDir: string): Promise<string> {
    const { stdout } = await execFileAsync('tar', ['-tzf', archivePath], {
      timeout: TAR_TIMEOUT_MS,
      maxBuffer: 8 * 1024 * 1024,
    });
    const entries = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (entries.length === 0) {
      throw new Error('Release archive is empty.');
    }
    if (entries.length > MAX_ARCHIVE_ENTRIES) {
      throw new Error('Release archive contains too many entries.');
    }
    for (const entry of entries) {
      if (entry.includes('\0') || entry.startsWith('/') || entry.startsWith('\\')) {
        throw new Error(`Unsafe archive entry path: ${entry}`);
      }
      const segments = entry.split(/[\\/]+/);
      if (segments.includes('..')) {
        throw new Error(`Path traversal rejected in release archive: ${entry}`);
      }
    }

    await fs.mkdir(extractDir, { recursive: true, mode: 0o700 });
    await execFileAsync('tar', ['-xzf', archivePath, '-C', extractDir], {
      timeout: TAR_TIMEOUT_MS,
      maxBuffer: 8 * 1024 * 1024,
    });
    return locateStagedPluginRoot(extractDir);
  }

  private async swapPluginDirectory(stagedRoot: string, runDir: string): Promise<void> {
    const backupDir = path.join(runDir, 'old_backup');
    try {
      // Atomic single-FS directory swap: current version stays active until these two renames run.
      await fs.rename(this.pluginRoot, backupDir);
      try {
        await fs.rename(stagedRoot, this.pluginRoot);
      } catch (swapErr) {
        await fs.rename(backupDir, this.pluginRoot).catch(() => {});
        throw swapErr;
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== 'EXDEV') {
        throw err;
      }
      // Cross-device fallback: mirror new files atomically and remove all obsolete old-version files.
      await mirrorDirectoryClean(stagedRoot, this.pluginRoot);
    }
  }

  private async runUpgradePipeline(): Promise<UpgradeStatus> {
    const fromVersion = this.currentVersion;
    const runId = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const runDir = path.join(this.stagingBaseDir, runId);

    try {
      this.assertUpgradablePluginRoot();

      // Always verify against the latest release metadata before downloading.
      const fresh = await this.fetchLatestRelease();
      const targetVersion = fresh ? normalizeVersion(fresh.latestVersion) : fromVersion;
      if (!fresh || compareSemver(targetVersion, fromVersion) <= 0) {
        this.upgradeStatus = {
          phase: 'idle',
          currentVersion: this.currentVersion,
          targetVersion: this.currentVersion,
          pid: process.pid,
        };
        return this.getUpgradeStatus();
      }

      this.upgradeStatus = {
        phase: 'downloading',
        currentVersion: fromVersion,
        targetVersion,
        pid: process.pid,
      };

      // Clean up any leftover directories from interrupted past runs.
      await fs.mkdir(this.stagingBaseDir, { recursive: true, mode: 0o700 });
      await fs.mkdir(runDir, { recursive: true, mode: 0o700 });

      const archivePath = path.join(runDir, 'release.tar.gz');
      const extractDir = path.join(runDir, 'extracted');
      const tarballUrl = this.resolveSafeTarballUrl(fresh.tarballUrl, fresh.tagName);

      // Phase 1: Download & stage entirely outside the live plugin directory so FileTree remains usable.
      await this.downloadTarball(tarballUrl, archivePath);

      this.upgradeStatus = {
        phase: 'installing',
        currentVersion: fromVersion,
        targetVersion,
        pid: process.pid,
      };

      const stagedRoot = await this.extractTarballSafely(archivePath, extractDir);
      const installedVersion = await validateStagedRelease(stagedRoot, fromVersion);

      // Phase 2: Atomic swap into the installed plugin directory.
      await this.swapPluginDirectory(stagedRoot, runDir);

      // Phase 3: Remove old version backup & staging files immediately so zero old files remain.
      await fs.rm(runDir, { recursive: true, force: true }).catch(() => {});
      await fs.rmdir(this.stagingBaseDir).catch(() => {});

      this.currentVersion = installedVersion;
      await this.writeDiskCache({
        ...fresh,
        checkedAt: Date.now(),
        latestVersion: installedVersion,
      });
      await this.prefsStore.update({ dismissedUpdateVersion: '' }).catch(() => {});

      await this.onUpgradeInstalled?.({
        fromVersion,
        toVersion: installedVersion,
        pluginRoot: this.pluginRoot,
      });

      this.upgradeStatus = {
        phase: 'ready',
        currentVersion: installedVersion,
        targetVersion: installedVersion,
        installedVersion,
        pid: process.pid,
      };
      return this.getUpgradeStatus();
    } catch (err) {
      await fs.rm(runDir, { recursive: true, force: true }).catch(() => {});
      await fs.rmdir(this.stagingBaseDir).catch(() => {});
      const message = err instanceof Error ? err.message : String(err);
      this.upgradeStatus = {
        phase: 'error',
        currentVersion: this.currentVersion,
        targetVersion: this.upgradeStatus.targetVersion || this.currentVersion,
        pid: process.pid,
        error: message,
      };
      return this.getUpgradeStatus();
    } finally {
      this.upgradeTask = null;
    }
  }

  /**
   * Kick off a background self-upgrade and return immediately while the current
   * plugin remains untouched and usable. Repeated calls coalesce onto the active run.
   */
  startUpgrade(): UpgradeStatus {
    if (this.upgradeTask) {
      return this.getUpgradeStatus();
    }
    if (
      this.upgradeStatus.phase === 'ready' &&
      (!this.memCache?.latestVersion || compareSemver(this.memCache.latestVersion, this.currentVersion) <= 0)
    ) {
      return this.getUpgradeStatus();
    }
    this.upgradeStatus = {
      phase: 'downloading',
      currentVersion: this.currentVersion,
      targetVersion: this.memCache?.latestVersion || this.currentVersion,
      pid: process.pid,
    };
    this.upgradeTask = this.runUpgradePipeline();
    return this.getUpgradeStatus();
  }

  /** Await completion of an in-flight upgrade (primarily for deterministic testing). */
  async waitForUpgrade(): Promise<UpgradeStatus> {
    if (this.upgradeTask) {
      return this.upgradeTask;
    }
    return this.getUpgradeStatus();
  }
}
