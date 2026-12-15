/**
 * MCP App transport using @modelcontextprotocol/ext-apps with eager self-bootstrap fallback
 * so the view never stalls if the host delays or skips delivering ontoolresult.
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
  type SendToChatResult,
  type TransportHandlers,
} from './transport.js';

const ACTION_TO_TOOL: Record<string, string> = {
  bootstrap: 'app_bootstrap',
  switch_root: 'app_switch_root',
  list_dir: 'app_list_dir',
  list_subfolders: 'app_list_subfolders',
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
  toggle_pin: 'app_toggle_pin',
  download_entry: 'app_download_entry',
  save_download: 'app_save_download',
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

export function createMcpTransport(): FileTreeTransport {
  const app = new App({ name: 'FileTree', version: '1.1.0' }, {});
  let canUpdateContext = false;
  let canSendMessage = false;
  let canHostDownload = false;
  let receivedBootstrap = false;
  const attachedFiles = new Map<string, { sig: string; label: string; body: string }>();
  let attachedChangeCb: (() => void) | null = null;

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
    const content = [...attachedFiles.values()].map((item) => ({
      type: 'text' as const,
      text: item.body,
      _meta: { 'com.google.antigravity/ui': { label: item.label } },
    })) as unknown as Array<{ type: 'text'; text: string }>;
    await app.updateModelContext({ content });
  }

  return {
    mode: 'mcp',

    canAttachToChat(): boolean {
      return canUpdateContext;
    },

    canSendToChat(): boolean {
      return canSendMessage;
    },

    canOpenNativeFile(): boolean {
      // Conversation-bound MCP views can open workspace files in the right aux pane;
      // global views have no aux pane (and also lack updateModelContext).
      return canUpdateContext || canSendMessage;
    },

    getAttachedPaths(): ReadonlySet<string> {
      return new Set(attachedFiles.keys());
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

    async toggleAttachToChat(payload: ChatAttachPayload): Promise<'attached' | 'updated' | 'detached' | 'unsupported'> {
      if (!canUpdateContext) return 'unsupported';
      const hasSel = Boolean(payload.selection && payload.selection.trim());
      const snippet = (hasSel ? payload.selection! : (payload.content ?? '')).slice(0, 64_000);
      const rangeTag = payload.lineRange ? `:${payload.lineRange[0]}-${payload.lineRange[1]}` : '';
      const label = `${payload.relPath}${rangeTag}`;
      const body = snippet
        ? `File: ${payload.absPath}${payload.lineRange ? ` (lines ${payload.lineRange[0]}-${payload.lineRange[1]})` : ''}\n\`\`\`\n${snippet}\n\`\`\``
        : `File: ${payload.absPath} (${payload.fileKind}, ${payload.size} bytes)`;
      const sig = `${label}\0${body.length}\0${body.slice(0, 256)}`;

      const existing = attachedFiles.get(payload.absPath);
      if (existing) {
        if (existing.sig !== sig) {
          attachedFiles.set(payload.absPath, { sig, label, body });
          await syncModelContext();
          attachedChangeCb?.();
          return 'updated';
        }
        attachedFiles.delete(payload.absPath);
        await syncModelContext();
        attachedChangeCb?.();
        return 'detached';
      }

      attachedFiles.set(payload.absPath, { sig, label, body });
      await syncModelContext();
      attachedChangeCb?.();
      return 'attached';
    },

    async sendToChat(message: string): Promise<SendToChatResult> {
      if (!canSendMessage) {
        return { ok: false, error: 'Current view is not attached to a conversation.' };
      }
      try {
        const res = await app.sendMessage({
          role: 'user',
          content: [{ type: 'text', text: message }],
        });
        if (res?.isError) return { ok: false, error: 'Host declined message send.' };
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },

    async downloadEntry(root: string, relPath: string, opts?: DownloadOptions): Promise<DownloadResult> {
      const fallbackName =
        opts?.filename || relPath.split('/').filter(Boolean).pop() || root.split('/').filter(Boolean).pop() || 'download';

      let pickerHandle: Awaited<ReturnType<typeof tryOpenNativeSavePicker>> = null;
      if (!canHostDownload && opts?.preferSavePicker !== false) {
        pickerHandle = await tryOpenNativeSavePicker(fallbackName);
        if (pickerHandle === 'cancelled') {
          return { filename: fallbackName, isArchive: fallbackName.endsWith('.zip'), via: 'picker', cancelled: true };
        }
      }

      if (opts?.inlineContent !== undefined && opts.filename) {
        const mimeType = opts.mimeType || 'text/plain; charset=utf-8';
        if (canHostDownload) {
          const res = await app.downloadFile({
            contents: [
              {
                type: 'resource',
                resource: {
                  uri: `file:///${encodeURIComponent(opts.filename)}`,
                  mimeType,
                  text: opts.inlineContent,
                },
              },
            ],
          });
          if (!res?.isError) return { filename: opts.filename, isArchive: false, via: 'host' };
        }
        const blob = new Blob([opts.inlineContent], { type: mimeType });
        if (pickerHandle) {
          await writeBlobToHandle(pickerHandle, blob);
          return { filename: pickerHandle.name || opts.filename, isArchive: false, via: 'picker' };
        }
        triggerBrowserDownload(blob, opts.filename);
        return { filename: opts.filename, isArchive: false, via: 'browser' };
      }

      const res = await callTool<{
        filename: string;
        mimeType: string;
        base64: string;
        isArchive: boolean;
      }>('download_entry', { root, relPath });
      const finalName = opts?.filename || res.filename;

      if (canHostDownload) {
        try {
          const hostRes = await app.downloadFile({
            contents: [
              {
                type: 'resource',
                resource: {
                  uri: `file:///${encodeURIComponent(finalName)}`,
                  mimeType: res.mimeType,
                  blob: res.base64,
                },
              },
            ],
          });
          if (!hostRes?.isError) {
            return { filename: finalName, isArchive: res.isArchive, via: 'host' };
          }
        } catch {
          // Fall through to client Blob download if host rejects ui/download-file.
        }
      }

      const bytes = base64ToUint8Array(res.base64);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: res.mimeType });
      if (pickerHandle) {
        await writeBlobToHandle(pickerHandle, blob);
        return { filename: pickerHandle.name || finalName, isArchive: res.isArchive, via: 'picker' };
      }
      triggerBrowserDownload(blob, finalName);
      return { filename: finalName, isArchive: res.isArchive, via: 'browser' };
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
      handlers.onCapabilitiesChange();

      // Self-bootstrap immediately if host did not deliver ontoolresult right away.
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
        }, 60);
      }
    },
  };
}
