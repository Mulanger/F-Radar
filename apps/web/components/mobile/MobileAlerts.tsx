'use client';

import { useMemo, useRef } from 'react';
import { DashboardLink } from '../shell/DashboardLink';
import { useSavedView, useViewScroll } from '@/lib/navigation/view-state';
import { useDashboard } from '@/lib/state/dashboard-state';
import { useFeedReads } from '@/lib/state/feed-reads';
import { buildOverviewVM, countFeedEvents, groupFeedRows, type OverviewFeedRow } from '@/lib/view-models/overview';
import { filterByGroup } from '@/lib/view-models/groups';
import { FeedAckCount, useFeedAcks } from '../dashboard/FeedAck';
import { useFeedEventMap } from '../dashboard/FeedEventMap';
import { GroupFilter, GroupNotice } from '../groups/GroupFilter';
import { MobileFeedRows, MobileSection } from './MobilePrimitives';
import styles from './mobile.module.css';

type View = 'all' | 'ack' | 'changed';
const VIEWS: Array<{ id: View; label: string }> = [
  { id: 'all', label: 'Alla' },
  { id: 'ack', label: 'Att kvittera' },
  { id: 'changed', label: 'Ändrat sedan sist' },
];
const EMPTY: Record<View, [string, string]> = {
  all: ['Inga händelser att visa just nu.', 'Inga händelser i den valda gruppen.'],
  ack: ['Inga besked väntar på kvittering.', 'Inga besked väntar på kvittering i den valda gruppen.'],
  changed: ['Inga nya besked sedan du senast läste.', 'Inga nya besked i den valda gruppen sedan du senast läste.'],
};

/**
 * Larm och händelser (docs/plans/handelseflode-granskning.md, Fas 3): current alarms first – an older
 * outage that is still going on stays easy to find – then the feed. "Att kvittera" shows the notices
 * that wait for you, "Ändrat sedan sist" the events with a notice you have not opened. Visiting the
 * list marks nothing as read; opening a notice does.
 */
export function MobileAlerts() {
  const ds = useDashboard();
  const scrollKey = `${ds.basePath}:${ds.portfolio.organizationId}:alerts`;
  useViewScroll(`${scrollKey}:scroll`);
  const acks = useFeedAcks();
  const reads = useFeedReads();
  const map = useFeedEventMap();
  const { portfolio, ready, group, isSmsOn, isRuleOn } = ds;
  const [view, setView] = useSavedView<View>(`${scrollKey}:view`, 'all');
  const feed = useMemo(() => {
    const alarms = portfolio.activeAlarms ?? [];
    const active = new Set(alarms.map((alarm) => `${alarm.propertyId}:${alarm.eventId}`));
    return [...alarms, ...portfolio.feed.filter((item) => !active.has(`${item.propertyId}:${item.eventId}`))];
  }, [portfolio.activeAlarms, portfolio.feed]);
  const vm = useMemo(() => buildOverviewVM({ ...portfolio, feed }, { ready, group, isSmsOn, isRuleOn }), [portfolio, feed, ready, group, isSmsOn, isRuleOn]);
  const groups = useMemo(() => groupFeedRows(vm.feed), [vm.feed]);
  const waiting = (rows: OverviewFeedRow[]) => rows.some((r) => r.ackRequired && !acks.ackedAt(r));
  const changed = (rows: OverviewFeedRow[]) => rows.some((r) => (r.changeType === 'updated' || r.acknowledgementUpdate || !!r.unreadUpdateId)
    && (reads.isUnread({ eventId: r.pageEventId, eventVersion: r.eventVersion, unread: r.unread }) || map.isUnread(r)));
  const counts = { all: groups.length, ack: groups.filter(waiting).length, changed: groups.filter(changed).length };
  const shown = view === 'ack' ? groups.filter(waiting) : view === 'changed' ? groups.filter(changed) : groups;
  const feedRef = useRef<HTMLDivElement>(null);
  useViewScroll(`${scrollKey}:feed:${group}:${view}`, ready && shown.length > 0, feedRef);
  // What the chosen group leaves out: the cards of every property minus the group's (S-20).
  const hidden = useMemo(() => {
    if (group === 'all') return 0;
    const members = new Set(filterByGroup(portfolio, group).map((s) => s.property.id));
    return countFeedEvents(feed) - countFeedEvents(feed.filter((item) => members.has(item.propertyId)));
  }, [feed, group, portfolio]);
  const where = group === 'all' ? 'i portföljen' : 'i gruppen';
  const n = shown.length;
  return <div className={`${styles.page} ${styles.alertsPage}`}>
    <div className={styles.heading}>
      <div className={styles.date}>{ds.mode === 'demo' ? 'Demodata · ' : ''}Händelser från offentliga källor</div>
      <h1>Larm och händelser</h1>
      <DashboardLink className={styles.alertHistory} href={`${ds.basePath}/acknowledgements?via=alerts`}>Visa kvitteringar</DashboardLink>
      {portfolio.groups.length > 0 && <div className={styles.groupRow}><GroupFilter /></div>}
    </div>
    {group !== 'all' && <div className={styles.groupNotice}><GroupNotice hidden={hidden} noun={['händelse', 'händelser']} /></div>}
    <div className={styles.feedViews} role="group" aria-label="Visa händelser">
      {VIEWS.map((v) => (
        <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)}>
          {v.label}{v.id !== 'all' && counts[v.id] > 0 ? <span>{counts[v.id]}</span> : null}
        </button>
      ))}
    </div>
    <MobileSection title="Händelseflöde" subtitle={`${n} ${n === 1 ? 'händelse' : 'händelser'} ${where}`} meta={<FeedAckCount n={acks.pendingEvents(vm.feed)} />}>
      <div
        key={`${group}:${view}`}
        ref={feedRef}
        className={`${styles.surface} ${styles.list} ${styles.scrollList} ${styles.alertsFeed}`}
        role={n > 0 ? 'region' : undefined}
        aria-label={n > 0 ? `Händelser, ${n} st` : undefined}
        tabIndex={n > 0 ? 0 : undefined}
      >
        {n > 0 ? (
          <MobileFeedRows feed={vm.feed} groups={shown} from="alerts" onMap={map.open} isUnread={map.isUnread} acks={acks} />
        ) : (
          <div className={styles.empty}>{EMPTY[view][group === 'all' ? 0 : 1]}</div>
        )}
      </div>
    </MobileSection>
    {map.view}
  </div>;
}
