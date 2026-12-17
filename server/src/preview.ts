/**
 * Server-side XSS-safe HTML renderers for read-only views (Git Diff, Markdown, CSV/TSV).
 *
 * Keeps these parsers off the initial browser HTML bundle so Remote SSH opens stay minimal.
 */

import {
  detectLangSpec,
  escapeHtml,
  highlightLines,
  installHighlightKeywords,
  scanCodeLine,
  type ScanState,
} from '../../ui/src/highlight.js';
import { HIGHLIGHT_KEYWORD_GROUPS } from '../../ui/src/highlight_keywords.js';

installHighlightKeywords(HIGHLIGHT_KEYWORD_GROUPS);

export function renderDiffHtml(diff: string): string {
  const spec = detectLangSpec('.diff');
  const state: ScanState = { blockEnd: null, blockClass: 'tok-cmt' };
  const lines = diff.split('\n');
  return lines
    .map((line, idx) => {
      const raw = line.endsWith('\r') ? line.slice(0, -1) : line;
      let rowCls = 'diff-ctx';
      if (raw.startsWith('+++') || raw.startsWith('---') || raw.startsWith('diff ') || raw.startsWith('index ')) {
        rowCls = 'diff-meta';
      } else if (raw.startsWith('@@')) {
        rowCls = 'diff-hunk';
      } else if (raw.startsWith('+')) {
        rowCls = 'diff-add';
      } else if (raw.startsWith('-')) {
        rowCls = 'diff-del';
      }
      return `<div class="code-line ${rowCls}"><span class="ln">${idx + 1}</span><span class="lc">${scanCodeLine(raw || ' ', spec, state)}</span></div>`;
    })
    .join('');
}

function renderInlineMarkdown(text: string): string {
  const codeSpans: string[] = [];
  let out = escapeHtml(text).replace(/`([^`]+)`/g, (_m, code: string) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  out = out.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return out.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx: string) => codeSpans[Number(idx)] ?? '');
}

const FENCE_LANG_TO_EXT: Record<string, { ext: string; name?: string }> = {
  py: { ext: '.py' }, python: { ext: '.py' },
  ts: { ext: '.ts' }, typescript: { ext: '.ts' },
  tsx: { ext: '.tsx' }, jsx: { ext: '.jsx' },
  js: { ext: '.js' }, javascript: { ext: '.js' }, mjs: { ext: '.mjs' }, cjs: { ext: '.cjs' },
  rs: { ext: '.rs' }, rust: { ext: '.rs' },
  go: { ext: '.go' }, golang: { ext: '.go' },
  c: { ext: '.c' }, cpp: { ext: '.cpp' }, 'c++': { ext: '.cpp' }, cxx: { ext: '.cpp' },
  cs: { ext: '.cs' }, csharp: { ext: '.cs' }, 'c#': { ext: '.cs' },
  java: { ext: '.java' }, kt: { ext: '.kt' }, kotlin: { ext: '.kt' }, scala: { ext: '.scala' }, swift: { ext: '.swift' }, dart: { ext: '.dart' },
  v: { ext: '.v' }, verilog: { ext: '.v' }, sv: { ext: '.sv' }, systemverilog: { ext: '.sv' }, vhdl: { ext: '.vhd' },
  tcl: { ext: '.tcl' }, sdc: { ext: '.sdc' }, spice: { ext: '.sp' },
  sh: { ext: '.sh' }, shell: { ext: '.sh' }, bash: { ext: '.sh' }, zsh: { ext: '.sh' }, fish: { ext: '.sh' },
  ps1: { ext: '.ps1' }, powershell: { ext: '.ps1' },
  sql: { ext: '.sql' }, lua: { ext: '.lua' }, rb: { ext: '.rb' }, ruby: { ext: '.rb' },
  php: { ext: '.php' }, pl: { ext: '.pl' }, perl: { ext: '.pl' }, r: { ext: '.r' },
  jl: { ext: '.jl' }, julia: { ext: '.jl' }, hs: { ext: '.hs' }, haskell: { ext: '.hs' },
  ex: { ext: '.ex' }, elixir: { ext: '.ex' }, erl: { ext: '.erl' }, erlang: { ext: '.erl' },
  tex: { ext: '.tex' }, latex: { ext: '.tex' }, matlab: { ext: '.m' }, nix: { ext: '.nix' },
  proto: { ext: '.proto' }, protobuf: { ext: '.proto' }, graphql: { ext: '.graphql' }, gql: { ext: '.gql' },
  lisp: { ext: '.lisp' }, clojure: { ext: '.clj' }, asm: { ext: '.asm' },
  css: { ext: '.css' }, scss: { ext: '.scss' }, less: { ext: '.less' },
  html: { ext: '.html' }, xml: { ext: '.xml' }, svg: { ext: '.svg' }, vue: { ext: '.vue' }, svelte: { ext: '.svelte' },
  json: { ext: '.json' }, jsonc: { ext: '.jsonc' }, yaml: { ext: '.yaml' }, yml: { ext: '.yml' },
  toml: { ext: '.toml' }, ini: { ext: '.ini' }, md: { ext: '.md' }, markdown: { ext: '.md' }, diff: { ext: '.diff' }, patch: { ext: '.patch' },
  dockerfile: { ext: '', name: 'Dockerfile' }, docker: { ext: '', name: 'Dockerfile' },
  makefile: { ext: '', name: 'Makefile' }, make: { ext: '', name: 'Makefile' },
  cmake: { ext: '.cmake', name: 'CMakeLists.txt' },
};

/**
 * Lightweight, XSS-safe Markdown preview renderer with stateful syntax highlighting inside code blocks.
 */
export function renderMarkdownPreview(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    const fence = /^```([\w+#.-]*)/.exec(line.trim());
    if (fence) {
      const langKey = (fence[1] || '').toLowerCase();
      const mapped = FENCE_LANG_TO_EXT[langKey];
      const langExt = mapped ? mapped.ext : (langKey ? `.${langKey}` : '');
      const langName = mapped?.name ?? (fence[1] || '');
      const rawBlock: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        rawBlock.push(lines[i]);
        i++;
      }
      i++;
      const highlighted = highlightLines(rawBlock.join('\n'), langExt, langName);
      const langBadge = fence[1] ? `<div class="md-code-lang">${escapeHtml(fence[1])}</div>` : '';
      out.push(`<div class="md-code-block">${langBadge}<pre class="md-pre"><code>${highlighted.join('\n')}</code></pre></div>`);
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(line.trim())) {
      out.push('<hr/>');
      i++;
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      const lvl = heading[1].length;
      out.push(`<h${lvl}>${renderInlineMarkdown(heading[2])}</h${lvl}>`);
      i++;
      continue;
    }

    if (line.trimStart().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push(`<blockquote>${quoteLines.map((l) => renderInlineMarkdown(l)).join('<br/>')}</blockquote>`);
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseCells(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        bodyRows.push(parseCells(lines[i]));
        i++;
      }
      out.push(
        `<div class="md-table-wrap"><table><thead><tr>${headers.map((h) => `<th>${renderInlineMarkdown(h)}</th>`).join('')}</tr></thead>` +
          `<tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${renderInlineMarkdown(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
      );
      continue;
    }

    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const tag = ordered ? 'ol' : 'ul';
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, '');
        const task = /^\[( |x|X)\]\s+(.*)$/.exec(text);
        if (task) {
          const checked = task[1].toLowerCase() === 'x';
          items.push(`<li class="md-task"><input type="checkbox" disabled ${checked ? 'checked' : ''}/> ${renderInlineMarkdown(task[2])}</li>`);
        } else {
          items.push(`<li>${renderInlineMarkdown(text)}</li>`);
        }
        i++;
      }
      out.push(`<${tag}>${items.join('')}</${tag}>`);
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6}\s|```|>|\s*([-*+]|\d+\.)\s|(\*{3,}|-{3,}|_{3,})\s*$)/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    out.push(`<p>${para.map((l) => renderInlineMarkdown(l)).join('<br/>')}</p>`);
  }

  return `<article class="md-preview">${out.join('')}</article>`;
}

