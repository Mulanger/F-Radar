import { NextResponse, type NextRequest } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { internalApi } from '@/lib/server/internal-api';
import { isSameOrigin, readBoundedText, RequestBodyTimeout, RequestBodyTooLarge } from '@/lib/server/request-security';

/**
 * Backend-for-frontend proxy: browser → /api/app/<path> → Fastify /v1/<path>.
 *
 *  - Only allowlisted paths/methods are forwarded (no open proxy).
 *  - The Clerk session token is attached server-side; the browser never talks to Fastify.
 *  - State-changing requests must be same-origin (CSRF defence in addition to SameSite cookies).
 *  - Organization context comes from the verified token inside Fastify, never from the client.
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ROUTES: Array<{ pattern: RegExp; methods: string[]; maxBody?: number }> = [
  { pattern: /^notifications$/, methods: ['GET'] },
  { pattern: /^notifications\/(categories|activity|usage)$/, methods: ['GET'] },
  { pattern: /^notifications\/(rules|recipients)$/, methods: ['GET', 'POST'] },
  { pattern: new RegExp(`^notifications/(rules|recipients)/${UUID}$`), methods: ['PATCH','DELETE'] },
  { pattern: new RegExp(`^notifications/rules/${UUID}/(preview|test)$`), methods: ['POST'] },
  { pattern: new RegExp(`^notifications/recipients/${UUID}/verification(/complete)?$`), methods: ['POST'] },
  { pattern: new RegExp(`^notifications/properties/${UUID}$`), methods: ['PATCH'] },
  { pattern: /^feed\/acknowledgements$/, methods: ['GET', 'POST'] },
  { pattern: /^feed\/acknowledgements\/batch$/, methods: ['POST'] },
  { pattern: /^feed\/acknowledgements\/export$/, methods: ['GET'] },
  { pattern: /^feed\/acknowledgements\/[1-9]\d{0,17}\/undo$/, methods: ['POST'] },
  { pattern: /^feed\/(reads|alarm-reads)$/, methods: ['POST'] },
  // The event page: opening a notice marks that version read; a retry loads it again (handelseflode-granskning.md).
  { pattern: new RegExp(`^events/${UUID}/read$`), methods: ['POST'] },
  { pattern: new RegExp(`^events/${UUID}$`), methods: ['GET'] },
  { pattern: /^events\/by-change\/(chg-)?\d{1,18}$/, methods: ['GET'] },
  { pattern: /^settings$/, methods: ['GET', 'PATCH'] },
  { pattern: /^legal\/acceptance$/, methods: ['GET', 'POST'] },
  { pattern: /^me$/, methods: ['GET'] },
  { pattern: /^portfolio$/, methods: ['GET'] },
  { pattern: /^portfolio\/(summary|rows|nowcast)$/, methods: ['GET'] },
  { pattern: new RegExp(`^properties/${UUID}/(snapshot|forecast|warnings|events|environment|flood|activity|event-map)$`), methods: ['GET'] },
  { pattern: new RegExp(`^properties/${UUID}/event-map/${UUID}$`), methods: ['GET'] },
  { pattern: /^sources\/status$/, methods: ['GET'] },
  { pattern: /^changes$/, methods: ['GET'] },
  { pattern: /^stream$/, methods: ['GET'] },
  { pattern: /^properties$/, methods: ['GET', 'POST'] },
  { pattern: /^properties\/import$/, methods: ['POST'] },
  { pattern: /^properties\/position-review$/, methods: ['GET'] },
  { pattern: /^property-groups$/, methods: ['GET', 'POST'], maxBody: 512 * 1024 },
  { pattern: new RegExp(`^property-groups/${UUID}$`), methods: ['PATCH', 'DELETE'] },
  // A group's members: up to 10 000 property ids (~390 kB).
  { pattern: new RegExp(`^property-groups/${UUID}/properties$`), methods: ['PUT'], maxBody: 512 * 1024 },
  { pattern: new RegExp(`^properties/${UUID}$`), methods: ['GET', 'PATCH', 'DELETE'] },
  { pattern: /^geocoding\/suggestions$/, methods: ['GET'] },
];

function problem(status: number, title: string) {
  return NextResponse.json({ type: 'about:blank', title, status }, { status, headers: { 'content-type': 'application/problem+json', 'cache-control': 'no-store' } });
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const path = (await ctx.params).path.join('/');
  const route = ROUTES.find((r) => r.pattern.test(path));
  if (!route) return problem(404, 'Not Found');
  if (!route.methods.includes(req.method)) return problem(405, 'Method Not Allowed');
  if (req.method !== 'GET' && !isSameOrigin(req)) return problem(403, 'Cross-origin request rejected');

  const { userId, getToken } = await auth();
  if (!userId) return problem(401, 'Unauthorized');
  const token = await getToken();
  if (!token) return problem(401, 'Unauthorized');

  const search = req.nextUrl.search;
  let body: string | undefined;
  try {
    if (req.method !== 'GET' && req.method !== 'DELETE') body = await readBoundedText(req, route.maxBody ?? 64 * 1024);
  } catch (err) {
    return problem(err instanceof RequestBodyTooLarge ? 413 : err instanceof RequestBodyTimeout ? 408 : 400, 'Request body rejected');
  }
  let upstream: Response;
  try {
    upstream = await internalApi(`/v1/${path}${search}`, {
      method: req.method,
      token,
      body,
      headers: path === 'stream' ? { accept: 'text/event-stream' } : body ? { 'content-type': 'application/json' } : undefined,
      signal: req.signal,
    });
  } catch {
    if (req.signal.aborted) return new NextResponse(null, { status: 499 });
    return problem(502, 'API unavailable');
  }
  const headers = new Headers({ 'cache-control': 'no-store' });
  const ct = upstream.headers.get('content-type');
  if (ct) headers.set('content-type', ct);
  // Live stream (SSE): pass the body through unbuffered; it ends when either side disconnects.
  if (path === 'stream' && upstream.ok && ct?.startsWith('text/event-stream')) {
    headers.set('x-accel-buffering', 'no');
    return new Response(upstream.body, { status: 200, headers });
  }
  return new NextResponse(upstream.status === 204 ? null : await upstream.arrayBuffer(), { status: upstream.status, headers });
}

export const dynamic = 'force-dynamic';
export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };
