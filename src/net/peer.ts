import { Peer, type DataConnection, type PeerOptions } from 'peerjs';
import { secureRandom } from '../session/room';
import type { Conn } from './protocol';
import type { FailKind, GuestTransport, HostTransport } from './transport';

const ID_PREFIX = 'tripple-armo997-';
/** No 0/O, 1/I/L or other look-alikes. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 5;
const DIAL_TIMEOUT_MS = 20_000;
const RECONNECT_MS = 3000;

export const normalizeCode = (code: string): string =>
  code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);

const randomCode = () =>
  Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[Math.floor(secureRandom() * CODE_ALPHABET.length)]).join('');

/** PeerJS's free cloud service, unless the build names another PeerServer. */
function peerOptions(): PeerOptions {
  const { VITE_PEER_HOST, VITE_PEER_PORT, VITE_PEER_PATH } = import.meta.env;
  if (!VITE_PEER_HOST) return { debug: 0 };
  const local = VITE_PEER_HOST === 'localhost' || VITE_PEER_HOST === '127.0.0.1';
  return {
    debug: 0,
    host: VITE_PEER_HOST,
    port: Number(VITE_PEER_PORT ?? 443),
    path: VITE_PEER_PATH ?? '/',
    secure: !local,
  };
}

function wrap(dc: DataConnection): Conn {
  return {
    send(message) {
      if (dc.open) void dc.send(message);
    },
    close: () => dc.close(),
    onMessage: (fn) => void dc.on('data', fn),
    onClose: (fn) => void dc.on('close', fn),
  };
}

const failKind = (type: string): FailKind =>
  type === 'peer-unavailable' ? 'not-found' : type === 'browser-incompatible' ? 'unsupported' : 'network';

export const peerHost: HostTransport = {
  open(events) {
    let peer: Peer;
    let closed = false;
    let ready = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const start = () => {
      const code = randomCode();
      const p = new Peer(ID_PREFIX + code, peerOptions());
      peer = p;
      p.on('open', () => {
        if (closed) return;
        if (ready) events.online(true);
        else {
          ready = true;
          events.ready(code);
        }
      });
      p.on('connection', (dc) => {
        dc.on('error', () => {});
        dc.on('open', () => (closed ? dc.close() : events.connection(wrap(dc))));
      });
      p.on('disconnected', () => {
        if (closed || !ready) return;
        events.online(false);
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!closed && !p.destroyed && p.disconnected) p.reconnect();
        }, RECONNECT_MS);
      });
      p.on('error', (err) => {
        // After opening, errors concern one guest or are followed by 'disconnected'.
        if (closed || ready) return;
        p.destroy();
        if (err.type === 'unavailable-id') start();
        else events.fail(failKind(err.type));
      });
    };
    start();

    return {
      close() {
        closed = true;
        clearTimeout(timer);
        // Let a goodbye message leave first.
        setTimeout(() => peer.destroy(), 300);
      },
    };
  },
};

export const peerGuest: GuestTransport = {
  dial(code, events) {
    const peer = new Peer(peerOptions());
    let settled = false;
    const fail = (kind: FailKind) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      peer.destroy();
      events.fail(kind);
    };
    const timer = setTimeout(() => fail('network'), DIAL_TIMEOUT_MS);
    peer.on('error', (err) => fail(failKind(err.type)));
    peer.on('open', () => {
      if (settled) return;
      const dc = peer.connect(ID_PREFIX + code, { reliable: true, serialization: 'json' });
      dc.on('error', () => fail('network'));
      dc.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        events.open(wrap(dc));
      });
    });
    return {
      close() {
        settled = true;
        clearTimeout(timer);
        setTimeout(() => peer.destroy(), 300);
      },
    };
  },
};
