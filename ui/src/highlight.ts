/**
 * Zero-dependency, stateful multi-language syntax highlighter and XSS-safe Markdown renderer.
 *
 * Tracks multi-line block comments (/* ... *\/, <!-- ... -->, --[[ ... ]], <# ... #>,
 * {- ... -}, =begin ... =end) and multi-line Python/Julia docstrings ("""...""", '''...''')
 * across lines so comments and docstrings always render authentically in comment style,
 * while never mis-highlighting comment tokens inside quoted strings.
 */

import { injectFindMarksInLineHtml, type LineFindSpan } from './find.js';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface LangSpec {
  id: string;
  label: string;
  lineComments: string[];
  blockComments?: Array<[string, string]>;
  /** Triple-quoted multi-line strings treated as docstrings/comments (e.g. Python). */
  tripleDocQuotes?: boolean;
  /** Backtick template strings (JS/TS/Go). */
  backtickStrings?: boolean;
  /** Single-quoted strings allowed. */
  singleQuotes?: boolean;
  /** Case-insensitive keywords (SQL, VHDL, Batch). */
  caseInsensitiveKw?: boolean;
  /** Start-of-line `*` comments (SPICE). */
  starLineStartComment?: boolean;
  keywords?: Set<string>;
  specialMode?: 'json' | 'yaml' | 'html' | 'md' | 'diff' | 'plain';
}

const keywordSets = new Map<string, Set<string>>();

/** Install lazy-loaded language keyword dictionaries into the highlighter. */
export function installHighlightKeywords(groups: Record<string, string>): void {
  for (const [id, words] of Object.entries(groups)) {
    if (typeof words === 'string' && words) {
      keywordSets.set(id, new Set(words.split(' ')));
    }
  }
}

/** Return true once the language keyword dictionaries have been installed. */
export function hasHighlightKeywords(): boolean {
  return keywordSets.size > 0;
}

const kw = (group: string): Set<string> | undefined => keywordSets.get(group);

const C_BLK: Array<[string, string]> = [['/*', '*/']];
const cSpec = (id: string, label: string, kwGroup?: string, singleQuotes = true, backtickStrings = false): LangSpec => ({
  id, label, lineComments: ['//'], blockComments: C_BLK, singleQuotes, backtickStrings, keywords: kwGroup ? kw(kwGroup) : undefined,
});
const hashSpec = (id: string, label: string, kwGroup?: string, extra: Partial<LangSpec> = {}): LangSpec => ({
  id, label, lineComments: ['#'], singleQuotes: true, keywords: kwGroup ? kw(kwGroup) : undefined, ...extra,
});

