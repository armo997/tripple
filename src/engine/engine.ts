import {
  COLORS,
  DECK_CARDS,
  HIDDEN,
  JOKERS,
  NUMBERS,
  SEATS,
  SIGNS,
  areOpponents,
  card,
  cardLabel,
  nextSeat,
  shuffle,
  teamOf,
} from './cards';
import { teamSets } from './sets';
import type {
  Action,
  ApplyResult,
  CardId,
  DealResult,
  Face,
  GameState,
  LogEntry,
  PassCause,
  PlayerState,
  PublicState,
  Seat,
  StealStack,
  Team,
} from './types';

export const HAND_SIZE = 10;
export const MARKET_SIZE = 6;
export const SETS_TO_WIN = 4;
export const CYCLES_PER_ROUND = 4;
export const SWAPS_PER_ROUND = 2;
export const STEALS_PER_ROUND = 2;
const LOG_LIMIT = 40;

/* ------------------------------------------------------------------ setup */

export function createDeal(opts: { startSeat: Seat; rng: () => number }): GameState {
  return dealFrom(shuffle(DECK_CARDS, opts.rng), opts.startSeat);
}

/** Deals from a fixed deck order: 10 cards to each player in turn, then the market. */
export function dealFrom(order: readonly CardId[], startSeat: Seat): GameState {
  const deck = [...order];
  const hands: CardId[][] = [[], [], [], []];
  let seat = startSeat;
  for (let i = 0; i < HAND_SIZE * 4; i++) {
    hands[seat].push(deck.shift()!);
    seat = nextSeat(seat);
  }
  const market = deck.splice(0, MARKET_SIZE);
  // The first colored card decides. Should all six be specials, the deck shows the next one.
  const decider = [...market, ...deck].map(card).find((c) => c.kind === 'colored');
  if (decider?.kind !== 'colored') throw new Error('The deck has no colored card');

  const player = (hand: CardId[]): PlayerState => ({ hand, swaps: 0, steals: 0 });
  const state: GameState = {
    trump: decider.color,
    players: [player(hands[0]), player(hands[1]), player(hands[2]), player(hands[3])],
    market,
    stacks: [],
    thiefSteals: [],
    discard: [],
    jokersLeft: [...JOKERS],
    jokers: {},
    deck,
    deckCount: deck.length,
    startSeat,
    turn: startSeat,
    turnNo: 1,
    round: 1,
    countedCycles: 0,
    cycleTurns: 0,
    cycleHasSpecial: false,
    log: [],
    logCount: 0,
    result: null,
  };
  addLog(state, { kind: 'deal', seat: null });
  // Someone could be dealt a winning table.
  if (SEATS.some((s) => teamSets(state, teamOf(s)).count >= SETS_TO_WIN)) {
    state.result = compareTeams(state, 'sets');
  }
  return state;
}

/** Strips the deck order, which nobody at the table may see. */
export function toPublic(state: GameState): PublicState {
  const { deck: _deck, ...rest } = state;
  return rest;
}

/** A playable state with an unknown deck, for looking ahead without peeking. */
export function withHiddenDeck(state: PublicState): GameState {
  return { ...state, deck: Array<CardId>(state.deckCount).fill(HIDDEN) };
}

/* --------------------------------------------------------------- legality */

export const swapsLeft = (s: PublicState, seat: Seat) => SWAPS_PER_ROUND - s.players[seat].swaps;
export const stealsLeft = (s: PublicState, seat: Seat) => STEALS_PER_ROUND - s.players[seat].steals;

export const activeLayer = (stack: StealStack) => stack.layers[stack.layers.length - 1];

const ownerOf = (s: PublicState, id: CardId): Seat | null =>
  SEATS.find((seat) => s.players[seat].hand.includes(id)) ?? null;

const stackOf = (s: PublicState, id: CardId): StealStack | undefined =>
  s.stacks.find((st) => st.target === id);

/** The first card of each special kind in a hand, when the hand has all three. */
export function jokerTradeCards(s: PublicState, seat: Seat): CardId[] | null {
  const hand = s.players[seat].hand;
  const found = (['wild', 'thief', 'shield'] as const).map((k) => hand.find((id) => card(id).kind === k));
  return found.every((id) => id !== undefined) ? (found as CardId[]) : null;
}

/** Why the player can't trade for a Joker right now, or null when they can. */
export function jokerTradeBlock(s: PublicState, seat: Seat): string | null {
  if (s.result) return 'The deal is over';
  if (s.turn !== seat) return 'It’s not your turn';
  if (s.jokersLeft.length === 0) return 'No Jokers are left';
  if (!jokerTradeCards(s, seat)) return 'You need a Wild, a Thief and a Shield';
  return null;
}

/**
 * The single source of truth for legality: a short reason why the action is not allowed,
 * or null when it is. Needs only what players can see.
 */
