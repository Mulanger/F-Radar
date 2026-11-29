import { DashboardLink } from '../shell/DashboardLink';
import { propertyHref, type DashboardSection } from '@/lib/navigation/dashboard';
import { C } from '@/lib/design/tokens';
import { IconChevronRight } from '../ui/icons';
import type { OverviewVM } from '@/lib/view-models/overview';
import type { FeedMapTarget } from '../dashboard/FeedEventMap';
import type { FeedAcks } from '../dashboard/FeedAck';
import { FeedRows } from '../dashboard/FeedRows';
import styles from './mobile.module.css';

export const shortStatus = (label: string) => label === 'Ingen aktiv varning' ? 'Utan varning' : label;

export function MobileSection({ title, subtitle, meta, children, id }: {
  title: string; subtitle?: string; meta?: React.ReactNode; children: React.ReactNode; id?: string;
}) {
  return <section className={styles.section} id={id} aria-label={title}>
    <div className={styles.sectionHeader}><div><h2 className={styles.sectionTitle}>{title}</h2>{subtitle && <div className={styles.sectionSub}>{subtitle}</div>}</div>{meta}</div>
    {children}
  </section>;
}

export function MobileStatusBadge({ label, color, background }: { label: string; color: string; background: string }) {
  return <span className={styles.badge} style={{ color, background }}><span className={styles.dot} style={{ width: 5, height: 5 }} />{shortStatus(label)}</span>;
}

export function MobileWeatherCard({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return <div className={styles.weatherCard}><span className={styles.weatherIcon}>{icon}</span><div><div className={styles.weatherLabel}>{label}</div><div className={styles.weatherValue}>{value}</div>{sub && <div className={styles.weatherSub} title={sub}>{sub}</div>}</div></div>;
}

/**
 * The feed on a phone: the same cards as on a computer (docs/plans/handelseflode-granskning.md, Fas 1).
 * The headline opens the notice; with `onMap` a row with a position gets a map button and with `acks`
 * a row that must be acknowledged gets "Kvittera".
 */
export function MobileFeedRows({ feed, from = 'overview', onMap, isUnread, acks, groups }: { feed: OverviewVM['feed']; basePath?: string; from?: DashboardSection; onMap?: (row: FeedMapTarget) => void; isUnread?: (row: FeedMapTarget) => boolean; acks?: FeedAcks; groups?: OverviewVM['feed'][] }) {
  return <FeedRows mobile feed={feed} groups={groups} acks={acks} onMap={onMap} isTrafficUnread={isUnread} from={from} />;
}

export function MobileStatusRows({ rows, basePath }: { rows: OverviewVM['rows']; basePath: string }) {
  return rows.map((r) => <DashboardLink key={r.id} href={propertyHref(basePath, r.id, 'overview')} className={styles.statusRow}>
    <div style={{ minWidth: 0 }}>
      <div className={styles.statusName}><span className={styles.name}>{r.name}</span><MobileStatusBadge label={r.status} color={r.c} background={r.bg} /></div>
      <div className={styles.statusWeather}><span>{r.temp}° · {r.rain} mm · {r.wind} m/s</span>{r.warn !== 'Ingen' && <span className={styles.warning} style={{ color: r.wFg, background: r.wBg }} title={r.warn}>{r.warn}</span>}</div>
      {r.nowcast.badge && <div className={styles.small} style={{ color: '#4A86C5', marginTop: 4 }} title={r.nowcast.source}>{r.nowcast.badge}</div>}
    </div>
    <div className={styles.statusRisk} title={r.riskTitle}><span>{r.risk}</span><div className={styles.riskTrack}><div style={{ background: r.riskC, width: r.riskW }} /></div></div>
    <IconChevronRight size={16} stroke={C.sep} />
  </DashboardLink>);
}
