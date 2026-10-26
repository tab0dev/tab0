import { createContext, useReducer, useContext, useMemo, ReactNode } from 'react';
import {
  TriageTab,
  TriageState,
  TriageReducerAction,
  TriageContextValue,
  UndoStackEntry,
  TabId,
  BookmarkFolder,
} from '../types';
import { createTriageTab, normalizeUrl } from '../utils/tabUtils';
import { applyTabProcessing } from '../services/tabProcessingService';
import { useTabProcessing } from './TabProcessingProvider';
import { isTabEligible, isToolEligible } from '../utils/tabEligibility';

export const Mode = {
  LOADING: 'LOADING',
  PERMISSION: 'PERMISSION',
  TRIAGING: 'TRIAGING',
  PICKER: 'PICKER',
  COMPLETE: 'COMPLETE',
} as const;

const initialState: TriageState = {
  mode: Mode.LOADING,
  tabs: [],
  currentIndex: 0,
  isReordering: false,
  undoStack: [],
  selfTabId: null,
  windows: new Map(),
  picker: {
    type: null,
    items: [],
    filtered: [],
    query: '',
    selectedIndex: 0,
  },
  bookmarkFolders: [],
  bookmarkTree: [],
  tabGroups: [],
};

function triageReducer(state: TriageState, action: TriageReducerAction): TriageState {
  switch (action.type) {
    case 'SET_MODE':
      return { ...state, mode: action.payload };
    case 'SET_INITIAL_DATA':
      return {
        ...state,
        tabs: action.payload.tabs,
        selfTabId: action.payload.selfTabId,
        windows: action.payload.windows,
        bookmarkFolders: action.payload.bookmarkFolders,
        bookmarkTree: action.payload.bookmarkTree ?? [],
        tabGroups: action.payload.tabGroups,
        mode: action.payload.tabs.length === 0 ? Mode.COMPLETE : Mode.TRIAGING,
      };
    case 'PROCESS_TAB': {
      const { tabId, triageAction } = action.payload; // triageAction is keep, close, bookmark, group
      const newTabs = [...state.tabs];
      const tabIndex = newTabs.findIndex((t) => t.id === tabId);
      if (tabIndex === -1) return state;

      // Update current tab
      newTabs[tabIndex] = { ...newTabs[tabIndex], processed: true, action: triageAction };

      // Push to undo stack
      const newUndoStack = [
        ...state.undoStack,
        { tabId, action: triageAction, previousState: state.tabs[tabIndex] },
      ];

      // Advance to next
      let nextIndex = state.currentIndex;
      let foundNext = false;

      // Search forward
      for (let i = state.currentIndex + 1; i < newTabs.length; i++) {
        if (!newTabs[i].processed && !newTabs[i].gone) {
          nextIndex = i;
          foundNext = true;
          break;
        }
      }

      // If not found forward, search from start
      if (!foundNext) {
        for (let i = 0; i <= state.currentIndex; i++) {
          if (!newTabs[i].processed && !newTabs[i].gone) {
            nextIndex = i;
            foundNext = true;
            break;
          }
        }
      }

      return {
        ...state,
        tabs: newTabs,
        undoStack: newUndoStack,
        currentIndex: nextIndex,
        mode: foundNext ? state.mode : Mode.COMPLETE,
      };
    }
    case 'PROCESS_BATCH': {
      const { tabIds, triageAction } = action.payload; // array of tabIds
      const newTabs = [...state.tabs];
      const previousStates: { tabId: TabId; state: TriageTab; originalIndex: number }[] = [];

      tabIds.forEach((tabId) => {
        const tabIndex = newTabs.findIndex((t) => t.id === tabId);
        if (tabIndex !== -1) {
          previousStates.push({ tabId, state: newTabs[tabIndex], originalIndex: tabIndex });
          newTabs[tabIndex] = { ...newTabs[tabIndex], processed: true, action: triageAction };
        }
      });

      if (previousStates.length === 0) return state;

      const newUndoStack: UndoStackEntry[] = [
        ...state.undoStack,
        { batch: true, previousStates, action: triageAction } as UndoStackEntry,
      ];

      let nextIndex = state.currentIndex;
      let foundNext = false;
      for (let i = state.currentIndex + 1; i < newTabs.length; i++) {
        if (!newTabs[i].processed && !newTabs[i].gone) {
          nextIndex = i;
          foundNext = true;
          break;
        }
      }
      if (!foundNext) {
        for (let i = 0; i <= state.currentIndex; i++) {
          if (!newTabs[i].processed && !newTabs[i].gone) {
            nextIndex = i;
            foundNext = true;
            break;
          }
        }
      }

      return {
        ...state,
        tabs: newTabs,
        undoStack: newUndoStack,
        currentIndex: nextIndex,
        mode: foundNext ? state.mode : Mode.COMPLETE,
      };
    }
    case 'PROCESS_BOOKMARKS_MANAGER_ACTION': {
      const { batchSize } = action.payload;
      return {
        ...state,
        undoStack: [...state.undoStack, { type: 'BOOKMARKS_MANAGER_ACTION', batchSize }],
      };
    }
    case 'UNDO': {
      if (state.undoStack.length === 0) return state;
      const stack = [...state.undoStack];
      const lastAction = stack.pop()!;

      const newTabs = [...state.tabs];
      let restoredIndex = -1;

      if ('type' in lastAction && lastAction.type === 'BOOKMARKS_MANAGER_ACTION') {
        // No tab state to restore, just pop the stack (already popped)
      } else if ('batch' in lastAction && lastAction.batch) {
        lastAction.previousStates.forEach(({ tabId, state: oldState, originalIndex }) => {
          const tabIndex = newTabs.findIndex((t) => t.id === tabId || t.originalId === tabId);
          if (tabIndex !== -1) {
            const currentTab = newTabs[tabIndex];
            const hasNewId = currentTab.id !== tabId && currentTab.originalId === tabId;
            const restoredId = hasNewId ? currentTab.id : oldState.id;

            const restoredDuplicates = oldState.duplicates?.map((prevDup) => {
              const currentDup = currentTab.duplicates?.find(
                (d) => d.originalId === prevDup.id || d.id === prevDup.id,
              );
              return currentDup
                ? { ...prevDup, id: currentDup.id, originalId: currentDup.originalId }
                : prevDup;
            });

            newTabs[tabIndex] = {
              ...oldState,
              id: restoredId,
              originalId: oldState.originalId || tabId,
              duplicates: restoredDuplicates,
              processed: oldState.processed,
              gone: false,
              action: oldState.action,
            };
            if (restoredIndex === -1 || originalIndex < restoredIndex)
              restoredIndex = originalIndex;
          }
        });
      } else if ('tabId' in lastAction) {
        const tabIndex = newTabs.findIndex(
          (t) => t.id === lastAction.tabId || t.originalId === lastAction.tabId,
        );
        if (tabIndex !== -1) {
          const currentTab = newTabs[tabIndex];
          const hasNewId =
            currentTab.id !== lastAction.tabId && currentTab.originalId === lastAction.tabId;
          const restoredId = hasNewId ? currentTab.id : lastAction.previousState.id;

          const restoredDuplicates = lastAction.previousState.duplicates?.map((prevDup) => {
            const currentDup = currentTab.duplicates?.find(
              (d) => d.originalId === prevDup.id || d.id === prevDup.id,
            );
            return currentDup
              ? { ...prevDup, id: currentDup.id, originalId: currentDup.originalId }
              : prevDup;
          });

          newTabs[tabIndex] = {
            ...lastAction.previousState,
            id: restoredId,
            originalId: lastAction.previousState.originalId || lastAction.tabId,
            duplicates: restoredDuplicates,
            processed: lastAction.previousState.processed,
            gone: false,
            action: lastAction.previousState.action,
          };
          restoredIndex = tabIndex;
        }
      }

      return {
        ...state,
        tabs: newTabs,
        undoStack: stack,
        currentIndex: restoredIndex !== -1 ? restoredIndex : state.currentIndex,
        mode: Mode.TRIAGING, // Always go back to triaging when undoing
      };
    }
    case 'GO_BACK': {
      let nextIndex = state.currentIndex;
      for (let i = state.currentIndex - 1; i >= 0; i--) {
        if (!state.tabs[i].gone) {
          nextIndex = i;
          break;
        }
      }
      return { ...state, currentIndex: nextIndex };
    }
    case 'UPDATE_TAB_ID': {
      const { oldId, newId } = action.payload;
      const newTabs = state.tabs.map((t) => {
        if (t.id === oldId || t.originalId === oldId) {
          return { ...t, id: newId, originalId: t.originalId || oldId };
        }
        if (t.duplicates) {
          const dupIndex = t.duplicates.findIndex((d) => d.id === oldId || d.originalId === oldId);
          if (dupIndex !== -1) {
            const newDups = [...t.duplicates];
            newDups[dupIndex] = {
              ...newDups[dupIndex],
              id: newId,
              originalId: newDups[dupIndex].originalId || oldId,
            };
            return { ...t, duplicates: newDups };
          }
        }
        return t;
      });
      return { ...state, tabs: newTabs };
    }
    case 'TAB_GONE': {
      const newTabs = [...state.tabs];
      let removedWasCurrent = false;

      for (let i = 0; i < newTabs.length; i++) {
        const tab = newTabs[i];

        if (tab.id === action.payload) {
          if (i === state.currentIndex) {
            removedWasCurrent = true;
          }
          const activeDupIndex = tab.duplicates?.findIndex((d) => !d.gone) ?? -1;
          if (activeDupIndex !== -1 && tab.duplicates) {
            const newPrimary = { ...tab.duplicates[activeDupIndex] };
            const newDups = [...tab.duplicates];
            newDups[activeDupIndex] = { ...tab, gone: true };
            newPrimary.duplicates = newDups;
            newTabs[i] = newPrimary;
            removedWasCurrent = false;
          } else {
            newTabs[i] = { ...tab, gone: true };
          }
          break;
        }

        if (tab.duplicates) {
          const dupIndex = tab.duplicates.findIndex((d) => d.id === action.payload);
          if (dupIndex !== -1) {
            const newDups = [...tab.duplicates];
            newDups[dupIndex] = { ...newDups[dupIndex], gone: true };
            newTabs[i] = { ...tab, duplicates: newDups };
            break;
          }
        }
      }

      let nextIndex = state.currentIndex;
      let newMode = state.mode;

      if (removedWasCurrent) {
        let foundNext = false;
        for (let i = state.currentIndex + 1; i < newTabs.length; i++) {
          if (!newTabs[i].processed && !newTabs[i].gone) {
            nextIndex = i;
            foundNext = true;
            break;
          }
        }
        if (!foundNext) {
          for (let i = 0; i <= state.currentIndex; i++) {
            if (!newTabs[i].processed && !newTabs[i].gone) {
              nextIndex = i;
              foundNext = true;
              break;
            }
          }
        }
        if (!foundNext) {
          newMode = Mode.COMPLETE;
        }
      }

      return { ...state, tabs: newTabs, currentIndex: nextIndex, mode: newMode };
    }
    case 'TAB_CREATED': {
      const mappedTab = createTriageTab(action.payload);
      if (
        !mappedTab.url ||
        mappedTab.url === 'chrome://newtab' ||
        mappedTab.url === 'about:blank'
      ) {
        return state;
      }
      const normUrl = normalizeUrl(mappedTab.url);
      const newTabs = [...state.tabs];

      let foundDup = false;
      for (let i = 0; i < newTabs.length; i++) {
        if (!newTabs[i].processed && !newTabs[i].gone && normalizeUrl(newTabs[i].url) === normUrl) {
          const updatedTab = { ...newTabs[i] };
          updatedTab.duplicates = [...(updatedTab.duplicates || []), mappedTab];
          newTabs[i] = updatedTab;
          foundDup = true;
          break;
        }
      }

      if (!foundDup) {
        const alreadyExists = newTabs.some(
          (t) => t.id === mappedTab.id || t.duplicates?.some((d) => d.id === mappedTab.id),
        );
        if (!alreadyExists) {
          newTabs.push(mappedTab);
        }
      }

      return { ...state, tabs: newTabs };
    }
    case 'TAB_UPDATED': {
      const rawTab = action.payload;
      const newTabs = [...state.tabs];

      for (let i = 0; i < newTabs.length; i++) {
        if (newTabs[i].id === rawTab.id) {
          newTabs[i] = {
            ...newTabs[i],
            title: rawTab.title || newTabs[i].title,
            url: rawTab.url || newTabs[i].url,
            favIconUrl: rawTab.favIconUrl || newTabs[i].favIconUrl,
            pinned: rawTab.pinned ?? newTabs[i].pinned,
            groupId: (rawTab.groupId as import('../types').GroupId) ?? newTabs[i].groupId,
            windowId: (rawTab.windowId as import('../types').WindowId) ?? newTabs[i].windowId,
          };
          break;
        }

        if (newTabs[i].duplicates) {
          const dupIndex = newTabs[i].duplicates!.findIndex((d) => d.id === rawTab.id);
          if (dupIndex !== -1) {
            const newDups = [...newTabs[i].duplicates!];
            newDups[dupIndex] = {
              ...newDups[dupIndex],
              title: rawTab.title || newDups[dupIndex].title,
              url: rawTab.url || newDups[dupIndex].url,
              favIconUrl: rawTab.favIconUrl || newDups[dupIndex].favIconUrl,
              pinned: rawTab.pinned ?? newDups[dupIndex].pinned,
              groupId: (rawTab.groupId as import('../types').GroupId) ?? newDups[dupIndex].groupId,
              windowId:
                (rawTab.windowId as import('../types').WindowId) ?? newDups[dupIndex].windowId,
            };
            newTabs[i] = { ...newTabs[i], duplicates: newDups };
            break;
          }
        }
      }

      return { ...state, tabs: newTabs };
    }
    case 'TAB_ATTACHED': {
      const { tabId, windowId } = action.payload;
      const newTabs = state.tabs.map((t) => {
        if (t.id === tabId) {
          return { ...t, windowId };
        }
        if (t.duplicates) {
          const dupIndex = t.duplicates.findIndex((d) => d.id === tabId);
          if (dupIndex !== -1) {
            const newDups = [...t.duplicates];
            newDups[dupIndex] = { ...newDups[dupIndex], windowId };
            return { ...t, duplicates: newDups };
          }
        }
        return t;
      });
      return { ...state, tabs: newTabs };
    }
    case 'ALL_TABS_MERGED': {
      const { windowId } = action.payload;
      const newTabs = state.tabs.map((t) => ({
        ...t,
        windowId,
        duplicates: t.duplicates ? t.duplicates.map((d) => ({ ...d, windowId })) : t.duplicates,
      }));
      return { ...state, tabs: newTabs };
    }
    case 'OPEN_PICKER':
      return { ...state, mode: Mode.PICKER, picker: { ...state.picker, type: action.payload } };
    case 'ADD_BOOKMARK_FOLDER': {
      // Optimistically insert new folder into flat list and tree using the exact same object reference
      const newFolder = action.payload; // { id, title, parentId }
      const newNode = {
        id: newFolder.id,
        title: newFolder.title,
        path: newFolder.title,
        children: [],
      };
      const newFlat = [newNode, ...state.bookmarkFolders];

      // Recursively insert into the tree under the matching parent.
      const insertIntoTree = (nodes: BookmarkFolder[]): BookmarkFolder[] =>
        nodes.map((n) => {
          if (n.id === newFolder.parentId) {
            return { ...n, children: [newNode, ...(n.children || [])] };
          }
          if (n.children?.length) {
            return { ...n, children: insertIntoTree(n.children) };
          }
          return n;
        });

      const newTree = newFolder.parentId
        ? insertIntoTree(state.bookmarkTree)
        : [newNode, ...state.bookmarkTree];

      return { ...state, bookmarkFolders: newFlat, bookmarkTree: newTree };
    }
    case 'ADD_TAB_GROUP': {
      return { ...state, tabGroups: [action.payload, ...state.tabGroups] };
    }
    case 'START_REORDER': {
      return { ...state, isReordering: true };
    }
    case 'REORDER_TABS': {
      const mode = action.payload;
      const reordered = applyTabProcessing(state.tabs, mode);
      const nextIndex = reordered.findIndex((t) => !t.processed && !t.gone);
      return {
        ...state,
        tabs: reordered,
        currentIndex: nextIndex === -1 ? state.currentIndex : nextIndex,
        isReordering: false,
      };
    }
    case 'SET_CURRENT_INDEX':
      return { ...state, currentIndex: action.payload };
    default:
      return state;
  }
}

