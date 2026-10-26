import React, { useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { useTriage } from '../../store/TriageProvider';
import { useTimer } from '../../store/TimerProvider';
import { formatTime } from '../../utils/formatters';
import { useAutoWorkerStatus } from '../../hooks/useAutoWorkerStatus';
import { useWindowInfo } from '../../hooks/useHasMultipleWindows';
import { useHasDuplicateTabs } from '../../hooks/useAutoSmusher';
import { useBookmarkData } from '../Tools/BookmarkManager/useBookmarkData';
import { flattenTree } from '../../utils/bookmarkUtils';
import {
  Clock,
  Lightning,
  Gear,
  Browsers,
  MagicWandIcon,
  ListNumbers,
  YoutubeLogo,
  Bomb,
  Broom,
  NetworkSlash,
  ChartPieSlice,
  SubtractSquare,
} from '@phosphor-icons/react';
import { QuickActionRow } from '../Modals/QuickStartTutorialModal';
import { mergeAllWindows, smushDuplicates } from '../../utils/chromeUtils';
import { useMonitor } from '../../hooks/useMonitor';
import { MERGE_QUIPS, SMUSHER_QUIPS, pickQuip } from '../../constants/quips';
import styles from './EmptyCard.module.css';

export interface EmptyCardProps {
  onNavigate?: (view: string) => void;
  onUndo?: () => void;
}

export default function EmptyCard({ onNavigate, onUndo }: EmptyCardProps) {
  const { state, dispatch } = useTriage();
  const { elapsed, pause } = useTimer();
  const { postStatus } = useMonitor();
  const { isAutoGrouperEnabled, isAutoCloseEnabled, isAutoSmusherEnabled, isAutoSorterEnabled } =
    useAutoWorkerStatus();
  const { hasMultipleWindows, windowCount } = useWindowInfo();
  const { hasDuplicateTabs, duplicateTabCount } = useHasDuplicateTabs();

  useEffect(() => {
    pause();
  }, [pause]);

  // ─── Triage Counts & Stats ───────────────────────────────────────────
  const counts: Record<string, number> = { keep: 0, close: 0, bookmark: 0, group: 0 };
  state.tabs.forEach((tab) => {
    if (tab.action && counts[tab.action] !== undefined) {
      const tabWeight = 1 + (tab.duplicates?.length || 0);
      counts[tab.action] += tabWeight;
    }
  });

  const totalProcessed = counts.keep + counts.close + counts.bookmark + counts.group;

  // Open tabs remaining (unprocessed or kept)
  const openTabs = useMemo(() => {
    return state.tabs.filter((t) => !t.gone && t.action !== 'close');
  }, [state.tabs]);

  const openTabsCount = useMemo(() => {
    return openTabs.reduce((acc, t) => acc + 1 + (t.duplicates?.length || 0), 0);
  }, [openTabs]);

  // Derived counts for quick action rows
  const ungroupedTabsCount = useMemo(() => {
    return openTabs.filter((t) => !t.pinned && (!t.groupId || t.groupId === -1)).length;
  }, [openTabs]);

  const youtubeTabsCount = useMemo(() => {
    return openTabs.filter((t) => t.url?.includes('youtube.com/watch')).length;
  }, [openTabs]);

  const quickActionsCount =
    2 +
    (hasMultipleWindows ? 1 : 0) +
    (hasDuplicateTabs ? 1 : 0) +
    (youtubeTabsCount > 0 ? 1 : 0) +
    1;

  const oldTabsCount = useMemo(() => {
    const now = Date.now();
    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    return openTabs.filter(
      (t) =>
        !t.pinned &&
        typeof t.lastAccessed === 'number' &&
        now - t.lastAccessed >= TWENTY_FOUR_HOURS,
    ).length;
  }, [openTabs]);

  const { fullTree } = useBookmarkData();
  const unopenedBookmarksCount = useMemo(() => {
    if (!fullTree) return 0;
    const leaves = (flattenTree(fullTree) as import('../../types').BookmarkNode[]).filter(
      (n: import('../../types').BookmarkNode) => !n.isFolder && n.url && !n.dateLastUsed,
    );
    return leaves.length;
  }, [fullTree]);

  // ─── Donut Chart Math ────────────────────────────────────────────────
  const pieData = [
    { id: 'keep', value: counts.keep, color: 'var(--green)', label: 'Kept' },
    { id: 'close', value: counts.close, color: 'var(--red)', label: 'Closed' },
    { id: 'bookmark', value: counts.bookmark, color: 'var(--orange)', label: 'Saved' },
    { id: 'group', value: counts.group, color: 'var(--purple)', label: 'Grouped' },
  ].filter((d) => d.value > 0);

  const displayTotal = totalProcessed > 0 ? totalProcessed : openTabsCount;
  const keptPercent = totalProcessed > 0 ? Math.round((counts.keep / totalProcessed) * 100) : 100;
  const timePerTab = totalProcessed > 0 ? (elapsed / totalProcessed).toFixed(1) : '0.0';

  const size = 140;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  let currentOffset = 0;

  const handleAction = async (view: string) => {
    if (view === 'mergewindows') {
      await mergeAllWindows();
      try {
        if (typeof chrome !== 'undefined' && chrome.windows) {
          const currentWindow = await chrome.windows.getCurrent();
          if (currentWindow?.id) {
            dispatch({
              type: 'ALL_TABS_MERGED',
              payload: { windowId: currentWindow.id as import('../../types').WindowId },
            });
          }
        }
      } catch {
        // Fallback handled gracefully
      }
      postStatus(`MERGED TABS INTO ONE WINDOW\n${pickQuip(MERGE_QUIPS.merge)}`, {
        level: 'success',
        ttlMs: 2500,
      });
      return;
    }
    if (view === 'smushduplicates') {
      await smushDuplicates();
      postStatus(`SMUSHED DUPLICATES\n${pickQuip(SMUSHER_QUIPS.smush)}`, {
        level: 'success',
        ttlMs: 2500,
      });
      return;
    }
    onNavigate?.(view);
  };

  return (
    <motion.div
      key="empty"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2 }}
      className={styles.emptyCardContainer}
    >
      <div className={styles.cardsRows}>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardTitle}>
              <ChartPieSlice size={16} weight="duotone" />
              Summary
            </span>
          </div>
          <div className={styles.summaryRow}>
            <div className={styles.pieWrapper} style={{ width: size, height: size }}>
              <svg width={size} height={size} className={styles.pieSvg}>
                {/* Background circle */}
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke="var(--border)"
                  strokeWidth={strokeWidth}
                  opacity={0.3}
                />
                {/* Data circles */}
                {pieData.length > 0 ? (
                  pieData.map((slice) => {
                    const slicePercent = slice.value / (totalProcessed || 1);
                    const dashFill = slicePercent * circumference;
                    const gap = pieData.length > 1 ? 3 : 0;
                    const adjustedDashFill = Math.max(0, dashFill - gap);

                    const strokeDasharray = `${adjustedDashFill} ${circumference}`;
                    const strokeDashoffset = -currentOffset * circumference;
                    currentOffset += slicePercent;

                    return (
                      <motion.circle
                        key={slice.id}
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="none"
                        stroke={slice.color}
                        strokeWidth={strokeWidth}
                        strokeDasharray={strokeDasharray}
                        strokeDashoffset={strokeDashoffset}
                        strokeLinecap="butt"
                        transform={`rotate(-90 ${size / 2} ${size / 2})`}
                        initial={{ strokeDasharray: `0 ${circumference}` }}
                        animate={{ strokeDasharray }}
                        transition={{ duration: 0.8, ease: 'easeOut', delay: 0.1 }}
                        className={styles.pieSlice}
                      />
                    );
                  })
                ) : (
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke="var(--green)"
                    strokeWidth={strokeWidth}
                  />
                )}
              </svg>
              <div className={styles.pieCenter}>
                <span className={styles.totalNumber}>{displayTotal}</span>
                <span className={styles.totalLabel}>Tabs</span>
              </div>
            </div>

            <div className={styles.statsList}>
              {(pieData.length > 0
                ? pieData
                : [{ id: 'keep', value: 0, color: 'var(--green)', label: 'Kept' }]
              ).map((slice) => (
                <React.Fragment key={slice.id}>
                  <div className={styles.statItem}>
                    <div className={styles.statLabelContainer}>
                      <div className={styles.legendDot} style={{ backgroundColor: slice.color }} />
                      <span className={styles.statLabel}>{slice.label}</span>
                    </div>
                    <span className={styles.statValue}>
                      {pieData.length > 0
                        ? Math.round((slice.value / (totalProcessed || 1)) * 100)
                        : keptPercent}
                      %
                    </span>
                  </div>
                  <div className={styles.statDivider} />
                </React.Fragment>
              ))}

              <div className={styles.statItem}>
                <div className={styles.statLabelContainer}>
                  <Clock size={14} weight="bold" color="var(--text-secondary)" />
                  <span className={styles.statLabel}>Total Time</span>
                </div>
                <span className={styles.statValue}>{formatTime(elapsed)}</span>
              </div>

              <div className={styles.statDivider} />

              <div className={styles.statItem}>
                <div className={styles.statLabelContainer}>
                  <Lightning size={14} weight="bold" color="var(--text-secondary)" />
                  <span className={styles.statLabel}>Time Per Tab</span>
                </div>
                <span className={styles.statValue}>{timePerTab}s</span>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardTitle}>
              <Lightning size={16} weight="duotone" />
              Quick Actions
            </span>
          </div>

          <div
            className={`${styles.quickActionsGrid} ${styles[`quickActionsGrid${quickActionsCount}`] || ''}`}
            data-count={quickActionsCount}
          >
            <QuickActionRow
              className={styles.quickCell}
              icon={MagicWandIcon}
              colorClass="tileWand"
              title="Group tabs"
              description={<>{ungroupedTabsCount} tabs to organize</>}
              autoTitle="Auto group tabs"
              baseAction="autotabgroup"
              // autoAction="autotabgrouperworker"
              handleAction={handleAction}
            />
            <QuickActionRow
              className={styles.quickCell}
              icon={Bomb}
              colorClass="tileBomb"
              title="Close old tabs"
              description={
                <>
                  {oldTabsCount} tabs {'>'} 24h
                </>
              }
              autoTitle="Auto close old tabs"
              baseAction="autoclose"
              // autoAction="autocloserworker"
              handleAction={handleAction}
            />
            {hasMultipleWindows && (
              <QuickActionRow
                className={styles.quickCell}
                icon={SubtractSquare}
                colorClass="tileMerge"
                title="Merge all tabs into one window"
                description={
                  <>
                    {openTabsCount} {openTabsCount === 1 ? 'tab' : 'tabs'} across {windowCount}{' '}
                    {windowCount === 1 ? 'window' : 'windows'}
                  </>
                }
                baseAction="mergewindows"
                handleAction={handleAction}
              />
            )}
            {hasDuplicateTabs && (
              <QuickActionRow
                className={styles.quickCell}
                icon={NetworkSlash}
                colorClass="tileNetwork"
                title="Smush duplicate tabs"
                description={
                  <>
                    {duplicateTabCount} duplicate {duplicateTabCount === 1 ? 'tab' : 'tabs'}
                  </>
                }
                baseAction="smushduplicates"
                handleAction={handleAction}
              />
            )}
            {youtubeTabsCount > 0 && (
              <QuickActionRow
                className={styles.quickCell}
                icon={YoutubeLogo}
                colorClass="tileYoutube"
                title="Save YouTube Videos to Watch Later"
                description={<>{youtubeTabsCount} videos</>}
                baseAction="watchlater"
                handleAction={handleAction}
                infoTooltip="Automatically saves your open YouTube tabs to your native YouTube Watch Later playlist by simulating clicks, then closes each tab on success."
              />
            )}
            <QuickActionRow
              className={styles.quickCell}
              icon={Broom}
              colorClass="tileNetwork"
              title="Clean bookmarks"
              description={<>{unopenedBookmarksCount} unused bookmarks</>}
              baseAction="bookmarks"
              handleAction={handleAction}
            />
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardTitle}>
              <Gear size={16} weight="duotone" />
              Automated Workflows
            </span>
          </div>

          <div className={styles.workflowsGrid}>
            {[
              {
                icon: MagicWandIcon,
                colorClass: 'tileWand',
                title: 'Auto Grouper',
                description: 'Groups incoming tabs',
                view: 'autotabgrouperworker',
                enabled: isAutoGrouperEnabled,
              },
              {
                icon: ListNumbers,
                colorClass: 'tileSort',
                title: 'Auto Sorter',
                description: 'Sorts continuously',
                view: 'tabsorter',
                enabled: isAutoSorterEnabled,
              },
              {
                icon: Bomb,
                colorClass: 'tileBomb',
                title: 'Auto Closer',
                description: 'Closes stale tabs',
                view: 'autocloserworker',
                enabled: isAutoCloseEnabled,
              },
              {
                icon: NetworkSlash,
                colorClass: 'tileNetwork',
                title: 'Auto Smusher',
                description: 'Merges duplicates',
                view: 'autosmush',
                enabled: isAutoSmusherEnabled,
              },
            ].map((w) => (
              <QuickActionRow
                key={w.view}
                className={styles.quickCell}
                icon={w.icon}
                colorClass={w.colorClass}
                title={w.title}
                description={w.description}
                baseAction={w.view}
                handleAction={handleAction}
                trailing={
                  <button
                    type="button"
                    className={`${styles.statusPill} ${w.enabled ? styles.activeStatusPill : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAction(w.view);
                    }}
                  >
                    {w.enabled ? '● On' : '• Off'}
                  </button>
                }
              />
            ))}
          </div>
        </div>
      </div>

      {/* ─── Bottom Footer ────────────────────────────────────────────── */}
      <div className={styles.footer}>
        <div className={styles.footerButtons}>
          <button type="button" className={styles.footerBtn} onClick={onUndo}>
            <kbd className={styles.kbd}>Z</kbd>
            <span>Undo last action</span>
          </button>

          <button
            type="button"
            className={styles.footerBtn}
            onClick={() => onNavigate?.('listview')}
          >
            <Browsers size={15} weight="regular" />
            <span>Remaining tabs ({openTabsCount})</span>
          </button>
          <button
            type="button"
            className={styles.footerBtn}
            onClick={() => onNavigate?.('settings')}
          >
            <Gear size={15} weight="regular" />
            <span>Settings</span>
          </button>
        </div>
      </div>
    </motion.div>
  );
}
