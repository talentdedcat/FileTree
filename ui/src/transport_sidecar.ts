/**
 * Zero-dependency loopback HTTP transport for the Antigravity native Sidecar UI.
 *
 * Uses GET for all read operations (matching Antigravity's built-in swarm_board
 * sidecar so reads bypass token auth and avoid CORS preflight) and POST with
 * X-Sidecar-Token via window.sidecar.fetch for write/mutation operations.
 * Fires initial bootstrap immediately at t=0ms without waiting on workspace push.
 */

import {
  fileUriToPath,
  pathToFileUri,
  triggerBrowserDownload,
  tryOpenNativeSavePicker,
  writeBlobToHandle,
  type ChatAttachPayload,
  type DownloadOptions,
  type DownloadResult,
  type FileTreeTransport,
  type SendToChatResult,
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
  agent?: {
    sendMessage?: (message: string, convId?: string) => Promise<unknown>;
  };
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
  'list_subfolders',
  'read_file',
  'search',
  'git_changed',
  'git_diff',
  'explain_ignore',
]);

const REQUEST_TIMEOUT_MS = 10_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;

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

function buildCommentRequest(id: string, payload: ChatAttachPayload, conversationId?: string | null): ArtifactCommentRequest {
  const hasSelection = Boolean(payload.selection && payload.selection.trim());
  const rawSnippet = hasSelection
    ? payload.selection!.slice(0, 16_000)
    : (payload.content ?? '').slice(0, 16_000);
  const selectionText = rawSnippet
    ? rawSnippet.split('\n').slice(0, 160).join('\n')
    : `[${payload.fileKind} file: ${payload.relPath} (${payload.size} bytes)]`;
  const rangeTag = payload.lineRange ? `:${payload.lineRange[0]}-${payload.lineRange[1]}` : '';
  const comment = payload.lineRange
    ? `File context: ${payload.absPath} (lines ${payload.lineRange[0]}-${payload.lineRange[1]})`
    : `File context: ${payload.absPath}`;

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
  const attachedByPath = new Map<string, { id: string; sig: string }>();
  const pathByCommentId = new Map<string, string>();
  let attachedChangeCb: (() => void) | null = null;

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

    canSendToChat(): boolean {
      return Boolean(sidecar()?.agent?.sendMessage && sidecar()?.conversationId);
    },

    canOpenNativeFile(): boolean {
      return window.parent !== window && Boolean(sidecar()?.ui?.toggleAuxPane);
    },

    getAttachedPaths(): ReadonlySet<string> {
      return new Set(attachedByPath.keys());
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

    async sendToChat(message: string): Promise<SendToChatResult> {
      const sendFn = sidecar()?.agent?.sendMessage;
      const convId = sidecar()?.conversationId;
      if (!sendFn || !convId) {
        return { ok: false, error: 'No active Antigravity conversation bound to this pane.' };
      }
      try {
        const res = (await sendFn(message, convId)) as { error?: string } | undefined;
        if (res && typeof res.error === 'string' && res.error) {
          return { ok: false, error: res.error };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },

    async toggleAttachToChat(payload: ChatAttachPayload): Promise<'attached' | 'updated' | 'detached' | 'unsupported'> {
      const ui = sidecar()?.ui;
      if (window.parent === window || !ui?.addArtifactComment) {
        return 'unsupported';
      }

      const id = `filetree:${payload.absPath}`;
      const req = buildCommentRequest(id, payload, sidecar()?.conversationId);
      const sig = `${req.pageTitle}\0${req.selection.slice(0, 256)}\0${req.selection.length}`;
      const existing = attachedByPath.get(payload.absPath);

      if (existing) {
        if (existing.sig !== sig && ui.replaceArtifactComment) {
          ui.replaceArtifactComment(req);
          attachedByPath.set(payload.absPath, { id, sig });
          attachedChangeCb?.();
          return 'updated';
        }
        if (ui.removeArtifactComment) {
          ui.removeArtifactComment(existing.id);
          attachedByPath.delete(payload.absPath);
          pathByCommentId.delete(existing.id);
          attachedChangeCb?.();
          return 'detached';
        }
      }

      ui.addArtifactComment(req);
      attachedByPath.set(payload.absPath, { id, sig });
      pathByCommentId.set(id, payload.absPath);
      attachedChangeCb?.();
      return 'attached';
    },

    async downloadEntry(root: string, relPath: string, opts?: DownloadOptions): Promise<DownloadResult> {
      const fallbackName =
        opts?.filename || relPath.split('/').filter(Boolean).pop() || root.split('/').filter(Boolean).pop() || 'download';

      // Call native OS Save As picker immediately inside click gesture if requested and allowed by host.
      let pickerHandle: Awaited<ReturnType<typeof tryOpenNativeSavePicker>> = null;
      if (opts?.preferSavePicker !== false) {
        pickerHandle = await tryOpenNativeSavePicker(fallbackName);
        if (pickerHandle === 'cancelled') {
          return { filename: fallbackName, isArchive: fallbackName.endsWith('.zip'), via: 'picker', cancelled: true };
        }
      }

      if (opts?.inlineContent !== undefined && opts.filename) {
        const blob = new Blob([opts.inlineContent], { type: opts.mimeType || 'text/plain; charset=utf-8' });
        if (pickerHandle) {
          await writeBlobToHandle(pickerHandle, blob);
          return { filename: pickerHandle.name || opts.filename, isArchive: false, via: 'picker' };
        }
        triggerBrowserDownload(blob, opts.filename);
        return { filename: opts.filename, isArchive: false, via: 'browser' };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
      try {
        const fetcher = sidecar()?.fetch
          ? sidecar()!.fetch!.bind(sidecar()!)
          : (url: string, init?: RequestInit) => fetch(url, init);
        const url = `/api/download${buildQueryString({ root, relPath })}`;
        const res = await fetcher(url, { method: 'GET', signal: controller.signal });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as Record<string, unknown>;
          throw new Error(String(errData.message || errData.error || `HTTP ${res.status}`));
        }
        const blob = await res.blob();
        const headerName = res.headers.get('X-FileTree-Filename');
        const filename = opts?.filename || (headerName ? decodeURIComponent(headerName) : fallbackName);
        const isArchive = res.headers.get('X-FileTree-Archive') === '1' || filename.endsWith('.zip');
        if (pickerHandle) {
          await writeBlobToHandle(pickerHandle, blob);
          return { filename: pickerHandle.name || filename, isArchive, via: 'picker' };
        }
        triggerBrowserDownload(blob, filename);
        return { filename, isArchive, via: 'browser' };
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          throw new Error('Download timed out');
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    },

    setTabTitle(title: string | null): void {
      sidecar()?.ui?.setTabTitle?.(title);
    },

    async connect(handlers: TransportHandlers): Promise<void> {
      attachedChangeCb = handlers.onAttachedChange;
      syncSidecarTheme();
      new MutationObserver(() => syncSidecarTheme()).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style'],
      });

      // Keep local attached badges synchronized when the user sends or dismisses a chip in the composer.
      sidecar()?.ui?.onArtifactCommentRemoved?.((removedId: string) => {
        const absPath = pathByCommentId.get(removedId);
        if (absPath) {
          pathByCommentId.delete(removedId);
          attachedByPath.delete(absPath);
          handlers.onAttachedChange();
        }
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
