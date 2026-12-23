import type { Conn } from './protocol';

export type FailKind = 'not-found' | 'network' | 'unsupported';

export interface HostTransport {
  open(events: {
    ready(code: string): void;
    connection(conn: Conn): void;
    /** The introduction service dropped or came back; existing players are not affected. */
    online(online: boolean): void;
    fail(kind: FailKind): void;
  }): { close(): void };
}

export interface GuestTransport {
  /** Calls exactly one of `open` or `fail`, unless cancelled first. */
  dial(code: string, events: { open(conn: Conn): void; fail(kind: FailKind): void }): { close(): void };
}
