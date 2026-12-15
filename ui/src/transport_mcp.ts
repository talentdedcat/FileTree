/**
 * MCP App transport using @modelcontextprotocol/ext-apps with eager self-bootstrap
 * fallback, sequential multi-file/selection updateModelContext pills, and host-first
 * file downloads.
 */

import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import {
  pathToFileUri,
  triggerBrowserDownload,
  tryOpenNativeSavePicker,
  writeBlobToHandle,
  type ChatAttachPayload,
  type DownloadOptions,
  type DownloadResult,
  type FileTreeTransport,
  type TransportHandlers,
} from './transport.js';

const ACTION_TO_TOOL: Record<string, string> = {
  bootstrap: 'app_bootstrap',
  switch_root: 'app_switch_root',
  list_dir: 'app_list_dir',
  read_file: 'app_read_file',
  write_file: 'app_write_file',
  create_entry: 'app_create_entry',
  rename_entry: 'app_rename_entry',
  duplicate_entry: 'app_duplicate_entry',
  delete_entry: 'app_delete_entry',
  search: 'app_search',
  git_changed: 'app_git_changed',
  git_diff: 'app_git_diff',
  explain_ignore: 'app_explain_ignore',
  save_prefs: 'app_save_prefs',
  download_entry: 'app_download_entry',
  prepare_download_link: 'app_prepare_download_link',
};

