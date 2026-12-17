/**
 * Build script for the FileTree Antigravity MCP App plugin (`aux_pane` side pane).
 *
 * Produces:
 *   1. ui/dist/ui_assets.json  (per-theme CSS, lazy settings/editor/preview CSS, keyword tables, per-language i18n, folder style SVGs)
 *   2. server/dist/server.mjs  (boot-pre-warmed MCP App stdio server bundle)
 *   3. ui/dist/app.html        (slim classic-IIFE MCP App HTML shell with SSR slots)
 */

import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Zod v4 re-exports 63 human-language error locale packs (~258 KiB minified) via locales/index.js.
// Keep only the default English locale so the MCP server bundle stays lightweight.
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

async function minifyCss(contents) {
  const res = await build({
    stdin: { contents, loader: 'css' },
    bundle: false,
    minify: true,
    write: false,
  });
  return res.outputFiles[0].text.replace(/<\/style>/gi, '<\\/style>');
}

function extractMarkedBlock(css, startMarker, endMarker) {
  const start = css.indexOf(startMarker);
  const end = css.indexOf(endMarker);
  if (start < 0 || end < 0 || end < start) {
    throw new Error(`Missing CSS split markers: ${startMarker} .. ${endMarker}`);
  }
  const block = css.slice(start + startMarker.length, end);
  const rest = css.slice(0, start) + css.slice(end + endMarker.length);
  return { block, rest };
}

/**
 * Split a theme section into a map of `{ themeId -> rawCss }` by matching `:root[...="id"]`.
 */
function splitThemeSection(sectionCss, attrName) {
  const buckets = new Map();
  const re = new RegExp(`:root(?:\\[data-theme="dark"\\])?\\[${attrName}="([^"]+)"\\]\\s*\\{[^}]*\\}`, 'g');
  let m;
  while ((m = re.exec(sectionCss)) !== null) {
    const id = m[1];
    buckets.set(id, (buckets.get(id) || '') + '\n' + m[0]);
  }
  return buckets;
}

