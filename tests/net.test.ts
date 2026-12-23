import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGuestSession } from '../src/net/guestSession';
import { createHostSession } from '../src/net/hostSession';
import { parseAction, parseGuestMessage, type Conn } from '../src/net/protocol';
import type { GuestTransport, HostTransport } from '../src/net/transport';
import type { Session } from '../src/session/types';

/** An in-memory stand-in for PeerJS. Messages are copied, as they would be on the wire. */
function fakeNetwork() {
  let accept: ((c: Conn) => void) | null = null;
  const links: { cut(): void; mute(): void }[] = [];
  const host: HostTransport = {
    open(e) {
      accept = e.connection;
      e.ready('ABCDE');
      return { close: () => (accept = null) };
    },
  };
  const guest: GuestTransport = {
    dial(code, e) {
      if (!accept || code !== 'ABCDE') {
        e.fail('not-found');
        return { close() {} };
      }
      let open = true;
      let muted = false;
      const side = () => ({ message: [] as ((m: unknown) => void)[], close: [] as (() => void)[] });
      const a = side();
      const b = side();
      const cut = () => {
        if (!open) return;
        open = false;
        [...a.close, ...b.close].forEach((f) => f());
      };
      const end = (mine: typeof a, other: typeof a): Conn => ({
        send: (m) => {
          if (open && !muted) other.message.forEach((f) => f(JSON.parse(JSON.stringify(m))));
        },
        close: cut,
        onMessage: (f) => void mine.message.push(f),
        onClose: (f) => void mine.close.push(f),
      });
      links.push({ cut, mute: () => (muted = true) });
      accept(end(a, b));
      e.open(end(b, a));
      return { close: cut };
    },
  };
  return { host, guest, links };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  const net = fakeNetwork();
  const host = createHostSession(net.host, 'Host', 'pw');
  const join = (name: string, over: Partial<{ password: string; token: string; code: string }> = {}) =>
    createGuestSession(net.guest, { code: 'ABCDE', name, password: 'pw', token: `token-${name}`, ...over });
  return { net, host, join };
}
const names = (s: Session) => s.getState().room!.members.map((m) => m.name);
const member = (s: Session, name: string) => s.getState().room!.members.find((m) => m.name === name)!;

function startGame() {
  const t = setup();
  t.host.host!.setSettings({ timer: null });
  const ann = t.join('Ann');
  const bo = t.join('Bo');
  const cy = t.join('Cy');
  [t.host, ann, bo, cy].forEach((s) => s.setReady(true));
  return { ...t, ann, bo, cy, all: [t.host, ann, bo, cy] };
}

describe('joining', () => {
  it('shows everyone the same lobby', () => {
    const { host, join } = setup();
    const ann = join('Ann');
    host.host!.setBots(['easy']);
    expect(names(host)).toEqual(['Host', 'Ann', 'Bot']);
    expect(ann.getState().room).toEqual(host.getState().room);
    expect(ann.getState().status?.level).toBe('ok');
  });
  it('refuses a wrong password, a taken nickname, a full table and an unknown room', () => {
    const { host, join } = setup();
    expect(join('Ann', { password: 'nope' }).getState().ended?.detail).toBe('Wrong password');
    expect(names(host)).toEqual(['Host']);
    expect(join('host').getState().ended?.detail).toMatch(/taken/);
    join('Ann');
    expect(join('Ann', { token: 'other' }).getState().ended?.detail).toMatch(/taken/);
    host.host!.setBots(['easy', 'easy']);
    expect(join('Bo').getState().ended?.detail).toMatch(/full/);
    expect(join('Bo', { code: 'ZZZZZ' }).getState().ended?.title).toBe('Room not found');
  });
  it('sends nothing to someone who has not given the password', () => {
    const { host, net } = setup();
    const seen: unknown[] = [];
    net.guest.dial('ABCDE', {
      open: (c) => {
        c.onMessage((m) => seen.push(m));
        c.send({ t: 'ready', ready: true });
        c.send({ t: 'action', turnNo: 1, action: { type: 'pass' } });
      },
      fail() {},
    });
    host.setReady(true);
    expect(seen).toEqual([]);
  });
  it('frees the place of a guest who leaves the lobby', () => {
    const { host, join } = setup();
    join('Ann').leave();
    expect(names(host)).toEqual(['Host']);
  });
});

