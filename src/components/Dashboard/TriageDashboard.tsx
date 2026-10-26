import React, { useState, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import styles from './Dashboard.module.css';
import { useTriageActions } from '../../hooks/useTriageActions';
import Card from '../Card/Card';
import ToolCard from '../Card/ToolCard';
import BookmarkPickerPanel from './BookmarkPickerPanel';
import TabGroupPickerPanel from './TabGroupPickerPanel';
import BottomStatusBar from './BottomStatusBar';
import { AnimatePresence } from 'framer-motion';
import { useTriage, Mode } from '../../store/TriageProvider';
import { useTheme } from '../../store/ThemeProvider';
import EmptyCard from './EmptyCard';
import QuickStartTutorialModal from '../Modals/QuickStartTutorialModal';
import { useTutorial } from '../../hooks/useTutorial';
import DebuggingWarningModal from '../Modals/DebuggingWarningModal';
import { useTabProcessing } from '../../store/TabProcessingProvider';
import { useTimer } from '../../store/TimerProvider';
import { usePicker } from '../../store/PickerProvider';

// Static set of view keys that trigger a non-normal layout mode.
// Defined at module scope so it is not reallocated on every render.
// To add a new full-screen tool: add its activeView key string here.
// No CSS changes required (see Dashboard.module.css layout contract).
const CENTER_VIEW_KEYS = new Set([
  'settings', // App settings
  'listview', // Full tab list
  'bookmarks', // Bookmark manager
  'autotabgrouperworker', // Auto Tab Grouper settings
  'autocloserworker', // Auto Tab Closer settings
  'autotabgroup', // Tab Group Wizard
  'autosmush', // Auto Smusher
  'tabsorter', // Auto Sorter
  'watchlater', // YouTube Watch Later
  'autoclose', // Close Old Tabs
]);

export default function TriageDashboard() {
  const { state, dispatch, activeTab, upcomingTabs } = useTriage();
  const { reduceMotion } = useTheme();
  const { mode: tabProcessingMode } = useTabProcessing();
  const { pause, resume } = useTimer();
  const { activePicker, setActivePicker } = usePicker();
  const actions = useTriageActions();
  const [isDebuggerWarningDismissed, setIsDebuggerWarningDismissed] = useState<boolean>(
    () => sessionStorage.getItem('debuggerWarningDismissed') === 'true',
  );

  const isComplete = state.mode === Mode.COMPLETE || !activeTab;
  const {
    state: { isActive: isTutorialActive, isReturningUser },
    actions: { complete: completeTutorial },
  } = useTutorial();

  // dashboard-level activeView — lives here (not inside Card) so that
  // card remounts caused by filter changes don't reset the current view
  const [activeView, setActiveView] = useState<string>('default');

  // ── Layout Mode ──────────────────────────────────────────────────────────
  // layoutMode is pure derived state — no useState, no persistence.
  // It drives grid column/row spans, panel visibility, and CSS transitions
  // across all three modes: 'normal', 'centered', 'contentWithSidebar'.
  // ─────────────────────────────────────────────────────────────────────────
  let layoutMode = 'normal';
  if (CENTER_VIEW_KEYS.has(activeView)) {
    if (activeView === 'listview' && activePicker !== null) {
      layoutMode = 'contentWithSidebar';
    } else {
      layoutMode = 'centered';
    }
  } else if (activeView === 'default' && isComplete) {
    // EmptyCard is rendered in place of the card stack; use the centered layout.
    layoutMode = 'centered';
  }

  const handleNavigate = (view: string) => {
    const doUpdate = () => {
      setActiveView(view);
      if (view !== 'default') {
        pause();
      } else {
        dispatch({ type: 'START_REORDER' });
        dispatch({ type: 'REORDER_TABS', payload: tabProcessingMode });
        resume();
      }
    };

    if (
      !reduceMotion &&
      (
        document as Document & {
          startViewTransition?: (cb: () => void) => { finished: Promise<void> };
        }
      ).startViewTransition
    ) {
      document.documentElement.classList.add('is-routing');
      const transition = (
        document as Document & {
          startViewTransition: (cb: () => void) => { finished: Promise<void> };
        }
      ).startViewTransition(() => {
        flushSync(doUpdate);
      });
      transition.finished.finally(() => {
        document.documentElement.classList.remove('is-routing');
      });
    } else {
      doUpdate();
    }
  };

  // Sync activeView to a body data attribute so useKeyboard can detect
  // when a panel view is open and suppress triage hotkeys.
  useEffect(() => {
    if (activeView !== 'default') {
      document.body.setAttribute('data-active-view', activeView);
    } else {
      document.body.removeAttribute('data-active-view');
    }
    return () => document.body.removeAttribute('data-active-view');
  }, [activeView]);

  // reset view to 'default' only when the active tab is actually triaged/changed
  // — but not while the list view is open (it handles batch operations)
  const prevActiveTabIdRef = useRef<number | null>(activeTab?.id ?? null);
  useEffect(() => {
    const currentId = activeTab?.id ?? null;
    if (currentId !== prevActiveTabIdRef.current) {
      prevActiveTabIdRef.current = currentId;
      if (activeView !== 'listview') {
        setActiveView('default');
      }
    }
  }, [activeTab?.id, activeView]);

  const handleDismissDebuggerWarning = () => {
    setIsDebuggerWarningDismissed(true);
    sessionStorage.setItem('debuggerWarningDismissed', 'true');
  };

  return (
    <div className={styles.dashboard} data-layout-mode={layoutMode}>
      {isTutorialActive && (
        <QuickStartTutorialModal
          onComplete={completeTutorial}
          isReturningUser={isReturningUser}
          onNavigate={handleNavigate}
        />
      )}

      {!isTutorialActive &&
        !isDebuggerWarningDismissed &&
        localStorage.getItem('suppressDebuggerWarning') !== 'true' && (
          <DebuggingWarningModal onDismiss={handleDismissDebuggerWarning} />
        )}
      <div className={styles.main}>
        <div className={styles.cardStack}>
          <AnimatePresence mode="popLayout">
            {activeView !== 'default' ? (
              <ToolCard activeView={activeView} onNavigate={handleNavigate} />
            ) : isComplete ? (
              <EmptyCard onNavigate={handleNavigate} onUndo={actions.undo} />
            ) : (
              upcomingTabs.map((tab, index) => (
                <Card
                  key={tab.originalId || tab.id}
                  tab={tab}
                  isTop={index === 0}
                  index={index}
                  actions={actions}
                  activeView={activeView}
                  onNavigate={handleNavigate}
                />
              ))
            )}
          </AnimatePresence>
        </div>
      </div>
      <div className={`${styles.bookmarks} ${styles.panel}`}>
        <BookmarkPickerPanel
          isActive={activePicker === 'bookmark'}
          onDeactivate={() => setActivePicker(null)}
          onBookmarkCleaner={() => {
            setActivePicker(null);
            handleNavigate('bookmarks');
          }}
        />
      </div>
      <div className={`${styles.tabGroups} ${styles.panel}`}>
        <TabGroupPickerPanel
          isActive={activePicker === 'group'}
          onDeactivate={() => setActivePicker(null)}
          onAutoGroup={() => {
            setActivePicker(null);
            handleNavigate('autotabgroup');
          }}
          onAutoGrouper={() => {
            setActivePicker(null);
            handleNavigate('autotabgrouperworker');
          }}
        />
      </div>
      {/*
       * CenterView animation: the bar is always mounted (preserving its state).
       * It is visually hoisted into the View Transition layer so it slides out
       * smoothly in sync with the expanding CenterView card.
       */}
      <div className={styles.hotkeys}>
        <BottomStatusBar actions={actions} />
      </div>
    </div>
  );
}
