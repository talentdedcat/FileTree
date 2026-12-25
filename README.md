<div align="center">
  <img src="assets/logo.svg" alt="FileTree icon" width="104"><br>
  <strong>FileTree</strong><br>
  <sub>Lightweight, Git-aware file explorer and live editor for Antigravity.</sub>
  <p>
    <img alt="Linux and macOS" src="https://img.shields.io/badge/platform-Linux_%7C_macOS-30343f?style=flat">
    <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat&logo=node.js&logoColor=white">
    <img alt="Antigravity Desktop App Only" src="https://img.shields.io/badge/Antigravity-Desktop_App_Only-d97706?style=flat">
    <img alt="Antigravity MCP App" src="https://img.shields.io/badge/UI-MCP_App-2563eb?style=flat">
    <img alt="release v1.2.7" src="https://img.shields.io/badge/release-v1.2.7-1683c7?style=flat">
    <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-5b9d2f?style=flat">
  </p>
  <p>English · <a href="docs/README.zh-CN.md">简体中文</a></p>
  <p><strong>Pre-warmed MCP App right pane</strong> · <strong>Real chat citation pills</strong> · <strong>Git branch switcher</strong> · <strong>VS Code tabs</strong></p>
</div>

FileTree is a lightweight, zero-framework file explorer plugin for Antigravity
(boot-pre-warmed MCP App + Skill). It lives cleanly in the right-hand auxiliary
pane (`aux_pane` / Pin Tab — zero left-sidebar clutter), runs on a single
eager-loaded local stdio MCP server (`"command": "node"`) that starts when
Antigravity launches, pre-bakes Frame-1 SSR HTML in memory, and uses
Antigravity's official `app.updateModelContext()` API so citing files, folders,
or selected code ranges renders real sequential pills directly above the Gemini
chat composer. It
provides authentic `.gitignore` dimming and italics, interactive Git branch
switching (with clean non-Git folder handling), VS Code-style vector icons and
tabs, 35+ language syntax highlighting, immediate inline editing, delayed
bilingual hover tooltips, Git diff inspection, fast search, and full file
management.

> [!IMPORTANT]
> **Antigravity Desktop App only.** FileTree's visual MCP App interface can **only** be opened and used inside the **Antigravity Desktop App** (Linux / macOS / Windows). The terminal-based `agy` CLI **cannot** render FileTree's graphical UI and is only used for installing, validating, or uninstalling the plugin.

## Interface Preview

> Real screenshots captured directly from the live FileTree UI using generic placeholder demo files.

<p align="center">
  <img src="assets/preview-explorer.png" alt="FileTree right-pane explorer with live gitignore dimming, VS Code tabs, and syntax highlighting" width="880">
</p>
<p align="center"><sub>Right-hand auxiliary pane: live <code>.gitignore</code> dimming &amp; italics, Material folder badges, VS Code tabs, and immediate inline editing.</sub></p>

<p align="center">
  <img src="assets/preview-branch.png" alt="FileTree interactive Git branch switcher popover" width="880">
</p>
<p align="center"><sub>Interactive Git branch switcher (local &amp; remote tracking branches, create from <code>HEAD</code>, live sync with external Git commands).</sub></p>

<p align="center">
  <img src="assets/preview-nongit.png" alt="FileTree non-Git local folder mode" width="880">
</p>
<p align="center"><sub>Non-Git local folder mode: dashed <code>No Git</code> top-bar badge, <code>Local folder · No Git</code> status bar, and automatic hiding of Changes tab &amp; Diff button.</sub></p>

<p align="center">
  <img src="assets/preview-settings.png" alt="FileTree Settings popover with 10 IDE themes, 8 VS Code folder icon styles, 6 palettes, and Git Ignore controls" width="880">
</p>
<p align="center"><sub>Settings popover: 10 full-surface IDE themes, 8 VS Code folder icon styles, 6 folder palettes, Git Ignore styling, and version check controls.</sub></p>

<p align="center">
  <img src="assets/preview-update.png" alt="FileTree top-right one-click Upgrade button for background auto-upgrade" width="880">
</p>
<p align="center"><sub>Top-right one-click <code>Upgrade</code> button: downloads &amp; verifies the latest GitHub Release in the background while keeping the current version usable, then atomically switches to the new version and removes the old one.</sub></p>

