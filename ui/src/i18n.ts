/**
 * Bilingual (Chinese / English) UI strings for FileTree.
 */

import type { Lang } from './types.js';

export interface Messages {
  appName: string;
  loading: string;
  openPathPlaceholder: string;
  switchWorkspace: string;
  goPath: string;
  parentDir: string;
  pinRoot: string;
  unpinRoot: string;
  tabFiles: string;
  tabChanges: string;
  tabSearch: string;
  filterTreePlaceholder: string;
  searchFilesPlaceholder: string;
  searchContentPlaceholder: string;
  searchModeFiles: string;
  searchModeContent: string;
  includeIgnored: string;
  caseSensitive: string;
  newFile: string;
  newFolder: string;
  refresh: string;
  collapseAll: string;
  settings: string;
  gitSettingsTitle: string;
  ignoreModeLabel: string;
  ignoreModeDim: string;
  ignoreModeHide: string;
  ignoreModeNormal: string;
  ignoreItalicLabel: string;
  ignoreBlurLabel: string;
  ignoreOpacityLabel: string;
  displayOptionsTitle: string;
  showHiddenLabel: string;
  showGitDirLabel: string;
  showGitStatusLabel: string;
  foldersFirstLabel: string;
  sortByLabel: string;
  sortName: string;
  sortMtime: string;
  sortSize: string;
  sortAsc: string;
  sortDesc: string;
  languageLabel: string;
  codeThemeLabel: string;
  folderThemeLabel: string;
  folderStyleLabel: string;
  folderStyleMaterial: string;
  folderStyleOutline: string;
  folderStyleMinimal: string;
  themeSectionTitle: string;
  folderThemeSemantic: string;
  folderThemeVibrant: string;
  folderThemePastel: string;
  folderThemeNordic: string;
  folderThemeMono: string;
  emptyDir: string;
  noMatches: string;
  noGitRepo: string;
  noGitChanges: string;
  selectFileHint: string;
  selectFileSub: string;
  backToTree: string;
  editBtn: string;
  viewBtn: string;
  previewMdBtn: string;
  tablePreviewBtn: string;
  sourceBtn: string;
  diffBtn: string;
  saveBtn: string;
  savingBtn: string;
  revertBtn: string;
  copyContent: string;
  copyPath: string;
  copyRelPath: string;
  openNativeTab: string;
  downloadLocal: string;
  downloadZip: string;
  attachToChat: string;
  detachFromChat: string;
  sendToChatBtn: string;
  chatModalTitle: string;
  chatModalPromptPlaceholder: string;
  chatModalSendPrimary: string;
  chatModalSending: string;
  chatModalAttachChip: string;
  chatModalCopyRef: string;
  chatModalSelectionBadge: (start: number, end: number) => string;
  toastSentToChat: (name: string) => string;
  toastSendFallbackCopied: (reason: string) => string;
  downloadModalTitle: string;
  downloadFilenameLabel: string;
  downloadModePath: string;
  downloadModeBrowser: string;
  downloadDestDirLabel: string;
  downloadBrowseBtn: string;
  downloadHideBrowseBtn: string;
  downloadRememberDir: string;
  downloadSkipPrompt: string;
  downloadConfirmSavePath: string;
  downloadConfirmBrowser: string;
  downloadBrowserHint: string;
  downloadSettingsTitle: string;
  downloadAskPathLabel: string;
  downloadDefaultModeLabel: string;
  downloadDefaultDirLabel: string;
  toastSavedToPath: (savedPath: string) => string;
  toastDownloadedBrowser: (name: string) => string;
  toastDownloadedPicker: (name: string) => string;
  metaEditingHint: string;
  metaUnsavedHint: string;
  metaReadonlyHint: string;
  metaTruncatedHint: string;
  imgBackdropChecker: string;
  imgBackdropLight: string;
  imgBackdropDark: string;
  rename: string;
  move: string;
  duplicate: string;
  delete: string;
  expandAllLoaded: string;
  loadMoreEntries: (shown: number, total: number) => string;
  loadFullFile: string;
  truncatedBanner: (loaded: string, total: string) => string;
  binaryFileNotice: string;
  readonlyBadge: string;
  unsavedBadge: string;
  ignoredBadge: string;
  ignoredRuleTooltip: (source: string, line: number, pattern: string) => string;
  noDiffNotice: string;
  deleteConfirmTitle: string;
  deleteConfirmFile: (relPath: string) => string;
  deleteConfirmDir: (relPath: string, childCount?: number) => string;
  moveModalTitle: string;
  moveModalLabel: string;
  unsavedModalTitle: string;
  unsavedModalBody: (name: string) => string;
  saveAndContinue: string;
  conflictModalTitle: string;
  conflictModalBody: string;
  reloadFromDisk: string;
  forceOverwrite: string;
  discardChanges: string;
  cancel: string;
  confirm: string;
  confirmDelete: string;
  toastSaved: (name: string) => string;
  toastCreated: (relPath: string) => string;
  toastRenamed: (newRel: string) => string;
  toastDuplicated: (newRel: string) => string;
  toastDeleted: (relPath: string) => string;
  toastCopied: string;
  toastAttached: (name: string) => string;
  toastAttachedUpdated: (name: string) => string;
  toastDetached: (name: string) => string;
  toastAttachUnsupported: string;
  toastDownloaded: (name: string) => string;
  toastNativeUnsupported: string;
  statusItems: (count: number) => string;
  statusLines: (count: number) => string;
  statusCursor: (line: number, col: number) => string;
  workspaceGroupProjects: string;
  workspaceGroupPinned: string;
  workspaceGroupRecent: string;
  newFilePlaceholder: string;
  newFolderPlaceholder: string;
  searchPromptHint: string;
  searching: string;
  searchCount: (n: number, truncated: boolean) => string;
}

