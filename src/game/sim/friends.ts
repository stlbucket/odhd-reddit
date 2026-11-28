/**
 * The gate friends (owner 2026-11-21): four people who each have a kind of special sheep. One comes to the
 * gate, on the side away from the shepherd, while a sheep of her kind is taken (Take This), and says a word as
 * it is penned; the shepherd answers a second later. `height` is in game units (1 = 0.1 m; the shepherd is 20.8).
 *
 * Owner 2026-11-27: they are shown nowhere (`FRIENDS_SHOWN`). The sim still says who would be at the gate and
 * queues her words, as the recorded games have it; the page draws nobody, says nothing and gives them no card,
 * and their models (`public/assets/{Mary,Bo,Red,Mod}`) are kept but not loaded.
 */
export const FRIENDS_SHOWN: boolean = false;

export interface Friend {
  id: 'mary' | 'bo' | 'red' | 'mod';
  name: string;
  /** The sim's kind id of her sheep. */
  kind: 'lamb' | 'black' | 'yearling' | 'golden';
  /** What she says as it is penned… */
  says: string;
  /** …and what the shepherd says back. */
  reply: string;
  height: number;
}

export const FRIENDS: readonly Friend[] = [
  { id: 'mary', name: 'Mary', kind: 'lamb', says: "I'm off to school!", reply: "I'm proud of you", height: 12.5 },
  { id: 'bo', name: 'Bo', kind: 'black', says: 'Thank you for finding my sheep.', reply: "It's what you pay me for", height: 19.5 },
  { id: 'red', name: 'Red', kind: 'yearling', says: 'You are a brave little ewe!', reply: 'Oh, you two...', height: 19.5 },
  { id: 'mod', name: 'Mod', kind: 'golden', says: 'This will make a lovely jumper!', reply: 'She is a sheep, not a jumper.', height: 17.2 },
];

/** Whose sheep a kind is, or null. */
export function friendFor(kind: string): Friend | null {
  return FRIENDS.find((f) => f.kind === kind) ?? null;
}