## Highlights

- **Boot-pre-warmed right-pane MCP App (`aux_pane` only)**:
  - Launches automatically at Antigravity startup directly via `"command": "node"`
    (using Antigravity's bundled Node.js runtime fallback with zero shell wrapper
    overhead) with `open_file_explorer` eagerly registered (`"eager": true`).
  - Immediately warms workspace roots, Git status, and pre-baked Frame-1 SSR HTML
    in RAM upon MCP `initialize` (active theme + active locale only, zero
    duplicate listing on manual open, silent background pre-warming of editor
    CSS & syntax keyword tables after Frame 1 paints, forever stale-while-revalidate
    cache). Right-click the FileTree tab → **Pin Tab** once to keep it mounted
    for instant `0 ms` toggles via `Cmd/Ctrl+Shift+B`.
- **Live Git synchronization, branch switching &amp; graceful non-Git workspace UI**:
  - `.git` metadata fingerprinting (`HEAD`, active ref, `index`, `refs`, `.gitignore`) paired with zero-flicker foreground sync keeps branches, changed counts, tree badges (`M`/`MM`/`A`/`AM`/`D`/`R`/`?`/`U`), `Changes`, and open `Diff` views automatically in sync with external terminal or agent Git commands.
  - Click the top-bar branch pill or bottom-left status-bar branch button to
    search, switch local or remote tracking branches, or create a new branch
    from `HEAD`, with unsaved-edit guards and automatic open-tab reload.
  - Non-Git directories cleanly display a subtle `No Git` indicator, hide the
    irrelevant `Changes` tab, and keep every file browsing/editing feature
    working smoothly.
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
  - **VS Code-style preview &amp; kept editor tabs**: single-clicking a file
    opens it in an italicized **preview tab** that is replaced in place on the
    next single-click so quick browsing never clutters the tab strip;
    double-clicking a file or tab, editing the file, creating a new file, or
    choosing **Keep Open** pins it permanently in the top tab bar (with file
    icons, disambiguated duplicate names, dirty-dot indicators turning into `×`
    on hover, middle-click close, right-click Close / Close Others / Close to
    the Right / Close All / Keep Open, MRU focus restoration on close, and
    preserved per-tab unsaved drafts and scroll positions).
  - Stateful multi-line syntax highlighter supporting block comments
    (`/* ... */`, `<!-- ... -->`, `--[[ ... ]]`, `<# ... #>`, `{- ... -}`,
    `=begin ... =end`) and Python/Julia/Elixir triple-quoted docstrings, with
    always-on word wrapping and clean reading typography.
  - Every writable text file opens straight into a live syntax-highlighted
    editor (no read-only toggle clutter) with OS-aware in-file **Find &amp;
    Replace** (`Cmd+F` / `Option+Cmd+F` on macOS, `Ctrl+F` / `Ctrl+H` on
    Windows &amp; Linux — Case, Whole Word, Regex, live match highlights,
    and selection seeding across source, Diff, Markdown, and CSV views),
    `Tab`/`Shift+Tab` indentation, `Cmd/Ctrl+S` conflict-checked atomic saves,
    and a 3-way **Save / Don't Save / Cancel** guard when closing a modified
    tab or switching workspaces.
  - Built-in **Markdown** rendered preview (with code-block language headers),
    **CSV / TSV** sticky-header table preview, **Image gallery** with live
    `W × H px` dimensions and backdrop switcher (checkerboard / light / dark),
    rich binary file cards, Git **Changes** tab, unified **Diff** view, and
    clickable parent-path breadcrumbs.
- **Complete file operations &amp; zero-command chat context**:
  - Create files/folders (nested paths supported), inline rename (`F2`), move
    to path, duplicate, copy `@relPath` or absolute path, open in native
    Antigravity file tab (`↗`), safe delete (recursive confirmation showing
    child count), and `Ctrl/Cmd+P` fuzzy filename (`git ls-files`) + text
    content (`git grep -z`) search.
  - **One-shot visible chat composer pills, floating selection chip &amp; native drag-and-drop**:
    powered by Antigravity's official `app.updateModelContext()` API — clicking
    the citation button on files/folders, right-clicking selected code, or
    clicking the floating **`Cite Lstart–end`** chip at the top-right corner of
    any code selection attaches real sequential context pills directly above the
    Gemini chat composer (never sending a command) and copies `@relPath` +
    optional snippet to clipboard; files, tabs, and breadcrumbs can also be
    dragged straight into chat.

