/**
 * Build script for the FileTree Antigravity plugin.
 *
 * Produces:
 *   1. sidecars/explorer/main.mjs      (warm loopback Sidecar HTTP backend)
 *   2. sidecars/explorer/app.js        (zero-bloat Sidecar classic IIFE UI)
 *   3. sidecars/explorer/styles.css    (minified Sidecar UI CSS)
 *   4. sidecars/explorer/index.html    (Sidecar HTML loading /preload.js)
 *   5. server/dist/server.mjs          (MCP App stdio server bundle)
 *   6. ui/dist/app.html                (self-contained MCP App HTML bundle)
 */

import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function buildMcpServer() {
  const entry = path.join(rootDir, 'server', 'src', 'server.ts');
  const outfile = path.join(rootDir, 'server', 'dist', 'server.mjs');
  fs.mkdirSync(path.dirname(outfile), { recursive: true });

  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: ['node20'],
    minify: false,
    banner: {
      js: 'import { createRequire as __ftCreateRequire } from "node:module"; const require = __ftCreateRequire(import.meta.url);',
    },
  });

  const sizeKiB = (fs.statSync(outfile).size / 1024).toFixed(1);
  console.log(`Built ${outfile} (${sizeKiB} KiB)`);
}

async function buildSidecarBackend() {
  const entry = path.join(rootDir, 'server', 'src', 'sidecar.ts');
  const outfile = path.join(rootDir, 'sidecars', 'explorer', 'main.mjs');
  fs.mkdirSync(path.dirname(outfile), { recursive: true });

  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: ['node20'],
    external: ['sidecar_sdk'],
    minify: false,
  });

  const sizeKiB = (fs.statSync(outfile).size / 1024).toFixed(1);
  console.log(`Built ${outfile} (${sizeKiB} KiB)`);
}

async function buildCss() {
  const cssPath = path.join(rootDir, 'ui', 'src', 'styles.css');
  const cssResult = await build({
    entryPoints: [cssPath],
    bundle: false,
    minify: true,
    loader: { '.css': 'css' },
    write: false,
  });
  return cssResult.outputFiles[0].text;
}

async function buildSidecarUi(minifiedCss) {
  const sidecarDir = path.join(rootDir, 'sidecars', 'explorer');
  fs.mkdirSync(sidecarDir, { recursive: true });

  // Classic IIFE bundle (NOT type="module") so Electron's plugin:// protocol and
  // SafeContentFrame never block script loading via CORS.
  const jsOut = path.join(sidecarDir, 'app.js');
  await build({
    entryPoints: [path.join(rootDir, 'ui', 'src', 'entry_sidecar.ts')],
    outfile: jsOut,
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020'],
  });

  const cssOut = path.join(sidecarDir, 'styles.css');
  fs.writeFileSync(cssOut, minifiedCss, 'utf8');

  const htmlOut = path.join(sidecarDir, 'index.html');
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FileTree</title>
  <script src="/preload.js"></script>
  <link rel="stylesheet" href="/styles.css" />
</head>
<body>
  <div id="root"></div>
  <script src="/app.js"></script>
</body>
</html>
`;
  fs.writeFileSync(htmlOut, html, 'utf8');

  const jsKiB = (fs.statSync(jsOut).size / 1024).toFixed(1);
  const cssKiB = (fs.statSync(cssOut).size / 1024).toFixed(1);
  console.log(`Built Sidecar UI: app.js (${jsKiB} KiB IIFE) + styles.css (${cssKiB} KiB)`);
}

async function buildMcpUi(minifiedCss) {
  const entry = path.join(rootDir, 'ui', 'src', 'entry_mcp.ts');
  const outHtml = path.join(rootDir, 'ui', 'dist', 'app.html');

  const jsResult = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: 'esm',
    target: ['es2022'],
    write: false,
  });

  const bundledJs = jsResult.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
  const safeCss = minifiedCss.replace(/<\/style>/gi, '<\\/style>');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FileTree</title>
  <style>${safeCss}</style>
</head>
<body>
  <div id="root"></div>
  <script type="module">${bundledJs}</script>
</body>
</html>
`;

  fs.mkdirSync(path.dirname(outHtml), { recursive: true });
  fs.writeFileSync(outHtml, html, 'utf8');
  const sizeKiB = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`Built ${outHtml} (${sizeKiB} KiB)`);
}

const minifiedCss = await buildCss();
await Promise.all([
  buildMcpServer(),
  buildSidecarBackend(),
  buildSidecarUi(minifiedCss),
  buildMcpUi(minifiedCss),
]);
