import { describe, expect, it } from 'vitest';
import { bestSets, candidateSets, teamSets, type CardId, type Face } from '../src/engine';
import { seeded, table } from './helpers';
import { COLORED_CARDS, shuffle } from '../src/engine';

const cards = (s: string) => s.split(' ');
const count = (s: string, jokers: Record<CardId, Face> = {}) => bestSets(cards(s), 'g', jokers).sets.length;

describe('set types', () => {
  it('finds a signs set: same color and number, all 3 signs', () => {
    expect(bestSets(cards('r1x r1t r1o'), 'g', {}).sets).toEqual([
      { type: 'signs', cards: ['r1t', 'r1o', 'r1x'] },
    ]);
  });
  it('finds a run: same color and sign, 3 consecutive numbers', () => {
    expect(bestSets(cards('b6x b4x b5x'), 'g', {}).sets).toEqual([
      { type: 'run', cards: ['b4x', 'b5x', 'b6x'] },
    ]);
  });
  it('finds a colors set: same number and sign in the 3 set colors', () => {
    expect(bestSets(cards('r7t b7t y7t'), 'g', {}).sets[0].type).toBe('colors');
  });
  it('rejects near misses', () => {
    expect(count('b4x b5x b7x')).toBe(0);
    expect(count('b4x b5x b6o')).toBe(0);
    expect(count('b6x b7x b1x')).toBe(0);
    expect(count('r1x r1t b1o')).toBe(0);
  });
  it('never counts trump cards or specials', () => {
    expect(count('g1x g1t g1o')).toBe(0);
    expect(count('g4x g5x g6x')).toBe(0);
    expect(count('g7t b7t y7t')).toBe(0);
    expect(count('W1 W2 W3 T1 T2 T3 S1 S2 S3')).toBe(0);
  });
});

describe('overlap rules', () => {
  it('lets two sets of different types share one card', () => {
    expect(count('r2x r3x r4x b3x y3x')).toBe(2);
  });
  it('does not let two runs share cards', () => {
    expect(count('r2x r3x r4x r5x')).toBe(1);
    expect(count('r1x r2x r3x r4x r5x')).toBe(1);
    expect(count('r1x r2x r3x r4x r5x r6x')).toBe(2);
  });
  it('uses a card in at most 2 sets', () => {
    // r3x sits in a run, a colors set and a signs set, but only two may use it.
    expect(candidateSets(cards('r2x r3x r4x b3x y3x r3t r3o'), 'g', {})).toHaveLength(3);
    expect(count('r2x r3x r4x b3x y3x r3t r3o')).toBe(2);
  });
  it('counts a full 3×3 block as 6 sets', () => {
    // 3 signs sets + 3 colors sets; each pair of different types shares exactly one card.
    expect(count('r5t r5o r5x b5t b5o b5x y5t y5o y5x')).toBe(6);
  });
  it('drops a set when that allows more sets elsewhere', () => {
    // Taking r2-r4 as the run would block r1-r3 + r4-r6.
    expect(count('r2x r3x r4x r1x r5x r6x')).toBe(2);
  });
  it('breaks ties between groupings toward higher cards', () => {
    expect(bestSets(cards('r2x r3x r4x r5x'), 'g', {}).sets[0].cards).toEqual(['r3x', 'r4x', 'r5x']);
  });
  it('matches brute force on random hands', () => {
    const rng = seeded(7);
    for (let i = 0; i < 300; i++) {
      const pool = shuffle(COLORED_CARDS.filter((c) => /^[rby][3-5]/.test(c)), rng).slice(0, 11);
      const all = candidateSets(pool, 'g', {});
      let best = 0;
      for (let m = 0; m < 1 << all.length; m++) {
        const pick = all.filter((_, k) => m & (1 << k));
        if (pick.length <= best) continue;
        const perCard = new Map<string, number>();
        pick.flatMap((s) => s.cards).forEach((c) => perCard.set(c, (perCard.get(c) ?? 0) + 1));
        const ok =
          [...perCard.values()].every((n) => n <= 2) &&
          pick.every((a, x) =>
            pick.slice(x + 1).every((b) => {
              const shared = a.cards.filter((c) => b.cards.includes(c)).length;
              return shared === 0 || (shared === 1 && a.type !== b.type);
            }),
          );
        if (ok) best = pick.length;
      }
      expect(bestSets(pool, 'g', {}).sets.length).toBe(best);
    }
  });
});

describe('jokers in sets', () => {
  it('counts a Joker as its declared card', () => {
    expect(count('r1x r1t J1', { J1: { color: 'r', number: 1, sign: 'o' } })).toBe(1);
    expect(count('r1x r1t J1', { J1: { color: 'r', number: 2, sign: 'o' } })).toBe(0);
  });
  it('treats a duplicate as its own card without breaking the overlap rules', () => {
    const jokers: Record<CardId, Face> = { J1: { color: 'r', number: 3, sign: 'x' } };
    expect(count('r1x r2x r3x J1 r4x r5x', jokers)).toBe(2);
    expect(count('r2x r3x r4x J1', jokers)).toBe(1);
  });
});

describe('team counting', () => {
  it('needs each set within one player’s cards', () => {
    const s = table({ hands: ['r1x r1t', '', 'r1o', ''] });
    expect(teamSets(s, 0).count).toBe(0);
  });
  it('adds up both partners, and stolen cards count for the holder', () => {
    const s = table({
      hands: ['r1x r1t', '', 'b4x b5x b6x', ''],
      stacks: [{ target: 'r1o', holder: 0, locked: false, layers: [{ card: 'g4o', by: 0, from: 1 }] }],
    });
    expect(teamSets(s, 0).count).toBe(2);
  });
});