## Requirements

- **Antigravity Desktop App ONLY** — FileTree's graphical MCP App UI **only runs in the Antigravity Desktop App** (the terminal `agy` CLI cannot display the UI and is only used to run `agy plugin install / validate / uninstall`).
- Node.js 18+ (`node`, or Antigravity's bundled Node.js runtime) and `git`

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
   or **Overview > Plugins**.
   - **Tip (0 ms toggle):** Right-click the **FileTree** tab and choose **Pin Tab**
     once, then hide/show the right side pane with `Cmd+Shift+B` (macOS) or
     `Ctrl+Shift+B` (Linux / Windows) instead of closing the tab.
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
| `Cmd + F` (macOS) / `Ctrl + F` (Win/Linux) | Find in current open file (auto-seeds selection; supports `Aa`, `\b`, `.*`) |
| `Option + Cmd + F` (macOS) / `Ctrl + H` (Win/Linux) | Find &amp; Replace in current editable file |
| `Enter` / `Shift + Enter` (`Cmd+G` / `F3`) | Jump to next / previous match in file |
| `Cmd + P` (macOS) / `Ctrl + P` (Win/Linux) | Open workspace-wide file &amp; content search |
| `Cmd + S` (macOS) / `Ctrl + S` (Win/Linux) | Save current edited file atomically |
| `F2` | Inline rename selected file or folder |
| `Delete` / `Backspace` | Delete selected entry (with confirmation) |
| `↑` / `↓` / `←` / `→` / `Enter` | Navigate, expand/collapse, and open tree items |
| `Tab` / `Shift + Tab` | Indent / outdent in editor |
| `Escape` | Close active modal, menu, popover, or in-file Find bar |

## Privacy &amp; safety

- Everything runs locally over a private stdio MCP server with zero open network
  ports, zero telemetry, and zero analytics. The optional GitHub Release
  update check only queries the public `/releases/latest` endpoint (cached for
  6 hours, sending no personal or machine data) and can be disabled anytime in
  Settings; clicking the top-right **Upgrade** button downloads &amp; verifies
  the release archive in an isolated staging folder while keeping the current
  version usable, swaps atomically, and removes the old version immediately.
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

- [ ] **Instant zero-MCP-wait Sidecar UI with direct chat composer citations**:
  Antigravity Desktop's native Sidecar `aux_pane` opens instantaneously with
  browser-cached assets and zero MCP open overhead, but the Sidecar SDK does not
  yet expose `updateModelContext` (and `addArtifactComment` in `aux_pane`
  Sidecars does not attach workspace file pills into the chat composer).
  FileTree therefore runs as a boot-pre-warmed MCP App so citing files and code
  selections inserts real sequential pills directly into the current chat
  composer (right-click the tab → **Pin Tab** + `Cmd/Ctrl+Shift+B` for `0 ms`
  day-to-day toggles). Once Antigravity exposes `updateModelContext` or working
  workspace-file pending citations in the Sidecar SDK (or adds client-side
  `ui://` caching / default-pinned MCP App tabs), FileTree will adopt it
  immediately.
- [ ] **One-click in-pane local file &amp; `.zip` folder download (without switching to the native tab)**:
  Currently Antigravity Desktop's MCP App sandbox omits `allow-downloads` and
  has not yet implemented the MCP Apps standard `ui/download-file`
  (`app.downloadFile`) capability. Until host support lands, use **Open in
  native tab (`↗`)** to access Antigravity's native file download over local or
  Remote SSH; direct in-pane downloads will be added once Antigravity Desktop
  exposes `ui/download-file`.

## Uninstall

Disable or uninstall **FileTree** under **Customizations > Installed**, or run:

```bash
agy plugin uninstall filetree
```

## Thanks

Thanks to the [LINUX DO](https://linux.do) community for its support and help
with FileTree's design.

## License

FileTree is available under the [MIT License](LICENSE).