export function detectLangSpec(ext: string, name = ''): LangSpec {
  const lower = name.toLowerCase();
  if (lower === 'makefile' || lower === 'gnumakefile' || ext === '.mk') return hashSpec('makefile', 'Makefile', 'sh');
  if (lower === 'dockerfile' || lower.startsWith('dockerfile.')) return hashSpec('dockerfile', 'Dockerfile', 'sh');
  if (lower === 'cmakelists.txt' || ext === '.cmake') return hashSpec('cmake', 'CMake', 'sh', { singleQuotes: false, blockComments: [['#[[', ']]']] });
  if (lower === '.gitignore' || lower === '.gitattributes' || lower === '.dockerignore' || lower === '.npmignore') return { id: 'ignore', label: 'Ignore', lineComments: ['#'] };
  if (lower === '.env' || lower.startsWith('.env.')) return hashSpec('dotenv', 'Env');

  switch (ext) {
    case '.ts': case '.mts': case '.cts': return cSpec('ts', 'TypeScript', 'js', true, true);
    case '.tsx': return cSpec('tsx', 'TSX', 'js', true, true);
    case '.js': case '.mjs': case '.cjs': return cSpec('js', 'JavaScript', 'js', true, true);
    case '.jsx': return cSpec('jsx', 'JSX', 'js', true, true);
    case '.py': case '.pyi': case '.pyw': return hashSpec('py', 'Python', 'py', { tripleDocQuotes: true });
    case '.rs': return cSpec('rust', 'Rust', 'rust', false);
    case '.go': return cSpec('go', 'Go', 'go', true, true);
    case '.c': case '.h': return cSpec('c', 'C', 'c');
    case '.cpp': case '.cc': case '.cxx': case '.hpp': case '.hh': case '.hxx': return cSpec('cpp', 'C++', 'c');
    case '.java': return cSpec('java', 'Java', 'jvm');
    case '.kt': case '.kts': return cSpec('kotlin', 'Kotlin', 'jvm');
    case '.scala': case '.sc': return cSpec('scala', 'Scala', 'jvm');
    case '.cs': return cSpec('csharp', 'C#', 'jvm');
    case '.swift': return cSpec('swift', 'Swift', 'jvm', false);
    case '.dart': return cSpec('dart', 'Dart', 'jvm');
    case '.v': case '.vh': return cSpec('verilog', 'Verilog', 'hdl', false);
    case '.sv': case '.svh': return cSpec('systemverilog', 'SystemVerilog', 'hdl', false);
    case '.vhd': case '.vhdl': return { id: 'vhdl', label: 'VHDL', lineComments: ['--'], blockComments: C_BLK, caseInsensitiveKw: true, keywords: kw('vhdl') };
    case '.tcl': case '.sdc': case '.upf': return hashSpec('tcl', ext === '.sdc' ? 'SDC' : 'Tcl', 'sh', { singleQuotes: false });
    case '.lib': case '.lef': case '.def': return { id: 'eda', label: ext.slice(1).toUpperCase(), lineComments: ['#', '//'], blockComments: C_BLK };
    case '.sp': case '.spi': case '.cir': case '.cdl': return { id: 'spice', label: 'SPICE', lineComments: ['$'], starLineStartComment: true };
    case '.sh': case '.bash': case '.zsh': case '.fish': return hashSpec('shell', 'Shell', 'sh', { backtickStrings: true });
    case '.ps1': case '.psm1': return hashSpec('powershell', 'PowerShell', 'ps', { blockComments: [['<#', '#>']], caseInsensitiveKw: true });
    case '.sql': return { id: 'sql', label: 'SQL', lineComments: ['--'], blockComments: C_BLK, singleQuotes: true, caseInsensitiveKw: true, keywords: kw('sql') };
    case '.lua': return { id: 'lua', label: 'Lua', lineComments: ['--'], blockComments: [['--[[', ']]']], singleQuotes: true, keywords: kw('lua') };
    case '.rb': case '.rake': case '.gemspec': return hashSpec('ruby', 'Ruby', 'ruby', { blockComments: [['=begin', '=end']] });
    case '.php': return { id: 'php', label: 'PHP', lineComments: ['//', '#'], blockComments: C_BLK, singleQuotes: true, keywords: kw('php') };
    case '.pl': case '.pm': return hashSpec('perl', 'Perl', 'sh');
    case '.r': return hashSpec('r', 'R', 'r');
    case '.jl': return hashSpec('julia', 'Julia', 'julia', { singleQuotes: false, blockComments: [['#=', '=#']], tripleDocQuotes: true });
    case '.hs': return { id: 'haskell', label: 'Haskell', lineComments: ['--'], blockComments: [['{-', '-}']], keywords: kw('haskell') };
    case '.ex': case '.exs': return hashSpec('elixir', 'Elixir', 'elixir', { tripleDocQuotes: true });
    case '.erl': case '.hrl': return { id: 'erlang', label: 'Erlang', lineComments: ['%'], singleQuotes: true };
    case '.tex': case '.sty': case '.bib': return { id: 'latex', label: 'LaTeX', lineComments: ['%'] };
    case '.m': return { id: 'matlab', label: 'MATLAB', lineComments: ['%'], blockComments: [['%{', '%}']], singleQuotes: true, keywords: kw('matlab') };
    case '.nix': return hashSpec('nix', 'Nix', 'nix', { singleQuotes: false, blockComments: C_BLK });
    case '.proto': return cSpec('proto', 'Protobuf', 'proto');
    case '.graphql': case '.gql': return { id: 'graphql', label: 'GraphQL', lineComments: ['#'] };
    case '.lisp': case '.cl': case '.el': case '.scm': case '.clj': case '.cljs': return { id: 'lisp', label: 'Lisp/Clojure', lineComments: [';'] };
    case '.s': case '.asm': return { id: 'asm', label: 'Assembly', lineComments: [';', '#', '//'], blockComments: C_BLK };
    case '.css': return { id: 'css', label: 'CSS', lineComments: [], blockComments: C_BLK, singleQuotes: true, keywords: kw('css') };
    case '.scss': case '.less': return cSpec('scss', ext === '.less' ? 'Less' : 'SCSS', 'css');
    case '.html': case '.htm': case '.xml': case '.svg': case '.vue': case '.svelte': return { id: 'html', label: ext.slice(1).toUpperCase(), lineComments: [], blockComments: [['<!--', '-->']], specialMode: 'html' };
    case '.json': return { id: 'json', label: 'JSON', lineComments: [], specialMode: 'json' };
    case '.jsonc': return { id: 'jsonc', label: 'JSONC', lineComments: ['//'], blockComments: C_BLK, specialMode: 'json' };
    case '.yaml': case '.yml': return { id: 'yaml', label: 'YAML', lineComments: ['#'], specialMode: 'yaml' };
    case '.toml': case '.ini': case '.cfg': case '.conf': case '.properties': return { id: 'toml', label: ext.slice(1).toUpperCase(), lineComments: ['#', ';'], singleQuotes: true };
    case '.md': case '.mdx': return { id: 'md', label: 'Markdown', lineComments: [], blockComments: [['<!--', '-->']], specialMode: 'md' };
    case '.diff': case '.patch': return { id: 'diff', label: 'Diff', lineComments: [], specialMode: 'diff' };
    default: return { id: 'plain', label: ext ? ext.slice(1).toUpperCase() : 'Plain Text', lineComments: [], specialMode: 'plain' };
  }
}

