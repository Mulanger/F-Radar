'use client';

import { useId, useState } from 'react';
import type { OverviewFeedRow } from '@/lib/view-models/overview';
import { eventHref, propertyHref, type DashboardSection } from '@/lib/navigation/dashboard';
import { useDashboard } from '@/lib/state/dashboard-state';
import { useFeedReads } from '@/lib/state/feed-reads';
import { DashboardLink } from '../shell/DashboardLink';
import { IconChevronDown } from '../ui/icons';
import { FeedAckAllButton, FeedAckButton, type FeedAcks } from './FeedAck';
import { FeedMapButton } from './FeedEventMap';
import { NightMoon } from './NightMoon';
import styles from './FeedCard.module.css';

const PHASE: Record<string, string> = { upcoming: 'Planerad', ongoing: 'Pågår', ended: 'Avslutad' };

/** The label that describes what happened and stays after the notice was opened. */
function changeTag(row: OverviewFeedRow): string | null {
  if (row.change) return row.change.label;
  if (row.changeType === 'updated' || row.acknowledgementUpdate || row.unreadUpdateId) return 'Uppdaterad';
  return null;
}

export interface FeedCardsProps {
  feed: OverviewFeedRow[];
  acks?: FeedAcks;
  onMap?: (row: OverviewFeedRow) => void;
  /** The traffic revision this viewer has not opened (the map view's own read marker). */
  isTrafficUnread?: (row: OverviewFeedRow) => boolean;
  from: DashboardSection;
  mobile?: boolean;
}

/**
 * One card per event (docs/plans/handelseflode-granskning.md, Fas 1 and 3). The headline opens exactly
 * the notice the card shows, the property name opens the property and the map button shows the place.
 * Below the headline: what changed ("Förlängd · Ny beräknad sluttid 16:30, tidigare 14:00"). "Oläst"
 * goes away once the notice is opened; the change label stays; "Kvittera" stays until pressed.
 */
export function FeedCard({ rows, acks, onMap, isTrafficUnread, from, mobile = false }: Omit<FeedCardsProps, 'feed'> & { rows: OverviewFeedRow[] }) {
  const { basePath } = useDashboard();
  const reads = useFeedReads();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const first = rows[0]!;
  const many = rows.length > 1;
  const href = eventHref(basePath, { id: first.id, eventId: first.pageEventId }, from);
  const unread = rows.some((r) => reads.isUnread({ eventId: r.pageEventId, eventVersion: r.eventVersion, unread: r.unread }) || (isTrafficUnread?.(r) ?? false));
  const tag = changeTag(first);
  const pending = acks ? rows.filter((r) => r.ackRequired && !acks.ackedAt(r)).length : 0;
  const confirmed = acks ? rows.filter((r) => r.ackRequired && acks.ackedAt(r)).length : 0;
  const phase = first.phase === 'upcoming' && first.sourceId !== 'utility_outages' ? 'Kommande' : first.phase ? PHASE[first.phase] : null;
  const when = [first.notice, phase].filter(Boolean).join(' · ');
  const hasActions = (acks && rows.some((r) => r.ackRequired)) || (!many && !!onMap && !!first.mapEventId);
  const propertyLink = (r: OverviewFeedRow) => <DashboardLink className={styles.property} href={propertyHref(basePath, r.propertyId, from)}>{r.prop}</DashboardLink>;

  return (
    <article
      className={`${styles.card} ${mobile ? styles.mobile : ''}`}
      data-ack={pending ? 'waiting' : undefined}
      data-unread={unread ? '' : undefined}
      style={pending ? { background: `color-mix(in oklch, ${first.bg} ${mobile ? 55 : 70}%, transparent)` } : undefined}
    >
      <span className={styles.icon} style={{ background: first.bg }}><span style={{ background: first.c }} /></span>
      <div className={styles.main}>
        <h3 className={styles.title}>
          <DashboardLink className={styles.open} href={href}>{first.title}</DashboardLink>
        </h3>
        {first.change && <p className={styles.change}><strong>{first.change.label}</strong> · <span>{first.change.text}</span></p>}
        <div className={styles.meta}>
          <span className={styles.source}>{first.src}</span>
          {many ? <span>{rows.length} fastigheter</span> : propertyLink(first)}
        </div>
        {/* Own line, so a wrapped line never starts with a lone "·". */}
        {when && <p className={styles.when}>{when}</p>}
        {many && (
          <button type="button" className={styles.toggle} aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
            {open ? 'Dölj fastigheter' : `Visa fastigheter (${rows.length})`}
            <IconChevronDown size={13} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className={styles.side}>
        <div className={styles.badges}>
          {unread && <span className={styles.unread}>Oläst</span>}
          {tag && !first.change && <span className={styles.tag}>{tag}</span>}
        </div>
        <span className={styles.time}>{first.nightWork && <NightMoon label={first.nightWork} />}<time dateTime={first.publishedAtIso}>{first.t}</time></span>
      </div>
      {/* Own row under the text, so a narrow column keeps the headline readable. */}
      {hasActions && (
        <div className={styles.actions}>
          {many && pending > 0 && <span className={styles.pending}>{pending} att kvittera</span>}
          {many && pending === 0 && confirmed > 0 && <span className={styles.confirmed}>{confirmed} av {rows.length} kvitterade</span>}
          {acks && (many ? <FeedAckAllButton rows={rows} acks={acks} title={first.title} /> : <FeedAckButton f={first} acks={acks} />)}
          {!many && onMap && first.mapEventId && <FeedMapButton title={first.title} ended={first.mapEnded} onClick={() => onMap(first)} />}
        </div>
      )}
      {many && open && (
        <ul id={listId} className={styles.properties} aria-label="Berörda fastigheter" tabIndex={0}>
          {rows.map((r) => (
            <li key={r.rowKey}>
              <span>{propertyLink(r)}</span>
              <span className={styles.rowActions}>
                {acks && <FeedAckButton f={{ ...r, title: `${r.title} · ${r.prop}` }} acks={acks} />}
                {onMap && r.mapEventId && <FeedMapButton title={`${r.title} · ${r.prop}`} ended={r.mapEnded} onClick={() => onMap(r)} />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
