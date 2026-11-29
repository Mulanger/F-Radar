import { notFound, redirect } from 'next/navigation';
import { EventPageView } from '@/components/alerts/EventPage';
import { loadLiveEventByChange, loadLiveEventPage } from '@/lib/data/portfolio';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHANGE = /^chg-\d{1,18}$/;
type Params = { params: Promise<{ eventId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : null);

export async function generateMetadata({ params }: Params) {
  const id = decodeURIComponent((await params).eventId);
  const r = UUID.test(id) ? await loadLiveEventPage(id) : CHANGE.test(id) ? await loadLiveEventByChange(id) : null;
  return { title: `${r?.status === 'ok' ? r.page.event.title : 'Händelse'} · FastighetsRadar` };
}

/**
 * One event over the organization's properties (docs/plans/skalning.md, Fas 2 / S-09), opened at the
 * notice the card showed (`besked`), with the way back (`via`) – docs/plans/handelseflode-granskning.md.
 * A feed row without an event ("chg-123") opens a page of its own; one with an event goes to the event.
 */
export default async function EventRoute({ params, searchParams }: Params) {
  const id = decodeURIComponent((await params).eventId);
  const query = await searchParams;
  const via = one(query.via);
  const focus = one(query.besked);
  if (CHANGE.test(id)) {
    const r = await loadLiveEventByChange(id);
    if (r.status === 'not_found') notFound();
    if (r.status === 'ok' && r.eventId) redirect(`/alerts/${encodeURIComponent(r.eventId)}?${new URLSearchParams({ besked: id, ...(via ? { via } : {}) })}`);
    return <EventPageView page={r.status === 'ok' ? r.page : null} reason={r.status === 'unavailable' ? r.reason : undefined} focus={id} via={via} />;
  }
  if (!UUID.test(id)) notFound();
  const r = await loadLiveEventPage(id);
  if (r.status === 'not_found') notFound();
  return <EventPageView page={r.status === 'ok' ? r.page : null} reason={r.status === 'unavailable' ? r.reason : undefined} focus={focus} via={via} />;
}
