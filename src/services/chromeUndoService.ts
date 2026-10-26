import { UndoEntry } from '../types';
import { normalizeUrl } from '../utils/tabUtils';

/**
 * Module-level undo stack for Chrome API side effects.
 * Hoisted to service level so action creators and event listeners share history cleanly.
 */
export const globalChromeUndoStack: UndoEntry[] = [];

// Registry of tabs currently being restored via undo.
// Tracking by both normalized URL (counted per occurrence) and tab ID prevents
// chrome.tabs.onCreated from injecting duplicate or uninitialized ghost tabs into triage state,
// regardless of whether Chrome fires onCreated before or after the creation promise resolves.
const pendingUndoUrls = new Map<string, number>();
const pendingUndoTabIds = new Set<number>();

/**
 * Register a tab URL that is about to be restored via chrome.tabs.create.
 * Returns an unregister cleanup function.
 */
export function registerPendingUndo(url?: string): () => void {
  const norm = url ? normalizeUrl(url) : null;
  if (norm) {
    pendingUndoUrls.set(norm, (pendingUndoUrls.get(norm) ?? 0) + 1);
  }

  // Auto-expire after 5 seconds to prevent memory leaks if Chrome fails to create tab
  const timer = setTimeout(() => {
    if (norm) {
      const count = pendingUndoUrls.get(norm);
      if (count && count > 1) {
        pendingUndoUrls.set(norm, count - 1);
      } else {
        pendingUndoUrls.delete(norm);
      }
    }
  }, 5000);

  return () => {
    clearTimeout(timer);
    if (norm) {
      const count = pendingUndoUrls.get(norm);
      if (count && count > 1) {
        pendingUndoUrls.set(norm, count - 1);
      } else {
        pendingUndoUrls.delete(norm);
      }
    }
  };
}

/**
 * Register a newly assigned Chrome tab ID for a restored tab.
 */
export function registerPendingUndoTabId(tabId: number): void {
  pendingUndoTabIds.add(tabId);
  setTimeout(() => {
    pendingUndoTabIds.delete(tabId);
  }, 5000);
}

/**
 * Checks if an incoming tab creation event belongs to an in-flight undo restoration.
 * If matched, the pending entry is consumed and returns true.
 */
export function isPendingUndoTab(tab: chrome.tabs.Tab): boolean {
  if (tab.id && pendingUndoTabIds.has(tab.id)) {
    pendingUndoTabIds.delete(tab.id);
    return true;
  }

  const rawUrl = tab.url || tab.pendingUrl;
  if (rawUrl) {
    const norm = normalizeUrl(rawUrl);
    const count = pendingUndoUrls.get(norm);
    if (count && count > 0) {
      if (count > 1) {
        pendingUndoUrls.set(norm, count - 1);
      } else {
        pendingUndoUrls.delete(norm);
      }
      return true;
    }
  }

  return false;
}

// Registry of tab IDs being closed intentionally by Tabbit triage actions.
// Prevents chrome.tabs.onRemoved from dispatching TAB_GONE and causing
// race conditions with PROCESS_TAB and duplicate tab state mutations.
const pendingCloseTabIds = new Set<number>();

export function registerPendingCloseTabId(tabId: number): void {
  pendingCloseTabIds.add(tabId);
  setTimeout(() => {
    pendingCloseTabIds.delete(tabId);
  }, 5000);
}

export function isPendingCloseTab(tabId: number): boolean {
  if (pendingCloseTabIds.has(tabId)) {
    pendingCloseTabIds.delete(tabId);
    return true;
  }
  return false;
}