async function buildCssAndAssets() {
  const cssPath = path.join(rootDir, 'ui', 'src', 'styles.css');
  let baseRaw = fs.readFileSync(cssPath, 'utf8');

  const codeBlock = extractMarkedBlock(baseRaw, '/* @CODE_THEMES_START */', '/* @CODE_THEMES_END */');
  baseRaw = codeBlock.rest;
  const folderBlock = extractMarkedBlock(baseRaw, '/* @FOLDER_THEMES_START */', '/* @FOLDER_THEMES_END */');
  baseRaw = folderBlock.rest;
  const previewBlock = extractMarkedBlock(baseRaw, '/* @PREVIEW_CSS_START */', '/* @PREVIEW_CSS_END */');
  baseRaw = previewBlock.rest;
  const editorBlock = extractMarkedBlock(baseRaw, '/* @EDITOR_CSS_START */', '/* @EDITOR_CSS_END */');
  baseRaw = editorBlock.rest;
  const imageBlock = extractMarkedBlock(baseRaw, '/* @IMAGE_CSS_START */', '/* @IMAGE_CSS_END */');
  baseRaw = imageBlock.rest;
  const settingsBlock = extractMarkedBlock(baseRaw, '/* @SETTINGS_CSS_START */', '/* @SETTINGS_CSS_END */');
  baseRaw = settingsBlock.rest;
  const settingsUpdateBlock = extractMarkedBlock(
    baseRaw,
    '/* @SETTINGS_UPDATE_CSS_START */',
    '/* @SETTINGS_UPDATE_CSS_END */',
  );
  baseRaw = settingsUpdateBlock.rest;

  const codeBuckets = splitThemeSection(codeBlock.block, 'data-code-theme');
  const folderBuckets = splitThemeSection(folderBlock.block, 'data-folder-theme');

  const [baseCss, codeEntries, folderEntries, allThemesCss, previewCss, editorCss] = await Promise.all([
    minifyCss(baseRaw),
    Promise.all([...codeBuckets.entries()].map(async ([id, css]) => [id, await minifyCss(css)])),
    Promise.all([...folderBuckets.entries()].map(async ([id, css]) => [id, await minifyCss(css)])),
    minifyCss(codeBlock.block + '\n' + folderBlock.block + '\n' + settingsBlock.block + '\n' + settingsUpdateBlock.block),
    minifyCss(previewBlock.block),
    minifyCss(editorBlock.block + '\n' + imageBlock.block),
  ]);

  // Bundle and load pure-data TS modules (i18n_locales, folder_styles, highlight_keywords) cleanly in memory.
  const [i18nBundle, folderStyleBundle, kwBundle] = await Promise.all([
    build({
      entryPoints: [path.join(rootDir, 'ui', 'src', 'i18n_locales.ts')],
      bundle: true,
      format: 'esm',
      write: false,
    }),
    build({
      entryPoints: [path.join(rootDir, 'ui', 'src', 'folder_styles.ts')],
      bundle: true,
      format: 'esm',
      write: false,
    }),
    build({
      entryPoints: [path.join(rootDir, 'ui', 'src', 'highlight_keywords.ts')],
      bundle: true,
      format: 'esm',
      write: false,
    }),
  ]);

  const i18nMod = await import('data:text/javascript;base64,' + Buffer.from(i18nBundle.outputFiles[0].text).toString('base64'));
  const folderStyleMod = await import(
    'data:text/javascript;base64,' + Buffer.from(folderStyleBundle.outputFiles[0].text).toString('base64')
  );
  const kwMod = await import('data:text/javascript;base64,' + Buffer.from(kwBundle.outputFiles[0].text).toString('base64'));

  const assets = {
    codeThemes: Object.fromEntries(codeEntries),
    folderThemes: Object.fromEntries(folderEntries),
    allThemesCss,
    previewCss,
    editorCss,
    highlightKeywords: kwMod.HIGHLIGHT_KEYWORD_GROUPS,
    folderStyles: folderStyleMod.FOLDER_STYLE_SVGS,
    i18n: {
      zh: i18nMod.ZH_RAW,
      en: i18nMod.EN_RAW,
    },
  };

  const outAssets = path.join(rootDir, 'ui', 'dist', 'ui_assets.json');
  fs.mkdirSync(path.dirname(outAssets), { recursive: true });
  fs.writeFileSync(outAssets, JSON.stringify(assets), 'utf8');
  const assetsKiB = (fs.statSync(outAssets).size / 1024).toFixed(1);
  console.log(`Built ${outAssets} (${assetsKiB} KiB)`);

  return { baseCss };
}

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

async function buildMcpUi(baseCss) {
  const entry = path.join(rootDir, 'ui', 'src', 'entry_mcp.ts');
  const outHtml = path.join(rootDir, 'ui', 'dist', 'app.html');

  // Classic inline IIFE avoids module-loader overhead and works under strict sandbox CSP.
  const jsResult = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020'],
    write: false,
  });

  const bundledJs = jsResult.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FileTree</title>
  <style id="ft-base-css">${baseCss}/*__FILETREE_THEME_CSS__*/</style>
</head>
<body>
  <div id="root"></div>
  <script>window.__FILETREE_I18N__=/*__FILETREE_I18N__*/null;window.__FILETREE_FOLDER_SVGS__=/*__FILETREE_FOLDER_SVGS__*/null;window.__FILETREE_BOOT__=/*__FILETREE_BOOT__*/null;</script>
  <script>${bundledJs}</script>
</body>
</html>
`;

  fs.mkdirSync(path.dirname(outHtml), { recursive: true });
  fs.writeFileSync(outHtml, html, 'utf8');
  const sizeKiB = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`Built ${outHtml} (${sizeKiB} KiB)`);
}

const { baseCss } = await buildCssAndAssets();
await Promise.all([
  buildMcpServer(),
  buildMcpUi(baseCss),
]);
