import { describe, expect, it } from 'vitest';
import { buildEventHistory, describeRevisionChanges, instructionChanged, noticeTimeLabel, type RevisionFacts } from '../src';

const base: RevisionFacts = {
  version: 1, recordedAt: '2026-11-29T12:10:00.000Z', sourceIssuedAt: null, status: 'active',
  headline: 'Oplanerat strömavbrott – Ellevio', description: null, areaLabel: null, level: null, validFrom: null, validTo: null,
  outage: {
    utility: 'electricity', noticeKind: 'outage', kind: 'unplanned', state: 'ongoing', restoredInferred: false,
    plannedStart: null, plannedEnd: null, actualStart: '2026-11-29T11:40:00.000Z', estimatedRestore: '2026-11-29T13:00:00.000Z', restoredAt: null, operatorName: 'Ellevio',
  },
};
const at = (version: number, patch: Partial<RevisionFacts['outage'] & object>, rest: Partial<RevisionFacts> = {}): RevisionFacts =>
  ({ ...base, ...rest, version, outage: { ...base.outage!, ...patch } });

describe('what changed between two notices', () => {
  it('says the new and the previous estimated end, and whether it was extended', () => {
    const [change] = describeRevisionChanges(base, at(2, { estimatedRestore: '2026-11-29T15:30:00.000Z' }), { sourceLabel: 'Ellevio' });
    expect(change).toEqual({ kind: 'restore_time', label: 'Förlängd', text: 'Ny beräknad sluttid 16:30, tidigare 14:00' });
  });

  it('reads two moved end times in a row in the right order, newest first', () => {
    const history = buildEventHistory([
      at(3, { estimatedRestore: '2026-11-29T16:30:00.000Z' }),
      base,
      at(2, { estimatedRestore: '2026-11-29T15:30:00.000Z' }),
    ], { sourceLabel: 'Ellevio' });
    expect(history.map((r) => r.version)).toEqual([3, 2, 1]);
    expect(history[0]!.changes[0]!.text).toBe('Ny beräknad sluttid 17:30, tidigare 16:30');
    expect(history[1]!.changes[0]!.text).toBe('Ny beräknad sluttid 16:30, tidigare 14:00');
    expect(history[2]!.changes).toEqual([]);
  });

  it('keeps a confirmed restoration apart from a notice that vanished from the operator', () => {
    const confirmed = describeRevisionChanges(base, at(2, { state: 'restored' }, { headline: 'Strömmen är tillbaka enligt Ellevio' }), { sourceLabel: 'Ellevio' });
    const vanished = describeRevisionChanges(base, at(2, { state: 'restored', restoredInferred: true }, { headline: 'Strömmen är troligen tillbaka – avbrottet visas inte längre hos Ellevio' }), { sourceLabel: 'Ellevio' });
    expect(confirmed[0]).toMatchObject({ kind: 'restored', label: 'Återställd' });
    expect(vanished[0]).toMatchObject({ kind: 'vanished', label: 'Visas inte längre' });
  });

  it('shows a changed water instruction although the notice kind is the same', () => {
    const water = (v: number, text: string): RevisionFacts => ({ ...at(v, { utility: 'water', noticeKind: 'boil_water', operatorName: 'Norrvatten' }), description: text });
    const changes = describeRevisionChanges(water(1, 'Koka vattnet före dryck.'), water(2, 'Koka vattnet före dryck och matlagning. Gäller Kista och Husby.'), { sourceLabel: 'Norrvatten' });
    expect(changes.map((c) => c.kind)).toEqual(['instruction']);
    expect(changes[0]!.text).toBe('Norrvatten har ändrat sitt besked');
  });

  it('describes a raised SMHI warning and a longer validity', () => {
    const yellow: RevisionFacts = { ...base, outage: null, headline: 'Gul varning – vind', level: 'Yellow', validTo: '2026-11-29T17:00:00.000Z' };
    const orange: RevisionFacts = { ...yellow, version: 2, level: 'Orange', validTo: '2026-11-29T20:00:00.000Z' };
    const changes = describeRevisionChanges(yellow, orange, { sourceLabel: 'SMHI' });
    expect(changes.map((c) => c.text)).toEqual(['Höjd till orange varning, tidigare gul', 'Gäller nu till 21:00, tidigare 18:00']);
  });
});

describe('instruction rule', () => {
  it('treats a spelling fix as the same notice and new advice as a new one', () => {
    expect(instructionChanged('Koka vattnet före dryck.', 'Koka vatnet före dryck.')).toBe(false);
    expect(instructionChanged('Koka vattnet före dryck.', 'Koka  vattnet före dryck')).toBe(false);
    expect(instructionChanged('Koka vattnet före dryck.', 'Drick inte vattnet.')).toBe(true);
    expect(instructionChanged('Vattnet stängs av kl 9.', 'Vattnet stängs av kl 11.')).toBe(true);
    expect(instructionChanged('Rekommendationen gäller.', 'Rekommendationen gäller inte längre.')).toBe(true);
    expect(instructionChanged(null, 'Koka vattnet.')).toBe(true);
    expect(instructionChanged('Koka vattnet.', null)).toBe(false);
  });
});

describe('notice time', () => {
  it('names the source time when known and otherwise when it was registered', () => {
    expect(noticeTimeLabel({ ...base, sourceIssuedAt: '2026-11-29T12:10:00.000Z' }, 'utility_outages', base.recordedAt)).toBe('Nätbolagets besked 13:10');
    expect(noticeTimeLabel(base, 'utility_outages', base.recordedAt)).toBe('Registrerat 13:10');
  });
});
