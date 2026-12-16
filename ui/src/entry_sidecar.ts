/**
 * Entrypoint for the FileTree Antigravity Sidecar UI (right-hand auxiliary pane).
 *
 * Reads CSP-safe server-inlined SSR JSON from <script type="application/json" id="ft-ssr-data">
 * before mounting so Frame 1 paints the workspace tree immediately at t = 0 ms.
 */

import { startFileTreeApp } from './app.js';
import { installLocale, type RawLocale } from './i18n.js';
import { installFolderStyleSvgs } from './icons.js';
import { createSidecarTransport } from './transport_sidecar.js';
import type { FolderStyle } from './types.js';

interface SidecarSsrPayload {
  i18n?: { lang: 'zh' | 'en'; raw: RawLocale };
  folderSvgs?: Partial<Record<FolderStyle, [string, string]>> | null;
  boot?: Record<string, unknown> | null;
}

const ssrNode = document.getElementById('ft-ssr-data');
if (ssrNode?.textContent) {
  try {
    const ssr = JSON.parse(ssrNode.textContent) as SidecarSsrPayload | null;
    if (ssr?.i18n?.lang && ssr.i18n.raw) {
      installLocale(ssr.i18n.lang, ssr.i18n.raw);
    }
    if (ssr?.folderSvgs && typeof ssr.folderSvgs === 'object') {
      installFolderStyleSvgs(ssr.folderSvgs);
    }
    if (ssr?.boot) {
      (window as unknown as { __FILETREE_BOOT__?: Record<string, unknown> | null }).__FILETREE_BOOT__ = ssr.boot;
    }
  } catch {
    // Transport will fall back to /api/bootstrap and /api/ui_assets cleanly.
  }
}

void startFileTreeApp(createSidecarTransport());
