import { COLORS, SIGNS, type Action } from '../engine';
import type { RoomSnapshot } from '../session/types';

/** Bump when host and guest builds stop understanding each other. */
export const PROTOCOL = 1;

export const PING_MS = 3000;
/** No word from the other side for this long means the connection is dead. */
export const SILENCE_MS = 11_000;

export type GuestMessage =
  | { t: 'join'; v: number; name: string; password: string; token: string }
  | { t: 'ready'; ready: boolean }
  | { t: 'action'; turnNo: number; action: Action }
  | { t: 'pong' }
  | { t: 'leave' };

export type HostMessage =
  | { t: 'welcome'; id: string; room: RoomSnapshot }
  | { t: 'reject'; reason: string }
  | { t: 'room'; room: RoomSnapshot }
  | { t: 'notice'; text: string }
  | { t: 'ping' }
  | { t: 'bye' };

/** One reliable, ordered message channel to another browser. */
export interface Conn {
  send(message: unknown): void;
  close(): void;
  onMessage(fn: (message: unknown) => void): void;
  onClose(fn: () => void): void;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isText = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;

/** Guests are other people's browsers: accept only well-formed actions, copied field by field. */
export function parseAction(x: unknown): Action | null {
  if (!isObject(x)) return null;
  switch (x.type) {
    case 'pass':
      return { type: 'pass' };
    case 'swap':
    case 'trump':
    case 'wild':
    case 'thief':
    case 'shield':
      return isText(x.card, 4) && isText(x.target, 4)
        ? { type: x.type, card: x.card, target: x.target }
        : null;
    case 'joker': {
      const as = x.as;
      if (!isObject(as)) return null;
      const color = COLORS.find((c) => c === as.color);
      const sign = SIGNS.find((s) => s === as.sign);
      if (!color || !sign || typeof as.number !== 'number') return null;
      return { type: 'joker', as: { color, number: as.number, sign } };
    }
    default:
      return null;
  }
}

export function parseGuestMessage(x: unknown): GuestMessage | null {
  if (!isObject(x)) return null;
  switch (x.t) {
    case 'join':
      return typeof x.v === 'number' && isText(x.name, 200) && isText(x.password, 200) && isText(x.token, 100)
        ? { t: 'join', v: x.v, name: x.name, password: x.password, token: x.token }
        : null;
    case 'ready':
      return typeof x.ready === 'boolean' ? { t: 'ready', ready: x.ready } : null;
    case 'action': {
      const action = parseAction(x.action);
      return action && typeof x.turnNo === 'number' ? { t: 'action', turnNo: x.turnNo, action } : null;
    }
    case 'pong':
      return { t: 'pong' };
    case 'leave':
      return { t: 'leave' };
    default:
      return null;
  }
}
