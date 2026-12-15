<div align="center">
  <img src="assets/logo.svg" alt="FileTree icon" width="104"><br>
  <strong>FileTree</strong><br>
  <sub>Lightweight, Git-aware file explorer and live editor for Antigravity.</sub>
  <p>
    <img alt="Linux and macOS" src="https://img.shields.io/badge/platform-Linux_%7C_macOS-30343f?style=flat">
    <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat&logo=node.js&logoColor=white">
    <img alt="Antigravity MCP App" src="https://img.shields.io/badge/Antigravity-MCP_App-2563eb?style=flat">
    <img alt="release v1.1.0" src="https://img.shields.io/badge/release-v1.1.0-1683c7?style=flat">
    <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-5b9d2f?style=flat">
  </p>
  <p>English · <a href="docs/README.zh-CN.md">简体中文</a></p>
  <p><strong>Right-hand MCP App pane</strong> (pre-warmed) · <strong>VS Code tabs</strong> · <strong>Direct chat context pills</strong> · <strong>10 VS Code themes</strong></p>
</div>

FileTree is a lightweight, zero-framework file explorer plugin for Antigravity
(MCP App + Skill). It opens in the right-hand auxiliary pane (`aux_pane`) or
full-page sidebar (`global`) with pre-warmed bootstrap caching, authentic
`.gitignore` dimming and italics, VS Code-style vector icons and tabs, 35+
language syntax highlighting, immediate inline editing, sequential chat context
citations (including right-click on selected code), Git diff inspection, fast
search, and full file management.

## Highlights

- **Fast right-pane &amp; full-page MCP App**: single self-contained classic
  IIFE bundle (`ui/dist/app.html`, zero heavy editor/framework libraries) paired
  with a pre-warmed local MCP server (`< 5 ms` warm bootstrap) exposing both
  `aux_pane` and `global` entrypoints.
- **Authentic Git-ignore styling**: evaluates every expanded directory via
  `git check-ignore --stdin -z`, faithfully honoring nested `.gitignore`,
  negated `!pattern` rules, `.git/info/exclude`, global `core.excludesFile`,
  and tracked-file exceptions (including symlinked workspace roots).
  - Switch live between **Dimmed** (customizable opacity, italics, optional
    soft blur that sharpens on hover), **Hide Ignored**, or **Normal**.
  - Opening any ignored file displays the exact matching rule
    (`source:line:pattern`).
- **VS Code-style icons, folder styles &amp; full-surface themes**:
  - Crisp inline SVG file icons (Python, TypeScript/JavaScript, React, Rust,
    Go, C/C++, Java, Kotlin, Verilog/SystemVerilog/HDL, Shell, Git, Docker,
    SQL, Markdown, JSON, YAML, Images, Lockfiles, PDF) and **3 switchable
    folder styles**: **Material Badges** (layered folders with 12 semantic
    micro-emblems for `src`, `tests`, `docs`, `ui`, `server`, `scripts`,
    `assets`, `config`, `.git`, `node_modules`, `dist`, `__pycache__`/`.venv`),
    **Line Outline** (Symbols/Catppuccin style), and **Clean Soft**.
  - **10 full-surface VS Code Light &amp; Dark themes** (`One Pro`,
    `Catppuccin`, `Tokyo Night`, `VS Code+`, `GitHub`, `Nord`, `Rosé Pine`,
    `Dracula`, `Gruvbox`, `Solarized`) coordinating sidebar, editor canvas,
    gutter, borders, selection accent, and syntax tokens, paired with **5
    folder palettes** (`Material`, `Catppuccin`, `Tokyo Vivid`, `Nord Frost`,
    `Minimal Slate`) and zero-flicker live swatch switching automatically
    synced to Antigravity's Light &amp; Dark host mode.
- **35+ languages, VS Code tabs &amp; always-live editing**:
  - **VS Code-style editor tabs**: every opened file stays open in a
    scrollable top tab bar with file icons, disambiguated duplicate names,
    dirty-dot indicators (turning into `×` on hover), middle-click close,
    right-click Close / Close Others / Close to the Right / Close All, and
    preserved per-tab unsaved drafts and scroll positions.
  - Stateful multi-line syntax highlighter supporting block comments
    (`/* ... */`, `<!-- ... -->`, `--[[ ... ]]`, `<# ... #>`, `{- ... -}`,
    `=begin ... =end`) and Python/Julia/Elixir triple-quoted docstrings, with
    always-on word wrapping and clean reading typography.
  - Every writable text file opens straight into a live syntax-highlighted
    editor (no read-only toggle clutter) with `Tab`/`Shift+Tab` indentation,
    `Ctrl/Cmd+S` conflict-checked atomic saves, and a 3-way **Save / Don't
    Save / Cancel** guard when closing a modified tab or switching workspaces.
  - Built-in **Markdown** rendered preview (with code-block language headers),
    **CSV / TSV** sticky-header table preview, **Image gallery** with live
    `W × H px` dimensions and backdrop switcher (checkerboard / light / dark),
    rich binary file cards, Git **Changes** tab, unified **Diff** view, and
    clickable parent-path breadcrumbs.