describe('playing', () => {
  it('relays moves through the host, who checks them', () => {
    const { all, host } = startGame();
    for (let i = 0; i < 4; i++) {
      const { game, members } = host.getState().room!;
      const mover = members.find((m) => m.seat === game!.turn)!;
      const s = all.find((x) => x.me() === mover.id)!;
      const idle = all.find((x) => x.me() !== mover.id && x.kind === 'guest')!;
      idle.act({ type: 'pass' }, game!.turnNo);
      expect(idle.getState().notice?.text).toMatch(/not your turn/);
      s.act({ type: 'pass' }, game!.turnNo);
      expect(host.getState().room!.game!.turnNo).toBe(game!.turnNo + 1);
      all.forEach((x) => expect(x.getState().room!.game).toEqual(host.getState().room!.game));
    }
  });
  it('keeps a dropped player’s seat and reconnects them', () => {
    const { net, host, ann } = startGame();
    const seat = member(host, 'Ann').seat;
    net.links[0].cut();
    expect(member(host, 'Ann').connected).toBe(false);
    expect(ann.getState().status?.text).toMatch(/Reconnecting/);
    vi.advanceTimersByTime(3100);
    expect(member(host, 'Ann')).toMatchObject({ connected: true, seat });
    expect(ann.getState().status?.level).toBe('ok');
  });
  it('notices a silent connection', () => {
    const { net, host } = startGame();
    net.links[0].mute();
    vi.advanceTimersByTime(16_000);
    // Both sides gave up on the dead link, and the guest came back on a new one.
    expect(net.links.length).toBeGreaterThan(3);
    vi.advanceTimersByTime(4000);
    expect(member(host, 'Ann').connected).toBe(true);
  });
  it('lets a player rejoin from another browser with the same nickname', () => {
    const { host, ann, join } = startGame();
    ann.leave();
    expect(member(host, 'Ann').connected).toBe(false);
    expect(join('Zed').getState().ended?.detail).toMatch(/already started/);
    const back = join('ann', { token: 'new-phone' });
    expect(back.me()).toBe(member(host, 'Ann').id);
    expect(member(host, 'Ann').connected).toBe(true);
  });
  it('lets a reload take over its own seat before the old connection is gone', () => {
    const { host, join } = startGame();
    const again = join('Ann');
    expect(again.me()).toBe(member(host, 'Ann').id);
    expect(member(host, 'Ann').connected).toBe(true);
  });
  it('tells guests when the host leaves', () => {
    const { host, ann, bo } = startGame();
    host.leave();
    for (const s of [ann, bo]) expect(s.getState().ended?.title).toBe('The host left');
  });
  it('gives up with a message when the host vanishes', () => {
    const { net, ann } = startGame();
    net.guest.dial = (_code, e) => (e.fail('not-found'), { close() {} });
    net.links[0].cut();
    vi.advanceTimersByTime(70_000);
    expect(ann.getState().ended).toMatchObject({ title: 'Lost the connection to the host', canRetry: true });
  });
});

describe('untrusted messages', () => {
  it('drops anything malformed', () => {
    for (const bad of [null, 1, 'x', {}, { t: 'nope' }, { t: 'join' }, { t: 'action', turnNo: 1, action: { type: 'win' } }])
      expect(parseGuestMessage(bad)).toBeNull();
    expect(parseAction({ type: 'swap', card: 'r1x', target: { a: 1 } })).toBeNull();
    expect(parseAction({ type: 'joker', as: { color: 'toString', number: 1, sign: 'x' } })).toBeNull();
  });
  it('copies only known fields', () => {
    expect(parseAction({ type: 'pass', cause: 'away', extra: 1 })).toEqual({ type: 'pass' });
  });
});
