import { describe, expect, it } from 'vitest';
import {
  DECK_CARDS,
  HIDDEN,
  actionFor,
  applyAction,
  card,
  createDeal,
  dealFrom,
  legalActions,
  toPublic,
  whyIllegal,
  withHiddenDeck,
  type Action,
  type Seat,
} from '../src/engine';
import { allCards, hand, passUntil, passes, play, seeded, table } from './helpers';

const pass: Action = { type: 'pass' };
const swap = (card: string, target: string): Action => ({ type: 'swap', card, target });
const trump = (card: string, target: string): Action => ({ type: 'trump', card, target });
const wild = (card: string, target: string): Action => ({ type: 'wild', card, target });
const thief = (card: string, target: string): Action => ({ type: 'thief', card, target });
const shield = (card: string, target: string): Action => ({ type: 'shield', card, target });

describe('setup', () => {
  it('has 84 colored cards and 11 specials', () => {
    expect(DECK_CARDS).toHaveLength(95);
    expect(new Set(DECK_CARDS).size).toBe(95);
    const kinds = (k: string) => DECK_CARDS.filter((c) => card(c).kind === k).length;
    expect([kinds('colored'), kinds('wild'), kinds('thief'), kinds('shield')]).toEqual([84, 5, 3, 3]);
  });
  it('deals 10 cards each, 6 to the market and keeps 3 Jokers aside', () => {
    const s = createDeal({ startSeat: 2, rng: seeded(1) });
    expect(s.players.map((p) => p.hand.length)).toEqual([10, 10, 10, 10]);
    expect(s.market).toHaveLength(6);
    expect(s.deck).toHaveLength(49);
    expect(s.jokersLeft).toHaveLength(3);
    expect(s.turn).toBe(2);
  });
  it('takes trump from the first colored market card, skipping specials', () => {
    const market = ['W1', 'S1', 'y3x', 'r1x', 'b1x', 'g1x'];
    const rest = DECK_CARDS.filter((c) => !market.includes(c));
    const s = dealFrom([...rest.slice(0, 40), ...market, ...rest.slice(40)], 0);
    expect(s.trump).toBe('y');
    expect(s.market).toEqual(market);
  });
  it('hides the deck order from players', () => {
    const s = createDeal({ startSeat: 0, rng: seeded(1) });
    expect(toPublic(s)).not.toHaveProperty('deck');
    expect(new Set(withHiddenDeck(toPublic(s)).deck)).toEqual(new Set([HIDDEN]));
  });
});

describe('turns', () => {
  it('goes clockwise and rejects anyone out of turn', () => {
    const s = table();
    expect(whyIllegal(s, 1, pass)).toMatch(/not your turn/);
    expect(play(s, 0, pass).turn).toBe(1);
    expect(passes(s, 4).turn).toBe(0);
  });
  it('does not modify the state it is given', () => {
    const s = table({ hands: ['g5x', 'r5x', '', ''] });
    const before = structuredClone(s);
    play(s, 0, trump('g5x', 'r5x'));
    expect(s).toEqual(before);
  });
});

