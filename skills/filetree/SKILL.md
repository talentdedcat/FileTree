---
name: filetree
description: Open the lightweight, Git-aware FileTree explorer MCP App in the Antigravity right-hand auxiliary pane (`aux_pane`) or full-page sidebar (`global`) to browse directories with gitignore dimming/italics, edit files in VS Code-style tabs, cite files or selected code directly into chat context, inspect diffs, search, rename, and delete. Use when the user asks to open FileTree, browse project files visually, or inspect a folder/file in the file explorer UI.
---

# FileTree Explorer

FileTree is a lightweight, Git-aware Antigravity MCP App (`filetree_explorer` -> `open_file_explorer`) with both right-hand auxiliary pane (`aux_pane`) and full-page sidebar (`global`) entrypoints.

## Opening FileTree in the Right-Hand Auxiliary Pane

Call the `open_file_explorer` tool on `filetree_explorer` (with optional `root` and `file` arguments) to open FileTree directly in the right-hand auxiliary pane next to the conversation, or let the user open **FileTree** from the right-hand `+` menu.

In the right-hand auxiliary pane, clicking the citation button on files/folders or right-clicking selected code inside the editor attaches each cited path/range directly into the chat composer via `updateModelContext` without sending a command.