function applyTheme(theme: string | undefined): void {
  if (theme === 'dark' || theme === 'light') {
    applyDocumentTheme(theme);
    document.documentElement.dataset.theme = theme;
  }
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function isMethodNotFoundError(err: unknown): boolean {
  const e = err as { code?: number; message?: string };
  if (e?.code === -32601) return true;
  const msg = String(e?.message || err || '').toLowerCase();
  return msg.includes('-32601') || msg.includes('method not found') || msg.includes('not supported');
}

export function createMcpTransport(): FileTreeTransport {
  const app = new App({ name: 'FileTree', version: '1.2.0' }, {});
  let canUpdateContext = false;
  let canSendMessage = false;
  let canHostDownload = false;
  let canOpenLinks = false;
  let hostDownloadUnsupported = false;
  let receivedBootstrap = false;

  // Ordered map keyed by `${absPath}${rangeTag}` for the active turn's sequential citations.
  // Automatically starts a fresh batch after the user spends time away in the chat composer
  // so old turns' files never reappear permanently.
  const attachedItems = new Map<string, { absPath: string; sig: string; label: string; body: string }>();
  let attachedChangeCb: (() => void) | null = null;
  let lastBlurAt = 0;
  let staleBatch = false;
  let blurredSinceLastCite = false;
  const TURN_RESET_BLUR_MS = 3500;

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

  async function callTool<T = Record<string, unknown>>(action: string, params: Record<string, unknown>): Promise<T> {
    const toolName = ACTION_TO_TOOL[action] ?? `app_${action}`;
    const result = await app.callServerTool({ name: toolName, arguments: params });
    const sc = (result.structuredContent ?? {}) as Record<string, unknown>;
    if (result.isError || sc.kind === 'error') {
      const firstBlock = result.content?.[0];
      const fallbackText =
        firstBlock && firstBlock.type === 'text' && typeof firstBlock.text === 'string'
          ? firstBlock.text
          : 'Tool call failed';
      const message = typeof sc.message === 'string' && sc.message ? sc.message : fallbackText;
      const err = new Error(message);
      (err as Error & { code?: string }).code = typeof sc.code === 'string' ? sc.code : 'ERROR';
      throw err;
    }
    return sc as T;
  }

  async function syncModelContext(): Promise<void> {
    const content = [...attachedItems.values()].map((item) => ({
      type: 'text' as const,
      text: item.body,
      _meta: { 'com.google.antigravity/ui': { label: item.label } },
    })) as unknown as Array<{ type: 'text'; text: string }>;
    await app.updateModelContext({ content });
  }

  async function tryHostDownload(resource: { uri: string; mimeType: string; text?: string; blob?: string }): Promise<'ok' | 'cancelled' | 'unsupported'> {
    if (hostDownloadUnsupported) return 'unsupported';
    try {
      const res = await app.downloadFile({
        contents: [
          {
            type: 'resource',
            resource: resource as { uri: string; mimeType: string; text: string } | { uri: string; mimeType: string; blob: string },
          },
        ],
      });
      if (res?.isError) return 'cancelled';
      canHostDownload = true;
      return 'ok';
    } catch (err) {
      if (isMethodNotFoundError(err) || !canHostDownload) {
        hostDownloadUnsupported = true;
        return 'unsupported';
      }
      return 'unsupported';
    }
  }

  return {
    mode: 'mcp',

    canAttachToChat(): boolean {
      return canUpdateContext;
    },

    canOpenNativeFile(): boolean {
      return canUpdateContext || canSendMessage;
    },

    getAttachedCount(): number {
      return staleBatch ? 0 : attachedItems.size;
    },

    async clearAttachedChat(): Promise<void> {
      if (attachedItems.size === 0) return;
      attachedItems.clear();
      staleBatch = false;
      blurredSinceLastCite = false;
      if (canUpdateContext) {
        await syncModelContext();
      }
      attachedChangeCb?.();
    },

    call: callTool,

    async openNativeFile(absPath: string): Promise<boolean> {
      try {
        const res = await app.request(
          {
            method: 'com.google.antigravity/toggle-aux-pane',
            params: { tabType: 'fileView', uri: pathToFileUri(absPath) },
          },
          z.object({ isError: z.boolean().optional() }).passthrough(),
        );
        return !res?.isError;
      } catch {
        return false;
      }
    },

    async citeToChat(
      payload: ChatAttachPayload,
    ): Promise<'attached' | 'updated' | 'already_present' | 'unsupported'> {
      if (!canUpdateContext) return 'unsupported';

      // Start a clean batch if the user returned after spending time in the chat composer
      // (without clearing the composer unsolicited until they actively cite something new).
      if (staleBatch) {
        attachedItems.clear();
        staleBatch = false;
        blurredSinceLastCite = false;
      }

      const hasSel = Boolean(payload.selection && payload.selection.trim());
      const rangeTag = payload.lineRange ? `:${payload.lineRange[0]}-${payload.lineRange[1]}` : '';
      const key = `${payload.absPath}${rangeTag}`;
      const label = `${payload.relPath}${rangeTag}`;
      const ext = payload.name.includes('.') ? payload.name.slice(payload.name.lastIndexOf('.') + 1).toLowerCase() : '';
      // Pure path + optional selected snippet; never inject prompt/command text.
      const body = hasSel
        ? `@${payload.relPath}${rangeTag}\nPath: ${payload.absPath}${rangeTag}\n\`\`\`${ext}\n${payload.selection!.slice(0, 12_000)}\n\`\`\``
        : `@${payload.relPath}\nPath: ${payload.absPath}`;
      const sig = `${label}\0${body.length}\0${body.slice(0, 256)}`;

      const existing = attachedItems.get(key);
      if (existing) {
        if (existing.sig !== sig) {
          attachedItems.set(key, { absPath: payload.absPath, sig, label, body });
          blurredSinceLastCite = false;
          await syncModelContext();
          attachedChangeCb?.();
          return 'updated';
        }
        // If the user briefly left FileTree (e.g., dismissed this pill or quickly sent a message)
        // and explicitly clicks cite on the same target again, re-sync idempotently so it reappears
        // when missing without duplicating if still present.
        if (blurredSinceLastCite) {
          blurredSinceLastCite = false;
          await syncModelContext();
          attachedChangeCb?.();
          return 'attached';
        }
        // Already present in the active batch: skip duplicate addition without removing it.
        return 'already_present';
      }

      attachedItems.set(key, { absPath: payload.absPath, sig, label, body });
      blurredSinceLastCite = false;
      await syncModelContext();
      attachedChangeCb?.();
      return 'attached';
    },

    async downloadEntry(root: string, relPath: string, opts?: DownloadOptions): Promise<DownloadResult> {
      const fallbackName =
        opts?.filename || relPath.split('/').filter(Boolean).pop() || root.split('/').filter(Boolean).pop() || 'download';

      // 1. Prefer host-native ui/download-file when the host advertises it.
      if (canHostDownload && !hostDownloadUnsupported) {
        if (opts?.inlineContent !== undefined && opts.filename) {
          const mimeType = opts.mimeType || 'text/plain; charset=utf-8';
          const hostOutcome = await tryHostDownload({
            uri: `file:///${encodeURIComponent(opts.filename)}`,
            mimeType,
            text: opts.inlineContent,
          });
          if (hostOutcome === 'ok') return { filename: opts.filename, isArchive: false, via: 'host' };
          if (hostOutcome === 'cancelled') return { filename: opts.filename, isArchive: false, via: 'host', cancelled: true };
        } else {
          const res = await callTool<{ filename: string; mimeType: string; base64: string; isArchive: boolean }>(
            'download_entry',
            { root, relPath },
          );
          const finalName = opts?.filename || res.filename;
          const hostOutcome = await tryHostDownload({
            uri: `file:///${encodeURIComponent(finalName)}`,
            mimeType: res.mimeType,
            blob: res.base64,
          });
          if (hostOutcome === 'ok') return { filename: finalName, isArchive: res.isArchive, via: 'host' };
          if (hostOutcome === 'cancelled') return { filename: finalName, isArchive: res.isArchive, via: 'host', cancelled: true };
        }
      }

      // 2. Open a single-use loopback browser Save-As page outside Antigravity's sandboxed iframe
      //    via sanctioned app.openLink() — enables native OS folder picker (window.showSaveFilePicker).
      if (canOpenLinks) {
        try {
          const staged = await callTool<{ url: string; port: number; filename: string; isArchive: boolean }>(
            'prepare_download_link',
            {
              root,
              relPath,
              filename: opts?.filename,
              inlineContent: opts?.inlineContent,
              mimeType: opts?.mimeType,
            },
          );
          const openRes = await app.openLink({ url: staged.url });
          if (!openRes?.isError) {
            return {
              filename: staged.filename,
              isArchive: staged.isArchive,
              via: 'open_link',
              port: staged.port,
            };
          }
        } catch {
          // Fall through to direct browser download attempt.
        }
      }

      // 3. Direct client fallback (works when top-level or when host allows picker / downloads).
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
        return {
          filename: opts.filename,
          isArchive: false,
          via: window.parent !== window ? 'sandbox_blocked' : 'browser',
        };
      }

      const res = await callTool<{ filename: string; mimeType: string; base64: string; isArchive: boolean }>(
        'download_entry',
        { root, relPath },
      );
      const finalName = opts?.filename || res.filename;
      const bytes = base64ToUint8Array(res.base64);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: res.mimeType });
      if (pickerHandle) {
        await writeBlobToHandle(pickerHandle, blob);
        return { filename: pickerHandle.name || finalName, isArchive: res.isArchive, via: 'picker' };
      }
      triggerBrowserDownload(blob, finalName);
      return {
        filename: finalName,
        isArchive: res.isArchive,
        via: window.parent !== window ? 'sandbox_blocked' : 'browser',
      };
    },

    setTabTitle(): void {
      // MCP App views use static entrypoint titles.
    },

    async connect(handlers: TransportHandlers): Promise<void> {
      attachedChangeCb = handlers.onAttachedChange;

      app.ontoolinput = () => {
        if (!receivedBootstrap) handlers.onLoading();
      };

      app.ontoolresult = (result) => {
        const sc = (result.structuredContent ?? {}) as Record<string, unknown>;
        if (sc.kind === 'error') {
          handlers.onError(String(sc.message || 'Error'));
          return;
        }
        if (sc.kind === 'bootstrap' || sc.kind === 'root_state') {
          receivedBootstrap = true;
          handlers.onBootstrap(sc);
        }
      };

      app.onhostcontextchanged = (ctx) => {
        if (ctx.theme) applyTheme(ctx.theme);
        if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
      };

      await app.connect();

      const ctx = app.getHostContext();
      if (ctx?.theme) applyTheme(ctx.theme);
      if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

      const caps = app.getHostCapabilities();
      canUpdateContext = Boolean(caps?.updateModelContext);
      canSendMessage = Boolean(caps?.message);
      canHostDownload = Boolean(caps?.downloadFile);
      canOpenLinks = Boolean(caps?.openLinks);
      handlers.onCapabilitiesChange();

      // Self-bootstrap eagerly if host did not deliver ontoolresult immediately.
      if (!receivedBootstrap) {
        setTimeout(async () => {
          if (receivedBootstrap) return;
          try {
            const payload = await callTool<Record<string, unknown>>('bootstrap', {});
            if (!receivedBootstrap) {
              receivedBootstrap = true;
              handlers.onBootstrap(payload);
            }
          } catch (err) {
            if (!receivedBootstrap) {
              handlers.onError(err instanceof Error ? err.message : String(err));
            }
          }
        }, 40);
      }
    },
  };
}
