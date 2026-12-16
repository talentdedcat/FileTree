---
name: filetree
description: Open the lightweight, Git-aware FileTree explorer in the Antigravity right-hand auxiliary pane (instant persistent Sidecar `sidecar://filetree/explorer/`) or full-page sidebar (MCP App `global`) to browse directories with gitignore dimming/italics, switch Git branches, edit files in VS Code-style tabs, cite files or selected code into chat, inspect diffs, search, rename, and delete. Use when the user asks to open FileTree, browse project files visually, or inspect a folder/file in the file explorer UI.
---

# FileTree Explorer

FileTree combines an instant persistent Antigravity **Sidecar** (`filetree/explorer`, `SIDECAR_UI_ENTRYPOINT_AUX_PANE`) for the right-hand auxiliary pane with an **MCP App** (`filetree_explorer` -> `open_file_explorer`) for full-page sidebar (`global`) and agent tool invocations.

## Opening FileTree in the Right-Hand Auxiliary Pane

- When the Sidecar is enabled and running, present a one-click pill link `[FileTree](sidecar://filetree/explorer/)` (following `ui-plugin-navigation`) or let the user pick **FileTree** from the right-hand `+` menu.
- To open FileTree programmatically on a specific directory or file via MCP, call `open_file_explorer` on `filetree_explorer` (with optional `root` and `file` arguments).
