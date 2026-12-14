/**
 * useActiveDevices.js
 *
 * Single source of truth for the active device count.
 * Polls the backend-routed `attendee_locations` table for recent GPS pings.
 *
 * Returns: { activeDevices, loading, refetch }
 *   - activeDevices: number of unique devices with a GPS ping in the last 10 min
 *   - loading: true only on the very first fetch
 *   - refetch: call to manually refresh (e.g. on pull-to-refresh)
 */
import { useState, useEffect, useCallback } from 'react';
import { fetchBackend } from '../lib/backendFetch';

const ACTIVE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

export function useActiveDevices() {
  const [activeDevices, setActiveDevices] = useState(0);
  const [loading, setLoading] = useState(true);
  const fetchCount = useCallback(async () => {
    try {
      const tenMinAgo = new Date(Date.now() - ACTIVE_WINDOW_MS).toISOString();
      const response = await fetchBackend(
        `/api/postgrest/attendee_locations?select=device_id&updated_at=gte.${encodeURIComponent(tenMinAgo)}&event_id=eq.current`,
      );
      if (!response.ok) return;
      const data = await response.json();

      // Deduplicate by device_id (defensive — should already be unique per event_id)
      const unique = new Set((data || []).map(r => r.device_id));
      setActiveDevices(unique.size);
    } catch (err) {
      console.warn('[useActiveDevices] unexpected error:', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCount();
    const intervalId = setInterval(fetchCount, 10_000);
    return () => clearInterval(intervalId);
  }, [fetchCount]);

  return { activeDevices, loading, refetch: fetchCount };
}
