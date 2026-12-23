import type { LogEntry, PublicState, Seat } from '../engine';
import { CardChip } from './CardView';

export function LogLine({ entry: e, game, name }: {
  entry: LogEntry;
  game: PublicState;
  name: (seat: Seat) => string;
}) {
  const chip = (id: string | undefined) => (id ? <CardChip id={id} trump={game.trump} jokers={game.jokers} /> : null);
  const who = e.seat === null ? '' : name(e.seat);
  const other = e.other === undefined ? '' : name(e.other);
  const drew = e.drew && <> {name(e.drew.seat)} drew {chip(e.drew.card)}</>;
  switch (e.kind) {
    case 'deal':
      return <span className="quiet">Cards dealt</span>;
    case 'round':
      return <span className="quiet">Round {e.round}: new market</span>;
    case 'pass':
      return <span className="quiet">{who} {e.cause === 'timeout' ? 'ran out of time' : e.cause === 'away' ? 'is away' : 'passed'}</span>;
    case 'swap':
      return <>{who} swapped {chip(e.card)} for {chip(e.target)}</>;
    case 'trump':
    case 'wild':
      return <>{who} took {chip(e.target)} from {other} with {chip(e.card)}.{drew}</>;
    case 'thief':
      return <>{who} took {other}’s {chip(e.target)} with a {chip(e.card)}.{drew}</>;
    case 'shield':
      return <>{who} played a {chip(e.card)}: {chip(e.target)} returns to {other}.{drew}</>;
    case 'joker':
      return <>{who} traded for a {chip(e.card)}</>;
  }
}
