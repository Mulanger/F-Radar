// @vitest-environment jsdom
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { demoPortfolio } from '@fastighetsradar/domain/fixtures';
import type { PropertySnapshot } from '@fastighetsradar/domain';
import { buildOverviewVM, groupFeedRows } from '@/lib/view-models/overview';
import { buildDetailVM } from '@/lib/view-models/detail';
import { MobilePortfolioOverview } from '@/components/mobile/MobilePortfolioOverview';
import { PropertyIndex } from '@/components/properties/PropertyIndex';
import { MobileWeatherChart } from '@/components/mobile/MobileWeatherChart';
import { MobileNavigation } from '@/components/mobile/MobileNavigation';
import { MobileKPIs } from '@/components/mobile/MobileKPIs';
import { PortfolioKPIs } from '@/components/dashboard/PortfolioKPIs';
import { MonitoringStatus } from '@/components/dashboard/MonitoringStatus';

const mocks = vi.hoisted(() => ({ setGroup: vi.fn(), search: "", matchMobile: true, path: '/demo/overview' }));
vi.mock('next/navigation', () => ({ usePathname: () => mocks.path, useSearchParams: () => new URLSearchParams(mocks.search) }));
vi.mock('next/link', () => ({ default: ({ href, onNavigate: _onNavigate, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { onNavigate?: unknown }) => <a href={href} {...props} /> }));
vi.mock('@/components/three/ThreeScene', () => ({ ThreeScene: () => <div data-testid="three-scene" /> }));
vi.mock('@/components/maps/PortfolioMap', () => ({ PortfolioMap: () => <div data-testid="portfolio-map" /> }));
vi.mock('@/components/properties/PropertyEditorHost', () => ({ usePropertyEditor: () => ({ enabled: false, openCreate: vi.fn() }) }));
vi.mock('@/lib/state/dashboard-state', () => ({ useDashboard: () => ({
  portfolio: demoPortfolio, mode: 'demo', ready: true, basePath: '/demo',
  group: 'all', setGroup: mocks.setGroup, openProperty: vi.fn(),
  isSmsOn: (s: PropertySnapshot) => s.sms.enabled, isRuleOn: (_id: string, fallback: boolean) => fallback,
}) }));

const ui = { ready: true, group: 'all', isSmsOn: (s: PropertySnapshot) => s.sms.enabled, isRuleOn: (_id: string, fallback: boolean) => fallback };
const vm = buildOverviewVM(demoPortfolio, ui);
beforeEach(() => {
  mocks.matchMobile = true;
  mocks.path = '/demo/overview';
  mocks.search = '';
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', () => ({ matches: mocks.matchMobile, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each(['desktop', 'mobile'])('shows properties without coverage diagnostics in the %s overview', (layout) => {
  expect(demoPortfolio.utilityCoverage?.length).toBeGreaterThan(0);
  render(layout === 'desktop'
    ? <MonitoringStatus vm={vm} onOpen={() => {}} expanded={false} onToggleFull={() => {}} />
    : <MobilePortfolioOverview vm={vm} />);
  expect(screen.getAllByRole('link').some((el) => el.textContent?.includes(demoPortfolio.properties[0]!.property.name))).toBe(true);
  expect(document.body.innerHTML).not.toMatch(/bevakas för \d+ av|källhälsa|kommunalt VA|publicerar inget/i);
});

it.each(['desktop', 'mobile'])('shows distinct alert events for the chosen group in the %s KPI', (layout) => {
  const sample = demoPortfolio.properties[0]!;
  const warning = sample.warnings[0]!;
  const portfolio = {
    ...demoPortfolio,
    properties: Array.from({ length: 300 }, (_, i) => ({
      ...sample,
      property: { ...sample.property, id: `property-${i}`, groupIds: [i === 299 ? 'outer' : 'inner'] },
      warnings: [{ ...warning, externalId: '100:1' }, ...(i === 299 ? [{ ...warning, externalId: '101:1' }] : [])],
      activeAlertCount: i === 299 ? 2 : 1,
    })),
  };
  const build = (group: string) => buildOverviewVM(portfolio, { ...ui, group });
  const kpis = (current: typeof vm) => layout === 'desktop' ? <PortfolioKPIs vm={current} /> : <MobileKPIs vm={current} alertsHref="/demo/alerts" />;
  const all = build('all');
  expect(all.rows.find((row) => row.id === 'property-299')?.alerts).toBe(2);
  const { rerender } = render(kpis(all));
  expect(screen.getByText('Aktiva larm').parentElement?.textContent).toBe('2Aktiva larm');
  rerender(kpis(build('inner')));
  expect(screen.getByText('Aktiva larm').parentElement?.textContent).toBe('1Aktiva larm');
});

it.each(['desktop overview', 'mobile overview', 'desktop property list', 'mobile property list'])(
  'shows the rain time with one shared radar credit in the %s',
  (surface) => {
    mocks.matchMobile = surface.startsWith('mobile');
    const overview = mocks.matchMobile
      ? <MobilePortfolioOverview vm={vm} />
      : <MonitoringStatus vm={vm} onOpen={vi.fn()} expanded={false} onToggleFull={vi.fn()} />;
    render(surface.endsWith('overview') ? overview : <PropertyIndex />);
    expect(screen.getByText(/^(Regn|Nederbörd) om ~25 min$/)).toBeTruthy();
    expect(screen.queryByText(/om ~25 min · MET Norway/)).toBeNull();
    const credit = screen.getByRole('link', { name: 'CC BY 4.0' });
    expect(credit.getAttribute('href')).toBe('https://creativecommons.org/licenses/by/4.0/');
    expect(credit.parentElement?.textContent).toContain('MET Norway · bearbetad av FastighetsRadar');
  },
);

describe('mobile portfolio overview', () => {
  it('scrolls long event and property lists inside their cards instead of expanding them, without SMS controls', () => {
    render(<MobilePortfolioOverview vm={vm} />);
    const feed = screen.getByRole('region', { name: 'Händelseflöde' });
    const status = screen.getByRole('region', { name: 'Bevakningsstatus' });
    // One card per event: the outage over three houses is one card (handelseflode-granskning.md).
    const cards = groupFeedRows(vm.feed).length;
    expect(cards).toBeLessThan(vm.feed.length);
    const feedScroll = within(feed).getByRole('region', { name: `Händelser, ${cards} st – scrolla för fler` });
    expect(within(feedScroll).getAllByRole('article')).toHaveLength(cards);
    expect(within(feedScroll).getAllByRole('heading', { level: 3 }).every((h) => h.querySelector('a')?.getAttribute('href')?.startsWith('/demo/alerts/'))).toBe(true);
    expect(within(feed).queryByRole('button', { name: /Visa alla/ })).toBeNull();
    // Property links only; the attribution link is a separate source link.
    const statusScroll = within(status).getByRole('region', { name: 'Fastigheter, 8 st – scrolla för fler' });
    expect(within(statusScroll).getAllByRole('link').filter(a => a.getAttribute('href')?.startsWith('/demo/properties/'))).toHaveLength(8);
    expect(within(status).queryByRole('button', { name: /Visa alla/ })).toBeNull();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
  });

  it('keeps the 3D scene and warning summary in the same card, with all properties shown', () => {
    render(<MobilePortfolioOverview vm={vm} />);
    expect(screen.getByRole('img', { name: '5 av 8 fastigheter att bevaka. 3D-illustration.' })).toBeTruthy();
    expect(screen.getByText(/^Högst: Augustendal Brygga/)).toBeTruthy();
    expect(screen.getByTestId('three-scene')).toBeTruthy();
    expect(screen.queryByRole('tablist', { name: 'Fastighetsgrupp' })).toBeNull();
    const risk = screen.getByRole('region', { name: 'Portföljens risköversikt' });
    expect(within(risk).getByRole('img', { name: /SMS-larm .*aktiverat/ })).toBeTruthy();
    expect(within(risk).queryByRole('switch')).toBeNull();
    const warnings = within(risk).getByRole('button', { name: /VMA och 3 andra varningar.*Visa varningar/ });
    expect(warnings.getAttribute('data-level')).toBe('VMA');
    vi.spyOn(warnings, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 300, 300, 60));
    fireEvent.click(warnings);
    const preview = within(risk).getByRole('region', { name: 'Officiella varningar' });
    expect(within(preview).getAllByRole('listitem')).toHaveLength(4);
    expect(within(preview).getByText('Gul varning · Nacka · Värmdö')).toBeTruthy();
    expect(within(preview).getByText('Gul varning · Stockholm · Innerstaden')).toBeTruthy();
    expect(within(preview).getByRole('link', { name: 'Gå till Larm' }).getAttribute('href')).toBe('/demo/alerts');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(within(risk).queryByRole('region', { name: 'Officiella varningar' })).toBeNull();
    const feed = screen.getByRole('region', { name: 'Händelseflöde' });
    // The headline opens the notice, the property name the property.
    const first = within(feed).getAllByRole('article')[0]!;
    expect(within(first).getByRole('link', { name: vm.feed[0]!.title }).getAttribute('href')).toBe(`/demo/alerts/${vm.feed[0]!.eventId}?${new URLSearchParams({ besked: vm.feed[0]!.id, via: 'overview' })}`);
    expect(within(first).getByRole('link', { name: vm.feed[0]!.prop }).getAttribute('href')).toBe(`/demo/properties/${vm.feed[0]!.propertyId}?via=overview`);
  });

  it('keeps a long warning list keyboard-scrollable with the Larm link outside the scrolling area', () => {
    const warnings = Array.from({ length: 25 }, (_, i) => ({ ...vm.warningPreview[0]!, id: `warning-${i}`, title: `Varning ${i + 1}` }));
    render(<MobilePortfolioOverview vm={{ ...vm, warningPreview: warnings }} />);
    const trigger = screen.getByRole('button', { name: /Visa varningar/ });
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 300, 300, 60));
    fireEvent.click(trigger);
    const preview = screen.getByRole('region', { name: 'Officiella varningar' });
    const list = within(preview).getByRole('list');
    Object.defineProperties(list, { scrollHeight: { value: 1150 }, clientHeight: { value: 228 } });
    fireEvent.scroll(list);
    expect(list.getAttribute('tabindex')).toBe('0');
    expect(list.getAttribute('aria-label')).toBe('25 varningar – scrolla för fler');
    expect(within(list).getAllByRole('listitem')).toHaveLength(25);
    expect(within(list).queryByRole('link')).toBeNull();
    expect(within(preview).getByRole('link', { name: 'Gå till Larm' }).getAttribute('href')).toBe('/demo/alerts');
  });

  it('keeps missing source data distinct from zero and an assessed low risk', () => {
    const unavailable = { ...vm, avail: { ...vm.avail, alerts: false, weather: false, warnings: false }, hero: { ...vm.hero, status: { ...vm.hero.status, n: null, fill: 0, headline: 'Status kan inte bedömas' } } };
    render(<MobilePortfolioOverview vm={unavailable} />);
    expect(screen.getByRole('img', { name: 'Status kan inte bedömas. 3D-illustration.' })).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ej ansluten').length).toBeGreaterThan(0);
  });
});

