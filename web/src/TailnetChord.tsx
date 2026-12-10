import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { formatLatency, type NetNode } from './logic';
import {
  CHORD,
  chordLabel,
  filterCounts,
  layoutChord,
  matchesFilter,
  type ChordFilter,
  type ChordLayout,
  type ChordSegment,
} from './tailnetChordModel';
import {
  fitText,
  focusSet,
  formatBytes,
  headline,
  pathText,
  resolveSelection,
  siteName,
  type MapLink,
  type MapSelection,
  type TailnetModel,
} from './tailnetModel';
import styles from './TailnetChord.module.scss';

type Focus = MapSelection | { type: 'idle'; id: string };

const FILTERS: { id: ChordFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'fleet', label: 'Fleet' },
  { id: 'external', label: 'External' },
  { id: 'relayed', label: 'Relayed' },
];

const KIND_CLASS: Record<MapLink['kind'], string | undefined> = {
  direct: styles.direct,
  derp: styles.relay,
  bad: styles.bad,
  idle: undefined,
};

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');
const focusKey = (f: Focus) => (f.type === 'link' ? f.key : f.id);
const sameFocus = (a: Focus | null, b: Focus | null) =>
  a === b || (a !== null && b !== null && a.type === b.type && focusKey(a) === focusKey(b));
const stamp = (iso: string | null) => {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toLocaleString('en-US', { timeZone: 'UTC', timeZoneName: 'short' }) : null;
};

const pct = (v: number) => `${(Math.min(0.7, Math.max(0, v)) * 100).toFixed(1)}%`;
const popStyle = (seg: ChordSegment, layout: ChordLayout): CSSProperties => ({
  ...(seg.label.x >= layout.cx
    ? { left: pct(seg.label.x / layout.width) }
    : { right: pct(1 - seg.label.x / layout.width) }),
  ...(seg.label.y > layout.cy
    ? { bottom: `calc(${pct(1 - seg.label.y / layout.height)} + 14px)` }
    : { top: `calc(${pct(seg.label.y / layout.height)} + 14px)` }),
});

function Legend() {
  return (
    <div className={styles.legend}>
      <span>
        <i className={cx(styles.swatch, styles.direct)} />
        Direct
      </span>
      <span>
        <i className={cx(styles.swatch, styles.relay)} />
        Relayed · DERP or peer relay
      </span>
      <span>
        <i className={cx(styles.swatch, styles.bad)} />
        Timeout / error
      </span>
      <span>
        <svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true">
          <path d="M0 5.5h1L34 0v12L1 6.5H0Z" className={styles.lgFill} />
        </svg>
        Ribbon width = bytes exchanged (√ scale)
      </span>
      <span>
        <svg width="26" height="12" viewBox="0 0 26 12" aria-hidden="true">
          <path d="M1 10A16 16 0 0 1 25 10" className={styles.lgArc} />
        </svg>
        Arc length = node total
      </span>
      <span>
        <svg width="26" height="12" viewBox="0 0 26 12" aria-hidden="true">
          <path d="M1 6h24" className={styles.lgDots} />
        </svg>
        Dots flow toward the receiver
      </span>
      <span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <circle cx="5" cy="5" r="3.4" className={styles.lgOff} />
        </svg>
        Offline
      </span>
      <span className={styles.hint}>Hover to isolate · click for detail · Esc to clear</span>
    </div>
  );
}

