/**
 * Native Antigravity Sidecar HTTP backend for FileTree (right-hand aux_pane).
 *
 * Runs persistently from Antigravity boot (`restart_policy: "always"`), keeps
 * static assets in memory with immutable browser caching, and serves dynamic
 * Frame-1 SSR HTML (~15 KiB) for instant opening even over Remote SSH.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';
import { createSidecarCore, SIDECAR_READ_ACTIONS } from './sidecar_core.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IMMUTABLE_CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=31536000, immutable',
};

const NO_CACHE_HTML_HEADERS = {
  'Cache-Control': 'no-cache, no-store, must-revalidate',
};

function errPayload(err: unknown): Record<string, unknown> {
  const e = err as { message?: string; code?: string };
  return {
    kind: 'error',
    code: e?.code || 'ERROR',
    message: e?.message || String(err),
  };
}

function resolveSidecarDataDir(): string {
  if (process.env.PLUGIN_DATA) {
    return path.resolve(process.env.PLUGIN_DATA);
  }
  const sharedPluginData = path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'filetree');
  if (fs.existsSync(sharedPluginData)) {
    return sharedPluginData;
  }
  if (process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR) {
    return path.resolve(process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR);
  }
  return sharedPluginData;
}

function readStaticOnce(filePath: string): string {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function shortHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 8);
}

function startSidecar(): void {
  const app = new SidecarApp();
  const dataDir = resolveSidecarDataDir();

  // Keep static templates and bundles in memory (0 syscalls on request path) and
  // support atomic hot-reload from disk right after a background self-upgrade.
  let indexTemplate = '';
  let cssContent = '';
  let jsContent = '';
  let restartPending = false;

  const registerHashedAssets = (): void => {
    const cssHash = shortHash(cssContent);
    const jsHash = shortHash(jsContent);
    const curCss = cssContent;
    const curJs = jsContent;
    app.api(
      `/styles.${cssHash}.css`,
      () => new Response(curCss, { contentType: 'text/css; charset=utf-8', headers: IMMUTABLE_CACHE_HEADERS }),
      'GET',
    );
    app.api(
      `/app.${jsHash}.js`,
      () => new Response(curJs, { contentType: 'application/javascript; charset=utf-8', headers: IMMUTABLE_CACHE_HEADERS }),
      'GET',
    );
  };

  const loadStaticBundleFromDisk = (): void => {
    indexTemplate = readStaticOnce(path.join(__dirname, 'index.html'));
    cssContent = readStaticOnce(path.join(__dirname, 'styles.css'));
    jsContent = readStaticOnce(path.join(__dirname, 'app.js'));
    registerHashedAssets();
  };

  loadStaticBundleFromDisk();

  const scheduleSelfRestart = (): void => {
    if (restartPending) return;
    restartPending = true;
    // Allow the HTTP response to flush, race app.close() against keep-alive sockets,
    // and exit cleanly so Antigravity's restart_policy="always" boots the new main.mjs.
    setTimeout(() => {
      void Promise.race([
        app.close().catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 250)),
      ]).finally(() => {
        process.exit(0);
      });
    }, 180);
  };

  const core = createSidecarCore(dataDir, {
    updateChecker: {
      onUpgradeInstalled: ({ fromVersion, toVersion }) => {
        console.log(`[filetree] upgraded on disk: v${fromVersion} -> v${toVersion}`);
        loadStaticBundleFromDisk();
        core.invalidateAssetsCache();
      },
    },
    onRestartRequested: scheduleSelfRestart,
  });

  const serveSsrPage = async () => {
    const html = await core.renderIndexHtml(indexTemplate);
    return new Response(html, {
      contentType: 'text/html; charset=utf-8',
      headers: NO_CACHE_HTML_HEADERS,
    });
  };

  // Match Antigravity builtin sidecar layout: app.page('/', ...) + GET static assets.
  // Content-hashed paths carry immutable 1-year browser cache headers (immune to query-stripping caches).
  app.page('/', serveSsrPage);
  app.page('/index.html', serveSsrPage);
  app.api(
    '/styles.css',
    () => new Response(cssContent, { contentType: 'text/css; charset=utf-8', headers: NO_CACHE_HTML_HEADERS }),
    'GET',
  );
  app.api(
    '/app.js',
    () => new Response(jsContent, { contentType: 'application/javascript; charset=utf-8', headers: NO_CACHE_HTML_HEADERS }),
    'GET',
  );

  for (const [action, fn] of Object.entries(core.handlers)) {
    const wrapped = async (data: Record<string, unknown>) => {
      const t0 = performance.now();
      try {
        const out = await fn(data ?? {});
        if (action === 'bootstrap') {
          console.log(`[filetree] bootstrap -> ${String(out.root || '')} (${(performance.now() - t0).toFixed(1)}ms)`);
        }
        return out;
      } catch (err) {
        const payload = errPayload(err);
        console.error(`[filetree] ${action} error: ${String(payload.message)}`);
        return new Response(JSON.stringify(payload), {
          contentType: 'application/json; charset=utf-8',
          status: 400,
        });
      }
    };

    app.api(`/api/${action}`, wrapped, 'POST');
    if (SIDECAR_READ_ACTIONS.has(action)) {
      app.api(`/api/${action}`, wrapped, 'GET');
    }
  }

  // Warm workspace + root listing cache eagerly as soon as the sidecar starts at boot.
  void core.warmBootstrapNow().catch((err) => {
    console.error(`[filetree] warm bootstrap failed: ${err instanceof Error ? err.message : String(err)}`);
  });

  void app.run();
}

function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(__filename);
  }
}

if (isMainModule()) {
  startSidecar();
}
