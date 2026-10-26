import React from 'react';
import styles from './Card.module.css';
import ActionMenu from '../Shared/ActionMenu';
import {
  Bomb,
  Gear,
  ListNumbers,
  Lightning,
  MagicWandIcon,
  Magnet,
  YoutubeLogo,
  NetworkSlash,
  Broom,
  SubtractSquare,
} from '@phosphor-icons/react';

import { useAutoWorkerStatus } from '../../hooks/useAutoWorkerStatus';
import { useHasYouTubeTabs, useTriage } from '../../store/TriageProvider';
import { useHasMultipleWindows } from '../../hooks/useHasMultipleWindows';
import { useHasDuplicateTabs } from '../../hooks/useAutoSmusher';
import { useMonitor } from '../../hooks/useMonitor';
import { mergeAllWindows, smushDuplicates } from '../../utils/chromeUtils';
import { MERGE_QUIPS, SMUSHER_QUIPS, pickQuip } from '../../constants/quips';

export interface CardActionMenuProps {
  onNavigate: (view: string) => void;
  onCloseMenu: () => void;
}

export default function CardActionMenu({ onNavigate, onCloseMenu }: CardActionMenuProps) {
  const { dispatch } = useTriage();
  const { postStatus } = useMonitor();
  const { isAutoCloseEnabled, isAutoGrouperEnabled, isAutoSmusherEnabled, isAutoSorterEnabled } =
    useAutoWorkerStatus();
  const hasYouTubeTabs = useHasYouTubeTabs();
  const hasMultipleWindows = useHasMultipleWindows();
  const { hasDuplicateTabs } = useHasDuplicateTabs();

  const handleItemClick = (e: React.MouseEvent, view: string) => {
    e.stopPropagation();
    onCloseMenu();
    onNavigate(view);
  };

  const handleMergeWindows = async (e: React.MouseEvent) => {
    e.stopPropagation();
    onCloseMenu();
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
  };

  const handleSmushDuplicates = async (e: React.MouseEvent) => {
    e.stopPropagation();
    onCloseMenu();
    await smushDuplicates();
    postStatus(`SMUSHED DUPLICATES\n${pickQuip(SMUSHER_QUIPS.smush)}`, {
      level: 'success',
      ttlMs: 2500,
    });
  };

  const powerTools = [
    {
      icon: Magnet,
      label: isAutoGrouperEnabled ? 'Auto grouper' : 'Set-up auto grouper',
      className: `${styles.menuItem} ${styles.menuItemMagnet}`,
      iconClassName: isAutoGrouperEnabled ? styles.menuActiveIcon : '',
      onClick: (e: React.MouseEvent) => handleItemClick(e, 'autotabgrouperworker'),
    },
    {
      icon: Lightning,
      label: isAutoCloseEnabled ? 'Auto closer' : 'Set-up auto closer',
      className: `${styles.menuItem} ${styles.menuItemLightning}`,
      iconClassName: isAutoCloseEnabled ? styles.menuActiveIcon : '',
      onClick: (e: React.MouseEvent) => handleItemClick(e, 'autocloserworker'),
    },
    {
      icon: NetworkSlash,
      label: isAutoSmusherEnabled ? 'Auto smusher' : 'Set-up auto smusher',
      className: `${styles.menuItem} ${styles.menuItemSmush}`,
      iconClassName: isAutoSmusherEnabled ? styles.menuActiveIcon : '',
      onClick: (e: React.MouseEvent) => handleItemClick(e, 'autosmush'),
    },
    {
      icon: ListNumbers,
      label: isAutoSorterEnabled ? 'Auto sorter' : 'Set-up auto sorter',
      className: `${styles.menuItem} ${styles.menuItemSort}`,
      iconClassName: isAutoSorterEnabled ? styles.menuActiveIcon : '',
      onClick: (e: React.MouseEvent) => handleItemClick(e, 'tabsorter'),
    },
  ];

  const simpleMachines = [
    {
      icon: MagicWandIcon,
      label: 'Group tabs',
      className: `${styles.menuItem} ${styles.menuItemWand}`,
      onClick: (e: React.MouseEvent) => handleItemClick(e, 'autotabgroup'),
    },
    {
      icon: Bomb,
      label: 'Close old tabs',
      className: `${styles.menuItem} ${styles.menuItemBomb}`,
      onClick: (e: React.MouseEvent) => handleItemClick(e, 'autoclose'),
    },
    {
      icon: Broom,
      label: 'Clean bookmarks',
      className: `${styles.menuItem} ${styles.menuItemBomb}`,
      onClick: (e: React.MouseEvent) => handleItemClick(e, 'bookmarks'),
    },
    ...(hasYouTubeTabs
      ? [
          {
            icon: YoutubeLogo,
            label: 'Add to Watch Later',
            className: `${styles.menuItem} ${styles.menuItemYoutube}`,
            onClick: (e: React.MouseEvent) => handleItemClick(e, 'watchlater'),
          },
        ]
      : []),
  ];

  const oneClickTools = [
    ...(hasDuplicateTabs
      ? [
          {
            icon: NetworkSlash,
            label: 'Smush duplicates',
            className: `${styles.menuItem} ${styles.menuItemSmush}`,
            onClick: handleSmushDuplicates,
          },
        ]
      : []),
    ...(hasMultipleWindows
      ? [
          {
            icon: SubtractSquare,
            label: 'Merge windows',
            className: `${styles.menuItem} ${styles.menuItemMerge}`,
            onClick: handleMergeWindows,
          },
        ]
      : []),
  ];

  const settings = [
    {
      icon: Gear,
      label: 'Settings',
      className: styles.menuItem,
      onClick: (e: React.MouseEvent) => handleItemClick(e, 'settings'),
    },
  ];

  const sections = [
    { items: powerTools },
    { items: simpleMachines },
    ...(oneClickTools.length > 0 ? [{ items: oneClickTools }] : []),
    { items: settings },
  ];

  return <ActionMenu sections={sections} />;
}
