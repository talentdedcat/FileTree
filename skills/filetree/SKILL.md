---
name: filetree
description: Open the lightweight, Git-aware FileTree explorer in the Antigravity right-hand auxiliary pane (`sidecar://filetree/explorer/`) or full-page sidebar to browse directories with gitignore dimming/italics, view and edit files, inspect diffs, search, rename, and delete. Use when the user asks to open FileTree, browse project files visually, or inspect a folder/file in the file explorer UI.
---

# FileTree Explorer

FileTree provides an instant-load, Git-aware file explorer running as a native right-hand Auxiliary Pane Sidecar (`filetree/explorer`) plus a full-page sidebar MCP App (`open_file_explorer`).

## Opening FileTree in the Right-Hand Side Pane (Recommended)

When the user asks to open FileTree or browse workspace files on the right side, surface the clickable sidecar pill (when `filetree/explorer` is enabled and running):

```markdown
[FileTree](sidecar://filetree/explorer/)
```

Clicking this pill immediately opens or toggles FileTree in the right-hand auxiliary pane, automatically following the active conversation's workspace and matching the host theme.

## Opening a Specific Folder or File via Tool

You can also call `open_file_explorer` on `filetree_explorer` with optional `root` and `file` arguments to launch the full-page view focused on a specific path.
