import { TriageTab } from '../types';

export interface TabFilterOptions {
  excludeSuspendedTabs?: boolean;
  excludeGroupedTabs?: boolean;
}

/**
 * Returns true if a tab matches user filter options (e.g. not excluded as suspended or grouped).
 */
export function isTabFilterMatch(tab: TriageTab, filters?: TabFilterOptions | null): boolean {
  if (filters?.excludeSuspendedTabs && tab.isSuspended) return false;
  if (filters?.excludeGroupedTabs && tab.groupId !== -1) return false;
  return true;
}

/**
 * Single canonical predicate determining whether a tab is eligible for triage.
 * A tab is eligible if it is unprocessed, not gone, and satisfies current filter options.
 */
export function isTabEligible(
  tab: TriageTab | null | undefined,
  filters?: TabFilterOptions | null,
): boolean {
  if (!tab || tab.processed || tab.gone) return false;
  return isTabFilterMatch(tab, filters);
}

/**
 * Single canonical predicate determining whether a tab is eligible for downstream tool cards.
 * A tab is eligible for tools if it still exists in the browser (!tab.gone) and satisfies current filter options.
 * Note: unlike isTabEligible, tab.processed is NOT checked, so kept/triaged tabs remain available in tools.
 */
export function isToolEligible(
  tab: TriageTab | null | undefined,
  filters?: TabFilterOptions | null,
): boolean {
  if (!tab || tab.gone) return false;
  return isTabFilterMatch(tab, filters);
}