describe('market swap', () => {
  it('exchanges one card, keeps hand size and ends the turn', () => {
    const s = play(table({ hands: ['r1x b2x', '', '', ''], market: ['y3x'] }), 0, swap('r1x', 'y3x'));
    expect(hand(s, 0)).toEqual(['y3x', 'b2x']);
    expect(s.market).toEqual(['r1x']);
    expect(s.turn).toBe(1);
  });
  it('is limited to 2 per round and resets with the round', () => {
    let s = table({ hands: ['r1x', '', '', ''], market: ['y3x', 'b1x', 'b2x', 'b3x', 'r5t', 'r6t'] });
    s = passUntil(play(s, 0, swap('r1x', 'y3x')), 0);
    s = passUntil(play(s, 0, swap('y3x', 'b1x')), 0);
    expect(whyIllegal(s, 0, swap('b1x', 'b2x'))).toMatch(/No market swaps left/);
    s = passes(s, 8);
    expect(s.round).toBe(2);
    expect(whyIllegal(s, 0, swap('b1x', s.market[0]))).toBeNull();
  });
  it('only takes cards that are in the market and only gives cards from the hand', () => {
    const s = table({ hands: ['r1x', 'b7x', '', ''], market: ['y3x'] });
    expect(whyIllegal(s, 0, swap('r1x', 'b7x'))).toMatch(/isn’t in the market/);
    expect(whyIllegal(s, 0, swap('b7x', 'y3x'))).toMatch(/isn’t in your hand/);
  });
  it('allows swapping special cards without spoiling the cycle, but never a Joker', () => {
    const s = table({
      hands: ['W1 J1', '', '', ''],
      market: ['y3x'],
      jokers: { J1: { color: 'r', number: 1, sign: 'x' } },
      jokersLeft: ['J2', 'J3'],
    });
    expect(whyIllegal(s, 0, swap('J1', 'y3x'))).toMatch(/Joker/);
    expect(play(s, 0, swap('W1', 'y3x')).cycleHasSpecial).toBe(false);
  });
});

describe('trump steal from a hand', () => {
  const s = table({ hands: ['g4x g5x g7x g7o r1t', 'r6x r5x g1x W1 J1', 'b2x', 'y5x'],
    jokers: { J1: { color: 'r', number: 1, sign: 'x' } } });

  it('needs the same sign and an equal or higher number', () => {
    expect(whyIllegal(s, 0, trump('g5x', 'r6x'))).toMatch(/too low/);
    expect(whyIllegal(s, 0, trump('g7o', 'r6x'))).toMatch(/signs/);
    expect(whyIllegal(s, 0, trump('g7x', 'r6x'))).toBeNull();
    expect(whyIllegal(s, 0, trump('g5x', 'r5x'))).toBeNull();
    expect(whyIllegal(s, 0, trump('g5x', 'y5x'))).toBeNull();
  });
  it('only targets set-color cards of opponents', () => {
    expect(whyIllegal(s, 0, trump('g7x', 'b2x'))).toMatch(/opponents/);
    expect(whyIllegal(s, 0, trump('g7x', 'g1x'))).toMatch(/Trump cards can’t be stolen/);
    expect(whyIllegal(s, 0, trump('g7x', 'W1'))).toMatch(/Special/);
    expect(whyIllegal(s, 0, trump('g7x', 'J1'))).toMatch(/Joker/);
    expect(whyIllegal(s, 0, trump('r1t', 'r5x'))).toMatch(/Only trump/);
  });
  it('builds a stack; the victim draws and the stealer does not', () => {
    const after = play(s, 0, trump('g7x', 'r6x'));
    expect(after.stacks).toEqual([
      { target: 'r6x', holder: 0, locked: false, layers: [{ card: 'g7x', by: 0, from: 1 }] },
    ]);
    expect(hand(after, 0)).toEqual(['g4x', 'g5x', 'g7o', 'r1t']);
    expect(hand(after, 1)).toEqual(['r5x', 'g1x', 'W1', 'J1', s.deck[0]]);
    expect(after.deckCount).toBe(s.deckCount - 1);
    expect(after.cycleHasSpecial).toBe(false);
  });
  it('is limited to 2 per round, stack takes included', () => {
    let t = table({ hands: ['g4x g5x g6x', 'r1x r2x', '', 'r3x'] });
    t = passUntil(play(t, 0, trump('g4x', 'r1x')), 0);
    t = passUntil(play(t, 0, trump('g5x', 'r2x')), 0);
    expect(whyIllegal(t, 0, trump('g6x', 'r3x'))).toMatch(/No trump steals left/);
  });
});

