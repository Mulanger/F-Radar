'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { readView, writeView } from '@/lib/navigation/view-state';

/**
 * What this person has read in the feed (docs/plans/handelseflode-granskning.md, Fas 2–3). A notice is
 * read when its event page was opened at that version – never because the list was visited. Live: the
 * API stores it per person and event version, so the phone and the computer agree; the local copy only
 * covers the moment before the next refresh. Demo: kept for the browser tab's session.
 */
export interface ReadTarget {
  /** The event behind the row (a feed row id for a row without one). */
  eventId?: string | null;
  eventVersion?: number | null;
  /** The server says this person has not opened the notice. */
  unread?: boolean;
}

export interface FeedReads {
  /** The row's notice has not been opened (at its version or later). */
  isUnread: (row: ReadTarget) => boolean;
  /** Open a notice: version `version` of `eventId` is read on every device; a later version stays unread. */
  markRead: (eventId: string, version: number | null, opts?: { changeId?: string | null }) => void;
  /** The newest version read locally since the page was loaded. */
  readVersion: (eventId: string) => number | null;
}

export const FeedReadsContext = createContext<FeedReads | null>(null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useReadsState(mode: 'demo' | 'live', storageKey: string | null, refresh?: () => void): FeedReads {
  const [local, setLocal] = useState<Record<string, number>>({});
  const loaded = useRef<string | null>(null);
  useEffect(() => {
    if (!storageKey || loaded.current === storageKey) return;
    loaded.current = storageKey;
    setLocal(readView<Record<string, number>>(storageKey, {}));
  }, [storageKey]);
  const isUnread = useCallback((row: ReadTarget) => {
    if (!row.unread) return false;
    const read = row.eventId ? local[row.eventId] : undefined;
    return read === undefined || (row.eventVersion ?? 0) > read;
  }, [local]);
  const markRead = useCallback((eventId: string, version: number | null, opts: { changeId?: string | null } = {}) => {
    const v = version ?? 0;
    setLocal((prev) => {
      if ((prev[eventId] ?? -1) >= v) return prev;
      const next = { ...prev, [eventId]: v };
      if (storageKey && mode === 'demo') writeView(storageKey, next);
      return next;
    });
    if (mode !== 'live') return;
    const request = UUID.test(eventId) && version
      ? fetch(`/api/app/events/${encodeURIComponent(eventId)}/read`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version }) })
      : opts.changeId
        ? fetch('/api/app/feed/reads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ changeId: opts.changeId }) })
        : null;
    void request?.then((r) => {
      if (!r.ok) throw new Error();
      refresh?.();
    }).catch(() => {
      // Not saved: it stays unread on the other devices and here after the next refresh.
    });
  }, [mode, refresh, storageKey]);
  const readVersion = useCallback((eventId: string) => local[eventId] ?? null, [local]);
  return useMemo(() => ({ isUnread, markRead, readVersion }), [isUnread, markRead, readVersion]);
}

export function FeedReadsProvider({ value, children }: { value: FeedReads; children: ReactNode }) {
  return <FeedReadsContext.Provider value={value}>{children}</FeedReadsContext.Provider>;
}

/** The person's reads; outside a provider (isolated views and tests) a local, unsaved copy. */
export function useFeedReads(): FeedReads {
  const shared = useContext(FeedReadsContext);
  const fallback = useReadsState('demo', null);
  return shared ?? fallback;
}
