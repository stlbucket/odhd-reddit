/**
 * The gate friends (owner 2026-11-21): four people who each have a kind of special sheep. One comes to the
 * gate, on the side away from One Dude, while a sheep of her kind is taken (Take This), and says a word as
 * it is penned; the Dude answers a second later. `height` is in game units (1 = 0.1 m; the Dude is 20.8).
 */
export interface Friend {
  id: 'mary' | 'bo' | 'red' | 'mod';
  name: string;
  /** The sim's kind id of her sheep. */
  kind: 'lamb' | 'black' | 'yearling' | 'golden';
  /** What she says as it is penned… */
  says: string;
  /** …and what One Dude says back. */
  reply: string;
  height: number;
}

export const FRIENDS: readonly Friend[] = [
  { id: 'mary', name: 'Mary', kind: 'lamb', says: "I'm off to school!", reply: "I'm proud of you", height: 12.5 },
  { id: 'bo', name: 'Bo', kind: 'black', says: 'Thank you for finding my sheep.', reply: "It's what you pay me for", height: 19.5 },
  { id: 'red', name: 'Red', kind: 'yearling', says: 'You are a brave little ewe!', reply: 'Oh, you two...', height: 19.5 },
  { id: 'mod', name: 'Mod', kind: 'golden', says: 'This will make a lovely rug!', reply: 'The rug is not the issue here.', height: 17.2 },
];

/** Whose sheep a kind is, or null. */
export function friendFor(kind: string): Friend | null {
  return FRIENDS.find((f) => f.kind === kind) ?? null;
}
