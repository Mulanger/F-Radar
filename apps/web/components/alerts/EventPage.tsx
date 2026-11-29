'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { EventPage, EventRevision, PropertySnapshot } from '@fastighetsradar/domain';
import { changeTime, noticeTimeLabel } from '@fastighetsradar/domain';
import { SEV } from '@/lib/design/tokens';
import { dashboardSection, propertyHref, sectionTarget } from '@/lib/navigation/dashboard';
import { useSavedView } from '@/lib/navigation/view-state';
import { useDashboard } from '@/lib/state/dashboard-state';
import { useFeedReads } from '@/lib/state/feed-reads';
import { DashboardBackLink, DashboardLink } from '../shell/DashboardLink';
import { PortfolioMap } from '../maps/PortfolioMap';
import { FeedAckAllButton, FeedAckButton, useFeedAcks, type FeedAckRow } from '../dashboard/FeedAck';
import styles from './EventPage.module.css';

/** Rows shown before "Visa alla": the list stays quick at 1000 properties. */
export const EVENT_LIST_MAX = 100;

const fold = (s: string) => s.toLocaleLowerCase('sv').normalize('NFD').replace(/[̀-ͯ]/g, '');
const PHASE_SV = { upcoming: 'Planerad', ongoing: 'Pågår', ended: 'Avslutad' } as const;

type Row = FeedAckRow & { propertyId: string; name: string; address: string; matched: boolean };
type Shown = {
  title: string; description: string | null; areaLabel: string | null; validFrom: string | null; validTo: string | null;
  outage: EventPage['event']['outage']; changes: EventPage['event']['changes']; recordedAt: string | null; sourceIssuedAt: string | null;
};

function phaseOf(page: EventPage): keyof typeof PHASE_SV | null {
  const e = page.event;
  if (!e.active) return 'ended';
  const state = e.outage?.state;
  if (state === 'upcoming') return 'upcoming';
  if (state === 'restored' || state === 'withdrawn') return 'ended';
  if (e.validFrom && Date.parse(e.validFrom) > Date.parse(page.generatedAt)) return 'upcoming';
  return 'ongoing';
}

/** The facts the notice gives about time: when it started, the planned window, the expected end, restoration. */
function factsOf(s: Shown, ref: string): Array<[string, string]> {
  const t = (iso: string | null) => (iso ? changeTime(iso, ref) : null);
  const out: Array<[string, string]> = [];
  const o = s.outage;
  if (o) {
    if (o.actualStart) out.push(['Började', t(o.actualStart)!]);
    if (o.plannedStart || o.plannedEnd) out.push(['Planerad tid', [t(o.plannedStart), t(o.plannedEnd)].filter(Boolean).join(' – ')]);
    if (o.estimatedRestore && o.state !== 'restored' && o.state !== 'withdrawn') out.push(['Beräknad sluttid', t(o.estimatedRestore)!]);
    if (o.state === 'restored' && !o.restoredInferred) out.push([o.noticeKind === 'boil_water' ? 'Upphörde' : 'Återställd', t(o.restoredAt ?? s.recordedAt)!]);
  } else {
    if (s.areaLabel) out.push(['Område', s.areaLabel]);
    const validity = [t(s.validFrom), t(s.validTo)].filter(Boolean).join(' – ');
    if (validity) out.push(['Gäller', validity]);
  }
  if (o && s.areaLabel) out.push(['Område', s.areaLabel]);
  return out;
}

function shownOf(page: EventPage): Shown {
  const e = page.event;
  return {
    title: e.title, description: e.description, areaLabel: e.areaLabel, validFrom: e.validFrom, validTo: e.validTo,
    outage: e.outage, changes: e.changes, recordedAt: e.recordedAt, sourceIssuedAt: e.sourceIssuedAt,
  };
}

/**
 * One event – what a feed card, a grouped SMS and the property page open (docs/plans/skalning.md, Fas 2
 * / S-09; docs/plans/handelseflode-granskning.md, Fas 1–3). The newest change comes first ("Ny beräknad
 * sluttid 16:30, tidigare 14:00"), then the affected properties (before the map on a phone), then the
 * earlier notices. Acknowledgement follows exactly the properties in view. A notice that arrives while
 * you read does not replace what you are reading: "Visa senaste beskedet" does.
 */
