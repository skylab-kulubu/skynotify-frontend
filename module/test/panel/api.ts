import type { TestApi } from '@skylab-kulubu/panel-modul/test';

/** Made-up answers of the SkyNotify API; `?api=` in the test panel's address picks one of these. */
const lists = Array.from({ length: 30 }, (_, n) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  name: `Örnek liste ${n + 1}`,
  description: null,
  created_at: '2026-09-23T06:00:00Z',
  updated_at: '2026-09-23T06:00:00Z',
  source: 'internal',
}));
const group = { ...lists[0], id: '00000000-0000-4000-8000-0000000000ff', name: 'Örnek ekip', description: '/UYELER/ORNEK', source: 'keycloak' };

const access = (can: Record<string, boolean>) => ({ entry: 'roles', can, team_seat: null });
const reader = access({ 'list.read': true });

/** One page as the API gives it: internal lists sliced, every group after them, the count in a header. */
function page(path: string) {
  const query = new URL(path, 'https://api.invalid').searchParams;
  const rows = [...lists.slice(Number(query.get('_start')), Number(query.get('_end'))), group];
  return Response.json(rows, { headers: { 'X-Total-Count': String(lists.length + 1) } });
}

const unavailable = () => Response.json({ title: 'Service Unavailable', status: 503 }, { status: 503 });

const isAccess = (path: string) => path === '/v1/me/access';
const isLists = (path: string) => path.startsWith('/v1/mailing_lists?');

export const ANSWERS: Record<string, () => TestApi> = {
  full: () => (path) => (isAccess(path) ? reader : isLists(path) ? page(path) : undefined),
  empty: () => (path) => (isAccess(path) ? reader : isLists(path) ? Response.json(null, { headers: { 'X-Total-Count': '0' } }) : undefined),
  closed: () => (path) => (isAccess(path) ? access({ 'list.read': false }) : undefined),
  // Each address fails once, then answers
  flaky: () => {
    const asked = new Set<string>();
    return (path) => {
      if (!asked.has(path)) {
        asked.add(path);
        return unavailable();
      }
      return ANSWERS.full()(path, {});
    };
  },
};