function Center({
  model,
  layout,
  focus,
}: {
  model: TailnetModel;
  layout: ChordLayout;
  focus: Focus | null;
}) {
  const head = useMemo(() => headline(model), [model]);
  const x = layout.cx;
  const y = layout.cy;
  const rule = (
    <line className={styles.cRule} x1={x - 40} x2={x + 40} y1={y + 26.5} y2={y + 26.5} />
  );
  const label = (id: string) => fitText(chordLabel(model.nodeById.get(id) as NetNode), 19);

  const link = focus?.type === 'link' ? model.linkByKey.get(focus.key) : undefined;
  if (link) {
    return (
      <g textAnchor="middle">
        <text className={styles.cEye} x={x} y={y - 42}>
          {(link.kind === 'derp' ? `via ${pathText(link)}` : pathText(link)).toUpperCase()}
        </text>
        <text className={styles.cName} x={x} y={y - 21}>
          {label(link.a)}
        </text>
        <text className={styles.cSmall} x={x} y={y - 5}>
          ↕
        </text>
        <text className={styles.cName} x={x} y={y + 14}>
          {label(link.b)}
        </text>
        {rule}
        <text className={styles.cSmall} x={x} y={y + 43}>
          <tspan className={styles.cStrong}>{formatBytes(link.bytes)}</tspan>
          {link.ms !== null && (
            <>
              {' · '}
              <tspan className={styles.cStrong}>{formatLatency(link.ms)}</tspan>
            </>
          )}
        </text>
      </g>
    );
  }

  const seg =
    focus?.type === 'node'
      ? layout.segmentOf.get(focus.id)
      : focus?.type === 'idle'
        ? layout.segments.find((s) => s.id === focus.id)
        : undefined;
  if (seg && seg.type === 'idle') {
    const group = layout.groups.find((g) => g.id === seg.group);
    return (
      <g textAnchor="middle">
        <text className={styles.cEye} x={x} y={y - 42}>
          {fitText((group?.title ?? '').toUpperCase(), 22)}
        </text>
        <text className={styles.cTotal} x={x} y={y + 6}>
          {seg.title}
        </text>
        {rule}
        <text className={styles.cSmall} x={x} y={y + 43}>
          no active sessions
        </text>
        <text className={styles.cSmall} x={x} y={y + 58}>
          click to list
        </text>
      </g>
    );
  }
  if (seg && seg.nodeId) {
    const n = model.nodeById.get(seg.nodeId) as NetNode;
    return (
      <g textAnchor="middle">
        <text className={styles.cEye} x={x} y={y - 42}>
          {n.fleet ? 'FLEET MACHINE' : fitText(`${n.homeDerp ?? 'tailnet'} peer`.toUpperCase(), 22)}
        </text>
        <text className={styles.cName} x={x} y={y - 21}>
          {fitText(seg.title, 19)}
        </text>
        <text className={styles.cTotal} x={x} y={y + 11}>
          {seg.bytes ? formatBytes(seg.bytes) : n.online ? 'idle' : 'offline'}
        </text>
        {rule}
        <text className={styles.cSmall} x={x} y={y + 43}>
          {seg.sessions ? (
            <>
              <tspan className={styles.cStrong}>{seg.sessions}</tspan>
              {seg.sessions === 1 ? ' session · ' : ' sessions · '}
              <tspan className={seg.relayed ? styles.cWarn : styles.cOk}>
                {seg.relayed ? `${seg.relayed} relayed` : 'all direct'}
              </tspan>
            </>
          ) : (
            'no active sessions'
          )}
        </text>
        {seg.bytes > 0 && (
          <text className={styles.cSmall} x={x} y={y + 58}>
            ↓ {formatBytes(seg.inBytes)} ↑ {formatBytes(seg.outBytes)}
          </text>
        )}
      </g>
    );
  }

  const pairs = head.fleetLinks > 0;
  const ok = pairs ? head.fleetDirect === head.fleetLinks : head.online === head.total;
  return (
    <g textAnchor="middle">
      <text className={styles.cEye} x={x} y={y - 44}>
        {pairs ? 'FLEET PAIRS' : 'NODES ONLINE'}
      </text>
      <text className={styles.cBig} x={x} y={y - 5}>
        {pairs ? head.fleetDirect : head.online}
        <tspan className={styles.cDen}>/{pairs ? head.fleetLinks : head.total}</tspan>
      </text>
      <text className={cx(styles.cMid, ok ? styles.cOk : styles.cWarn)} x={x} y={y + 14}>
        {pairs
          ? ok
            ? 'all direct'
            : `${head.fleetLinks - head.fleetDirect} not direct`
          : head.observers === 0
            ? 'no fleet reports'
            : `${head.observersOk}/${head.observers} fleet reporting`}
      </text>
      {rule}
      <text className={styles.cSmall} x={x} y={y + 43}>
        {head.pings > 0 ? (
          <>
            <tspan className={styles.cStrong}>{formatLatency(head.medianMs)}</tspan> median ·{' '}
            <tspan className={styles.cStrong}>{formatLatency(head.maxMs)}</tspan> max
          </>
        ) : (
          'no fleet pings yet'
        )}
      </text>
      <text className={styles.cSmall} x={x} y={y + 58}>
        <tspan className={styles.cStrong}>{formatBytes(head.totalBytes)}</tspan> exchanged
      </text>
    </g>
  );
}

