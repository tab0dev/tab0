/**
 * chromeUtils.js
 * Shared Chrome extension utilities used across extension-page contexts.
 * These run in the EXTENSION PAGE context, NOT injected into YouTube.
 */

import { TabId } from '../types';

/** Simple sleep helper */
export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Waits for a tab to reach status 'complete', with a timeout.
 * Returns true if the tab loaded, false if it timed out or doesn't exist.
 */
export function waitForTabLoad(tabId: TabId, timeoutMs = 8000) {
  return new Promise<boolean>((resolve) => {
    let settled = false;

    const finish = (loaded: boolean) => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve(loaded);
    };

    const timer = setTimeout(() => finish(false), timeoutMs);

    chrome.tabs
      .get(tabId)
      .then((tab) => {
        if (tab.status === 'complete') {
          clearTimeout(timer);
          finish(true);
        }
      })
      .catch(() => {
        clearTimeout(timer);
        finish(false);
      });

    const onUpdated = (id: number, changeInfo: Partial<chrome.tabs.Tab>) => {
      if (id !== tabId || changeInfo.status !== 'complete') return;
      clearTimeout(timer);
      finish(true);
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

/**
 * Returns true if the given tab is a YouTube /watch page with a video ID.
 */
export function isYouTubeWatchTab(tab: Partial<chrome.tabs.Tab> | { url?: string }): boolean {
  try {
    const url = new URL(tab.url || '');
    return (
      url.hostname === 'www.youtube.com' && url.pathname === '/watch' && url.searchParams.has('v')
    );
  } catch {
    return false;
  }
}

/**
 * Merge all tabs from all other windows into the current/focused window.
 * Sends a message to the background service worker's runMergeWindows(),
 * falling back to direct Chrome API execution if needed.
 */
export async function mergeAllWindows(): Promise<void> {
  if (typeof chrome === 'undefined') return;

  try {
    const res = await chrome.runtime?.sendMessage?.({ type: 'mergeWindows' }).catch(() => null);
    if (res?.ok) return;
  } catch {
    // Fallback to direct chrome API call
  }

  try {
    if (!chrome.windows || !chrome.tabs) return;
    const targetWindow = await chrome.windows.getLastFocused({ populate: false });
    const targetWindowId = targetWindow?.id;
    if (typeof targetWindowId !== 'number') return;

    const allTabs = await chrome.tabs.query({});
    const tabsToMove = allTabs
      .filter((t) => t.windowId !== targetWindowId && typeof t.id === 'number')
      .sort((a, b) => a.index - b.index);

    if (tabsToMove.length === 0) return;

    const tabIds = tabsToMove.map((t) => t.id as number);
    await chrome.tabs.move(tabIds, { windowId: targetWindowId, index: -1 });
    await chrome.windows.update(targetWindowId, { focused: true });
  } catch (err) {
    console.error('[Tabbit] mergeAllWindows failed:', err);
  }
}

/**
 * Smush duplicate tabs across all windows, closing extras and focusing the original.
 * Sends a message to the background service worker's runSmushDuplicates(),
 * falling back to direct Chrome API execution if needed.
 */
export async function smushDuplicates(): Promise<number> {
  if (typeof chrome === 'undefined') return 0;

  try {
    const res = await chrome.runtime?.sendMessage?.({ type: 'smushDuplicates' }).catch(() => null);
    if (res?.ok) return res.count ?? 0;
  } catch {
    // Fallback to direct chrome API call
  }

  try {
    if (!chrome.tabs) return 0;
    const allTabs = await chrome.tabs.query({});
    const map = new Map<string, chrome.tabs.Tab[]>();
    for (const tab of allTabs) {
      const rawUrl = tab.url || tab.pendingUrl || '';
      if (!rawUrl || rawUrl.startsWith('chrome://')) continue;
      if (tab.pinned) continue;
      try {
        const u = new URL(rawUrl);
        const realUrlParam = u.searchParams.get('url');
        const base = realUrlParam ? new URL(decodeURIComponent(realUrlParam)) : u;
        const key = base.origin + base.pathname;
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(tab);
      } catch {
        // ignore invalid URL
      }
    }

    const toClose: number[] = [];
    for (const tabs of map.values()) {
      for (let i = 1; i < tabs.length; i++) {
        if (typeof tabs[i].id === 'number') {
          toClose.push(tabs[i].id as number);
        }
      }
    }

    if (toClose.length > 0) {
      await chrome.tabs.remove(toClose);
    }
    return toClose.length;
  } catch (err) {
    console.error('[Tabbit] smushDuplicates fallback failed:', err);
    return 0;
  }
}
