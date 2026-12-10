export type PathKind = 'direct' | 'derp' | 'peer-relay' | 'idle' | 'timeout' | 'error';

export interface NetNode {
  id: string;
  name: string;
  dnsName: string | null;
  online: boolean;
  homeDerp: string | null;
  fleet: string | null;
}

export interface Observer {
  fleet: string;
  nodeId: string;
  ok: boolean;
  peers: {
    id: string;
    path: PathKind;
    relay: string | null;
    curAddr: string | null;
    rxBytes: number;
    txBytes: number;
    lastHandshake: string | null;
  }[];
  pings: { fleet: string; path: PathKind; via: string | null; latencyMs: number | null }[];
}

export interface NetSnapshot {
  generatedAt: number;
  tailnetName: string;
  nodes: NetNode[];
  observers: Observer[];
  regions: Record<string, string>;
}

export function formatLatency(ms: number | null): string {
  if (ms === null) return '—';
  if (ms < 1) return '<1 ms';
  if (ms < 10) return `${ms.toFixed(1)} ms`;
  return `${Math.round(ms)} ms`;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
