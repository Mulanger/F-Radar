import { buildEventHistory, type EventPage, type Portfolio } from '@fastighetsradar/domain';
import { demoNoticeRevisions } from '@fastighetsradar/domain/fixtures';

/**
 * The event page of a demo event, built from the demo feed like `/v1/events/:id` is built live
 * (docs/plans/skalning.md, Fas 2 / S-09; docs/plans/handelseflode-granskning.md): every property whose
 * feed has a row of the event, the newest notice first with what it changed, and the earlier notices.
 * A demo row without an event (an id like "demo-feed-3") opens a page of its own; an event without a
 * stored history shows only what its row says. Null for an unknown id.
 */
export function demoEventPage(portfolio: Portfolio, eventId: string, step = 0): EventPage | null {
  let rows = portfolio.feed.filter((f) => f.eventId === eventId);
  if (!rows.length) rows = portfolio.feed.filter((f) => f.id === eventId && !f.eventId);
  const first = rows[0];
  if (!first) return null;
  const byId = new Map(portfolio.properties.map((s) => [s.property.id, s]));
  const story = first.eventId ? demoNoticeRevisions(first.eventId, step) : null;
  const history = story ? buildEventHistory(story.revisions, { sourceLabel: story.sourceLabel, ref: portfolio.generatedAt }) : [];
  const newest = history[0] ?? null;
  const warning = rows
    .flatMap((r) => byId.get(r.propertyId)?.warnings ?? [])
    .find((w) => w.sourceId === first.sourceId && first.title.toLocaleLowerCase('sv').includes(w.type.toLocaleLowerCase('sv')));
  const active = newest ? newest.status === 'active' && newest.outage?.state !== 'restored' : first.phase !== 'ended' && first.severity !== 'normal';
  const seen = new Set<string>();
  const properties: EventPage['properties'] = [];
  for (const r of rows) {
    const s = byId.get(r.propertyId);
    if (!s || seen.has(r.propertyId)) continue;
    seen.add(r.propertyId);
    properties.push({
      propertyId: s.property.id,
      name: s.property.name,
      address: s.property.address,
      location: s.property.location,
      changeId: r.id,
      changeType: r.changeType ?? null,
      changeVersion: r.eventVersion ?? null,
      matched: active,
      ackRequired: r.ackRequired === true,
      acknowledgedAt: r.acknowledgedAt ?? null,
    });
  }
  properties.sort((a, b) => a.name.localeCompare(b.name, 'sv') || a.propertyId.localeCompare(b.propertyId));
  return {
    generatedAt: portfolio.generatedAt,
    event: {
      id: eventId,
      sourceId: first.sourceId,
      sourceLabel: story?.sourceLabel ?? first.sourceLabel,
      title: newest?.headline ?? first.title,
      level: newest?.level ?? warning?.level ?? null,
      severity: first.severity,
      description: newest?.description ?? warning?.summary ?? null,
      areaLabel: newest?.areaLabel ?? warning?.region ?? null,
      publishedAt: newest?.sourceIssuedAt ?? first.publishedAt,
      validFrom: newest?.validFrom ?? warning?.validFrom ?? null,
      validTo: newest?.validTo ?? warning?.validTo ?? null,
      active,
      sourceUrl: warning?.sourceUrl ?? null,
      origin: 'demo_fixture',
      version: newest?.version ?? first.eventVersion ?? null,
      recordedAt: newest?.recordedAt ?? first.publishedAt,
      sourceIssuedAt: newest?.sourceIssuedAt ?? null,
      outage: newest?.outage ?? null,
      changes: newest?.changes ?? [],
    },
    properties,
    history,
    readVersion: null,
  };
}