const TriageContext = createContext<TriageContextValue | null>(null);

export function TriageProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(triageReducer, initialState);
  const { excludeSuspendedTabs, excludeGroupedTabs } = useTabProcessing();

  const filters = useMemo(
    () => ({ excludeSuspendedTabs, excludeGroupedTabs }),
    [excludeSuspendedTabs, excludeGroupedTabs],
  );

  // Compute upcomingTabs circularly using canonical isTabEligible
  const upcomingTabs = useMemo(() => {
    const upcoming: TriageTab[] = [];
    const seenIndices = new Set<number>();
    let count = 0;
    const limit = 2; // Triage card stack holds top card and next card

    // 1. Walk forward from currentIndex
    for (let i = state.currentIndex; i < state.tabs.length && count < limit; i++) {
      const tab = state.tabs[i];
      if (isTabEligible(tab, filters)) {
        upcoming.push(tab);
        seenIndices.add(i);
        count++;
      }
    }

    // 2. Wrap around from start if limit has not been met
    if (count < limit) {
      for (let i = 0; i < state.currentIndex && count < limit; i++) {
        if (seenIndices.has(i)) continue;
        const tab = state.tabs[i];
        if (isTabEligible(tab, filters)) {
          upcoming.push(tab);
          seenIndices.add(i);
          count++;
        }
      }
    }

    return upcoming;
  }, [state.tabs, state.currentIndex, filters]);

  const activeTab = upcomingTabs[0] || null;

  return (
    <TriageContext.Provider value={{ state, dispatch, activeTab, upcomingTabs }}>
      {children}
    </TriageContext.Provider>
  );
}

