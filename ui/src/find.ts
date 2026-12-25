/**
 * Pure OS-aware keyboard shortcut definitions and in-file Find & Replace engine.
 *
 * Detects the local client OS in the browser (essential over Remote SSH so macOS
 * uses Cmd+F / Option+Cmd+F while Windows & Linux use Ctrl+F / Ctrl+H), computes
 * bounded match ranges, supports literal and regex replacements, and injects
 * pixel-aligned `<mark>` highlights into syntax-highlighted HTML or rendered DOM.
 */

export interface KeyEventLike {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export type ShortcutAction = 'find' | 'replace' | 'save' | 'globalSearch' | 'findNext' | 'findPrev';

export interface ShortcutLabels {
  isMac: boolean;
  mod: string;
  find: string;
  replace: string;
  save: string;
  globalSearch: string;
  findNext: string;
  findPrev: string;
}

export interface FindOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  useRegex: boolean;
}

export interface FindMatch {
  start: number;
  end: number;
  line: number;
  col: number;
}

export interface FindResult {
  matches: FindMatch[];
  truncated: boolean;
  error: string | null;
}

export interface LineFindSpan {
  start: number;
  end: number;
  matchIndex: number;
  active: boolean;
}

export const MAX_FIND_MATCHES = 5000;

const WORD_CHAR_RE = /[\p{L}\p{N}_]/u;

