/**
 * Zero-dependency loopback HTTP transport for the Antigravity native Sidecar UI.
 *
 * Uses GET for read operations (bypassing token auth and CORS preflight, matching
 * Antigravity's built-in swarm_board sidecar) and POST with X-Sidecar-Token via
 * window.sidecar.fetch for mutations and large payloads. Consumes server-inlined
 * SSR bootstrap data synchronously on Frame 1 for instant 0 ms first paint.
 */

import { hasLocale, installLocale, type RawLocale } from './i18n.js';
import {
  fileUriToPath,
  pathToFileUri,
  type ChatAttachPayload,
  type FileTreeTransport,
  type TransportHandlers,
} from './transport.js';

interface ArtifactCommentRequest {
  id?: string;
  uri: string;
  comment: string;
  selection: string;
  pageTitle: string;
  sidecarViewLink?: string;
  fallbackConversationId?: string;
}

interface SidecarBridge {
  conversationId?: string | null;
  fetch?: (url: string, options?: RequestInit) => Promise<Response>;
  getWorkspaceUris?: () => Promise<string[]>;
  onWorkspaceChange?: (listener: (uris: string[]) => void) => () => void;
  ui?: {
    toggleAuxPane?: (req: Record<string, unknown>) => void;
    addArtifactComment?: (req: ArtifactCommentRequest) => void;
    replaceArtifactComment?: (req: ArtifactCommentRequest) => void;
    removeArtifactComment?: (id: string) => void;
    onArtifactCommentRemoved?: (listener: (id: string) => void) => () => void;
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
  'git_sync',
  'git_diff',
  'git_branches',
  'explain_ignore',
  'ui_assets',
  'check_update',
  'upgrade_status',
  'version',
]);

const REQUEST_TIMEOUT_MS = 10_000;
const TURN_RESET_BLUR_MS = 3500;

function syncSidecarTheme(): void {
  const hostBg = document.documentElement.style.getPropertyValue('--background').trim();
  let theme: 'dark' | 'light';
  if (!hostBg) {
    theme = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } else {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--background)';
    document.documentElement.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    const nums = (c.match(/[\d.]+/g) || []).map(Number);
    if (nums.length < 3) return;
    const scale = c.startsWith('color(') ? 1 : 255;
    const [r, g, b] = nums.slice(0, 3).map((v) => v / scale);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    theme = lum < 0.5 ? 'dark' : 'light';
  }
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

function buildCommentRequest(
  id: string,
  payload: ChatAttachPayload,
  conversationId?: string | null,
): ArtifactCommentRequest {
  const hasSelection = Boolean(payload.selection && payload.selection.trim());
  const rangeTag = payload.lineRange ? `:${payload.lineRange[0]}-${payload.lineRange[1]}` : '';
  // Pure path plus optional selected lines; never inject command or prompt text.
  const selectionText = hasSelection
    ? payload.selection!.slice(0, 4000).split('\n').slice(0, 80).join('\n')
    : `@${payload.relPath}`;
  const comment = payload.lineRange
    ? `${payload.absPath}:${payload.lineRange[0]}-${payload.lineRange[1]}`
    : payload.absPath;

  return {
    id,
    uri: pathToFileUri(payload.absPath),
    pageTitle: `${payload.relPath}${rangeTag}`,
    selection: selectionText,
    comment,
    sidecarViewLink: 'sidecar://filetree/explorer/',
    ...(conversationId ? { fallbackConversationId: conversationId } : {}),
  };
}

