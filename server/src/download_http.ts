/**
 * On-demand loopback-only (127.0.0.1) one-time HTTP download bridge for FileTree.
 *
 * Antigravity's MCP App sandboxed iframe blocks both <a download> and
 * window.showSaveFilePicker(), and does not yet expose ui/download-file.
 * Opening a short-lived single-use http://127.0.0.1:<port>/save/<token> link
 * via Antigravity's sanctioned app.openLink() opens a top-level secure browser
 * context on the user's local machine (directly when local, or over standard
 * SSH LocalForward when connected via Remote SSH), enabling the native OS
 * folder/Save-As picker with zero third-party relays or LAN exposure.
 */

import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

const DEFAULT_DOWNLOAD_PORT = 18765;
const TOKEN_TTL_MS = 120_000;
const IDLE_SHUTDOWN_MS = 180_000;

export interface StagedDownload {
  filename: string;
  mimeType: string;
  data: Buffer;
  isArchive: boolean;
  expiresAt: number;
  downloads: number;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderSavePage(token: string, item: StagedDownload): string {
  const safeName = escapeHtml(item.filename);
  const safeSize = formatSize(item.data.length);
  const rawUrl = `/raw/${encodeURIComponent(token)}`;
  const jsFilename = JSON.stringify(item.filename);
  const jsRawUrl = JSON.stringify(rawUrl);

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeName} · FileTree</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f6f7f9;
      --card: #ffffff;
      --bd: #d8dee4;
      --txt: #1f2328;
      --sub: #57606a;
      --accent: #2563eb;
      --accent-h: #1d4ed8;
      --ok: #16a34a;
      --err: #dc2626;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #181a1f;
        --card: #21252b;
        --bd: #323842;
        --txt: #e6edf3;
        --sub: #9da5b4;
        --accent: #3b82f6;
        --accent-h: #60a5fa;
        --ok: #4ade80;
        --err: #f87171;
      }
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--bg);
      color: var(--txt);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 20px;
    }
    .card {
      width: 100%;
      max-width: 360px;
      background: var(--card);
      border: 1px solid var(--bd);
      border-radius: 12px;
      padding: 22px 20px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.12);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      text-align: center;
    }
    .name {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 14px;
      font-weight: 600;
      word-break: break-all;
    }
    .meta { font-size: 12px; color: var(--sub); }
    .btn {
      width: 100%;
      height: 38px;
      border: none;
      border-radius: 8px;
      background: var(--accent);
      color: #fff;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.12s ease;
    }
    .btn:hover:not(:disabled) { background: var(--accent-h); }
    .btn:disabled { opacity: 0.6; cursor: default; }
    .link {
      font-size: 12px;
      color: var(--sub);
      text-decoration: none;
    }
    .link:hover { color: var(--txt); text-decoration: underline; }
    .status { font-size: 12.5px; min-height: 18px; color: var(--sub); }
    .status.ok { color: var(--ok); font-weight: 600; }
    .status.err { color: var(--err); }
  </style>
</head>
<body>
  <div class="card">
    <div class="name">${safeName}</div>
    <div class="meta">${safeSize}</div>
    <button class="btn" id="save-btn" autofocus>选择保存文件夹</button>
    <a class="link" id="direct-link" href="${escapeHtml(rawUrl)}" download="${safeName}">直接下载到默认目录</a>
    <div class="status" id="status"></div>
  </div>
  <script>
    (function () {
      var filename = ${jsFilename};
      var rawUrl = ${jsRawUrl};
      var btn = document.getElementById('save-btn');
      var statusEl = document.getElementById('status');

      function setStatus(text, cls) {
        statusEl.textContent = text;
        statusEl.className = 'status' + (cls ? ' ' + cls : '');
      }

      if (typeof window.showSaveFilePicker !== 'function') {
        btn.style.display = 'none';
        setStatus('正在下载…', '');
        window.location.href = rawUrl;
        return;
      }

      async function saveWithPicker() {
        btn.disabled = true;
        setStatus('');
        try {
          var handle = await window.showSaveFilePicker({
            suggestedName: filename,
            startIn: 'downloads',
          });
          setStatus('正在写入文件…', '');
          var res = await fetch(rawUrl);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          var blob = await res.blob();
          var writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          setStatus('✓ 已保存：' + (handle.name || filename), 'ok');
          setTimeout(function () { window.close(); }, 900);
        } catch (err) {
          btn.disabled = false;
          if (err && err.name === 'AbortError') {
            setStatus('已取消保存', '');
            return;
          }
          setStatus(err && err.message ? err.message : '保存失败', 'err');
        }
      }

      btn.addEventListener('click', saveWithPicker);
      window.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' && !btn.disabled) {
          ev.preventDefault();
          saveWithPicker();
        }
      });
    })();
  </script>
