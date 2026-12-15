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
- **VS Code-style icons, 8 folder icon themes &amp; full-surface palettes**:
  - Crisp inline SVG file icons (Python, TypeScript/JavaScript, React, Rust,
    Go, C/C++, Java, Kotlin, Verilog/SystemVerilog/HDL, Shell, Git, Docker,
    SQL, Markdown, JSON, YAML, Images, Lockfiles, PDF) and **8 switchable
    VS Code-inspired folder icon styles** with live preview cards:
    **Material Badges** (layered folders with 15 semantic micro-emblems for
    `src`, `tests`, `docs`, `ui`, `server`, `scripts`, `assets`, `config`,
    `.git`, `node_modules`, `dist`, `runs`, `data`, `utils`,
    `__pycache__`/`.venv`), **Catppuccin Soft**, **Symbols Flat**,
    **Bearded Sharp**, **macOS Depth** (with centered embossed glyphs),
    **VSCode Classic**, **Line Outline**, and **Clean Soft**.
  - **10 full-surface VS Code Light &amp; Dark themes** (`One Pro`,
    `Catppuccin`, `Tokyo Night`, `VS Code+`, `GitHub`, `Nord`, `Rosé Pine`,
    `Dracula`, `Gruvbox`, `Solarized`) coordinating sidebar, editor canvas,
    gutter, borders, selection accent, and syntax tokens, paired with **6
    folder palettes** (`Material`, `Catppuccin`, `Tokyo Vivid`, `Nord Frost`,
    `Amber Gold`, `Minimal Slate`) and zero-flicker live swatch switching
    automatically synced to Antigravity's Light &amp; Dark host mode.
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
  - **Zero-config local download (Remote SSH friendly)**: clicking the download
    icon (`↓`) on any file opens it directly in Antigravity's native file tab
    via `toggle-aux-pane`, where clicking Antigravity's native download button
    saves directly to your local machine over SSH with zero configuration.
    Standard MCP Apps `ui/download-file` (`app.downloadFile`) is wired as
    priority #1 for automatic 1-click upgrade once supported by the host.
  - **One-shot sequential chat context pills &amp; floating selection chip**:
    clicking the citation button on files/folders, right-clicking selected code,
    or clicking the floating **`Cite Lstart–end`** chip at the top-right corner
    of any code selection appends each item directly into the chat composer via
    Antigravity's `updateModelContext` API (never sending a command and never
    leaving sticky highlights).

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
   or **Overview > Plugins** (or open the full-page view from the left sidebar).
3. Click any folder to expand lazily, click any text file to view and edit
   immediately, or click any parent folder segment in the file breadcrumb to
   jump directly to that directory in the tree.
4. Click the sliders icon in the top-right corner to switch **10 code themes**,
   **8 VS Code folder icon styles**, **6 folder palettes**, **Git-ignore mode /
   italics / soft blur / opacity**, sorting, dotfiles visibility, and
   **中文 / EN** language.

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

- Everything runs locally over stdio MCP with zero telemetry, analytics, or
  outbound network calls, and opens no listening network ports.
- All file operations enforce workspace root containment, reject NUL bytes and
  path traversal (`..`), refuse deletion of `/` or `$HOME`, preserve symlinks on
  write, use atomic writes with `mtime` conflict detection, and cap binary/large
  file previews to keep memory usage bounded.
- Persistent preferences are stored atomically with `0600` permissions inside
  Antigravity's plugin data directory (`${PLUGIN_DATA}`).

## Development

```bash
# Install dev/build dependencies (esbuild, MCP SDKs, zod)
npm install

# Rebuild MCP server bundle and self-contained MCP App HTML
npm run build

# Run end-to-end MCP, Git-ignore, and syntax highlighter tests
npm test

# Validate plugin manifest and components
agy plugin validate --strict .
```

## Roadmap / TODO

- [ ] **One-click in-pane local file &amp; `.zip` folder download (without switching to the native tab)**:
  Currently Antigravity Desktop's MCP App sandbox omits `allow-downloads` and
  has not yet implemented the MCP Apps standard `ui/download-file`
  (`app.downloadFile`) capability, so FileTree uses the shortest zero-config
  path available across local &amp; Remote SSH (`↓` → open in Antigravity native
  tab → click native Download). `app.downloadFile()` is already wired as
  priority #1 in FileTree and will automatically switch to 1-click in-pane
  Save-As (including `.zip` folder downloads) once Antigravity Desktop adds host
  support for `ui/download-file`.

## Uninstall

Disable or uninstall **FileTree** under **Customizations > Installed**, or run:

```bash
agy plugin uninstall filetree
```

## License

FileTree is available under the [MIT License](LICENSE).