describe('taking a steal stack', () => {
  const start = () =>
    play(table({ hands: ['g5x g6x W1', 'r5x g4o g5o g7t W2 S1', 'g1t W3', 'g7o'] }), 0, trump('g5x', 'r5x'));

  it('lets an opponent take it with an equal or higher trump of any sign', () => {
    const s = start();
    expect(whyIllegal(s, 1, trump('g4o', 'r5x'))).toMatch(/5 or higher/);
    expect(whyIllegal(s, 1, trump('g5o', 'r5x'))).toBeNull();
    const after = play(s, 1, trump('g7t', 'r5x'));
    expect(after.stacks[0].holder).toBe(1);
    expect(after.stacks[0].layers.map((l) => l.card)).toEqual(['g5x', 'g7t']);
    expect(hand(after, 0)).toHaveLength(hand(s, 0).length + 1);
  });
  it('lets the partner take it with any trump, lowering the bar', () => {
    let s = passUntil(start(), 2);
    s = play(s, 2, trump('g1t', 'r5x'));
    expect(s.stacks[0].holder).toBe(2);
    expect(hand(s, 0)).toHaveLength(3);
    expect(whyIllegal(passUntil(s, 1), 1, trump('g4o', 'r5x'))).toBeNull();
  });
  it('does not let the holder take their own stack', () => {
    const s = passUntil(start(), 0);
    expect(whyIllegal(s, 0, trump('g6x', 'r5x'))).toMatch(/already hold/);
    expect(whyIllegal(s, 0, wild('W1', 'r5x'))).toMatch(/already hold/);
  });
  it('lets anyone else take it with a Wild, which no trump or Wild beats', () => {
    const s = play(start(), 1, wild('W2', 'r5x'));
    expect(s.stacks[0].holder).toBe(1);
    expect(whyIllegal(s, 2, trump('g1t', 'r5x'))).toMatch(/No trump card beats a Wild/);
    expect(whyIllegal(s, 2, wild('W3', 'r5x'))).toMatch(/Wild can’t be played on a Wild/);
    expect(whyIllegal(passUntil(start(), 2), 2, wild('W3', 'r5x'))).toBeNull();
  });
  it('never lets a Shield reverse a trump steal', () => {
    expect(whyIllegal(start(), 1, shield('S1', 'r5x'))).toMatch(/can’t reverse a trump steal/);
  });
});

describe('Wild', () => {
  it('steals any set-color card, whatever its color, number or sign', () => {
    const s = table({ hands: ['W1', 'r7x g1t T1 W2', 'b1x', 'y1o'] });
    expect(whyIllegal(s, 0, wild('W1', 'g1t'))).toMatch(/Trump/);
    expect(whyIllegal(s, 0, wild('W1', 'T1'))).toMatch(/Special/);
    expect(whyIllegal(s, 0, wild('W1', 'b1x'))).toMatch(/opponents/);
    const after = play(s, 0, wild('W1', 'r7x'));
    expect(after.stacks[0]).toMatchObject({ target: 'r7x', holder: 0, locked: false });
    expect(hand(after, 1)).toHaveLength(4);
    expect(after.cycleHasSpecial).toBe(true);
    expect(after.players[0].steals).toBe(0);
  });
});

describe('Shield', () => {
  it('returns a card stolen with a Wild and locks the stack', () => {
    let s = table({ hands: ['W1 W2', 'r7x', 'g7x', 'S1'] });
    s = passUntil(play(s, 0, wild('W1', 'r7x')), 3);
    const before = hand(s, 0).length;
    s = play(s, 3, shield('S1', 'r7x'));
    expect(s.stacks[0]).toMatchObject({ holder: 1, locked: true });
    expect(s.stacks[0].layers.map((l) => l.card)).toEqual(['W1', 'S1']);
    expect(hand(s, 0)).toHaveLength(before + 1);
    expect(whyIllegal(s, 0, wild('W2', 'r7x'))).toMatch(/Shielded/);
    expect(whyIllegal(passUntil(s, 2), 2, trump('g7x', 'r7x'))).toMatch(/Shielded/);
  });
  it('returns a whole stack to the player the Wild took it from', () => {
    let s = table({ hands: ['g7x S1', 'r7x W1', '', ''] });
    s = play(s, 0, trump('g7x', 'r7x'));
    s = passUntil(play(s, 1, wild('W1', 'r7x')), 0);
    s = play(s, 0, shield('S1', 'r7x'));
    expect(s.stacks[0]).toMatchObject({ target: 'r7x', holder: 0, locked: true });
  });
  it('only protects the shielder’s own team', () => {
    let s = table({ hands: ['W1', 'r7x', 'S1', 'S2'] });
    s = passUntil(play(s, 0, wild('W1', 'r7x')), 2);
    expect(whyIllegal(s, 2, shield('S1', 'r7x'))).toMatch(/own team/);
  });
  it('cannot be used on nothing', () => {
    const s = table({ hands: ['S1', 'r7x', '', ''] });
    expect(whyIllegal(s, 0, shield('S1', 'r7x'))).toMatch(/only reverses/);
  });
});

