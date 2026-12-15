/**
 * Crisp VS Code Material-style inline SVG icons for UI chrome, file types,
 * and semantic folders (including Python, JS/TS, React, Rust, Go, C/C++,
 * Verilog/HDL, Git, Docker, Markdown, JSON, YAML, SQL, Shell, Images, etc.).
 */

function uiSvg(body: string, cls = 'ic', viewBox = '0 0 16 16'): string {
  return `<svg class="${cls}" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

function fSvg(body: string, viewBox = '0 0 16 16'): string {
  return `<svg class="ic ic-ft" viewBox="${viewBox}" fill="none" aria-hidden="true">${body}</svg>`;
}

export const ICONS = {
  chevronRight: uiSvg('<path d="M6 3.5L10.5 8L6 12.5"/>', 'ic ic-chev'),
  chevronDown: uiSvg('<path d="M3.5 6L8 10.5L12.5 6"/>', 'ic ic-chev'),
  folderClosed: `<svg class="ic ic-folder" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.5 3.65C1.5 2.96 2.06 2.4 2.75 2.4H6.15L7.45 3.8H13.25C13.94 3.8 14.5 4.36 14.5 5.05V6.2H1.5V3.65Z" fill="currentColor" fill-opacity="0.62"/><rect x="1.5" y="4.9" width="13" height="8.7" rx="1.45" fill="currentColor" fill-opacity="0.94"/><path d="M2.6 5.4H13.4" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="0.7" stroke-linecap="round"/></svg>`,
  folderOpen: `<svg class="ic ic-folder-open" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.5 3.65C1.5 2.96 2.06 2.4 2.75 2.4H6.1L7.35 3.8H12.9C13.59 3.8 14.15 4.36 14.15 5.05V6.4H3.45L1.5 12.6V3.65Z" fill="currentColor" fill-opacity="0.54"/><path d="M1.85 13.45L3.45 6.55H14.8L13.15 13.45H1.85Z" fill="currentColor" fill-opacity="0.96"/><path d="M4.1 7.05H13.9" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="0.7" stroke-linecap="round"/></svg>`,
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
  download: uiSvg('<path d="M8 2.75V10"/><path d="M4.75 7.25L8 10.5L11.25 7.25"/><path d="M2.75 11.75V12.5C2.75 12.91 3.09 13.25 3.5 13.25H12.5C12.91 13.25 13.25 12.91 13.25 12.5V11.75"/>'),
  chatAttach: uiSvg('<path d="M12.5 7.75L7.1 13.15A3.1 3.1 0 0 1 2.7 8.75L8.7 2.75A2.1 2.1 0 0 1 11.65 5.7L6.05 11.3A1.05 1.05 0 0 1 4.55 9.8L9.65 4.7"/>'),
  diff: uiSvg('<path d="M5 4.5V8.5"/><path d="M3 6.5H7"/><path d="M9 11H13"/><path d="M2.5 2.5H13.5V13.5H2.5Z"/>'),
  eye: uiSvg('<path d="M1.75 8C3.1 5.1 5.3 3.75 8 3.75C10.7 3.75 12.9 5.1 14.25 8C12.9 10.9 10.7 12.25 8 12.25C5.3 12.25 3.1 10.9 1.75 8Z"/><circle cx="8" cy="8" r="1.85"/>'),
  code: uiSvg('<path d="M5.5 4.5L2 8L5.5 11.5"/><path d="M10.5 4.5L14 8L10.5 11.5"/><path d="M9 3.5L7 12.5"/>'),
  wrap: uiSvg('<path d="M2.5 4H13.5"/><path d="M2.5 8H11A2 2 0 1 1 11 12H8.5"/><path d="M10 10.5L8.25 12L10 13.5"/><path d="M2.5 12H5.5"/>'),
  pin: uiSvg('<path d="M9.75 2.5L13.5 6.25L11.75 8L10.25 7.5L7.5 10.25L8 12L6.5 13.5L4.75 10.75L2.25 13.25"/><path d="M6.25 9.25L3.25 6.25L4.75 4.75L6.5 5.25L9.25 2.5"/>'),
  up: uiSvg('<path d="M8 12.75V3.5"/><path d="M4.25 7L8 3.25L11.75 7"/>'),
  back: uiSvg('<path d="M12.5 8H3.5"/><path d="M7.25 4.25L3.5 8L7.25 11.75"/>'),
  close: uiSvg('<path d="M4 4L12 12"/><path d="M12 4L4 12"/>'),
  more: uiSvg('<circle cx="4" cy="8" r="1"/><circle cx="8" cy="8" r="1"/><circle cx="12" cy="8" r="1"/>'),
  rename: uiSvg('<path d="M2.5 11.5H13.5"/><path d="M4 8.5L9.75 2.75L12 5L6.25 10.75L3.5 11L4 8.5Z"/>'),
  duplicate: uiSvg('<rect x="5" y="5" width="8.5" height="8.5" rx="1.2"/><path d="M3 10.5V3H10.5"/>'),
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

  // Generic default file
  file: fSvg(
    '<path d="M3.5 2H9.2L12.5 5.3V14H3.5V2Z" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>' +
      '<path d="M9 2.2V5.5H12.3" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  ),
};

const EXT_ICON_KEY: Record<string, keyof typeof FILE_SVGS> = {
  '.py': 'python', '.pyi': 'python', '.pyw': 'python', '.ipynb': 'python',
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
  '.yaml': 'config', '.yml': 'config', '.toml': 'config', '.ini': 'config', '.cfg': 'config', '.conf': 'config', '.env': 'config', '.nix': 'config', '.proto': 'config', '.graphql': 'config', '.gql': 'config',
  '.sql': 'sql', '.db': 'sql', '.sqlite': 'sql', '.sqlite3': 'sql',
  '.rb': 'ruby', '.rake': 'ruby',
  '.lua': 'lua',
  '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.gif': 'image', '.webp': 'image', '.ico': 'image', '.bmp': 'image',
  '.svg': 'svg',
  '.lock': 'lock',
  '.zip': 'archive', '.tar': 'archive', '.gz': 'archive', '.tgz': 'archive', '.xz': 'archive', '.bz2': 'archive', '.7z': 'archive', '.rar': 'archive',
  '.txt': 'text', '.log': 'text', '.csv': 'text', '.tsv': 'text', '.tex': 'text',
  '.pdf': 'pdf',
};

// Semantic folder role mapping -> styled live via CSS variables (--fd-*) per folderTheme.
const FOLDER_ROLES: Record<string, string> = {
  src: 'fd-src', source: 'fd-src', lib: 'fd-src', app: 'fd-src',
  tests: 'fd-test', test: 'fd-test', __tests__: 'fd-test', spec: 'fd-test', validation: 'fd-test',
  docs: 'fd-doc', doc: 'fd-doc',
  scripts: 'fd-script', bin: 'fd-script', tools: 'fd-script',
  assets: 'fd-asset', images: 'fd-asset', img: 'fd-asset', static: 'fd-asset', public: 'fd-asset', styles: 'fd-asset',
  ui: 'fd-ui', components: 'fd-ui', views: 'fd-ui',
  server: 'fd-server', api: 'fd-server', backend: 'fd-server', agents: 'fd-server',
  dist: 'fd-build', build: 'fd-build', out: 'fd-build', target: 'fd-build',
  node_modules: 'fd-pkg', vendor: 'fd-pkg',
  '.venv': 'fd-py', venv: 'fd-py', __pycache__: 'fd-py',
  '.git': 'fd-git', '.github': 'fd-git',
  config: 'fd-cfg', '.vscode': 'fd-cfg', '.agents': 'fd-cfg', sidecars: 'fd-cfg', skills: 'fd-cfg',
  runs: 'fd-run', work: 'fd-run', benchmarks: 'fd-run', experiments: 'fd-run', workloads: 'fd-run',
};

function renderFolderSvg(name: string, expanded: boolean): string {
  const lower = name.toLowerCase();
  const roleCls = FOLDER_ROLES[lower] || 'fd-default';
  const base = expanded ? ICONS.folderOpen : ICONS.folderClosed;
  // Special VS Code-style Python mini-badge for __pycache__ / .venv
  const pyMini =
    lower === '__pycache__' || lower === '.venv' || lower === 'venv'
      ? '<span class="folder-mini-emblem"><svg viewBox="0 0 16 16" width="9" height="9" fill="none"><path d="M7.9 1.6C5.4 1.6 5.6 2.7 5.6 2.7V4.2H8.1V4.7H4.2C4.2 4.7 2.2 4.5 2.2 7.2C2.2 9.9 3.9 9.8 3.9 9.8H5V8.3C5 8.3 4.9 6.6 6.7 6.6H9.6C9.6 6.6 11.2 6.6 11.2 5V2.8C11.2 2.8 11.5 1.6 7.9 1.6Z" fill="#3776AB"/><path d="M8.1 14.4C10.6 14.4 10.4 13.3 10.4 13.3V11.8H7.9V11.3H11.8C11.8 11.3 13.8 11.5 13.8 8.8C13.8 6.1 12.1 6.2 12.1 6.2H11V7.7C11 7.7 11.1 9.4 9.3 9.4H6.4C6.4 9.4 4.8 9.4 4.8 11V13.2C4.8 13.2 4.5 14.4 8.1 14.4Z" fill="#FFD43B"/></svg></span>'
      : '';
  return `<span class="folder-svg-wrap ${roleCls}">${base}${pyMini}</span>`;
}

export function fileIconHtml(
  name: string,
  ext: string,
  kind: 'dir' | 'file' | 'symlink',
  expanded = false,
  linkTargetKind?: string,
): string {
  if (kind === 'dir' || linkTargetKind === 'dir') {
    const sym = kind === 'symlink' ? '<span class="sym-dot">↗</span>' : '';
    return `<span class="row-icon icon-wrap">${renderFolderSvg(name, expanded)}${sym}</span>`;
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
  } else if (lower.startsWith('.env') || lower === 'pyproject.toml' || lower === 'tsconfig.json' || lower === 'plugin.json') {
    key = lower.endsWith('.json') ? 'json' : 'config';
  } else if (lower === 'readme.md' || lower === 'agents.md' || lower === 'skill.md') {
    key = 'markdown';
  }

  const iconSvg = FILE_SVGS[key ?? 'file'];
  const sym = kind === 'symlink' ? '<span class="sym-dot">↗</span>' : '';
  return `<span class="row-icon">${iconSvg}${sym}</span>`;
}
