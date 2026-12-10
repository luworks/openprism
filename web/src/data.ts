import { example } from './example';
import { sampleActivity, sampleUsage } from './sample';
import type { ActivityPage, UsageDay } from './sample';
import type { NetSnapshot } from './logic';

export const fromDatabase = import.meta.env.MODE === 'database';

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`./api/${path}`, { signal });
  if (!response.ok) throw new Error('Demo data unavailable');
  return response.json();
}

export const getHealth = (signal: AbortSignal) => fromDatabase
  ? read<{ database: 'sqlite' | 'postgres' }>('health', signal)
  : Promise.resolve(null);

export const getNetwork = (signal: AbortSignal) => fromDatabase
  ? read<NetSnapshot>('network', signal)
  : Promise.resolve(example);

export const getActivity = (params: URLSearchParams, signal: AbortSignal) => fromDatabase
  ? read<ActivityPage>(`activity?${params}`, signal)
  : Promise.resolve(sampleActivity(params));

export const getUsage = (device: string, signal: AbortSignal) => fromDatabase
  ? read<UsageDay[]>(`usage?${new URLSearchParams({ device })}`, signal)
  : Promise.resolve(sampleUsage(device));
