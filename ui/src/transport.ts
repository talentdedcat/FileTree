/**
 * Pluggable transport interface shared between the ultra-fast Sidecar UI
 * and the MCP App UI bundle.
 */

export interface ChatAttachPayload {
  absPath: string;
  relPath: string;
  name: string;
  fileKind: 'text' | 'image' | 'binary';
  size: number;
  content?: string;
  selection?: string;
  lineRange?: [number, number];
}

export interface DownloadOptions {
  inlineContent?: string;
  filename?: string;
  mimeType?: string;
}

export interface DownloadResult {
  filename: string;
  isArchive: boolean;
}

export interface TransportHandlers {
  onLoading: () => void;
  onBootstrap: (payload: Record<string, unknown>) => void;
  onWorkspaceChange: (fsPath: string) => void;
  onError: (msg: string) => void;
  onCapabilitiesChange: () => void;
  onAttachedChange: () => void;
}

export interface FileTreeTransport {
  readonly mode: 'sidecar' | 'mcp';
  canAttachToChat(): boolean;
  canOpenNativeFile(): boolean;
  getAttachedPaths(): ReadonlySet<string>;
  call<T = Record<string, unknown>>(action: string, params: Record<string, unknown>): Promise<T>;
  openNativeFile(absPath: string): Promise<boolean>;
  toggleAttachToChat(payload: ChatAttachPayload): Promise<'attached' | 'updated' | 'detached' | 'unsupported'>;
  downloadEntry(root: string, relPath: string, opts?: DownloadOptions): Promise<DownloadResult>;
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

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Delay revocation so Chromium/Electron save dialogs finish reading the blob URL.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
