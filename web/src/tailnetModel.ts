import {
  median,
  type NetNode,
  type NetSnapshot,
  type Observer,
  type PathKind,
} from './logic';

export type LinkKind = 'direct' | 'derp' | 'bad' | 'idle';

export interface LinkView {
  obs: string;
  peer: string;
  path: PathKind;
  relay: string | null;
  addr: string | null;
  rx: number;
  tx: number;
  handshake: string | null;
}

export interface LinkPing {
  from: string;
  to: string;
  path: PathKind;
  via: string | null;
  ms: number | null;
}

export interface MapLink {
  key: string;
  a: string;
  b: string;
  views: LinkView[];
  pings: LinkPing[];
  ab: number;
  ba: number;
  bytes: number;
  path: PathKind;
  kind: LinkKind;
  relay: string | null;
  ms: number | null;
  fleetPair: boolean;
  crossSite: boolean;
  handshake: string | null;
}

export interface MapSite {
  code: string;
  name: string;
  home: boolean;
  nodes: NetNode[];
}

export interface TailnetModel {
  name: string | null;
  nowMs: number;
  regions: Record<string, string>;
  nodes: NetNode[];
  nodeById: Map<string, NetNode>;
  observers: Observer[];
  observerById: Map<string, Observer>;
  links: MapLink[];
  drawn: MapLink[];
  linkByKey: Map<string, MapLink>;
  linksOf: Map<string, MapLink[]>;
  maxBytes: number;
  sites: MapSite[];
  homeCode: string | null;
  hub: NetNode | null;
}

const RANK: Record<PathKind, number> = {
  error: 5,
  timeout: 5,
  derp: 4,
  'peer-relay': 4,
  direct: 2,
  idle: 0,
};

const kindOf = (path: PathKind): LinkKind =>
  path === 'direct'
    ? 'direct'
    : path === 'derp' || path === 'peer-relay'
      ? 'derp'
      : path === 'idle'
        ? 'idle'
        : 'bad';