export function EventPageView({ page, reason, focus = null, via = null, demoNext = null }: {
  page: EventPage | null; reason?: string;
  /** The feed row that was clicked ("chg-123"): which notice the person opened. */
  focus?: string | null;
  /** Where the person came from: Översikt, Larm or a property. */
  via?: string | null;
  /** Demo only: where to ask for the event's next stored notice, to try an update that arrives while reading. */
  demoNext?: string | null;
}) {
  const ds = useDashboard();
  const acks = useFeedAcks();
  const reads = useFeedReads();
  const back = sectionTarget(ds.basePath, dashboardSection(via) ?? 'alerts');

  // What is on screen. A newer version of the same event waits behind "Visa senaste beskedet".
  const [shown, setShown] = useState(page);
  const [pending, setPending] = useState<EventPage | null>(null);
  if (page && shown && page !== shown && page !== pending) {
    const same = page.event.id === shown.event.id;
    if (!same || (page.event.version ?? 0) <= (shown.event.version ?? 0)) setShown(page);
    else setPending(page);
  } else if (page && !shown) setShown(page);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const showNewest = () => {
    if (!pending) return;
    setShown(pending);
    setPending(null);
    // Back to the top of the notice; the keyboard focus follows to the headline.
    titleRef.current?.focus({ preventScroll: true });
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* jsdom */ }
    }
  };

  // Reading: the version on screen, once per version – never the one waiting behind the button.
  const eventId = shown?.event.id ?? null;
  const shownVersion = shown?.event.version ?? null;
  const feedRow = useMemo(() => (focus ? [...(ds.portfolio?.activeAlarms ?? []), ...(ds.portfolio?.feed ?? [])].find((f) => f.id === focus) : undefined), [ds.portfolio, focus]);
  useEffect(() => {
    if (!eventId || typeof document === 'undefined' || document.visibilityState === 'hidden') return;
    reads.markRead(eventId, shownVersion, { changeId: feedRow?.unreadUpdateId ?? focus });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, shownVersion]);

  if (!shown) {
    return (
      <div className={styles.page}>
        <DashboardBackLink target={back} className={styles.back} compact />
        {feedRow && <h1 className={styles.title}>{feedRow.title}</h1>}
        <div className={styles.notice} role="alert">
          <p>{feedRow ? 'Beskedet kunde inte hämtas just nu.' : reason ?? 'Händelsen kunde inte visas.'}</p>
          <button type="button" className={styles.retry} onClick={() => ds.refresh()}>Försök igen</button>
        </div>
      </div>
    );
  }
  return <EventContent key={shown.event.id} page={shown} pending={pending} onShowNewest={showNewest} focus={focus} feedVersion={feedRow?.eventVersion ?? null}
    back={back} acks={acks} titleRef={titleRef} demoNext={demoNext} />;
}

