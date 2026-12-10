import { Fragment, useCallback, useState } from 'react';
import { getActivity, getUsage } from './data';
import { matchSegments } from './matchSegments';
import { devices, pageSize, sources } from './sample';
import { useDemoQuery } from './useDemoQuery';

export function DemoError({ retry }: { retry: () => void }) {
  return <div className="demo-status" role="alert">Could not load the demo data. <button onClick={retry}>Retry</button></div>;
}

function DeviceFilter({ value, onChange }: { value: string; onChange: (device: string) => void }) {
  return <label>Device<select value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">All devices</option>
    {devices.map((device) => <option key={device}>{device}</option>)}
  </select></label>;
}

function Highlight({ text, query }: { text: string; query: string }) {
  return matchSegments(text, query).map(({ text: part, hit }, index) =>
    hit ? <mark key={index}>{part}</mark> : <Fragment key={index}>{part}</Fragment>
  );
}

const activityTime = new Intl.DateTimeFormat('en', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short',
});

export function ActivityView() {
  const [query, setQuery] = useState('');
  const [device, setDevice] = useState('');
  const [source, setSource] = useState('');
  const [offset, setOffset] = useState(0);
  const q = query.trim();
  const key = new URLSearchParams({ q, device, source, offset: String(offset) }).toString();
  const load = useCallback((signal: AbortSignal) => getActivity(new URLSearchParams(key), signal), [key]);
  const { data, error, retry } = useDemoQuery(load, key);

  return <section aria-label="Activity timeline">
    <div className="demo-filters">
      <label className="search">Search activity<input type="search" placeholder="Try Atlas or routing" value={query} maxLength={120} onChange={(event) => {
        setQuery(event.target.value);
        setOffset(0);
      }} /></label>
      <DeviceFilter value={device} onChange={(value) => { setDevice(value); setOffset(0); }} />
      <label>Source<select value={source} onChange={(event) => { setSource(event.target.value); setOffset(0); }}>
        <option value="">All sources</option>
        {sources.map((source) => <option key={source}>{source}</option>)}
      </select></label>
    </div>
    {error ? <DemoError retry={retry} /> : !data ? <p className="demo-status" role="status">Loading activity…</p> :
      data.rows.length === 0 ? <p className="demo-status" role="status">No matching activity.</p> :
      <>
        <div className="activity-list">
          {data.rows.map((row) => <details key={row.id}>
            <summary>
              <div className="event-title"><strong><Highlight text={row.title} query={q} /></strong><span>{row.device} · {row.source}</span></div>
              <time dateTime={row.ts}>{activityTime.format(new Date(row.ts))}</time>
            </summary>
            <p><Highlight text={row.detail} query={q} /></p>
          </details>)}
        </div>
        {(offset > 0 || data.next !== null) && <div className="demo-pagination">
          <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous</button>
          <span>{offset + 1}–{offset + data.rows.length}</span>
          <button disabled={data.next === null} onClick={() => setOffset(data.next ?? 0)}>Next</button>
        </div>}
      </>}
  </section>;
}

const number = new Intl.NumberFormat('en');
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
const shortDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const day = (value: string) => shortDay.format(new Date(value));
const inputTokens = (row: { fresh: number; cache_read: number; cache_write: number }) => row.fresh + row.cache_read + row.cache_write;

export function UsageView() {
  const [device, setDevice] = useState('');
  const load = useCallback((signal: AbortSignal) => getUsage(device, signal), [device]);
  const { data, error, retry } = useDemoQuery(load, device);
  const totals = data?.reduce((sum, row) => ({
    requests: sum.requests + row.requests,
    tokens: sum.tokens + inputTokens(row) + row.output,
    input: sum.input + inputTokens(row),
    cached: sum.cached + row.cache_read,
  }), { requests: 0, tokens: 0, input: 0, cached: 0 });
  const peak = Math.max(1, ...(data ?? []).map((row) => inputTokens(row) + row.output));

  return <section aria-label="Token usage">
    <div className="demo-filters"><DeviceFilter value={device} onChange={setDevice} /></div>
    {error ? <DemoError retry={retry} /> : !data || !totals ? <p className="demo-status" role="status">Loading usage…</p> :
      <>
        <dl className="demo-metrics">
          <div><dt>Requests</dt><dd>{number.format(totals.requests)}</dd></div>
          <div><dt>Total tokens</dt><dd>{number.format(totals.tokens)}</dd></div>
          <div><dt>Input cache hit rate</dt><dd>{totals.input ? percent.format(totals.cached / totals.input) : '—'}</dd></div>
        </dl>
        <div className="usage-chart">
          <h2>Daily tokens</h2>
          <div className="usage-bounds" aria-hidden="true">
            <span>{data[0] && day(data[0].day)}</span><span>{data.at(-1) && day(data.at(-1)!.day)}</span>
          </div>
          <div className="usage-bars" aria-hidden="true">
            {data.map((row) => <div key={row.day} title={`${day(row.day)} · ${number.format(inputTokens(row) + row.output)} tokens`}>
              <span style={{ height: `${100 * inputTokens(row) / peak}%` }} />
              <span style={{ height: `${100 * row.output / peak}%` }} />
            </div>)}
          </div>
          <div className="usage-legend"><span>Input tokens</span><span>Output tokens</span></div>
        </div>
        <details className="usage-table">
          <summary>Daily breakdown</summary>
          <div className="table-scroll"><table aria-label="Daily token breakdown">
            <thead><tr><th scope="col">Day (UTC)</th><th scope="col">Requests</th><th scope="col">Fresh input</th><th scope="col">Cache reads</th><th scope="col">Cache writes</th><th scope="col">Output</th></tr></thead>
            <tbody>{data.map((row) => <tr key={row.day}>
              <th scope="row">{day(row.day)}</th>
              {[row.requests, row.fresh, row.cache_read, row.cache_write, row.output].map((value, index) => <td key={index}>{number.format(value)}</td>)}
            </tr>)}</tbody>
          </table></div>
        </details>
      </>}
  </section>;
}
