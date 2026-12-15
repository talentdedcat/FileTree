/**
 * Pluggable transport interface shared between the ultra-fast Sidecar UI
 * and the MCP App UI bundle.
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

export interface DownloadOptions {
  inlineContent?: string;
  filename?: string;
  mimeType?: string;
  preferSavePicker?: boolean;
}

export interface DownloadResult {
  filename: string;
  isArchive: boolean;
  via: 'picker' | 'browser' | 'host' | 'open_link' | 'sandbox_blocked';
  port?: number;
  cancelled?: boolean;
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
  readonly mode: 'mcp';
  canAttachToChat(): boolean;
  canOpenNativeFile(): boolean;
  getAttachedPaths(): ReadonlySet<string>;
  getAttachedCount(): number;
  clearAttachedChat(): Promise<void>;
  call<T = Record<string, unknown>>(action: string, params: Record<string, unknown>): Promise<T>;
  openNativeFile(absPath: string): Promise<boolean>;
  toggleAttachToChat(
    payload: ChatAttachPayload,
    opts?: { allowToggleOff?: boolean },
  ): Promise<'attached' | 'updated' | 'detached' | 'unsupported'>;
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

interface SavePickerHandle {
  name?: string;
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
}

interface WindowWithSavePicker extends Window {
  showSaveFilePicker?: (opts?: { suggestedName?: string; startIn?: string }) => Promise<SavePickerHandle>;
}

/**
 * Attempt to open the native OS Save As dialog synchronously inside a user click gesture.
 * Returns a handle if chosen, 'cancelled' if user dismissed, or null if unsupported/blocked by iframe policy.
 */
export async function tryOpenNativeSavePicker(suggestedName: string): Promise<SavePickerHandle | 'cancelled' | null> {
  const picker = (window as WindowWithSavePicker).showSaveFilePicker;
  if (typeof picker !== 'function') return null;
  try {
    return await picker({ suggestedName, startIn: 'downloads' });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      return 'cancelled';
    }
    // Cross-origin/sandboxed iframes throw SecurityError/NotAllowedError -> fall back gracefully.
    return null;
  }
}

export async function writeBlobToHandle(handle: SavePickerHandle, blob: Blob): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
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
