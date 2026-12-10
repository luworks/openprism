import type { NetNode } from './logic';
import {
  fitText,
  formatBytes,
  otherEnd,
  textUnits,
  type LinkKind,
  type MapLink,
  type TailnetModel,
} from './tailnetModel';

export const CHORD = {
  width: 900,
  height: 748,
  cx: 390,
  cy: 366,
  ribbon: 200,
  arcIn: 203,
  arcOut: 214,
  bandIn: 219,
  bandOut: 233,
  dot: 241,
  label: 248,
  disc: 88,
  margin: 10,
  start: 48,
  groupGap: 7,
  pad: 1.2,
  minArc: 6.4,
  pull: 0.2,
} as const;

export const COLLAPSE_OVER = 24;
const HAIR_PX = 2.2;
const FLOW_PX = 6;
const MIN_WEIGHT = 0.6;
const MIN_NAME_UNITS = 12;
const NAME_PX = 6.5;
const FLEET_PX = 7.9;
const VALUE_PX = 6.1;
const FLAG_PX = 5.6;
const PART_GAP = 7;
const BAND_PX = 7.4;

export type ChordFilter = 'all' | 'fleet' | 'external' | 'relayed';

export interface ChordLabel {
  x: number;
  y: number;
  rot: number;
  right: boolean;
  name: string;
  value: string | null;
  flag: string | null;
}

export interface ChordSegment {
  id: string;
  type: 'node' | 'idle';
  group: string;
  nodeId: string | null;
  members: string[];
  fleet: boolean;
  online: boolean;
  quiet: boolean;
  title: string;
  bytes: number;
  inBytes: number;
  outBytes: number;
  sessions: number;
  relayed: number;
  weight: number;
  a0: number;
  a1: number;
  mid: number;
  arc: string;
  hit: string;
  ring: string;
  dot: { x: number; y: number };
  label: ChordLabel;
}

export interface ChordGroup {
  id: string;
  title: string;
  text: string;
  count: number;
  a0: number;
  a1: number;
  band: string;
  textPath: string;
}

export interface ChordRibbon {
  key: string;
  kind: LinkKind;
  fleetPair: boolean;
  d: string;
  line: string;
  px: number;
  hair: boolean;
  flow: boolean;
}

export interface ChordLayout {
  width: number;
  height: number;
  cx: number;
  cy: number;
  disc: number;
  groups: ChordGroup[];
  segments: ChordSegment[];
  segmentOf: Map<string, ChordSegment>;
  ribbons: ChordRibbon[];
  collapsed: boolean;
}

export const norm = (deg: number) => ((deg % 360) + 360) % 360;

const polar = (r: number, deg: number) => {
  const t = (deg * Math.PI) / 180;
  return { x: CHORD.cx + r * Math.sin(t), y: CHORD.cy - r * Math.cos(t) };
};
const P = (p: { x: number; y: number }) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
const arcTo = (r: number, a0: number, a1: number, sweep: 0 | 1) =>
  `A${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} ${sweep} ${P(polar(r, a1))}`;
const ringPath = (r0: number, r1: number, a0: number, a1: number) =>
  `M${P(polar(r1, a0))}${arcTo(r1, a0, a1, 1)}L${P(polar(r0, a1))}${arcTo(r0, a1, a0, 0)}Z`;
const control = (a: number, b: number) => {
  const p = polar(CHORD.ribbon, a);
  const q = polar(CHORD.ribbon, b);
  return {
    x: CHORD.cx + ((p.x + q.x) / 2 - CHORD.cx) * CHORD.pull,
    y: CHORD.cy + ((p.y + q.y) / 2 - CHORD.cy) * CHORD.pull,
  };
};

export const chordLabel = (n: NetNode) =>
  n.fleet ?? (n.name === 'localhost' && n.dnsName ? n.dnsName.split('.')[0] || n.name : n.name);

export const sessionWeight = (bytes: number) => Math.max(MIN_WEIGHT, Math.sqrt(bytes / 1e9));

