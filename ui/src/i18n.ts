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
  attachToChat: string;
  citeSelectionToChat: (range?: [number, number]) => string;
  floatCiteLabel: (range?: [number, number]) => string;
  citeFileToChat: string;
  copySelectionText: string;
  clearCitedContext: (count: number) => string;
  toastAlreadyCited: (name: string) => string;
  toastClearedContext: string;
  closeTab: string;
  closeOtherTabs: string;
  closeTabsRight: string;
  closeAllTabs: string;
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
  // Bilingual hover tooltips for every icon, badge, and indicator
  tipSwitchWorkspace: string;
  tipPathInput: string;
  tipParentDir: string;
  tipGitPill: (branch: string, changedCount: number, repoRoot: string) => string;
  tipSettings: string;
  tipTabFiles: string;
  tipTabChanges: (count: number) => string;
  tipTabSearch: string;
  tipNewFile: string;
  tipNewFolder: string;
  tipRowNewFile: string;
  tipCollapseAll: string;
  tipRefresh: string;
  tipClearFilter: string;
  tipClearSearch: string;
  tipSearchModeFiles: string;
  tipSearchModeContent: string;
  tipIncludeIgnored: string;
  tipCaseSensitive: string;
  tipChevExpand: string;
  tipChevCollapse: string;
  tipSymlink: (target?: string) => string;
  tipIgnoredEntry: string;
  tipReadonlyBadge: string;
  tipGitStatus: (code: string, kind: string) => string;
  tipGitDirStatus: (kind: string) => string;
  tipFileSize: (sizeText: string) => string;
  tipAttachToChat: string;
  tipRename: string;
  tipDelete: string;
  tipBackToTree: string;
  tipCrumbDir: (dir: string) => string;
  tipCrumbFile: (absPath: string) => string;
  tipTabItem: (relPath: string, dirty: boolean) => string;
  tipCloseTab: string;
  tipSaveBtn: string;
  tipRevertBtn: string;
  tipSourceBtn: string;
  tipPreviewMdBtn: string;
  tipSvgPreviewBtn: string;
  tipTablePreviewBtn: string;
  tipDiffBtn: string;
  tipCopyAtPath: string;
  tipOpenNative: string;
  tipImgBackdrop: (mode: 'checker' | 'light' | 'dark') => string;
  tipStatusItems: string;
  tipStatusIgnore: string;
  tipStatusLang: (langName: string) => string;
  tipStatusCursor: string;
  tipStatusLines: string;
  tipStatusEol: (eol: string) => string;
  tipStatusSize: string;
  tipFontDec: string;
  tipFontInc: string;
  tipIgnoreModeDim: string;
  tipIgnoreModeHide: string;
  tipIgnoreModeNormal: string;
  // Git branch switcher & non-Git workspace strings
  notGitBadge: string;
  statusNotGit: string;
  tipNotGitBadge: string;
  settingsNotGitNote: string;
  branchPopoverTitle: string;
  branchDetachedBadge: string;
  branchSearchPlaceholder: string;
  branchLocalGroup: string;
  branchRemoteGroup: string;
  branchRemoteTag: string;
  branchLoading: string;
  branchEmpty: string;
  branchCreateFromHead: (name: string) => string;
  branchSwitching: string;
  branchViewChanges: (count: number) => string;
  toastBranchSwitched: (name: string) => string;
  toastBranchTabClosed: (count: number) => string;
  tipStatusBranch: (branch: string, isDetached: boolean) => string;
  tipBranchRefresh: string;
  tipBranchItemLocal: (name: string, current: boolean, sha: string, track?: string, subject?: string) => string;
  tipBranchItemRemote: (name: string, sha: string, subject?: string) => string;
  tipBranchCreate: (name: string) => string;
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
  attachToChat: '引用到对话上下文',
  citeSelectionToChat: (range) => (range ? `引用选中代码到对话 (L${range[0]}–L${range[1]})` : '引用选中代码到对话'),
  floatCiteLabel: (range) => (range ? (range[0] === range[1] ? `引用 L${range[0]}` : `引用 L${range[0]}–${range[1]}`) : '引用'),
  citeFileToChat: '引用当前文件到对话',
  copySelectionText: '复制选中内容',
  clearCitedContext: (count) => `清空已引用上下文 (${count})`,
  toastAlreadyCited: (name) => `${name} 已在本次对话引用中`,
  toastClearedContext: '已清空对话引用上下文',
  closeTab: '关闭',
  closeOtherTabs: '关闭其他',
  closeTabsRight: '关闭右侧',
  closeAllTabs: '关闭全部',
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
  tipSwitchWorkspace: '切换当前打开的工作区目录',
  tipPathInput: '输入目录路径后按 Enter 快速跳转',
  tipParentDir: '跳转到上一级目录',
  tipGitPill: (branch, changedCount, repoRoot) =>
    changedCount > 0
      ? `当前 Git 分支：${branch} · ${changedCount} 处变更\n点击切换或新建分支\n${repoRoot}`
      : `当前 Git 分支：${branch} · 工作区干净\n点击切换或新建分支\n${repoRoot}`,
  tipSettings: '打开外观主题、文件夹风格、Git Ignore 与语言设置',
  tipTabFiles: '浏览工作区文件与目录树',
  tipTabChanges: (count) => (count > 0 ? `查看当前 Git 变更文件列表（共 ${count} 项）` : '查看当前 Git 变更文件列表'),
  tipTabSearch: '全局搜索文件名或文本内容 (Ctrl/⌘+P)',
  tipNewFile: '在当前选中目录下新建文件',
  tipNewFolder: '在当前选中目录下新建文件夹',
  tipRowNewFile: '在此文件夹内新建文件',
  tipCollapseAll: '折叠所有已展开的文件夹',
  tipRefresh: '刷新文件树与 Git 状态',
  tipClearFilter: '清空树过滤关键字',
  tipClearSearch: '清空搜索关键字',
  tipSearchModeFiles: '按文件名模糊匹配搜索',
  tipSearchModeContent: '全文检索文件内容并定位行号',
  tipIncludeIgnored: '在搜索结果中包含 .gitignore 忽略的文件',
  tipCaseSensitive: '内容搜索时严格区分大小写',
  tipChevExpand: '展开文件夹',
  tipChevCollapse: '折叠文件夹',
  tipSymlink: (target) => (target ? `符号链接 → ${target}` : '符号链接'),
  tipIgnoredEntry: '匹配 .gitignore 规则的忽略项',
  tipReadonlyBadge: '只读文件（当前无写入权限）',
  tipGitStatus: (code, kind) => {
    const byCode: Record<string, string> = {
      M: 'Git 状态 M：工作区已修改',
      MM: 'Git 状态 MM：已暂存且工作区有新修改',
      AM: 'Git 状态 AM：已暂存新增且工作区有新修改',
      A: 'Git 状态 A：已暂存新增文件',
      D: 'Git 状态 D：已删除',
      R: 'Git 状态 R：已重命名',
      C: 'Git 状态 C：已复制',
      '?': 'Git 状态 ?：未跟踪的新文件',
      U: 'Git 状态 U：合并冲突',
    };
    if (byCode[code]) return byCode[code];
    const byKind: Record<string, string> = {
      modified: '已修改',
      added: '已暂存新增',
      deleted: '已删除',
      renamed: '已重命名',
      copied: '已复制',
      untracked: '未跟踪的新文件',
      conflict: '合并冲突',
    };
    return `Git 状态 ${code}：${byKind[kind] || kind}`;
  },
  tipGitDirStatus: (kind) => {
    const map: Record<string, string> = {
      conflict: '此目录下包含 Git 合并冲突文件',
      modified: '此目录下包含已修改的文件',
      added: '此目录下包含已暂存新增的文件',
      untracked: '此目录下包含未跟踪的新文件',
      deleted: '此目录下包含已删除的文件',
      renamed: '此目录下包含已重命名的文件',
      copied: '此目录下包含已复制的文件',
    };
    return map[kind] || '此目录下包含 Git 变更文件';
  },
  tipFileSize: (sizeText) => `文件大小：${sizeText}`,
  tipAttachToChat: '引用到对话上下文（添加到输入框上方）',
  tipRename: '重命名 (F2)',
  tipDelete: '删除 (Del)',
  tipBackToTree: '返回文件树并定位到所在目录',
  tipCrumbDir: (dir) => `定位到目录：${dir}`,
  tipCrumbFile: (absPath) => `${absPath}\n可拖拽此文件名直接拖入对话引用`,
  tipTabItem: (relPath, dirty) =>
    dirty ? `${relPath}\n有未保存修改 (Ctrl/⌘+S 保存 · 中键关闭)` : `${relPath}\n中键关闭 · 右键打开标签菜单`,
  tipCloseTab: '关闭标签页',
  tipSaveBtn: '保存更改到磁盘 (Ctrl/⌘+S)',
  tipRevertBtn: '撤销未保存的修改，恢复磁盘版本',
  tipSourceBtn: '切换到源码编辑视图',
  tipPreviewMdBtn: '切换 Markdown 富文本预览',
  tipSvgPreviewBtn: '切换到 SVG 图像渲染预览',
  tipTablePreviewBtn: '切换 CSV / TSV 表格视图',
  tipDiffBtn: '查看当前文件的 Git Diff 变更差异',
  tipCopyAtPath: '复制 @相对路径（含选中代码）到剪贴板',
  tipOpenNative: '在 Antigravity 原生文件标签页中打开',
  tipImgBackdrop: (mode) =>
    mode === 'checker' ? '使用透明棋盘格背景预览图片' : mode === 'light' ? '使用浅色背景预览图片' : '使用深色背景预览图片',
  tipStatusItems: '当前根目录中的文件与文件夹总数',
  tipStatusIgnore: '当前 .gitignore 忽略项显示样式（可在右上角设置调整）',
  tipStatusLang: (langName) => `当前识别的语言 / 文件类型：${langName}`,
  tipStatusCursor: '当前编辑器光标所在行号与列号',
  tipStatusLines: '当前文件总行数',
  tipStatusEol: (eol) => `文件行尾换行符格式：${eol}`,
  tipStatusSize: '当前文件大小',
  tipFontDec: '减小编辑器字号',
  tipFontInc: '增大编辑器字号',
  tipIgnoreModeDim: '保留忽略项并以半透明虚化方式弱化显示',
  tipIgnoreModeHide: '在目录树中完全隐藏 .gitignore 忽略项',
  tipIgnoreModeNormal: '按普通文件正常显示并标注 ignored 徽章',
  notGitBadge: '非 Git',
  statusNotGit: '本地目录 · 非 Git',
  tipNotGitBadge: '当前目录未检测到 Git 仓库（无 .git）\n分支切换、Git 状态标记、Diff 与 .gitignore 虚化规则已自动停用',
  settingsNotGitNote: '当前目录不是 Git 仓库，以下 Git 规则会在打开 Git 项目时自动生效。',
  branchPopoverTitle: '切换 Git 分支',
  branchDetachedBadge: '游离 HEAD',
  branchSearchPlaceholder: '搜索分支或输入新分支名…',
  branchLocalGroup: '本地分支',
  branchRemoteGroup: '远程分支（检出并跟踪）',
  branchRemoteTag: '远程',
  branchLoading: '正在读取分支列表…',
  branchEmpty: '未找到匹配的分支',
  branchCreateFromHead: (name) => `新建并切换到分支「${name}」`,
  branchSwitching: '切换中…',
  branchViewChanges: (count) => `查看 ${count} 处变更`,
  toastBranchSwitched: (name) => `已切换到分支 ${name}`,
  toastBranchTabClosed: (count) => `已关闭 ${count} 个在目标分支中不存在的标签页`,
  tipStatusBranch: (branch, isDetached) =>
    isDetached ? `当前处于游离 HEAD (${branch})，点击切换分支` : `当前 Git 分支：${branch}，点击切换或新建分支`,
  tipBranchRefresh: '刷新本地与远程分支列表',
  tipBranchItemLocal: (name, current, sha, track, subject) => {
    const head = current ? `当前分支：${name} (${sha})` : `点击切换到本地分支：${name} (${sha})`;
    const parts = [head];
    if (track) parts.push(`同步状态：${track}`);
    if (subject) parts.push(`最近提交：${subject}`);
    return parts.join('\n');
  },
  tipBranchItemRemote: (name, sha, subject) => {
    const parts = [`点击创建本地跟踪分支并切换到 ${name} (${sha})`];
    if (subject) parts.push(`最近提交：${subject}`);
    return parts.join('\n');
  },
  tipBranchCreate: (name) => `基于当前 HEAD 创建新分支「${name}」并立即切换`,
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
  attachToChat: 'Cite in chat context',
  citeSelectionToChat: (range) => (range ? `Cite selected lines in chat (L${range[0]}–L${range[1]})` : 'Cite selection in chat'),
  floatCiteLabel: (range) => (range ? (range[0] === range[1] ? `Cite L${range[0]}` : `Cite L${range[0]}–${range[1]}`) : 'Cite'),
  citeFileToChat: 'Cite current file in chat',
  copySelectionText: 'Copy selection',
  clearCitedContext: (count) => `Clear cited context (${count})`,
  toastAlreadyCited: (name) => `${name} is already cited in this turn`,
  toastClearedContext: 'Cleared cited chat context',
  closeTab: 'Close',
  closeOtherTabs: 'Close Others',
  closeTabsRight: 'Close to the Right',
  closeAllTabs: 'Close All',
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
  tipSwitchWorkspace: 'Switch active workspace root directory',
  tipPathInput: 'Enter a directory path and press Enter to jump',
  tipParentDir: 'Navigate to parent directory',
  tipGitPill: (branch, changedCount, repoRoot) =>
    changedCount > 0
      ? `Git branch: ${branch} · ${changedCount} changed\nClick to switch or create branch\n${repoRoot}`
      : `Git branch: ${branch} · working tree clean\nClick to switch or create branch\n${repoRoot}`,
  tipSettings: 'Open themes, folder icon styles, Git ignore & language settings',
  tipTabFiles: 'Browse workspace file tree',
  tipTabChanges: (count) => (count > 0 ? `View Git changed files (${count} total)` : 'View Git changed files'),
  tipTabSearch: 'Search filenames or file content across workspace (Ctrl/⌘+P)',
  tipNewFile: 'Create a new file in the selected folder',
  tipNewFolder: 'Create a new folder in the selected folder',
  tipRowNewFile: 'Create a new file inside this folder',
  tipCollapseAll: 'Collapse all expanded folders',
  tipRefresh: 'Refresh file tree and Git status',
  tipClearFilter: 'Clear tree filter',
  tipClearSearch: 'Clear search query',
  tipSearchModeFiles: 'Fuzzy search by filename',
  tipSearchModeContent: 'Search text inside files with line navigation',
  tipIncludeIgnored: 'Include .gitignore-ignored files in search results',
  tipCaseSensitive: 'Match exact letter case in content search',
  tipChevExpand: 'Expand folder',
  tipChevCollapse: 'Collapse folder',
  tipSymlink: (target) => (target ? `Symbolic link → ${target}` : 'Symbolic link'),
  tipIgnoredEntry: 'Ignored by .gitignore rules',
  tipReadonlyBadge: 'Read-only file (no write permission)',
  tipGitStatus: (code, kind) => {
    const byCode: Record<string, string> = {
      M: 'Git M: Modified in working tree',
      MM: 'Git MM: Staged with additional unstaged edits',
      AM: 'Git AM: Staged new file with unstaged edits',
      A: 'Git A: Added to staging area',
      D: 'Git D: Deleted',
      R: 'Git R: Renamed',
      C: 'Git C: Copied',
      '?': 'Git ?: Untracked new file',
      U: 'Git U: Merge conflict',
    };
    if (byCode[code]) return byCode[code];
    const byKind: Record<string, string> = {
      modified: 'Modified',
      added: 'Added',
      deleted: 'Deleted',
      renamed: 'Renamed',
      copied: 'Copied',
      untracked: 'Untracked file',
      conflict: 'Merge conflict',
    };
    return `Git ${code}: ${byKind[kind] || kind}`;
  },
  tipGitDirStatus: (kind) => {
    const map: Record<string, string> = {
      conflict: 'Folder contains Git merge conflicts',
      modified: 'Folder contains modified files',
      added: 'Folder contains staged new files',
      untracked: 'Folder contains untracked files',
      deleted: 'Folder contains deleted files',
      renamed: 'Folder contains renamed files',
      copied: 'Folder contains copied files',
    };
    return map[kind] || 'Folder contains Git changes';
  },
  tipFileSize: (sizeText) => `File size: ${sizeText}`,
  tipAttachToChat: 'Cite in chat context (adds pill above composer)',
  tipRename: 'Rename (F2)',
  tipDelete: 'Delete (Del)',
  tipBackToTree: 'Back to file tree at parent folder',
  tipCrumbDir: (dir) => `Reveal folder in tree: ${dir}`,
  tipCrumbFile: (absPath) => `${absPath}\nDrag filename directly into chat to cite`,
  tipTabItem: (relPath, dirty) =>
    dirty ? `${relPath}\nUnsaved edits (Ctrl/⌘+S to save · middle-click to close)` : `${relPath}\nMiddle-click to close · right-click for menu`,
  tipCloseTab: 'Close tab',
  tipSaveBtn: 'Save changes to disk (Ctrl/⌘+S)',
  tipRevertBtn: 'Discard unsaved edits and restore disk version',
  tipSourceBtn: 'Switch to source code editor',
  tipPreviewMdBtn: 'Toggle rendered Markdown preview',
  tipSvgPreviewBtn: 'Switch to rendered SVG preview',
  tipTablePreviewBtn: 'Toggle CSV / TSV table preview',
  tipDiffBtn: 'View Git diff for this file',
  tipCopyAtPath: 'Copy @relative path (with selection) to clipboard',
  tipOpenNative: 'Open in Antigravity native file tab',
  tipImgBackdrop: (mode) =>
    mode === 'checker' ? 'Preview image on transparency checkerboard' : mode === 'light' ? 'Preview image on light backdrop' : 'Preview image on dark backdrop',
  tipStatusItems: 'Total entries in current root directory',
  tipStatusIgnore: 'Active .gitignore display style (configurable in Settings)',
  tipStatusLang: (langName) => `Detected language / file type: ${langName}`,
  tipStatusCursor: 'Current editor cursor line and column',
  tipStatusLines: 'Total line count',
  tipStatusEol: (eol) => `Line ending format: ${eol}`,
  tipStatusSize: 'Current file size',
  tipFontDec: 'Decrease editor font size',
  tipFontInc: 'Increase editor font size',
  tipIgnoreModeDim: 'Keep ignored entries dimmed in the tree',
  tipIgnoreModeHide: 'Hide .gitignore-ignored entries from the tree',
  tipIgnoreModeNormal: 'Show ignored entries normally with an ignored pill',
  notGitBadge: 'No Git',
  statusNotGit: 'Local folder · No Git',
  tipNotGitBadge: 'Not a Git repository (no .git detected)\nBranch switching, Git badges, Diff, and .gitignore styling are inactive',
  settingsNotGitNote: 'Not a Git repository — Git rules below will apply when viewing a Git project.',
  branchPopoverTitle: 'Switch Git Branch',
  branchDetachedBadge: 'detached',
  branchSearchPlaceholder: 'Filter branches or type a new name…',
  branchLocalGroup: 'Local branches',
  branchRemoteGroup: 'Remote branches (checkout & track)',
  branchRemoteTag: 'remote',
  branchLoading: 'Loading branches…',
  branchEmpty: 'No matching branches',
  branchCreateFromHead: (name) => `Create & switch to "${name}"`,
  branchSwitching: 'Switching…',
  branchViewChanges: (count) => `View ${count} changes`,
  toastBranchSwitched: (name) => `Switched to branch ${name}`,
  toastBranchTabClosed: (count) => `Closed ${count} tab(s) not present on target branch`,
  tipStatusBranch: (branch, isDetached) =>
    isDetached ? `Detached HEAD (${branch}) — click to switch branch` : `Git branch: ${branch} — click to switch or create branch`,
  tipBranchRefresh: 'Refresh local and remote branches',
  tipBranchItemLocal: (name, current, sha, track, subject) => {
    const head = current ? `Current branch: ${name} (${sha})` : `Switch to local branch: ${name} (${sha})`;
    const parts = [head];
    if (track) parts.push(`Tracking: ${track}`);
    if (subject) parts.push(`Latest commit: ${subject}`);
    return parts.join('\n');
  },
  tipBranchItemRemote: (name, sha, subject) => {
    const parts = [`Create local tracking branch and switch to ${name} (${sha})`];
    if (subject) parts.push(`Latest commit: ${subject}`);
    return parts.join('\n');
  },
  tipBranchCreate: (name) => `Create new branch "${name}" from current HEAD and switch to it`,
};

export function getMessages(lang: Lang): Messages {
  return lang === 'en' ? EN : ZH;
}
