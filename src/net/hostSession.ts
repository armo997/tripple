import { SessionStore } from '../session/base';
import { Room } from '../session/room';
import type { Session, SessionStatus } from '../session/types';
import { HostServer } from './hostServer';
import type { HostTransport } from './transport';

const OPEN: SessionStatus = { level: 'ok', text: 'Room open' };

/** This browser is the host: it runs the Room and serves the other players. */
export function createHostSession(transport: HostTransport, name: string, password: string): Session {
  const store = new SessionStore();
  let room: Room | null = null;
  let server: HostServer | null = null;
  let me: string | null = null;
  let link: { close(): void } | null = null;

  const open = () => {
    store.set({ ended: null, status: { level: 'busy', text: 'Opening the room…' } });
    link = transport.open({
      ready(code) {
        const r = new Room(code, () => {
          store.setRoom(r.snapshot());
          server?.broadcast();
        });
        room = r;
        server = new HostServer(r, password);
        const added = r.addHuman(name, true);
        if (added.ok) me = added.id;
        store.setRoom(r.snapshot(), { status: OPEN });
      },
      connection: (conn) => server?.accept(conn),
      online: (online) =>
        store.set({
          status: online
            ? OPEN
            : { level: 'busy', text: 'Reconnecting to the connection service. Current players stay connected.' },
        }),
      fail(kind) {
        const unsupported = kind === 'unsupported';
        store.set({
          status: { level: 'error', text: 'Offline' },
          ended: {
            title: 'The room couldn’t be opened',
            detail: unsupported
              ? 'This browser doesn’t support peer-to-peer connections (WebRTC). Try another browser.'
              : 'The connection service can’t be reached. Check your internet connection and try again.',
            canRetry: !unsupported,
          },
        });
      },
    });
  };

  const goodbye = () => server?.close();
  window.addEventListener('pagehide', goodbye);
  open();

  return {
    kind: 'host',
    getState: store.getState,
    subscribe: store.subscribe,
    me: () => me,
    act(action, turnNo) {
      const r = me && room?.act(me, action, turnNo);
      if (r && !r.ok) store.notify(r.reason);
    },
    setReady: (ready) => {
      if (me) room?.setReady(me, ready);
    },
    retry: open,
    leave() {
      window.removeEventListener('pagehide', goodbye);
      goodbye();
      room?.dispose();
      link?.close();
    },
    host: {
      password,
      setBots(levels) {
        const r = room?.setBots(levels);
        if (r && !r.ok) store.notify(r.reason);
      },
      setSettings: (s) => room?.setSettings(s),
      nextDeal: () => void room?.nextDeal(),
    },
  };
}