export function matchesFilter(l: MapLink, filter: ChordFilter): boolean {
  if (filter === 'fleet') return l.fleetPair;
  if (filter === 'external') return !l.fleetPair;
  if (filter === 'relayed') return l.kind === 'derp';
  return true;
}

export function filterCounts(m: TailnetModel): Record<ChordFilter, number> {
  const count = (f: ChordFilter) => m.drawn.filter((l) => matchesFilter(l, f)).length;
  return {
    all: count('all'),
    fleet: count('fleet'),
    external: count('external'),
    relayed: count('relayed'),
  };
}

export function labelRoom(x: number, y: number, deg: number): number {
  const t = (deg * Math.PI) / 180;
  const dx = Math.sin(t);
  const dy = -Math.cos(t);
  const along = (pos: number, dir: number, max: number) =>
    Math.abs(dir) < 1e-6
      ? Infinity
      : dir > 0
        ? (max - CHORD.margin - pos) / dir
        : (CHORD.margin - pos) / dir;
  return Math.max(0, Math.min(along(x, dx, CHORD.width), along(y, dy, CHORD.height)));
}

export function labelWidth(l: Pick<ChordLabel, 'name' | 'value' | 'flag'>, bold: boolean): number {
  return (
    textUnits(l.name) * (bold ? FLEET_PX : NAME_PX) +
    (l.value ? PART_GAP + l.value.length * VALUE_PX : 0) +
    (l.flag ? PART_GAP + l.flag.length * FLAG_PX : 0)
  );
}

export function fitLabel(
  name: string,
  value: string | null,
  flag: string | null,
  bold: boolean,
  room: number
): Pick<ChordLabel, 'name' | 'value' | 'flag'> {
  const px = bold ? FLEET_PX : NAME_PX;
  const tries: [string | null, string | null][] = [
    [value, flag],
    [value, null],
    [null, flag],
    [null, null],
  ];
  const unitsFor = (v: string | null, f: string | null) =>
    Math.floor((room - labelWidth({ name: '', value: v, flag: f }, bold)) / px);
  for (const [v, f] of tries) {
    if (unitsFor(v, f) >= textUnits(name)) return { name, value: v, flag: f };
  }
  for (const [v, f] of tries) {
    const units = unitsFor(v, f);
    if (units >= MIN_NAME_UNITS) return { name: fitText(name, units), value: v, flag: f };
  }
  return {
    name: fitText(name, Math.max(2, Math.floor(room / px))),
    value: null,
    flag: null,
  };
}

interface Draft {
  id: string;
  type: 'node' | 'idle';
  group: string;
  node: NetNode | null;
  members: NetNode[];
  links: MapLink[];
  weight: number;
}

interface GroupDraft {
  id: string;
  title: string;
  short: string;
  kind: 'remote' | 'home' | 'fleet';
  drafts: Draft[];
  count: number;
}

