/**
 * Lightweight, privacy-safe GitHub Release update checker for FileTree.
 *
 * Reads the current plugin version and repository slug from plugin.json,
 * checks GitHub's public `/releases/latest` endpoint asynchronously with a
 * 6-hour disk cache (`${dataDir}/update_cache.json`), and never blocks startup
 * or throws in offline/restricted environments.
 */

import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PrefsStore } from './prefs.js';
import type { UpdateCheckResult } from './types.js';

const CHECK_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FETCH_TIMEOUT_MS = 4500;
const MAX_NOTES_CHARS = 1200;
const FALLBACK_REPO_SLUG = 'talentdedcat/FileTree';
const FALLBACK_VERSION = '1.2.0';

const DEFAULT_PLUGIN_JSON_PATH = import.meta.url.startsWith('file://')
  ? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugin.json')
  : '';

interface PersistedUpdateCache {
  repoSlug: string;
  checkedAt: number;
  latestVersion: string;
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

function readPluginMeta(pluginJsonPath: string): { version: string; repoSlug: string } {
  if (pluginJsonPath) {
    try {
      const doc = JSON.parse(fsSync.readFileSync(pluginJsonPath, 'utf8')) as {
        version?: unknown;
        repository?: unknown;
        homepage?: unknown;
      };
      const version = typeof doc.version === 'string' && doc.version.trim() ? doc.version.trim() : FALLBACK_VERSION;
      const repoSlug = parseGitHubRepoSlug(doc.repository) || parseGitHubRepoSlug(doc.homepage) || FALLBACK_REPO_SLUG;
      return { version, repoSlug };
    } catch {
      // Fall back to defaults below.
    }
  }
  return { version: FALLBACK_VERSION, repoSlug: FALLBACK_REPO_SLUG };
}

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, '');
}

function buildUpdateCommand(repoSlug: string): string {
  return `agy plugin uninstall filetree && agy plugin install https://github.com/${repoSlug}`;
}

export interface UpdateCheckerOptions {
  pluginJsonPath?: string;
  currentVersion?: string;
  repoSlug?: string;
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  ttlMs?: number;
}

/**
 * Cached, rate-limit-friendly GitHub Release checker scoped to a plugin data directory.
 */
export class UpdateChecker {
  private readonly cachePath: string;
  private readonly currentVersion: string;
  private readonly repoSlug: string;
  private readonly apiBaseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly ttlMs: number;
  private memCache: PersistedUpdateCache | null = null;
  private inFlight: Promise<PersistedUpdateCache | null> | null = null;

  constructor(
    private readonly dataDir: string,
    private readonly prefsStore: PrefsStore,
    opts?: UpdateCheckerOptions,
  ) {
    this.cachePath = path.join(dataDir, 'update_cache.json');
    const meta = readPluginMeta(opts?.pluginJsonPath ?? DEFAULT_PLUGIN_JSON_PATH);
    this.currentVersion = normalizeVersion(opts?.currentVersion ?? meta.version);
    this.repoSlug = opts?.repoSlug ?? meta.repoSlug;
    this.apiBaseUrl = (opts?.apiBaseUrl ?? 'https://api.github.com').replace(/\/+$/, '');
    this.fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
    this.ttlMs = opts?.ttlMs ?? CHECK_TTL_MS;
  }

  private buildResultFromCache(
    cache: PersistedUpdateCache,
    dismissedVersion: string,
  ): UpdateCheckResult {
    const latest = normalizeVersion(cache.latestVersion);
    const isNewer = Boolean(latest) && compareSemver(latest, this.currentVersion) > 0;
    const dismissed = isNewer && normalizeVersion(dismissedVersion) === latest;
    return {
      status: isNewer ? 'update_available' : 'up_to_date',
      currentVersion: this.currentVersion,
      latestVersion: latest || this.currentVersion,
      releaseName: cache.releaseName || (latest ? `v${latest}` : `v${this.currentVersion}`),
      releaseUrl: cache.releaseUrl || `https://github.com/${this.repoSlug}/releases`,
      releaseNotes: cache.releaseNotes || '',
      publishedAt: cache.publishedAt || '',
      checkedAt: cache.checkedAt,
      dismissed,
      updateCommand: buildUpdateCommand(this.repoSlug),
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
        this.memCache = {
          repoSlug: doc.repoSlug,
          checkedAt: doc.checkedAt,
          latestVersion: doc.latestVersion,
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
          // Repository has no published releases yet: treat as up to date.
          const empty: PersistedUpdateCache = {
            repoSlug: this.repoSlug,
            checkedAt: Date.now(),
            latestVersion: this.currentVersion,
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
        const tag = typeof doc.tag_name === 'string' ? normalizeVersion(doc.tag_name) : '';
        if (!tag) {
          throw new Error('Missing tag_name in GitHub release response.');
        }
        const rawUrl = typeof doc.html_url === 'string' ? doc.html_url.trim() : '';
        const safeUrl = rawUrl.startsWith('https://github.com/')
          ? rawUrl
          : `https://github.com/${this.repoSlug}/releases/tag/v${tag}`;
        const rawNotes = typeof doc.body === 'string' ? doc.body.trim() : '';
        const cache: PersistedUpdateCache = {
          repoSlug: this.repoSlug,
          checkedAt: Date.now(),
          latestVersion: tag,
          releaseName: typeof doc.name === 'string' && doc.name.trim() ? doc.name.trim() : `v${tag}`,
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
    const updateCommand = buildUpdateCommand(this.repoSlug);

    if (!force && !prefs.autoCheckUpdates) {
      return {
        status: 'disabled',
        currentVersion: this.currentVersion,
        latestVersion: this.currentVersion,
        releaseName: `v${this.currentVersion}`,
        releaseUrl: fallbackUrl,
        releaseNotes: '',
        publishedAt: '',
        checkedAt: 0,
        dismissed: false,
        updateCommand,
      };
    }

    const existing = await this.readDiskCache();
    if (!force && existing && Date.now() - existing.checkedAt < this.ttlMs) {
      return this.buildResultFromCache(existing, prefs.dismissedUpdateVersion);
    }

    try {
      const fresh = await this.fetchLatestRelease();
      if (fresh) {
        return this.buildResultFromCache(fresh, prefs.dismissedUpdateVersion);
      }
    } catch (err) {
      if (!force && existing) {
        return this.buildResultFromCache(existing, prefs.dismissedUpdateVersion);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: 'error',
        currentVersion: this.currentVersion,
        latestVersion: existing ? normalizeVersion(existing.latestVersion) : this.currentVersion,
        releaseName: existing?.releaseName || `v${this.currentVersion}`,
        releaseUrl: existing?.releaseUrl || fallbackUrl,
        releaseNotes: existing?.releaseNotes || '',
        publishedAt: existing?.publishedAt || '',
        checkedAt: existing?.checkedAt || 0,
        dismissed: false,
        updateCommand,
        error: msg,
      };
    }

    return {
      status: 'up_to_date',
      currentVersion: this.currentVersion,
      latestVersion: this.currentVersion,
      releaseName: `v${this.currentVersion}`,
      releaseUrl: fallbackUrl,
      releaseNotes: '',
      publishedAt: '',
      checkedAt: Date.now(),
      dismissed: false,
      updateCommand,
    };
  }
}
