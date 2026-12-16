/**
 * Transport interface and URI helpers for the FileTree UI (Sidecar & MCP App).
 */

export interface ChatAttachPayload {
  absPath: string;
  relPath: string;
  name: string;
  fileKind: 'text' | 'image' | 'binary' | 'dir';
  size: number;
  selection?: string;
  lineRange?: [number, number];
}

export interface TransportHandlers {
  onLoading: () => void;
  onBootstrap: (payload: Record<string, unknown>) => void;
  onWorkspaceChange: (fsPath: string) => void;
  onError: (msg: string) => void;
  onCapabilitiesChange: () => void;
  onAttachedChange: () => void;
  onStaleRefresh?: () => void;
}

export interface FileTreeTransport {
  readonly mode: 'sidecar' | 'mcp';
  canAttachToChat(): boolean;
  canOpenNativeFile(): boolean;
  getAttachedCount(): number;
  clearAttachedChat(): Promise<void>;
  call<T = Record<string, unknown>>(action: string, params: Record<string, unknown>): Promise<T>;
  openNativeFile(absPath: string): Promise<boolean>;
  citeToChat(
    payload: ChatAttachPayload,
  ): Promise<'attached' | 'updated' | 'already_present' | 'copied' | 'unsupported'>;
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