export const linkKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const nodeLabel = (n: NetNode) => n.fleet ?? n.name;
export const otherEnd = (l: MapLink, id: string) => (l.a === id ? l.b : l.a);
export const siteName = (m: Pick<TailnetModel, 'regions'>, code: string | null) =>
  code ? (m.regions[code] ?? code) : 'No home DERP';

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units: [string, number][] = [
    ['TB', 1e12],
    ['GB', 1e9],
    ['MB', 1e6],
    ['kB', 1e3],
  ];
  for (const [unit, size] of units) {
    if (bytes >= size) {
      const v = bytes / size;
      return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} ${unit}`;
    }
  }
  return `${bytes} B`;
}

const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠]/;

export function textUnits(s: string): number {
  let units = 0;
  for (const ch of s) units += WIDE.test(ch) ? 1.85 : 1;
  return units;
}

export function fitText(s: string, maxUnits: number): string {
  if (textUnits(s) <= maxUnits) return s;
  const chars = Array.from(s);
  for (let keep = chars.length - 1; keep >= 2; keep--) {
    const head = Math.ceil(keep * 0.6);
    const out = `${chars.slice(0, head).join('')}…${chars.slice(chars.length - (keep - head)).join('')}`;
    if (textUnits(out) <= maxUnits) return out;
  }
  return `${chars[0]}…`;
}

export function buildModel(snap: NetSnapshot): TailnetModel {
  const nodes = snap.nodes;
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const nodeByFleet = new Map<string, NetNode>();
  for (const n of nodes) if (n.fleet && !nodeByFleet.has(n.fleet)) nodeByFleet.set(n.fleet, n);

  const observerById = new Map<string, Observer>();
  for (const o of snap.observers) {
    const id = o.nodeId && nodeById.has(o.nodeId) ? o.nodeId : nodeByFleet.get(o.fleet)?.id;
    if (id && !observerById.has(id)) observerById.set(id, o);
  }

  const raw = new Map<string, { a: string; b: string; views: LinkView[]; pings: LinkPing[] }>();
  const slot = (x: string, y: string) => {
    const key = linkKey(x, y);
    let entry = raw.get(key);
    if (!entry) {
      const [a, b] = x < y ? [x, y] : [y, x];
      entry = { a, b, views: [], pings: [] };
      raw.set(key, entry);
    }
    return entry;
  };
  for (const [id, o] of observerById) {
    for (const p of o.peers) {
      if (p.id === id || !nodeById.has(p.id)) continue;
      slot(id, p.id).views.push({
        obs: id,
        peer: p.id,
        path: p.path,
        relay: p.relay,
        addr: p.curAddr,
        rx: p.rxBytes,
        tx: p.txBytes,
        handshake: p.lastHandshake,
      });
    }
    for (const g of o.pings) {
      const to = g.fleet ? nodeByFleet.get(g.fleet) : undefined;
      if (!to || to.id === id) continue;
      slot(id, to.id).pings.push({
        from: id,
        to: to.id,
        path: g.path,
        via: g.via,
        ms: g.path === 'timeout' || g.path === 'error' ? null : g.latencyMs,
      });
    }
  }

  const links: MapLink[] = [];
  for (const [key, e] of raw) {
    let ab = 0;
    let ba = 0;
    for (const v of e.views) {
      if (v.obs === e.a) {
        ab = Math.max(ab, v.tx);
        ba = Math.max(ba, v.rx);
      } else {
        ab = Math.max(ab, v.rx);
        ba = Math.max(ba, v.tx);
      }
    }
    const paths = [...e.views.map((v) => v.path), ...e.pings.map((p) => p.path)];
    const path = paths.reduce<PathKind>((top, p) => (RANK[p] > RANK[top] ? p : top), 'idle');
    const kind = kindOf(path);
    const relayed = (p: PathKind) => p === 'derp' || p === 'peer-relay';
    const ms = e.pings.map((p) => p.ms).filter((v): v is number => v !== null);
    const handshakes = e.views
      .map((v) => v.handshake)
      .filter((v): v is string => v !== null)
      .sort();
    const na = nodeById.get(e.a) as NetNode;
    const nb = nodeById.get(e.b) as NetNode;
    links.push({
      key,
      a: e.a,
      b: e.b,
      views: e.views,
      pings: e.pings,
      ab,
      ba,
      bytes: ab + ba,
      path,
      kind,
      relay:
        kind === 'derp'
          ? (e.views.find((v) => relayed(v.path))?.relay ??
            e.pings.find((p) => relayed(p.path))?.via ??
            null)
          : null,
      ms: ms.length ? ms.reduce((x, y) => x + y, 0) / ms.length : null,
      fleetPair: Boolean(na.fleet && nb.fleet),
      crossSite: na.homeDerp !== nb.homeDerp,
      handshake: handshakes.length ? handshakes[handshakes.length - 1] : null,
    });
  }
  links.sort((x, y) => y.bytes - x.bytes || x.key.localeCompare(y.key));
  const drawn = links.filter((l) => l.kind !== 'idle');
  const linksOf = new Map<string, MapLink[]>();
  for (const l of links) {
    for (const id of [l.a, l.b]) {
      const list = linksOf.get(id);
      if (list) list.push(l);
      else linksOf.set(id, [l]);
    }
  }
  const bytesOf = (id: string) => (linksOf.get(id) ?? []).reduce((s, l) => s + l.bytes, 0);

  const codes: string[] = [];
  for (const n of nodes) {
    const code = n.homeDerp ?? '';
    if (!codes.includes(code)) codes.push(code);
  }
  const count = (code: string, fleetOnly: boolean) =>
    nodes.filter((n) => (n.homeDerp ?? '') === code && (!fleetOnly || n.fleet)).length;
  const anyFleet = nodes.some((n) => n.fleet);
  const homeCode = codes.length
    ? codes.reduce((best, code) =>
        count(code, anyFleet) > count(best, anyFleet) ? code : best
      )
    : null;
  const sites: MapSite[] = codes
    .map((code) => ({
      code,
      name: siteName({ regions: snap.regions }, code || null),
      home: code === homeCode,
      nodes: nodes.filter((n) => (n.homeDerp ?? '') === code),
    }))
    .sort(
      (x, y) =>
        Number(y.home) - Number(x.home) ||
        y.nodes.length - x.nodes.length ||
        x.code.localeCompare(y.code)
    );

  const hub =
    nodes
      .filter((n) => n.fleet && (n.homeDerp ?? '') === homeCode)
      .sort((x, y) => bytesOf(y.id) - bytesOf(x.id) || x.name.localeCompare(y.name))[0] ?? null;

  return {
    name: snap.tailnetName,
    nowMs: snap.generatedAt * 1000,
    regions: snap.regions,
    nodes,
    nodeById,
    observers: snap.observers,
    observerById,
    links,
    drawn,
    linkByKey: new Map(links.map((l) => [l.key, l])),
    linksOf,
    maxBytes: Math.max(1, ...drawn.map((l) => l.bytes)),
    sites,
    homeCode,
    hub,
  };
}

export const nodeBytes = (m: TailnetModel, id: string) =>
  (m.linksOf.get(id) ?? []).reduce((s, l) => s + l.bytes, 0);
export interface Headline {
  online: number;
  total: number;
  offline: string[];
  fleetLinks: number;
  fleetDirect: number;
  observers: number;
  observersOk: number;
  medianMs: number | null;
  maxMs: number | null;
  pings: number;
  relayed: number;
  relayedBytes: number;
  relays: string[];
  relayedAllCrossSite: boolean;
  totalBytes: number;
  crossSiteBytes: number;
  hubShare: number | null;
}

export function headline(m: TailnetModel): Headline {
  const fleetLinks = m.links.filter((l) => l.fleetPair);
  const ms = m.links.flatMap((l) => l.pings.map((p) => p.ms).filter((v): v is number => v !== null));
  const relayed = m.drawn.filter((l) => l.kind === 'derp');
  const totalBytes = m.links.reduce((s, l) => s + l.bytes, 0);
  return {
    online: m.nodes.filter((n) => n.online).length,
    total: m.nodes.length,
    offline: m.nodes.filter((n) => !n.online).map((n) => n.name),
    fleetLinks: fleetLinks.length,
    fleetDirect: fleetLinks.filter(
      (l) => l.pings.length > 0 && l.pings.every((p) => p.path === 'direct')
    ).length,
    observers: m.observers.length,
    observersOk: m.observers.filter((o) => o.ok).length,
    medianMs: median(ms),
    maxMs: ms.length ? Math.max(...ms) : null,
    pings: ms.length,
    relayed: relayed.length,
    relayedBytes: relayed.reduce((s, l) => s + l.bytes, 0),
    relays: [...new Set(relayed.map((l) => l.relay).filter((r): r is string => r !== null))],
    relayedAllCrossSite: relayed.length > 0 && relayed.every((l) => l.crossSite),
    totalBytes,
    crossSiteBytes: m.links.filter((l) => l.crossSite).reduce((s, l) => s + l.bytes, 0),
    hubShare:
      m.hub && totalBytes > 0 ? Math.round((nodeBytes(m, m.hub.id) / totalBytes) * 100) : null,
  };
}

export type MapSelection = { type: 'node'; id: string } | { type: 'link'; key: string };

export function resolveSelection(m: TailnetModel, sel: string | null): MapSelection | null {
  if (!sel) return null;
  if (m.nodeById.has(sel)) return { type: 'node', id: sel };
  if (m.linkByKey.has(sel)) return { type: 'link', key: sel };
  const named = m.nodes.find((n) => n.fleet === sel) ?? m.nodes.find((n) => n.name === sel);
  return named ? { type: 'node', id: named.id } : null;
}

export interface FocusSet {
  nodes: Set<string>;
  links: Set<string>;
  relays: Set<string>;
}

export function focusSet(m: TailnetModel, focus: MapSelection | null): FocusSet | null {
  if (!focus) return null;
  const out: FocusSet = { nodes: new Set(), links: new Set(), relays: new Set() };
  const add = (l: MapLink) => {
    out.links.add(l.key);
    out.nodes.add(l.a);
    out.nodes.add(l.b);
    if (l.kind === 'derp' && l.relay) out.relays.add(l.relay);
  };
  if (focus.type === 'node') {
    out.nodes.add(focus.id);
    for (const l of m.linksOf.get(focus.id) ?? []) if (l.kind !== 'idle') add(l);
  } else {
    const l = m.linkByKey.get(focus.key);
    if (l) add(l);
  }
  return out;
}

export function pathText(l: MapLink): string {
  if (l.kind === 'derp') return l.relay ? `DERP ${l.relay}` : 'relayed';
  return l.kind === 'idle' ? 'idle' : l.path;
}
