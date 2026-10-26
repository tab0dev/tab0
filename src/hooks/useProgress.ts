import { useTriage } from '../store/TriageProvider';
import { useTabProcessing } from '../store/TabProcessingProvider';
import { isTabFilterMatch } from '../utils/tabEligibility';
import { TriageTab } from '../types';

export interface ProgressStats {
  totalTabs: number;
  processedTabs: number;
  progressPercent: number;
  progressRatio: number;
}

export function useProgress(
  customFilterFn: ((tab: TriageTab) => boolean) | null = null,
): ProgressStats {
  const { state } = useTriage();
  const tabProcessing = useTabProcessing();
  const filters = {
    excludeSuspendedTabs: tabProcessing?.excludeSuspendedTabs ?? false,
    excludeGroupedTabs: tabProcessing?.excludeGroupedTabs ?? false,
  };

  const effectiveFilter = (t: TriageTab) => {
    if (!isTabFilterMatch(t, filters)) return false;
    if (customFilterFn && !customFilterFn(t)) return false;
    return true;
  };

  const visibleTabs = state?.tabs?.filter(effectiveFilter);

  const totalTabs =
    visibleTabs?.reduce((acc: number, t: TriageTab) => {
      return acc + 1 + (t.duplicates?.length || 0);
    }, 0) || 0;

  const processedTabs =
    visibleTabs?.reduce((acc: number, t: TriageTab) => {
      if (t.processed || t.gone) {
        return acc + 1 + (t.duplicates?.length || 0);
      }
      return acc;
    }, 0) || 0;

  const progressPercent = totalTabs > 0 ? (processedTabs / totalTabs) * 100 : 0;
  const progressRatio = totalTabs > 0 ? processedTabs / totalTabs : 0;

  return {
    totalTabs,
    processedTabs,
    progressPercent,
    progressRatio,
  };
}
