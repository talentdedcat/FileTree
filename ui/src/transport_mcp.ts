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
import { pathToFileUri, type FileTreeTransport, type TransportHandlers } from './transport.js';
import type { FileReadResult } from './types.js';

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
  toggle_pin: 'app_toggle_pin',
};

function applyTheme(theme: string | undefined): void {
  if (theme === 'dark' || theme === 'light') {
    applyDocumentTheme(theme);
    document.documentElement.dataset.theme = theme;
  }
}

export function createMcpTransport(): FileTreeTransport {
  const app = new App({ name: 'FileTree', version: '1.0.0' }, {});
  let canUpdateContext = false;
  let receivedBootstrap = false;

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

  return {
    mode: 'mcp',

    canAttachToChat(): boolean {
      return canUpdateContext;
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

    async attachFileToChat(file: FileReadResult): Promise<void> {
      if (!canUpdateContext) return;
      const snippet = (file.content ?? '').slice(0, 64_000);
      const body = `File: ${file.absPath}\n\`\`\`\n${snippet}\n\`\`\``;
      await app.updateModelContext({
        content: [
          {
            type: 'text',
            text: body,
            _meta: { 'com.google.antigravity/ui': { label: file.relPath } },
          } as unknown as { type: 'text'; text: string },
        ],
      });
    },

    setTabTitle(): void {
      // MCP App views use static entrypoint titles.
    },

    async connect(handlers: TransportHandlers): Promise<void> {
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
