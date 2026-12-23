import type { Card, CardId, Color, Face, Seat, Sign, Team } from './types';

export const COLORS: readonly Color[] = ['r', 'b', 'y', 'g'];
export const SIGNS: readonly Sign[] = ['t', 'o', 'x'];
export const NUMBERS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];
export const SEATS: readonly Seat[] = [0, 1, 2, 3];

export const COLOR_NAMES: Record<Color, string> = { r: 'red', b: 'blue', y: 'yellow', g: 'green' };
export const SIGN_NAMES: Record<Sign, string> = { t: 'triangle', o: 'circle', x: 'cross' };
export const SIGN_GLYPHS: Record<Sign, string> = { t: '∆', o: 'o', x: 'x' };

export const WILDS: readonly CardId[] = ['W1', 'W2', 'W3', 'W4', 'W5'];
export const THIEVES: readonly CardId[] = ['T1', 'T2', 'T3'];
export const SHIELDS: readonly CardId[] = ['S1', 'S2', 'S3'];
export const JOKERS: readonly CardId[] = ['J1', 'J2', 'J3'];
export const HIDDEN: CardId = '?';

export const faceId = (f: Face): CardId => `${f.color}${f.number}${f.sign}`;

const CATALOG = new Map<CardId, Card>();
for (const color of COLORS)
  for (const number of NUMBERS)
    for (const sign of SIGNS) {
      const face: Face = { color, number, sign };
      CATALOG.set(faceId(face), { kind: 'colored', ...face });
    }
export const COLORED_CARDS: readonly CardId[] = [...CATALOG.keys()];
for (const id of WILDS) CATALOG.set(id, { kind: 'wild' });
for (const id of THIEVES) CATALOG.set(id, { kind: 'thief' });
for (const id of SHIELDS) CATALOG.set(id, { kind: 'shield' });
/** The 95 shuffled cards. Jokers are kept beside the deck. */
export const DECK_CARDS: readonly CardId[] = [...CATALOG.keys()];
for (const id of JOKERS) CATALOG.set(id, { kind: 'joker' });

const HIDDEN_CARD: Card = { kind: 'hidden' };
export const card = (id: CardId): Card => CATALOG.get(id) ?? HIDDEN_CARD;

/** What a card counts as in a set, or null when it can't be part of one. */
export function faceOf(id: CardId, jokers: Record<CardId, Face>): Face | null {
  const c = card(id);
  if (c.kind === 'colored') return c;
  if (c.kind === 'joker') return jokers[id] ?? null;
  return null;
}

export const teamOf = (seat: Seat): Team => (seat % 2) as Team;
export const partnerOf = (seat: Seat): Seat => ((seat + 2) % 4) as Seat;
export const nextSeat = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;
export const areOpponents = (a: Seat, b: Seat): boolean => teamOf(a) !== teamOf(b);

/** Short name as used in the rules, for example r5∆. */
export function cardLabel(id: CardId, jokers: Record<CardId, Face> = {}): string {
  const c = card(id);
  switch (c.kind) {
    case 'colored':
      return `${c.color}${c.number}${SIGN_GLYPHS[c.sign]}`;
    case 'joker': {
      const f = jokers[id];
      return f ? `Joker (${f.color}${f.number}${SIGN_GLYPHS[f.sign]})` : 'Joker';
    }
    case 'wild':
      return 'Wild';
    case 'thief':
      return 'Thief';
    case 'shield':
      return 'Shield';
    default:
      return 'card';
  }
}

export const faceName = (f: Face): string =>
  `${COLOR_NAMES[f.color]} ${f.number} ${SIGN_NAMES[f.sign]}`;

/** Fisher–Yates. `rng` returns a number in [0, 1). */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
