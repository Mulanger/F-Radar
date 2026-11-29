import { RevisionOutageSchema, WarningLevelSchema, describeRevisionChanges, type EventChange, type RevisionFacts } from '@fastighetsradar/domain';
import type { EventRevisionRow } from '@fastighetsradar/db';

/**
 * Stored event versions (source_event_revisions) as the domain compares them
 * (docs/plans/handelseflode-granskning.md, Fas 2). The feed query returns them as JSON (dates as text),
 * the event page as rows; both become the same `RevisionFacts`.
 */
const isoOf = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString();
  if (typeof v !== 'string' || !v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

function outageOf(v: unknown): RevisionFacts['outage'] {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const parsed = RevisionOutageSchema.safeParse({
    utility: o.utility, noticeKind: o.noticeKind ?? null, kind: o.kind, state: o.state, restoredInferred: o.restoredInferred === true,
    plannedStart: isoOf(o.plannedStart), plannedEnd: isoOf(o.plannedEnd), actualStart: isoOf(o.actualStart),
    estimatedRestore: isoOf(o.estimatedRestore), restoredAt: isoOf(o.restoredAt),
    operatorName: typeof o.operatorName === 'string' ? o.operatorName : null,
  });
  return parsed.success ? parsed.data : null;
}

const statusOf = (s: unknown): RevisionFacts['status'] => (s === 'ended' || s === 'cancelled' ? s : 'active');

/** A version from the feed query's JSON (`rev_facts`, `prev_facts`). */
export function revisionFactsOfJson(j: Record<string, unknown> | null | undefined): RevisionFacts | null {
  if (!j || typeof j.version !== 'number') return null;
  const level = WarningLevelSchema.safeParse(j.level);
  return {
    version: j.version,
    recordedAt: isoOf(j.recorded_at) ?? new Date(0).toISOString(),
    sourceIssuedAt: isoOf(j.source_issued_at),
    status: statusOf(j.status),
    headline: typeof j.headline === 'string' ? j.headline : '',
    description: typeof j.description === 'string' ? j.description : null,
    areaLabel: typeof j.area_label === 'string' ? j.area_label : null,
    level: level.success ? level.data : null,
    validFrom: isoOf(j.valid_from),
    validTo: isoOf(j.valid_to),
    outage: outageOf(j.outage),
  };
}

/** A version from `listEventRevisions`. */
export function revisionFactsOfRow(r: EventRevisionRow): RevisionFacts {
  return revisionFactsOfJson({ ...r, recorded_at: r.recorded_at, source_issued_at: r.source_issued_at })!;
}

/** What the row's notice changed, most important first (none for a first notice or without stored versions). */
export function feedRowChanges(row: { change_type: string; rev_facts?: Record<string, unknown> | null; prev_facts?: Record<string, unknown> | null }, sourceLabel: string): EventChange[] {
  if (row.change_type !== 'updated') return [];
  const next = revisionFactsOfJson(row.rev_facts);
  if (!next) return [];
  return describeRevisionChanges(revisionFactsOfJson(row.prev_facts), next, { sourceLabel });
}
