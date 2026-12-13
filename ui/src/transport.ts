/**
 * Pluggable transport interface shared between the ultra-fast Sidecar UI
 * and the MCP App UI bundle.
 */

import type { FileReadResult } from './types.js';

export interface TransportHandlers {
  onLoading: () => void;
  onBootstrap: (payload: Record<string, unknown>) => void;
  onWorkspaceChange: (fsPath: string) => void;
  onError: (msg: string) => void;
  onCapabilitiesChange: () => void;
}

export interface FileTreeTransport {
  readonly mode: 'sidecar' | 'mcp';
  canAttachToChat(): boolean;
  call<T = Record<string, unknown>>(action: string, params: Record<string, unknown>): Promise<T>;
  openNativeFile(absPath: string): Promise<boolean>;
  attachFileToChat(file: FileReadResult): Promise<void>;
  setTabTitle(title: string | null): void;
  connect(handlers: TransportHandlers): Promise<void>;
}

export function pathToFileUri(absPath: string): string {
  return 'file://' + absPath.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

export function fileUriToPath(uri: string): string | null {
  if (!uri) return null;
  if (uri.startsWith('file://')) {
    try {
      const parsed = new URL(uri);
      return decodeURIComponent(parsed.pathname);
    } catch {
      return null;
    }
  }
  if (uri.startsWith('/')) return uri;
  return null;
}
