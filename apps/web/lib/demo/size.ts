/**
 * Size of the demo test portfolio (docs/plans/skalning.md, Fas 0). `/demo/…?n=500` stores the size in
 * a cookie (see proxy.ts) so it follows the user between demo pages; `?n=0` returns to the
 * original eight properties. Only the gated `/demo` dashboard reads it – never live data – and only
 * outside production builds (see `requestedDemoSize`).
 */
export const DEMO_SIZE_PARAM = 'n';
export const DEMO_SIZE_COOKIE = 'fr_demo_size';

/** Digits only and above zero; the loader clamps it to the supported range. */
export function demoSizeParam(raw: string | null): string | null {
  return raw !== null && /^\d{1,5}$/.test(raw) && Number(raw) > 0 ? String(Number(raw)) : null;
}

/**
 * How many of the demo's later notices have been delivered (docs/plans/handelseflode-granskning.md):
 * "Demo: ta emot nästa besked" on the event page raises it, so an update can arrive while a notice is
 * being read. `/demo/besked?steg=0` starts over. Demo only; never read for live data.
 */
export const DEMO_STEP_COOKIE = 'fr_demo_besked';
export function demoStepValue(raw: string | null | undefined, max: number): number {
  const n = raw && /^\d{1,2}$/.test(raw) ? Number(raw) : 0;
  return Math.min(Math.max(n, 0), max);
}
