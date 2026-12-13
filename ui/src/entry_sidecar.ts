import { startFileTreeApp } from './app.js';
import { createSidecarTransport } from './transport_sidecar.js';

function showFatal(err: unknown): void {
  const root = document.getElementById('root');
  if (!root || root.querySelector('.shell')) return;
  const msg = err instanceof Error ? err.message : String(err);
  root.innerHTML = `<div style="padding:16px;font-family:system-ui,sans-serif;font-size:13px;color:#cf222e">FileTree init error: ${msg.replace(/</g, '&lt;')}</div>`;
}

window.addEventListener('error', (ev) => showFatal(ev.error || ev.message));
window.addEventListener('unhandledrejection', (ev) => showFatal(ev.reason));

startFileTreeApp(createSidecarTransport()).catch(showFatal);
