export const devices = ['Studio', 'Builder', 'Lab'] as const;
export const sources = ['Agent session', 'Browser visit', 'Network event'] as const;

export type Activity = {
  id: number;
  ts: string;
  device: string;
  source: string;
  title: string;
  detail: string;
};

export type UsageDay = {
  day: string;
  requests: number;
  fresh: number;
  cache_read: number;
  cache_write: number;
  output: number;
};

const scenarios = [
  { device: devices[0], agent: 'Codex', task: 'Atlas search', page: 'https://docs.example.org/atlas/search', note: 'Reviewed the search index docs and added a fixture for phrase matching.' },
  { device: devices[1], agent: 'Claude Code', task: 'Atlas release', page: 'https://builds.example.org/atlas/releases', note: 'Ran the release build and confirmed that all integration checks passed.' },
  { device: devices[2], agent: 'Gemini CLI', task: 'Peer routing', page: 'https://lab.example.org/network/routing', note: 'Compared direct and relayed paths during a simulated network handoff.' },
] as const;

const range = (length: number) => Array.from({ length }, (_, index) => index);

export const usage = range(14).flatMap((day) =>
  scenarios.map(({ device }, index) => {
    const requests = 8 + (day * 13 + index * 11) % 39;
    return {
      device,
      day: new Date(Date.UTC(2026, 1, day + 1)).toISOString().slice(0, 10),
      requests,
      fresh: requests * (720 + index * 83),
      cache_read: requests * (2140 + (day % 5) * 380),
      cache_write: requests * (150 + index * 42),
      output: requests * (360 + (day % 3) * 98),
    };
  }),
);

export const activities: Activity[] = usage.flatMap(({ day, requests }, index) => {
  const { device, agent, task, page, note } = scenarios[index % scenarios.length];
  const hour = String(10 + index % scenarios.length).padStart(2, '0');
  const rows = [
    { title: `${task} · ${agent}`, detail: `${note} ${requests} requests recorded on ${device}.` },
    { title: `${task} documentation`, detail: `Opened ${page}` },
    { title: `Connected to ${new URL(page).hostname}`, detail: `Observed a synthetic connection after opening the ${task} page.` },
  ];
  return rows.map((row, offset) => ({
    ...row, id: index * 3 + offset + 1, ts: `${day}T${hour}:${12 - offset}:00Z`, device, source: sources[offset],
  }));
}).sort((a, b) => b.ts.localeCompare(a.ts) || b.id - a.id);

export const pageSize = 15;

export function activityFilters(params: URLSearchParams) {
  const offset = Number(params.get('offset') ?? 0);
  return {
    q: (params.get('q') ?? '').trim().toLowerCase().slice(0, 120),
    device: params.get('device') ?? '',
    source: params.get('source') ?? '',
    offset: Number.isSafeInteger(offset) && offset > 0 ? Math.min(offset, 1000) : 0,
  };
}

export function activityPage(rows: Activity[], offset: number) {
  return { rows: rows.slice(0, pageSize), next: rows.length > pageSize ? offset + pageSize : null };
}

export type ActivityPage = ReturnType<typeof activityPage>;

export function sampleActivity(params: URLSearchParams) {
  const { device, source, q, offset } = activityFilters(params);
  const rows = activities.filter((row) =>
    (!device || row.device === device) &&
    (!source || row.source === source) &&
    `${row.title} ${row.detail}`.toLowerCase().includes(q)
  );
  return activityPage(rows.slice(offset, offset + pageSize + 1), offset);
}

export function sampleUsage(device: string): UsageDay[] {
  const days = new Map<string, UsageDay>();
  for (const row of usage) {
    if (device && row.device !== device) continue;
    const day = days.get(row.day) ?? { day: row.day, requests: 0, fresh: 0, cache_read: 0, cache_write: 0, output: 0 };
    day.requests += row.requests;
    day.fresh += row.fresh;
    day.cache_read += row.cache_read;
    day.cache_write += row.cache_write;
    day.output += row.output;
    days.set(row.day, day);
  }
  return [...days.values()];
}
