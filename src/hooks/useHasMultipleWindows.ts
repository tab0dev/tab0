import { useEffect, useState, useMemo } from 'react';
import { useTriage } from '../store/TriageProvider';

export interface WindowInfo {
  windowCount: number;
  hasMultipleWindows: boolean;
}

/**
 * Hook to get the live window count and whether multiple windows are open.
 *
 * Checks live Chrome windows if available (including listening for window creation/removal),
 * and falls back to inspecting the open tabs in triage state.
 */
export function useWindowInfo(): WindowInfo {
  const { state } = useTriage();

  const fallbackWindowCount = useMemo(() => {
    const windowIds = new Set(
      state.tabs
        .filter((t) => !t.gone && t.action !== 'close')
        .map((t) => t.windowId)
        .filter((id) => typeof id === 'number'),
    );
    return windowIds.size > 0 ? windowIds.size : 1;
  }, [state.tabs]);

  const [windowCount, setWindowCount] = useState<number>(fallbackWindowCount);

  useEffect(() => {
    let isMounted = true;

    const checkLiveWindows = async () => {
      if (typeof chrome !== 'undefined' && chrome.windows?.getAll) {
        try {
          const wins = await chrome.windows.getAll({ windowTypes: ['normal'] });
          if (isMounted) {
            setWindowCount(wins.length > 0 ? wins.length : 1);
          }
        } catch {
          if (isMounted) {
            setWindowCount(fallbackWindowCount);
          }
        }
      } else {
        if (isMounted) {
          setWindowCount(fallbackWindowCount);
        }
      }
    };

    checkLiveWindows();

    const handleWindowChange = () => {
      checkLiveWindows();
    };

    if (typeof chrome !== 'undefined' && chrome.windows) {
      chrome.windows.onCreated?.addListener(handleWindowChange);
      chrome.windows.onRemoved?.addListener(handleWindowChange);
    }

    return () => {
      isMounted = false;
      if (typeof chrome !== 'undefined' && chrome.windows) {
        chrome.windows.onCreated?.removeListener(handleWindowChange);
        chrome.windows.onRemoved?.removeListener(handleWindowChange);
      }
    };
  }, [fallbackWindowCount]);

  return {
    windowCount,
    hasMultipleWindows: windowCount > 1,
  };
}

/**
 * Returns whether more than one browser window is open at the current time.
 */
export function useHasMultipleWindows(): boolean {
  return useWindowInfo().hasMultipleWindows;
}

/**
 * Returns the count of open browser windows at the current time.
 */
export function useWindowCount(): number {
  return useWindowInfo().windowCount;
}
