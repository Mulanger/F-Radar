import { notFound } from 'next/navigation';
import { DEMO_NOTICE_STEPS, demoNoticeRevisions } from '@fastighetsradar/domain/fixtures';
import { EventPageView } from '@/components/alerts/EventPage';
import { loadDemoEventPage, requestedDemoSize, requestedDemoStep } from '@/lib/data/portfolio';

export const metadata = { title: 'Demo · Händelse · FastighetsRadar' };

type Params = { params: Promise<{ eventId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : null);

/** Same page as live, built from the demo feed – opened at the notice the card showed (`besked`). */
export default async function DemoEventRoute({ params, searchParams }: Params) {
  const id = decodeURIComponent((await params).eventId);
  const query = await searchParams;
  const step = await requestedDemoStep();
  const r = await loadDemoEventPage(await requestedDemoSize(), id, step);
  if (r.status !== 'ok') notFound();
  // Only an event with notices still to come offers to deliver the next one (development builds only).
  const more = process.env.NODE_ENV !== 'production' && step < DEMO_NOTICE_STEPS
    && (demoNoticeRevisions(id, step)?.revisions.length ?? 0) < (demoNoticeRevisions(id, DEMO_NOTICE_STEPS)?.revisions.length ?? 0);
  return <EventPageView page={r.page} focus={one(query.besked)} via={one(query.via)} demoNext={more ? '/demo/besked' : null} />;
}