export function whyIllegal(s: PublicState, seat: Seat, action: Action): string | null {
  if (s.result) return 'The deal is over';
  if (s.turn !== seat) return 'It’s not your turn';
  if (action.type === 'pass') return null;

  if (action.type === 'joker') {
    const { color, number, sign } = action.as;
    if (!COLORS.includes(color) || !NUMBERS.includes(number) || !SIGNS.includes(sign))
      return 'That card doesn’t exist';
    if (color === s.trump) return 'A Joker can’t be a trump card';
    return jokerTradeBlock(s, seat);
  }

  if (!s.players[seat].hand.includes(action.card)) return 'That card isn’t in your hand';
  const played = card(action.card);

  if (action.type === 'swap') {
    if (played.kind === 'joker') return 'A Joker can’t be replaced';
    if (swapsLeft(s, seat) <= 0) return 'No market swaps left this round';
    if (!s.market.includes(action.target)) return 'That card isn’t in the market';
    return null;
  }

  const stack = stackOf(s, action.target);
  const owner = ownerOf(s, action.target);
  const target = card(action.target);

  if (action.type === 'trump') {
    if (played.kind !== 'colored' || played.color !== s.trump) return 'Only trump cards can steal';
    if (stealsLeft(s, seat) <= 0) return 'No trump steals left this round';
    if (stack) {
      if (stack.holder === seat) return 'You already hold this stack';
      if (stack.locked) return 'Shielded until the round ends';
      const active = card(activeLayer(stack).card);
      if (active.kind !== 'colored') return 'No trump card beats a Wild';
      if (areOpponents(seat, stack.holder) && played.number < active.number)
        return `Needs a trump card of ${active.number} or higher`;
      return null;
    }
    const block = handTargetBlock(s, seat, action.target, owner);
    if (block) return block;
    if (target.kind !== 'colored') return 'Only set-color cards can be stolen';
    if (target.sign !== played.sign) return 'The signs must match';
    if (target.number > played.number) return 'Your trump card is too low';
    return null;
  }

  if (action.type === 'wild') {
    if (played.kind !== 'wild') return 'That card isn’t a Wild';
    if (stack) {
      if (stack.holder === seat) return 'You already hold this stack';
      if (stack.locked) return 'Shielded until the round ends';
      if (card(activeLayer(stack).card).kind === 'wild') return 'A Wild can’t be played on a Wild';
      return null;
    }
    return handTargetBlock(s, seat, action.target, owner);
  }

  if (action.type === 'thief') {
    if (played.kind !== 'thief') return 'That card isn’t a Thief';
    if (target.kind !== 'wild') return 'A Thief only steals Wilds';
    if (owner === null) return 'That Wild isn’t in a hand';
    if (!areOpponents(seat, owner)) return 'You can only steal from opponents';
    return null;
  }

  if (action.type === 'shield') {
    if (played.kind !== 'shield') return 'That card isn’t a Shield';
    if (stack) {
      if (stack.locked) return 'Already shielded';
      const layer = activeLayer(stack);
      if (card(layer.card).kind !== 'wild') return 'A Shield can’t reverse a trump steal';
      if (areOpponents(seat, layer.from) || !areOpponents(seat, layer.by))
        return 'You can only shield your own team';
      return null;
    }
    const theft = s.thiefSteals.find((t) => t.wild === action.target);
    if (!theft) return 'A Shield only reverses a Wild or Thief steal';
    if (areOpponents(seat, theft.from)) return 'You can only shield your own team';
    return null;
  }

  return 'Unknown move';
}

/** Checks shared by trump and Wild steals from a hand. */
function handTargetBlock(s: PublicState, seat: Seat, id: CardId, owner: Seat | null): string | null {
  if (owner === null) return 'That card can’t be stolen';
  if (!areOpponents(seat, owner)) return 'You can only steal from opponents';
  const c = card(id);
  if (c.kind === 'joker') return 'A Joker can’t be stolen';
  if (c.kind !== 'colored') return 'Special cards can’t be stolen this way';
  if (c.color === s.trump) return 'Trump cards can’t be stolen';
  return null;
}

/** The action that playing `cardId` on `target` stands for, or a reason when there is none. */
export function actionFor(s: PublicState, cardId: CardId, target: CardId): Action | string {
  if (s.market.includes(target)) return { type: 'swap', card: cardId, target };
  const c = card(cardId);
  if (c.kind === 'wild' || c.kind === 'thief' || c.kind === 'shield')
    return { type: c.kind, card: cardId, target };
  if (c.kind === 'colored' && c.color === s.trump) return { type: 'trump', card: cardId, target };
  if (c.kind === 'joker') return 'A Joker stays in your hand';
  return 'Only trump and special cards can steal';
}