describe('Thief', () => {
  const s = table({ hands: ['T1 b1x', 'W1 r7x', 'W2 T2', 'S1'], market: ['y1x'] });

  it('moves a Wild between hands; the Thief is discarded and the victim draws', () => {
    expect(whyIllegal(s, 0, thief('T1', 'r7x'))).toMatch(/only steals Wilds/);
    expect(whyIllegal(s, 0, thief('T1', 'W2'))).toMatch(/opponents/);
    const after = play(s, 0, thief('T1', 'W1'));
    expect(hand(after, 0)).toEqual(['b1x', 'W1']);
    expect(hand(after, 1)).toHaveLength(2);
    expect(after.discard).toEqual(['T1']);
    expect(after.stacks).toEqual([]);
    expect(after.cycleHasSpecial).toBe(true);
  });
  it('cannot take a Wild that is in a stack', () => {
    const t = play(table({ hands: ['W1', 'r7x T1', '', ''] }), 0, wild('W1', 'r7x'));
    expect(whyIllegal(t, 1, thief('T1', 'W1'))).toMatch(/isn’t in a hand/);
  });
  it('can be shielded: the Wild returns and both cards are discarded', () => {
    let t = passUntil(play(s, 0, thief('T1', 'W1')), 3);
    const thiefHand = hand(t, 0).length;
    t = play(t, 3, shield('S1', 'W1'));
    expect(hand(t, 1)).toContain('W1');
    expect(hand(t, 0)).not.toContain('W1');
    expect(hand(t, 0)).toHaveLength(thiefHand); // lost the Wild, drew a card
    expect(t.discard).toEqual(['T1', 'S1']);
    expect(t.thiefSteals).toEqual([]);
  });
  it('can no longer be shielded once the Wild has left the thief’s hand', () => {
    const stolen = passUntil(play(s, 0, thief('T1', 'W1')), 0);
    const used = passUntil(play(stolen, 0, wild('W1', 'r7x')), 3);
    expect(whyIllegal(used, 3, shield('S1', 'W1'))).toMatch(/only reverses/);
    const swapped = passUntil(play(stolen, 0, swap('W1', 'y1x')), 3);
    expect(whyIllegal(swapped, 3, shield('S1', 'W1'))).toMatch(/only reverses/);
  });
  it('can steal back a stolen Wild, and only the latest theft is open to a Shield', () => {
    const t = table({ hands: ['T1 S2', 'W1 S1', '', 'T2'] });
    let u = passUntil(play(t, 0, thief('T1', 'W1')), 3);
    u = play(u, 3, thief('T2', 'W1'));
    expect(u.thiefSteals).toEqual([{ wild: 'W1', by: 3, from: 0 }]);
    expect(whyIllegal(u, 0, shield('S2', 'W1'))).toBeNull();
    expect(whyIllegal(passUntil(u, 1), 1, shield('S1', 'W1'))).toMatch(/own team/);
  });
});

