import { useCallback, useState } from "react";

/**
 * Tracks a reload the user asked for. `useApi` with `reuseRecent` keeps
 * `loading` false while it refreshes, which is right for opening a page but
 * leaves a reload button without feedback.
 */
export function useManualRefresh(refetch: () => Promise<void>) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);
  return { refreshing, refresh };
}
