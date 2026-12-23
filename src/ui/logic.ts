import {
  SIGN_GLYPHS,
  actionFor,
  card,
  faceOf,
  legalActions,
  swapsLeft,
  whyIllegal,
  type Action,
  type CardId,
  type CardSet,
  type Color,
  type PublicState,
  type Seat,
} from '../engine';
import type { Member } from '../session/types';

/** "Bot (Normal)" for bots, the nickname for people. */
export function displayName(m: Member | undefined): string {
  if (!m) return 'Player';
  return m.kind === 'bot' ? `${m.name} (${m.level === 'easy' ? 'Easy' : 'Normal'})` : m.name;
}

export interface Choice {
  action: Action | null;
  reason: string | null;
}

/** What happens when the selected card is played on `target`. */
export function choiceFor(g: PublicState, seat: Seat, selected: CardId, target: CardId): Choice {
  const action = actionFor(g, selected, target);
  if (typeof action === 'string') return { action: null, reason: action };
  const reason = whyIllegal(g, seat, action);
  return reason ? { action: null, reason } : { action, reason: null };
}

/** Cards in the hand that can't be played at all right now, with the reason. */
export function blockedCards(g: PublicState, seat: Seat): Map<CardId, string> {
  const playable = new Set(legalActions(g, seat).flatMap((a) => ('card' in a ? [a.card] : [])));
  const out = new Map<CardId, string>();
  const noSwaps = swapsLeft(g, seat) <= 0;
  for (const id of g.players[seat].hand) {
    if (playable.has(id)) continue;
    const c = card(id);
    if (c.kind === 'joker') out.set(id, 'A Joker stays in your hand');
    else if (c.kind === 'colored' && c.color !== g.trump) out.set(id, 'No market swaps left this round');
    else out.set(id, `${noSwaps ? 'No market swaps left, and nothing' : 'Nothing'} this card can be played on now`);
  }
  return out;
}

const SET_NAMES = { signs: 'Signs', run: 'Run', colors: 'Colors' } as const;

/** Short text for a set, such as "Run b4–6 x". */
export function setLabel(set: CardSet, g: PublicState): string {
  const f = faceOf(set.cards[0], g.jokers)!;
  const detail =
    set.type === 'signs'
      ? `${f.color}${f.number}`
      : set.type === 'run'
        ? `${f.color}${f.number}–${f.number + 2} ${SIGN_GLYPHS[f.sign]}`
        : `${f.number}${SIGN_GLYPHS[f.sign]}`;
  return `${SET_NAMES[set.type]} ${detail}`;
}

const KIND_ORDER = { colored: 0, joker: 1, wild: 2, shield: 3, thief: 4, hidden: 5 } as const;

/** Set colors first, grouped by color and number; then trump cards, Jokers and specials. */
export function sortHand(hand: readonly CardId[], trump: Color): CardId[] {
  const key = (id: CardId): [number, string] => {
    const c = card(id);
    if (c.kind !== 'colored') return [10 + KIND_ORDER[c.kind], id];
    return [c.color === trump ? 5 : 'rby g'.indexOf(c.color), `${c.number}${'tox'.indexOf(c.sign)}`];
  };
  return [...hand].sort((a, b) => {
    const [x, p] = key(a);
    const [y, q] = key(b);
    return x - y || (p < q ? -1 : p > q ? 1 : 0);
  });
}
