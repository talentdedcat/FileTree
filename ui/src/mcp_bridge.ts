/**
 * Minimal, zero-dependency MCP Apps (SEP-1865 / 2026-01-26) JSON-RPC 2.0 host bridge.
 *
 * Replaces ~275 KiB of bundled Zod + MCP client schema validation inside the browser iframe
 * while preserving exact protocol wire compatibility with Antigravity Desktop and standard
 * MCP Apps hosts (ui/initialize, initialized, ping, teardown, tool-input/result, host-context,
 * tools/call, ui/update-model-context, and Antigravity host extensions).
 */

const PROTOCOL_VERSION = '2026-01-26';

export interface HostContext {
  theme?: 'light' | 'dark';
  styles?: { variables?: Record<string, string | undefined> };
  containerDimensions?: { maxHeight?: number; height?: number; width?: number; maxWidth?: number };
  [key: string]: unknown;
}

export interface HostCapabilities {
  updateModelContext?: Record<string, unknown>;
  message?: Record<string, unknown>;
  openLinks?: Record<string, unknown>;
  downloadFile?: Record<string, unknown>;
  serverTools?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ToolResultPayload {
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

export function applyDocumentTheme(theme: 'light' | 'dark'): void {
  const el = document.documentElement;
  el.setAttribute('data-theme', theme);
  el.style.colorScheme = theme;
}

export function applyHostStyleVariables(vars: Record<string, string | undefined>): void {
  const style = document.documentElement.style;
  for (const [key, val] of Object.entries(vars)) {
    if (val !== undefined) style.setProperty(key, val);
  }
}

export class McpAppBridge {
  private readonly appInfo: { name: string; version: string };
  private nextId = 1;
  private pending = new Map<number | string, PendingRequest>();
  private hostCapabilities: HostCapabilities | undefined;
  private hostContext: HostContext | undefined;
  private started = false;

  ontoolinput?: (params: Record<string, unknown>) => void;
  ontoolresult?: (result: ToolResultPayload) => void;
  onhostcontextchanged?: (ctx: HostContext) => void;

  constructor(appInfo: { name: string; version: string }) {
    this.appInfo = appInfo;
  }

  getHostCapabilities(): HostCapabilities | undefined {
    return this.hostCapabilities;
  }

  getHostContext(): HostContext | undefined {
    return this.hostContext;
  }

  private post(msg: Record<string, unknown>): void {
    window.parent.postMessage(msg, '*');
  }

  private onMessage = (ev: MessageEvent): void => {
    if (ev.source !== window.parent) return;
    const msg = ev.data as Record<string, unknown> | null;
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return;

    const hasId = msg.id !== undefined && msg.id !== null;
    const method = typeof msg.method === 'string' ? msg.method : '';

    // Response to an outbound request from this app view.
    if (hasId && !method) {
      const id = msg.id as number | string;
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      const errObj = msg.error as { code?: number; message?: string } | undefined;
      if (errObj) {
        const err = new Error(errObj.message || 'JSON-RPC error');
        (err as Error & { code?: number }).code = errObj.code;
        entry.reject(err);
      } else {
        entry.resolve(msg.result);
      }
      return;
    }

    // Inbound request from host expecting a JSON-RPC reply.
    if (hasId && method) {
      const id = msg.id as number | string;
      if (method === 'ping' || method === 'ui/resource-teardown') {
        this.post({ jsonrpc: '2.0', id, result: {} });
      } else {
        this.post({
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${method}` },
        });
      }
      return;
    }

    // Inbound host notification.
    if (method) {
      const params = (msg.params ?? {}) as Record<string, unknown>;
      if (method === 'ui/notifications/tool-input') {
        this.ontoolinput?.(params);
      } else if (method === 'ui/notifications/tool-result') {
        this.ontoolresult?.(params as ToolResultPayload);
      } else if (method === 'ui/notifications/host-context-changed') {
        const patch = params as HostContext;
        this.hostContext = { ...this.hostContext, ...patch };
        this.onhostcontextchanged?.(patch);
      }
    }
  };

  request<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      this.post({ jsonrpc: '2.0', id, method, params });
    });
  }

  notify(method: string, params: Record<string, unknown> = {}): void {
    this.post({ jsonrpc: '2.0', method, params });
  }

  callServerTool(params: { name: string; arguments: Record<string, unknown> }): Promise<ToolResultPayload> {
    return this.request<ToolResultPayload>('tools/call', params);
  }

  updateModelContext(params: { content: unknown[] }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('ui/update-model-context', params);
  }

  private setupSizeChangedNotifications(): void {
    let scheduled = false;
    let lastW = 0;
    let lastH = 0;
    const report = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        const el = document.documentElement;
        const prevH = el.style.height;
        el.style.height = 'max-content';
        const h = Math.ceil(el.getBoundingClientRect().height);
        el.style.height = prevH;
        const w = Math.ceil(window.innerWidth);
        if (w !== lastW || h !== lastH) {
          lastW = w;
          lastH = h;
          this.notify('ui/notifications/size-changed', { width: w, height: h });
        }
      });
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(document.documentElement);
    ro.observe(document.body);
  }

  async connect(): Promise<void> {
    if (!this.started) {
      this.started = true;
      window.addEventListener('message', this.onMessage);
    }

    const initResult = await this.request<{
      hostCapabilities?: HostCapabilities;
      hostContext?: HostContext;
    }>('ui/initialize', {
      appInfo: this.appInfo,
      appCapabilities: {},
      protocolVersion: PROTOCOL_VERSION,
    });

    this.hostCapabilities = initResult?.hostCapabilities;
    this.hostContext = initResult?.hostContext;
    this.notify('ui/notifications/initialized', {});
    // Auto-resize only applies to inline chat cards; side pane and global views ignore reported
    // heights, so skip ResizeObserver and forced layout reflows there.
    if (this.hostContext?.containerDimensions?.maxHeight !== undefined) {
      this.setupSizeChangedNotifications();
    }
  }
}
