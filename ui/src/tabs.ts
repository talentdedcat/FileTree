/**
 * VS Code-compatible editor tab strip state transitions.
 *
 * Implements single-slot preview tabs (italicized, replaced in place on the
 * next single-click open) alongside kept/permanent tabs (promoted via
 * double-click, editing, creating, or "Keep Open"), plus MRU focus restoration
 * when closing the active tab.
 */

export interface TabIdentity {
  absPath: string;
  preview: boolean;
  dirty: boolean;
}

export interface UpsertTabResult<T extends TabIdentity> {
  tabs: T[];
  index: number;
  replacedAbsPath: string | null;
  promoted: boolean;
}

export interface PromoteTabResult<T extends TabIdentity> {
  tabs: T[];
  tab: T | null;
  changed: boolean;
}

export interface CloseTabResult<T extends TabIdentity> {
  tabs: T[];
  nextActiveAbsPath: string | null;
  history: string[];
}

/** Insert, replace, or promote a tab using VS Code preview-tab rules. */
export function upsertTab<T extends TabIdentity>(tabs: T[], nextTab: T): UpsertTabResult<T> {
  const nextList = [...tabs];
  const existingIdx = nextList.findIndex((t) => t.absPath === nextTab.absPath);
  if (existingIdx >= 0) {
    const prev = nextList[existingIdx];
    // Never downgrade a kept tab back to preview; opening with preview=false promotes it.
    const finalPreview = prev.preview && nextTab.preview;
    nextList[existingIdx] = { ...nextTab, preview: finalPreview };
    return {
      tabs: nextList,
      index: existingIdx,
      replacedAbsPath: null,
      promoted: prev.preview && !finalPreview,
    };
  }

  if (nextTab.preview) {
    // Reuse the single clean preview slot in place so single-click browsing does not pile up tabs.
    const previewIdx = nextList.findIndex((t) => t.preview && !t.dirty);
    if (previewIdx >= 0) {
      const replacedAbsPath = nextList[previewIdx].absPath;
      nextList[previewIdx] = nextTab;
      return {
        tabs: nextList,
        index: previewIdx,
        replacedAbsPath,
        promoted: false,
      };
    }
  }

  nextList.push(nextTab);
  return {
    tabs: nextList,
    index: nextList.length - 1,
    replacedAbsPath: null,
    promoted: false,
  };
}

/** Promote an existing preview tab to a kept (permanent) tab. */
export function promoteTab<T extends TabIdentity>(tabs: T[], absPath: string): PromoteTabResult<T> {
  const idx = tabs.findIndex((t) => t.absPath === absPath);
  if (idx < 0) return { tabs, tab: null, changed: false };
  const target = tabs[idx];
  if (!target.preview) return { tabs, tab: target, changed: false };
  const nextList = [...tabs];
  const promoted: T = { ...target, preview: false };
  nextList[idx] = promoted;
  return { tabs: nextList, tab: promoted, changed: true };
}

/** Record an activated tab at the top of MRU history, pruning any replaced preview path. */
export function recordTabVisit(
  history: string[],
  absPath: string,
  replacedAbsPath?: string | null,
): string[] {
  const filtered = history.filter((p) => p !== absPath && p !== replacedAbsPath);
  filtered.push(absPath);
  return filtered;
}

/** Remove a tab and select the next active tab using MRU history with positional fallback. */
export function closeTabInList<T extends TabIdentity>(
  tabs: T[],
  closingAbsPath: string,
  activeAbsPath: string | null,
  history: string[],
): CloseTabResult<T> {
  const idx = tabs.findIndex((t) => t.absPath === closingAbsPath);
  if (idx < 0) {
    return { tabs, nextActiveAbsPath: activeAbsPath, history };
  }
  const nextTabs = [...tabs.slice(0, idx), ...tabs.slice(idx + 1)];
  const nextHistory = history.filter((p) => p !== closingAbsPath);

  if (activeAbsPath !== closingAbsPath) {
    return { tabs: nextTabs, nextActiveAbsPath: activeAbsPath, history: nextHistory };
  }

  const openSet = new Set(nextTabs.map((t) => t.absPath));
  let nextActive: string | null = null;
  for (let i = nextHistory.length - 1; i >= 0; i--) {
    if (openSet.has(nextHistory[i])) {
      nextActive = nextHistory[i];
      break;
    }
  }
  if (!nextActive) {
    nextActive = nextTabs[idx]?.absPath ?? nextTabs[idx - 1]?.absPath ?? null;
  }
  return { tabs: nextTabs, nextActiveAbsPath: nextActive, history: nextHistory };
}

/** Update MRU history entries when a file or folder is renamed. */
export function remapTabHistoryPath(history: string[], oldAbs: string, newAbs: string): string[] {
  return history.map((p) => (p === oldAbs ? newAbs : p));
}