describe('mobile property list', () => {
  it('combines search and status filtering, sorts by Swedish name, and clears empty results', () => {
    render(<PropertyIndex />);
    const search = screen.getByRole('searchbox', { name: 'Sök fastighet, adress eller område' });
    fireEvent.change(search, { target: { value: 'bromma' } });
    expect(screen.getByRole('status').textContent).toBe('1 fastighet');
    const propertyLinks = () => screen.getAllByRole('link', { name: /Risk|Temp/ });
    expect(propertyLinks()).toHaveLength(1);
    expect(propertyLinks()[0]!.textContent).toContain('Ulvsunda Lager');
    fireEvent.click(screen.getByRole('button', { name: 'Kritisk 1' }));
    expect(screen.getByText('Inga fastigheter matchar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Rensa filter' }));
    expect(propertyLinks()).toHaveLength(8);
    fireEvent.change(screen.getByRole('combobox', { name: /Sortera/ }), { target: { value: 'name' } });
    expect(propertyLinks()[0]!.textContent).toContain('Arenastaden Hus C');
  });

  it('shows the desktop list and restores its filters after leaving the route', () => {
    mocks.matchMobile = false;
    const view = render(<PropertyIndex />);
    expect(screen.getByRole('table', { name: 'Bevakningsstatus per fastighet' })).toBeTruthy();
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'Ulvsunda' } });
    view.unmount();
    render(<PropertyIndex />);
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('Ulvsunda');
    expect(screen.queryByText('Götgården')).toBeNull();
    expect(screen.getByText('Ulvsunda Lager')).toBeTruthy();
  });
});

