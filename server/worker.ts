// The backup server, for Cloudflare Workers with a D1 database.
// Everything it stores was encrypted on someone's phone. It never receives a recovery code or a key,
// so nobody who runs this server, or breaks into it, can read a backup.

interface Result<T> { results: T[]; meta: { size_after?: number; changes?: number } }
interface Statement { bind(...values: (string | number)[]): Statement; all<T>(): Promise<Result<T>> }
export interface Env {
  DB: { prepare(sql: string): Statement; batch<T>(list: Statement[]): Promise<Result<T>[]> };
  /** Web addresses allowed to use this server, separated by commas. */
  ORIGINS: string;
  /** Random text that keeps the daily visitor marks from being traced back to an internet address. */
  SALT: string;
}

const KEEP = 5; // backups per person
const MOST_TEXT = 1_900_000; // characters in one backup. D1 takes rows of up to 2 MB.
const GAP = 5_000; // milliseconds between two backups of one person
const NEW_A_DAY = 40; // new people from one internet address. Mobile networks share one address between many phones.
const SAVES_A_DAY = 400; // backups from one internet address
const TEXT_A_DAY = 30_000_000; // characters from one internet address, so nobody can fill the database in an afternoon
const FULL = 440_000_000; // bytes. The free database holds 500 MB, and people already here can keep saving.
const ROOM_WHEN_FULL = 50_000; // characters a backup may grow by once the database is nearly full
const FORGET = 730 * 86_400_000; // backups nobody has touched for two years

const encoder = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const hash = async (text: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

interface Visit { made: number; saved: number; sent: number }
/**
 * What counts as one connection. An IPv6 address changes its second half freely, so only the first half counts.
 * Some connections own thousands of those, so the wider network has a limit too, ten times as high.
 */
export function networks(address: string): { name: string; times: number }[] {
  if (!address.includes(':')) return [{ name: address, times: 1 }];
  const [head = '', tail] = address.toLowerCase().split('::');
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const all = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  const first = (n: number) => all.slice(0, n).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
  return [{ name: first(4), times: 1 }, { name: `${first(3)}/48`, times: 10 }];
}

/** Reads what was sent, but stops as soon as it's too big. */
async function readUpTo(request: Request, most: number): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > most) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > most) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
}

