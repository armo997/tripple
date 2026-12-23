import { describe, expect, it } from 'vitest';
import { chooseAction, type BotLevel } from '../src/bots/bot';
import { applyAction, createDeal, toPublic, whyIllegal, type Seat } from '../src/engine';
import { seeded, table } from './helpers';

function playOut(seed: number, levels: [BotLevel, BotLevel]) {
  const rng = seeded(seed);
  let s = createDeal({ startSeat: (seed % 4) as Seat, rng });
  let turns = 0;
  while (!s.result) {
    const action = chooseAction(toPublic(s), s.turn, levels[s.turn % 2], rng);
    const r = applyAction(s, s.turn, action);
    if (!r.ok) throw new Error(r.reason);
    s = r.state;
    if (++turns > 1000) throw new Error('The deal never ended');
  }
  return { result: s.result, turns };
}

describe('bots', () => {
  it('only make legal moves and always finish a deal', () => {
    for (let seed = 1; seed <= 12; seed++) playOut(seed, seed % 2 ? ['easy', 'easy'] : ['normal', 'normal']);
  });

  it('Normal clearly beats Easy', () => {
    let normal = 0;
    let easy = 0;
    for (let seed = 100; seed < 140; seed++) {
      const flip = seed % 2 === 0;
      const { result } = playOut(seed, flip ? ['normal', 'easy'] : ['easy', 'normal']);
      if (result.winner === null) continue;
      if ((result.winner === 0) === flip) normal++;
      else easy++;
    }
    expect(normal).toBeGreaterThan(easy * 3);
  });

  it('Normal completes a set when it can', () => {
    const s = table({ hands: ['r1x r1t b7o', 'y2x', 'y4t', 'b3o'], market: ['r1o', 'b1t', 'y5x'] });
    expect(chooseAction(toPublic(s), 0, 'normal', seeded(1))).toEqual({ type: 'swap', card: 'b7o', target: 'r1o' });
  });

  it('Normal takes a Joker trade and declares the card that completes a set', () => {
    const s = table({ hands: ['W1 T1 S1 r1x r1t', 'y2x', 'y4t', 'b3o'] });
    const action = chooseAction(toPublic(s), 0, 'normal', seeded(1));
    expect(action).toEqual({ type: 'joker', as: { color: 'r', number: 1, sign: 'o' } });
    expect(whyIllegal(s, 0, action)).toBeNull();
  });

  it('Normal removes the market card an opponent would win with', () => {
    const s = table({
      hands: ['b7o y3t', 'b1x b2x b3x y1x y2x y3x r4x r5x r6x r1x r1t', '', ''],
      market: ['r1o', 'y7o', 'y7t'],
    });
    // The opponent has 3 sets and r1o would be the 4th.
    expect(chooseAction(toPublic(s), 0, 'normal', seeded(1))).toMatchObject({ target: 'r1o' });
  });
});
