import { chooseAction, type BotLevel } from '../bots/bot';
import {
  applyAction,
  createDeal,
  shuffle,
  toPublic,
  type Action,
  type GameState,
  type PassCause,
  type Seat,
} from '../engine';
import {
  BEST_OF_OPTIONS,
  NAME_LIMIT,
  TABLE_SIZE,
  TIMER_OPTIONS,
  type MatchScore,
  type Member,
  type RoomSnapshot,
  type Settings,
} from './types';

const BOT_MIN_MS = 1000;
const BOT_SPREAD_MS = 1000;
/** Short pause before an absent player's turn passes, in case they are just reloading. */
export const AWAY_PASS_MS = 3000;

export type RoomResult = { ok: true } | { ok: false; reason: string };
const OK: RoomResult = { ok: true };
const no = (reason: string): RoomResult => ({ ok: false, reason });

/** A uniform random number in [0, 1) from the browser's secure source. */
export const secureRandom = (): number => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export const cleanName = (name: string): string =>
  name.replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT).trim();

const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

const newMatch = (): MatchScore => ({ wins: [0, 0], totals: [0, 0], deal: 0, winner: null });

/**
 * The table's authority. It owns the full game state, checks every action with the rules
 * engine, runs the turn timer and moves the bots. It knows nothing about the network.
 */
export class Room {
  private members: Member[] = [];
  private settings: Settings = { timer: 30, bestOf: 1 };
  private game: GameState | null = null;
  private match = newMatch();
  private deadline: number | null = null;
  /** The deal and turn the deadline belongs to. */
  private timedTurn = '';
  private alarm: ReturnType<typeof setTimeout> | null = null;
  private nextId = 1;
  private disposed = false;

  constructor(
    private readonly code: string | null,
    private readonly onChange: () => void,
    private readonly rng: () => number = secureRandom,
  ) {}

  /* -------------------------------------------------------------- lobby */

  addHuman(name: string, isHost = false): { ok: true; id: string } | { ok: false; reason: string } {
    const clean = cleanName(name);
    if (!clean) return { ok: false, reason: 'Enter a nickname' };
    if (this.game) return { ok: false, reason: 'The game has already started' };
    if (this.members.some((m) => sameName(m.name, clean)))
      return { ok: false, reason: 'That nickname is taken' };
    if (this.members.length >= TABLE_SIZE) return { ok: false, reason: 'The table is full' };
    const id = `h${this.nextId++}`;
    const member: Member = {
      id, name: clean, kind: 'human', level: null, isHost, ready: false, connected: true, seat: null,
    };
    const firstBot = this.members.findIndex((m) => m.kind === 'bot');
    this.members.splice(firstBot < 0 ? this.members.length : firstBot, 0, member);
    this.changed();
    return { ok: true, id };
  }

  /** Lobby only: a player who leaves a running game keeps their seat. */
  removeHuman(id: string) {
    if (this.game) return;
    this.members = this.members.filter((m) => m.id !== id);
    this.changed();
  }

  findHuman(name: string): Member | undefined {
    const clean = cleanName(name);
    return this.members.find((m) => m.kind === 'human' && sameName(m.name, clean));
  }

  get started(): boolean {
    return this.game !== null;
  }

  setConnected(id: string, connected: boolean) {
    const m = this.members.find((x) => x.id === id);
    if (!m || m.connected === connected) return;
    this.update(id, { connected });
    this.changed();
  }

  setReady(id: string, ready: boolean) {
    if (this.game) return;
    this.update(id, { ready });
    this.startIfReady();
    this.changed();
  }

  setBots(levels: BotLevel[]): RoomResult {
    if (this.game) return no('The game has already started');
    const humans = this.members.filter((m) => m.kind === 'human');
    if (humans.length + levels.length > TABLE_SIZE) return no('The table is full');
    const bots = levels.map((level, i): Member => ({
      id: `b${i + 1}`,
      name: levels.length > 1 ? `Bot ${i + 1}` : 'Bot',
      kind: 'bot',
      level,
      isHost: false,
      ready: true,
      connected: true,
      seat: null,
    }));
    this.members = [...humans, ...bots];
    this.startIfReady();
    this.changed();
    return OK;
  }

  setSettings(patch: Partial<Settings>) {
    if (this.game) return;
    const next = { ...this.settings, ...patch };
    if (!TIMER_OPTIONS.includes(next.timer) || !BEST_OF_OPTIONS.includes(next.bestOf)) return;
    this.settings = next;
    this.changed();
  }

  /* --------------------------------------------------------------- play */

