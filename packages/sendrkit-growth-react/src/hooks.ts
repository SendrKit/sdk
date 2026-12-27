import { useCallback, useEffect, useRef, useState } from 'react';
import type { AskAiTurn, GrowthResourceState } from './types.js';

export function useGrowthResource<T>(
  loader: () => Promise<T>,
  deps: ReadonlyArray<unknown> = [],
  options: { enabled?: boolean; initialData?: T | null } = {}
): GrowthResourceState<T> {
  const enabled = options.enabled !== false;
  const [data, setData] = useState<T | null>(options.initialData ?? null);
  const [loading, setLoading] = useState<boolean>(enabled && options.initialData === undefined);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    try {
      const next = await loaderRef.current();
      setData(next);
    } catch (err: any) {
      setError(err?.message || 'Unable to load growth data.');
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, ...deps]);

  return { data, loading, error, refresh };
}

export function useLocalGrowthBootstrap<T = any>(
  fetcher: (locationId: string) => Promise<T>,
  locationId: string | null | undefined
): GrowthResourceState<T> {
  return useGrowthResource(
    () => fetcher(String(locationId || '')),
    [locationId],
    { enabled: Boolean(locationId) }
  );
}

export function useAeoVisibility<T = any>(
  fetcher: (locationId: string) => Promise<T>,
  locationId: string | null | undefined
): GrowthResourceState<T> {
  return useGrowthResource(
    () => fetcher(String(locationId || '')),
    [locationId],
    { enabled: Boolean(locationId) }
  );
}

export function useGeoGridScan<T = any>(
  fetcher: (locationId: string) => Promise<T>,
  locationId: string | null | undefined
): GrowthResourceState<T> {
  return useGrowthResource(
    () => fetcher(String(locationId || '')),
    [locationId],
    { enabled: Boolean(locationId) }
  );
}

export function usePlaybooksAndApprovals<T = any>(
  fetcher: (locationId: string) => Promise<T>,
  locationId: string | null | undefined
): GrowthResourceState<T> {
  return useGrowthResource(
    () => fetcher(String(locationId || '')),
    [locationId],
    { enabled: Boolean(locationId) }
  );
}

export function useWorkDoneHeatmap<T = any>(
  fetcher: (locationId: string) => Promise<T>,
  locationId: string | null | undefined
): GrowthResourceState<T> {
  return useGrowthResource(
    () => fetcher(String(locationId || '')),
    [locationId],
    { enabled: Boolean(locationId) }
  );
}

export function useLoyaltyOverview<T = any>(
  fetcher: (locationId: string) => Promise<T>,
  locationId: string | null | undefined
): GrowthResourceState<T> {
  return useGrowthResource(
    () => fetcher(String(locationId || '')),
    [locationId],
    { enabled: Boolean(locationId) }
  );
}

export function usePresaleScan<T = any>(
  scanner: () => Promise<T>,
  deps: ReadonlyArray<unknown> = [],
  options: { enabled?: boolean } = {}
): GrowthResourceState<T> {
  return useGrowthResource(scanner, deps, { enabled: options.enabled !== false });
}

export function useSendrKitAskAi(params: {
  locationId: string;
  sendFn: (input: {
    locationId: string;
    message: string;
    confirmedActionId?: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  }) => Promise<{
    reply: string;
    requiresConfirmation?: boolean;
    pendingAction?: AskAiTurn['pendingAction'];
    cards?: AskAiTurn['cards'];
  }>;
}) {
  const [turns, setTurns] = useState<AskAiTurn[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turnsRef = useRef(turns);
  turnsRef.current = turns;

  const sendMessage = useCallback(
    async (message: string, confirmedActionId?: string) => {
      const clean = String(message || '').trim();
      if (!clean && !confirmedActionId) return;
      setSending(true);
      setError(null);
      const userTurn: AskAiTurn | null = clean
        ? {
            id: `u_${Date.now()}`,
            role: 'user',
            content: clean,
            createdAt: new Date().toISOString(),
          }
        : null;
      const nextHistory = [
        ...turnsRef.current.map((t) => ({ role: t.role, content: t.content })),
        ...(userTurn ? [{ role: 'user' as const, content: userTurn.content }] : []),
      ].slice(-12);
      if (userTurn) setTurns((prev) => [...prev, userTurn]);

      try {
        const res = await params.sendFn({
          locationId: params.locationId,
          message: clean || 'Confirm pending action',
          confirmedActionId,
          history: nextHistory,
        });
        setTurns((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: res.reply,
            requiresConfirmation: Boolean(res.requiresConfirmation),
            pendingAction: res.pendingAction || null,
            cards: res.cards || [],
            createdAt: new Date().toISOString(),
          },
        ]);
      } catch (err: any) {
        setError(err?.message || 'Unable to reach assistant.');
      } finally {
        setSending(false);
      }
    },
    [params]
  );

  const clearTurns = useCallback(() => {
    setTurns([]);
    setError(null);
  }, []);

  return { turns, sending, error, sendMessage, clearTurns };
}

/** @deprecated Use `useSendrKitAskAi` instead. */
export const useSeedlyAskAi = useSendrKitAskAi;
