import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { legalActions } from '../src/engine';
import { AWAY_PASS_MS, Room } from '../src/session/room';
import { seeded } from './helpers';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function humansRoom(names: string[], bots: ('easy' | 'normal')[] = [], timer: 10 | 30 | null = 30, seed = 3) {
  const room = new Room('ABCDE', () => {}, seeded(seed));
  room.setSettings({ timer });
  const ids = names.map((n, i) => {
    const r = room.addHuman(n, i === 0);
    if (!r.ok) throw new Error(r.reason);
    return r.id;
  });
  if (bots.length) room.setBots(bots);
  return { room, ids, readyAll: () => ids.forEach((id) => room.setReady(id, true)) };
}
const game = (room: Room) => room.snapshot().game!;
const current = (room: Room) => room.snapshot().members.find((m) => m.seat === game(room).turn)!;

describe('lobby', () => {
  it('starts only when 4 players are seated and every human is ready', () => {
    const { room, ids } = humansRoom(['Ann', 'Bo'], ['easy']);
    ids.forEach((id) => room.setReady(id, true));
    expect(room.started).toBe(false);
    room.setReady(ids[0], false);
    room.setBots(['easy', 'normal']);
    expect(room.started).toBe(false);
    room.setReady(ids[0], true);
    expect(room.started).toBe(true);
    expect(room.snapshot().members.map((m) => m.seat).sort()).toEqual([0, 1, 2, 3]);
  });
  it('rejects empty and duplicate names, and a fifth player', () => {
    const { room } = humansRoom(['Ann', 'Bo'], ['easy']);
    expect(room.addHuman('  ')).toMatchObject({ ok: false });
    expect(room.addHuman('ann')).toEqual({ ok: false, reason: 'That nickname is taken' });
    expect(room.addHuman('Cy').ok).toBe(true);
    expect(room.addHuman('Di')).toEqual({ ok: false, reason: 'The table is full' });
    expect(room.setBots(['easy', 'easy']).ok).toBe(false);
  });
  it('mixes the teams', () => {
    const partners = new Set<number>();
    for (let seed = 1; seed < 30; seed++) {
      const { room, readyAll } = humansRoom(['A', 'B', 'C', 'D'], [], null, seed);
      readyAll();
      const seats = room.snapshot().members.map((m) => m.seat!);
      partners.add([1, 2, 3].find((i) => seats[i] % 2 === seats[0] % 2)!);
    }
    expect(partners.size).toBe(3);
  });
});

describe('turn timer', () => {
  it('passes when time runs out, and refuses the late move', () => {
    const { room, readyAll } = humansRoom(['A', 'B', 'C', 'D'], [], 10);
    readyAll();
    const who = current(room);
    vi.advanceTimersByTime(9900);
    expect(game(room).turnNo).toBe(1);
    expect(room.snapshot().timer).toEqual({ remainingMs: 100, totalMs: 10_000 });
    vi.advanceTimersByTime(200);
    expect(game(room).turnNo).toBe(2);
    expect(game(room).log.at(-1)).toMatchObject({ kind: 'pass', cause: 'timeout' });
    expect(room.act(who.id, { type: 'pass' }, 1)).toEqual({ ok: false, reason: 'That turn is already over' });
  });
  it('is not restarted by other changes during the turn', () => {
    const { room, readyAll } = humansRoom(['A', 'B', 'C', 'D'], [], 10);
    readyAll();
    vi.advanceTimersByTime(6000);
    const other = room.snapshot().members.find((m) => m.seat !== game(room).turn)!;
    room.setConnected(other.id, false);
    expect(room.snapshot().timer!.remainingMs).toBe(4000);
  });
  it('can be switched off', () => {
    const { room, readyAll } = humansRoom(['A', 'B', 'C', 'D'], [], null);
    readyAll();
    vi.advanceTimersByTime(3_600_000);
    expect(game(room).turnNo).toBe(1);
  });
});

describe('players', () => {
  it('only the player whose turn it is can act', () => {
    const { room, readyAll } = humansRoom(['A', 'B', 'C', 'D']);
    readyAll();
    const other = room.snapshot().members.find((m) => m.seat !== game(room).turn)!;
    expect(room.act(other.id, { type: 'pass' }, 1).ok).toBe(false);
    expect(room.act(current(room).id, { type: 'pass' }, 1).ok).toBe(true);
  });
  it('passes for absent players until they are back', () => {
    const { room, readyAll } = humansRoom(['A', 'B', 'C', 'D'], [], null);
    readyAll();
    const who = current(room);
    room.setConnected(who.id, false);
    vi.advanceTimersByTime(AWAY_PASS_MS);
    expect(game(room).turnNo).toBe(2);
    expect(game(room).log.at(-1)).toMatchObject({ kind: 'pass', cause: 'away' });
    room.setConnected(who.id, true);
    for (let i = 0; i < 3; i++) room.act(current(room).id, { type: 'pass' }, game(room).turnNo);
    vi.advanceTimersByTime(60_000);
    expect(current(room).id).toBe(who.id);
  });
  it('bots move by themselves after 1 to 2 seconds', () => {
    const { room, readyAll } = humansRoom(['A'], ['easy', 'normal', 'normal'], null);
    readyAll();
    for (let i = 0; i < 12 && !game(room).result; i++) {
      const who = current(room);
      const turn = game(room).turnNo;
      if (who.kind === 'human') room.act(who.id, { type: 'pass' }, turn);
      else {
        const before = game(room);
        let waited = 0;
        while (game(room).log.at(-1)!.n === before.log.at(-1)!.n) {
          vi.advanceTimersByTime(10);
          waited += 10;
        }
        expect(waited).toBeGreaterThanOrEqual(1000);
        expect(waited).toBeLessThanOrEqual(2000);
      }
    }
  });
});

describe('deals and matches', () => {
  /** Plays random legal moves until the deal ends. */
  function finish(room: Room, rng: () => number) {
    while (!game(room).result) {
      const g = game(room);
      const moves = legalActions(g, g.turn);
      room.act(current(room).id, moves[Math.floor(rng() * moves.length)], g.turnNo);
    }
  }
  it('moves the starting player one seat each deal and keeps score', () => {
    const { room, readyAll } = humansRoom(['A', 'B', 'C', 'D'], [], null);
    room.setSettings({ bestOf: 3 });
    readyAll();
    const rng = seeded(11);
    let matches = 0;
    for (let deal = 1; deal <= 9; deal++) {
      expect(game(room).startSeat).toBe((deal - 1) % 4);
      expect(room.nextDeal().ok).toBe(false);
      finish(room, rng);
      const { match } = room.snapshot();
      expect(match.deal).toBe(deal);
      expect(match.winner !== null).toBe(Math.max(...match.wins) === 2);
      if (match.winner !== null) matches++;
      expect(room.nextDeal().ok).toBe(true);
      if (match.winner !== null) expect(room.snapshot().match.winner).toBeNull();
    }
    expect(matches).toBeGreaterThan(1);
  });
  it('never puts the deck in a snapshot, and snapshots fit one PeerJS message', () => {
    const { room, readyAll } = humansRoom(['A', 'B', 'C', 'D'], [], null);
    readyAll();
    const rng = seeded(5);
    let largest = 0;
    while (!game(room).result) {
      const g = game(room);
      const moves = legalActions(g, g.turn);
      room.act(current(room).id, moves[Math.floor(rng() * moves.length)], g.turnNo);
      largest = Math.max(largest, JSON.stringify(room.snapshot()).length);
    }
    expect(room.snapshot().game).not.toHaveProperty('deck');
    expect(largest).toBeLessThan(12_000);
  });
});
