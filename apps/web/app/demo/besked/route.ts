import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_NOTICE_STEPS } from '@fastighetsradar/domain/fixtures';
import { demoEnabled } from '@/lib/data/portfolio';
import { DEMO_STEP_COOKIE, demoStepValue } from '@/lib/demo/size';

/**
 * Demo only (docs/plans/handelseflode-granskning.md): delivers the demo event's next stored notice, so
 * an update can arrive while a notice is being read or acknowledged. POST = next notice; GET
 * `?steg=0` starts over and returns to the overview. Never used for live data; off in production.
 */
const options = { path: '/demo', sameSite: 'lax' as const, httpOnly: true };

export async function POST() {
  if (!demoEnabled() || process.env.NODE_ENV === 'production') return new NextResponse('Not found', { status: 404 });
  const jar = await cookies();
  const step = Math.min(demoStepValue(jar.get(DEMO_STEP_COOKIE)?.value, DEMO_NOTICE_STEPS) + 1, DEMO_NOTICE_STEPS);
  jar.set(DEMO_STEP_COOKIE, String(step), options);
  return NextResponse.json({ step, last: step >= DEMO_NOTICE_STEPS });
}

export async function GET(req: NextRequest) {
  if (!demoEnabled() || process.env.NODE_ENV === 'production') return new NextResponse('Not found', { status: 404 });
  const step = demoStepValue(req.nextUrl.searchParams.get('steg'), DEMO_NOTICE_STEPS);
  const res = NextResponse.redirect(new URL('/demo/overview', req.url));
  if (step) res.cookies.set(DEMO_STEP_COOKIE, String(step), options);
  else res.cookies.delete({ name: DEMO_STEP_COOKIE, path: '/demo' });
  return res;
}
