// The backup server, for Cloudflare Workers with a D1 database.
// Everything it stores was encrypted on someone's phone. It never receives a recovery code or a key,
// so nobody who runs this server, or breaks into it, can read a backup.

interface Result<T> { results: T[]; meta: { size_after?: number; changes?: number } }
interface Statement { bind(...values: (string | number)[]): Statement; all<T>(): Promise<Result<T>>; run(): Promise<Result<unknown>> }
export interface Env {
  DB: { prepare(sql: string): Statement; batch(list: Statement[]): Promise<Result<unknown>[]> };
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
const FORGET = 730 * 86_400_000; // backups nobody has touched for two years

const encoder = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const hash = async (text: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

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

    const day = new Date(now).toISOString().slice(0, 10);
    const who = (await hash(`${env.SALT}|${day}|${request.headers.get('cf-connecting-ip') ?? ''}`)).slice(0, 32);
    const [seen, newest] = await Promise.all([
      env.DB.prepare('SELECT made, saved, sent FROM visits WHERE who = ?').bind(who).all<{ made: number; saved: number; sent: number }>(),
      env.DB.prepare('SELECT at FROM backups WHERE vault = ? ORDER BY at DESC LIMIT 1').bind(vault).all<{ at: number }>(),
    ]);
    const visit = seen.results[0] ?? { made: 0, saved: 0, sent: 0 };
    if (visit.saved >= SAVES_A_DAY || visit.sent + text.length > TEXT_A_DAY || (!owner && visit.made >= NEW_A_DAY)) return no(429, 'busy');
    const last = newest.results[0]?.at ?? 0;
    if (now - last < GAP) return no(429, 'soon');
    if (!owner && (found.meta.size_after ?? 0) > FULL) return no(507, 'full');

    await env.DB.batch([
      owner ? env.DB.prepare('UPDATE vaults SET updated = ? WHERE id = ?').bind(now, vault) : env.DB.prepare('INSERT INTO vaults (id, auth, created, updated) VALUES (?, ?, ?, ?)').bind(vault, auth, now, now),
      env.DB.prepare('INSERT INTO backups (vault, at, size, body) VALUES (?, ?, ?, ?)').bind(vault, now, text.length, text),
      env.DB.prepare('DELETE FROM backups WHERE vault = ?1 AND at NOT IN (SELECT at FROM backups WHERE vault = ?1 ORDER BY at DESC LIMIT ?2)').bind(vault, KEEP),
      env.DB.prepare('INSERT INTO visits (who, day, made, saved, sent) VALUES (?1, ?2, ?3, 1, ?4) ON CONFLICT (who) DO UPDATE SET made = made + ?3, saved = saved + 1, sent = sent + ?4').bind(who, day, owner ? 0 : 1, text.length),
    ]);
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
