import { useAutoCloserStatus } from './useAutoCloser';
import { useAutoGrouperStatus } from './useAutoGrouper';
import { useAutoSmusherStatus } from './useAutoSmusher';
import { useAutoSorterStatus } from './useAutoSorter';

export interface AutoWorkerStatuses {
  isAutoGrouperEnabled: boolean;
  isAutoCloseEnabled: boolean;
  isAutoSmusherEnabled: boolean;
  isAutoSorterEnabled: boolean;
}

/**
 * Unified read-only hook that provides the active status of all background worker daemons.
 */
export function useAutoWorkerStatus(): AutoWorkerStatuses {
  const isAutoGrouperEnabled = useAutoGrouperStatus();
  const isAutoCloseEnabled = useAutoCloserStatus();
  const isAutoSmusherEnabled = useAutoSmusherStatus();
  const isAutoSorterEnabled = useAutoSorterStatus();

  return {
    isAutoGrouperEnabled,
    isAutoCloseEnabled,
    isAutoSmusherEnabled,
    isAutoSorterEnabled,
  };
}
