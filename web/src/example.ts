import type { NetNode, NetSnapshot, Observer, PathKind } from './logic';

export const featuredNode = 'studio';
const definitions: [string, string, string, boolean][] = [
  ['studio', 'Studio', 'north', true],
  ['builder', 'Builder', 'north', true],
  ['storage', 'Archive', 'north', true],
  ['lab', 'Lab', 'west', true],
  ['bench', 'Bench', 'west', true],
  ['runner', 'Cloud runner', 'south', true],
  ['gate', 'Gateway', 'south', true],
  ['tablet', 'Tablet', 'north', false],
  ['workstation', 'Workstation', 'west', false],
  ['notebook', 'Notebook', 'west', false],
  ['testbed', 'Test bench', 'south', false],
  ['terminal', 'Terminal', 'south', false],
  ['spare', 'Spare', 'north', false],
  ['sensor', 'Sensor', 'north', false],
  ['mobile', 'Mobile', 'south', false],
  ['render', 'Render box', 'south', false],
];

const nodes: NetNode[] = definitions.map(([id, name, homeDerp, managed]) => ({
  id,
  name,
  dnsName: null,
  online: id !== 'spare' && id !== 'sensor',
  homeDerp,
  fleet: managed ? name : null,
}));

const links: [string, string, number, number, PathKind, number | null][] = [
  ['studio', 'builder', 720, 124, 'direct', 3.4],
  ['studio', 'storage', 112, 620, 'direct', 2.1],
  ['studio', 'lab', 142, 284, 'direct', 18],
  ['studio', 'runner', 178, 39, 'derp', 62],
  ['studio', 'gate', 62, 27, 'peer-relay', 41],
  ['studio', 'workstation', 43, 9, 'direct', 15],
  ['studio', 'testbed', 44, 8, 'derp', 53],
  ['studio', 'render', 24, 13, 'direct', 27],
  ['builder', 'lab', 280, 63, 'direct', 17],
  ['builder', 'storage', 315, 104, 'direct', 2.8],
  ['builder', 'runner', 57, 144, 'direct', 26],
  ['builder', 'terminal', 33, 11, 'direct', 25],
  ['storage', 'tablet', 47, 3, 'direct', 5.5],
  ['storage', 'gate', 27, 14, 'direct', 28],
  ['lab', 'bench', 109, 66, 'direct', 4.2],
  ['lab', 'notebook', 34, 55, 'direct', 8.1],
  ['lab', 'mobile', 16, 8, 'derp', 67],
  ['bench', 'runner', 88, 19, 'direct', 22],
  ['bench', 'gate', 0, 0, 'timeout', null],
  ['runner', 'gate', 149, 720, 'direct', 1.8],
  ['runner', 'render', 88, 21, 'direct', 6.3],
  ['gate', 'workstation', 19, 6, 'peer-relay', 46],
];

const names = new Map(nodes.map((node) => [node.id, node.name]));
const observers: Observer[] = nodes.filter((node) => node.fleet !== null).map((node) => {
  const outgoing = links.filter(([from]) => from === node.id);
  return {
    fleet: node.name,
    nodeId: node.id,
    ok: true,
    peers: outgoing.map(([, id, tx, rx, path]) => ({
      id, path, txBytes: tx * 1e9, rxBytes: rx * 1e9, curAddr: null,
      relay: path === 'derp' ? 'Demo relay' : path === 'peer-relay' ? 'Demo peer' : null,
      lastHandshake: null,
    })),
    pings: outgoing.map(([, to, , , path, latencyMs]) => ({
      fleet: names.get(to) ?? to, path, via: null, latencyMs,
    })),
  };
});

export const example: NetSnapshot = {
  generatedAt: 0,
  tailnetName: 'Example network',
  nodes,
  observers,
  regions: { north: 'North lab', west: 'West lab', south: 'South lab' },
};