/** Every legal move, pass included. */
export function legalActions(s: PublicState, seat: Seat): Action[] {
  if (s.result || s.turn !== seat) return [];
  const out: Action[] = [];
  const targets = [
    ...s.market,
    ...s.stacks.map((st) => st.target),
    ...SEATS.filter((o) => areOpponents(seat, o)).flatMap((o) => s.players[o].hand),
  ];
  for (const id of s.players[seat].hand)
    for (const target of targets) {
      const action = actionFor(s, id, target);
      if (typeof action !== 'string' && !whyIllegal(s, seat, action)) out.push(action);
    }
  if (!jokerTradeBlock(s, seat))
    for (const color of COLORS)
      if (color !== s.trump)
        for (const number of NUMBERS)
          for (const sign of SIGNS) out.push({ type: 'joker', as: { color, number, sign } });
  out.push({ type: 'pass' });
  return out;
}

/* --------------------------------------------------------------- applying */

/** Applies one action. The input state is never modified. */
export function applyAction(
  state: GameState,
  seat: Seat,
  action: Action,
  cause?: PassCause,
): ApplyResult {
  const reason = whyIllegal(state, seat, action);
  if (reason) return { ok: false, reason };
  const s: GameState = {
    ...state,
    players: state.players.map((p) => ({ ...p, hand: [...p.hand] })) as GameState['players'],
    market: [...state.market],
    stacks: state.stacks.map((st) => ({ ...st, layers: [...st.layers] })),
    thiefSteals: [...state.thiefSteals],
    discard: [...state.discard],
    jokersLeft: [...state.jokersLeft],
    jokers: { ...state.jokers },
    deck: [...state.deck],
    log: [...state.log],
  };

  switch (action.type) {
    case 'pass':
      addLog(s, { kind: 'pass', seat, cause });
      break;
    case 'swap':
      doSwap(s, seat, action.card, action.target);
      break;
    case 'trump':
    case 'wild':
      doSteal(s, seat, action.type, action.card, action.target);
      break;
    case 'thief':
      doThief(s, seat, action.card, action.target);
      break;
    case 'shield':
      doShield(s, seat, action.card, action.target);
      break;
    case 'joker':
      doJoker(s, seat, action.as);
      // Free action: the turn goes on.
      return { ok: true, state: s };
  }
  if (!s.result) endTurn(s);
  return { ok: true, state: s };
}

function doSwap(s: GameState, seat: Seat, give: CardId, take: CardId) {
  const p = s.players[seat];
  p.hand[p.hand.indexOf(give)] = take;
  s.market[s.market.indexOf(take)] = give;
  s.thiefSteals = s.thiefSteals.filter((t) => t.wild !== give);
  p.swaps++;
  addLog(s, { kind: 'swap', seat, card: give, target: take });
  checkWin(s, seat);
}

function doSteal(s: GameState, seat: Seat, kind: 'trump' | 'wild', id: CardId, target: CardId) {
  removeFromHand(s, seat, id);
  if (kind === 'trump') s.players[seat].steals++;
  else s.cycleHasSpecial = true;

  let stack = stackOf(s, target);
  let from: Seat;
  if (stack) {
    from = stack.holder;
    stack.holder = seat;
  } else {
    from = ownerOf(s, target)!;
    removeFromHand(s, from, target);
    stack = { target, holder: seat, layers: [], locked: false };
    s.stacks.push(stack);
  }
  stack.layers.push({ card: id, by: seat, from });
  const entry = addLog(s, { kind, seat, card: id, target, other: from });
  // The stolen card counts right away, so a winning steal ends the deal before the draw.
  if (!checkWin(s, seat)) draw(s, from, entry);
}

function doThief(s: GameState, seat: Seat, id: CardId, wild: CardId) {
  const from = ownerOf(s, wild)!;
  removeFromHand(s, seat, id);
  removeFromHand(s, from, wild);
  s.players[seat].hand.push(wild);
  s.discard.push(id);
  s.cycleHasSpecial = true;
  s.thiefSteals = s.thiefSteals.filter((t) => t.wild !== wild);
  s.thiefSteals.push({ wild, by: seat, from });
  draw(s, from, addLog(s, { kind: 'thief', seat, card: id, target: wild, other: from }));
}

function doShield(s: GameState, seat: Seat, id: CardId, target: CardId) {
  removeFromHand(s, seat, id);
  s.cycleHasSpecial = true;
  const stack = stackOf(s, target);
  let loser: Seat;
  let owner: Seat;
  if (stack) {
    const layer = activeLayer(stack);
    loser = stack.holder;
    owner = layer.from;
    stack.holder = owner;
    stack.layers.push({ card: id, by: seat, from: loser });
    stack.locked = true;
  } else {
    const theft = s.thiefSteals.find((t) => t.wild === target)!;
    loser = theft.by;
    owner = theft.from;
    removeFromHand(s, loser, target);
    s.players[owner].hand.push(target);
    s.discard.push(id);
    s.thiefSteals = s.thiefSteals.filter((t) => t !== theft);
  }
  const entry = addLog(s, { kind: 'shield', seat, card: id, target, other: owner });
  if (!checkWin(s, seat)) draw(s, loser, entry);
}

