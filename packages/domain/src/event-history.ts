import { z } from 'zod';
import { IsoDateTimeSchema } from './common';
import { WarningLevelSchema } from './entities';
import { formatClock, formatShortDate, swedishDateKey } from './format';
import { OutageKindSchema, OutageStateSchema, UtilityKindSchema, UtilityNoticeKindSchema } from './utility-outages';

/**
 * Händelseflödets historik (docs/plans/handelseflode-granskning.md, Fas 2): every stored version of a
 * source event, and what changed between two versions in words the customer can act on – "Ny beräknad
 * sluttid 16:30, tidigare 14:00". Only facts that were actually stored are compared; an older row
 * without history shows what is known and nothing else.
 */

/** The outage facts of one stored version (power and water/sewage). */
export const RevisionOutageSchema = z.object({
  utility: UtilityKindSchema,
  noticeKind: UtilityNoticeKindSchema.nullable(),
  kind: OutageKindSchema,
  state: OutageStateSchema,
  /** The outage vanished from the operator's map – not a confirmed restoration. */
  restoredInferred: z.boolean(),
  plannedStart: IsoDateTimeSchema.nullable(),
  plannedEnd: IsoDateTimeSchema.nullable(),
  actualStart: IsoDateTimeSchema.nullable(),
  estimatedRestore: IsoDateTimeSchema.nullable(),
  restoredAt: IsoDateTimeSchema.nullable(),
  operatorName: z.string().nullable(),
});
export type RevisionOutage = z.infer<typeof RevisionOutageSchema>;

export const EventChangeKindSchema = z.enum([
  'started', 'restored', 'vanished', 'restore_time', 'planned_time', 'instruction', 'level', 'validity',
  'cancelled', 'ended', 'area', 'text',
]);
export type EventChangeKind = z.infer<typeof EventChangeKindSchema>;

/** One changed fact: a short label for the card ("Förlängd") and the sentence that explains it. */
export const EventChangeSchema = z.object({
  kind: EventChangeKindSchema,
  label: z.string(),
  text: z.string(),
});
export type EventChange = z.infer<typeof EventChangeSchema>;

export const EventRevisionSchema = z.object({
  version: z.number().int().positive(),
  /** When FastighetsRadar registered this version. */
  recordedAt: IsoDateTimeSchema,
  /** The source's own time for the notice, when it gives one. */
  sourceIssuedAt: IsoDateTimeSchema.nullable(),
  status: z.enum(['active', 'ended', 'cancelled']),
  headline: z.string(),
  description: z.string().nullable(),
  areaLabel: z.string().nullable(),
  level: WarningLevelSchema.nullable(),
  validFrom: IsoDateTimeSchema.nullable(),
  validTo: IsoDateTimeSchema.nullable(),
  outage: RevisionOutageSchema.nullable(),
  /** What changed compared with the version before it (empty for the first, or when only the map moved). */
  changes: z.array(EventChangeSchema),
});
export type EventRevision = z.infer<typeof EventRevisionSchema>;
export type RevisionFacts = Omit<EventRevision, 'changes'>;

const LEVEL_RANK: Record<string, number> = { Info: 0, Yellow: 1, Orange: 2, Red: 3, VMA: 4 };
const LEVEL_WORD: Record<string, string> = { Yellow: 'gul', Orange: 'orange', Red: 'röd', VMA: 'VMA', Info: 'information' };

/** "16:30" the same day as `ref`, otherwise "28 nov 16:30". */
export function changeTime(iso: string, ref?: string | null): string {
  if (ref && swedishDateKey(iso) === swedishDateKey(ref)) return formatClock(iso);
  return `${formatShortDate(iso).replace(/\.$/, '')} ${formatClock(iso)}`;
}

const sameMinute = (a: string | null, b: string | null) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) < 60_000 : a === b);
const issuerOf = (o: RevisionOutage | null) => o?.operatorName ?? (o?.utility === 'water' ? 'Vattenleverantören' : 'Nätbolaget');

/** "Nätbolagets", "Vattenleverantörens", "SMHI:s" – who gave the notice, for "… besked 13:10". */
export function issuerGenitive(sourceId: string, utility?: string | null): string {
  if (sourceId === 'utility_outages') return utility === 'water' ? 'Vattenleverantörens' : 'Nätbolagets';
  if (sourceId === 'smhi_warnings') return 'SMHI:s';
  if (sourceId === 'trafikverket') return 'Trafikverkets';
  if (sourceId === 'krisinformation') return 'Krisinformations';
  return 'Källans';
}