it('mobile navigation links to the profile and marks the current page', () => {
  mocks.path = '/demo/properties/demo-ulvsunda-lager';
  const { rerender } = render(<MobileNavigation />);
  expect(screen.getByRole('link', { name: 'Fastigheter' }).getAttribute('aria-current')).toBe('location');
  expect(screen.getByRole('link', { name: /Larm/ }).getAttribute('href')).toBe('/demo/alerts');
  expect(screen.getByRole('link', { name: 'Profil' }).getAttribute('href')).toBe('/demo/profile');
  expect(screen.queryByRole('button', { name: /inställningar/i })).toBeNull();
  mocks.path = '/demo/profile';
  rerender(<MobileNavigation />);
  expect(screen.getByRole('link', { name: 'Profil' }).getAttribute('aria-current')).toBe('page');
  mocks.path = '/demo/acknowledgements';
  mocks.search = 'via=profile';
  rerender(<MobileNavigation />);
  expect(screen.getByRole('link', { name: 'Profil' }).getAttribute('aria-current')).toBe('location');
  mocks.search = 'via=alerts';
  rerender(<MobileNavigation />);
  expect(screen.getByRole('link', { name: /Larm/ }).getAttribute('aria-current')).toBe('location');
});

it('mobile forecast switches metrics through the dashboard state', () => {
  const snapshot = demoPortfolio.properties[0]!;
  const detail = buildDetailVM(demoPortfolio, snapshot, { ready: true, metric: 'temp', smsOn: true, isRuleOn: ui.isRuleOn });
  const onMetric = vi.fn();
  render(<MobileWeatherChart d={detail} onMetric={onMetric} />);
  expect(screen.getByRole('img', { name: 'Prognosdiagram: Temperatur' })).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: 'Nederbörd' }));
  expect(onMetric).toHaveBeenCalledWith('rain');
});
