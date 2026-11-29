'use client';

import { useRef } from 'react';
import styles from './PortfolioOverview.module.css';
import type { OverviewVM } from '@/lib/view-models/overview';
import { C, card, cardSub, cardTitle } from '@/lib/design/tokens';
import { useViewScroll } from '@/lib/navigation/view-state';
import { useDashboard } from '@/lib/state/dashboard-state';
import { useFeedEventMap } from './FeedEventMap';
import { FeedAckCount, useFeedAcks } from './FeedAck';
import { FeedRows } from './FeedRows';

/**
 * Händelseflödet on the overview (computer). Each card's headline opens its notice, the property name
 * the property and the map button the place (docs/plans/handelseflode-granskning.md, Fas 1). The list
 * keeps its scroll position when you come back.
 */
export function AlertFeed({ vm, isDemo }: { vm: OverviewVM; isDemo: boolean; onOpen?: (id: string) => void }) {
  const map = useFeedEventMap();
  const acks = useFeedAcks();
  const ds = useDashboard();
  const listRef = useRef<HTMLDivElement>(null);
  useViewScroll(`${ds.basePath}:${ds.portfolio?.organizationId ?? ''}:overview:feed:${ds.group ?? 'all'}`, vm.feed.length > 0, listRef);
  return (
    <div className={styles.feed} style={{ ...card, boxSizing: 'border-box', padding: '20px 8px 8px 20px', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 12, marginBottom: 12 }}>
        <div>
          <div style={cardTitle}>Händelseflöde</div>
          <div style={cardSub}>Händelser från offentliga källor i portföljen</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <FeedAckCount n={acks.pendingEvents(vm.feed)} />
          <span
            style={{
              display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '5px 10px', borderRadius: 12,
              background: isDemo ? 'oklch(0.95 0.05 80)' : 'oklch(0.95 0.035 155)',
              color: isDemo ? 'oklch(0.45 0.1 70)' : 'oklch(0.45 0.11 155)',
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', animation: 'frBreath 2s infinite' }} />
            {isDemo ? 'Demo' : 'Live'}
          </span>
        </div>
      </div>
      <div ref={listRef} style={{ overflowY: 'auto', overflowX: 'hidden', flex: 1, paddingRight: 2, marginLeft: -10, display: 'flex', flexDirection: 'column' }}>
        {vm.feed.length === 0 && (
          <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: C.text3 }}>
            {ds.group && ds.group !== 'all' ? 'Inga händelser i den valda gruppen' : 'Inga händelser just nu'}
          </div>
        )}
        <FeedRows feed={vm.feed} acks={acks} onMap={map.open} isTrafficUnread={map.isUnread} from="overview" />
      </div>
      {map.view}
    </div>
  );
}