export function useTriage() {
  const ctx = useContext(TriageContext);
  if (!ctx) {
    throw new Error('useTriage must be used within a TriageProvider');
  }
  return ctx;
}

export function useActiveTriageTab(): TriageTab | null {
  const { activeTab } = useTriage();
  return activeTab;
}

export function useUpcomingTabs(
  limit = 2,
  customFilterFn: ((tab: TriageTab) => boolean) | null = null,
) {
  const { state, upcomingTabs } = useTriage();
  const { excludeSuspendedTabs, excludeGroupedTabs } = useTabProcessing();
  const filters = useMemo(
    () => ({ excludeSuspendedTabs, excludeGroupedTabs }),
    [excludeSuspendedTabs, excludeGroupedTabs],
  );

  if (customFilterFn) {
    const upcoming: TriageTab[] = [];
    const seenIndices = new Set<number>();
    let count = 0;

    for (let i = state.currentIndex; i < state.tabs.length && count < limit; i++) {
      const tab = state.tabs[i];
      if (isTabEligible(tab, filters) && customFilterFn(tab)) {
        upcoming.push(tab);
        seenIndices.add(i);
        count++;
      }
    }

    if (count < limit) {
      for (let i = 0; i < state.currentIndex && count < limit; i++) {
        if (seenIndices.has(i)) continue;
        const tab = state.tabs[i];
        if (isTabEligible(tab, filters) && customFilterFn(tab)) {
          upcoming.push(tab);
          seenIndices.add(i);
          count++;
        }
      }
    }

    return upcoming;
  }

  return upcomingTabs.slice(0, limit);
}

export function useHasYouTubeTabs() {
  const { state } = useTriage();
  return state.tabs.some((tab) => isTabEligible(tab) && tab.url?.includes('youtube.com/watch'));
}

export function useHasSuspendedTabs() {
  const { state } = useTriage();
  return state.tabs.some((tab) => isTabEligible(tab) && tab.isSuspended === true);
}

/**
 * Open tabs for tool cards: every tab that still exists in Chrome, whatever its
 * triage status, filtered by the user's exclude-grouped / exclude-suspended settings.
 * Triage-stack code must NOT use this — it keeps using upcomingTabs / isTabEligible.
 */
export function useOpenTabs(): TriageTab[] {
  const { state } = useTriage();
  const { excludeSuspendedTabs, excludeGroupedTabs } = useTabProcessing();
  return useMemo(
    () =>
      state.tabs.filter((tab) => isToolEligible(tab, { excludeSuspendedTabs, excludeGroupedTabs })),
    [state.tabs, excludeSuspendedTabs, excludeGroupedTabs],
  );
}
