/**
 * Build script for the FileTree Antigravity MCP App plugin.
 *
 * Produces:
 *   1. server/dist/server.mjs  (pre-warmed MCP App stdio server bundle)
 *   2. ui/dist/app.html        (self-contained classic-IIFE MCP App HTML bundle)
 */

import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Zod v4 re-exports 63 human-language error locale packs (~258 KiB minified) via locales/index.js.
// Keep only the default English locale so the UI HTML and server bundle stay ultra-lightweight.
const pruneZodLocalesPlugin = {
  name: 'prune-zod-locales',
  setup(b) {
    b.onLoad({ filter: /zod[\\/]v4[\\/]locales[\\/]index\.js$/ }, (args) => ({
      contents: 'export { default as en } from "./en.js";\n',
      loader: 'js',
      resolveDir: path.dirname(args.path),
    }));
  },
};

// The browser UI never converts Zod schemas to/from JSON Schema; stub those converters in the UI bundle only.
const pruneUiZodJsonSchemaPlugin = {
  name: 'prune-ui-zod-json-schema',
  setup(b) {
    b.onLoad({ filter: /zod[\\/]v4[\\/]classic[\\/]from-json-schema\.js$/ }, () => ({
      contents: 'export function fromJSONSchema() { throw new Error("fromJSONSchema not bundled in UI"); }\n',
      loader: 'js',
    }));
    b.onLoad({ filter: /zod[\\/]v4[\\/]core[\\/]json-schema-processors\.js$/ }, () => ({
      contents:
        'export const allProcessors = {};\nexport function toJSONSchema() { throw new Error("toJSONSchema not bundled in UI"); }\n',
      loader: 'js',
    }));
    b.onLoad({ filter: /zod[\\/]v4[\\/]core[\\/]json-schema-generator\.js$/ }, () => ({
      contents:
        'export class JSONSchemaGenerator {}\nexport function toJSONSchema() { throw new Error("toJSONSchema not bundled in UI"); }\n',
      loader: 'js',
    }));
  },
};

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
    minify: true,
    plugins: [pruneZodLocalesPlugin],
    banner: {
      js: 'import { createRequire as __ftCreateRequire } from "node:module"; const require = __ftCreateRequire(import.meta.url);',
    },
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

async function buildMcpUi(minifiedCss) {
  const entry = path.join(rootDir, 'ui', 'src', 'entry_mcp.ts');
  const outHtml = path.join(rootDir, 'ui', 'dist', 'app.html');

  // Classic inline IIFE avoids module-loader overhead and works under strict sandbox CSP.
  const jsResult = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020'],
    plugins: [pruneZodLocalesPlugin, pruneUiZodJsonSchemaPlugin],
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
  <script>${bundledJs}</script>
</body>
</html>
`;

  fs.mkdirSync(path.dirname(outHtml), { recursive: true });
  fs.writeFileSync(outHtml, html, 'utf8');
  const sizeKiB = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`Built ${outHtml} (${sizeKiB} KiB)`);
}

const minifiedCss = await buildCss();
await Promise.all([buildMcpServer(), buildMcpUi(minifiedCss)]);