/**
 * The time line under a notice: the source's own time when it gives one ("Nätbolagets besked 13:10"),
 * otherwise when FastighetsRadar registered it ("Registrerat 13:10"). Never both mixed up.
 */
export function noticeTimeLabel(r: { sourceIssuedAt: string | null; recordedAt: string; outage?: { utility?: string | null } | null }, sourceId: string, ref?: string | null): string {
  return r.sourceIssuedAt
    ? `${issuerGenitive(sourceId, r.outage?.utility)} besked ${changeTime(r.sourceIssuedAt, ref)}`
    : `Registrerat ${changeTime(r.recordedAt, ref)}`;
}

const NEGATIONS = new Set(['inte', 'ej', 'ingen', 'inga', 'inget', 'upphävd', 'upphävs', 'upphör', 'upphört', 'hävd', 'hävs', 'hävts', 'avslutad', 'gäller']);
const normText = (s: string) => s.toLocaleLowerCase('sv').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Edit distance, but only up to `max` (returns max + 1 beyond it): banded, so long texts stay cheap. */
function boundedDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(max + 1);
    cur[0] = i;
    let best = cur[0];
    const from = Math.max(1, i - max);
    const to = Math.min(b.length, i + max);
    for (let j = from; j <= to; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j]! < best) best = cur[j]!;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return Math.min(prev[b.length]!, max + 1);
}

/**
 * Did the operator change its instruction (water/sewage), or only correct a few letters? A changed
 * number (time, date, address number), an added or removed negation ("drick inte"), or more than a few
 * characters of new text is a new instruction. A pure spelling fix is shown in the source text but
 * does not make a new notice to acknowledge.
 */
export function instructionChanged(previous: string | null | undefined, next: string | null | undefined): boolean {
  const b = normText(next ?? '');
  if (!b) return false;
  const a = normText(previous ?? '');
  if (!a) return true;
  if (a === b) return false;
  const numbers = (s: string) => (s.match(/\p{N}+/gu) ?? []).join(',');
  if (numbers(a) !== numbers(b)) return true;
  const negations = (s: string) => s.split(' ').filter((w) => NEGATIONS.has(w)).sort().join(',');
  if (negations(a) !== negations(b)) return true;
  const max = Math.max(2, Math.floor(Math.max(a.length, b.length) * 0.03));
  return boundedDistance(a, b, max) > max;
}

function outageChanges(prev: RevisionFacts, next: RevisionFacts, ref: string): EventChange[] {
  const p = prev.outage;
  const n = next.outage;
  if (!p || !n) return [];
  const out: EventChange[] = [];
  const issuer = issuerOf(n);
  const water = n.utility === 'water';
  if (p.state !== n.state) {
    if (n.state === 'restored' && !n.restoredInferred) {
      out.push({ kind: 'restored', label: n.noticeKind === 'boil_water' ? 'Upphörd' : 'Återställd', text: next.headline });
    } else if (n.state === 'restored' || n.state === 'withdrawn') {
      out.push({ kind: 'vanished', label: 'Visas inte längre', text: next.headline });
    } else if (n.state === 'ongoing' && p.state === 'upcoming') {
      out.push({ kind: 'started', label: 'Har börjat', text: water ? 'Avstängningen har börjat' : 'Avbrottet har börjat' });
    }
  }
  if (!sameMinute(p.estimatedRestore, n.estimatedRestore) && n.state !== 'restored' && n.state !== 'withdrawn') {
    if (n.estimatedRestore && p.estimatedRestore) {
      const later = Date.parse(n.estimatedRestore) > Date.parse(p.estimatedRestore);
      out.push({ kind: 'restore_time', label: later ? 'Förlängd' : 'Tidigare sluttid', text: `Ny beräknad sluttid ${changeTime(n.estimatedRestore, ref)}, tidigare ${changeTime(p.estimatedRestore, ref)}` });
    } else if (n.estimatedRestore) {
      out.push({ kind: 'restore_time', label: 'Ny sluttid', text: `Beräknad sluttid ${changeTime(n.estimatedRestore, ref)}` });
    } else if (p.estimatedRestore) {
      out.push({ kind: 'restore_time', label: 'Sluttid saknas', text: `${issuer} anger inte längre någon beräknad sluttid, tidigare ${changeTime(p.estimatedRestore, ref)}` });
    }
  }
  if (!sameMinute(p.plannedStart, n.plannedStart) || !sameMinute(p.plannedEnd, n.plannedEnd)) {
    const window = (s: string | null, e: string | null) => [s && changeTime(s, ref), e && changeTime(e, ref)].filter(Boolean).join('–');
    const now = window(n.plannedStart, n.plannedEnd);
    const before = window(p.plannedStart, p.plannedEnd);
    if (now) out.push({ kind: 'planned_time', label: 'Ändrad tid', text: before ? `Ny planerad tid ${now}, tidigare ${before}` : `Planerad tid ${now}` });
  }
  if (instructionChanged(prev.description, next.description)) {
    out.push({ kind: 'instruction', label: 'Ändrat besked', text: `${issuer} har ändrat sitt besked` });
  }
  return out;
}

