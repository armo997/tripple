import {
  SEATS,
  SETS_TO_WIN,
  activeLayer,
  applyAction,
  areOpponents,
  bestSets,
  card,
  cardsOf,
  faceId,
  faceOf,
  legalActions,
  partnerOf,
  setPatterns,
  setsOf,
  stealsLeft,
  swapsLeft,
  teamOf,
  teamSets,
  withHiddenDeck,
  type Action,
  type CardId,
  type PublicState,
  type Seat,
  type Team,
} from '../engine';

export type BotLevel = 'easy' | 'normal';

/**
 * Picks a legal move. Bots get the same public state as everyone else, so they
 * can't see the deck: cards drawn while thinking ahead are blanks.
 */
export function chooseAction(
  state: PublicState,
  seat: Seat,
  level: BotLevel,
  rng: () => number = Math.random,
): Action {
  const moves = legalActions(state, seat);
  return level === 'easy' ? chooseEasy(state, seat, moves, rng) : chooseNormal(state, seat, moves, rng);
}

const after = (state: PublicState, seat: Seat, action: Action): PublicState => {
  const r = applyAction(withHiddenDeck(state), seat, action);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

const pick = <T>(items: readonly T[], rng: () => number): T => items[Math.floor(rng() * items.length)];

/** Random, but usually takes a move that completes a set when there is one. */
function chooseEasy(state: PublicState, seat: Seat, moves: Action[], rng: () => number): Action {
  if (rng() < 0.75) {
    const team = teamOf(seat);
    const now = teamSets(state, team).count;
    const completing = moves.filter((m) => m.type !== 'pass' && teamSets(after(state, seat, m), team).count > now);
    if (completing.length) return pick(completing, rng);
  }
  // Choose the kind of move first; otherwise the many swaps would drown out everything else.
  const kinds = [...new Set(moves.map((m) => m.type))].filter((k) => k !== 'pass' || rng() < 0.3);
  if (kinds.length === 0) return { type: 'pass' };
  const kind = pick(kinds, rng);
  return pick(moves.filter((m) => m.type === kind), rng);
}

function chooseNormal(state: PublicState, seat: Seat, moves: Action[], rng: () => number): Action {
  // The trade is free, so take it whenever it's there and only weigh what to declare.
  const trades = moves.filter((m) => m.type === 'joker');
  const pool = trades.length ? trades : moves;
  let best = pool[0];
  let bestScore = -Infinity;
  for (const move of pool) {
    const score = evaluate(after(state, seat, move), seat) + rng() * 0.5;
    if (score > bestScore) {
      best = move;
      bestScore = score;
    }
  }
  return best;
}

const WIN = 100_000;
const SET = 100;
/** Worth of a set that is one card short, by where the missing card is. */
const NEAR = { market: 14, opponent: 7, unseen: 5, partner: 2 } as const;
const HELD = { wild: 26, shield: 16, thief: 9 } as const;

/** How good a position is for `seat`'s team, right after `seat` has moved. */
export function evaluate(s: PublicState, seat: Seat): number {
  const mine = teamOf(seat);
  if (s.result) return s.result.winner === null ? 0 : s.result.winner === mine ? WIN : -WIN;

  const where = new Map<CardId, Seat | 'market' | 'gone'>();
  for (const id of s.discard) where.set(id, 'gone');
  for (const id of s.market) where.set(id, 'market');
  for (const o of SEATS) for (const id of cardsOf(s, o)) where.set(id, o);

  const counts: [number, number] = [0, 0];
  let score = 0;
  for (const p of SEATS) {
    const sign = teamOf(p) === mine ? 1 : -0.85;
    const sets = setsOf(s, p).sets.length;
    counts[teamOf(p)] += sets;
    score += sign * (sets * SET + potential(s, p, where) + reserves(s, p));
  }
  score += marketThreats(s, seat, counts);
  score -= exposure(s, mine);
  return score;
}

/** Sets that miss exactly one card. */
function potential(s: PublicState, p: Seat, where: Map<CardId, Seat | 'market' | 'gone'>): number {
  const faces = new Set<CardId>();
  for (const id of cardsOf(s, p)) {
    const f = faceOf(id, s.jokers);
    if (f) faces.add(faceId(f));
  }
  let total = 0;
  for (const { faces: need } of setPatterns(s.trump)) {
    const missing = need.filter((f) => !faces.has(f));
    if (missing.length !== 1) continue;
    const at = where.get(missing[0]);
    if (at === undefined) total += NEAR.unseen;
    else if (at === 'market') total += NEAR.market;
    else if (at === 'gone') continue;
    else total += at === partnerOf(p) ? NEAR.partner : NEAR.opponent;
  }
  return total;
}

/** High trump cards and specials are worth keeping for the right moment. */
function reserves(s: PublicState, p: Seat): number {
  let total = 0;
  for (const id of s.players[p].hand) {
    const c = card(id);
    if (c.kind === 'colored' && c.color === s.trump) total += 1 + c.number * 1.6;
    else if (c.kind === 'wild' || c.kind === 'thief' || c.kind === 'shield') total += HELD[c.kind];
  }
  return total;
}

/** Sets that others could complete by taking a market card before `seat` moves again. */
function marketThreats(s: PublicState, seat: Seat, counts: [number, number]): number {
  let score = 0;
  for (const p of SEATS) {
    if (p === seat || swapsLeft(s, p) <= 0) continue;
    const held = cardsOf(s, p);
    const now = bestSets(held, s.trump, s.jokers).sets.length;
    let gain = 0;
    for (const id of s.market)
      gain = Math.max(gain, bestSets([...held, id], s.trump, s.jokers).sets.length - now);
    if (gain === 0) continue;
    const wins = counts[teamOf(p)] + gain >= SETS_TO_WIN;
    score += areOpponents(seat, p) ? (wins ? -900 : -45 * gain) : wins ? 300 : 15 * gain;
  }
  return score;
}

/** Sets that hang on a stolen card the opponents can take right back. */
function exposure(s: PublicState, mine: Team): number {
  let risk = 0;
  for (const stack of s.stacks) {
    if (teamOf(stack.holder) !== mine || stack.locked) continue;
    const held = cardsOf(s, stack.holder);
    const lost =
      bestSets(held, s.trump, s.jokers).sets.length -
      bestSets(held.filter((id) => id !== stack.target), s.trump, s.jokers).sets.length;
    if (lost <= 0) continue;
    const active = card(activeLayer(stack).card);
    const threatened = SEATS.some(
      (o) =>
        teamOf(o) !== mine &&
        s.players[o].hand.some((id) => {
          const c = card(id);
          if (active.kind === 'wild') return c.kind === 'shield' && teamOf(activeLayer(stack).from) !== mine;
          if (c.kind === 'wild') return true;
          return (
            c.kind === 'colored' && active.kind === 'colored' &&
            c.color === s.trump && c.number >= active.number && stealsLeft(s, o) > 0
          );
        }),
    );
    if (threatened) risk += 45 * lost;
  }
  return risk;
}
