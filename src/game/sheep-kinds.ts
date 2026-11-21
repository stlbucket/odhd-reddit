/**
 * How each kind of sheep is drawn: its wool colour and its size beside an ordinary ewe. One table
 * for the 3D view (view/actors.ts) and the sheep guide popup (ui/sheep-guide.ts). No three.js here.
 */
export const WOOL_HEX = 0xf4f2ea;
/** POC-v14 FO4 / FO6 (golden, ram) and POC-v15 FO8–FO10 (black, bell, yearling). A lamb is ordinary wool, only small. */
export const KIND_HEX: Record<string, number> = { golden: 0xf5c230, ram: 0xb39a7c, black: 0x2a2a30, bell: 0x8fc4f0, yearling: 0xf3d2b4 };

/** A lamb is small, a ram is big; POC-v15: a yearling is slight (`yearlingSize`), the bellwether a little larger. */
export function kindSize(kind: string, p: { yearlingSize?: number }): number {
  return kind === 'lamb' ? 0.62 : kind === 'ram' ? 1.28 : kind === 'yearling' ? (p.yearlingSize ?? 0.8) : kind === 'bell' ? 1.12 : 1;
}
