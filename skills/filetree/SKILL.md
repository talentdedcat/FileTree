---
name: filetree
description: Open the lightweight, Git-aware FileTree explorer in the Antigravity right-hand auxiliary pane (`aux_pane`) via the boot-pre-warmed MCP App to browse directories with gitignore dimming/italics, switch Git branches, edit files in VS Code-style tabs, cite files or selected code directly into the Gemini chat composer as visible pills, inspect diffs, search, rename, and delete. Use when the user asks to open FileTree, browse project files visually, or inspect a folder/file in the file explorer UI.
---

# FileTree Explorer

FileTree runs as a boot-pre-warmed Antigravity **MCP App** (`filetree_explorer` -> `open_file_explorer`) dedicated to the right-hand auxiliary pane (`aux_pane`), giving full access to Antigravity's `updateModelContext` composer citation pills without cluttering the left sidebar.

## Opening FileTree

- Call `open_file_explorer` on `filetree_explorer` (with optional `root` and `file` arguments) to open FileTree in the right-hand auxiliary pane directly beside the conversation.
- Users can open **FileTree** manually from the right-hand `+` tab menu or **Overview > Plugins**, and right-click the FileTree tab to **Pin Tab** so it stays mounted across side-pane toggles (`Cmd+Shift+B` / `Ctrl+Shift+B`).
