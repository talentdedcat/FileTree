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
  folderStyleCatppuccin: string;
  folderStyleSymbols: string;
  folderStyleBearded: string;
  folderStyleMacos: string;
  folderStyleVscode: string;
  folderStyleOutline: string;
  folderStyleMinimal: string;
  themeSectionTitle: string;
  folderThemeSemantic: string;
  folderThemeVibrant: string;
  folderThemePastel: string;
  folderThemeNordic: string;
  folderThemeAmber: string;
  folderThemeMono: string;
  emptyDir: string;
  noMatches: string;
  noGitRepo: string;
  noGitChanges: string;
  selectFileHint: string;
  backToTree: string;
  previewMdBtn: string;
  tablePreviewBtn: string;
  sourceBtn: string;
  diffBtn: string;
  saveBtn: string;
  savingBtn: string;
  revertBtn: string;
  copyAtPath: string;
  copyPath: string;
  copyRelPath: string;
  openNativeTab: string;
  downloadLocal: string;
  downloadViaNative: string;
  downloadZip: string;
  attachToChat: string;
  citeSelectionToChat: (range?: [number, number]) => string;
  floatCiteLabel: (range?: [number, number]) => string;
  citeFileToChat: string;
  copySelectionText: string;
  clearCitedContext: (count: number) => string;
  toastAlreadyCited: (name: string) => string;
  toastClearedContext: string;
  toastDownloadNativeTab: (name: string) => string;
  toastDownloadUnavailable: string;
  closeTab: string;
  closeOtherTabs: string;
  closeTabsRight: string;
  closeAllTabs: string;
  toastDownloadedBrowser: (name: string) => string;
  toastDownloadedPicker: (name: string) => string;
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
  toastAttachUnsupported: string;
  toastDownloaded: (name: string) => string;
  toastNativeUnsupported: string;
  statusItems: (count: number) => string;
  statusLines: (count: number) => string;
  statusCursor: (line: number, col: number) => string;
  workspaceGroupProjects: string;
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
  folderStyleLabel: '文件夹形态（VS Code 图标主题）',
  folderStyleMaterial: 'Material 徽章',
  folderStyleCatppuccin: 'Catppuccin 柔润',
  folderStyleSymbols: 'Symbols 极简',
  folderStyleBearded: 'Bearded 锐角',
  folderStyleMacos: 'macOS 立体',
  folderStyleVscode: 'VSCode 经典',
  folderStyleOutline: '极简线条',
  folderStyleMinimal: '纯净双层',
  themeSectionTitle: '外观与主题',
  folderThemeSemantic: 'Material 经典',
  folderThemeVibrant: 'Tokyo 鲜明',
  folderThemePastel: 'Catppuccin 柔彩',
  folderThemeNordic: 'Nord 冷调',
  folderThemeAmber: '暖金经典',
  folderThemeMono: '极简石墨',
  emptyDir: '空目录',
  noMatches: '无匹配项',
  noGitRepo: '当前目录不是 Git 仓库',
  noGitChanges: '工作区干净，暂无变更文件',
  selectFileHint: '选择左侧文件开始编辑',
  backToTree: '返回文件树',
  previewMdBtn: '预览',
  tablePreviewBtn: '表格',
  sourceBtn: '源码',
  diffBtn: 'Diff',
  saveBtn: '保存',
  savingBtn: '保存中…',
  revertBtn: '撤销',
  copyAtPath: '复制 @路径（粘贴到对话）',
  copyPath: '复制绝对路径',
  copyRelPath: '复制 @相对路径',
  openNativeTab: '在原生标签页打开',
  downloadLocal: '下载到本机',
  downloadViaNative: '通过原生标签页下载到本机',
  downloadZip: '打包下载 (.zip)',
  attachToChat: '引用到对话上下文',
  citeSelectionToChat: (range) => (range ? `引用选中代码到对话 (L${range[0]}–L${range[1]})` : '引用选中代码到对话'),
  floatCiteLabel: (range) => (range ? (range[0] === range[1] ? `引用 L${range[0]}` : `引用 L${range[0]}–${range[1]}`) : '引用'),
  citeFileToChat: '引用当前文件到对话',
  copySelectionText: '复制选中内容',
  clearCitedContext: (count) => `清空已引用上下文 (${count})`,
  toastAlreadyCited: (name) => `${name} 已在本次对话引用中`,
  toastClearedContext: '已清空对话引用上下文',
  toastDownloadNativeTab: (name) => `已在原生标签页打开 ${name}，点右上角下载即可保存到本机`,
  toastDownloadUnavailable: '当前宿主暂未向插件开放直下接口，请在对话右侧栏打开后通过原生标签页下载',
  closeTab: '关闭',
  closeOtherTabs: '关闭其他',
  closeTabsRight: '关闭右侧',
  closeAllTabs: '关闭全部',
  toastDownloadedBrowser: (name) => `已下载 ${name} 到本机`,
  toastDownloadedPicker: (name) => `已保存到本机：${name}`,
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
  toastAttached: (name) => `已引用 ${name} 到对话输入框`,
  toastAttachedUpdated: (name) => `已更新对话输入框中的 ${name}`,
  toastAttachUnsupported: '当前为全局视图未绑定对话，已复制 @路径（Ctrl/⌘+V 粘贴）',
  toastDownloaded: (name) => `已开始下载 ${name}`,
  toastNativeUnsupported: '当前视图不支持原生标签页打开',
  statusItems: (count) => `${count} 项`,
  statusLines: (count) => `${count} 行`,
  statusCursor: (line, col) => `行 ${line}, 列 ${col}`,
  workspaceGroupProjects: 'Antigravity 项目',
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
  folderStyleLabel: 'Folder Icon Style (VS Code)',
  folderStyleMaterial: 'Material Badges',
  folderStyleCatppuccin: 'Catppuccin Soft',
  folderStyleSymbols: 'Symbols Flat',
  folderStyleBearded: 'Bearded Sharp',
  folderStyleMacos: 'macOS Depth',
  folderStyleVscode: 'VSCode Classic',
  folderStyleOutline: 'Line Outline',
  folderStyleMinimal: 'Clean Soft',
  themeSectionTitle: 'Appearance & Themes',
  folderThemeSemantic: 'Material',
  folderThemeVibrant: 'Tokyo Vivid',
  folderThemePastel: 'Catppuccin',
  folderThemeNordic: 'Nord Frost',
  folderThemeAmber: 'Amber Gold',
  folderThemeMono: 'Minimal Slate',
  emptyDir: 'Empty directory',
  noMatches: 'No matches',
  noGitRepo: 'Not a Git repository',
  noGitChanges: 'Working tree clean',
  selectFileHint: 'Select a file to edit',
  backToTree: 'Back to tree',
  previewMdBtn: 'Preview',
  tablePreviewBtn: 'Table',
  sourceBtn: 'Source',
  diffBtn: 'Diff',
  saveBtn: 'Save',
  savingBtn: 'Saving…',
  revertBtn: 'Revert',
  copyAtPath: 'Copy @path for chat',
  copyPath: 'Copy full path',
  copyRelPath: 'Copy @relative path',
  openNativeTab: 'Open in native tab',
  downloadLocal: 'Download to local',
  downloadViaNative: 'Download locally via native tab',
  downloadZip: 'Download .zip',
  attachToChat: 'Cite in chat context',
  citeSelectionToChat: (range) => (range ? `Cite selected lines in chat (L${range[0]}–L${range[1]})` : 'Cite selection in chat'),
  floatCiteLabel: (range) => (range ? (range[0] === range[1] ? `Cite L${range[0]}` : `Cite L${range[0]}–${range[1]}`) : 'Cite'),
  citeFileToChat: 'Cite current file in chat',
  copySelectionText: 'Copy selection',
  clearCitedContext: (count) => `Clear cited context (${count})`,
  toastAlreadyCited: (name) => `${name} is already cited in this turn`,
  toastClearedContext: 'Cleared cited chat context',
  toastDownloadNativeTab: (name) => `Opened ${name} in native tab — click Download there to save locally`,
  toastDownloadUnavailable: 'Host does not expose direct plugin downloads yet — open in the side pane to save via native tab',
  closeTab: 'Close',
  closeOtherTabs: 'Close Others',
  closeTabsRight: 'Close to the Right',
  closeAllTabs: 'Close All',
  toastDownloadedBrowser: (name) => `Downloaded ${name} to local device`,
  toastDownloadedPicker: (name) => `Saved ${name}`,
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
  toastAttached: (name) => `Cited ${name} in chat composer`,
  toastAttachedUpdated: (name) => `Updated ${name} in chat composer`,
  toastAttachUnsupported: 'Global view has no bound chat — copied @path to clipboard',
  toastDownloaded: (name) => `Downloading ${name}`,
  toastNativeUnsupported: 'Native tab open unavailable on this surface',
  statusItems: (count) => `${count} items`,
  statusLines: (count) => `${count} lines`,
  statusCursor: (line, col) => `Ln ${line}, Col ${col}`,
  workspaceGroupProjects: 'Antigravity Projects',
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
