import React from 'react';
import { motion } from 'framer-motion';
import styles from './Card.module.css';
import { Clock, HourglassHighIcon, Browsers, ArrowLeft } from '@phosphor-icons/react';
import { formatTime } from '../../utils/formatters';
import { useTimer } from '../../store/TimerProvider';
import { useProgress } from '../../hooks/useProgress';

// Tool components
import SettingsCard from '../Tools/Settings/SettingsCard';
import MusicDevTrackerCard from '../Tools/MusicDev/MusicDevTrackerCard';
import CloseOldTabsCard from '../Tools/CloseOldTabs/CloseOldTabsCard';
import AutoTabCloserPanel from '../Tools/AutoTabCloser/AutoTabCloserPanel';
import ManualTabGroupWizard from '../Tools/TabGroupWizard/ManualTabGroupWizard';
import AutoTabGrouperPanel from '../Tools/AutoTabGrouper/AutoTabGrouperPanel';
import AutoSmusherPanel from '../Tools/AutoSmusher/AutoSmusherPanel';
import AutoSorterPanel from '../Tools/AutoSorter/AutoSorterPanel';
import WatchLaterCard from '../Tools/WatchLater/WatchLaterCard';
import ListView from '../Tools/ListView/ListView';
import BookmarkManagerCard from '../Tools/BookmarkManager/BookmarkManagerCard';

export interface ToolCardProps {
  activeView: string;
  onNavigate: (view: string) => void;
}

export default function ToolCard({ activeView, onNavigate }: ToolCardProps) {
  const { elapsed } = useTimer();
  const { progressPercent, totalTabs, processedTabs } = useProgress();

  const renderTool = () => {
    switch (activeView) {
      case 'settings':
        return <SettingsCard handleNavigate={onNavigate} />;
      case 'autoclose':
        return <CloseOldTabsCard onClose={() => onNavigate('default')} />;
      case 'musicdev':
        return <MusicDevTrackerCard onClose={() => onNavigate('default')} />;
      case 'autocloserworker':
        return <AutoTabCloserPanel onClose={() => onNavigate('default')} />;
      case 'autotabgroup':
        return <ManualTabGroupWizard onClose={() => onNavigate('default')} />;
      case 'autotabgrouperworker':
        return <AutoTabGrouperPanel onClose={() => onNavigate('default')} />;
      case 'tabsorter':
        return <AutoSorterPanel onClose={() => onNavigate('default')} />;
      case 'listview':
        return <ListView onClose={() => onNavigate('default')} />;
      case 'bookmarks':
        return <BookmarkManagerCard />;
      case 'watchlater':
        return <WatchLaterCard onClose={() => onNavigate('default')} />;
      case 'autosmush':
        return <AutoSmusherPanel onClose={() => onNavigate('default')} />;
      default:
        return null;
    }
  };

  return (
    <motion.div
      key={`tool-${activeView}`}
      className={styles.card}
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.2 }}
      style={{ zIndex: 100 }}
    >
      {renderTool()}

      <div className={styles.timerBarContainer}>
        <div className={styles.timerBarFill} style={{ width: `${progressPercent}%` }} />
        <div className={styles.timerContent}>
          <div className={styles.timerLeft}>
            <div className={`${styles.timerGroup} ${styles.hideOnSuperMobile}`}>
              <Clock size={14} weight="duotone" />
              <span className={`${styles.timerText} ${styles.hideOnMobile}`}>
                {formatTime(elapsed)}
              </span>
              <span className={`${styles.timerText} ${styles.showOnMobile}`}>
                {elapsed >= 60 ? `${Math.floor(elapsed / 60)}m` : '<1m'}
              </span>
            </div>
            <div className={`${styles.timerGroup} ${styles.hideOnMobile}`}>
              <HourglassHighIcon size={14} weight="duotone" />
              <span className={styles.progressText}>{Math.round(progressPercent)}%</span>
            </div>
            <div className={`${styles.timerGroup} ${styles.hideOnSuperMobile}`}>
              <Browsers size={14} weight="duotone" />
              <span className={`${styles.progressText} ${styles.hideOnMobile}`}>
                {totalTabs - processedTabs} tabs left
              </span>
              <span className={`${styles.progressText} ${styles.showOnMobile}`}>
                {totalTabs - processedTabs} tabs
              </span>
            </div>
          </div>
          <div className={styles.timerRight}>
            <button
              className={styles.backButton}
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('default');
              }}
            >
              <ArrowLeft size={16} weight="duotone" />
              <span className={styles.settingsText}>back</span>
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