function doJoker(s: GameState, seat: Seat, as: Face) {
  for (const id of jokerTradeCards(s, seat)!) {
    removeFromHand(s, seat, id);
    s.discard.push(id);
    s.thiefSteals = s.thiefSteals.filter((t) => t.wild !== id);
  }
  const joker = s.jokersLeft.shift()!;
  s.jokers[joker] = { color: as.color, number: as.number, sign: as.sign };
  s.players[seat].hand.push(joker);
  addLog(s, { kind: 'joker', seat, card: joker, face: s.jokers[joker] });
  checkWin(s, seat);
}

function removeFromHand(s: GameState, seat: Seat, id: CardId) {
  const hand = s.players[seat].hand;
  hand.splice(hand.indexOf(id), 1);
  // A stolen Wild that leaves the thief's hand can no longer be returned.
  if (card(id).kind === 'wild')
    s.thiefSteals = s.thiefSteals.filter((t) => t.wild !== id || t.by !== seat);
}

/** Draws a required card; the deal ends when the deck can't supply it. */
function draw(s: GameState, seat: Seat, entry: LogEntry) {
  const id = s.deck.shift();
  if (id === undefined) {
    s.result = compareTeams(s, 'deck');
    return;
  }
  s.deckCount = s.deck.length;
  s.players[seat].hand.push(id);
  entry.drew = { seat, card: id };
  checkWin(s, seat);
}

function checkWin(s: GameState, seat: Seat): boolean {
  const team = teamOf(seat);
  if (teamSets(s, team).count < SETS_TO_WIN) return false;
  s.result = { winner: team, reason: 'sets', decidedBy: 'sets' };
  return true;
}

function compareTeams(s: PublicState, reason: DealResult['reason']): DealResult {
  const a = teamSets(s, 0);
  const b = teamSets(s, 1);
  const pick = (x: number, y: number): Team => (x > y ? 0 : 1);
  if (a.count !== b.count) return { winner: pick(a.count, b.count), reason, decidedBy: 'sets' };
  if (a.strength !== b.strength)
    return { winner: pick(a.strength, b.strength), reason, decidedBy: 'numbers' };
  return { winner: null, reason, decidedBy: 'draw' };
}

function endTurn(s: GameState) {
  s.turn = nextSeat(s.turn);
  s.turnNo++;
  s.cycleTurns++;
  if (s.cycleTurns < 4) return;
  s.cycleTurns = 0;
  if (!s.cycleHasSpecial) s.countedCycles++;
  s.cycleHasSpecial = false;
  if (s.countedCycles === CYCLES_PER_ROUND) endRound(s);
}

function endRound(s: GameState) {
  for (const stack of s.stacks) {
    s.players[stack.holder].hand.push(stack.target);
    s.discard.push(...stack.layers.map((l) => l.card));
  }
  s.stacks = [];
  s.thiefSteals = [];
  if (s.deck.length < MARKET_SIZE) {
    s.result = compareTeams(s, 'deck');
    return;
  }
  s.discard.push(...s.market);
  s.market = s.deck.splice(0, MARKET_SIZE);
  s.deckCount = s.deck.length;
  s.countedCycles = 0;
  s.round++;
  for (const p of s.players) {
    p.swaps = 0;
    p.steals = 0;
  }
  addLog(s, { kind: 'round', seat: null, round: s.round });
}

function addLog(s: GameState, entry: Omit<LogEntry, 'n'>): LogEntry {
  const full: LogEntry = { n: ++s.logCount, ...entry };
  s.log.push(full);
  if (s.log.length > LOG_LIMIT) s.log.splice(0, s.log.length - LOG_LIMIT);
  return full;
}

/** One-line description of an action, for confirming a move. */
export function describeAction(s: PublicState, action: Action): string {
  if (action.type === 'pass') return 'Pass';
  if (action.type === 'joker') return 'Trade for a Joker';
  const played = cardLabel(action.card, s.jokers);
  const target = cardLabel(action.target, s.jokers);
  const onStack = stackOf(s, action.target) !== undefined;
  switch (action.type) {
    case 'swap':
      return `Swap ${played} for ${target}`;
    case 'trump':
    case 'wild':
      return onStack ? `Take the ${target} stack with ${played}` : `Steal ${target} with ${played}`;
    case 'thief':
      return 'Steal the Wild with a Thief';
    case 'shield':
      return onStack ? `Shield ${target}: it returns and locks` : 'Shield the stolen Wild: it returns';
  }
}