- **Complete file operations, direct local download &amp; zero-command chat context**:
  - Create files/folders (nested paths supported), inline rename (`F2`), move
    to path, duplicate, copy `@relPath` or absolute path, safe delete
    (recursive confirmation showing child count), and `Ctrl/Cmd+P` fuzzy
    filename (`git ls-files`) + text content (`git grep -z`) search.
  - **Direct local Save-As download** (single files or auto-zipped `.zip`
    folders): uses a loopback-only (`127.0.0.1:18765`) single-use random-token
    Save-As link opened via Antigravity's `app.openLink()` so your local
    browser can invoke the native OS folder picker (`showSaveFilePicker`)
    outside the sandboxed iframe. On **Remote SSH**, add one line
    `LocalForward 18765 127.0.0.1:18765` to your local `~/.ssh/config` host
    entry (customizable via `FILETREE_DOWNLOAD_PORT`).
  - **Zero-command sequential chat context pills**: clicking the citation
    button on files/folders or right-clicking selected code inside the editor
    (`Cite selected lines`) appends each path/line-range directly into the
    chat composer via Antigravity's `updateModelContext` API (each item renders
    as its own visible pill on your next message, never sending a command).

## Requirements

- Antigravity App (or Antigravity CLI `agy`) on Linux or macOS
- Node.js 18+ (`node`) and `git`

Pre-built bundles are included in the repository—no runtime `npm install` or
build step is required after installation.

## Install

### From GitHub (recommended)

```bash
agy plugin install https://github.com/talentdedcat/FileTree
```

### From a local checkout

```bash
git clone https://github.com/talentdedcat/FileTree.git
agy plugin validate --strict ./FileTree
agy plugin install ./FileTree
```

## Usage

1. Enable **FileTree** under **Customizations > Installed** (takes effect live,
   no restart required).
2. Open **FileTree** in the right-hand auxiliary pane from the **+** tab menu
   or click the chat pill `[FileTree](sidecar://filetree/explorer/)` (or open
   the full-page view from the left sidebar).
3. Click any folder to expand lazily, click any text file to view and edit
   immediately, or click any parent folder segment in the file breadcrumb to
   jump directly to that directory in the tree.
4. Click the sliders icon in the top-right corner to switch **10 code themes**,
   **5 folder palettes**, **Git-ignore mode / italics / soft blur / opacity**,
   sorting, dotfiles visibility, and **中文 / EN** language.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + P` | Open workspace-wide file &amp; content search |
| `Ctrl/Cmd + S` | Save current edited file atomically |
| `F2` | Inline rename selected file or folder |
| `Delete` / `Backspace` | Delete selected entry (with confirmation) |
| `↑` / `↓` / `←` / `→` / `Enter` | Navigate, expand/collapse, and open tree items |
| `Tab` / `Shift + Tab` | Indent / outdent in editor |
| `Escape` | Close active modal, menu, or settings popover |

## Privacy &amp; safety

- Everything runs locally with zero telemetry, analytics, or outbound network
  calls.
- The Sidecar HTTP server binds strictly to loopback (`127.0.0.1`) and enforces
  `X-Sidecar-Token` authentication on all write/mutation endpoints.
- All file operations enforce workspace root containment, reject NUL bytes and
  path traversal (`..`), refuse deletion of `/` or `$HOME`, preserve symlinks on
  write, use atomic writes with `mtime` conflict detection, and cap binary/large
  file previews to keep memory usage bounded.
- Persistent preferences are stored atomically with `0600` permissions inside
  Antigravity's plugin/sidecar data directory (`${PLUGIN_DATA}` /
  `${ANTIGRAVITY_EXECUTABLE_DATA_DIR}`).

## Development

```bash
# Install dev/build dependencies (esbuild, MCP SDKs, zod)
npm install

# Rebuild Sidecar backend, Sidecar IIFE UI, MCP server, and MCP App HTML
npm run build

# Run end-to-end MCP, Sidecar HTTP, Git-ignore, and syntax highlighter tests
npm test

# Validate plugin manifest and components
agy plugin validate --strict .
```

## Uninstall

Disable or uninstall **FileTree** under **Customizations > Installed**, or run:

```bash
agy plugin uninstall filetree
```

## License

FileTree is available under the [MIT License](LICENSE).