const ZH: Messages = {
  appName: 'FileTree',
  loading: '加载中…',
  openPathPlaceholder: '输入目录路径后按 Enter 跳转…',
  switchWorkspace: '切换工作区',
  goPath: '打开',
  parentDir: '上一级目录',
  pinRoot: '收藏当前目录',
  unpinRoot: '取消收藏',
  tabFiles: '文件',
  tabChanges: '变更',
  tabSearch: '搜索',
  filterTreePlaceholder: '过滤当前树 (Ctrl+P 全局搜索)…',
  searchFilesPlaceholder: '按文件名模糊搜索…',
  searchContentPlaceholder: '搜索文件内容…',
  searchModeFiles: '文件名',
  searchModeContent: '内容',
  includeIgnored: '含忽略文件',
  caseSensitive: '区分大小写',
  newFile: '新建文件',
  newFolder: '新建文件夹',
  refresh: '刷新',
  collapseAll: '折叠全部',
  settings: '显示与 Git 设置',
  gitSettingsTitle: 'Git Ignore 样式设置',
  ignoreModeLabel: '忽略文件处理',
  ignoreModeDim: '虚化显示',
  ignoreModeHide: '隐藏忽略',
  ignoreModeNormal: '正常显示',
  ignoreItalicLabel: '忽略项斜体',
  ignoreBlurLabel: '柔焦模糊（悬停清晰）',
  ignoreOpacityLabel: '虚化透明度',
  displayOptionsTitle: '列表与排序',
  showHiddenLabel: '显示隐藏文件 (.*)',
  showGitDirLabel: '显示 .git 目录',
  showGitStatusLabel: '显示 Git 状态标记',
  foldersFirstLabel: '文件夹置顶',
  sortByLabel: '排序方式',
  sortName: '名称',
  sortMtime: '修改时间',
  sortSize: '大小',
  sortAsc: '升序',
  sortDesc: '降序',
  languageLabel: '界面语言',
  codeThemeLabel: '整体与代码主题（VS Code 风格）',
  folderThemeLabel: '文件夹色盘',
  folderStyleLabel: '文件夹形态',
  folderStyleMaterial: 'Material 徽章',
  folderStyleOutline: '极简线条',
  folderStyleMinimal: '纯净双层',
  themeSectionTitle: '外观与主题',
  folderThemeSemantic: 'Material 经典',
  folderThemeVibrant: 'Tokyo 鲜明',
  folderThemePastel: 'Catppuccin 柔彩',
  folderThemeNordic: 'Nord 冷调',
  folderThemeMono: '极简石墨',
  emptyDir: '空目录',
  noMatches: '无匹配项',
  noGitRepo: '当前目录不是 Git 仓库',
  noGitChanges: '工作区干净，暂无变更文件',
  selectFileHint: '选择左侧文件查看或编辑',
  selectFileSub: '支持 Git Ignore 虚化斜体、语法高亮、Markdown 预览、Diff 查看、原地编辑、重命名与删除',
  backToTree: '返回文件树',
  editBtn: '编辑',
  viewBtn: '只读',
  previewMdBtn: '预览',
  tablePreviewBtn: '表格',
  sourceBtn: '源码',
  diffBtn: 'Diff',
  saveBtn: '保存',
  savingBtn: '保存中…',
  revertBtn: '撤销修改',
  copyContent: '复制内容',
  copyPath: '复制绝对路径',
  copyRelPath: '复制相对路径',
  openNativeTab: '在原生标签页打开',
  downloadLocal: '下载到本地…',
  downloadZip: '打包下载 (.zip)…',
  attachToChat: '发送到 Gemini 对话 / 上下文',
  detachFromChat: '已挂载上下文（点击管理）',
  sendToChatBtn: '发给对话',
  chatModalTitle: '发送到 Gemini 对话 / 引用上下文',
  chatModalPromptPlaceholder: '可选：输入提问或指令（留空则直接发送该文件引用与代码给 Gemini）…',
  chatModalSendPrimary: '直接发送到当前对话',
  chatModalSending: '发送中…',
  chatModalAttachChip: '挂载待发批注',
  chatModalCopyRef: '复制 @路径',
  chatModalSelectionBadge: (start, end) => `已选第 ${start}–${end} 行`,
  toastSentToChat: (name) => `已将 ${name} 发送到当前 Gemini 对话`,
  toastSendFallbackCopied: (reason) => `直发未就绪（${reason}），已复制引用到剪贴板，按 Ctrl+V 粘贴到聊天框即可`,
  downloadModalTitle: '下载到本地',
  downloadFilenameLabel: '保存文件名',
  downloadModePath: '保存到指定目录',
  downloadModeBrowser: '客户端浏览器下载',
  downloadDestDirLabel: '目标文件夹路径',
  downloadBrowseBtn: '浏览目录',
  downloadHideBrowseBtn: '收起目录',
  downloadRememberDir: '记住为默认保存目录',
  downloadSkipPrompt: '下次直接下载，不再弹窗（可在设置中恢复）',
  downloadConfirmSavePath: '保存到此目录',
  downloadConfirmBrowser: '开始下载到本机',
  downloadBrowserHint: '适合远程 SSH 场景：优先尝试调起本机系统「另存为」窗口；若宿主环境限制，则自动保存到本机默认 Downloads 目录。',
  downloadSettingsTitle: '下载设置',
  downloadAskPathLabel: '下载前选择保存路径',
  downloadDefaultModeLabel: '默认下载方式',
  downloadDefaultDirLabel: '默认保存目录',
  toastSavedToPath: (savedPath) => `已保存到 ${savedPath}`,
  toastDownloadedBrowser: (name) => `已下载 ${name} 到本机默认下载目录（通常为 Downloads）`,
  toastDownloadedPicker: (name) => `已另存为 ${name}`,
  metaEditingHint: '直接编辑中 · 点击代码输入 · Ctrl/⌘S 保存',
  metaUnsavedHint: '有未保存更改 · Ctrl/⌘S 保存',
  metaReadonlyHint: '只读模式 · 点击上方「编辑」即可修改',
  metaTruncatedHint: '大文件截断只读 · 点击加载完整内容后可编辑',
  imgBackdropChecker: '棋盘格',
  imgBackdropLight: '浅底',
  imgBackdropDark: '深底',
  rename: '重命名',
  move: '移动到…',
  duplicate: '创建副本',
  delete: '删除',
  expandAllLoaded: '加载更多…',
  loadMoreEntries: (shown, total) => `已显示 ${shown} / ${total} 项，点击加载更多…`,
  loadFullFile: '加载更多内容',
  truncatedBanner: (loaded, total) => `大文件已截断预览（已加载 ${loaded} / 共 ${total}），避免界面卡顿。`,
  binaryFileNotice: '二进制文件，无法作为纯文本预览。',
  readonlyBadge: '只读',
  unsavedBadge: '未保存',
  ignoredBadge: 'ignored',
  ignoredRuleTooltip: (source, line, pattern) => `Git 忽略规则：${pattern}（${source}:${line}）`,
  noDiffNotice: '该文件当前没有 Git Diff 变更。',
  deleteConfirmTitle: '确认删除',
  deleteConfirmFile: (relPath) => `确定要永久删除文件「${relPath}」吗？此操作无法撤销。`,
  deleteConfirmDir: (relPath, childCount) =>
    childCount && childCount > 0
      ? `文件夹「${relPath}」非空（包含 ${childCount} 个子项）。确定要递归永久删除吗？此操作无法撤销。`
      : `确定要删除文件夹「${relPath}」吗？`,
  moveModalTitle: '移动 / 重命名路径',
  moveModalLabel: '目标相对路径（支持子目录，如 src/utils/new.ts）',
  unsavedModalTitle: '是否保存更改？',
  unsavedModalBody: (name) => `文件「${name}」已修改但尚未保存。离开前是否保存你的更改？`,
  saveAndContinue: '保存',
  conflictModalTitle: '磁盘文件已变更',
  conflictModalBody: '该文件在打开后已被外部修改。你可以重新加载磁盘版本，或强制覆盖保存。',
  reloadFromDisk: '重新加载磁盘版本',
  forceOverwrite: '强制覆盖保存',
  discardChanges: '不保存',
  cancel: '取消',
  confirm: '确认',
  confirmDelete: '确认删除',
  toastSaved: (name) => `已保存 ${name}`,
  toastCreated: (relPath) => `已创建 ${relPath}`,
  toastRenamed: (newRel) => `已重命名为 ${newRel}`,
  toastDuplicated: (newRel) => `已创建副本 ${newRel}`,
  toastDeleted: (relPath) => `已删除 ${relPath}`,
  toastCopied: '已复制到剪贴板',
  toastAttached: (name) => `已将 ${name} 附加到下条对话上下文`,
  toastAttachedUpdated: (name) => `已更新对话上下文中的 ${name}`,
  toastDetached: (name) => `已从对话上下文移除 ${name}`,
  toastAttachUnsupported: '当前视图未关联对话，已复制文件路径供引用',
  toastDownloaded: (name) => `已开始下载 ${name}`,
  toastNativeUnsupported: '当前视图不支持原生标签页打开',
  statusItems: (count) => `${count} 项`,
  statusLines: (count) => `${count} 行`,
  statusCursor: (line, col) => `行 ${line}, 列 ${col}`,
  workspaceGroupProjects: 'Antigravity 项目',
  workspaceGroupPinned: '收藏目录',
  workspaceGroupRecent: '最近访问',
  newFilePlaceholder: '输入文件名（如 notes.md 或 sub/a.ts）',
  newFolderPlaceholder: '输入文件夹名（如 utils 或 a/b）',
  searchPromptHint: '输入关键字搜索工作区文件或文本内容',
  searching: '搜索中…',
  searchCount: (n, truncated) => (truncated ? `前 ${n} 条结果（已截断）` : `${n} 条结果`),
};

