/**
 * Shared protocol and domain types for the FileTree MCP App server.
 */

export type Lang = 'zh' | 'en';
export type IgnoreMode = 'dim' | 'hide' | 'normal';
export type SortBy = 'name' | 'mtime' | 'size';
export type SortDir = 'asc' | 'desc';
export type CodeTheme =
  | 'one'
  | 'catppuccin'
  | 'github'
  | 'tokyo'
  | 'dracula'
  | 'nord'
  | 'solarized'
  | 'gruvbox'
  | 'rosepine'
  | 'vscode';
export type FolderTheme = 'semantic' | 'vibrant' | 'pastel' | 'nordic' | 'amber' | 'mono';
export type FolderStyle = 'material' | 'catppuccin' | 'symbols' | 'bearded' | 'macos' | 'vscode' | 'outline' | 'minimal';

export interface UserPrefs {
  lang: Lang;
  codeTheme: CodeTheme;
  folderTheme: FolderTheme;
  folderStyle: FolderStyle;
  ignoreMode: IgnoreMode;
  ignoreItalic: boolean;
  ignoreBlur: boolean;
  ignoreOpacity: number;
  showHidden: boolean;
  showGitDir: boolean;
  showGitStatus: boolean;
  sortBy: SortBy;
  sortDir: SortDir;
  foldersFirst: boolean;
  wordWrap: boolean;
  fontSize: number;
  lastRoot: string;
  recentRoots: string[];
  pinnedRoots: string[];
  autoCheckUpdates: boolean;
  dismissedUpdateVersion: string;
}

export interface UpdateCheckResult {
  status: 'up_to_date' | 'update_available' | 'disabled' | 'error';
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  releaseName: string;
  releaseUrl: string;
  releaseNotes: string;
  publishedAt: string;
  checkedAt: number;
  error?: string;
}

export interface UpgradeStatus {
  phase: 'idle' | 'downloading' | 'installing' | 'ready' | 'error';
  currentVersion: string;
  targetVersion: string;
  installedVersion?: string;
  restartScheduled?: boolean;
  pid?: number;
  error?: string;
}

export interface WorkspaceItem {
  id: string;
  name: string;
  path: string;
  source: 'antigravity' | 'pinned' | 'recent' | 'cwd';
  exists: boolean;
  defaultBranch?: string;
}

export type GitStatusKind =
  | 'modified'
  | 'added'
  | 'deleted'
  | 'renamed'
  | 'copied'
  | 'untracked'
  | 'conflict';

export interface GitStatusBadge {
  code: string;
  kind: GitStatusKind;
  staged: boolean;
  unstaged: boolean;
}

export interface GitSummary {
  isRepo: boolean;
  repoRoot: string;
  branch: string;
  isDetached: boolean;
  changedCount: number;
  stagedCount: number;
  untrackedCount: number;
  conflictCount: number;
  fingerprint?: string;
}

export interface GitBranchItem {
  name: string;
  ref: string;
  kind: 'local' | 'remote';
  current: boolean;
  shortSha: string;
  upstream?: string;
  track?: string;
  subject?: string;
}

export interface GitBranchListResult {
  isRepo: boolean;
  repoRoot: string;
  current: string;
  isDetached: boolean;
  branches: GitBranchItem[];
}

export interface GitIgnoreRuleInfo {
  ignored: boolean;
  source: string;
  line: number;
  pattern: string;
}

export interface TreeEntry {
  name: string;
  relPath: string;
  absPath: string;
  kind: 'dir' | 'file' | 'symlink';
  linkTargetKind?: 'dir' | 'file' | 'broken';
  linkTarget?: string;
  size: number;
  mtimeMs: number;
  ext: string;
  hidden: boolean;
  ignored: boolean;
  gitStatus?: GitStatusBadge;
  gitDirStatus?: GitStatusKind;
}

export interface DirListing {
  root: string;
  relPath: string;
  absPath: string;
  entries: TreeEntry[];
  totalCount: number;
  truncated: boolean;
  git: GitSummary;
}

export interface ChangedFileItem {
  relPath: string;
  absPath: string;
  name: string;
  dir: string;
  status: GitStatusBadge;
}

export interface FileReadResult {
  root: string;
  relPath: string;
  absPath: string;
  name: string;
  ext: string;
  size: number;
  mtimeMs: number;
  readonly: boolean;
  fileKind: 'text' | 'image' | 'binary';
  content?: string;
  dataUri?: string;
  mimeType?: string;
  lineCount?: number;
  truncated?: boolean;
  loadedBytes?: number;
  eol?: 'LF' | 'CRLF';
  gitStatus?: GitStatusBadge;
  ignored: boolean;
  ignoreRule?: GitIgnoreRuleInfo;
}

export interface FileWriteResult {
  relPath: string;
  absPath: string;
  size: number;
  mtimeMs: number;
  lineCount: number;
  gitStatus?: GitStatusBadge;
}

export interface SearchFileMatch {
  relPath: string;
  absPath: string;
  name: string;
  dir: string;
  ignored: boolean;
  gitStatus?: GitStatusBadge;
}

export interface SearchContentMatch {
  relPath: string;
  absPath: string;
  name: string;
  line: number;
  preview: string;
  ignored: boolean;
}
