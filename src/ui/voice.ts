/**
 * Voice commands (docs/plan-voice.md, V2 and V3): what a heard phrase means on the pad the player has, a guard against
 * one phrase given twice, and `VoiceUI`, which listens while the settings' switch is on and hands each command to
 * the app. Its core is DOM-free: `voiceCommand`, `Once`.
 *
 * Nothing can be said that cannot be pressed: a phrase is its pad's button, or it is nothing. The listener and the
 * recogniser are loaded on the first switching on (`import()`), never before.
 */
import { PADS, type PadId } from './controls';
import type { Ears, Started, Why } from '../voice/listener';

/** The same command heard again within this long is one command: a phrase and its echo, or an utterance cut in two. */
export const AGAIN_MS = 700;

/** The nip: no pad's button, the stand-off's own (app.ts `heelNip`). */
export const NIP = 'heel_nip';

/**
 * Commands a pad has a button for and no phrase, each with why. `voice.test.ts` holds every pad's every command to
 * this list or to a phrase.
 */
export const NO_PHRASE: Readonly<Record<string, string>> = {
  stand: 'no phrase yet: its word pieces are to come from the model (scripts/voice-build.sh)',
  get_out: 'no phrase yet: its word pieces are to come from the model',
  get_back: 'no phrase yet: its word pieces are to come from the model',
  look_back: 'no phrase yet: its word pieces are to come from the model',
  // the old arcade pad's own buttons (hidden: controls.ts `SHOWN_PADS`), each two commands in one press
  come_by_easy: 'two commands in one button: said as come by, then easy',
  away_easy: 'two commands in one button: said as away, then easy',
  lie_down_left: 'a lie down with a side: said as lie down',
  lie_down_right: 'a lie down with a side: said as lie down',
};

/**
 * The command a heard phrase gives on this pad (`said`: the phrase's command, phrases.ts), or null when it gives none.
 * In a ram's stand-off nothing but the nip is heard, and the nip is heard nowhere else. `that'll do` is on every
 * page: the pad's own button, or the long one in the icon row. On the arcade pad `steady` is its Easy button, which
 * reads steady once he is on easy and goes on by itself (format.ts `arcadePress`).
 */
export function voiceCommand(said: string, pad: PadId, standoff: boolean): string | null {
  if (standoff || said === NIP) return standoff && said === NIP ? NIP : null;
  if (said === 'that_ll_do') return said;
  const has = (cmd: string): boolean => PADS[pad].controls.some((c) => c.cmd === cmd);
  if (has(said)) return said;
  if (said === 'steady' && PADS[pad].easyFaces?.includes('steady') && has('easy')) return 'easy';
  return null;
}

/** The guard against a command given twice (`AGAIN_MS`). */
export class Once {
  private last = '';
  private at = -Infinity;
  /** True: give it. False: it is the one just given, again. */
  take(cmd: string, nowMs: number): boolean {
    const again = cmd === this.last && nowMs - this.at < AGAIN_MS;
    this.last = cmd;
    this.at = nowMs;
    return !again;
  }
}

/** What the switch's row says: nothing, a line while it works, or why it is off again. */
export type VoiceState = { on: boolean; busy: boolean; said: string };

export interface VoiceHost {
  /** A phrase's command was heard (phrases.ts `cmd`): the app's to refuse or give. */
  heard(said: string): void;
  /** The switch's row is to show this. */
  state(s: VoiceState): void;
}

const LISTENING = 'listening: say come by, away, walk on, stay there, easy, lie down';

/**
 * Listens while it is on. `setOn(true)` fetches the recogniser, asks for the microphone and starts; it resolves to
 * whether it is listening. A refusal, a failed download and a microphone that stops all leave it off, with why.
 */
export class VoiceUI {
  private run: Extract<Started, { ok: true }> | null = null;
  private asked = 0;
  private readonly once = new Once();

  constructor(
    private readonly doc: Document,
    private readonly win: Window,
    private readonly host: VoiceHost,
    /** The ears to use; the browser's own when none are given (a test gives its own). */
    private readonly ears?: Ears,
  ) {}

  get on(): boolean {
    return this.run !== null;
  }

  async setOn(on: boolean): Promise<boolean> {
    const mine = ++this.asked;
    this.stop();
    if (!on) {
      this.host.state({ on: false, busy: false, said: '' });
      console.info('[voice] off');
      return false;
    }
    this.host.state({ on: true, busy: true, said: 'fetching the recogniser (about 8 MB), then asking for the microphone…' });
    const { startListening, browserEars } = await import('../voice/listener');
    const { phraseOf } = await import('../voice/phrases');
    const got = await startListening(
      this.ears ?? browserEars(this.doc, this.win),
      (name) => {
        const cmd = phraseOf(name)?.cmd;
        if (cmd && this.once.take(cmd, this.win.performance.now())) this.host.heard(cmd);
      },
      (why) => this.ended(why),
    );
    if (mine !== this.asked) {
      // switched off, or on again, while this one was starting: it is not the one wanted
      if (got.ok) got.stop();
      return this.on;
    }
    if (!got.ok) {
      this.ended(got.why);
      return false;
    }
    this.run = got;
    this.host.state({ on: true, busy: false, said: LISTENING });
    console.info('[voice] listening');
    return true;
  }

  private ended(why: Why): void {
    this.run = null;
    this.host.state({ on: false, busy: false, said: why.said });
    console.info(`[voice] off: ${why.kind}`);
  }

  private stop(): void {
    this.run?.stop();
    this.run = null;
  }
}