const EN: Messages = {
  appName: 'FileTree',
  loading: 'Loading…',
  openPathPlaceholder: 'Enter directory path and press Enter…',
  switchWorkspace: 'Switch workspace',
  goPath: 'Open',
  parentDir: 'Parent directory',
  pinRoot: 'Pin directory',
  unpinRoot: 'Unpin directory',
  tabFiles: 'Files',
  tabChanges: 'Changes',
  tabSearch: 'Search',
  filterTreePlaceholder: 'Filter tree (Ctrl+P global search)…',
  searchFilesPlaceholder: 'Fuzzy search filenames…',
  searchContentPlaceholder: 'Search text in files…',
  searchModeFiles: 'Files',
  searchModeContent: 'Content',
  includeIgnored: 'Include ignored',
  caseSensitive: 'Match case',
  newFile: 'New File',
  newFolder: 'New Folder',
  refresh: 'Refresh',
  collapseAll: 'Collapse All',
  settings: 'Display & Git Settings',
  gitSettingsTitle: 'Git Ignore Styling',
  ignoreModeLabel: 'Ignored entries',
  ignoreModeDim: 'Dimmed',
  ignoreModeHide: 'Hide',
  ignoreModeNormal: 'Normal',
  ignoreItalicLabel: 'Italicize ignored',
  ignoreBlurLabel: 'Soft blur (sharp on hover)',
  ignoreOpacityLabel: 'Dim opacity',
  displayOptionsTitle: 'Tree & Sorting',
  showHiddenLabel: 'Show dotfiles (.*)',
  showGitDirLabel: 'Show .git directory',
  showGitStatusLabel: 'Show Git status badges',
  foldersFirstLabel: 'Folders first',
  sortByLabel: 'Sort by',
  sortName: 'Name',
  sortMtime: 'Modified',
  sortSize: 'Size',
  sortAsc: 'Asc',
  sortDesc: 'Desc',
  languageLabel: 'Language',
  codeThemeLabel: 'IDE & Code Theme (VS Code)',
  folderThemeLabel: 'Folder Color Palette',
  folderStyleLabel: 'Folder Icon Style',
  folderStyleMaterial: 'Material Badges',
  folderStyleOutline: 'Line Outline',
  folderStyleMinimal: 'Clean Soft',
  themeSectionTitle: 'Appearance & Themes',
  folderThemeSemantic: 'Material',
  folderThemeVibrant: 'Tokyo Vivid',
  folderThemePastel: 'Catppuccin',
  folderThemeNordic: 'Nord Frost',
  folderThemeMono: 'Minimal Slate',
  emptyDir: 'Empty directory',
  noMatches: 'No matches',
  noGitRepo: 'Not a Git repository',
  noGitChanges: 'Working tree clean',
  selectFileHint: 'Select a file to view or edit',
  selectFileSub: 'Git-ignore dimming & italics, syntax highlighting, Markdown preview, Diff view, inline editing, rename & delete',
  backToTree: 'Back to tree',
  editBtn: 'Edit',
  viewBtn: 'View',
  previewMdBtn: 'Preview',
  tablePreviewBtn: 'Table',
  sourceBtn: 'Source',
  diffBtn: 'Diff',
  saveBtn: 'Save',
  savingBtn: 'Saving…',
  revertBtn: 'Revert',
  copyContent: 'Copy content',
  copyPath: 'Copy full path',
  copyRelPath: 'Copy relative path',
  openNativeTab: 'Open in native tab',
  downloadLocal: 'Download to local…',
  downloadZip: 'Download as .zip…',
  attachToChat: 'Send to Gemini chat / context',
  detachFromChat: 'Attached to chat (manage)',
  sendToChatBtn: 'Send to Chat',
  chatModalTitle: 'Send to Gemini Chat / Context',
  chatModalPromptPlaceholder: 'Optional question or instruction (leave blank to share file reference & code)…',
  chatModalSendPrimary: 'Send to Active Chat',
  chatModalSending: 'Sending…',
  chatModalAttachChip: 'Queue as Note',
  chatModalCopyRef: 'Copy @path',
  chatModalSelectionBadge: (start, end) => `Selected L${start}–L${end}`,
  toastSentToChat: (name) => `Sent ${name} to active Gemini chat`,
  toastSendFallbackCopied: (reason) => `Direct send unavailable (${reason}) — copied reference to clipboard (Ctrl+V in chat)`,
  downloadModalTitle: 'Download to Local',
  downloadFilenameLabel: 'Output filename',
  downloadModePath: 'Save to folder path',
  downloadModeBrowser: 'Client browser download',
  downloadDestDirLabel: 'Destination folder',
  downloadBrowseBtn: 'Browse',
  downloadHideBrowseBtn: 'Hide',
  downloadRememberDir: 'Remember as default folder',
  downloadSkipPrompt: 'Download directly next time (re-enable in Settings)',
  downloadConfirmSavePath: 'Save to Folder',
  downloadConfirmBrowser: 'Download to Local',
  downloadBrowserHint: 'Ideal for remote SSH workspaces: tries native OS Save As dialog first, or falls back to your local Downloads folder.',
  downloadSettingsTitle: 'Download Settings',
  downloadAskPathLabel: 'Ask destination before download',
  downloadDefaultModeLabel: 'Default download method',
  downloadDefaultDirLabel: 'Default save folder',
  toastSavedToPath: (savedPath) => `Saved to ${savedPath}`,
  toastDownloadedBrowser: (name) => `Downloaded ${name} to local Downloads folder`,
  toastDownloadedPicker: (name) => `Saved ${name}`,
  metaEditingHint: 'Editing live · Click code to type · Ctrl/⌘S to save',
  metaUnsavedHint: 'Unsaved edits · Ctrl/⌘S to save',
  metaReadonlyHint: 'Read-only · Click "Edit" above to modify',
  metaTruncatedHint: 'Large file truncated · Load full content to edit',
  imgBackdropChecker: 'Checker',
  imgBackdropLight: 'Light',
  imgBackdropDark: 'Dark',
  rename: 'Rename',
  move: 'Move to…',
  duplicate: 'Duplicate',
  delete: 'Delete',
  expandAllLoaded: 'Load more…',
  loadMoreEntries: (shown, total) => `Showing ${shown} of ${total} items — load more…`,
  loadFullFile: 'Load more content',
  truncatedBanner: (loaded, total) => `Large file preview truncated (${loaded} / ${total}) to stay fast.`,
  binaryFileNotice: 'Binary file — plain text preview unavailable.',
  readonlyBadge: 'Read-only',
  unsavedBadge: 'Unsaved',
  ignoredBadge: 'ignored',
  ignoredRuleTooltip: (source, line, pattern) => `Ignored by ${pattern} (${source}:${line})`,
  noDiffNotice: 'No Git diff for this file.',
  deleteConfirmTitle: 'Confirm Delete',
  deleteConfirmFile: (relPath) => `Permanently delete "${relPath}"? This cannot be undone.`,
  deleteConfirmDir: (relPath, childCount) =>
    childCount && childCount > 0
      ? `Folder "${relPath}" is not empty (${childCount} items). Recursively delete permanently?`
      : `Delete folder "${relPath}"?`,
  moveModalTitle: 'Move / Rename Path',
  moveModalLabel: 'Destination relative path (e.g. src/utils/new.ts)',
  unsavedModalTitle: 'Save Changes?',
  unsavedModalBody: (name) => `"${name}" has unsaved edits. Do you want to save your changes before leaving?`,
  saveAndContinue: 'Save',
  conflictModalTitle: 'File Changed on Disk',
  conflictModalBody: 'This file was modified externally after you opened it. Reload from disk or force overwrite.',
  reloadFromDisk: 'Reload from disk',
  forceOverwrite: 'Force save',
  discardChanges: "Don't Save",
  cancel: 'Cancel',
  confirm: 'Confirm',
  confirmDelete: 'Delete',
  toastSaved: (name) => `Saved ${name}`,
  toastCreated: (relPath) => `Created ${relPath}`,
  toastRenamed: (newRel) => `Renamed to ${newRel}`,
  toastDuplicated: (newRel) => `Duplicated to ${newRel}`,
  toastDeleted: (relPath) => `Deleted ${relPath}`,
  toastCopied: 'Copied to clipboard',
  toastAttached: (name) => `Attached ${name} to next chat message`,
  toastAttachedUpdated: (name) => `Updated ${name} in chat context`,
  toastDetached: (name) => `Removed ${name} from chat context`,
  toastAttachUnsupported: 'No active conversation on this view — copied path instead',
  toastDownloaded: (name) => `Downloading ${name}`,
  toastNativeUnsupported: 'Native tab open unavailable on this surface',
  statusItems: (count) => `${count} items`,
  statusLines: (count) => `${count} lines`,
  statusCursor: (line, col) => `Ln ${line}, Col ${col}`,
  workspaceGroupProjects: 'Antigravity Projects',
  workspaceGroupPinned: 'Pinned Folders',
  workspaceGroupRecent: 'Recent',
  newFilePlaceholder: 'Filename (e.g. notes.md or sub/a.ts)',
  newFolderPlaceholder: 'Folder name (e.g. utils or a/b)',
  searchPromptHint: 'Type to search files or content across workspace',
  searching: 'Searching…',
  searchCount: (n, truncated) => (truncated ? `First ${n} matches (truncated)` : `${n} matches`),
};

export function getMessages(lang: Lang): Messages {
  return lang === 'en' ? EN : ZH;
}