const LANG_DOT_COLORS: Record<string, string> = {
  ts: '#3178c6', tsx: '#3178c6', js: '#f1e05a', jsx: '#61dafb', py: '#3572a5',
  rust: '#dea584', go: '#00add8', c: '#555555', cpp: '#f34b7d', java: '#b07219',
  kotlin: '#a97bff', scala: '#c22d40', csharp: '#178600', swift: '#f05138', dart: '#00b4ab',
  verilog: '#b2b7f8', systemverilog: '#dae1c2', vhdl: '#adb2cb', tcl: '#e4cc98', eda: '#8b5cf6', spice: '#c084fc',
  shell: '#89e051', powershell: '#012456', sql: '#e38c00', lua: '#000080', ruby: '#701516',
  php: '#4f5d95', perl: '#0298c3', r: '#198ce7', julia: '#a270ba', haskell: '#5e5086',
  elixir: '#6e4a7e', erlang: '#b83998', latex: '#3d6117', matlab: '#e16737', nix: '#7e7eff',
  proto: '#3b82f6', graphql: '#e10098', lisp: '#3fb68b', asm: '#6e4c13',
  css: '#563d7c', scss: '#c6538c', html: '#e34c26', json: '#eab308', jsonc: '#eab308',
  yaml: '#cb171e', toml: '#9c4221', md: '#0ea5e9', diff: '#22c55e',
  makefile: '#427819', dockerfile: '#384d54', cmake: '#da3434', ignore: '#f05032', dotenv: '#eab308',
};

export function getLanguageDisplayName(ext: string, name = ''): string {
  return detectLangSpec(ext, name).label;
}

export function getLanguageAccentColor(ext: string, name = ''): string {
  const id = detectLangSpec(ext, name).id;
  if (ext === '.csv' || ext === '.tsv') return '#10b981';
  return LANG_DOT_COLORS[id] ?? '#8b949e';
}

export interface ScanState {
  blockEnd: string | null;
  blockClass: 'tok-cmt' | 'tok-str';
}

function isIdentStart(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
}

function isIdentPart(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 36;
}

function isDigit(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57;
}

