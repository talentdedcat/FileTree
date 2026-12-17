/**
 * MCP App transport using the lightweight SEP-1865 bridge with instant SSR
 * pre-hydration support and one-shot sequential updateModelContext citations.
 */

import {
  applyDocumentTheme,
  applyHostStyleVariables,
  McpAppBridge,
} from './mcp_bridge.js';
import {
  pathToFileUri,
  type ChatAttachPayload,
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
  git_sync: 'app_git_sync',
  git_diff: 'app_git_diff',
  git_branches: 'app_git_branches',
  git_checkout: 'app_git_checkout',
  explain_ignore: 'app_explain_ignore',
  save_prefs: 'app_save_prefs',
  ui_assets: 'app_ui_assets',
  render_preview: 'app_render_preview',
  check_update: 'app_check_update',
  perform_upgrade: 'app_perform_upgrade',
  upgrade_status: 'app_upgrade_status',
  version: 'app_version',
};

function applyTheme(theme: string | undefined): void {
  if (theme === 'dark' || theme === 'light') {
    applyDocumentTheme(theme);
    document.documentElement.dataset.theme = theme;
  }
}

export function createMcpTransport(injectedApp?: McpAppBridge): FileTreeTransport {
  const app = injectedApp ?? new McpAppBridge({ name: 'FileTree', version: '1.2.5' });
  let canUpdateContext = false;
  let canSendMessage = false;
  let receivedBootstrap = false;
  let receivedToolInput = false;
  let isConnected = false;
  let resolveConnectReady: (() => void) | null = null;
  const connectReady = new Promise<void>((resolve) => {
    resolveConnectReady = resolve;
  });

  async function waitForHandshake(): Promise<void> {
    if (isConnected) return;
    await Promise.race([
      connectReady,
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  }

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
    }));
    await app.updateModelContext({ content });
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
      await waitForHandshake();
      try {
        const res = await app.request<{ isError?: boolean }>('com.google.antigravity/toggle-aux-pane', {
          tabType: 'fileView',
          uri: pathToFileUri(absPath),
        });
        return !res?.isError;
      } catch {
        return false;
      }
    },

    async citeToChat(
      payload: ChatAttachPayload,
    ): Promise<'attached' | 'updated' | 'already_present' | 'unsupported'> {
      await waitForHandshake();
      if (!canUpdateContext) return 'unsupported';

      // Guard against click firing before window focus when returning from the chat composer.
      if (lastBlurAt > 0 && Date.now() - lastBlurAt >= TURN_RESET_BLUR_MS) {
        staleBatch = true;
        lastBlurAt = 0;
      }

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

    setTabTitle(): void {
      // MCP App views use static entrypoint titles.
    },

    async connect(handlers: TransportHandlers): Promise<void> {
      attachedChangeCb = handlers.onAttachedChange;

      // Consume server-inlined warm bootstrap payload immediately on Frame 1 (0 ms wait).
      const preboot = (window as unknown as { __FILETREE_BOOT__?: Record<string, unknown> | null }).__FILETREE_BOOT__;
      const prebootWasStale = Boolean(preboot && preboot._stale);
      let staleRefreshSent = false;
      if (preboot && (preboot.kind === 'bootstrap' || preboot.kind === 'root_state')) {
        receivedBootstrap = true;
        (window as unknown as { __FILETREE_BOOT__?: null }).__FILETREE_BOOT__ = null;
        handlers.onBootstrap(preboot);
      }

      const triggerFallbackBootstrap = async () => {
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
      };

      app.ontoolinput = () => {
        receivedToolInput = true;
        if (!receivedBootstrap) handlers.onLoading();
      };

      app.ontoolresult = (result) => {
        const sc = (result.structuredContent ?? {}) as Record<string, unknown>;
        if (sc.kind === 'error') {
          handlers.onError(String(sc.message || 'Error'));
          return;
        }
        if (sc.kind === 'bootstrap_ack') {
          if (!receivedBootstrap) {
            void triggerFallbackBootstrap();
          } else if (sc.stale && !staleRefreshSent) {
            staleRefreshSent = true;
            handlers.onStaleRefresh?.();
          }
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

      try {
        await app.connect();
      } finally {
        const caps = app.getHostCapabilities();
        canUpdateContext = Boolean(caps?.updateModelContext);
        canSendMessage = Boolean(caps?.message);
        isConnected = true;
        resolveConnectReady?.();
      }

      const ctx = app.getHostContext();
      if (ctx?.theme) applyTheme(ctx.theme);
      if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

      handlers.onCapabilitiesChange();

      // If Frame 1 rendered from a stale warm snapshot (e.g. after hours idle), silently
      // refresh the root listing & Git status now without interrupting user interaction.
      if (prebootWasStale && !staleRefreshSent) {
        staleRefreshSent = true;
        handlers.onStaleRefresh?.();
      }

      // Only self-bootstrap via RPC if neither SSR preboot nor ontoolresult populated the tree.
      if (!receivedBootstrap) {
        setTimeout(() => {
          if (receivedBootstrap) return;
          if (!receivedToolInput) {
            void triggerFallbackBootstrap();
          } else {
            setTimeout(() => void triggerFallbackBootstrap(), 250);
          }
        }, 20);
      }
    },
  };
}
