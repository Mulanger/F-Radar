import type { PropertyStatus } from '../common';
import type { FeedItem } from '../entities';
import { describeRevisionChanges, type RevisionFacts } from '../event-history';

/**
 * Invented notices with a history for the demo dashboard (docs/plans/handelseflode-granskning.md):
 * a power outage over three houses whose estimated end moves twice, a boil-water notice whose
 * instruction changes, an SMHI warning raised from yellow to orange and a warning that ended. The
 * demo can deliver the outage's next notices one at a time (`DEMO_NOTICE_STEPS`), to try an update
 * that arrives while the first one is being read or acknowledged. All names and times are fictitious.
 */

const at = (hhmm: string, day = '2025-11-12') => new Date(`${day}T${hhmm}:00+01:00`).toISOString();
const THU = '2025-11-13';

export const DEMO_OUTAGE_EVENT_ID = 'demo-gotgarden-outage-0';
export const DEMO_WATER_EVENT_ID = 'demo-water-sjostaden';
export const DEMO_WIND_EVENT_ID = 'demo-smhi-wind';
export const DEMO_WIND_ENDED_EVENT_ID = 'demo-gotgarden-wind-ended';

interface DemoNotice {
  sourceId: FeedItem['sourceId'];
  sourceLabel: string;
  /** Feed title of the event's rows at each version (default: the version's headline). */
  rowTitle?: (r: RevisionFacts) => string;
  severity: (r: RevisionFacts) => PropertyStatus;
  /** Versions shown from the start, oldest first. */
  revisions: RevisionFacts[];
  /** Versions the demo delivers one at a time ("Demo: ta emot nästa besked"). */
  later?: RevisionFacts[];
}

const outage = (version: number, recorded: string, patch: Partial<NonNullable<RevisionFacts['outage']>>, rest: Partial<RevisionFacts> = {}): RevisionFacts => ({
  version, recordedAt: at(recorded), sourceIssuedAt: null, status: 'active', headline: 'Oplanerat strömavbrott – Ellevio',
  description: 'Vi felsöker ett fel i elnätet i området. Vi beklagar störningen.', areaLabel: 'Södermalm, Stockholm', level: null, validFrom: null, validTo: null,
  outage: { utility: 'electricity', noticeKind: 'outage', kind: 'unplanned', state: 'ongoing', restoredInferred: false, plannedStart: null, plannedEnd: null,
    actualStart: at('12:05'), estimatedRestore: at('14:00'), restoredAt: null, operatorName: 'Ellevio', ...patch },
  ...rest,
});

const water = (version: number, recorded: string, description: string): RevisionFacts => ({
  version, recordedAt: at(recorded), sourceIssuedAt: version === 1 ? at('10:32') : null, status: 'active',
  headline: 'Kokningsrekommendation – Stockholm Vatten och Avfall', description, areaLabel: 'Hammarby Sjöstad', level: null, validFrom: null, validTo: null,
  outage: { utility: 'water', noticeKind: 'boil_water', kind: 'unplanned', state: 'ongoing', restoredInferred: false, plannedStart: null, plannedEnd: null,
    actualStart: at('10:30'), estimatedRestore: null, restoredAt: null, operatorName: 'Stockholm Vatten och Avfall' },
});

const wind = (version: number, recorded: string, level: 'Yellow' | 'Orange', validTo: string, headline: string, status: RevisionFacts['status'] = 'active'): RevisionFacts => ({
  version, recordedAt: at(recorded), sourceIssuedAt: at(recorded === '14:32' ? '14:30' : recorded), status, headline,
  description: level === 'Orange' ? 'Byar upp till 25 m/s väntas längs kusten. Lösa föremål kan blåsa iväg och träd kan falla.' : 'Byar upp till 20 m/s väntas längs kusten.',
  areaLabel: 'Stockholms län', level, validFrom: at('16:00'), validTo, outage: null,
});