function parseDelimitedRows(text: string, delimiter: string, maxRows = 500): { rows: string[][]; truncated: boolean } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let truncated = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        rows.push(row);
        if (rows.length >= maxRows + 1) {
          truncated = true;
          break;
        }
      }
      row = [];
    } else {
      field += ch;
    }
  }
  if (!truncated && (field !== '' || row.length > 0)) {
    row.push(field);
    rows.push(row);
  }
  return { rows, truncated };
}

/**
 * Render CSV / TSV text as a sticky-header data table preview.
 */
export function renderCsvTablePreview(content: string, isTsv = false): string {
  const { rows, truncated } = parseDelimitedRows(content, isTsv ? '\t' : ',', 400);
  if (rows.length === 0) {
    return '<div class="empty-state">Empty table</div>';
  }
  const headers = rows[0];
  const body = rows.slice(1);
  const colCount = Math.max(headers.length, ...body.slice(0, 50).map((r) => r.length));
  const paddedHeaders = Array.from({ length: colCount }, (_, idx) => headers[idx] ?? `Col ${idx + 1}`);

  const headHtml = `<tr><th class="csv-rn">#</th>${paddedHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>`;
  const bodyHtml = body
    .map(
      (r, idx) =>
        `<tr><td class="csv-rn">${idx + 1}</td>${Array.from(
          { length: colCount },
          (_, c) => `<td>${escapeHtml(r[c] ?? '')}</td>`,
        ).join('')}</tr>`,
    )
    .join('');

  const footer = truncated
    ? `<div class="csv-footer">Showing first 400 rows (${colCount} columns)</div>`
    : `<div class="csv-footer">${body.length} rows · ${colCount} columns</div>`;

  return `<div class="csv-preview-wrap"><table class="csv-table"><thead>${headHtml}</thead><tbody>${bodyHtml}</tbody></table>${footer}</div>`;
}