export function createSidecarTransport(): FileTreeTransport {
  const sidecar = () => window.sidecar;
  const attachedItems = new Map<string, { id: string; sig: string }>();
  const keyByCommentId = new Map<string, string>();
  let attachedChangeCb: (() => void) | null = null;
  let lastBlurAt = 0;
  let staleBatch = false;
  let blurredSinceLastCite = false;

  window.addEventListener('blur', () => {
    if (attachedItems.size > 0) {
      lastBlurAt = Date.now();
      blurredSinceLastCite = true;
    }
  });
  window.addEventListener('focus', () => {
    if (lastBlurAt > 0 && Date.now() - lastBlurAt >= TURN_RESET_BLUR_MS) {
      staleBatch = true;
      attachedChangeCb?.();
    }
    lastBlurAt = 0;
  });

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
      return window.parent !== window && Boolean(sidecar()?.ui?.addArtifactComment);
    },

    canOpenNativeFile(): boolean {
      return window.parent !== window && Boolean(sidecar()?.ui?.toggleAuxPane);
    },

    getAttachedCount(): number {
      return staleBatch ? 0 : attachedItems.size;
    },

    async clearAttachedChat(): Promise<void> {
      if (attachedItems.size === 0) return;
      const removeFn = sidecar()?.ui?.removeArtifactComment;
      if (removeFn) {
        for (const item of attachedItems.values()) {
          removeFn(item.id);
        }
      }
      attachedItems.clear();
      keyByCommentId.clear();
      staleBatch = false;
      blurredSinceLastCite = false;
      attachedChangeCb?.();
    },

    call<T = Record<string, unknown>>(action: string, params: Record<string, unknown>): Promise<T> {
      return requestJson<T>(action, params);
    },

    async openNativeFile(absPath: string): Promise<boolean> {
      if (window.parent === window) return false;
      const fn = sidecar()?.ui?.toggleAuxPane;
      if (!fn) return false;
      fn({ tabType: 'fileView', uri: pathToFileUri(absPath) });
      return true;
    },

    async citeToChat(
      payload: ChatAttachPayload,
    ): Promise<'attached' | 'updated' | 'already_present' | 'copied' | 'unsupported'> {
      const ui = sidecar()?.ui;
      if (window.parent === window || !ui?.addArtifactComment) {
        return 'copied';
      }

      if (staleBatch) {
        attachedItems.clear();
        keyByCommentId.clear();
        staleBatch = false;
        blurredSinceLastCite = false;
      }

      const rangeTag = payload.lineRange ? `:${payload.lineRange[0]}-${payload.lineRange[1]}` : '';
      const key = `${payload.absPath}${rangeTag}`;
      const id = `filetree:${key}`;
      const req = buildCommentRequest(id, payload, sidecar()?.conversationId);
      const sig = `${req.pageTitle}\0${req.selection.length}\0${req.selection.slice(0, 256)}`;
      const existing = attachedItems.get(key);

      if (existing) {
        if (existing.sig !== sig) {
          if (ui.replaceArtifactComment) {
            ui.replaceArtifactComment(req);
          } else {
            ui.addArtifactComment(req);
          }
          attachedItems.set(key, { id, sig });
          keyByCommentId.set(id, key);
          blurredSinceLastCite = false;
          attachedChangeCb?.();
          return 'updated';
        }
        if (blurredSinceLastCite) {
          blurredSinceLastCite = false;
          ui.addArtifactComment(req);
          attachedChangeCb?.();
          return 'attached';
        }
        return 'already_present';
      }

      ui.addArtifactComment(req);
      attachedItems.set(key, { id, sig });
      keyByCommentId.set(id, key);
      blurredSinceLastCite = false;
      attachedChangeCb?.();
      return 'attached';
    },

    setTabTitle(title: string | null): void {
      if (window.parent === window) return;
      sidecar()?.ui?.setTabTitle?.(title);
    },

    async connect(handlers: TransportHandlers): Promise<void> {
      attachedChangeCb = handlers.onAttachedChange;

      syncSidecarTheme();
      const styleObserver = new MutationObserver(() => syncSidecarTheme());
      styleObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
      window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', syncSidecarTheme);

      sidecar()?.ui?.onArtifactCommentRemoved?.((removedId) => {
        const key = keyByCommentId.get(removedId);
        if (key) {
          keyByCommentId.delete(removedId);
          attachedItems.delete(key);
          attachedChangeCb?.();
        }
      });

      handlers.onCapabilitiesChange();

      // Subscribe to host workspace changes so switching projects follows automatically.
      let lastPushedWorkspace = '';
      sidecar()?.onWorkspaceChange?.((uris) => {
        const nextPath = fileUriToPath(uris?.[0] ?? '');
        if (nextPath && nextPath !== lastPushedWorkspace) {
          lastPushedWorkspace = nextPath;
          handlers.onWorkspaceChange(nextPath);
        }
      });

      // Consume server-inlined SSR bootstrap payload synchronously on Frame 1 (0 ms wait).
      const preboot = (window as unknown as { __FILETREE_BOOT__?: Record<string, unknown> | null }).__FILETREE_BOOT__;
      if (preboot && (preboot.kind === 'bootstrap' || preboot.kind === 'root_state')) {
        const prebootWasStale = Boolean(preboot._stale);
        (window as unknown as { __FILETREE_BOOT__?: null }).__FILETREE_BOOT__ = null;
        if (typeof preboot.root === 'string' && preboot.root) {
          lastPushedWorkspace = preboot.root;
        }
        handlers.onBootstrap(preboot);
        if (prebootWasStale) {
          handlers.onStaleRefresh?.();
        }
        return;
      }

      // Fallback when opened without SSR pre-hydration (e.g. static HTML preview).
      handlers.onLoading();
      try {
        const [payload] = await Promise.all([
          requestJson<Record<string, unknown>>('bootstrap', {}),
          !hasLocale('zh') && !hasLocale('en')
            ? requestJson<{ lang: 'zh' | 'en'; raw: RawLocale }>('ui_assets', { kind: 'lang', lang: 'zh' })
                .then((res) => {
                  if (res.raw) installLocale(res.lang || 'zh', res.raw);
                })
                .catch(() => {})
            : Promise.resolve(),
        ]);
        if (typeof payload.root === 'string' && payload.root) {
          lastPushedWorkspace = payload.root;
        }
        handlers.onBootstrap(payload);
      } catch (err) {
        handlers.onError(err instanceof Error ? err.message : String(err));
      }
    },
  };
}