/** Detect whether the local client OS is macOS (or Apple mobile) from browser metadata. */
export function detectIsMacPlatform(platformOverride?: string): boolean {
  const raw =
    platformOverride ??
    (typeof navigator !== 'undefined'
      ? ((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
          navigator.platform ||
          navigator.userAgent ||
          '')
      : '');
  return /mac|iphone|ipad|ipod/i.test(raw);
}

/** Return OS-native keyboard shortcut labels for tooltips and empty-state hints. */
export function getShortcutLabels(isMac: boolean): ShortcutLabels {
  return isMac
    ? {
        isMac: true,
        mod: '⌘',
        find: '⌘F',
        replace: '⌥⌘F',
        save: '⌘S',
        globalSearch: '⌘P',
        findNext: 'Enter / ⌘G',
        findPrev: 'Shift+Enter / ⇧⌘G',
      }
    : {
        isMac: false,
        mod: 'Ctrl+',
        find: 'Ctrl+F',
        replace: 'Ctrl+H',
        save: 'Ctrl+S',
        globalSearch: 'Ctrl+P',
        findNext: 'Enter / F3',
        findPrev: 'Shift+Enter / Shift+F3',
      };
}

function keyMatches(ev: KeyEventLike, letter: string, code: string, allowCodeFallback = false): boolean {
  if (ev.key.toLowerCase() === letter) return true;
  // On macOS, Option+Cmd+F emits "ƒ" in ev.key on standard layouts; fall back to physical key code.
  return allowCodeFallback && ev.code === code;
}

/** Match a keyboard event against the single OS-specific shortcut definition. */
export function matchShortcut(ev: KeyEventLike, action: ShortcutAction, isMac: boolean): boolean {
  const primaryOnly = isMac ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey;
  switch (action) {
    case 'find':
      return primaryOnly && !ev.altKey && !ev.shiftKey && keyMatches(ev, 'f', 'KeyF');
    case 'replace':
      if (isMac) {
        return ev.metaKey && ev.altKey && !ev.ctrlKey && !ev.shiftKey && keyMatches(ev, 'f', 'KeyF', true);
      }
      return ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.shiftKey && keyMatches(ev, 'h', 'KeyH');
    case 'save':
      return primaryOnly && !ev.altKey && !ev.shiftKey && keyMatches(ev, 's', 'KeyS');
    case 'globalSearch':
      return primaryOnly && !ev.altKey && !ev.shiftKey && keyMatches(ev, 'p', 'KeyP');
    case 'findNext':
      if (!ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && ev.key === 'F3') return true;
      return isMac && ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && keyMatches(ev, 'g', 'KeyG');
    case 'findPrev':
      if (!ev.metaKey && !ev.ctrlKey && !ev.altKey && ev.shiftKey && ev.key === 'F3') return true;
      return isMac && ev.metaKey && !ev.ctrlKey && !ev.altKey && ev.shiftKey && keyMatches(ev, 'g', 'KeyG');
  }
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileFindRegex(
  query: string,
  opts: FindOptions,
  globalFlag = true,
): { regex: RegExp | null; error: string | null } {
  if (!query) return { regex: null, error: null };
  const source = opts.useRegex ? query : escapeRegExp(query);
  const flags = `${globalFlag ? 'g' : ''}${opts.caseSensitive ? '' : 'i'}`;
  try {
    return { regex: new RegExp(source, flags), error: null };
  } catch (err) {
    return { regex: null, error: err instanceof Error ? err.message : String(err) };
  }
}

function satisfiesWholeWord(text: string, start: number, end: number): boolean {
  if (end <= start) return false;
  const first = text[start];
  const last = text[end - 1];
  if (WORD_CHAR_RE.test(first) && start > 0 && WORD_CHAR_RE.test(text[start - 1])) {
    return false;
  }
  if (WORD_CHAR_RE.test(last) && end < text.length && WORD_CHAR_RE.test(text[end])) {
    return false;
  }
  return true;
}

function computeLineStarts(text: string): number[] {
  const starts: number[] = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

/** Find all bounded, non-overlapping occurrences of `query` inside `text`. */
export function findMatchesInText(
  text: string,
  query: string,
  opts: FindOptions,
  maxMatches = MAX_FIND_MATCHES,
): FindResult {
  if (!query) return { matches: [], truncated: false, error: null };
  const { regex, error } = compileFindRegex(query, opts, true);
  if (error || !regex) return { matches: [], truncated: false, error };

  const lineStarts = computeLineStarts(text);
  const matches: FindMatch[] = [];
  let truncated = false;
  let lineIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = regex.exec(text)) !== null) {
    const start = m.index;
    const len = m[0].length;
    if (len === 0) {
      // Guard against zero-length regex matches causing infinite loops.
      if (regex.lastIndex >= text.length) break;
      regex.lastIndex = start + 1;
      continue;
    }
    const end = start + len;
    if (opts.wholeWord && !satisfiesWholeWord(text, start, end)) {
      continue;
    }
    if (matches.length >= maxMatches) {
      truncated = true;
      break;
    }
    while (lineIdx + 1 < lineStarts.length && lineStarts[lineIdx + 1] <= start) {
      lineIdx++;
    }
    matches.push({
      start,
      end,
      line: lineIdx + 1,
      col: start - lineStarts[lineIdx] + 1,
    });
  }

  return { matches, truncated, error: null };
}

/** Pick the match at or immediately after `cursorOffset` (wrapping to index 0). */
export function findNearestMatchIndex(matches: FindMatch[], cursorOffset: number): number {
  if (matches.length === 0) return -1;
  const idx = matches.findIndex((m) => m.end > cursorOffset);
  return idx >= 0 ? idx : 0;
}

/** Replace one specific match and return the updated document text plus new selection end. */
export function replaceSingleMatch(
  text: string,
  match: FindMatch,
  query: string,
  replacement: string,
  opts: FindOptions,
): { text: string; nextCursor: number } {
  const slice = text.slice(match.start, match.end);
  const singleRegex = opts.useRegex ? compileFindRegex(query, opts, false).regex : null;
  const rep = singleRegex ? slice.replace(singleRegex, replacement) : replacement;
  return {
    text: text.slice(0, match.start) + rep + text.slice(match.end),
    nextCursor: match.start + rep.length,
  };
}

/** Replace all matches in a single linear pass and return the updated document text and count. */
export function replaceAllMatches(
  text: string,
  query: string,
  replacement: string,
  opts: FindOptions,
): { text: string; count: number; error: string | null } {
  if (!query) return { text, count: 0, error: null };
  // Use an uncapped scan for Replace All so large files replace every occurrence consistently.
  const { matches, error } = findMatchesInText(text, query, opts, Number.MAX_SAFE_INTEGER);
  if (error || matches.length === 0) return { text, count: 0, error };

  const singleRegex = opts.useRegex ? compileFindRegex(query, opts, false).regex : null;
  let out = '';
  let lastEnd = 0;
  for (const m of matches) {
    out += text.slice(lastEnd, m.start) + (singleRegex ? text.slice(m.start, m.end).replace(singleRegex, replacement) : replacement);
    lastEnd = m.end;
  }
  return { text: out + text.slice(lastEnd), count: matches.length, error: null };
}

/**
 * Partition document-offset matches into per-line column spans (0-based line index).
 * Handles both single-line and multi-line matches seamlessly.
 */
export function buildLineMatchMap(
  text: string,
  matches: FindMatch[],
  activeIndex: number,
): Map<number, LineFindSpan[]> {
  const map = new Map<number, LineFindSpan[]>();
  if (matches.length === 0) return map;

  const lineStarts = computeLineStarts(text);
  const lineCount = lineStarts.length;

  const lineContentLen = (li: number): number => {
    const start = lineStarts[li];
    const nextStart = li + 1 < lineCount ? lineStarts[li + 1] - 1 : text.length;
    return nextStart > start && text.charCodeAt(nextStart - 1) === 13 ? nextStart - start - 1 : nextStart - start;
  };

  let curLine = 0;
  for (let mi = 0; mi < matches.length; mi++) {
    const m = matches[mi];
    while (curLine + 1 < lineCount && lineStarts[curLine + 1] <= m.start) {
      curLine++;
    }
    const isActive = mi === activeIndex;
    let li = curLine;
    while (li < lineCount && lineStarts[li] < m.end) {
      const lStart = lineStarts[li];
      const lLen = lineContentLen(li);
      const spanStart = Math.max(0, m.start - lStart);
      const spanEnd = Math.min(lLen, m.end - lStart);
      if (spanEnd > spanStart) {
        let arr = map.get(li);
        if (!arr) {
          arr = [];
          map.set(li, arr);
        }
        arr.push({ start: spanStart, end: spanEnd, matchIndex: mi, active: isActive });
      }
      li++;
    }
  }
  return map;
}

/**
 * Inject `<mark class="find-hit">` wrappers into syntax-highlighted line HTML without
 * splitting HTML tags or entities (`&amp;`, `&lt;`, etc.) and without shifting layout.
 */
export function injectFindMarksInLineHtml(lineHtml: string, spans: LineFindSpan[] | undefined): string {
  if (!spans || spans.length === 0 || !lineHtml) return lineHtml;

  let out = '';
  let i = 0;
  let col = 0;
  let si = 0;
  let markOpen = false;
  const len = lineHtml.length;

  const openMark = (sp: LineFindSpan): void => {
    out += `<mark class="find-hit${sp.active ? ' active' : ''}" data-find-idx="${sp.matchIndex}">`;
    markOpen = true;
  };
  const closeMark = (): void => {
    if (markOpen) {
      out += '</mark>';
      markOpen = false;
    }
  };

  while (i < len) {
    if (lineHtml.charCodeAt(i) === 60 /* '<' */) {
      const closeIdx = lineHtml.indexOf('>', i + 1);
      if (closeIdx < 0) {
        out += lineHtml.slice(i);
        break;
      }
      // Keep <mark> strictly nested inside syntax <span> elements.
      closeMark();
      out += lineHtml.slice(i, closeIdx + 1);
      i = closeIdx + 1;
      continue;
    }

    let tok: string;
    if (lineHtml.charCodeAt(i) === 38 /* '&' */) {
      const semi = lineHtml.indexOf(';', i + 1);
      if (semi > i && semi - i <= 10) {
        tok = lineHtml.slice(i, semi + 1);
        i = semi + 1;
      } else {
        tok = '&';
        i++;
      }
    } else {
      tok = lineHtml[i];
      i++;
    }

    while (si < spans.length && col >= spans[si].end) {
      closeMark();
      si++;
    }

    if (si < spans.length && col >= spans[si].start && col < spans[si].end) {
      if (!markOpen) openMark(spans[si]);
    } else {
      closeMark();
    }

    out += tok;
    col++;

    if (markOpen && si < spans.length && col >= spans[si].end) {
      closeMark();
      si++;
    }
  }

  closeMark();
  return out;
}

/** Remove all previously injected `<mark class="find-hit">` elements inside a rendered container. */
export function clearDomFindMarks(container: HTMLElement): void {
  const marks = container.querySelectorAll<HTMLElement>('mark.find-hit');
  if (marks.length === 0) return;
  const touchedParents = new Set<Node>();
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    parent.replaceChild(document.createTextNode(mark.textContent ?? ''), mark);
    touchedParents.add(parent);
  }
  for (const p of touchedParents) {
    p.normalize();
  }
}