function EventContent({ page, pending, onShowNewest, focus, feedVersion, back, acks, titleRef, demoNext }: {
  page: EventPage; pending: EventPage | null; onShowNewest: () => void; focus: string | null; feedVersion: number | null;
  back: ReturnType<typeof sectionTarget>; acks: ReturnType<typeof useFeedAcks>; titleRef: React.RefObject<HTMLHeadingElement | null>;
  demoNext: string | null;
}) {
  const ds = useDashboard();
  const e = page.event;
  const ref = page.generatedAt;
  const shown = shownOf(page);
  const phase = phaseOf(page);
  const sev = e.active ? SEV[e.severity] ?? SEV.unknown : SEV.unknown;
  const [delivering, setDelivering] = useState(false);

  const rows = useMemo<Row[]>(() => page.properties.map((p) => ({
    id: p.changeId ?? `none-${p.propertyId}`,
    title: `${e.title} · ${p.name}`,
    ackRequired: p.ackRequired && !!p.changeId,
    acknowledgedAt: p.acknowledgedAt,
    eventGroupKey: e.id,
    propertyId: p.propertyId,
    name: p.name,
    address: p.address,
    matched: p.matched,
  })), [page.properties, e.id, e.title]);
  // "Berörs nu" and "Tidigare berörda" (Fas 1): a warning can still be in force after its area moved away from a house.
  const now = rows.filter((r) => r.matched);
  const earlier = rows.filter((r) => !r.matched);
  const split = e.active && now.length > 0 && earlier.length > 0;

  const viewKey = `${ds.basePath}:event:${e.id}`;
  const [part, setPart] = useSavedView<'now' | 'earlier'>(`${viewKey}:part`, 'now');
  const [query, setQuery] = useSavedView(`${viewKey}:search`, '');
  const [all, setAll] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const search = useDeferredValue(query);
  const inPart = split ? (part === 'earlier' ? earlier : now) : rows;
  const matches = useMemo(() => {
    const words = fold(search).split(/\s+/).filter(Boolean);
    return words.length ? inPart.filter((r) => words.every((w) => fold(`${r.name} ${r.address}`).includes(w))) : inPart;
  }, [inPart, search]);
  const narrowed = search.trim() !== '' || split;
  const waiting = matches.filter((r) => r.ackRequired && !acks.ackedAt(r)).length;
  const needsAck = rows.some((r) => r.ackRequired);
  const allAcknowledged = needsAck && rows.every((r) => !r.ackRequired || acks.ackedAt(r));
  const shownRows = all ? matches : matches.slice(0, EVENT_LIST_MAX);

  // The map colours a pin by THIS event: affected now, or affected earlier (Fas 1).
  const mapList = useMemo(() => rows.flatMap((r) => {
    const s = ds.property(r.propertyId);
    if (!s) return [];
    const status: PropertySnapshot['property']['status'] = r.matched && e.active ? e.severity : 'normal';
    return [{ ...s, property: { ...s.property, status } }];
  }), [rows, ds, e.active, e.severity]);
  const legend = useMemo(() => {
    const affected = mapList.filter((s) => s.property.status !== 'normal').length;
    return [
      ...(affected ? [{ key: e.severity, label: 'Berörs nu', c: (SEV[e.severity] ?? SEV.unknown).c, n: affected }] : []),
      ...(mapList.length - affected ? [{ key: 'normal', label: e.active ? 'Tidigare berörd' : 'Berördes', c: SEV.normal.c, n: mapList.length - affected }] : []),
    ];
  }, [mapList, e.severity, e.active]);
  const wide = useWide();
  const [mapOpen, setMapOpen] = useState(false);
  const showMap = mapList.length > 0 && (wide || mapOpen);

  const notice = shown.recordedAt ? noticeTimeLabel({ sourceIssuedAt: shown.sourceIssuedAt, recordedAt: shown.recordedAt, outage: shown.outage }, e.sourceId, ref) : null;
  const facts = factsOf(shown, ref);
  const [change, ...moreChanges] = shown.changes;
  const opened = feedVersion ?? page.properties.find((p) => p.changeId === focus)?.changeVersion ?? null;
  const openedOlder = opened !== null && e.version !== null && opened < e.version;
  const earlierNotices = page.history.filter((h) => e.version === null || h.version < e.version);
  const newest = pending?.history[0] ?? null;

  return (
    <div className={`${styles.page} ${styles.detailPage}`}>
      <DashboardBackLink target={back} className={styles.back} compact />

      {pending && (
        <div className={styles.arrived} role="status">
          <span><strong>Nytt besked{newest ? ` ${changeTime(newest.sourceIssuedAt ?? newest.recordedAt, ref)}` : ''}</strong>{newest?.changes[0] ? `: ${newest.changes[0].text}` : ''}</span>
          <button type="button" onClick={onShowNewest}>Visa senaste beskedet</button>
        </div>
      )}

      <header className={styles.header}>
        <div className={styles.eyebrow}>
          <span className={styles.chip} style={{ background: sev.bg, color: sev.c }}>{e.active ? sev.label : 'Avslutad'}</span>
          <span>{e.sourceLabel}</span>
          {phase && e.active && <span>· {phase === 'upcoming' && !e.outage ? 'Kommande' : PHASE_SV[phase]}</span>}
          {e.origin === 'demo_fixture' && <span>· Demodata</span>}
        </div>
        <h1 className={styles.title} ref={titleRef} tabIndex={-1}>{shown.title}</h1>
        {change && (
          <p className={styles.change}>
            <strong>{change.label}</strong> · <span>{change.text}</span>
          </p>
        )}
        {moreChanges.length > 0 && <ul className={styles.moreChanges}>{moreChanges.map((c) => <li key={c.kind}>{c.text}</li>)}</ul>}
        <div className={styles.meta}>
          {notice && <span>{notice}</span>}
          {needsAck && <span>· {allAcknowledged ? 'Kvitterad' : 'Att kvittera'}</span>}
        </div>
      </header>

      {openedOlder && (
        <p className={styles.info}>Du öppnade ett tidigare besked. Här visas det senaste – det du öppnade finns under Tidigare besked.</p>
      )}

      <section className={styles.text} aria-label="Meddelande från källan">
        {facts.length > 0 && (
          <dl className={styles.facts}>
            {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        )}
        {shown.description && <p>{shown.description}</p>}
        {e.sourceUrl && <a href={e.sourceUrl} target="_blank" rel="noreferrer">Läs hos {e.sourceLabel}</a>}
        {demoNext && (
          <button type="button" className={styles.demoNext} disabled={delivering}
            onClick={() => {
              setDelivering(true);
              void fetch(demoNext, { method: 'POST' }).then(() => ds.refresh()).finally(() => setDelivering(false));
            }}>
            Demo: ta emot nästa besked
          </button>
        )}
      </section>

      <div className={mapList.length && (wide || mapOpen) ? styles.workspace : `${styles.workspace} ${styles.withoutMap}`}>
        <section className={styles.list} aria-label="Berörda fastigheter">
          <div className={styles.listHead}>
            <div className={styles.listTitle}>
              <h2>{split ? 'Berörda fastigheter' : e.active ? 'Berörs nu' : 'Berörda fastigheter'} <span>{rows.length}</span></h2>
              {needsAck && <FeedAckAllButton rows={matches} acks={acks} title={e.title} narrowed={narrowed} />}
            </div>
            {split && (
              <div className={styles.parts} role="group" aria-label="Visa">
                <button type="button" aria-pressed={part !== 'earlier'} onClick={() => { setPart('now'); setAll(false); }}>Berörs nu <span>{now.length}</span></button>
                <button type="button" aria-pressed={part === 'earlier'} onClick={() => { setPart('earlier'); setAll(false); }}>Tidigare berörda <span>{earlier.length}</span></button>
              </div>
            )}
            {allAcknowledged && <span className={styles.done} role="status">Alla kvitterade</span>}
            {!allAcknowledged && narrowed && waiting > 0 && (
              <span className={styles.scope}>{waiting} av {matches.length} {search.trim() ? (matches.length === 1 ? 'träff' : 'träffar') : 'fastigheter'} väntar på kvittering</span>
            )}
            {rows.length > 0 && (
              <input type="search" value={query} onChange={(ev) => {
                setQuery(ev.target.value);
                setAll(false);
                if (listRef.current) listRef.current.scrollTop = 0;
              }} placeholder="Sök fastighet eller adress" aria-label="Sök bland berörda fastigheter" />
            )}
            {mapList.length > 0 && !wide && (
              <button type="button" className={styles.mapToggle} aria-expanded={mapOpen} onClick={() => setMapOpen((o) => !o)}>
                {mapOpen ? 'Dölj kartan' : 'Visa på karta'}
              </button>
            )}
          </div>
          {shownRows.length > 0 ? (
            <div ref={listRef} className={styles.listBody} tabIndex={0} role="region" aria-label="Fastighetslista">
              <ul>
                {shownRows.map((r) => (
                  <li key={r.propertyId}>
                    <span className={styles.property}>
                      <DashboardLink href={propertyHref(ds.basePath, r.propertyId, 'alerts')}>{r.name}</DashboardLink>
                      <span className={styles.address}>{r.address}</span>
                    </span>
                    <FeedAckButton f={r} acks={acks} />
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className={styles.empty}>{rows.length ? 'Ingen berörd fastighet matchar sökningen.' : 'Inga berörda fastigheter.'}</p>}
          {!all && matches.length > EVENT_LIST_MAX && (
            <div className={styles.listFooter}>
              <button type="button" className={styles.more} onClick={() => setAll(true)}>Visa alla {matches.length}</button>
            </div>
          )}
        </section>

        {showMap && (
          <section className={styles.map} aria-label="Berörda fastigheter på kartan">
            <PortfolioMap title="Karta" height="100%" list={mapList} legend={legend} onOpen={(id) => ds.openProperty(id)} />
          </section>
        )}
      </div>

      {earlierNotices.length > 0 && <History notices={earlierNotices} sourceId={e.sourceId} sourceLabel={e.sourceLabel} ref_={ref} opened={openedOlder ? opened : null} />}
    </div>
  );
}

/** Earlier notices, newest first: what each one changed, and its own text behind "Visa meddelandet". */
function History({ notices, sourceId, sourceLabel, ref_, opened }: { notices: EventRevision[]; sourceId: string; sourceLabel: string; ref_: string; opened: number | null }) {
  return (
    <section className={styles.history} aria-labelledby="fr-event-history">
      <h2 id="fr-event-history">Tidigare besked</h2>
      <ol>
        {notices.map((n) => (
          <li key={n.version} data-opened={opened === n.version ? '' : undefined}>
            <div className={styles.historyHead}>
              <span>{noticeTimeLabel(n, sourceId, ref_)}</span>
              {opened === n.version && <span className={styles.openedTag}>Beskedet du öppnade</span>}
            </div>
            <p className={styles.historyText}>{n.changes[0]?.text ?? (n.version === 1 || !n.changes.length ? `Första beskedet från ${sourceLabel}` : n.headline)}</p>
            {n.changes.slice(1).map((c) => <p key={c.kind} className={styles.historyMore}>{c.text}</p>)}
            {(n.description || n.headline) && (
              <details>
                <summary>Visa meddelandet</summary>
                <p className={styles.historyTitle}>{n.headline}</p>
                {n.description && <p>{n.description}</p>}
              </details>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Map and list side by side on a wide screen; on a phone the list comes first and the map on request. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1000px)');
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  return wide;
}