function SegmentLabel({ seg }: { seg: ChordSegment }) {
  const l = seg.label;
  const parts: { key: string; text: string; className?: string }[] = [
    { key: 'name', text: l.name },
  ];
  if (l.value) parts.push({ key: 'value', text: l.value, className: styles.value });
  if (l.flag) parts.push({ key: 'flag', text: l.flag, className: styles.flag });
  if (!l.right) parts.reverse();
  return (
    <text
      transform={`translate(${l.x} ${l.y}) rotate(${l.rot})`}
      textAnchor={l.right ? 'start' : 'end'}
      dy="0.34em"
    >
      {parts.map((p, i) => (
        <tspan key={p.key} className={p.className} dx={i ? 7 : undefined}>
          {p.text}
        </tspan>
      ))}
    </text>
  );
}

function ChordSvg({
  model,
  layout,
  selection,
  filter,
  openIdle,
  onIdle,
  onSelect,
}: {
  model: TailnetModel;
  layout: ChordLayout;
  selection: MapSelection | null;
  filter: ChordFilter;
  openIdle: string | null;
  onIdle: (id: string | null) => void;
  onSelect: (sel: string | null) => void;
}) {
  const [hover, setHover] = useState<{ at: Focus; mouse: boolean } | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const focus: Focus | null = hover?.at ?? selection;

  const lit = useMemo(() => {
    if (focus?.type === 'idle') return { segments: new Set([focus.id]), links: new Set<string>() };
    const set = focusSet(model, focus);
    const links = set
      ? set.links
      : filter === 'all'
        ? null
        : new Set(model.drawn.filter((l) => matchesFilter(l, filter)).map((l) => l.key));
    if (!links) return null;
    const nodes = set ? [...set.nodes] : [...links].flatMap((k) => k.split('|'));
    const segments = new Set<string>();
    for (const id of nodes) {
      const seg = layout.segmentOf.get(id);
      if (seg && (seg.type === 'node' || !set)) segments.add(seg.id);
    }
    return { segments, links };
  }, [model, layout, focus, filter]);

  const targetOf = (el: EventTarget): Focus | null => {
    const hit = (el as Element).closest?.('[data-sel]');
    const id = hit?.getAttribute('data-sel');
    if (!hit || !id) return null;
    const type = hit.getAttribute('data-type');
    return type === 'link'
      ? { type, key: id }
      : type === 'idle'
        ? { type, id }
        : { type: 'node', id };
  };
  const activate = (at: Focus | null) => {
    setHover(null);
    if (at?.type === 'idle') {
      onIdle(openIdle === at.id ? null : at.id);
      return;
    }
    onIdle(null);
    const key = at ? focusKey(at) : null;
    onSelect(key !== null && selection && focusKey(selection) === key ? null : key);
  };
  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const at = targetOf(e.target);
    if (!sameFocus(at, hover?.at ?? null) || (at && !hover?.mouse)) {
      setHover(at ? { at, mouse: true } : null);
    }
    const tip = tipRef.current;
    if (!tip || at?.type !== 'link') return;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let x = e.clientX + 14;
    let y = e.clientY + 14;
    if (x + w > window.innerWidth - 8) x = e.clientX - w - 12;
    if (y + h > window.innerHeight - 8) y = e.clientY - h - 12;
    tip.style.left = `${Math.max(4, x)}px`;
    tip.style.top = `${Math.max(4, y)}px`;
  };
  const keyFor = (at: Focus) => (e: KeyboardEvent<SVGGElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    activate(at);
  };
  const focusProps = (at: Focus) => ({
    role: 'button',
    tabIndex: 0,
    onKeyDown: keyFor(at),
    onFocus: () => setHover({ at, mouse: false }),
    onBlur: () => setHover(null),
  });

  const label = (id: string) => chordLabel(model.nodeById.get(id) as NetNode);
  const tipLink =
    hover?.mouse && hover.at.type === 'link' ? model.linkByKey.get(hover.at.key) : undefined;
  const selected = selection?.type === 'node' ? layout.segmentOf.get(selection.id) : undefined;

  return (
    <>
      <svg
        className={cx(styles.chord, lit && styles.focus)}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role="group"
        aria-label="Radial chord diagram of tailnet sessions"
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => activate(targetOf(e.target))}
      >
        <defs>
          {layout.groups.map((g) => (
            <path key={g.id} id={`chord-band-${g.id}`} d={g.textPath} />
          ))}
        </defs>
        <g>
          {layout.groups.map((g) => (
            <g key={g.id}>
              <path className={styles.band} d={g.band} />
              {g.text && (
                <text className={styles.bandText} dy="0.36em">
                  <textPath href={`#chord-band-${g.id}`} startOffset="50%" textAnchor="middle">
                    {g.text.toUpperCase()}
                  </textPath>
                </text>
              )}
            </g>
          ))}
        </g>
        <g>
          {layout.ribbons.map((r) => {
            const l = model.linkByKey.get(r.key) as MapLink;
            return (
              <g
                key={r.key}
                className={cx(
                  styles.rib,
                  KIND_CLASS[r.kind],
                  r.hair && styles.hair,
                  lit?.links.has(r.key) && styles.lit,
                  selection?.type === 'link' && selection.key === r.key && styles.sel
                )}
                data-sel={r.key}
                data-type="link"
                aria-pressed={selection?.type === 'link' && selection.key === r.key}
                aria-label={`${label(l.a)} to ${label(l.b)}, ${pathText(l)}, ${formatBytes(l.bytes)}`}
                {...focusProps({ type: 'link', key: r.key })}
              >
                <path className={styles.shape} d={r.d} />
                <path className={styles.hit} d={r.line} />
              </g>
            );
          })}
          {layout.ribbons
            .filter((r) => r.flow)
            .map((r) => (
              <path
                key={r.key}
                className={cx(styles.flow, lit?.links.has(r.key) && styles.lit)}
                d={r.line}
              />
            ))}
        </g>
        <g>
          {layout.segments.map((s) => {
            const n = s.nodeId ? model.nodeById.get(s.nodeId) : undefined;
            const isSel = selected === s && s.type === 'node';
            const at: Focus = n ? { type: 'node', id: n.id } : { type: 'idle', id: s.id };
            return (
              <g
                key={s.id}
                className={cx(
                  styles.seg,
                  s.fleet && styles.fleet,
                  !s.online && styles.off,
                  s.quiet && styles.quiet,
                  s.type === 'idle' && styles.idle,
                  lit?.segments.has(s.id) && styles.lit
                )}
                data-sel={s.id}
                data-type={s.type}
                aria-pressed={n ? isSel : undefined}
                aria-expanded={n ? undefined : openIdle === s.id}
                aria-label={
                  n
                    ? `${n.name}, ${n.online ? 'online' : 'offline'}, ${siteName(model, n.homeDerp)}, ${formatBytes(s.bytes)}`
                    : `${s.members.length} idle nodes, ${layout.groups.find((g) => g.id === s.group)?.title ?? ''}`
                }
                {...focusProps(at)}
              >
                <path className={styles.arc} d={s.arc} />
                <circle
                  className={s.online ? styles.dotUp : styles.dotOff}
                  cx={s.dot.x}
                  cy={s.dot.y}
                  r={s.online ? 2.6 : 2.4}
                />
                <SegmentLabel seg={s} />
                <path className={styles.hit} d={s.hit} />
              </g>
            );
          })}
        </g>
        {selected && selected.type === 'node' && (
          <path className={styles.selRing} d={selected.ring} />
        )}
        <circle className={styles.disc} cx={layout.cx} cy={layout.cy} r={layout.disc} />
        <Center model={model} layout={layout} focus={focus} />
      </svg>
      <div ref={tipRef} className={styles.tip} hidden={!tipLink} role="presentation">
        {tipLink && (
          <>
            <div className={styles.tipTitle}>
              <span>
                {label(tipLink.a)} ↔ {label(tipLink.b)}
              </span>
              <span className={cx(styles.tipBadge, KIND_CLASS[tipLink.kind])}>{pathText(tipLink)}</span>
            </div>
            <div className={styles.tipRow}>
              <span>
                {label(tipLink.a)} → {label(tipLink.b)}
              </span>
              <b>{formatBytes(tipLink.ab)}</b>
            </div>
            <div className={styles.tipRow}>
              <span>
                {label(tipLink.b)} → {label(tipLink.a)}
              </span>
              <b>{formatBytes(tipLink.ba)}</b>
            </div>
            <div className={styles.tipRow}>
              <span>Latency</span>
              <b>{tipLink.ms !== null ? formatLatency(tipLink.ms) : 'not probed'}</b>
            </div>
            {tipLink.handshake && (
              <div className={styles.tipRow}>
                <span>Last handshake</span>
                <b>{stamp(tipLink.handshake)}</b>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

export function TailnetChord({
  model,
  sel,
  onSelect,
}: {
  model: TailnetModel;
  sel: string | null;
  onSelect: (sel: string | null) => void;
}) {
  const selection = useMemo(() => resolveSelection(model, sel), [model, sel]);
  const pinned = selection?.type === 'node' ? selection.id : null;
  const layout = useMemo(() => layoutChord(model, { pinned }), [model, pinned]);
  const counts = useMemo(() => filterCounts(model), [model]);
  const [filter, setFilter] = useState<ChordFilter>('all');
  const [openIdle, setOpenIdle] = useState<string | null>(null);
  const active = selection !== null;
  const idle = openIdle ? layout.segments.find((s) => s.id === openIdle) : undefined;

  useEffect(() => {
    if (!active && !idle) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (idle) setOpenIdle(null);
      else onSelect(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, idle, onSelect]);

  if (model.nodes.length === 0) {
    return (
      <section className={cx(styles.card, styles.empty)}>
        No devices in this network snapshot.
      </section>
    );
  }

  const total = model.drawn.reduce((s, l) => s + l.bytes, 0);
  const sessions = model.drawn.length;

  return (
    <div className={styles.root}>
      <div className={styles.layout}>
        <section className={cx(styles.card, styles.chordCard)}>
          <header className={styles.head}>
            <div className={styles.headText}>
              <h2>Tailnet mesh</h2>
              <div className={styles.sub}>
                {model.nodes.length} {model.nodes.length === 1 ? 'node' : 'nodes'} · {sessions} live{' '}
                {sessions === 1 ? 'session' : 'sessions'} · {formatBytes(total)} exchanged
              </div>
            </div>
            <div className={styles.filter} role="group" aria-label="Highlight sessions">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={filter === f.id ? styles.filterOn : undefined}
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                  <span>{counts[f.id]}</span>
                </button>
              ))}
            </div>
          </header>
          <div className={styles.scroll}>
            <div className={styles.stage} style={{ maxWidth: Math.round(CHORD.width * 1.2) }}>
              <ChordSvg
                model={model}
                layout={layout}
                selection={selection}
                filter={filter}
                openIdle={idle ? idle.id : null}
                onIdle={setOpenIdle}
                onSelect={onSelect}
              />
              {idle && (
                <div
                  className={styles.pop}
                  role="dialog"
                  aria-label={`${idle.members.length} idle nodes`}
                  style={popStyle(idle, layout)}
                >
                  <div className={styles.popTitle}>
                    {idle.members.length} idle ·{' '}
                    {layout.groups.find((g) => g.id === idle.group)?.title ?? ''}
                  </div>
                  {idle.members.map((id) => {
                    const n = model.nodeById.get(id) as NetNode;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setOpenIdle(null);
                          onSelect(id);
                        }}
                      >
                        <span aria-hidden="true" className={cx(styles.statusDot, n.online && styles.statusOnline)} />
                        <span>{chordLabel(n)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <Legend />
        </section>
      </div>
    </div>
  );
}
