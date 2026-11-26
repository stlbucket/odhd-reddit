/**
 * Pure helpers shared by the HUD, the score card, the pad and the demo line (ported from
 * web/sheep/lib/sheep-score-ui.js, sheep-pad-ui.js and 3d.html §3). DOM-free: tested in Node.
 */

/** 12345.6 → "12,346". */
export const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');

/** Seconds → "m:ss" (never negative). */
export function clock(s: number): string {
  const v = Math.max(0, s);
  return `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
}

/** A fraction → a percent with sensible precision: 0.0123 → "1.2 %", 0.5 → "50 %", 12.3 → "1,230 %". */
export function pct(f: number): string {
  const v = f * 100;
  return `${v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(0) : v.toFixed(1)} %`;
}

/** HTML-escape text going into innerHTML. */
export const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** Local date → the day's seed, e.g. 2026-11-19 → 20261119 (RM4, owner Q88). */
export const dailySeed = (d: Date): number => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

export interface FlashOpts {
  easy?: boolean;
  side?: number;
  impulse?: string;
  push?: boolean;
}

/** The pad's own words for a command just given (verb + opts); `current` is the dog's command before it. */
export function commandLabel(current: string, cmd: string, opts: FlashOpts = {}): string {
  if (cmd === 'battle_stations') return 'BATTLE STATIONS';
  if (cmd === 'bark' || cmd === 'shove' || cmd === 'stand') return cmd.toUpperCase(); // the verbs of their own (owner 2026-11-19); the shepherd's COMMAND_LINES keys
  if (cmd === 'walk_on' && current === 'easy' && opts.push !== false && opts.impulse) return ({ bark: 'BARK', lean: 'LEAN' } as Record<string, string>)[opts.impulse] ?? 'SHOVE'; // E3: a flavoured walk-on from easy is an impulse; a plain one is a walk on (the shove went 2026-11-21)
  if (cmd === 'come_by') return opts.easy ? 'COME EASY' : 'COME BY';
  if (cmd === 'away') return opts.easy ? 'AWAY EASY' : 'AWAY';
  if (cmd === 'lie_down') return (opts.side ?? 0) < 0 ? 'LEFT DOWN' : (opts.side ?? 0) > 0 ? 'RIGHT DOWN' : 'LIE DOWN';
  return ({ walk_on: 'WALK ON', easy: 'EASY', that_ll_do: "THAT'LL DO", get_back: 'GET BACK', get_out: 'GET OUT', steady: 'STEADY', look_back: 'LOOK BACK', stay_there: 'STAY THERE' } as Record<string, string>)[cmd] ?? "THAT'LL DO"; // an unknown verb is a recall in the sim
}

/**
 * What the SHEPHERD pad's Easy and Lie Down buttons (and their keys) send, given the dog's live command (owner 2026-11-20):
 * Easy on a come by / away keeps the flank and makes it gentle; Lie Down off a flank drops him turned
 * to that side (come by = left), and a repeat while he is down keeps the side he has; Walk On off an
 * easy is the full drive (the arcade pad's short push is not on this pad).
 */
export function padCommand(cmd: string, dog: { command: string; lieSide?: number }): string {
  const flank = dog.command === 'come_by' || dog.command === 'away';
  if (cmd === 'easy' && flank) return `${dog.command}_easy`;
  if (cmd === 'walk_on' && dog.command === 'easy') return 'walk_on_drive';
  if (cmd === 'lie_down') {
    const side = flank ? (dog.command === 'come_by' ? -1 : 1) : dog.command === 'lie_down' ? (dog.lieSide ?? 0) : 0;
    if (side) return side < 0 ? 'lie_down_left' : 'lie_down_right';
  }
  return cmd;
}

/**
 * What the ARCADE-2 pad's one Easy and one Lie Down send, given the dog's live command (owner 2026-11-25).
 * Easy: on a come by / away, that flank made gentle; lying down with his eye to a side, the gentle flank of that
 * side (left = come by); otherwise the slow drive. Lie Down: off a flank, gentle or not, he drops turned to that
 * side, and a repeat while he is down keeps the side he has. Walk On stays the arcade pad's.
 */
export function arcade2Command(cmd: string, dog: { command: string; lieSide?: number }): string {
  if (cmd === 'easy' && dog.command === 'lie_down' && dog.lieSide) return dog.lieSide < 0 ? 'come_by_easy' : 'away_easy';
  return cmd === 'easy' || cmd === 'lie_down' ? padCommand(cmd, dog) : cmd;
}

/**
 * Where the arcade-2 pad's Easy button stands (owner 2026-11-25): 0 it reads `easy`, 1 he is on its easy (two thirds
 * of full pace) and it reads `steady`, 2 he is on its steady (one third) and it reads `stay there`, 3 he is on stay
 * there, stopped, and it still reads that. Any other command puts it back to 0 (the sim clears `pace`).
 */
export function arcade2Level(dog: { command: string; pace?: number }): 0 | 1 | 2 | 3 {
  if (dog.command === 'stay_there') return 3;
  return dog.pace === 1 ? 1 : dog.pace === 2 ? 2 : 0;
}

/** What a press on the arcade-2 pad sends: the command, the pace that rides on it (session.issue) and what the shepherd says. */
export function arcade2Press(cmd: string, dog: { command: string; lieSide?: number; pace?: number }): { send: string; pace?: number; say?: string } {
  const send = arcade2Command(cmd, dog);
  if (cmd === 'lie_down') return send === cmd ? { send } : { send, say: 'LIE DOWN' };
  if (cmd !== 'easy') return { send };
  const level = arcade2Level(dog);
  if (level >= 2) return { send: 'stay_there' };
  return level === 1 ? { send, pace: 2, say: 'STEADY' } : { send, pace: 1, say: 'EASY' };
}

/** The pad buttons lit for what `displayCommand` reports: a variant lights its long button and its flank. */
export function litButtons(shown: string): string[] {
  return (
    ({ come_by_easy: ['come_by', 'easy'], away_easy: ['away', 'easy'], lie_down_left: ['come_by', 'lie_down'], lie_down_right: ['away', 'lie_down'] } as Record<string, string[]>)[shown] ?? [shown]
  );
}

/** The demo line's name for the dog's live command. */
export const COMMAND_NAMES: Record<string, string> = { come_by: 'COME BY', away: 'AWAY', walk_on: 'WALK ON', easy: 'EASY', lie_down: 'LIE DOWN', that_ll_do: "THAT'LL DO", stand: 'STAND', stay_there: 'STAY THERE' };

type Pick = string | [string, 'bark' | 'lean'];
const HOTKEYS: Record<string, { plain: Pick; shift?: Pick; alt?: Pick; altShift?: Pick }> = {
  ArrowLeft: { plain: 'come_by', shift: 'come_by_easy', alt: 'lie_down_left' },
  ArrowUp: { plain: 'walk_on', shift: 'easy', alt: ['walk_on', 'lean'], altShift: ['walk_on', 'bark'] },
  ArrowRight: { plain: 'away', shift: 'away_easy', alt: 'lie_down_right' },
  ArrowDown: { plain: 'lie_down', shift: 'stand' }, // ⇧↓ is always stand (owner 2026-11-20)
  Enter: { plain: 'that_ll_do' },
};

/** A command key → [pad command, impulse?], or null (3d.html HOTKEYS). */
export function hotkey(key: string, shift: boolean, alt: boolean): [string, 'bark' | 'lean' | undefined] | null {
  const m = HOTKEYS[key];
  if (!m) return null;
  const pick = (alt && shift && m.altShift) || (alt && m.alt) || (shift && m.shift) || m.plain;
  return Array.isArray(pick) ? [pick[0], pick[1]] : [pick, undefined];
}

/** The impulse a click carries: Shift = bark, Alt = lean. */
export const flavorOf = (ev: { shiftKey: boolean; altKey: boolean }): 'bark' | 'lean' | undefined => (ev.shiftKey ? 'bark' : ev.altKey ? 'lean' : undefined);

/** The flock-stress bar: width (0–100 %) and colour from the mean stress (0–1). */
export function stressBar(mean: number): { width: string; color: string } {
  return { width: `${(Math.min(1, mean * 2) * 100).toFixed(1)}%`, color: `rgb(${Math.round(110 + 145 * mean)},${Math.round(200 - 170 * mean)},80)` };
}
