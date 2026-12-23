import { COLORS, NUMBERS, SEATS, SIGNS, faceId, faceOf, teamOf } from './cards';
import type { CardId, Color, Face, PublicState, Seat, Team } from './types';

export type SetType = 'signs' | 'run' | 'colors';

export interface CardSet {
  type: SetType;
  cards: [CardId, CardId, CardId];
}

export interface SetSelection {
  sets: CardSet[];
  /** Orders selections of equal size by their card numbers, highest first. */
  strength: number;
}

interface Pattern {
  type: SetType;
  faces: [CardId, CardId, CardId];
}

const patternCache = new Map<Color, Pattern[]>();

/** Every set that exists when `trump` is the trump color, as face ids. */
export function setPatterns(trump: Color): Pattern[] {
  const cached = patternCache.get(trump);
  if (cached) return cached;
  const colors = COLORS.filter((c) => c !== trump);
  const out: Pattern[] = [];
  const add = (type: SetType, faces: Face[]) =>
    out.push({ type, faces: faces.map(faceId) as Pattern['faces'] });
  for (const color of colors)
    for (const number of NUMBERS) add('signs', SIGNS.map((sign) => ({ color, number, sign })));
  for (const color of colors)
    for (const sign of SIGNS)
      for (let n = 1; n <= 5; n++) add('run', [n, n + 1, n + 2].map((number) => ({ color, number, sign })));
  for (const number of NUMBERS)
    for (const sign of SIGNS) add('colors', colors.map((color) => ({ color, number, sign })));
  patternCache.set(trump, out);
  return out;
}

/** Every valid triple in `cards`, before the overlap rules are applied. */
export function candidateSets(
  cards: readonly CardId[],
  trump: Color,
  jokers: Record<CardId, Face>,
): CardSet[] {
  // A Joker can duplicate a card the player already has, so one face can map to several cards.
  const byFace = new Map<CardId, CardId[]>();
  for (const id of cards) {
    const face = faceOf(id, jokers);
    if (!face || face.color === trump) continue;
    const key = faceId(face);
    const list = byFace.get(key);
    if (list) list.push(id);
    else byFace.set(key, [id]);
  }
  const out: CardSet[] = [];
  if (byFace.size < 3) return out;
  for (const { type, faces } of setPatterns(trump)) {
    const a = byFace.get(faces[0]);
    if (!a) continue;
    const b = byFace.get(faces[1]);
    if (!b) continue;
    const c = byFace.get(faces[2]);
    if (!c) continue;
    for (const x of a) for (const y of b) for (const z of c) out.push({ type, cards: [x, y, z] });
  }
  return out;
}

/** Card numbers compare like digits: one 7 outranks any amount of 6s. Counts stay far below 64. */
const numberWeight = (n: number) => 64 ** (n - 1);

/**
 * The largest group of sets a player's cards support under the overlap rules: a card is in
 * at most 2 sets, and two sets share at most 1 card and only when their types differ.
 * Among equally large groups, the one with the highest card numbers wins, as in the tiebreak.
 */
export function bestSets(
  cards: readonly CardId[],
  trump: Color,
  jokers: Record<CardId, Face>,
): SetSelection {
  const candidates = candidateSets(cards, trump, jokers);
  if (candidates.length === 0) return { sets: [], strength: 0 };

  const masks = candidates.map((s) => s.cards.reduce((m, id) => m | (1 << cards.indexOf(id)), 0));
  const weights = cards.map((id) => {
    const f = faceOf(id, jokers);
    return f ? numberWeight(f.number) : 0;
  });

  let best: number[] = [];
  let bestStrength = 0;
  const chosen: number[] = [];

  const visit = (i: number, once: number, twice: number, strength: number) => {
    if (chosen.length + (candidates.length - i) < best.length) return;
    if (i === candidates.length) {
      if (chosen.length > best.length || (chosen.length === best.length && strength > bestStrength)) {
        best = [...chosen];
        bestStrength = strength;
      }
      return;
    }
    const mask = masks[i];
    const fits =
      (twice & mask) === 0 &&
      chosen.every((j) => {
        const shared = masks[j] & mask;
        if (shared === 0) return true;
        const single = (shared & (shared - 1)) === 0;
        return single && candidates[j].type !== candidates[i].type;
      });
    if (fits) {
      let added = 0;
      for (let k = 0; k < cards.length; k++) if (mask & ~once & (1 << k)) added += weights[k];
      chosen.push(i);
      visit(i + 1, once | mask, twice | (once & mask), strength + added);
      chosen.pop();
    }
    visit(i + 1, once, twice, strength);
  };
  visit(0, 0, 0, 0);

  return { sets: best.map((i) => candidates[i]), strength: bestStrength };
}

/** A player's cards for set purposes: their hand plus the stolen cards they currently hold. */
export function cardsOf(state: PublicState, seat: Seat): CardId[] {
  return [
    ...state.players[seat].hand,
    ...state.stacks.filter((s) => s.holder === seat).map((s) => s.target),
  ];
}

export const setsOf = (state: PublicState, seat: Seat): SetSelection =>
  bestSets(cardsOf(state, seat), state.trump, state.jokers);

export function teamSets(state: PublicState, team: Team): { count: number; strength: number } {
  let count = 0;
  let strength = 0;
  for (const seat of SEATS) {
    if (teamOf(seat) !== team) continue;
    const s = setsOf(state, seat);
    count += s.sets.length;
    strength += s.strength;
  }
  return { count, strength };
}
