import type { Room } from '../session/room';
import {
  PING_MS,
  PROTOCOL,
  SILENCE_MS,
  parseGuestMessage,
  type Conn,
  type GuestMessage,
  type HostMessage,
} from './protocol';

interface Client {
  conn: Conn;
  /** Set once the player has joined. */
  id: string | null;
  lastSeen: number;
}

/** Connects guests to the host's Room: joining, rejoining, relaying moves and snapshots. */
export class HostServer {
  private clients = new Set<Client>();
  /** Browser token per member, so a reload can replace its own stale connection. */
  private tokens = new Map<string, string>();
  private readonly heartbeat: ReturnType<typeof setInterval>;

  constructor(
    private readonly room: Room,
    private readonly password: string,
  ) {
    this.heartbeat = setInterval(() => this.beat(), PING_MS);
  }

  accept(conn: Conn) {
    const client: Client = { conn, id: null, lastSeen: Date.now() };
    this.clients.add(client);
    conn.onMessage((raw) => {
      if (!this.clients.has(client)) return;
      client.lastSeen = Date.now();
      const message = parseGuestMessage(raw);
      if (message) this.handle(client, message);
    });
    conn.onClose(() => this.drop(client));
  }

  broadcast() {
    const message: HostMessage = { t: 'room', room: this.room.snapshot() };
    for (const c of this.clients) if (c.id) c.conn.send(message);
  }

  /** Tells everyone the host is leaving. */
  close() {
    clearInterval(this.heartbeat);
    for (const c of this.clients) {
      this.send(c, { t: 'bye' });
      c.conn.close();
    }
    this.clients.clear();
  }

  private send(client: Client, message: HostMessage) {
    client.conn.send(message);
  }

  private handle(client: Client, m: GuestMessage) {
    if (m.t === 'join') {
      if (!client.id) this.join(client, m);
      return;
    }
    if (!client.id) return;
    switch (m.t) {
      case 'ready':
        this.room.setReady(client.id, m.ready);
        break;
      case 'action': {
        const r = this.room.act(client.id, m.action, m.turnNo);
        if (!r.ok) this.send(client, { t: 'notice', text: r.reason });
        break;
      }
      case 'leave':
        this.drop(client);
        client.conn.close();
        break;
      case 'pong':
        break;
    }
  }

  private join(client: Client, m: Extract<GuestMessage, { t: 'join' }>) {
    if (m.v !== PROTOCOL)
      return this.reject(client, 'The host runs a different version of the game. Reload the page.');
    if (m.password !== this.password) return this.reject(client, 'Wrong password');

    const existing = this.room.findHuman(m.name);
    if (existing) {
      const sameBrowser = this.tokens.get(existing.id) === m.token;
      if (existing.isHost || (existing.connected && !sameBrowser))
        return this.reject(client, 'That nickname is taken');
      // Rejoining: this connection takes over the seat from the old one, if any.
      for (const old of this.clients)
        if (old.id === existing.id) {
          old.id = null;
          this.clients.delete(old);
          old.conn.close();
        }
      this.welcome(client, existing.id, m.token);
      this.room.setConnected(existing.id, true);
      return;
    }
    const added = this.room.addHuman(m.name);
    if (!added.ok) return this.reject(client, added.reason);
    this.welcome(client, added.id, m.token);
  }

  private welcome(client: Client, id: string, token: string) {
    client.id = id;
    this.tokens.set(id, token);
    this.send(client, { t: 'welcome', id, room: this.room.snapshot() });
  }

  private reject(client: Client, reason: string) {
    this.send(client, { t: 'reject', reason });
    this.clients.delete(client);
    // Give the message time to leave before the channel closes.
    setTimeout(() => client.conn.close(), 500);
  }

  private drop(client: Client) {
    if (!this.clients.delete(client) || !client.id) return;
    const id = client.id;
    client.id = null;
    if (this.room.started) this.room.setConnected(id, false);
    else {
      this.tokens.delete(id);
      this.room.removeHuman(id);
    }
  }

  private beat() {
    const now = Date.now();
    for (const c of [...this.clients]) {
      if (now - c.lastSeen > SILENCE_MS) {
        this.drop(c);
        c.conn.close();
      } else {
        this.send(c, { t: 'ping' });
      }
    }
  }
}
