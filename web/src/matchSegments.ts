export type Segment = { text: string; hit: boolean };

export function matchSegments(text: string, query: string): Segment[] {
  const needle = query.trim().toLowerCase();
  if (!text) return [];
  if (!needle) return [{ text, hit: false }];
  const hay = text.toLowerCase();
  if (hay.length !== text.length) return [{ text, hit: false }];
  const out: Segment[] = [];
  let at = 0;
  for (let found = hay.indexOf(needle); found >= 0; found = hay.indexOf(needle, at)) {
    if (found > at) out.push({ text: text.slice(at, found), hit: false });
    at = found + needle.length;
    out.push({ text: text.slice(found, at), hit: true });
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false });
  return out;
}
