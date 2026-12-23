import { DECK_CARDS, JOKERS, applyAction, type Action, type CardId, type GameState, type Seat } from '../src/engine';

/** Deterministic RNG for repeatable shuffles. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Setup extends Partial<Omit<GameState, 'players'>> {
  hands?: [string, string, string, string];
}

/** A table with green as trump. Hands are space-separated card ids; the deck is the rest. */
export function table(setup: Setup = {}): GameState {
  const { hands = ['', '', '', ''], ...rest } = setup;
  const split = hands.map((h) => h.split(' ').filter(Boolean));
  const base: GameState = {
    trump: 'g',
    players: split.map((hand) => ({ hand, swaps: 0, steals: 0 })) as GameState['players'],
    market: [],
    stacks: [],
    thiefSteals: [],
    discard: [],
    jokersLeft: [...JOKERS],
    jokers: {},
    deck: [],
    deckCount: 0,
    startSeat: 0,
    turn: 0,
    turnNo: 1,
    round: 1,
    countedCycles: 0,
    cycleTurns: 0,
    cycleHasSpecial: false,
    log: [],
    logCount: 0,
    result: null,
    ...rest,
  };
  if (!rest.deck) {
    const used = new Set([...split.flat(), ...base.market, ...base.discard]);
    for (const st of base.stacks) [st.target, ...st.layers.map((l) => l.card)].forEach((c) => used.add(c));
    base.deck = DECK_CARDS.filter((c) => !used.has(c));
  }
  base.deckCount = base.deck.length;
  return base;
}

export function play(state: GameState, seat: Seat, action: Action): GameState {
  const r = applyAction(state, seat, action);
  if (!r.ok) throw new Error(`${JSON.stringify(action)}: ${r.reason}`);
  return r.state;
}

/** Everyone passes until it is `seat`'s turn. */
export function passUntil(state: GameState, seat: Seat): GameState {
  while (state.turn !== seat) state = play(state, state.turn, { type: 'pass' });
  return state;
}

export const passes = (state: GameState, n: number): GameState => {
  for (let i = 0; i < n && !state.result; i++) state = play(state, state.turn, { type: 'pass' });
  return state;
};

export const hand = (s: GameState, seat: Seat): CardId[] => s.players[seat].hand;

/** Every card in the game, wherever it is. */
export function allCards(s: GameState): CardId[] {
  return [
    ...s.players.flatMap((p) => p.hand),
    ...s.market,
    ...s.stacks.flatMap((st) => [st.target, ...st.layers.map((l) => l.card)]),
    ...s.discard,
    ...s.deck,
    ...s.jokersLeft,
  ].sort();
}