</body>
</html>
`;
}

export class LoopbackDownloadBridge {
  private server: http.Server | null = null;
  private port = 0;
  private readonly tokens = new Map<string, StagedDownload>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private startPromise: Promise<number> | null = null;

  private preferredPort(): number {
    const raw = process.env.FILETREE_DOWNLOAD_PORT;
    if (raw !== undefined && raw.trim() !== '') {
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 0 && n <= 65535) return n;
    }
    return DEFAULT_DOWNLOAD_PORT;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [k, v] of this.tokens.entries()) {
      if (v.expiresAt <= now) {
        this.tokens.delete(k);
      }
    }
  }

  private bumpIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.pruneExpired();
      if (this.tokens.size === 0) {
        void this.close();
      } else {
        this.bumpIdleTimer();
      }
    }, IDLE_SHUTDOWN_MS);
    this.idleTimer.unref?.();
  }

  private listenOnPort(srv: http.Server, port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const onError = (err: NodeJS.ErrnoException) => {
        srv.off('listening', onListen);
        reject(err);
      };
      const onListen = () => {
        srv.off('error', onError);
        const addr = srv.address() as AddressInfo | null;
        resolve(addr?.port ?? port);
      };
      srv.once('error', onError);
      srv.once('listening', onListen);
      srv.listen(port, '127.0.0.1');
    });
  }

  private async ensureStarted(): Promise<number> {
    if (this.server && this.port > 0) return this.port;
    if (this.startPromise) return this.startPromise;

    this.startPromise = (async () => {
      const srv = http.createServer((req, res) => {
        this.handleRequest(req, res);
      });
      const pref = this.preferredPort();
      let boundPort: number;
      try {
        boundPort = await this.listenOnPort(srv, pref);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (pref !== 0 && (code === 'EADDRINUSE' || code === 'EACCES')) {
          boundPort = await this.listenOnPort(srv, 0);
        } else {
          throw err;
        }
      }
      this.server = srv;
      this.port = boundPort;
      this.bumpIdleTimer();
      return boundPort;
    })().finally(() => {
      this.startPromise = null;
    });

    return this.startPromise;
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    this.pruneExpired();
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const url = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
    const match = /^\/(save|raw)\/([a-f0-9]{64})$/.exec(url.pathname);
    if (!match) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const [, route, token] = match;
    const item = this.tokens.get(token);
    if (!item || item.expiresAt <= Date.now()) {
      this.tokens.delete(token);
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Download link expired or already used.');
      return;
    }

    this.bumpIdleTimer();

    if (route === 'save') {
      const html = renderSavePage(token, item);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'",
      });
      res.end(req.method === 'HEAD' ? undefined : html);
      return;
    }

    // Serve raw file/zip bytes and allow a short grace window (max 2 fetches) before expiring token.
    const asciiName = item.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    const utf8Name = encodeURIComponent(item.filename);
    item.downloads += 1;
    if (item.downloads >= 2) {
      this.tokens.delete(token);
    } else {
      item.expiresAt = Math.min(item.expiresAt, Date.now() + 20_000);
    }

    res.writeHead(200, {
      'Content-Type': item.mimeType,
      'Content-Length': String(item.data.length),
      'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : item.data);
  }

  /**
   * Stage one file or archive buffer under a cryptographically random token
   * and return its loopback URL for Antigravity's app.openLink().
   */
  async stageDownload(params: {
    filename: string;
    mimeType: string;
    data: Buffer;
    isArchive: boolean;
  }): Promise<{ url: string; port: number; filename: string; size: number; isArchive: boolean }> {
    this.pruneExpired();
    // Bound in-memory staged downloads to keep server footprint small.
    while (this.tokens.size >= 6) {
      const oldest = this.tokens.keys().next().value;
      if (oldest) this.tokens.delete(oldest);
      else break;
    }

    const port = await this.ensureStarted();
    const token = crypto.randomBytes(32).toString('hex');
    this.tokens.set(token, {
      filename: params.filename,
      mimeType: params.mimeType,
      data: params.data,
      isArchive: params.isArchive,
      expiresAt: Date.now() + TOKEN_TTL_MS,
      downloads: 0,
    });
    this.bumpIdleTimer();

    return {
      url: `http://127.0.0.1:${port}/save/${token}`,
      port,
      filename: params.filename,
      size: params.data.length,
      isArchive: params.isArchive,
    };
  }

  async close(): Promise<void> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.tokens.clear();
    const srv = this.server;
    this.server = null;
    this.port = 0;
    if (!srv) return;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}
