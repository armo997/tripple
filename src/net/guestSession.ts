import { SessionStore } from '../session/base';
import type { Session, SessionState } from '../session/types';
import { PROTOCOL, SILENCE_MS, type Conn, type GuestMessage, type HostMessage } from './protocol';
import type { FailKind, GuestTransport } from './transport';

const RETRY_MS = 3000;
/** How long to keep trying after the connection drops before telling the player. */
const GIVE_UP_MS = 60_000;

export interface GuestDetails {
  code: string;
  name: string;
  password: string;
  /** Identifies this browser, so a reload can take its seat back at once. */
  token: string;
}

const FAILURES: Record<FailKind, NonNullable<SessionState['ended']>> = {
  'not-found': {
    title: 'Room not found',
    detail: 'No open room has that code. Check the code, and that the host still has the game open.',
    canRetry: true,
  },
  network: {
    title: 'Couldn’t connect',
    detail:
      'The host couldn’t be reached. Check your internet connection. Some work and mobile networks block peer-to-peer connections, so another network may help.',
    canRetry: true,
  },
  unsupported: {
    title: 'This browser can’t join',
    detail: 'It doesn’t support peer-to-peer connections (WebRTC). Try another browser.',
    canRetry: false,
  },
};

const HOST_LEFT: NonNullable<SessionState['ended']> = {
  title: 'The host left',
  detail: 'The game ran in the host’s browser, so it can’t go on without them. Ask them to host a new room.',
  canRetry: false,
};

const HOST_LOST: NonNullable<SessionState['ended']> = {
  title: 'Lost the connection to the host',
  detail: 'The host may have closed the game or gone offline. If they still have it open, try again to take your seat back.',
  canRetry: true,
};

/** This browser joined someone else's room: it only sends wishes and draws what the host sends. */
export function createGuestSession(transport: GuestTransport, details: GuestDetails): Session {
  const store = new SessionStore();
  let me: string | null = null;
  let link: { close(): void } | null = null;
  let conn: Conn | null = null;
  let lastSeen = 0;
  /** When the connection dropped; null while connected or before the first join. */
  let lostAt: number | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setInterval> | undefined;

  const send = (m: GuestMessage) => conn?.send(m);

  const hangUp = () => {
    clearTimeout(retryTimer);
    clearInterval(watchdog);
    conn = null;
    link?.close();
    link = null;
  };

  const end = (ended: NonNullable<SessionState['ended']>) => {
    hangUp();
    store.set({ ended, status: { level: 'error', text: 'Disconnected' } });
  };

  const lost = () => {
    hangUp();
    lostAt ??= Date.now();
    if (Date.now() - lostAt > GIVE_UP_MS) return end(HOST_LOST);
    store.set({ status: { level: 'busy', text: 'Connection lost. Reconnecting…' } });
    retryTimer = setTimeout(dial, RETRY_MS);
  };

  function dial() {
    if (lostAt === null) store.set({ status: { level: 'busy', text: 'Connecting to the host…' } });
    link = transport.dial(details.code, {
      fail: (kind) => (lostAt === null ? end(FAILURES[kind]) : lost()),
      open(c) {
        conn = c;
        lastSeen = Date.now();
        c.onMessage((m) => {
          if (conn !== c) return;
          lastSeen = Date.now();
          receive(m as HostMessage);
        });
        c.onClose(() => {
          if (conn === c) dropped();
        });
        watchdog = setInterval(() => {
          if (Date.now() - lastSeen > SILENCE_MS) dropped();
        }, 2000);
        const { name, password, token } = details;
        send({ t: 'join', v: PROTOCOL, name, password, token });
      },
    });
  }

  /** Before the first welcome a drop is a failed join; afterwards it's worth retrying. */
  const dropped = () => (me === null ? end(FAILURES.network) : lost());

  function receive(m: HostMessage) {
    switch (m.t) {
      case 'welcome':
        me = m.id;
        lostAt = null;
        store.setRoom(m.room, { status: { level: 'ok', text: 'Connected to the host' }, ended: null });
        break;
      case 'room':
        store.setRoom(m.room);
        break;
      case 'notice':
        store.notify(m.text);
        break;
      case 'ping':
        send({ t: 'pong' });
        break;
      case 'reject':
        end({ title: 'Couldn’t join', detail: m.reason, canRetry: false });
        break;
      case 'bye':
        end(HOST_LEFT);
        break;
    }
  }

  const goodbye = () => send({ t: 'leave' });
  window.addEventListener('pagehide', goodbye);
  dial();

  return {
    kind: 'guest',
    getState: store.getState,
    subscribe: store.subscribe,
    me: () => me,
    act: (action, turnNo) => send({ t: 'action', action, turnNo }),
    setReady: (ready) => send({ t: 'ready', ready }),
    retry() {
      hangUp();
      lostAt = null;
      store.set({ ended: null });
      dial();
    },
    leave() {
      window.removeEventListener('pagehide', goodbye);
      goodbye();
      hangUp();
    },
  };
}
