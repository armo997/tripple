import type { BotLevel } from '../bots/bot';
import { SessionStore } from './base';
import { Room } from './room';
import type { Session, Settings } from './types';

export type LocalPlayer = { kind: 'human'; name: string } | { kind: 'bot'; level: BotLevel };

/** Hot-seat game on one screen: the same Room, without a network. */
export function createLocalSession(players: LocalPlayer[], settings: Settings): Session {
  const store = new SessionStore();
  const room: Room = new Room(null, () => store.setRoom(room.snapshot()));
  room.setSettings(settings);
  const humans: string[] = [];
  for (const p of players) {
    if (p.kind !== 'human') continue;
    const added = room.addHuman(p.name, humans.length === 0);
    if (!added.ok) throw new Error(added.reason);
    humans.push(added.id);
  }
  room.setBots(players.flatMap((p) => (p.kind === 'bot' ? [p.level] : [])));
  humans.forEach((id) => room.setReady(id, true));

  return {
    kind: 'local',
    getState: store.getState,
    subscribe: store.subscribe,
    me: () => null,
    act(action, turnNo) {
      const { members, game } = room.snapshot();
      const current = members.find((m) => m.seat === game?.turn);
      if (current?.kind !== 'human') return;
      const r = room.act(current.id, action, turnNo);
      if (!r.ok) store.notify(r.reason);
    },
    setReady() {},
    retry() {},
    leave: () => room.dispose(),
    host: {
      password: null,
      setBots: (levels) => void room.setBots(levels),
      setSettings: (s) => room.setSettings(s),
      nextDeal: () => void room.nextDeal(),
    },
  };
}