export function layoutChord(
  m: TailnetModel,
  opts: { pinned?: string | null; collapseOver?: number } = {}
): ChordLayout {
  const collapseOver = opts.collapseOver ?? COLLAPSE_OVER;
  const collapsed = m.nodes.length > collapseOver;
  const live = (id: string) => (m.linksOf.get(id) ?? []).filter((l) => l.kind !== 'idle');
  const bytesOf = (id: string) => live(id).reduce((s, l) => s + l.bytes, 0);
  const byName = (x: NetNode, y: NetNode) =>
    chordLabel(x).localeCompare(chordLabel(y)) || x.id.localeCompare(y.id);
  const nodeDraft = (n: NetNode, group: string): Draft => {
    const links = live(n.id);
    return {
      id: n.id,
      type: 'node',
      group,
      node: n,
      members: [n],
      links,
      weight: links.reduce((s, l) => s + sessionWeight(l.bytes), 0),
    };
  };

  const fleet = m.nodes.filter((n) => n.fleet);
  const groups: GroupDraft[] = [];
  const siteGroup = (code: string, home: boolean): GroupDraft | null => {
    const site = m.sites.find((s) => s.code === code);
    const nodes = (site?.nodes ?? []).filter((n) => !n.fleet);
    if (!site || nodes.length === 0) return null;
    const id = `site:${code}`;
    const idle = nodes.filter((n) => live(n.id).length === 0 && n.id !== opts.pinned);
    const fold = collapsed && idle.length >= 2 ? idle : [];
    const drafts = nodes.filter((n) => !fold.includes(n)).map((n) => nodeDraft(n, id));
    if (fold.length) {
      drafts.push({
        id: `idle:${code}`,
        type: 'idle',
        group: id,
        node: null,
        members: [...fold].sort((x, y) => Number(y.online) - Number(x.online) || byName(x, y)),
        links: [],
        weight: 0,
      });
    }
    const name = site.name.replace(/ Private$/, '');
    return {
      id,
      title:
        home && fleet.length ? `Other ${code || name} peers` : code ? `${name} · ${code}` : name,
      short: code || name,
      kind: home && fleet.length ? 'home' : 'remote',
      drafts,
      count: nodes.length,
    };
  };
  for (const s of m.sites) {
    if (s.home && fleet.length) continue;
    const g = siteGroup(s.code, false);
    if (g) groups.push(g);
  }
  if (fleet.length && m.homeCode !== null) {
    const g = siteGroup(m.homeCode, true);
    if (g) groups.push(g);
  }
  if (fleet.length) {
    const derps = [...new Set(fleet.map((n) => n.homeDerp ?? ''))];
    groups.push({
      id: 'fleet',
      title: derps.length === 1 && derps[0] ? `Fleet · home ${derps[0]}` : 'Fleet',
      short: 'Fleet',
      kind: 'fleet',
      drafts: fleet.map((n) => nodeDraft(n, 'fleet')),
      count: fleet.length,
    });
  }

  const all = groups.flatMap((g) => g.drafts);
  const count = all.length;
  const totalWeight = all.reduce((s, d) => s + d.weight, 0);
  const free = 360 - groups.length * CHORD.groupGap - count * CHORD.pad;
  const minArc =
    count === 0
      ? 0
      : totalWeight > 0
        ? Math.min(CHORD.minArc, (free * 0.62) / count)
        : free / count;
  const scale = totalWeight > 0 ? (free - count * minArc) / totalWeight : 0;
  const span = (d: Draft) => CHORD.pad + minArc + scale * d.weight;
  const groupSpan = (g: GroupDraft) => g.drafts.reduce((s, d) => s + span(d), 0);

  const fleetGroup = groups.find((g) => g.kind === 'fleet');
  if (fleetGroup) {
    const before = groups.filter((g) => g !== fleetGroup);
    const remote = before.filter((g) => g.kind === 'remote');
    const anchorGroups = remote.length ? remote : before;
    const fleetStart = CHORD.start + before.reduce((s, g) => s + groupSpan(g) + CHORD.groupGap, 0);
    const byBytes = (x: Draft, y: Draft) =>
      bytesOf(x.id) - bytesOf(y.id) || byName(x.node as NetNode, y.node as NetNode);
    const hub = [...fleetGroup.drafts].sort(
      (x, y) => bytesOf(y.id) - bytesOf(x.id) || byName(x.node as NetNode, y.node as NetNode)
    )[0];
    let lead: number;
    if (anchorGroups.length) {
      const first = before.indexOf(anchorGroups[0]);
      const anchorStart =
        CHORD.start + before.slice(0, first).reduce((s, g) => s + groupSpan(g) + CHORD.groupGap, 0);
      const anchorSpan =
        anchorGroups.reduce((s, g) => s + groupSpan(g), 0) +
        (anchorGroups.length - 1) * CHORD.groupGap;
      lead = anchorStart + anchorSpan / 2 + 180 - fleetStart - span(hub) / 2;
    } else {
      lead = (groupSpan(fleetGroup) - span(hub)) / 2;
    }
    const remoteIds = new Set(
      remote.flatMap((g) => g.drafts.flatMap((d) => d.members.map((n) => n.id)))
    );
    const farBytes = (d: Draft) =>
      d.links.filter((l) => remoteIds.has(otherEnd(l, d.id))).reduce((s, l) => s + l.bytes, 0);
    const rest = fleetGroup.drafts
      .filter((d) => d !== hub)
      .sort((x, y) => farBytes(x) - farBytes(y) || byBytes(x, y));
    const head: Draft[] = [];
    let used = 0;
    for (const d of rest) {
      if (Math.abs(used + span(d) - lead) >= Math.abs(used - lead)) break;
      head.push(d);
      used += span(d);
    }
    const tail = rest.filter((d) => !head.includes(d));
    fleetGroup.drafts = [...head.sort(byBytes), hub, ...tail.sort((x, y) => byBytes(y, x))];
  }

  const fleetIndex = new Map((fleetGroup?.drafts ?? []).map((d, i) => [d.id, i]));
  const partner = (d: Draft) =>
    d.links[0] ? (fleetIndex.get(otherEnd(d.links[0], d.id)) ?? -1) : -1;
  const idleRank = (d: Draft) => (d.type === 'idle' ? 1 : d.node?.online ? 0 : 2);
  const label = (d: Draft) => (d.node ? chordLabel(d.node) : d.id);
  for (const g of groups) {
    if (g.kind === 'fleet') continue;
    const dir = g.kind === 'home' ? -1 : 1;
    g.drafts.sort((x, y) => {
      const ax = x.links.length > 0;
      const ay = y.links.length > 0;
      if (ax !== ay) return (ax ? -1 : 1) * dir;
      if (!ax) return (idleRank(x) - idleRank(y)) * dir || label(x).localeCompare(label(y));
      return (
        partner(y) - partner(x) ||
        (bytesOf(y.id) - bytesOf(x.id)) * dir ||
        label(x).localeCompare(label(y)) ||
        x.id.localeCompare(y.id)
      );
    });
  }

  const segments: ChordSegment[] = [];
  const outGroups: ChordGroup[] = [];
  let angle: number = CHORD.start;
  for (const g of groups) {
    const a0 = angle;
    for (const d of g.drafts) {
      const s0 = angle + CHORD.pad / 2;
      const s1 = s0 + minArc + scale * d.weight;
      const mid = (s0 + s1) / 2;
      angle = s1 + CHORD.pad / 2;
      const n = d.node;
      const right = norm(mid) < 180;
      const at = polar(CHORD.label, mid);
      const dot = polar(CHORD.dot, mid);
      let inBytes = 0;
      let outBytes = 0;
      for (const l of d.links) {
        outBytes += l.a === d.id ? l.ab : l.ba;
        inBytes += l.a === d.id ? l.ba : l.ab;
      }
      const bytes = inBytes + outBytes;
      const relayed = d.links.filter((l) => l.kind === 'derp').length;
      const online = d.members.some((x) => x.online);
      const title = n ? chordLabel(n) : `+${d.members.length} idle`;
      const bold = Boolean(n?.fleet);
      const text = fitLabel(
        title,
        bytes ? formatBytes(bytes) : null,
        n && !n.online ? 'offline' : n && !n.fleet && relayed ? 'relayed' : null,
        bold,
        labelRoom(at.x, at.y, mid)
      );
      segments.push({
        id: d.id,
        type: d.type,
        group: g.id,
        nodeId: n?.id ?? null,
        members: d.members.map((x) => x.id),
        fleet: bold,
        online,
        quiet: !bold && bytes === 0,
        title,
        bytes,
        inBytes,
        outBytes,
        sessions: d.links.length,
        relayed,
        weight: d.weight,
        a0: s0,
        a1: s1,
        mid,
        arc: ringPath(CHORD.arcIn, CHORD.arcOut, s0, s1),
        hit: ringPath(
          CHORD.arcIn - 4,
          CHORD.label + Math.min(labelRoom(at.x, at.y, mid), labelWidth(text, bold) + 8),
          s0 - CHORD.pad / 2,
          s1 + CHORD.pad / 2
        ),
        ring: ringPath(CHORD.arcIn - 2.5, CHORD.arcOut + 2.5, s0 - 0.5, s1 + 0.5),
        dot: { x: Math.round(dot.x * 10) / 10, y: Math.round(dot.y * 10) / 10 },
        label: {
          x: Math.round(at.x * 10) / 10,
          y: Math.round(at.y * 10) / 10,
          rot: Math.round((right ? norm(mid) - 90 : norm(mid) + 90) * 10) / 10,
          right,
          ...text,
        },
      });
    }
    const a1 = angle;
    angle += CHORD.groupGap;
    const centre = norm((a0 + a1) / 2);
    const rm = (CHORD.bandIn + CHORD.bandOut) / 2;
    const flip = centre > 95 && centre < 265;
    const room = (((a1 - a0 - 3) * Math.PI) / 180) * rm;
    const text =
      [`${g.title} · ${g.count}`, `${g.short} · ${g.count}`, g.short, String(g.count)].find(
        (t) => textUnits(t) * BAND_PX <= room
      ) ?? '';
    outGroups.push({
      id: g.id,
      title: g.title,
      text,
      count: g.count,
      a0,
      a1,
      band: ringPath(CHORD.bandIn, CHORD.bandOut, a0, a1),
      textPath: flip
        ? `M${P(polar(rm, a1))}${arcTo(rm, a1, a0, 0)}`
        : `M${P(polar(rm, a0))}${arcTo(rm, a0, a1, 1)}`,
    });
  }

  const segmentOf = new Map<string, ChordSegment>();
  for (const s of segments) for (const id of s.members) segmentOf.set(id, s);

  const ends = new Map<string, [number, number]>();
  for (const s of segments) {
    if (!s.nodeId) continue;
    const id = s.nodeId;
    const links = live(id)
      .map((l) => ({
        l,
        turn: norm((segmentOf.get(otherEnd(l, id))?.mid ?? s.mid) - s.mid),
      }))
      .sort((x, y) => y.turn - x.turn || x.l.key.localeCompare(y.l.key));
    let a = s.mid - (scale * s.weight) / 2;
    for (const { l } of links) {
      const next = a + scale * sessionWeight(l.bytes);
      ends.set(`${l.key}>${id}`, [a, next]);
      a = next;
    }
  }

  const ribbons: ChordRibbon[] = [];
  const order = [...m.drawn].sort(
    (x, y) =>
      Number(x.kind !== 'direct') - Number(y.kind !== 'direct') ||
      y.bytes - x.bytes ||
      x.key.localeCompare(y.key)
  );
  for (const l of order) {
    const ea = ends.get(`${l.key}>${l.a}`);
    const eb = ends.get(`${l.key}>${l.b}`);
    if (!ea || !eb) continue;
    const r = CHORD.ribbon;
    const px = (scale * sessionWeight(l.bytes) * Math.PI * r) / 180;
    const am = (ea[0] + ea[1]) / 2;
    const bm = (eb[0] + eb[1]) / 2;
    const [from, to] = l.ab >= l.ba ? [am, bm] : [bm, am];
    ribbons.push({
      key: l.key,
      kind: l.kind,
      fleetPair: l.fleetPair,
      d: `M${P(polar(r, ea[0]))}${arcTo(r, ea[0], ea[1], 1)}Q${P(control(ea[1], eb[0]))} ${P(polar(r, eb[0]))}${arcTo(r, eb[0], eb[1], 1)}Q${P(control(eb[1], ea[0]))} ${P(polar(r, ea[0]))}Z`,
      line: `M${P(polar(r - 2, from))}Q${P(control(from, to))} ${P(polar(r - 2, to))}`,
      px: Math.round(px * 100) / 100,
      hair: px < HAIR_PX,
      flow: px >= FLOW_PX,
    });
  }

  return {
    width: CHORD.width,
    height: CHORD.height,
    cx: CHORD.cx,
    cy: CHORD.cy,
    disc: CHORD.disc,
    groups: outGroups,
    segments,
    segmentOf,
    ribbons,
    collapsed,
  };
}
