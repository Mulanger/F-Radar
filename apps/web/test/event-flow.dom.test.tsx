// @vitest-environment jsdom
/**
 * Händelseflödet (docs/plans/handelseflode-granskning.md): the event page opens the notice that was
 * clicked, says what changed, acknowledges exactly the properties in view, keeps the notice being read
 * when a new one arrives, and still works for ended events and rows without a stored history.
 */
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { EventPage, PropertySnapshot } from '@fastighetsradar/domain';
import { demoPortfolio, scaleDemoPortfolio, DEMO_COUNTY_WARNING_EVENT_ID, DEMO_OUTAGE_EVENT_ID, DEMO_WIND_ENDED_EVENT_ID, applyDemoNotices } from '@fastighetsradar/domain/fixtures';
import { demoEventPage } from '@/lib/demo/event-page';
import { EventPageView } from '@/components/alerts/EventPage';

const scaled = scaleDemoPortfolio(demoPortfolio, 100);
const mocks = vi.hoisted(() => ({ refresh: vi.fn(), portfolio: null as unknown }));
vi.mock('next/link', () => ({ default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...props} /> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), refresh: mocks.refresh }), usePathname: () => '/alerts/x', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/maps/PortfolioMap', () => ({ PortfolioMap: ({ list, legend }: { list: unknown[]; legend: Array<{ label: string; n: number }> }) => <div data-testid="map">{list.length} på kartan · {legend.map((l) => `${l.label} ${l.n}`).join(' · ')}</div> }));
vi.mock('@/lib/state/dashboard-state', () => ({ useDashboard: () => {
  const p = (mocks.portfolio ?? scaled) as typeof scaled;
  return { portfolio: p, mode: 'live', basePath: '', refresh: mocks.refresh, openProperty: vi.fn(),
    property: (id: string) => p.properties.find((s: PropertySnapshot) => s.property.id === id) };
} }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); mocks.portfolio = null; });

const live = (page: EventPage): EventPage => ({ ...page, event: { ...page.event, origin: 'live' } });

