// @vitest-environment jsdom
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { demoPortfolio } from '@fastighetsradar/domain/fixtures';
import type { FeedItem, Portfolio } from '@fastighetsradar/domain';
import { DashboardStateProvider } from '@/lib/state/dashboard-state';
import { useFeedReads } from '@/lib/state/feed-reads';
import { MobileAlerts } from '@/components/mobile/MobileAlerts';
import { MobileNavigation } from '@/components/mobile/MobileNavigation';

/**
 * The red badge at Larm (docs/plans/handelseflode-granskning.md, Fas 3): visiting the list marks
 * nothing as read. Opening a notice reads exactly its version; a later escalation is unread again.
 */
const nav = vi.hoisted(() => ({ pathname: '/overview', router: { refresh: vi.fn(), push: vi.fn(), back: vi.fn(), replace: vi.fn() } }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname, useRouter: () => nav.router, useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({ default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...props} /> }));
vi.mock('@/lib/design/use-mobile-dashboard', () => ({ useAndroidNavigation: () => false }));
beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); nav.pathname = '/overview'; nav.router.refresh.mockClear(); });

const EVENT = '0b9f1d2c-3e4f-4a5b-8c6d-7e8f9a0b1c2d';
const alarm: FeedItem = {
  id: 'chg-2', eventId: EVENT, eventVersion: 1, propertyId: demoPortfolio.properties[0]!.property.id,
  publishedAt: demoPortfolio.generatedAt, sourceLabel: 'SMHI', sourceId: 'smhi_warnings', severity: 'warning',
  title: 'Kraftigt snöfall', origin: 'live', ackRequired: true, unreadAlarmId: 'chg-1', unread: true,
};

/** Stands in for the event page: opening it reads the version it shows. */
function OpenNotice({ version }: { version: number }) {
  const reads = useFeedReads();
  return <button type="button" onClick={() => reads.markRead(EVENT, version, { changeId: 'chg-2' })}>Öppna beskedet</button>;
}

function view(alarms: FeedItem[], version = 1) {
  const portfolio: Portfolio = { ...demoPortfolio, feed: [], activeAlarms: alarms };
  return <DashboardStateProvider mode="live" basePath="" portfolio={portfolio}>
    <MobileNavigation />
    {nav.pathname === '/alerts' && <MobileAlerts />}
    <OpenNotice version={version} />
  </DashboardStateProvider>;
}

it('keeps the badge on a visit to Larm and clears it when the notice is opened, until a later escalation', async () => {
  const post = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', post);
  const { rerender } = render(view([alarm]));
  expect(screen.getByLabelText('1 olästa larm')).toBeTruthy();

  nav.pathname = '/alerts';
  rerender(view([alarm]));
  expect(screen.getByRole('button', { name: 'Kvittera: Kraftigt snöfall' })).toBeTruthy();
  expect(screen.getByLabelText('1 olästa larm')).toBeTruthy();
  expect(screen.getByText('Oläst')).toBeTruthy();
  expect(post).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Öppna beskedet' }));
  await waitFor(() => expect(screen.queryByLabelText('1 olästa larm')).toBeNull());
  expect(screen.queryByText('Oläst')).toBeNull();
  expect(post).toHaveBeenCalledWith(`/api/app/events/${EVENT}/read`, expect.objectContaining({ method: 'POST', body: JSON.stringify({ version: 1 }) }));
  // The acknowledgement still waits: reading is not acknowledging.
  expect(screen.getByRole('button', { name: 'Kvittera: Kraftigt snöfall' })).toBeTruthy();

  const escalated = { ...alarm, id: 'chg-3', unreadAlarmId: 'chg-3', eventVersion: 2 };
  rerender(view([escalated]));
  expect(screen.getByLabelText('1 olästa larm')).toBeTruthy();
});
