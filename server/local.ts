// Runs the backup server on this computer, with an ordinary SQLite file in place of D1. For tests.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handle, type Env } from './worker.ts';

export function localEnv(origins: string, file = ':memory:'): Env & { sql: DatabaseSync } {
  const sql = new DatabaseSync(file);
  sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  let queue: Promise<unknown> = Promise.resolve();
  const size = () => { const n = (p: string) => Object.values(sql.prepare(`PRAGMA ${p}`).get() as object)[0] as number; return n('page_count') * n('page_size'); };
  const prepare = (text: string, values: (string | number)[] = []): any => ({
    bind: (...v: (string | number)[]) => prepare(text, v),
    all: async () => ({ results: sql.prepare(text).all(...values), meta: { size_after: size() } }),
  });
  return {
    sql, ORIGINS: origins, SALT: 'only for tests',
    DB: {
      prepare: (text) => prepare(text),
      // One batch at a time, as in D1.
      batch: (list: any[]): Promise<any> => {
        const job = queue.then(async () => {
          sql.exec('BEGIN');
          try { const out = []; for (const s of list) out.push(await s.all()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; }
        });
        queue = job.catch(() => {});
        return job;
      },
    },
  };
}

if (process.argv[1]?.endsWith('local.ts')) {
  const port = Number(process.env['PORT'] ?? 8788);
  const env = localEnv(process.env['ORIGINS'] ?? 'http://localhost:4173');
  let clock: number | null = null; // tests move the time with /clock/<milliseconds>
  createServer(async (req, res) => {
    if (req.url!.startsWith('/clock/')) { clock = Number(req.url!.slice(7)); res.end('ok'); return; }
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    const init: RequestInit = { method: req.method!, headers: req.headers as Record<string, string> };
    if (chunks.length) init.body = Buffer.concat(chunks);
    const out = await handle(new Request(`http://localhost:${port}${req.url}`, init), env, clock ?? Date.now());
    res.writeHead(out.status, Object.fromEntries(out.headers)).end(Buffer.from(await out.arrayBuffer()));
  }).listen(port, () => console.log(`Backup server is at http://localhost:${port}/`));
}
