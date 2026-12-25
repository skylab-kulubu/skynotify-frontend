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

/** One page as the API gives it: internal lists sliced, every group after them, the count in a header. */
function page(path: string) {
  const query = new URL(path, 'https://api.invalid').searchParams;
  const rows = [...lists.slice(Number(query.get('_start')), Number(query.get('_end'))), group];
  return Response.json(rows, { headers: { 'X-Total-Count': String(lists.length + 1) } });
}

const unavailable = () => Response.json({ title: 'Service Unavailable', status: 503 }, { status: 503 });

const RECORD = /^\/v1\/mailing_lists\/([0-9a-f-]+)(\/recipients)?(?:\?|$)/;

/** Who may read the lists, and the lists with nobody on them. */
const full: TestApi = (path) => {
  if (path === '/v1/me/access') return access({ 'list.read': true });
  if (path.startsWith('/v1/mailing_lists?')) return page(path);
  const [, id, recipients] = RECORD.exec(path) ?? [];
  return recipients ? [] : lists.find((list) => list.id === id);
};

export const ANSWERS: Record<string, () => TestApi> = {
  full: () => full,
  closed: () => (path) => (path === '/v1/me/access' ? access({}) : undefined),
  // The test says what the person may do, and changes it while the page is open
  changing: () => (path, init) =>
    path === '/v1/me/access' ? access((window as unknown as { can: Record<string, boolean> }).can) : full(path, init),
  // The first question fails, whatever it is; then it answers
  flaky: () => {
    let failed = false;
    return (path, init) => {
      if (failed) return full(path, init);
      failed = true;
      return unavailable();
    };
  },
};