describe('cycles and rounds', () => {
  const market = ['r1x', 'b2x', 'y3x', 'r4t', 'b5t', 'y6t'];

  it('ends a round after 4 counted cycles and refills the market', () => {
    let s = passes(table({ market }), 15);
    expect([s.round, s.countedCycles, s.cycleTurns]).toEqual([1, 3, 3]);
    const next = s.deck.slice(0, 6);
    s = passes(s, 1);
    expect([s.round, s.countedCycles, s.cycleTurns]).toEqual([2, 0, 0]);
    expect(s.market).toEqual(next);
    expect(s.discard).toEqual(market);
    expect(s.turn).toBe(0);
  });
  it('does not count a cycle in which a special was played', () => {
    let s = table({ hands: ['', 'W1', 'r7x', ''], market });
    s = play(passes(s, 1), 1, wild('W1', 'r7x'));
    s = passes(s, 2);
    expect([s.countedCycles, s.cycleTurns, s.cycleHasSpecial]).toEqual([0, 0, false]);
    s = passes(s, 12);
    expect(s.round).toBe(1);
    expect(passes(s, 4).round).toBe(2);
  });
  it('resolves stacks at the end of the round', () => {
    let s = table({ hands: ['g7x', 'r7x', '', 'W1'], market });
    s = passUntil(play(s, 0, trump('g7x', 'r7x')), 3);
    s = play(s, 3, wild('W1', 'r7x'));
    s = passes(s, 16);
    expect(s.round).toBe(2);
    expect(s.stacks).toEqual([]);
    expect(hand(s, 3)).toContain('r7x');
    expect(s.discard).toEqual(expect.arrayContaining(['g7x', 'W1', ...market]));
  });
  it('closes the window for shielding a Thief when the round ends', () => {
    let s = table({ hands: ['T1', 'W1 S1', '', ''], market });
    s = passes(play(s, 0, thief('T1', 'W1')), 19);
    expect(s.round).toBe(2);
    expect(whyIllegal(passUntil(s, 1), 1, shield('S1', 'W1'))).toMatch(/only reverses/);
  });
});

describe('Joker trade', () => {
  const as = { color: 'r', number: 3, sign: 'o' } as const;
  const s = table({ hands: ['W1 T1 S1 r1x', '', '', ''], market: ['b1x'] });

  it('trades Wild + Thief + Shield for a declared Joker and keeps the turn', () => {
    const after = play(s, 0, { type: 'joker', as });
    expect(hand(after, 0)).toEqual(['r1x', 'J1']);
    expect(after.jokers.J1).toEqual(as);
    expect(after.jokersLeft).toEqual(['J2', 'J3']);
    expect(after.discard.sort()).toEqual(['S1', 'T1', 'W1']);
    expect([after.turn, after.turnNo, after.cycleHasSpecial]).toEqual([0, 1, false]);
    expect(play(after, 0, swap('r1x', 'b1x')).turn).toBe(1);
  });
  it('needs all three cards, a Joker left and a set color', () => {
    const missing = table({ hands: ['W1 T1 r1x', '', '', ''] });
    expect(whyIllegal(missing, 0, { type: 'joker', as })).toMatch(/need a Wild/);
    expect(whyIllegal({ ...s, jokersLeft: [] }, 0, { type: 'joker', as })).toMatch(/No Jokers/);
    expect(whyIllegal(s, 0, { type: 'joker', as: { ...as, color: 'g' } })).toMatch(/trump/);
    expect(whyIllegal(s, 0, { type: 'joker', as: { ...as, number: 8 } })).toMatch(/exist/);
  });
  it('can win the deal on the spot', () => {
    const t = table({ hands: ['W1 T1 S1 r1x r1t', '', 'b1x b2x b3x y1x y2x y3x r4x r5x r6x', ''] });
    const after = play(t, 0, { type: 'joker', as: { color: 'r', number: 1, sign: 'o' } });
    expect(after.result).toMatchObject({ winner: 0, reason: 'sets' });
  });
});