const NOTICES: Record<string, DemoNotice> = {
  [DEMO_OUTAGE_EVENT_ID]: {
    sourceId: 'utility_outages',
    sourceLabel: 'Ellevio',
    rowTitle: (r) => (r.outage?.state === 'restored' ? r.headline : 'Oplanerat strömavbrott – Ellevio – berör fastigheten'),
    severity: (r) => (r.outage?.state === 'restored' ? 'normal' : 'warning'),
    revisions: [
      outage(1, '12:20', {}, { sourceIssuedAt: at('12:14') }),
      outage(2, '13:10', { estimatedRestore: at('16:30') }),
    ],
    later: [
      outage(3, '14:28', { estimatedRestore: at('17:30') }),
      outage(4, '14:31', { state: 'restored', restoredAt: at('14:30') }, { headline: 'Strömmen är tillbaka enligt Ellevio', status: 'ended' }),
    ],
  },
  [DEMO_WATER_EVENT_ID]: {
    sourceId: 'utility_outages',
    sourceLabel: 'Stockholm Vatten och Avfall',
    severity: () => 'critical',
    revisions: [
      water(1, '10:40', 'Koka vattnet före dryck. Rekommendationen gäller Hammarby Sjöstad.'),
      water(2, '13:55', 'Koka vattnet före dryck och matlagning. Rekommendationen gäller nu även Henriksdal.'),
    ],
  },
  [DEMO_WIND_EVENT_ID]: {
    sourceId: 'smhi_warnings',
    sourceLabel: 'SMHI',
    rowTitle: (r) => (r.level === 'Orange' ? 'Orange varning — kraftig vind, byar upp till 25 m/s' : r.headline),
    severity: (r) => (r.level === 'Orange' ? 'critical' : 'warning'),
    revisions: [
      wind(1, '11:05', 'Yellow', at('06:00', THU), 'Gul varning — vind'),
      wind(2, '14:32', 'Orange', at('10:00', THU), 'Orange varning — kraftig vind'),
    ],
  },
  [DEMO_WIND_ENDED_EVENT_ID]: {
    sourceId: 'smhi_warnings',
    sourceLabel: 'SMHI',
    rowTitle: (r) => (r.status === 'ended' ? 'Gul varning hävd — vind' : r.headline),
    severity: (r) => (r.status === 'ended' ? 'normal' : 'warning'),
    revisions: [
      wind(1, '06:40', 'Yellow', at('12:00'), 'Gul varning — vind'),
      { ...wind(2, '08:30', 'Yellow', at('08:30'), 'Gul varning — vind', 'ended'), sourceIssuedAt: at('08:25') },
    ],
  },
};

/** How many later notices the demo can deliver. */
export const DEMO_NOTICE_STEPS = Math.max(...Object.values(NOTICES).map((n) => n.later?.length ?? 0));

/** A cloned demo property's copy of an event ("demo-gotgarden-2-outage-0") belongs to the same story. */
export function demoNoticeKey(eventId: string): string | null {
  if (NOTICES[eventId]) return eventId;
  if (eventId === 'demo-scale-county-warning') return DEMO_WIND_EVENT_ID;
  const original = eventId.replace(/^demo-([a-z]+(?:-[a-z]+)*)-\d+-(outage|wind|event|ended)/, 'demo-$1-$2');
  return NOTICES[original] ? original : null;
}

/** The versions of a demo event delivered so far, oldest first; null when it has no stored history. */
export function demoNoticeRevisions(eventId: string, step = 0): { sourceId: FeedItem['sourceId']; sourceLabel: string; revisions: RevisionFacts[] } | null {
  const key = demoNoticeKey(eventId);
  const n = key ? NOTICES[key] : undefined;
  if (!n) return null;
  return { sourceId: n.sourceId, sourceLabel: n.sourceLabel, revisions: [...n.revisions, ...(n.later ?? []).slice(0, Math.max(0, step))] };
}

const PHASE = (r: RevisionFacts): FeedItem['phase'] => (r.status !== 'active' || r.outage?.state === 'restored' ? 'ended'
  : r.validFrom && Date.parse(r.validFrom) > Date.parse(at('14:32')) ? 'upcoming' : 'ongoing');

/**
 * The feed rows of the demo's notice events at `step`: each row shows its event's newest version –
 * what it changed, when the source gave it, whether it waits for acknowledgement – with an id of its
 * own per version, so acknowledging one version never acknowledges the next.
 */
export function applyDemoNotices(feed: FeedItem[], step = 0): FeedItem[] {
  return feed.map((f) => {
    const story = f.eventId ? demoNoticeRevisions(f.eventId, step) : null;
    if (!story) return f;
    const key = demoNoticeKey(f.eventId!)!;
    const n = NOTICES[key]!;
    const all = story.revisions;
    const r = all.at(-1)!;
    const prev = all.at(-2) ?? null;
    const [change] = describeRevisionChanges(prev, r, { sourceLabel: story.sourceLabel });
    const ended = PHASE(r) === 'ended';
    const severity = n.severity(r);
    const baseId = f.id.replace(/~v\d+/g, '');
    return {
      ...f,
      id: `${baseId}~v${r.version}`,
      publishedAt: r.recordedAt,
      title: n.rowTitle?.(r) ?? r.headline,
      sourceId: story.sourceId,
      sourceLabel: story.sourceLabel,
      severity,
      eventVersion: r.version,
      changeType: ended ? 'ended' : r.version > 1 ? 'updated' : 'new',
      ...(change ? { change: { label: change.label, text: change.text } } : {}),
      ...(r.sourceIssuedAt ? { sourceIssuedAt: r.sourceIssuedAt } : {}),
      phase: PHASE(r),
      ...(ended ? { ackRequired: undefined, acknowledgedAt: undefined, unread: undefined, outageOnMap: undefined }
        : { ackRequired: f.ackRequired ?? (severity === 'warning' || severity === 'critical'), acknowledgedAt: null, unread: true }),
      ...(r.version > 1 && !ended ? { acknowledgementUpdate: true } : {}),
    };
  });
}