function scanSpecialLine(line: string, spec: LangSpec, state: ScanState): string {
  if (spec.specialMode === 'plain' || line.length > 3000) {
    return escapeHtml(line);
  }

  if (spec.specialMode === 'diff') {
    const esc = escapeHtml(line);
    if (line.startsWith('+++') || line.startsWith('---')) return `<span class="tok-meta">${esc}</span>`;
    if (line.startsWith('@@')) return `<span class="tok-hunk">${esc}</span>`;
    if (line.startsWith('+')) return `<span class="tok-add">${esc}</span>`;
    if (line.startsWith('-')) return `<span class="tok-del">${esc}</span>`;
    if (line.startsWith('diff ') || line.startsWith('index ') || line.startsWith('# ')) return `<span class="tok-cmt">${esc}</span>`;
    return esc;
  }

  if (spec.specialMode === 'md') {
    if (state.blockEnd) {
      const endIdx = line.indexOf(state.blockEnd);
      if (endIdx < 0) return `<span class="tok-cmt">${escapeHtml(line)}</span>`;
      const endPos = endIdx + state.blockEnd.length;
      state.blockEnd = null;
      return `<span class="tok-cmt">${escapeHtml(line.slice(0, endPos))}</span>${scanSpecialLine(line.slice(endPos), spec, state)}`;
    }
    const cmtStart = line.indexOf('<!--');
    if (cmtStart >= 0) {
      const before = escapeHtml(line.slice(0, cmtStart));
      const cmtEnd = line.indexOf('-->', cmtStart + 4);
      if (cmtEnd >= 0) {
        return `${before}<span class="tok-cmt">${escapeHtml(line.slice(cmtStart, cmtEnd + 3))}</span>${escapeHtml(line.slice(cmtEnd + 3))}`;
      }
      state.blockEnd = '-->';
      state.blockClass = 'tok-cmt';
      return `${before}<span class="tok-cmt">${escapeHtml(line.slice(cmtStart))}</span>`;
    }
    const esc = escapeHtml(line);
    if (/^\s*#{1,6}\s/.test(line)) return `<span class="tok-kw">${esc}</span>`;
    if (/^\s*```/.test(line)) return `<span class="tok-cmt">${esc}</span>`;
    if (/^\s*>\s?/.test(line)) return `<span class="tok-str">${esc}</span>`;
    return esc
      .replace(/`([^`]+)`/g, '<span class="tok-str">`$1`</span>')
      .replace(/\*\*([^*]+)\*\*/g, '<span class="tok-type">**$1**</span>');
  }

  if (spec.specialMode === 'yaml') {
    // Respect strings before `#` comments.
    let commentIdx = -1;
    let quote: string | null = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quote) {
        if (ch === '\\' && quote === '"') { i++; continue; }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        commentIdx = i;
        break;
      }
    }
    const mainPart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
    const cmtPart = commentIdx >= 0 ? `<span class="tok-cmt">${escapeHtml(line.slice(commentIdx))}</span>` : '';
    const kv = /^(\s*-?\s*)([\w./-]+)(\s*:\s*)(.*)$/.exec(mainPart);
    if (kv) {
      const val = kv[4];
      let valHtml = escapeHtml(val);
      if (/^(true|false|null|~)$/i.test(val.trim())) valHtml = `<span class="tok-kw">${valHtml}</span>`;
      else if (/^-?\d+(\.\d+)?$/.test(val.trim())) valHtml = `<span class="tok-num">${valHtml}</span>`;
      else if (/^["'].*["']$/.test(val.trim())) valHtml = `<span class="tok-str">${valHtml}</span>`;
      return `${escapeHtml(kv[1])}<span class="tok-key">${escapeHtml(kv[2])}</span>${escapeHtml(kv[3])}${valHtml}${cmtPart}`;
    }
    return `${escapeHtml(mainPart)}${cmtPart}`;
  }

  if (spec.specialMode === 'html') {
    let out = '';
    let i = 0;
    const len = line.length;
    while (i < len) {
      if (state.blockEnd) {
        const endIdx = line.indexOf(state.blockEnd, i);
        if (endIdx < 0) {
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
          return out;
        }
        const endPos = endIdx + state.blockEnd.length;
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endPos))}</span>`;
        state.blockEnd = null;
        i = endPos;
        continue;
      }
      if (line.startsWith('<!--', i)) {
        const endIdx = line.indexOf('-->', i + 4);
        if (endIdx < 0) {
          state.blockEnd = '-->';
          state.blockClass = 'tok-cmt';
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
          return out;
        }
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endIdx + 3))}</span>`;
        i = endIdx + 3;
        continue;
      }
      const nextOpen = line.indexOf('<', i);
      if (nextOpen < 0) {
        out += escapeHtml(line.slice(i));
        break;
      }
      if (nextOpen > i) {
        out += escapeHtml(line.slice(i, nextOpen));
        i = nextOpen;
        continue;
      }
      if (line.startsWith('<!--', i)) continue;
      const tagMatch = /^(<\/?)([\w:-]+)([^>]*?)(\/?>)/.exec(line.slice(i));
      if (tagMatch) {
        const attrs = escapeHtml(tagMatch[3]).replace(
          /([\w:@.-]+)(=)(&quot;.*?&quot;|&#39;.*?&#39;)/g,
          '<span class="tok-key">$1</span>$2<span class="tok-str">$3</span>',
        );
        out += `${escapeHtml(tagMatch[1])}<span class="tok-kw">${escapeHtml(tagMatch[2])}</span>${attrs}${escapeHtml(tagMatch[4])}`;
        i += tagMatch[0].length;
      } else {
        out += '&lt;';
        i++;
      }
    }
    return out;
  }

  // JSON / JSONC (supports // and /* */ in JSONC)
  let out = '';
  let i = 0;
  const len = line.length;
  const allowComments = spec.lineComments.length > 0;
  while (i < len) {
    if (state.blockEnd) {
      const endIdx = line.indexOf(state.blockEnd, i);
      if (endIdx < 0) {
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
        return out;
      }
      const endPos = endIdx + state.blockEnd.length;
      out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endPos))}</span>`;
      state.blockEnd = null;
      i = endPos;
      continue;
    }
    if (allowComments && line.startsWith('//', i)) {
      out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
      return out;
    }
    if (allowComments && line.startsWith('/*', i)) {
      const endIdx = line.indexOf('*/', i + 2);
      if (endIdx < 0) {
        state.blockEnd = '*/';
        state.blockClass = 'tok-cmt';
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
        return out;
      }
      out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endIdx + 2))}</span>`;
      i = endIdx + 2;
      continue;
    }
    if (line[i] === '"') {
      let j = i + 1;
      while (j < len) {
        if (line[j] === '\\') { j += 2; continue; }
        if (line[j] === '"') { j++; break; }
        j++;
      }
      const str = line.slice(i, j);
      const rest = line.slice(j);
      const isKey = /^\s*:/.test(rest);
      out += `<span class="${isKey ? 'tok-key' : 'tok-str'}">${escapeHtml(str)}</span>`;
      i = j;
      continue;
    }
    const numMatch = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(line.slice(i));
    if (numMatch && (i === 0 || !isIdentPart(line[i - 1]))) {
      out += `<span class="tok-num">${escapeHtml(numMatch[0])}</span>`;
      i += numMatch[0].length;
      continue;
    }
    const litMatch = /^(true|false|null)\b/.exec(line.slice(i));
    if (litMatch && (i === 0 || !isIdentPart(line[i - 1]))) {
      out += `<span class="tok-kw">${litMatch[0]}</span>`;
      i += litMatch[0].length;
      continue;
    }
    out += escapeHtml(line[i]);
    i++;
  }
  return out;
}

