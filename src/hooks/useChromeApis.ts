import { useEffect } from 'react';
import { useTriage, Mode } from '../store/TriageProvider';
import { loadTriageData } from '../services/triageLoader';
import { useMonitor } from './useMonitor';
import { TAB_PROCESSING_MODES, TAB_PROCESSING_STORAGE_KEY } from '../constants/tabProcessingModes';
import { isPendingUndoTab, isPendingCloseTab } from '../services/chromeUndoService';

export function useChromeApis(): void {
  const { dispatch } = useTriage();
  const { postStatus } = useMonitor();

  useEffect(() => {
    async function init() {
      try {
        // postStatus('INITIALIZING TRIAGE ENGINE', { ttlMs: 2400 });
        if (!chrome?.permissions) {
          // Dev fallback — skip straight to triaging
          dispatch({ type: 'SET_MODE', payload: Mode.TRIAGING });
          postStatus('DEV MODE: PERMISSIONS SKIPPED', { ttlMs: 2600 });
          return;
        }

        const hasPermission = await chrome.permissions.contains({ origins: ['<all_urls>'] });
        if (!hasPermission) {
          dispatch({ type: 'SET_MODE', payload: Mode.PERMISSION });
          postStatus('PERMISSION REQUIRED', { ttlMs: 3000 });
          return;
        }

        await loadTriageData(dispatch);

        // Apply initial tab ordering based on persisted preference (once on startup).
        try {
          const saved = localStorage.getItem(TAB_PROCESSING_STORAGE_KEY);
          const validValues = Object.values(TAB_PROCESSING_MODES);
          const mode = (
            saved && validValues.includes(saved) ? saved : TAB_PROCESSING_MODES.AUTO
          ) as import('../types').TabProcessingMode;
          dispatch({ type: 'REORDER_TABS', payload: mode });
        } catch {
          // If anything goes wrong, fall back to default ordering.
        }
      } catch (err) {
        console.error('[Tabbit] Init failed:', err);
        postStatus('INIT FAILED', { ttlMs: 3000, level: 'error' });
      }
    }

    init();

    // Keep triage state in sync if the auto-closer worker (or any other
    // external force) closes a tab while this page is open.
    const handleTabRemoved = (tabId: number) => {
      // If this tab was closed by one of our own actions (Close hotkey/button, bookmark),
      // ignore Chrome's "tab removed" event. The action already moves the dashboard on to
      // the next card, but it waits ~150ms first so the swipe animation can play. Chrome
      // reports the removal almost instantly, so handling it here would move to the next
      // card too early, and then the action would move on again, skipping an extra card.
      if (isPendingCloseTab(tabId)) return;
      dispatch({ type: 'TAB_GONE', payload: tabId as import('../types').TabId });
    };
    const handleTabCreated = (tab: chrome.tabs.Tab) => {
      if (isPendingUndoTab(tab)) {
        return;
      }
      if (!tab.url || tab.url === 'chrome://newtab/' || tab.url === 'about:blank') {
        return;
      }
      dispatch({ type: 'TAB_CREATED', payload: tab });
    };

    const handleTabUpdated = (
      tabId: number,
      changeInfo: Partial<chrome.tabs.Tab>,
      tab: chrome.tabs.Tab,
    ) => {
      dispatch({
        type: 'TAB_UPDATED',
        payload: { ...tab, id: tab.id as import('../types').TabId },
      });
    };

    const handleTabAttached = (
      tabId: number,
      attachInfo: { newWindowId: number; newPosition: number },
    ) => {
      dispatch({
        type: 'TAB_ATTACHED',
        payload: {
          tabId: tabId as import('../types').TabId,
          windowId: attachInfo.newWindowId as import('../types').WindowId,
        },
      });
    };

    chrome.tabs?.onRemoved.addListener(handleTabRemoved);
    chrome.tabs?.onCreated.addListener(handleTabCreated);
    chrome.tabs?.onUpdated.addListener(handleTabUpdated);
    chrome.tabs?.onAttached?.addListener(handleTabAttached);
    return () => {
      chrome.tabs?.onRemoved.removeListener(handleTabRemoved);
      chrome.tabs?.onCreated.removeListener(handleTabCreated);
      chrome.tabs?.onUpdated.removeListener(handleTabUpdated);
      chrome.tabs?.onAttached?.removeListener(handleTabAttached);
    };
  }, [dispatch, postStatus]);
}