  private startIfReady() {
    if (this.members.length !== TABLE_SIZE || !this.members.every((m) => m.ready)) return;
    // Random seats make random teams: seats 0 and 2 face seats 1 and 3.
    const seats = shuffle<Seat>([0, 1, 2, 3], this.rng);
    this.members = this.members.map((m, i) => ({ ...m, seat: seats[i] }));
    this.deal();
  }

  private deal() {
    const startSeat = (this.match.deal % 4) as Seat;
    this.match = { ...this.match, deal: this.match.deal + 1 };
    this.game = createDeal({ startSeat, rng: this.rng });
    this.recordResult();
  }

  nextDeal(): RoomResult {
    if (!this.game?.result) return no('The deal is still running');
    if (this.match.winner !== null) this.match = { ...this.match, wins: [0, 0], winner: null };
    this.deal();
    this.changed();
    return OK;
  }

  /** `turnNo` is the turn the player was looking at, so a late move can't land on a later turn. */
  act(memberId: string, action: Action, turnNo: number): RoomResult {
    const seat = this.members.find((m) => m.id === memberId)?.seat ?? null;
    if (!this.game || seat === null) return no('The game hasn’t started');
    if (turnNo !== this.game.turnNo) return no('That turn is already over');
    return this.apply(seat, action);
  }

  private apply(seat: Seat, action: Action, cause?: PassCause): RoomResult {
    const r = applyAction(this.game!, seat, action, cause);
    if (!r.ok) return no(r.reason);
    this.game = r.state;
    this.recordResult();
    this.changed();
    return OK;
  }

  private recordResult() {
    const winner = this.game?.result?.winner;
    if (winner === undefined || winner === null) return;
    const wins: [number, number] = [...this.match.wins];
    const totals: [number, number] = [...this.match.totals];
    wins[winner]++;
    totals[winner]++;
    const decided = wins[winner] > this.settings.bestOf / 2;
    this.match = { ...this.match, wins, totals, winner: decided ? winner : null };
  }

  /* -------------------------------------------------------------- clock */

  private changed() {
    if (this.disposed) return;
    this.schedule();
    this.onChange();
  }

  /** Arms the one alarm that matters now: a bot's move, an absent player's pass or the timer. */
  private schedule() {
    const g = this.game;
    if (!g || g.result) {
      this.clearAlarm();
      this.deadline = null;
      this.timedTurn = '';
      return;
    }
    const now = Date.now();
    // A Joker trade keeps the turn, so it must not restart the clock.
    const thisTurn = `${this.match.deal}/${g.turnNo}`;
    if (thisTurn !== this.timedTurn) {
      this.timedTurn = thisTurn;
      this.deadline = this.settings.timer === null ? null : now + this.settings.timer * 1000;
    }

    const member = this.members.find((m) => m.seat === g.turn)!;
    const untilDeadline = this.deadline === null ? Infinity : Math.max(0, this.deadline - now);
    if (member.kind === 'bot') {
      const think = BOT_MIN_MS + this.rng() * BOT_SPREAD_MS;
      this.setAlarm(Math.min(think, untilDeadline), () =>
        this.apply(g.turn, chooseAction(toPublic(g), g.turn, member.level!, this.rng)),
      );
    } else if (!member.connected) {
      this.setAlarm(Math.min(AWAY_PASS_MS, untilDeadline), () =>
        this.apply(g.turn, { type: 'pass' }, 'away'),
      );
    } else if (this.deadline !== null) {
      this.setAlarm(untilDeadline, () => this.apply(g.turn, { type: 'pass' }, 'timeout'));
    } else {
      this.clearAlarm();
    }
  }

  private setAlarm(ms: number, fn: () => void) {
    this.clearAlarm();
    this.alarm = setTimeout(fn, ms);
  }

  private clearAlarm() {
    if (this.alarm !== null) clearTimeout(this.alarm);
    this.alarm = null;
  }

  /* ------------------------------------------------------------- output */

  snapshot(): RoomSnapshot {
    return {
      phase: this.game ? 'playing' : 'lobby',
      code: this.code,
      settings: this.settings,
      members: this.members,
      game: this.game && toPublic(this.game),
      match: this.match,
      timer:
        this.deadline !== null && this.settings.timer !== null
          ? { remainingMs: Math.max(0, this.deadline - Date.now()), totalMs: this.settings.timer * 1000 }
          : null,
    };
  }

  dispose() {
    this.disposed = true;
    this.clearAlarm();
  }

  private update(id: string, patch: Partial<Member>) {
    this.members = this.members.map((m) => (m.id === id ? { ...m, ...patch } : m));
  }
}