describe('acknowledging the properties in view (Fas 1)', () => {
  it('searches 12 houses of which 4 are acknowledged and acknowledges exactly the other 8', async () => {
    const base = live(demoEventPage(scaled, DEMO_COUNTY_WARNING_EVENT_ID)!);
    // 12 houses named "Sjöstaden Kaj …"; four of them already acknowledged.
    const hits = base.properties.filter((p) => p.name.startsWith('Sjöstaden Kaj'));
    expect(hits).toHaveLength(13);
    const twelve = hits.slice(0, 12).map((p) => p.propertyId);
    const acked = new Set(twelve.slice(0, 4));
    const page: EventPage = { ...base, properties: base.properties
      .filter((p) => !p.name.startsWith('Sjöstaden Kaj') || twelve.includes(p.propertyId))
      .map((p) => (acked.has(p.propertyId) ? { ...p, acknowledgedAt: base.generatedAt } : p)) };
    const save = vi.fn(async (_url: string, init: RequestInit) => {
      const { changeIds } = JSON.parse(String(init.body)) as { changeIds: string[] };
      return Response.json({ changes: changeIds.map((changeId) => ({ changeId, at: page.generatedAt })) });
    });
    vi.stubGlobal('fetch', save);
    render(<EventPageView page={page} />);
    expect(screen.getByRole('button', { name: `Kvittera alla ${page.properties.length - 4}: ${page.event.title}` })).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'sjöstaden kaj' } });
    const button = await screen.findByRole('button', { name: `Kvittera 8 fastigheter i urvalet: ${page.event.title}` });
    expect(button.textContent).toBe('Kvittera 8');
    expect(screen.getByText('8 av 12 träffar väntar på kvittering')).toBeTruthy();
    fireEvent.click(button);
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const sent = (JSON.parse(String(save.mock.calls.find((c) => c[0] === '/api/app/feed/acknowledgements/batch')![1].body)) as { changeIds: string[] }).changeIds;
    const expected = page.properties.filter((p) => twelve.includes(p.propertyId) && !acked.has(p.propertyId)).map((p) => p.changeId);
    expect(sent.sort()).toEqual(expected.sort());
  });

  it('keeps the houses affected now apart from those affected earlier, also on the map', () => {
    const base = live(demoEventPage(demoPortfolio, DEMO_OUTAGE_EVENT_ID)!);
    const page: EventPage = { ...base, properties: base.properties.map((p, i) => ({ ...p, matched: i !== 0 })) };
    render(<EventPageView page={page} />);
    expect(screen.getByRole('button', { name: 'Berörs nu · 2' }).getAttribute('aria-pressed')).toBe('true');
    const list = screen.getByRole('region', { name: 'Fastighetslista' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Tidigare berörda · 1' }));
    expect(within(screen.getByRole('region', { name: 'Fastighetslista' })).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Visa på karta' }));
    expect(screen.getByTestId('map').textContent).toBe('3 på kartan · Berörs nu 2 · Tidigare berörd 1');
  });
});

describe('what changed, newest first (Fas 2)', () => {
  it('says the new end time first, shows the facts and keeps the earlier notices in order', () => {
    const page = live(demoEventPage(demoPortfolio, DEMO_OUTAGE_EVENT_ID)!);
    render(<EventPageView page={page} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Oplanerat strömavbrott – Ellevio');
    expect(screen.getByText('Ny beräknad sluttid 16:30, tidigare 14:00').closest('p')?.textContent).toBe('Förlängd Ny beräknad sluttid 16:30, tidigare 14:00');
    expect(screen.getByText('Registrerat 13:10')).toBeTruthy();
    const facts = screen.getByRole('region', { name: 'Meddelande från källan' });
    expect(within(facts).getByText('Beräknad sluttid').nextElementSibling?.textContent).toBe('16:30');
    const history = screen.getByRole('region', { name: 'Tidigare besked' });
    expect(within(history).getAllByRole('listitem')).toHaveLength(1);
    expect(within(history).getByText('Nätbolagets besked 12:14')).toBeTruthy();
  });

  it('reads two moved end times in a row in the right order', () => {
    const page = live(demoEventPage({ ...demoPortfolio, feed: applyDemoNotices(demoPortfolio.feed, 1) }, DEMO_OUTAGE_EVENT_ID, 1)!);
    render(<EventPageView page={page} />);
    expect(screen.getByText('Ny beräknad sluttid 17:30, tidigare 16:30')).toBeTruthy();
    const history = within(screen.getByRole('region', { name: 'Tidigare besked' })).getAllByRole('listitem');
    expect(history.map((li) => li.querySelector('p')?.textContent)).toEqual(['Ny beräknad sluttid 16:30, tidigare 14:00', 'Första beskedet från Ellevio']);
  });

  it('keeps the notice being read when a new one arrives, and the new one waits for acknowledgement', async () => {
    const first = live(demoEventPage(demoPortfolio, DEMO_OUTAGE_EVENT_ID)!);
    const next = live(demoEventPage({ ...demoPortfolio, feed: applyDemoNotices(demoPortfolio.feed, 1) }, DEMO_OUTAGE_EVENT_ID, 1)!);
    const save = vi.fn(async (url: string, init: RequestInit) => {
      if (!url.includes('acknowledgements')) return new Response(null, { status: 204 });
      const { changeIds } = JSON.parse(String(init.body)) as { changeIds: string[] };
      return Response.json({ changes: changeIds.map((changeId) => ({ changeId, at: first.generatedAt })) });
    });
    vi.stubGlobal('fetch', save);
    const { rerender } = render(<EventPageView page={first} />);
    fireEvent.click(screen.getByRole('button', { name: `Kvittera alla 3: ${first.event.title}` }));
    // The next notice arrives while the first is being acknowledged.
    rerender(<EventPageView page={next} />);
    expect(screen.getByText('Ny beräknad sluttid 16:30, tidigare 14:00')).toBeTruthy();
    const arrived = screen.getByText(/^Nytt besked/).closest('[role="status"]')!;
    expect(arrived.textContent).toContain('Nytt besked 14:28: Ny beräknad sluttid 17:30, tidigare 16:30');
    await vi.waitFor(() => expect(screen.getByText('Alla kvitterade')).toBeTruthy());
    const acked = (JSON.parse(String(save.mock.calls.find((c) => String(c[0]).includes('batch'))![1].body)) as { changeIds: string[] }).changeIds;
    expect(acked.every((id) => id.endsWith('~v2'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Visa senaste beskedet' }));
    expect(screen.getByText('Ny beräknad sluttid 17:30, tidigare 16:30')).toBeTruthy();
    expect(screen.getByRole('button', { name: `Kvittera alla 3: ${next.event.title}` })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });
});

describe('every row opens something useful (Fas 1)', () => {
  it('shows an ended warning as ended, without asking for acknowledgement', () => {
    render(<EventPageView page={live(demoEventPage(demoPortfolio, DEMO_WIND_ENDED_EVENT_ID)!)} />);
    expect(screen.getAllByText('Avslutad').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Kvittera/ })).toBeNull();
    expect(screen.getByText('SMHI:s besked 08:25')).toBeTruthy();
  });

  it('opens a row whose source event has no stored history with what its row says', () => {
    const row = demoPortfolio.feed.find((f) => f.title.startsWith('Risk för frost'))!;
    const page = live(demoEventPage(demoPortfolio, row.eventId!)!);
    render(<EventPageView page={page} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(row.title);
    expect(screen.getByText('Registrerat 09:02')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Tidigare besked' })).toBeNull();
  });

  it('keeps the headline and offers a new try when the notice could not be fetched', () => {
    mocks.portfolio = demoPortfolio;
    const row = demoPortfolio.feed[0]!;
    render(<EventPageView page={null} reason="Larmtjänsten går inte att nå." focus={row.id} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(row.title);
    expect(screen.getByText('Beskedet kunde inte hämtas just nu.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('returns to the list it came from', () => {
    render(<EventPageView page={live(demoEventPage(demoPortfolio, DEMO_OUTAGE_EVENT_ID)!)} via="overview" />);
    expect(screen.getByRole('link', { name: 'Tillbaka till Översikt' }).getAttribute('href')).toBe('/overview');
  });
});
