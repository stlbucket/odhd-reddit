/**
 * What can be said (docs/plan-voice.md): each phrase as the recogniser's model wants it, in the model's own word
 * pieces. The pieces are the model's vocabulary (`public/voice/tokens.txt`), cut by its own tokenizer (`bpe.model`,
 * `scripts/voice-build.sh` says how): never written by hand, a piece the model does not have is a phrase it cannot
 * hear. `phrases.test.ts` holds every piece to that file.
 */
export interface Phrase {
  /** As it is shown and reported: `come by`. */
  say: string;
  /** The pad's command it is (src/ui/controls.ts), for the step after this one. */
  cmd: string;
  /** The model's pieces. */
  pieces: string;
  /**
   * One short word is easily missed: it is given a boost and a lower bar than the recogniser's own (1 and 0.25).
   * Found on synthesised voices (2026-12-04), where `away`, `nip` and `down` were not heard at all without it.
   */
  short?: boolean;
}

/** A short word's boost and bar (the keywords file's `:` and `#`). */
export const SHORT_BOOST = 4;
export const SHORT_BAR = 0.05;

export const PHRASES: readonly Phrase[] = [
  { say: 'come by', cmd: 'come_by', pieces: '▁COME ▁BY' },
  { say: 'come bye', cmd: 'come_by', pieces: '▁COME ▁BY E' },
  { say: 'away', cmd: 'away', pieces: '▁AWAY', short: true },
  { say: 'away to me', cmd: 'away', pieces: '▁AWAY ▁TO ▁ME' },
  { say: 'walk on', cmd: 'walk_on', pieces: '▁W AL K ▁ON' },
  { say: 'walk up', cmd: 'walk_on', pieces: '▁W AL K ▁UP' },
  { say: 'stay there', cmd: 'stay_there', pieces: '▁STA Y ▁THERE' },
  // no `stay` alone: it answers before `stay there` is finished, and the two are one command anyway
  { say: 'easy', cmd: 'easy', pieces: '▁E AS Y', short: true },
  { say: 'steady', cmd: 'steady', pieces: '▁ST E AD Y', short: true },
  { say: 'lie down', cmd: 'lie_down', pieces: '▁LI E ▁DOWN' },
  { say: 'down', cmd: 'lie_down', pieces: '▁DOWN', short: true },
  { say: "that'll do", cmd: 'that_ll_do', pieces: "▁THAT ' LL ▁DO" },
  { say: 'that will do', cmd: 'that_ll_do', pieces: '▁THAT ▁WILL ▁DO' },
  { say: 'nip', cmd: 'heel_nip', pieces: '▁ N I P', short: true },
];

/** A phrase's name in the recogniser's answer: one word, since the keywords file is cut at spaces. */
export const nameOf = (say: string): string => say.replace(/ /g, '_');

/** The keywords file the recogniser is given: one phrase a line: its pieces, a short word's boost and bar, and then `@` its name. */
export function keywordsFile(phrases: readonly Phrase[] = PHRASES): string {
  return phrases.map((p) => `${p.pieces}${p.short ? ` :${SHORT_BOOST} #${SHORT_BAR}` : ''} @${nameOf(p.say)}`).join('\n');
}

/** The phrase a recogniser's answer names, or none. */
export function phraseOf(keyword: string, phrases: readonly Phrase[] = PHRASES): Phrase | null {
  return phrases.find((p) => nameOf(p.say) === keyword) ?? null;
}