export function scanCodeLine(line: string, spec: LangSpec, state: ScanState): string {
  if (spec.specialMode) return scanSpecialLine(line, spec, state);
  if (line.length > 3000) return escapeHtml(line);

  // SPICE `*` full-line comments
  if (spec.starLineStartComment && /^\s*\*/.test(line)) {
    return `<span class="tok-cmt">${escapeHtml(line)}</span>`;
  }

  const len = line.length;
  let i = 0;
  let out = '';

  while (i < len) {
    // 1. Inside an open multi-line block comment or docstring
    if (state.blockEnd) {
      const endToken = state.blockEnd;
      let searchFrom = i;
      let found = -1;
      while (searchFrom < len) {
        const idx = line.indexOf(endToken, searchFrom);
        if (idx < 0) break;
        // Count preceding backslashes so escaped \"\"\" does not close a docstring prematurely.
        let bs = 0;
        for (let k = idx - 1; k >= i && line[k] === '\\'; k--) bs++;
        if (bs % 2 === 0) {
          found = idx;
          break;
        }
        searchFrom = idx + 1;
      }
      if (found < 0) {
        out += `<span class="${state.blockClass}">${escapeHtml(line.slice(i))}</span>`;
        return out;
      }
      const endPos = found + endToken.length;
      out += `<span class="${state.blockClass}">${escapeHtml(line.slice(i, endPos))}</span>`;
      state.blockEnd = null;
      i = endPos;
      continue;
    }

    // 2. Multi-line block comment start (/*, --[[, <#, {-, #=, =begin)
    if (spec.blockComments) {
      let matchedBlock = false;
      for (const [open, close] of spec.blockComments) {
        if (open === '=begin' && i !== 0) continue;
        if (line.startsWith(open, i)) {
          const endIdx = line.indexOf(close, i + open.length);
          if (endIdx < 0) {
            state.blockEnd = close;
            state.blockClass = 'tok-cmt';
            out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
            return out;
          }
          const endPos = endIdx + close.length;
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endPos))}</span>`;
          i = endPos;
          matchedBlock = true;
          break;
        }
      }
      if (matchedBlock) continue;
    }

    // 3. Python/Julia/Elixir triple-quoted docstrings ("""...""" or '''...''') -> styled as comment/docstring!
    if (spec.tripleDocQuotes) {
      let prefixLen = 0;
      const ch = line[i];
      if ((ch === 'r' || ch === 'R' || ch === 'u' || ch === 'U' || ch === 'f' || ch === 'F' || ch === 'b' || ch === 'B') && i + 3 < len) {
        if (line.startsWith('"""', i + 1) || line.startsWith("'''", i + 1)) {
          prefixLen = 1;
        }
      }
      const startQuote = line.slice(i + prefixLen, i + prefixLen + 3);
      if (startQuote === '"""' || startQuote === "'''") {
        let searchFrom = i + prefixLen + 3;
        let found = -1;
        while (searchFrom < len) {
          const idx = line.indexOf(startQuote, searchFrom);
          if (idx < 0) break;
          let bs = 0;
          for (let k = idx - 1; k >= i && line[k] === '\\'; k--) bs++;
          if (bs % 2 === 0) {
            found = idx;
            break;
          }
          searchFrom = idx + 1;
        }
        if (found < 0) {
          state.blockEnd = startQuote;
          state.blockClass = 'tok-cmt';
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
          return out;
        }
        const endPos = found + 3;
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endPos))}</span>`;
        i = endPos;
        continue;
      }
    }

    // 4. Single-line comments (checked before identifiers/strings when not inside a string)
    if (spec.lineComments.length > 0) {
      for (const lc of spec.lineComments) {
        if (line.startsWith(lc, i)) {
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
          return out;
        }
      }
    }

    const ch = line[i];

    // 5. Quoted strings ("...", '...', `...`)
    if (ch === '"' || (ch === "'" && spec.singleQuotes) || (ch === '`' && spec.backtickStrings)) {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (line[j] === '\\') { j += 2; continue; }
        if (line[j] === quote) { j++; break; }
        j++;
      }
      out += `<span class="tok-str">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // 6. Decorators / Preprocessor / Macros (@decorator, #include)
    if ((ch === '@' || (ch === '#' && (spec.id === 'c' || spec.id === 'cpp' || spec.id === 'csharp'))) && i + 1 < len && isIdentStart(line[i + 1])) {
      let j = i + 2;
      while (j < len && isIdentPart(line[j])) j++;
      out += `<span class="tok-dec">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // 7. Numbers (including hex 0x..., Verilog literals 8'hFF)
    if (isDigit(ch) && (i === 0 || !isIdentPart(line[i - 1]))) {
      const m = /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d+'[bBdDhHoO][0-9a-fA-FxXzZ_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)/.exec(line.slice(i));
      if (m) {
        out += `<span class="tok-num">${escapeHtml(m[0])}</span>`;
        i += m[0].length;
        continue;
      }
    }

    // 8. Identifiers: constants, keywords, function calls/defs, types, properties
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < len && isIdentPart(line[j])) j++;
      const word = line.slice(i, j);
      const lookup = spec.caseInsensitiveKw ? word.toLowerCase() : word;
      let k = j;
      while (k < len && line[k] === ' ') k++;
      const followedByParen = k < len && line[k] === '(';

      if (word === 'true' || word === 'false' || word === 'null' || word === 'undefined' || word === 'True' || word === 'False' || word === 'None' || word === 'nil' || word === 'nullptr' || word === 'NULL' || word === 'self' || word === 'cls' || word === 'this' || word === 'super') {
        out += `<span class="tok-const">${escapeHtml(word)}</span>`;
      } else if (spec.keywords?.has(lookup)) {
        out += `<span class="tok-kw">${escapeHtml(word)}</span>`;
      } else if (followedByParen) {
        out += `<span class="tok-fn">${escapeHtml(word)}</span>`;
      } else if (/^_?[A-Z][A-Z0-9_]{1,}$/.test(word)) {
        out += `<span class="tok-const">${escapeHtml(word)}</span>`;
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word) && word.length > 1) {
        out += `<span class="tok-type">${escapeHtml(word)}</span>`;
      } else {
        out += escapeHtml(word);
      }
      i = j;
      continue;
    }

    // 9. Multi-char & key operators (=>, ->, ::, ==, !=, <=, >=, :=, &&, ||)
    const two = line.slice(i, i + 2);
    if (two === '=>' || two === '->' || two === '::' || two === '==' || two === '!=' || two === '<=' || two === '>=' || two === ':=' || two === '&&' || two === '||' || two === '+=' || two === '-=') {
      out += `<span class="tok-op">${escapeHtml(two)}</span>`;
      i += 2;
      continue;
    }
    if (ch === '=' || ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '<' || ch === '>' || ch === '!' || ch === '|' || ch === '&' || ch === '?') {
      out += `<span class="tok-op">${escapeHtml(ch)}</span>`;
      i++;
      continue;
    }

    out += escapeHtml(ch);
    i++;
  }

  return out;
}

