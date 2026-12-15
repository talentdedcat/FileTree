/**
 * Crisp VS Code-inspired inline SVG icons for UI chrome, file types,
 * and 8 switchable semantic folder styles (Material, Catppuccin, Symbols,
 * Bearded, macOS, VSCode Classic, Outline, Minimal).
 */

import type { FolderStyle } from './types.js';

function uiSvg(body: string, cls = 'ic', viewBox = '0 0 16 16'): string {
  return `<svg class="${cls}" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

function fSvg(body: string, viewBox = '0 0 16 16'): string {
  return `<svg class="ic ic-ft" viewBox="${viewBox}" fill="none" aria-hidden="true">${body}</svg>`;
}

export const ICONS = {
  chevronRight: uiSvg('<path d="M6 3.5L10.5 8L6 12.5"/>', 'ic ic-chev'),
  chevronDown: uiSvg('<path d="M3.5 6L8 10.5L12.5 6"/>', 'ic ic-chev'),
  folderClosed: `<svg class="ic ic-folder" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.4 3.8C1.4 2.97 2.07 2.3 2.9 2.3H6.15C6.54 2.3 6.91 2.46 7.18 2.75L8.05 3.7H13.1C13.93 3.7 14.6 4.37 14.6 5.2V6.3H1.4V3.8Z" fill="currentColor" fill-opacity="0.72"/><rect x="1.4" y="4.75" width="13.2" height="8.95" rx="1.85" fill="currentColor"/><path d="M2.6 5.45H13.4" stroke="#FFFFFF" stroke-opacity="0.32" stroke-width="0.75" stroke-linecap="round"/><path d="M2.8 13.05H13.2" stroke="#000000" stroke-opacity="0.16" stroke-width="0.75" stroke-linecap="round"/></svg>`,
  folderOpen: `<svg class="ic ic-folder-open" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.4 3.8C1.4 2.97 2.07 2.3 2.9 2.3H6.1C6.49 2.3 6.86 2.46 7.13 2.75L7.95 3.7H12.7C13.53 3.7 14.2 4.37 14.2 5.2V6.35H3.35L1.4 12.6V3.8Z" fill="currentColor" fill-opacity="0.62"/><path d="M1.75 13.55C1.55 13.55 1.4 13.36 1.46 13.16L3.1 6.85C3.22 6.4 3.63 6.1 4.1 6.1H14.25C14.78 6.1 15.16 6.62 15.01 7.13L13.38 12.8C13.25 13.24 12.85 13.55 12.38 13.55H1.75Z" fill="currentColor"/><path d="M4.2 6.75H13.85" stroke="#FFFFFF" stroke-opacity="0.34" stroke-width="0.75" stroke-linecap="round"/></svg>`,
  folderCatppuccinClosed: `<svg class="ic ic-folder" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.75 4.25C1.75 3.17 2.62 2.3 3.7 2.3H6.05C6.53 2.3 6.99 2.51 7.31 2.87L8.18 3.85H12.3C13.38 3.85 14.25 4.72 14.25 5.8V11.55C14.25 12.63 13.38 13.5 12.3 13.5H3.7C2.62 13.5 1.75 12.63 1.75 11.55V4.25Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/><path d="M2.2 6.05H13.8" stroke="currentColor" stroke-opacity="0.48" stroke-width="1.05"/><path d="M6.1 10.65H9.9" stroke="currentColor" stroke-opacity="0.72" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  folderCatppuccinOpen: `<svg class="ic ic-folder-open" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.75 4.2C1.75 3.15 2.6 2.3 3.65 2.3H6.05C6.5 2.3 6.93 2.5 7.24 2.84L8.05 3.75H12.15C13.2 3.75 14.05 4.6 14.05 5.65V6.35H4.25C3.48 6.35 2.82 6.86 2.62 7.6L1.75 11.1V4.2Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M1.85 12.85L3.35 7.35C3.52 6.72 4.09 6.28 4.75 6.28H13.55C14.28 6.28 14.79 6.99 14.57 7.68L13.15 12.38C12.96 13.02 12.37 13.45 11.71 13.45H2.45C1.96 13.45 1.72 13.3 1.85 12.85Z" fill="currentColor" fill-opacity="0.34" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>`,
  folderSymbolsClosed: `<svg class="ic ic-folder" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.6 4.05C1.6 3.14 2.34 2.4 3.25 2.4H6.02C6.48 2.4 6.92 2.6 7.23 2.94L8.2 4.02H12.75C13.66 4.02 14.4 4.76 14.4 5.67V12.05C14.4 12.96 13.66 13.7 12.75 13.7H3.25C2.34 13.7 1.6 12.96 1.6 12.05V4.05Z" fill="currentColor" fill-opacity="0.35"/><rect x="1.6" y="5.15" width="12.8" height="8.55" rx="2.05" fill="currentColor" fill-opacity="0.88"/><path d="M5.6 9.45H10.4" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1.15" stroke-linecap="round"/></svg>`,
  folderSymbolsOpen: `<svg class="ic ic-folder-open" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.6 4.05C1.6 3.14 2.34 2.4 3.25 2.4H6.02C6.48 2.4 6.92 2.6 7.23 2.94L8.2 4.02H12.75C13.66 4.02 14.4 4.76 14.4 5.67V7.4H1.6V4.05Z" fill="currentColor" fill-opacity="0.42"/><rect x="3.2" y="4.75" width="9.6" height="3.8" rx="1" fill="#FFFFFF" fill-opacity="0.72"/><path d="M1.6 7.25C1.6 6.53 2.18 5.95 2.9 5.95H13.1C13.82 5.95 14.4 6.53 14.4 7.25V12.05C14.4 12.96 13.66 13.7 12.75 13.7H3.25C2.34 13.7 1.6 12.96 1.6 12.05V7.25Z" fill="currentColor" fill-opacity="0.92"/></svg>`,
  folderBeardedClosed: `<svg class="ic ic-folder" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.5 3.1C1.5 2.55 1.95 2.1 2.5 2.1H6.15L7.65 3.7H13.5C14.05 3.7 14.5 4.15 14.5 4.7V6.05H1.5V3.1Z" fill="currentColor" fill-opacity="0.62"/><rect x="1.5" y="4.95" width="13" height="8.8" rx="1.35" fill="currentColor"/><path d="M1.5 6.3C1.5 5.55 2.1 4.95 2.85 4.95H9.1L5.2 13.75H2.85C2.1 13.75 1.5 13.15 1.5 12.4V6.3Z" fill="#FFFFFF" fill-opacity="0.16"/><rect x="1.5" y="4.95" width="2" height="8.8" rx="0.8" fill="#000000" fill-opacity="0.16"/></svg>`,
  folderBeardedOpen: `<svg class="ic ic-folder-open" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.5 3.1C1.5 2.55 1.95 2.1 2.5 2.1H6.15L7.65 3.7H13.4C13.95 3.7 14.4 4.15 14.4 4.7V6.6H1.5V3.1Z" fill="currentColor" fill-opacity="0.58"/><rect x="3.35" y="4.4" width="9.3" height="4.9" rx="0.8" fill="#FFFFFF" fill-opacity="0.88"/><path d="M4.85 6H10.9M4.85 7.5H9.2" stroke="currentColor" stroke-opacity="0.4" stroke-width="0.9" stroke-linecap="round"/><path d="M1.65 13.7L3.1 7.15C3.22 6.64 3.67 6.28 4.19 6.28H14.1C14.72 6.28 15.17 6.87 15.01 7.47L13.5 13.05C13.38 13.44 13.03 13.7 12.62 13.7H1.65Z" fill="currentColor"/></svg>`,
  folderMacosClosed: `<svg class="ic ic-folder" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.4 4.1C1.4 3.05 2.25 2.2 3.3 2.2H5.85C6.35 2.2 6.82 2.42 7.14 2.8L7.92 3.72C8.1 3.93 8.37 4.05 8.65 4.05H12.7C13.75 4.05 14.6 4.9 14.6 5.95V7.1H1.4V4.1Z" fill="currentColor" fill-opacity="0.72"/><path d="M1.5 5.25H14.5" stroke="#000000" stroke-opacity="0.16" stroke-width="0.9"/><rect x="1.4" y="5.15" width="13.2" height="8.65" rx="2.25" fill="currentColor"/><path d="M3 5.82H13" stroke="#FFFFFF" stroke-opacity="0.46" stroke-width="0.85" stroke-linecap="round"/><path d="M2.6 12.35H13.4" stroke="#000000" stroke-opacity="0.12" stroke-width="0.65" stroke-linecap="round"/><path d="M2.9 13.08H13.1" stroke="#000000" stroke-opacity="0.2" stroke-width="0.7" stroke-linecap="round"/></svg>`,
  folderMacosOpen: `<svg class="ic ic-folder-open" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.4 4.05C1.4 3.03 2.23 2.2 3.25 2.2H5.8C6.3 2.2 6.77 2.42 7.09 2.8L7.85 3.7C8.03 3.92 8.3 4.05 8.58 4.05H12.6C13.62 4.05 14.45 4.88 14.45 5.9V7.1H1.4V4.05Z" fill="currentColor" fill-opacity="0.68"/><rect x="2.8" y="4.4" width="10.4" height="4.6" rx="1.15" fill="#FFFFFF" fill-opacity="0.84"/><path d="M1.92 13.75C1.47 13.75 1.16 13.31 1.3 12.88L2.86 7.05C3.03 6.42 3.6 5.98 4.25 5.98H13.9C14.64 5.98 15.14 6.72 14.87 7.4L13.43 12.74C13.23 13.34 12.68 13.75 12.04 13.75H1.92Z" fill="currentColor"/><path d="M4.25 6.65H13.65" stroke="#FFFFFF" stroke-opacity="0.44" stroke-width="0.8" stroke-linecap="round"/></svg>`,
  folderVscodeClosed: `<svg class="ic ic-folder" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.5 3.6C1.5 2.94 2.04 2.4 2.7 2.4H6.15L7.35 3.8H13.3C13.96 3.8 14.5 4.34 14.5 5V6.6H1.5V3.6Z" fill="currentColor" fill-opacity="0.68"/><rect x="2.75" y="4.5" width="10.5" height="2.4" rx="0.65" fill="#FFFFFF" fill-opacity="0.86"/><rect x="1.5" y="5.55" width="13" height="8.2" rx="1.45" fill="currentColor"/><path d="M2.3 13.1H13.7" stroke="#000000" stroke-opacity="0.18" stroke-width="0.75" stroke-linecap="round"/></svg>`,
  folderVscodeOpen: `<svg class="ic ic-folder-open" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.5 3.6C1.5 2.94 2.04 2.4 2.7 2.4H6.15L7.35 3.8H13.3C13.96 3.8 14.5 4.34 14.5 5V6.7H1.5V3.6Z" fill="currentColor" fill-opacity="0.64"/><rect x="3.1" y="4.2" width="9.8" height="5.3" rx="0.75" fill="#FFFFFF" fill-opacity="0.9"/><path d="M1.55 13.65L3.2 7.25C3.33 6.76 3.77 6.42 4.28 6.42H14.15C14.75 6.42 15.16 7 14.98 7.57L13.35 12.95C13.21 13.37 12.82 13.65 12.38 13.65H1.55Z" fill="currentColor"/></svg>`,
  folderOutlineClosed: `<svg class="ic ic-folder" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.75 4C1.75 3.25 2.35 2.65 3.1 2.65H6.2L7.5 4.1H12.9C13.65 4.1 14.25 4.7 14.25 5.45V12C14.25 12.75 13.65 13.35 12.9 13.35H3.1C2.35 13.35 1.75 12.75 1.75 12V4Z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/><path d="M1.9 6.1H14.1" stroke="currentColor" stroke-opacity="0.38" stroke-width="1"/></svg>`,
  folderOutlineOpen: `<svg class="ic ic-folder-open" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.75 4C1.75 3.25 2.35 2.65 3.1 2.65H6.15L7.4 4.05H12.45C13.2 4.05 13.8 4.65 13.8 5.4V6.4H3.45L1.75 12.2V4Z" fill="currentColor" fill-opacity="0.1" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M1.9 13.15L3.45 6.6H14.45L12.85 13.15H1.9Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>`,
  symlink: uiSvg('<path d="M9.5 3.5H12.5V6.5"/><path d="M12.5 3.5L7.5 8.5"/><path d="M6.5 4.5H3.5V12.5H11.5V9.5"/>', 'ic ic-link'),
  newFile: uiSvg('<path d="M4 2.25H9.25L12.5 5.5V13.75H4V2.25Z"/><path d="M9 2.5V5.75H12.25"/><path d="M8.25 8V11.5"/><path d="M6.5 9.75H10"/>'),
  newFolder: uiSvg('<path d="M1.75 4C1.75 3.31 2.31 2.75 3 2.75H6.1L7.4 4.25H13C13.69 4.25 14.25 4.81 14.25 5.5V12C14.25 12.69 13.69 13.25 13 13.25H3C2.31 13.25 1.75 12.69 1.75 12V4Z"/><path d="M8 7V10.5"/><path d="M6.25 8.75H9.75"/>'),
  refresh: uiSvg('<path d="M13 8A5 5 0 1 1 11.4 4.3"/><path d="M13 2.75V5.5H10.25"/>'),
  collapseAll: uiSvg('<path d="M4.5 6.5L8 3.5L11.5 6.5"/><path d="M4.5 9.5L8 12.5L11.5 9.5"/>'),
  sliders: uiSvg('<path d="M2.5 4.5H13.5"/><path d="M2.5 8H13.5"/><path d="M2.5 11.5H13.5"/><circle cx="5.5" cy="4.5" r="1.4" fill="var(--bg-1, #fff)"/><circle cx="10.5" cy="8" r="1.4" fill="var(--bg-1, #fff)"/><circle cx="6.5" cy="11.5" r="1.4" fill="var(--bg-1, #fff)"/>'),
  gitBranch: uiSvg('<circle cx="5" cy="4" r="1.6"/><circle cx="5" cy="12" r="1.6"/><circle cx="11" cy="5.5" r="1.6"/><path d="M5 5.6V10.4"/><path d="M11 7.1C11 9.5 7.5 9.5 5 10.4"/>'),
  search: uiSvg('<circle cx="7" cy="7" r="4.25"/><path d="M10.2 10.2L13.5 13.5"/>'),
  edit: uiSvg('<path d="M10.9 2.6L13.4 5.1L5.4 13.1L2.5 13.5L2.9 10.6L10.9 2.6Z"/>'),
  save: uiSvg('<path d="M3 2.5H11L13.5 5V13.5H3V2.5Z"/><path d="M5.25 2.5V6.25H10.5V2.5"/><path d="M5.25 13.5V9.5H10.75V13.5"/>'),
  undo: uiSvg('<path d="M4.5 6.5H10C11.9 6.5 13.25 7.8 13.25 9.6C13.25 11.4 11.9 12.75 10 12.75H6.5"/><path d="M6.75 4L4 6.5L6.75 9"/>'),
  copy: uiSvg('<rect x="5.5" y="5.5" width="7.75" height="7.75" rx="1.25"/><path d="M3.5 10.5H2.75V2.75H10.5V3.5"/>'),
  trash: uiSvg('<path d="M3 4.5H13"/><path d="M6 4.5V2.75H10V4.5"/><path d="M4.25 4.5L4.8 13.25H11.2L11.75 4.5"/><path d="M6.75 7.25V10.75"/><path d="M9.25 7.25V10.75"/>'),
  external: uiSvg('<path d="M9.5 2.75H13.25V6.5"/><path d="M13 3L7.5 8.5"/><path d="M6.75 4.25H3.25V12.75H11.75V9.25"/>'),
  table: uiSvg('<rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.5"/><path d="M2.25 6.25H13.75"/><path d="M2.25 9.75H13.75"/><path d="M6.25 6.25V13.25"/>'),
  chatAttach: uiSvg('<path d="M12.5 7.75L7.1 13.15A3.1 3.1 0 0 1 2.7 8.75L8.7 2.75A2.1 2.1 0 0 1 11.65 5.7L6.05 11.3A1.05 1.05 0 0 1 4.55 9.8L9.65 4.7"/>'),
  atSign: uiSvg('<circle cx="8" cy="8" r="2.6"/><path d="M10.6 8V9.2A1.6 1.6 0 0 0 13.8 9.2V8A5.8 5.8 0 1 0 10.8 13.1"/>'),
  diff: uiSvg('<path d="M5 4.5V8.5"/><path d="M3 6.5H7"/><path d="M9 11H13"/><path d="M2.5 2.5H13.5V13.5H2.5Z"/>'),
  eye: uiSvg('<path d="M1.75 8C3.1 5.1 5.3 3.75 8 3.75C10.7 3.75 12.9 5.1 14.25 8C12.9 10.9 10.7 12.25 8 12.25C5.3 12.25 3.1 10.9 1.75 8Z"/><circle cx="8" cy="8" r="1.85"/>'),
  code: uiSvg('<path d="M5.5 4.5L2 8L5.5 11.5"/><path d="M10.5 4.5L14 8L10.5 11.5"/><path d="M9 3.5L7 12.5"/>'),
  up: uiSvg('<path d="M8 12.75V3.5"/><path d="M4.25 7L8 3.25L11.75 7"/>'),
  back: uiSvg('<path d="M12.5 8H3.5"/><path d="M7.25 4.25L3.5 8L7.25 11.75"/>'),
  close: uiSvg('<path d="M4 4L12 12"/><path d="M12 4L4 12"/>'),
  more: uiSvg('<circle cx="4" cy="8" r="1"/><circle cx="8" cy="8" r="1"/><circle cx="12" cy="8" r="1"/>'),
  rename: uiSvg('<path d="M2.5 11.5H13.5"/><path d="M4 8.5L9.75 2.75L12 5L6.25 10.75L3.5 11L4 8.5Z"/>'),
  duplicate: uiSvg('<rect x="5" y="5" width="8.5" height="8.5" rx="1.2"/><path d="M3 10.5V3H10.5"/>'),
  check: uiSvg('<path d="M3.25 8.5L6.5 11.75L12.75 4.5"/>'),
  plus: uiSvg('<path d="M8 3.25V12.75"/><path d="M3.25 8H12.75"/>'),
  folderPlain: uiSvg('<path d="M1.75 4.2C1.75 3.4 2.4 2.75 3.2 2.75H6.15L7.45 4.25H12.8C13.6 4.25 14.25 4.9 14.25 5.7V11.8C14.25 12.6 13.6 13.25 12.8 13.25H3.2C2.4 13.25 1.75 12.6 1.75 11.8V4.2Z"/>'),
};