export async function handle(request: Request, env: Env, now = Date.now()): Promise<Response> {
  const origin = request.headers.get('origin') ?? '';
  const known = env.ORIGINS.split(',').includes(origin);
  const headers: Record<string, string> = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'origin', ...(known ? { 'access-control-allow-origin': origin } : {}) };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json' } });
  const no = (status: number, error: string) => reply(status, { error });

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'GET, PUT, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' } });
  const path = new URL(request.url).pathname;
  if (path === '/' || path === '/health') return reply(200, { ok: true, service: 'Kharchly cloud backup' });
  if (!known) return no(403, 'origin');

  const match = /^\/v1\/([0-9a-f]{32})(?:\/(\d{1,15}))?$/.exec(path);
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!match || !token) return no(404, 'missing');
  const vault = match[1]!, at = match[2] === undefined ? null : Number(match[2]);
  const auth = await hash(token);
  const found = await env.DB.prepare('SELECT auth FROM vaults WHERE id = ?').bind(vault).all<{ auth: string }>();
  const owner = found.results[0];
  // A wrong key gets the same answer as a backup that doesn't exist.
  if (owner && owner.auth !== auth) return no(404, 'missing');

  if (request.method === 'PUT' && at === null) {
    const text = await readUpTo(request, MOST_TEXT);
    if (text === null) return no(413, 'big');
    if (text.length < 40 || !/^k1\.[A-Za-z0-9+/]+={0,2}$/.test(text)) return no(400, 'form');

    // Near the end of the space, only people already here can save, and their backups can't grow by much.
    let keep = KEEP;
    if ((found.meta.size_after ?? 0) > FULL) {
      if (!owner) return no(507, 'full');
      const last = await env.DB.prepare('SELECT size FROM backups WHERE vault = ? ORDER BY at DESC LIMIT 1').bind(vault).all<{ size: number }>();
      if (text.length > (last.results[0]?.size ?? 0) + ROOM_WHEN_FULL) return no(507, 'full');
      keep = 2;
    }

    // Limits for each connection. Looking first costs little when someone is already over.
    const day = new Date(now).toISOString().slice(0, 10);
    const marks = await Promise.all(networks(request.headers.get('cf-connecting-ip') ?? '').map(async ({ name, times }) => ({ who: (await hash(`${env.SALT}|${day}|${name}`)).slice(0, 32), times })));
    const over = (v: Visit | undefined, times: number) => v !== undefined && (v.saved > SAVES_A_DAY * times || v.sent > TEXT_A_DAY * times || v.made > NEW_A_DAY * times);
    const add = (v: Visit | undefined): Visit => ({ made: (v?.made ?? 0) + (owner ? 0 : 1), saved: (v?.saved ?? 0) + 1, sent: (v?.sent ?? 0) + text.length });
    const seen = await env.DB.batch<Visit>(marks.map((m) => env.DB.prepare('SELECT made, saved, sent FROM visits WHERE who = ?').bind(m.who)));
    if (marks.some((m, i) => over(add(seen[i]?.results[0]), m.times))) return no(429, 'busy');
    // Then count, and go by the number that comes back. Many requests at the same moment can't all slip under the limit.
    const counted = await env.DB.batch<Visit>(marks.map((m) => env.DB.prepare('INSERT INTO visits (who, day, made, saved, sent) VALUES (?1, ?2, ?3, 1, ?4) ON CONFLICT (who) DO UPDATE SET made = made + ?3, saved = saved + 1, sent = sent + ?4 RETURNING made, saved, sent').bind(m.who, day, owner ? 0 : 1, text.length)));
    if (marks.some((m, i) => over(counted[i]?.results[0], m.times))) return no(429, 'busy');

    // The first line takes this person's turn, and only one request can have it. The rest does nothing without it.
    const [turn] = await env.DB.batch<{ id: string }>([
      env.DB.prepare('INSERT INTO vaults (id, auth, created, updated) VALUES (?1, ?2, ?3, ?3) ON CONFLICT (id) DO UPDATE SET updated = excluded.updated WHERE auth = excluded.auth AND updated <= excluded.updated - ?4 RETURNING id').bind(vault, auth, now, GAP),
      env.DB.prepare('INSERT OR IGNORE INTO backups (vault, at, size, body) SELECT ?1, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM vaults WHERE id = ?1 AND auth = ?2 AND updated = ?3)').bind(vault, auth, now, text.length, text),
      env.DB.prepare('DELETE FROM backups WHERE vault = ?1 AND at NOT IN (SELECT at FROM backups WHERE vault = ?1 ORDER BY at DESC LIMIT ?2)').bind(vault, keep),
    ]);
    if (!turn?.results.length) return no(429, 'soon');
    return reply(200, { at: now });
  }
  if (!owner) return no(404, 'missing');

  if (request.method === 'GET' && at === null) {
    const list = await env.DB.prepare('SELECT at, size FROM backups WHERE vault = ? ORDER BY at DESC').bind(vault).all<{ at: number; size: number }>();
    return reply(200, { backups: list.results });
  }
  if (request.method === 'GET') {
    const row = await env.DB.prepare('SELECT body FROM backups WHERE vault = ? AND at = ?').bind(vault, at!).all<{ body: string }>();
    return row.results[0] ? new Response(row.results[0].body, { headers: { ...headers, 'content-type': 'text/plain' } }) : no(404, 'missing');
  }
  if (request.method === 'DELETE' && at === null) {
    await env.DB.batch([env.DB.prepare('DELETE FROM backups WHERE vault = ?').bind(vault), env.DB.prepare('DELETE FROM vaults WHERE id = ?').bind(vault)]);
    return reply(200, { ok: true });
  }
  return no(405, 'method');
}

/** Runs once a day. */
export async function tidy(env: Env, now = Date.now()): Promise<void> {
  const old = now - FORGET;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM visits WHERE day < ?').bind(new Date(now).toISOString().slice(0, 10)),
    env.DB.prepare('DELETE FROM backups WHERE vault IN (SELECT id FROM vaults WHERE updated < ?)').bind(old),
    env.DB.prepare('DELETE FROM vaults WHERE updated < ?').bind(old),
  ]);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try { return await handle(request, env); } catch (e) {
      console.error(e);
      const origin = request.headers.get('origin') ?? '';
      return new Response('{"error":"server"}', { status: 500, headers: { 'content-type': 'application/json', ...(env.ORIGINS.split(',').includes(origin) ? { 'access-control-allow-origin': origin } : {}) } });
    }
  },
  async scheduled(_event: unknown, env: Env): Promise<void> { await tidy(env); },
};
