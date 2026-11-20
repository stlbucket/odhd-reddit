// The build stamp: `weld-build.json` beside index.html (contract §2). No usable stamp = a dev
// build (§5.5).
import { STAMP_FILE, type BuildStamp } from './types';

const ID = /^[a-z]+_[a-z0-9]+$/;
const KEY = /^ik_[a-z0-9]+\.[A-Za-z0-9]{24,128}$/;

/** `BuildStamp::problems`: empty when the stamp is usable. */
export function stampProblems(s: Partial<BuildStamp> | null | undefined): string[] {
  if (!s || typeof s !== 'object') return ['no stamp'];
  const out: string[] = [];
  if (s.schema !== 1) out.push(`schema ${s.schema} (expected 1)`);
  if (typeof s.commit !== 'string' || !/^[0-9a-f]{40}$/.test(s.commit)) out.push('commit is not 40 lower-case hex');
  if (typeof s.game !== 'string' || !ID.test(s.game) || !s.game.startsWith('prj_')) out.push('game id is not `prj_…`');
  if (typeof s.build !== 'string' || !ID.test(s.build) || !s.build.startsWith('bld_')) out.push('build id is not `bld_…`');
  const i = s.intake;
  if (!i || typeof i !== 'object') {
    out.push('no intake');
    return out;
  }
  if (typeof i.key !== 'string' || !KEY.test(i.key)) out.push('intake key is not `ik_<id>.<secret>`');
  if (typeof i.url !== 'string' || !(i.url.startsWith('https://') || i.url.startsWith('http://127.0.0.1')))
    out.push('intake url is not https');
  if (typeof i.hub_key !== 'string' || !i.hub_key) out.push('hub_key is empty');
  return out;
}

/** Fetch and check the stamp; `null` for a dev build (missing or unusable). */
export async function loadStamp(
  fetcher: typeof fetch,
  base: string = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/',
): Promise<BuildStamp | null> {
  try {
    const r = await fetcher(new URL(STAMP_FILE, base).toString(), { cache: 'no-store' });
    if (!r.ok) return null;
    const s = (await r.json()) as BuildStamp;
    return stampProblems(s).length ? null : s;
  } catch {
    return null;
  }
}