describe('winning', () => {
  const partner = 'b1x b2x b3x y1x y2x y3x r4x r5x r6x';

  it('ends the deal the moment a team holds 4 sets, before the victim draws', () => {
    const s = table({ hands: ['r1x r1t g1o', 'r1o', partner, ''] });
    const after = play(s, 0, trump('g1o', 'r1o'));
    expect(after.result).toEqual({ winner: 0, reason: 'sets', decidedBy: 'sets' });
    expect(after.deckCount).toBe(s.deckCount);
    expect(whyIllegal(after, 1, pass)).toMatch(/over/);
    expect(legalActions(after, 1)).toEqual([]);
  });
  it('lets a victim win through the card they draw', () => {
    const s = table({ hands: ['g7x', 'y7x r1x r1t', '', partner], deck: ['r1o', 'b7t'] });
    expect(play(s, 0, trump('g7x', 'y7x')).result?.winner).toBe(1);
  });
});

describe('end of the deck', () => {
  const run = (hands: [string, string, string, string]) =>
    play(table({ hands, deck: [] }), 0, { type: 'wild', card: 'W1', target: 'b1t' });

  it('ends when a required draw cannot be supplied; more sets wins', () => {
    expect(run(['W1', 'b1t r1x r1t r1o', '', '']).result).toEqual({
      winner: 1, reason: 'deck', decidedBy: 'sets',
    });
  });
  it('still lets a team play on an empty deck while nothing has to be drawn', () => {
    expect(play(table({ deck: [] }), 0, pass).result).toBeNull();
  });
  it('ends when the market cannot be refilled', () => {
    const s = passes(table({ deck: ['r1x', 'r2x', 'r3x', 'r4x', 'r5x'], hands: ['y1x y2x y3x', '', '', ''] }), 16);
    expect(s.result).toMatchObject({ winner: 0, reason: 'deck' });
  });
  it('breaks a tie by the highest differing card number', () => {
    // 7 6 5 against 6 6 6
    expect(run(['W1 r5x r6x r7x', 'b1t b6x b6t b6o', '', '']).result).toEqual({
      winner: 0, reason: 'deck', decidedBy: 'numbers',
    });
    // Decided further down the list: 6 5 4 1 1 1 against 6 5 4 2 2 2
    expect(run(['W1 r4x r5x r6x y1x y1t y1o', 'b1t b4x b5x b6x y2x y2t y2o', '', '']).result).toEqual({
      winner: 1, reason: 'deck', decidedBy: 'numbers',
    });
  });
  it('is a draw when every number matches', () => {
    expect(run(['W1 r4x r5x r6x', 'b1t b4x b5x b6x', '', '']).result).toEqual({
      winner: null, reason: 'deck', decidedBy: 'draw',
    });
  });
});

describe('legal move list', () => {
  it('maps a card and a target to the matching action', () => {
    const s = table({ hands: ['g5x r1x W1', 'r5x', '', ''], market: ['b1x'] });
    expect(actionFor(s, 'g5x', 'b1x')).toEqual(swap('g5x', 'b1x'));
    expect(actionFor(s, 'g5x', 'r5x')).toEqual(trump('g5x', 'r5x'));
    expect(actionFor(s, 'W1', 'r5x')).toEqual(wild('W1', 'r5x'));
    expect(actionFor(s, 'r1x', 'r5x')).toMatch(/Only trump and special/);
  });
  it('holds up over full random games: every listed move applies and no card is lost', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = seeded(seed);
      let s = createDeal({ startSeat: (seed % 4) as Seat, rng });
      const all = allCards(s);
      let guard = 0;
      while (!s.result) {
        const moves = legalActions(s, s.turn);
        const byType = Map.groupBy(moves, (m) => m.type);
        const types = [...byType.keys()];
        const group = byType.get(types[Math.floor(rng() * types.length)])!;
        const r = applyAction(s, s.turn, group[Math.floor(rng() * group.length)]);
        if (!r.ok) throw new Error(r.reason);
        s = r.state;
        expect(allCards(s)).toEqual(all);
        expect(s.deckCount).toBe(s.deck.length);
        if (++guard > 2000) throw new Error('The deal never ended');
      }
    }
  });
});
