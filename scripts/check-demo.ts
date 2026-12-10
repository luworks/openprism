import assert from 'node:assert/strict';
import { example } from '../web/src/example';
import { sampleActivity, sampleUsage } from '../web/src/sample';

const [backend, base] = process.argv.slice(2);
assert.ok(backend && base, 'Usage: bun scripts/check-demo.ts <database> <base URL>');

async function json(path: string) {
  const response = await fetch(new URL(path, base));
  assert.equal(response.status, 200, path);
  return response.json();
}

assert.deepEqual(await json('/api/health'), { database: backend });
assert.deepEqual(await json('/api/network'), example);

for (const query of ['', 'offset=15', 'offset=120', 'q=ATLAS&device=Studio&source=Browser+visit', 'q=%25', 'q=_', 'q=missing']) {
  assert.deepEqual(await json(`/api/activity?${query}`), sampleActivity(new URLSearchParams(query)), query);
}

for (const device of ['', 'Builder', 'missing']) {
  assert.deepEqual(await json(`/api/usage?${new URLSearchParams({ device })}`), sampleUsage(device), device);
}

const response = await fetch(new URL('/', base));
assert.equal(response.status, 200);
const html = await response.text();
assert.match(html, /OpenPrism · Interactive demo/);
const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)];
assert.ok(assets.length >= 2);
for (const [, asset] of assets) {
  assert.equal((await fetch(new URL(asset, base))).status, 200, asset);
}
console.log(`${backend}: network, activity filters and pagination, usage totals, and web assets passed`);
