/** Rules engine types. Nothing here knows about networking, timers or the UI. */

export type Color = 'r' | 'b' | 'y' | 'g';
/** t = triangle ∆, o = circle o, x = cross x */
export type Sign = 't' | 'o' | 'x';
export type Special = 'wild' | 'thief' | 'shield';

/**
 * A card id carries everything there is to know about the card:
 * colored cards are color+number+sign ("r5t"), specials are W1–W5, T1–T3, S1–S3
 * and Jokers are J1–J3. What a Joker was declared as lives in `PublicState.jokers`.
 */
export type CardId = string;

/** 0–3, clockwise. Partners are 0+2 and 1+3. */
export type Seat = 0 | 1 | 2 | 3;
export type Team = 0 | 1;

export interface Face {
  color: Color;
  number: number;
  sign: Sign;
}

export type Card =
  | ({ kind: 'colored' } & Face)
  | { kind: Special }
  | { kind: 'joker' }
  /** Placeholder for a card nobody may look at (used when bots think ahead). */
  | { kind: 'hidden' };

export interface StackLayer {
  card: CardId;
  /** Who played this card. */
  by: Seat;
  /** Who held the target immediately before this card was played. */
  from: Seat;
}

/** A stolen card with the cards used to steal it; the last layer is the active card. */
export interface StealStack {
  target: CardId;
  holder: Seat;
  layers: StackLayer[];
  /** True once a Shield was played on it: nothing can move it until the round ends. */
  locked: boolean;
}

/** A Wild that was taken with a Thief and can still be returned with a Shield. */
export interface ThiefSteal {
  wild: CardId;
  by: Seat;
  from: Seat;
}

export interface PlayerState {
  hand: CardId[];
  /** Used so far in this round. */
  swaps: number;
  steals: number;
}

export type PassCause = 'timeout' | 'away';

export interface LogEntry {
  n: number;
  kind: 'deal' | 'swap' | 'trump' | 'wild' | 'thief' | 'shield' | 'joker' | 'pass' | 'round';
  seat: Seat | null;
  /** The card played (or given to the market). */
  card?: CardId;
  /** The card taken, stolen or returned. */
  target?: CardId;
  /** The player the target was taken from, or returned to for a Shield. */
  other?: Seat;
  /** Whoever drew a card because of this move. */
  drew?: { seat: Seat; card: CardId };
  face?: Face;
  cause?: PassCause;
  round?: number;
}

export interface DealResult {
  /** null = the deal is a draw. */
  winner: Team | null;
  /** 'sets' = a team reached 4 sets, 'deck' = the deck ran out. */
  reason: 'sets' | 'deck';
  /** What separated the teams. */
  decidedBy: 'sets' | 'numbers' | 'draw';
}

/** Everything the players at the table can see. */
export interface PublicState {
  trump: Color;
  players: [PlayerState, PlayerState, PlayerState, PlayerState];
  market: CardId[];
  stacks: StealStack[];
  thiefSteals: ThiefSteal[];
  discard: CardId[];
  jokersLeft: CardId[];
  jokers: Record<CardId, Face>;
  deckCount: number;
  startSeat: Seat;
  turn: Seat;
  /** Counts every turn of the deal; identifies "this" turn. */
  turnNo: number;
  round: number;
  /** Completed cycles that counted toward this round (0–3 during play). */
  countedCycles: number;
  /** Turns already taken in the current cycle (0–3). */
  cycleTurns: number;
  /** A special card was played in the current cycle, so it will not count. */
  cycleHasSpecial: boolean;
  log: LogEntry[];
  logCount: number;
  result: DealResult | null;
}

/** The authority's state: the public state plus the order of the deck. */
export interface GameState extends PublicState {
  /** deck[0] is the next card drawn. */
  deck: CardId[];
}

export type Action =
  | { type: 'pass' }
  | { type: 'swap'; card: CardId; target: CardId }
  /**
   * For trump and wild the target is a card in an opponent's hand, or the stolen card of a stack.
   * For shield it is the stolen card of a stack, or a Wild that was taken with a Thief.
   */
  | { type: 'trump' | 'wild' | 'thief' | 'shield'; card: CardId; target: CardId }
  | { type: 'joker'; as: Face };

export type ApplyResult = { ok: true; state: GameState } | { ok: false; reason: string };
