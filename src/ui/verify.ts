import type { RunVerdict } from '../game/day-run';
import type { Host } from './host';

/**
 * `verify a run`, a row of the diagnostics popup (reddit/docs/plan.md, M5 and Q21; owner 2026-11-27): a player who
 * may see diagnostics names a player (blank: themselves) and a day, and the host's server replays that stored run and
 * says what came of it. The row is there only where the host has a server to ask (`Host.verifyRun`): never on the
 * website. The server checks the allow-list again itself.
 */

const n = (v: number): string => v.toLocaleString('en');

/** What the row says of a verdict: one line. */
export function verdictLine(v: RunVerdict): string {
  if (!v.ok) return `not verified: ${v.message}`;
  const who = `u/${v.username}, day ${v.day}${v.state === 'abandoned' ? ' (closed mid-way)' : ''}`;
  const took = `${(v.ms / 1000).toFixed(1)} s`;
  switch (v.outcome) {
    case 'match':
      return `VERIFIED: ${who}: score ${n(v.claimed)}, replayed the same (${n(v.ticks)} ticks in ${took})`;
    case 'mismatch':
      return `MISMATCH: ${who}: claimed ${n(v.claimed)}, replayed ${n(v.replayed ?? 0)}: the board now has the replay's (${n(v.ticks)} ticks in ${took})`;
    case 'out-of-time':
      return `UNVERIFIED: ${who}: the server ran out of time at tick ${n(v.ticksReplayed)} of ${n(v.ticks)} (${took}); claimed ${n(v.claimed)} stays listed`;
    default:
      return `UNVERIFIED: ${who}: the run cannot be replayed${v.message ? ` (${v.message})` : ''}; claimed ${n(v.claimed)} stays listed`;
  }
}

/** Wire the row. `day`: the page's day once known (the day field starts on it). */
export function installVerify(doc: Document, verify: Host['verifyRun'], day: Promise<number | null>): void {
  const row = doc.getElementById('diag-verify');
  const user = doc.querySelector<HTMLInputElement>('#diag-verify-user');
  const dayIn = doc.querySelector<HTMLInputElement>('#diag-verify-day');
  const go = doc.querySelector<HTMLButtonElement>('#diag-verify-go');
  const out = doc.getElementById('diag-verify-out');
  if (!row || !user || !dayIn || !go || !out || !verify) return;
  row.hidden = false;
  void day.then((d) => {
    if (d !== null && dayIn.value === '') dayIn.value = String(d);
  });
  go.addEventListener('click', () => {
    const d = Number(dayIn.value);
    if (!Number.isInteger(d)) {
      out.textContent = 'name a day: its number';
      return;
    }
    go.disabled = true;
    out.textContent = 'replaying on the server: a long run can take 26 s…';
    void verify(d, user.value.trim())
      .then(
        (v) => {
          out.textContent = verdictLine(v);
          console.info(`[verify] ${v.ok ? `${v.outcome}: claimed ${v.claimed}, replayed ${v.replayed ?? 'nothing'}, ${v.ms} ms` : `not verified (${v.reason})`}`);
        },
        () => {
          out.textContent = 'not verified: no answer';
        },
      )
      .finally(() => {
        go.disabled = false;
      });
  });
}