/**
 * Highlight all lines of a document preserving multi-line comment/docstring state.
 */
export function highlightLines(content: string, ext: string, name = ''): string[] {
  const spec = detectLangSpec(ext, name);
  const lines = content.split('\n');
  const effectiveSpec: LangSpec =
    lines.length > 4500 ? { id: 'plain', label: spec.label, lineComments: [], specialMode: 'plain' } : spec;

  const state: ScanState = { blockEnd: null, blockClass: 'tok-cmt' };
  const out = new Array<string>(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
    out[i] = scanCodeLine(rawLine, effectiveSpec, state);
  }
  return out;
}

/**
 * Render source code lines with gutter line numbers (used for read-only / truncated files).
 */
export function renderHighlightedCode(
  content: string,
  ext: string,
  name: string,
  highlightLine?: number,
  findHighlights?: Map<number, LineFindSpan[]>,
): string {
  const highlighted = highlightLines(content, ext, name);
  const hasFind = Boolean(findHighlights && findHighlights.size > 0);
  const rows = new Array<string>(highlighted.length);
  for (let i = 0; i < highlighted.length; i++) {
    const ln = i + 1;
    const isHit = highlightLine === ln;
    const lineHtml = hasFind ? injectFindMarksInLineHtml(highlighted[i], findHighlights!.get(i)) : highlighted[i];
    const html = lineHtml.length === 0 ? '&nbsp;' : lineHtml;
    rows[i] =
      `<div class="code-line${isHit ? ' is-highlight' : ''}" data-line="${ln}">` +
      `<span class="ln">${ln}</span><span class="lc">${html}</span></div>`;
  }
  return rows.join('');
}

/**
 * Render exact character-aligned HTML for the live syntax-highlighted code editor overlay.
 * Preserves exact newline structure so transparent textarea caret aligns pixel-for-pixel.
 */
export function renderEditorHighlightHtml(
  content: string,
  ext: string,
  name: string,
  highlightLine?: number,
  findHighlights?: Map<number, LineFindSpan[]>,
): string {
  const highlighted = highlightLines(content, ext, name);
  if (findHighlights && findHighlights.size > 0) {
    for (const [lineIdx, spans] of findHighlights) {
      if (lineIdx >= 0 && lineIdx < highlighted.length) {
        highlighted[lineIdx] = injectFindMarksInLineHtml(highlighted[lineIdx], spans);
      }
    }
  }
  if (highlightLine && highlightLine >= 1 && highlightLine <= highlighted.length) {
    highlighted[highlightLine - 1] = `<mark class="ed-hit">${highlighted[highlightLine - 1] || ' '}</mark>`;
  }
  // Trailing newline ensures <pre> scrolls identically when textarea ends with a blank line.
  return highlighted.join('\n') + '\n';
}