// ---------------------------------------------------------------------------
// VS Code Material-inspired colorful file type SVG icons
// ---------------------------------------------------------------------------

const FILE_SVGS = {
  // Iconic blue & yellow intertwined Python snakes
  python: fSvg(
    '<path d="M7.9 1.6C5.4 1.6 5.6 2.7 5.6 2.7V4.2H8.1V4.7H4.2C4.2 4.7 2.2 4.5 2.2 7.2C2.2 9.9 3.9 9.8 3.9 9.8H5V8.3C5 8.3 4.9 6.6 6.7 6.6H9.6C9.6 6.6 11.2 6.6 11.2 5V2.8C11.2 2.8 11.5 1.6 7.9 1.6ZM6.4 2.5A0.55 0.55 0 1 1 6.4 3.6A0.55 0.55 0 0 1 6.4 2.5Z" fill="#3776AB"/>' +
      '<path d="M8.1 14.4C10.6 14.4 10.4 13.3 10.4 13.3V11.8H7.9V11.3H11.8C11.8 11.3 13.8 11.5 13.8 8.8C13.8 6.1 12.1 6.2 12.1 6.2H11V7.7C11 7.7 11.1 9.4 9.3 9.4H6.4C6.4 9.4 4.8 9.4 4.8 11V13.2C4.8 13.2 4.5 14.4 8.1 14.4ZM9.6 13.5A0.55 0.55 0 1 1 9.6 12.4A0.55 0.55 0 0 1 9.6 13.5Z" fill="#FFD43B"/>',
  ),

  // TypeScript classic blue square
  ts: fSvg(
    '<rect x="1.5" y="1.5" width="13" height="13" rx="2" fill="#3178C6"/>' +
      '<path d="M4 7.2H8.2V8.4H6.7V12.5H5.5V8.4H4V7.2Z" fill="#FFF"/>' +
      '<path d="M9.1 11.2C9.5 11.5 10.1 11.7 10.7 11.7C11.3 11.7 11.6 11.4 11.6 11.1C11.6 10.7 11.3 10.5 10.5 10.3C9.4 10 8.8 9.5 8.8 8.6C8.8 7.7 9.6 7.1 10.8 7.1C11.5 7.1 12.1 7.3 12.5 7.6L12 8.5C11.7 8.3 11.2 8.1 10.7 8.1C10.2 8.1 9.9 8.3 9.9 8.6C9.9 8.9 10.2 9.1 11 9.3C12.2 9.6 12.7 10.1 12.7 11C12.7 12 11.9 12.7 10.6 12.7C9.8 12.7 9 12.4 8.5 12L9.1 11.2Z" fill="#FFF"/>',
  ),

  // JavaScript classic yellow square
  js: fSvg(
    '<rect x="1.5" y="1.5" width="13" height="13" rx="2" fill="#F7DF1E"/>' +
      '<path d="M6.2 7.2H7.4V11C7.4 12.2 6.7 12.8 5.6 12.8C4.9 12.8 4.4 12.5 4.1 12.1L4.9 11.3C5.1 11.6 5.3 11.7 5.6 11.7C6 11.7 6.2 11.5 6.2 10.9V7.2Z" fill="#1F2328"/>' +
      '<path d="M9.1 11.2C9.5 11.5 10.1 11.7 10.7 11.7C11.3 11.7 11.6 11.4 11.6 11.1C11.6 10.7 11.3 10.5 10.5 10.3C9.4 10 8.8 9.5 8.8 8.6C8.8 7.7 9.6 7.1 10.8 7.1C11.5 7.1 12.1 7.3 12.5 7.6L12 8.5C11.7 8.3 11.2 8.1 10.7 8.1C10.2 8.1 9.9 8.3 9.9 8.6C9.9 8.9 10.2 9.1 11 9.3C12.2 9.6 12.7 10.1 12.7 11C12.7 12 11.9 12.7 10.6 12.7C9.8 12.7 9 12.4 8.5 12L9.1 11.2Z" fill="#1F2328"/>',
  ),

  // React JSX / TSX cyan atom
  react: fSvg(
    '<circle cx="8" cy="8" r="1.35" fill="#38BDF8"/>' +
      '<ellipse cx="8" cy="8" rx="6.2" ry="2.5" stroke="#38BDF8" stroke-width="1.1"/>' +
      '<ellipse cx="8" cy="8" rx="6.2" ry="2.5" stroke="#38BDF8" stroke-width="1.1" transform="rotate(60 8 8)"/>' +
      '<ellipse cx="8" cy="8" rx="6.2" ry="2.5" stroke="#38BDF8" stroke-width="1.1" transform="rotate(120 8 8)"/>',
  ),

  // JSON golden curly braces
  json: fSvg(
    '<path d="M6.2 2.4C4.9 2.4 4.5 3.1 4.5 4.2V6.1C4.5 7 3.9 7.6 3 7.8V8.2C3.9 8.4 4.5 9 4.5 9.9V11.8C4.5 12.9 4.9 13.6 6.2 13.6" stroke="#EAB308" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M9.8 2.4C11.1 2.4 11.5 3.1 11.5 4.2V6.1C11.5 7 12.1 7.6 13 7.8V8.2C12.1 8.4 11.5 9 11.5 9.9V11.8C11.5 12.9 11.1 13.6 9.8 13.6" stroke="#EAB308" stroke-width="1.6" stroke-linecap="round"/>' +
      '<circle cx="8" cy="8" r="1" fill="#F59E0B"/>',
  ),

  // Markdown M-down icon
  markdown: fSvg(
    '<rect x="1.5" y="3" width="13" height="10" rx="1.8" stroke="#38BDF8" stroke-width="1.4" fill="#38BDF8" fill-opacity="0.12"/>' +
      '<path d="M3.6 10.6V5.5L5.6 8.1L7.6 5.5V10.6" stroke="#0EA5E9" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M11.2 5.6V10.4M9.6 8.8L11.2 10.5L12.8 8.8" stroke="#0EA5E9" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
  ),

  // HTML orange angle brackets
  html: fSvg(
    '<path d="M5.6 4.2L2.1 8L5.6 11.8" stroke="#F97316" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M10.4 4.2L13.9 8L10.4 11.8" stroke="#F97316" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M9 3.4L7 12.6" stroke="#FB923C" stroke-width="1.4" stroke-linecap="round"/>',
  ),

  // Vue green V
  vue: fSvg(
    '<path d="M1.6 3H4.6L8 8.9L11.4 3H14.4L8 14L1.6 3Z" fill="#42B883"/>' +
      '<path d="M4.6 3H6.9L8 5L9.1 3H11.4L8 8.9L4.6 3Z" fill="#35495E"/>',
  ),

  // CSS blue hash / shield
  css: fSvg(
    '<path d="M5.4 2.8L4.2 13.2M11.8 2.8L10.6 13.2M2.6 6H13.6M2.2 10H13.2" stroke="#3B82F6" stroke-width="1.7" stroke-linecap="round"/>',
  ),

  // SCSS pink S
  scss: fSvg(
    '<path d="M11.5 4.4C10.9 3.6 9.6 3.1 8.1 3.1C6.1 3.1 4.7 4 4.7 5.4C4.7 6.8 6 7.3 8.1 7.8C10.2 8.3 11.4 8.9 11.4 10.4C11.4 12 9.8 13 7.7 13C5.9 13 4.6 12.3 3.9 11.3" stroke="#EC4899" stroke-width="1.8" stroke-linecap="round"/>',
  ),

  // C / C++ blue hexagon
  c: fSvg(
    '<path d="M8 1.6L13.6 4.8V11.2L8 14.4L2.4 11.2V4.8L8 1.6Z" fill="#2563EB" fill-opacity="0.18" stroke="#3B82F6" stroke-width="1.35"/>' +
      '<path d="M10.4 6.1A2.8 2.8 0 1 0 10.4 9.9" stroke="#3B82F6" stroke-width="1.7" stroke-linecap="round"/>',
  ),

  cpp: fSvg(
    '<path d="M8 1.6L13.6 4.8V11.2L8 14.4L2.4 11.2V4.8L8 1.6Z" fill="#2563EB" fill-opacity="0.18" stroke="#3B82F6" stroke-width="1.35"/>' +
      '<path d="M8.5 6A2.5 2.5 0 1 0 8.5 10" stroke="#3B82F6" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M10.3 6.8V9.2M9.1 8H11.5" stroke="#60A5FA" stroke-width="1.3" stroke-linecap="round"/>',
  ),

  header: fSvg(
    '<path d="M8 1.6L13.6 4.8V11.2L8 14.4L2.4 11.2V4.8L8 1.6Z" fill="#8B5CF6" fill-opacity="0.18" stroke="#8B5CF6" stroke-width="1.35"/>' +
      '<path d="M5.7 5.2V10.8M10.3 5.2V10.8M5.7 8H10.3" stroke="#A78BFA" stroke-width="1.6" stroke-linecap="round"/>',
  ),

  // Rust gear
  rust: fSvg(
    '<circle cx="8" cy="8" r="4.1" stroke="#EA580C" stroke-width="1.7"/>' +
      '<circle cx="8" cy="8" r="1.4" fill="#EA580C"/>' +
      '<path d="M8 1.6V3.3M8 12.7V14.4M1.6 8H3.3M12.7 8H14.4M3.5 3.5L4.7 4.7M11.3 11.3L12.5 12.5M12.5 3.5L11.3 4.7M4.7 11.3L3.5 12.5" stroke="#EA580C" stroke-width="1.4" stroke-linecap="round"/>',
  ),

  // Go cyan emblem
  go: fSvg(
    '<path d="M2 6.2H4.2M1.5 8H3.6M2.2 9.8H4.2" stroke="#06B6D4" stroke-width="1.3" stroke-linecap="round"/>' +
      '<path d="M9.6 6.2A2.6 2.6 0 1 0 9.6 9.8H8.2V8.2H10.2" stroke="#06B6D4" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="12.6" cy="8" r="1.8" stroke="#06B6D4" stroke-width="1.5"/>',
  ),

  // Java coffee cup
  java: fSvg(
    '<path d="M3.5 6.8H10.6V10.2C10.6 11.8 9.3 13 7.6 13H6.5C4.8 13 3.5 11.8 3.5 10.2V6.8Z" fill="#EF4444" fill-opacity="0.2" stroke="#EF4444" stroke-width="1.35"/>' +
      '<path d="M10.6 7.6H12A1.4 1.4 0 0 1 12 10.4H10.6" stroke="#EF4444" stroke-width="1.35"/>' +
      '<path d="M5.8 4.8C5.8 3.8 6.8 3.6 6.8 2.6M8.3 4.8C8.3 3.8 9.3 3.6 9.3 2.6" stroke="#3B82F6" stroke-width="1.3" stroke-linecap="round"/>',
  ),

  // Kotlin ribbon
  kotlin: fSvg(
    '<path d="M2.5 2.5H13.5L8 8L13.5 13.5H2.5V2.5Z" fill="#A855F7"/>' +
      '<path d="M2.5 2.5H8.5L2.5 8.5V2.5Z" fill="#38BDF8"/>' +
      '<path d="M2.5 8.5L8.5 2.5H13.5L2.5 13.5V8.5Z" fill="#F97316" fill-opacity="0.85"/>',
  ),

  // HDL / Silicon IC Chip (Verilog, SystemVerilog, VHDL, SDC, Liberty, SPICE)
  hdl: fSvg(
    '<rect x="4.2" y="4.2" width="7.6" height="7.6" rx="1.2" fill="#8B5CF6" fill-opacity="0.22" stroke="#8B5CF6" stroke-width="1.35"/>' +
      '<rect x="6.3" y="6.3" width="3.4" height="3.4" rx="0.5" fill="#A78BFA"/>' +
      '<path d="M6.2 1.8V4M9.8 1.8V4M6.2 12V14.2M9.8 12V14.2M1.8 6.2H4M1.8 9.8H4M12 6.2H14.2M12 9.8H14.2" stroke="#8B5CF6" stroke-width="1.3" stroke-linecap="round"/>',
  ),

  // Shell / Terminal >_
  shell: fSvg(
    '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.8" fill="#16A34A" fill-opacity="0.16" stroke="#22C55E" stroke-width="1.35"/>' +
      '<path d="M4.4 6.2L6.8 8L4.4 9.8" stroke="#22C55E" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M8.2 10H11.4" stroke="#22C55E" stroke-width="1.5" stroke-linecap="round"/>',
  ),

  // YAML / Config / TOML / INI
  config: fSvg(
    '<circle cx="8" cy="8" r="2.2" stroke="#A855F7" stroke-width="1.45"/>' +
      '<path d="M8 2.1V3.8M8 12.2V13.9M2.1 8H3.8M12.2 8H13.9M3.8 3.8L5 5M11 11L12.2 12.2M12.2 3.8L11 5M5 11L3.8 12.2" stroke="#A855F7" stroke-width="1.45" stroke-linecap="round"/>',
  ),

  // Git orange diamond
  git: fSvg(
    '<rect x="3.1" y="3.1" width="9.8" height="9.8" rx="1.8" transform="rotate(45 8 8)" fill="#F05032"/>' +
      '<circle cx="6.7" cy="6.1" r="1" fill="#FFF"/><circle cx="6.7" cy="10.1" r="1" fill="#FFF"/><circle cx="9.7" cy="8.1" r="1" fill="#FFF"/>' +
      '<path d="M6.7 6.1V10.1M6.7 6.6L9.7 8.1" stroke="#FFF" stroke-width="1.15"/>',
  ),

  // Docker blue containers
  docker: fSvg(
    '<rect x="3.2" y="6" width="2.2" height="2" rx="0.3" fill="#0EA5E9"/>' +
      '<rect x="6" y="6" width="2.2" height="2" rx="0.3" fill="#0EA5E9"/>' +
      '<rect x="8.8" y="6" width="2.2" height="2" rx="0.3" fill="#0EA5E9"/>' +
      '<rect x="6" y="3.5" width="2.2" height="2" rx="0.3" fill="#38BDF8"/>' +
      '<path d="M2 8.9H13.5C13.3 11.4 11.3 13 8.1 13C4.8 13 2.4 11.5 2 8.9Z" fill="#0284C7"/>',
  ),

  // SQL / Database
  sql: fSvg(
    '<ellipse cx="8" cy="4.2" rx="4.8" ry="1.9" fill="#0EA5E9" fill-opacity="0.25" stroke="#0EA5E9" stroke-width="1.35"/>' +
      '<path d="M3.2 4.2V11.8C3.2 12.85 5.35 13.7 8 13.7C10.65 13.7 12.8 12.85 12.8 11.8V4.2" stroke="#0EA5E9" stroke-width="1.35"/>' +
      '<path d="M3.2 8C3.2 9.05 5.35 9.9 8 9.9C10.65 9.9 12.8 9.05 12.8 8" stroke="#0EA5E9" stroke-width="1.3"/>',
  ),

  // Ruby red gem
  ruby: fSvg(
    '<path d="M4.2 3H11.8L14 6.2L8 13.4L2 6.2L4.2 3Z" fill="#EF4444" fill-opacity="0.85"/>' +
      '<path d="M2 6.2H14M4.2 3L6 6.2L8 13.4L10 6.2L11.8 3" stroke="#FCA5A5" stroke-width="0.9"/>',
  ),

  // Lua crescent moon
  lua: fSvg(
    '<circle cx="7.4" cy="8.6" r="4.8" fill="#2563EB"/>' +
      '<circle cx="9.6" cy="6.6" r="1.4" fill="#FFF"/>' +
      '<circle cx="12.6" cy="3.6" r="1.3" fill="#60A5FA"/>',
  ),

  // Image photo frame
  image: fSvg(
    '<rect x="2" y="2.8" width="12" height="10.4" rx="1.8" fill="#EC4899" fill-opacity="0.16" stroke="#EC4899" stroke-width="1.35"/>' +
      '<circle cx="5.6" cy="6.1" r="1.2" fill="#F472B6"/>' +
      '<path d="M2.6 11.4L6 8.2L8.6 10.5L10.6 8.6L13.4 11.4" stroke="#EC4899" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>',
  ),

  // SVG vector pen/nodes
  svg: fSvg(
    '<path d="M3 12.5C3.5 7 9 3.5 13 3.5" stroke="#F59E0B" stroke-width="1.5" stroke-linecap="round"/>' +
      '<circle cx="3" cy="12.5" r="1.5" fill="#F59E0B"/>' +
      '<circle cx="13" cy="3.5" r="1.5" fill="#F59E0B"/>' +
      '<rect x="6.5" y="6.5" width="3" height="3" fill="#EC4899"/>',
  ),

  // Lockfile padlock
  lock: fSvg(
    '<rect x="3.4" y="7.2" width="9.2" height="6.4" rx="1.4" fill="#D97706" fill-opacity="0.22" stroke="#D97706" stroke-width="1.35"/>' +
      '<path d="M5.4 7.2V5.3A2.6 2.6 0 0 1 10.6 5.3V7.2" stroke="#D97706" stroke-width="1.4"/>' +
      '<circle cx="8" cy="10.3" r="0.9" fill="#D97706"/>',
  ),

  // Archive / Zip
  archive: fSvg(
    '<rect x="2.5" y="3" width="11" height="10.5" rx="1.6" fill="#F59E0B" fill-opacity="0.2" stroke="#D97706" stroke-width="1.35"/>' +
      '<path d="M8 3V13.5M6.8 5.2H9.2M6.8 7.6H9.2M6.8 10H9.2" stroke="#D97706" stroke-width="1.25"/>',
  ),

  // Text / Log / Doc
  text: fSvg(
    '<path d="M3.5 2H9.2L12.5 5.3V14H3.5V2Z" fill="currentColor" fill-opacity="0.08" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>' +
      '<path d="M9 2.2V5.5H12.3" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>' +
      '<path d="M5.6 8H10.4M5.6 10.4H9.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  ),

  // PDF red document
  pdf: fSvg(
    '<path d="M3.5 2H9.2L12.5 5.3V14H3.5V2Z" fill="#EF4444" fill-opacity="0.18" stroke="#EF4444" stroke-width="1.35" stroke-linejoin="round"/>' +
      '<path d="M5.5 9.8C6.6 8.4 7.5 6.8 7.8 5.8C8.1 7.3 9.2 9.2 10.6 10.1C9.1 9.8 6.8 10.2 5.5 9.8Z" stroke="#EF4444" stroke-width="1.15" stroke-linejoin="round"/>',
  ),

  // YAML crimson structured list
  yaml: fSvg(
    '<rect x="2" y="2.2" width="12" height="11.6" rx="2" fill="#E11D48" fill-opacity="0.16" stroke="#F43F5E" stroke-width="1.3"/>' +
      '<path d="M4.6 5.4H6.2M7.8 5.4H11.4M4.6 8H7.2M8.8 8H11.4M4.6 10.6H6.2M7.8 10.6H10.5" stroke="#FB7185" stroke-width="1.35" stroke-linecap="round"/>',
  ),

  // TOML / Env golden key
  env: fSvg(
    '<rect x="2" y="2.4" width="12" height="11.2" rx="2" fill="#EAB308" fill-opacity="0.16" stroke="#EAB308" stroke-width="1.3"/>' +
      '<circle cx="6.2" cy="8" r="1.8" stroke="#EAB308" stroke-width="1.35"/>' +
      '<path d="M8 8H12M10.5 8V9.8" stroke="#EAB308" stroke-width="1.35" stroke-linecap="round"/>',
  ),

  // CSV / TSV emerald spreadsheet table
  csv: fSvg(
    '<rect x="2" y="2.5" width="12" height="11" rx="1.8" fill="#10B981" fill-opacity="0.16" stroke="#10B981" stroke-width="1.3"/>' +
      '<path d="M2.4 6H13.6M2.4 9.6H13.6M6.4 6V13.2M10 6V13.2" stroke="#10B981" stroke-width="1.15"/>',
  ),

  // Jupyter Notebook orange orbits
  notebook: fSvg(
    '<ellipse cx="8" cy="8" rx="5.5" ry="2.6" stroke="#F97316" stroke-width="1.35"/>' +
      '<circle cx="4.2" cy="3.7" r="1.1" fill="#94A3B8"/>' +
      '<circle cx="11.8" cy="12.3" r="1.1" fill="#94A3B8"/>' +
      '<circle cx="11.8" cy="4.2" r="0.85" fill="#F97316"/>',
  ),

  // License gold shield
  license: fSvg(
    '<path d="M8 2L13 4V8.2C13 11 10.9 13 8 14C5.1 13 3 11 3 8.2V4L8 2Z" fill="#F59E0B" fill-opacity="0.2" stroke="#F59E0B" stroke-width="1.35" stroke-linejoin="round"/>' +
      '<path d="M5.7 8.1L7.3 9.7L10.5 6.4" stroke="#F59E0B" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
  ),

  // Log amber console lines
  log: fSvg(
    '<rect x="2" y="2.4" width="12" height="11.2" rx="1.8" fill="#F59E0B" fill-opacity="0.14" stroke="#D97706" stroke-width="1.25"/>' +
      '<path d="M4.5 5.6H11.5M4.5 8.1H10M4.5 10.6H8.4" stroke="#F59E0B" stroke-width="1.3" stroke-linecap="round"/>',
  ),

  // Media / Video / Audio
  media: fSvg(
    '<rect x="2" y="2.8" width="12" height="10.4" rx="2" fill="#8B5CF6" fill-opacity="0.18" stroke="#A855F7" stroke-width="1.3"/>' +
      '<path d="M6.6 5.6L10.6 8L6.6 10.4V5.6Z" fill="#A855F7"/>',
  ),

  // Font Aa
  font: fSvg(
    '<path d="M3.2 12.2L6.2 4H7.5L10.5 12.2M4.3 9.4H9.4" stroke="#38BDF8" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M11 9.4C11.4 8.9 12.6 8.8 13.1 9.5V12.2M13.1 10.7C12.2 10.5 10.9 10.7 10.9 11.5C10.9 12.2 12.1 12.3 13.1 11.8" stroke="#60A5FA" stroke-width="1.2" stroke-linecap="round"/>',
  ),

  // Generic default file
  file: fSvg(
    '<path d="M3.5 2H9.2L12.5 5.3V14H3.5V2Z" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>' +
      '<path d="M9 2.2V5.5H12.3" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  ),
};

const EXT_ICON_KEY: Record<string, keyof typeof FILE_SVGS> = {
  '.py': 'python', '.pyi': 'python', '.pyw': 'python',
  '.ipynb': 'notebook',
  '.ts': 'ts', '.mts': 'ts', '.cts': 'ts',
  '.js': 'js', '.mjs': 'js', '.cjs': 'js',
  '.tsx': 'react', '.jsx': 'react',
  '.json': 'json', '.jsonc': 'json',
  '.md': 'markdown', '.mdx': 'markdown',
  '.html': 'html', '.htm': 'html', '.xml': 'html', '.svelte': 'html',
  '.vue': 'vue',
  '.css': 'css', '.less': 'css',
  '.scss': 'scss', '.sass': 'scss',
  '.c': 'c',
  '.cpp': 'cpp', '.cc': 'cpp', '.cxx': 'cpp', '.cs': 'cpp',
  '.h': 'header', '.hpp': 'header', '.hh': 'header', '.hxx': 'header',
  '.rs': 'rust',
  '.go': 'go',
  '.java': 'java',
  '.kt': 'kotlin', '.kts': 'kotlin', '.scala': 'kotlin', '.swift': 'kotlin', '.dart': 'go',
  '.v': 'hdl', '.sv': 'hdl', '.vh': 'hdl', '.svh': 'hdl', '.vhd': 'hdl', '.vhdl': 'hdl',
  '.sdc': 'hdl', '.upf': 'hdl', '.lib': 'hdl', '.lef': 'hdl', '.def': 'hdl', '.sp': 'hdl', '.spi': 'hdl', '.cir': 'hdl',
  '.sh': 'shell', '.bash': 'shell', '.zsh': 'shell', '.fish': 'shell', '.tcl': 'shell', '.ps1': 'shell', '.bat': 'shell',
  '.yaml': 'yaml', '.yml': 'yaml',
  '.env': 'env',
  '.toml': 'config', '.ini': 'config', '.cfg': 'config', '.conf': 'config', '.nix': 'config', '.proto': 'config', '.graphql': 'config', '.gql': 'config',
  '.sql': 'sql', '.db': 'sql', '.sqlite': 'sql', '.sqlite3': 'sql',
  '.rb': 'ruby', '.rake': 'ruby',
  '.lua': 'lua',
  '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.gif': 'image', '.webp': 'image', '.ico': 'image', '.bmp': 'image',
  '.svg': 'svg',
  '.mp4': 'media', '.webm': 'media', '.mov': 'media', '.mp3': 'media', '.wav': 'media', '.ogg': 'media', '.flac': 'media',
  '.ttf': 'font', '.otf': 'font', '.woff': 'font', '.woff2': 'font',
  '.lock': 'lock',
  '.zip': 'archive', '.tar': 'archive', '.gz': 'archive', '.tgz': 'archive', '.xz': 'archive', '.bz2': 'archive', '.7z': 'archive', '.rar': 'archive',
  '.csv': 'csv', '.tsv': 'csv',
  '.log': 'log',
  '.txt': 'text', '.tex': 'text',
  '.pdf': 'pdf',
};

// Semantic folder role mapping -> styled live via CSS variables (--fd-*) per folderTheme.
const FOLDER_ROLES: Record<string, string> = {
  src: 'fd-src', source: 'fd-src', lib: 'fd-src', app: 'fd-src', models: 'fd-src', types: 'fd-src', schemas: 'fd-src',
  tests: 'fd-test', test: 'fd-test', __tests__: 'fd-test', spec: 'fd-test', validation: 'fd-test',
  docs: 'fd-doc', doc: 'fd-doc',
  scripts: 'fd-script', bin: 'fd-script', tools: 'fd-script',
  assets: 'fd-asset', images: 'fd-asset', img: 'fd-asset', static: 'fd-asset', public: 'fd-asset', styles: 'fd-asset',
  ui: 'fd-ui', components: 'fd-ui', views: 'fd-ui',
  server: 'fd-server', api: 'fd-server', backend: 'fd-server', agents: 'fd-server',
  dist: 'fd-build', build: 'fd-build', out: 'fd-build', target: 'fd-build', docker: 'fd-build', deploy: 'fd-build', infra: 'fd-build',
  node_modules: 'fd-pkg', vendor: 'fd-pkg', packages: 'fd-pkg',
  '.venv': 'fd-py', venv: 'fd-py', __pycache__: 'fd-py',
  '.git': 'fd-git', '.github': 'fd-git',
  config: 'fd-cfg', '.vscode': 'fd-cfg', '.agents': 'fd-cfg', sidecars: 'fd-cfg', skills: 'fd-cfg', hooks: 'fd-cfg', plugins: 'fd-cfg',
  runs: 'fd-run', work: 'fd-run', benchmarks: 'fd-run', experiments: 'fd-run', workloads: 'fd-run',
  data: 'fd-data', datasets: 'fd-data', db: 'fd-data', database: 'fd-data', migrations: 'fd-data',
  utils: 'fd-util', util: 'fd-util', helpers: 'fd-util', common: 'fd-util', shared: 'fd-util', core: 'fd-util',
};

const FOLDER_GLYPH_PATHS: Record<string, string> = {
  'fd-src': '<path d="M4.2 3.3L1.7 6L4.2 8.7M7.8 3.3L10.3 6L7.8 8.7" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>',
  'fd-test': '<path d="M4.3 2.2H7.7M5 2.2V5L2.7 9.1C2.4 9.6 2.8 10.2 3.4 10.2H8.6C9.2 10.2 9.6 9.6 9.3 9.1L7 5V2.2" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
  'fd-doc': '<path d="M3 2.5H9V9.8H3V2.5ZM4.6 4.8H7.4M4.6 6.8H7.4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>',
  'fd-script': '<path d="M2.6 3.8L5.3 6L2.6 8.2M6.2 8.3H9.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
  'fd-asset': '<rect x="2" y="2.6" width="8" height="6.8" rx="1.2" stroke="currentColor" stroke-width="1.2"/><circle cx="4.5" cy="4.9" r="0.9" fill="currentColor"/><path d="M2.5 8.6L5 6.4L7 8L8.2 7L9.6 8.6" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/>',
  'fd-ui': '<rect x="2.2" y="2.2" width="3.1" height="3.1" rx="0.6" fill="currentColor"/><rect x="6.7" y="2.2" width="3.1" height="3.1" rx="0.6" fill="currentColor" fill-opacity="0.72"/><rect x="2.2" y="6.7" width="7.6" height="3.1" rx="0.6" fill="currentColor" fill-opacity="0.88"/>',
  'fd-server': '<rect x="2.2" y="2.4" width="7.6" height="2.8" rx="0.8" stroke="currentColor" stroke-width="1.2"/><rect x="2.2" y="6.8" width="7.6" height="2.8" rx="0.8" stroke="currentColor" stroke-width="1.2"/><circle cx="4" cy="3.8" r="0.65" fill="currentColor"/><circle cx="4" cy="8.2" r="0.65" fill="currentColor"/>',
  'fd-build': '<path d="M6 1.8L9.8 3.9V8.1L6 10.2L2.2 8.1V3.9L6 1.8ZM6 6V10.2M6 6L9.8 3.9M6 6L2.2 3.9" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/>',
  'fd-pkg': '<path d="M2.6 4.2L6 2.2L9.4 4.2V7.8L6 9.8L2.6 7.8V4.2Z" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M4.5 5.4L7.5 7" stroke="currentColor" stroke-width="1.15"/>',
  'fd-git': '<circle cx="4" cy="3.3" r="1.1" fill="currentColor"/><circle cx="4" cy="8.7" r="1.1" fill="currentColor"/><circle cx="8.2" cy="5.5" r="1.1" fill="currentColor"/><path d="M4 4.4V7.6M4 4.8L8.2 5.5" stroke="currentColor" stroke-width="1.2"/>',
  'fd-cfg': '<circle cx="6" cy="6" r="1.8" stroke="currentColor" stroke-width="1.25"/><path d="M6 1.9V3.2M6 8.8V10.1M1.9 6H3.2M8.8 6H10.1M3.1 3.1L4 4M8 8L8.9 8.9M8.9 3.1L8 4M4 8L3.1 8.9" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/>',
  'fd-run': '<path d="M3.8 2.7L9.3 6L3.8 9.3V2.7Z" fill="currentColor"/>',
  'fd-data': '<ellipse cx="6" cy="3.2" rx="3.4" ry="1.35" stroke="currentColor" stroke-width="1.15"/><path d="M2.6 3.2V8.8C2.6 9.55 4.1 10.15 6 10.15C7.9 10.15 9.4 9.55 9.4 8.8V3.2M2.6 6C2.6 6.75 4.1 7.35 6 7.35C7.9 7.35 9.4 6.75 9.4 6" stroke="currentColor" stroke-width="1.15"/>',
  'fd-util': '<path d="M6 1.8L7 4.7L9.9 5.7L7 6.7L6 9.6L5 6.7L2.1 5.7L5 4.7L6 1.8Z" fill="currentColor"/>',
};

const FOLDER_EMBLEM_BG: Record<string, string> = {
  'fd-src': '#15803d',
  'fd-test': '#0f766e',
  'fd-doc': '#0369a1',
  'fd-script': '#b45309',
  'fd-asset': '#be185d',
  'fd-ui': '#6d28d9',
  'fd-server': '#1d4ed8',
  'fd-build': '#c2410c',
  'fd-pkg': '#4d7c0f',
  'fd-git': '#dc2626',
  'fd-cfg': '#4338ca',
  'fd-run': '#0284c7',
  'fd-data': '#0d9488',
  'fd-util': '#7c3aed',
};

const PY_MINI_BADGE =
  '<span class="folder-mini-emblem folder-mini-py"><svg viewBox="0 0 16 16" width="9" height="9" fill="none"><path d="M7.9 1.6C5.4 1.6 5.6 2.7 5.6 2.7V4.2H8.1V4.7H4.2C4.2 4.7 2.2 4.5 2.2 7.2C2.2 9.9 3.9 9.8 3.9 9.8H5V8.3C5 8.3 4.9 6.6 6.7 6.6H9.6C9.6 6.6 11.2 6.6 11.2 5V2.8C11.2 2.8 11.5 1.6 7.9 1.6Z" fill="#3776AB"/><path d="M8.1 14.4C10.6 14.4 10.4 13.3 10.4 13.3V11.8H7.9V11.3H11.8C11.8 11.3 13.8 11.5 13.8 8.8C13.8 6.1 12.1 6.2 12.1 6.2H11V7.7C11 7.7 11.1 9.4 9.3 9.4H6.4C6.4 9.4 4.8 9.4 4.8 11V13.2C4.8 13.2 4.5 14.4 8.1 14.4Z" fill="#FFD43B"/></svg></span>';

function renderCornerEmblem(roleCls: string): string {
  if (roleCls === 'fd-py') return PY_MINI_BADGE;
  const body = FOLDER_GLYPH_PATHS[roleCls];
  const bg = FOLDER_EMBLEM_BG[roleCls];
  if (!body || !bg) return '';
  return `<span class="folder-mini-emblem" style="background:${bg};color:#fff"><svg viewBox="0 0 12 12" width="8" height="8" fill="none">${body}</svg></span>`;
}

function renderMacosCenterGlyph(roleCls: string): string {
  const body =
    roleCls === 'fd-py'
      ? '<path d="M5.9 1.8C4.3 1.8 4.4 2.6 4.4 2.6V3.5H6.1V3.9H3.5C3.5 3.9 2.2 3.8 2.2 5.5C2.2 7.2 3.3 7.1 3.3 7.1H4V6.2C4 6.2 4 5.1 5.1 5.1H7C7 5.1 8 5.1 8 4V2.6C8 2.6 8.2 1.8 5.9 1.8ZM6.1 10.2C7.7 10.2 7.6 9.4 7.6 9.4V8.5H5.9V8.1H8.5C8.5 8.1 9.8 8.2 9.8 6.5C9.8 4.8 8.7 4.9 8.7 4.9H8V5.8C8 5.8 8 6.9 6.9 6.9H5C5 6.9 4 6.9 4 8V9.4C4 9.4 3.8 10.2 6.1 10.2Z" fill="currentColor"/>'
      : FOLDER_GLYPH_PATHS[roleCls];
  if (!body) return '';
  return `<span class="folder-macos-glyph"><svg viewBox="0 0 12 12" width="7.5" height="7.5" fill="none">${body}</svg></span>`;
}

export function getFolderBaseSvg(expanded: boolean, folderStyle: FolderStyle = 'material'): string {
  switch (folderStyle) {
    case 'catppuccin':
      return expanded ? ICONS.folderCatppuccinOpen : ICONS.folderCatppuccinClosed;
    case 'symbols':
      return expanded ? ICONS.folderSymbolsOpen : ICONS.folderSymbolsClosed;
    case 'bearded':
      return expanded ? ICONS.folderBeardedOpen : ICONS.folderBeardedClosed;
    case 'macos':
      return expanded ? ICONS.folderMacosOpen : ICONS.folderMacosClosed;
    case 'vscode':
      return expanded ? ICONS.folderVscodeOpen : ICONS.folderVscodeClosed;
    case 'outline':
      return expanded ? ICONS.folderOutlineOpen : ICONS.folderOutlineClosed;
    case 'minimal':
    case 'material':
    default:
      return expanded ? ICONS.folderOpen : ICONS.folderClosed;
  }
}

function renderFolderSvg(name: string, expanded: boolean, folderStyle: FolderStyle = 'material'): string {
  const lower = name.toLowerCase();
  const roleCls = FOLDER_ROLES[lower] || 'fd-default';
  const base = getFolderBaseSvg(expanded, folderStyle);
  let decor = '';
  if (folderStyle === 'material' || folderStyle === 'vscode') {
    decor = renderCornerEmblem(roleCls);
  } else if (folderStyle === 'macos' && !expanded) {
    decor = renderMacosCenterGlyph(roleCls);
  }
  return `<span class="folder-svg-wrap ${roleCls} fs-${folderStyle}">${base}${decor}</span>`;
}

export function renderFolderPreviewSvg(folderStyle: FolderStyle): string {
  return renderFolderSvg('src', false, folderStyle);
}

function escapeTipAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function fileIconHtml(
  name: string,
  ext: string,
  kind: 'dir' | 'file' | 'symlink',
  expanded = false,
  linkTargetKind?: string,
  folderStyle: FolderStyle = 'material',
  symTip?: string,
): string {
  const symAttr = symTip ? ` data-tip="${escapeTipAttr(symTip)}"` : '';
  if (kind === 'dir' || linkTargetKind === 'dir') {
    const sym = kind === 'symlink' ? `<span class="sym-dot"${symAttr}>↗</span>` : '';
    return `<span class="row-icon icon-wrap">${renderFolderSvg(name, expanded, folderStyle)}${sym}</span>`;
  }

  const lower = name.toLowerCase();
  let key: keyof typeof FILE_SVGS | undefined = EXT_ICON_KEY[ext];

  if (lower === 'package-lock.json' || lower === 'npm-shrinkwrap.json' || lower === 'yarn.lock' || lower === 'pnpm-lock.yaml' || lower === 'uv.lock' || lower === 'cargo.lock' || lower === 'poetry.lock') {
    key = 'lock';
  } else if (lower === '.gitignore' || lower === '.gitattributes' || lower === '.gitmodules') {
    key = 'git';
  } else if (lower === 'dockerfile' || lower.startsWith('dockerfile.') || lower === 'docker-compose.yml' || lower === 'docker-compose.yaml') {
    key = 'docker';
  } else if (lower === 'makefile' || lower === 'gnumakefile' || lower === 'cmakelists.txt') {
    key = 'shell';
  } else if (lower.startsWith('.env')) {
    key = 'env';
  } else if (lower === 'license' || lower === 'license.md' || lower === 'license.txt' || lower === 'copying') {
    key = 'license';
  } else if (lower === 'pyproject.toml' || lower === 'tsconfig.json' || lower === 'plugin.json') {
    key = lower.endsWith('.json') ? 'json' : 'config';
  } else if (lower === 'readme.md' || lower === 'agents.md' || lower === 'skill.md') {
    key = 'markdown';
  }

  const iconSvg = FILE_SVGS[key ?? 'file'];
  const sym = kind === 'symlink' ? `<span class="sym-dot"${symAttr}>↗</span>` : '';
  return `<span class="row-icon">${iconSvg}${sym}</span>`;
}
