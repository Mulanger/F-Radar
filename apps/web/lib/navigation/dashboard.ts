const sections = {
  overview: 'Översikt',
  properties: 'Fastigheter',
  alerts: 'Larm',
  profile: 'Profil',
  acknowledgements: 'Kvitteringar',
} as const;

export type DashboardSection = keyof typeof sections;
export type ReturnTarget = { href: string; label: string };

export function dashboardSection(value: string | null | undefined): DashboardSection | undefined {
  return value && Object.hasOwn(sections, value) ? value as DashboardSection : undefined;
}

export function sectionTarget(basePath: string, section: DashboardSection): ReturnTarget {
  return { href: `${basePath}/${section}`, label: sections[section] };
}

export function propertyHref(basePath: string, id: string, from?: DashboardSection) {
  const path = `${basePath}/properties/${encodeURIComponent(id)}`;
  return from ? `${path}?via=${from}` : path;
}

/**
 * The page of exactly the notice a feed card shows (docs/plans/handelseflode-granskning.md, Fas 1): its
 * event, with the row that was clicked (`besked`) and where the person came from (`via`). A row without
 * an event opens a page of its own.
 */
export function eventHref(basePath: string, row: { id: string; eventId?: string | null }, from?: DashboardSection) {
  const query = new URLSearchParams();
  if (row.eventId) query.set('besked', row.id);
  if (from) query.set('via', from);
  const q = query.toString();
  return `${basePath}/alerts/${encodeURIComponent(row.eventId ?? row.id)}${q ? `?${q}` : ''}`;
}

export function propertySmsHref(id: string, propertyFrom?: DashboardSection) {
  const query = new URLSearchParams({ property: id, via: 'property' });
  if (propertyFrom) query.set('propertyVia', propertyFrom);
  return `/sms-rules?${query}`;
}

type RecordedReturn = { href: string; previous: string };
let pending: RecordedReturn | undefined;

function currentHref() {
  return window.location.pathname + window.location.search;
}

function savedReturn(): RecordedReturn | undefined {
  const state = window.history.state?.fastighetsradarReturn;
  return state?.href === currentHref() ? state : undefined;
}

export function recordDashboardDeparture(href: string, replacesChild = false) {
  const previous = replacesChild ? savedReturn()?.previous : currentHref();
  pending = previous && previous !== href ? { href, previous } : undefined;
  window.addEventListener('popstate', clearPending, { once: true });
}

function clearPending() {
  pending = undefined;
}

export function completeDashboardArrival() {
  if (!pending || pending.href !== currentHref()) return;
  window.history.replaceState({ ...window.history.state, fastighetsradarReturn: pending }, '');
  clearPending();
}

export function canReturnThroughHistory(href: string) {
  const previous = savedReturn()?.previous;
  return href.includes('?') ? previous === href : previous?.split('?')[0] === href;
}
