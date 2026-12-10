import { SQL } from 'bun';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { example } from '../src/example';
import type { NetSnapshot } from '../src/logic';
import { activities, activityFilters, activityPage, pageSize, usage } from '../src/sample';
import type { Activity, UsageDay } from '../src/sample';

export async function openDemo() {
  const backend = process.env.DEMO_DB ?? 'sqlite';
  if (backend !== 'sqlite' && backend !== 'postgres') throw new Error('Unsupported demo database');

  const filename = process.env.DEMO_SQLITE_FILE ?? '../.openprism/demo.sqlite';
  if (backend === 'sqlite') await mkdir(dirname(filename), { recursive: true });
  const db = backend === 'sqlite'
    ? new SQL({ adapter: 'sqlite', filename })
    : new SQL({ adapter: 'postgres', hostname: 'postgres', database: 'openprism', username: 'openprism', password: 'openprism-demo' });

  await db.begin(async (tx) => {
    await tx`CREATE TABLE IF NOT EXISTS demo_network (id INTEGER PRIMARY KEY, snapshot TEXT NOT NULL)`;
    await tx`CREATE TABLE IF NOT EXISTS demo_activity (
      id INTEGER PRIMARY KEY, ts TEXT NOT NULL, device TEXT NOT NULL, source TEXT NOT NULL,
      title TEXT NOT NULL, detail TEXT NOT NULL
    )`;
    await tx`CREATE INDEX IF NOT EXISTS demo_activity_recent ON demo_activity (ts DESC, id DESC)`;
    await tx`CREATE TABLE IF NOT EXISTS demo_usage (
      device TEXT NOT NULL, day TEXT NOT NULL, requests INTEGER NOT NULL, fresh INTEGER NOT NULL,
      cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL, output INTEGER NOT NULL,
      PRIMARY KEY (device, day)
    )`;
    await tx`INSERT INTO demo_network (id, snapshot) VALUES (1, ${JSON.stringify(example)}) ON CONFLICT (id) DO NOTHING`;
    await tx`INSERT INTO demo_activity ${tx(activities)} ON CONFLICT (id) DO NOTHING`;
    await tx`INSERT INTO demo_usage ${tx(usage)} ON CONFLICT (device, day) DO NOTHING`;
  });

  return {
    async health() {
      await db`SELECT 1`;
      return { database: backend };
    },
    async network(): Promise<NetSnapshot> {
      const [row] = await db`SELECT snapshot FROM demo_network WHERE id = 1`;
      return JSON.parse(row.snapshot);
    },
    async activity(params: URLSearchParams) {
      const { q, device, source, offset } = activityFilters(params);
      const pattern = `%${q.replace(/[!%_]/g, '!$&')}%`;
      const rows: Activity[] = await db`
        SELECT id, ts, device, source, title, detail FROM demo_activity
        WHERE (${device} = '' OR device = ${device}) AND (${source} = '' OR source = ${source})
          AND LOWER(title || ' ' || detail) LIKE ${pattern} ESCAPE '!'
        ORDER BY ts DESC, id DESC LIMIT ${pageSize + 1} OFFSET ${offset}
      `;
      return activityPage(rows, offset);
    },
    async usage(device: string): Promise<UsageDay[]> {
      return db`
        SELECT day, CAST(SUM(requests) AS INTEGER) AS requests, CAST(SUM(fresh) AS INTEGER) AS fresh,
          CAST(SUM(cache_read) AS INTEGER) AS cache_read, CAST(SUM(cache_write) AS INTEGER) AS cache_write,
          CAST(SUM(output) AS INTEGER) AS output
        FROM demo_usage WHERE (${device} = '' OR device = ${device})
        GROUP BY day ORDER BY day
      `;
    },
  };
}
