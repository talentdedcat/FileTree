/**
 * Zero-dependency loopback HTTP transport for the Antigravity native Sidecar UI.
 *
 * Uses GET for all read operations (matching Antigravity's built-in swarm_board
 * sidecar so reads bypass token auth and avoid CORS preflight) and POST with
 * X-Sidecar-Token via window.sidecar.fetch for write/mutation operations.
 * Fires initial bootstrap immediately at t=0ms without waiting on workspace push.
 */

import { fileUriToPath, pathToFileUri, type FileTreeTransport, type TransportHandlers } from './transport.js';
import type { FileReadResult } from './types.js';

interface SidecarBridge {
  conversationId?: string | null;
  fetch?: (url: string, options?: RequestInit) => Promise<Response>;
  getWorkspaceUris?: () => Promise<string[]>;
  onWorkspaceChange?: (listener: (uris: string[]) => void) => () => void;
  ui?: {
    toggleAuxPane?: (req: Record<string, unknown>) => void;
    addArtifactComment?: (req: Record<string, unknown>) => void;
    setTabTitle?: (title: string | null) => void;
  };
}

declare global {
  interface Window {
    sidecar?: SidecarBridge;
  }
}

const READ_ACTIONS = new Set([
  'bootstrap',
  'list_dir',
  'read_file',
  'search',
  'git_changed',
  'git_diff',
  'explain_ignore',
]);

const REQUEST_TIMEOUT_MS = 10_000;

function syncSidecarTheme(): void {
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--background, #f7f7f8)';
  document.documentElement.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  const nums = (c.match(/[\d.]+/g) || []).map(Number);
  if (nums.length < 3) return;
  const scale = c.startsWith('color(') ? 1 : 255;
  const [r, g, b] = nums.slice(0, 3).map((v) => v / scale);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const theme = lum < 0.5 ? 'dark' : 'light';
  if (document.documentElement.dataset.theme !== theme) {
    document.documentElement.dataset.theme = theme;
  }
}

function buildQueryString(params: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function createSidecarTransport(): FileTreeTransport {
  const sidecar = () => window.sidecar;

  async function requestJson<T>(action: string, params: Record<string, unknown>): Promise<T> {
    const isRead = READ_ACTIONS.has(action);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const fetcher = sidecar()?.fetch
        ? sidecar()!.fetch!.bind(sidecar()!)
        : (url: string, init?: RequestInit) => fetch(url, init);

      let res: Response;
      if (isRead) {
        const url = `/api/${action}${buildQueryString(params ?? {})}`;
        res = await fetcher(url, { method: 'GET', signal: controller.signal });
      } else {
        res = await fetcher(`/api/${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params ?? {}),
          signal: controller.signal,
        });
      }

      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || data.kind === 'error' || typeof data.error === 'string') {
        const msg = String(data.message || data.error || `HTTP ${res.status}`);
        const err = new Error(msg);
        (err as Error & { code?: string }).code = typeof data.code === 'string' ? data.code : 'ERROR';
        throw err;
      }
      return data as T;
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        throw new Error(`Request timed out (${action})`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    mode: 'sidecar',

    canAttachToChat(): boolean {
      return Boolean(sidecar()?.ui?.addArtifactComment);
    },

    call<T = Record<string, unknown>>(action: string, params: Record<string, unknown>): Promise<T> {
      return requestJson<T>(action, params);
    },

    async openNativeFile(absPath: string): Promise<boolean> {
      const fn = sidecar()?.ui?.toggleAuxPane;
      if (!fn) return false;
      fn({ tabType: 'fileView', uri: pathToFileUri(absPath) });
      return true;
    },

    async attachFileToChat(file: FileReadResult): Promise<void> {
      const fn = sidecar()?.ui?.addArtifactComment;
      if (!fn) return;
      const snippet = (file.content ?? '').slice(0, 12_000);
      fn({
        uri: pathToFileUri(file.absPath),
        pageTitle: file.relPath,
        selection: snippet ? snippet.split('\n').slice(0, 60).join('\n') : undefined,
        comment: `Referencing file ${file.relPath}`,
        sidecarViewLink: 'sidecar://filetree/explorer/',
      });
    },

    setTabTitle(title: string | null): void {
      sidecar()?.ui?.setTabTitle?.(title);
    },

    async connect(handlers: TransportHandlers): Promise<void> {
      syncSidecarTheme();
      new MutationObserver(() => syncSidecarTheme()).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style'],
      });
      handlers.onCapabilitiesChange();

      let lastPushedRoot = '';
      const handleWorkspaceUris = (uris: string[]) => {
        const first = uris.map(fileUriToPath).find((p): p is string => Boolean(p));
        if (first && first !== lastPushedRoot) {
          lastPushedRoot = first;
          handlers.onWorkspaceChange(first);
        }
      };

      // Subscribe to live conversation workspace updates without blocking initial paint.
      sidecar()?.onWorkspaceChange?.(handleWorkspaceUris);
      if (sidecar()?.getWorkspaceUris) {
        void sidecar()!.getWorkspaceUris!().then(handleWorkspaceUris).catch(() => {});
      }

      // Fire immediate GET /api/bootstrap at t=0ms (hits pre-warmed server cache in <2ms).
      try {
        const payload = await requestJson<Record<string, unknown>>('bootstrap', {});
        if (typeof payload.root === 'string' && !lastPushedRoot) {
          lastPushedRoot = payload.root;
        }
        handlers.onBootstrap(payload);
      } catch (err) {
        handlers.onError(err instanceof Error ? err.message : String(err));
      }
    },
  };
}
