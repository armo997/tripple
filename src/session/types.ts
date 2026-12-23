import type { BotLevel } from '../bots/bot';
import type { Action, PublicState, Seat, Team } from '../engine';

export const TIMER_OPTIONS = [10, 20, 30, 45, 60, 120, null] as const;
/** Seconds per turn; null = no limit. */
export type TurnTimer = (typeof TIMER_OPTIONS)[number];

export const BEST_OF_OPTIONS = [1, 3, 5] as const;
export type BestOf = (typeof BEST_OF_OPTIONS)[number];

export const TABLE_SIZE = 4;
export const NAME_LIMIT = 16;

export interface Settings {
  timer: TurnTimer;
  bestOf: BestOf;
}

export interface Member {
  id: string;
  name: string;
  kind: 'human' | 'bot';
  level: BotLevel | null;
  isHost: boolean;
  ready: boolean;
  /** False while a player has lost their connection; their turns pass. */
  connected: boolean;
  /** Assigned when the game starts. */
  seat: Seat | null;
}

export interface MatchScore {
  /** Deals won in the current match. */
  wins: [number, number];
  /** Deals won since the table was opened. */
  totals: [number, number];
  /** Deals played so far, the current one included. */
  deal: number;
  /** Set when a team has won the match. */
  winner: Team | null;
}

/** Everything a client needs to draw the lobby or the table. */
export interface RoomSnapshot {
  phase: 'lobby' | 'playing';
  code: string | null;
  settings: Settings;
  members: Member[];
  game: PublicState | null;
  match: MatchScore;
  /** Time left at the moment the snapshot was made, so clocks need not agree. */
  timer: { remainingMs: number; totalMs: number } | null;
}

export interface SessionStatus {
  level: 'ok' | 'busy' | 'error';
  text: string;
}

export interface SessionState {
  room: RoomSnapshot | null;
  /** performance.now() when `room` arrived, for the countdown. */
  receivedAt: number;
  status: SessionStatus | null;
  /** The session can't go on (host left, wrong password, …). */
  ended: { title: string; detail: string; canRetry: boolean } | null;
  /** Short message from the host, such as a refused move. */
  notice: { n: number; text: string } | null;
}

/** What the UI talks to, whether the game is local, hosted here or joined. */
export interface Session {
  kind: 'local' | 'host' | 'guest';
  /** Member id of this browser's player; null for a local table, where humans share the screen. */
  getState(): SessionState;
  me(): string | null;
  subscribe(listener: () => void): () => void;
  act(action: Action, turnNo: number): void;
  setReady(ready: boolean): void;
  retry(): void;
  leave(): void;
  /** Host-only controls; absent for guests. */
  host?: {
    password: string | null;
    setBots(levels: BotLevel[]): void;
    setSettings(settings: Partial<Settings>): void;
    nextDeal(): void;
  };
}