function warningChanges(prev: RevisionFacts, next: RevisionFacts, ref: string, sourceLabel: string): EventChange[] {
  const out: EventChange[] = [];
  if (next.status !== prev.status && next.status === 'cancelled') out.push({ kind: 'cancelled', label: 'Återkallad', text: `${sourceLabel} har återkallat beskedet` });
  else if (next.status !== prev.status && next.status === 'ended') out.push({ kind: 'ended', label: 'Avslutad', text: 'Händelsen är avslutad' });
  if (prev.level && next.level && prev.level !== next.level) {
    const up = (LEVEL_RANK[next.level] ?? 0) > (LEVEL_RANK[prev.level] ?? 0);
    const word = (l: string) => (l === 'VMA' ? 'VMA' : `${LEVEL_WORD[l] ?? l} varning`);
    out.push({ kind: 'level', label: up ? 'Höjd nivå' : 'Sänkt nivå', text: `${up ? 'Höjd' : 'Sänkt'} till ${word(next.level)}, tidigare ${LEVEL_WORD[prev.level] ?? prev.level}` });
  }
  if (!sameMinute(prev.validTo, next.validTo) && next.validTo) {
    out.push({ kind: 'validity', label: 'Ändrad giltighet', text: prev.validTo ? `Gäller nu till ${changeTime(next.validTo, ref)}, tidigare ${changeTime(prev.validTo, ref)}` : `Gäller till ${changeTime(next.validTo, ref)}` });
  } else if (!sameMinute(prev.validFrom, next.validFrom) && next.validFrom) {
    out.push({ kind: 'validity', label: 'Ändrad giltighet', text: prev.validFrom ? `Gäller nu från ${changeTime(next.validFrom, ref)}, tidigare ${changeTime(prev.validFrom, ref)}` : `Gäller från ${changeTime(next.validFrom, ref)}` });
  }
  if (prev.areaLabel && next.areaLabel && normText(prev.areaLabel) !== normText(next.areaLabel)) {
    out.push({ kind: 'area', label: 'Ändrat område', text: `Gäller nu ${next.areaLabel}, tidigare ${prev.areaLabel}` });
  }
  if (!out.length && (instructionChanged(prev.description, next.description) || normText(prev.headline) !== normText(next.headline))) {
    out.push({ kind: 'text', label: 'Ny text', text: `${sourceLabel} har uppdaterat beskedet` });
  }
  return out;
}

/**
 * What changed from `prev` to `next`, most important first. `ref` is "now" for short times ("16:30"
 * today, "28 nov 16:30" another day). A first version (no `prev`) has no changes.
 */
export function describeRevisionChanges(prev: RevisionFacts | null, next: RevisionFacts, opts: { sourceLabel: string; ref?: string | null }): EventChange[] {
  if (!prev) return [];
  const ref = opts.ref ?? next.recordedAt;
  if (next.outage) return outageChanges(prev, next, ref);
  return warningChanges(prev, next, ref, opts.sourceLabel);
}

/** Newest first, each with its changes against the version before it. */
export function buildEventHistory(revisions: RevisionFacts[], opts: { sourceLabel: string; ref?: string | null }): EventRevision[] {
  const ordered = [...revisions].sort((a, b) => a.version - b.version);
  return ordered
    .map((r, i) => ({ ...r, changes: describeRevisionChanges(ordered[i - 1] ?? null, r, opts) }))
    .reverse();
}