/** Highlight all matches across text nodes inside a rendered preview/diff/table container. */
export function applyDomFindMarks(
  container: HTMLElement,
  query: string,
  opts: FindOptions,
  activeIndex: number,
  maxMatches = MAX_FIND_MATCHES,
): { total: number; truncated: boolean; error: string | null } {
  clearDomFindMarks(container);
  if (!query) return { total: 0, truncated: false, error: null };

  const { regex, error } = compileFindRegex(query, opts, true);
  if (error || !regex) return { total: 0, truncated: false, error };

  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest('.ln, script, style, .find-widget')) {
        return NodeFilter.FILTER_REJECT;
      }
      return node.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  let cur: Node | null;
  while ((cur = walker.nextNode()) !== null) {
    textNodes.push(cur as Text);
  }

  let total = 0;
  let truncated = false;

  for (const node of textNodes) {
    const value = node.nodeValue ?? '';
    if (!value) continue;
    regex.lastIndex = 0;
    const ranges: Array<{ start: number; end: number; idx: number }> = [];
    let m: RegExpExecArray | null;
    while ((m = regex.exec(value)) !== null) {
      const start = m.index;
      const len = m[0].length;
      if (len === 0) {
        if (regex.lastIndex >= value.length) break;
        regex.lastIndex = start + 1;
        continue;
      }
      const end = start + len;
      if (opts.wholeWord && !satisfiesWholeWord(value, start, end)) continue;
      if (total >= maxMatches) {
        truncated = true;
        break;
      }
      ranges.push({ start, end, idx: total++ });
    }
    if (ranges.length === 0) {
      if (truncated) break;
      continue;
    }

    const frag = document.createDocumentFragment();
    let last = 0;
    for (const r of ranges) {
      if (r.start > last) {
        frag.appendChild(document.createTextNode(value.slice(last, r.start)));
      }
      const mark = document.createElement('mark');
      mark.className = 'find-hit';
      mark.dataset.findIdx = String(r.idx);
      mark.textContent = value.slice(r.start, r.end);
      frag.appendChild(mark);
      last = r.end;
    }
    if (last < value.length) {
      frag.appendChild(document.createTextNode(value.slice(last)));
    }
    node.parentNode?.replaceChild(frag, node);
    if (truncated) break;
  }

  if (total > 0) {
    const safeIdx = ((activeIndex % total) + total) % total;
    for (const el of container.querySelectorAll<HTMLElement>(`mark.find-hit[data-find-idx="${safeIdx}"]`)) {
      el.classList.add('active');
    }
  }

  return { total, truncated, error: null };
}
