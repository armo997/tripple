import { SEATS, setsOf, teamOf, teamSets, type DealResult, type PublicState, type Seat, type Team } from '../engine';
import type { RoomSnapshot } from '../session/types';
import { CardView } from './CardView';
import { Dialog } from './Dialog';
import { setLabel } from './logic';

function explain(r: DealResult): string {
  if (r.reason === 'sets') return 'Four sets on the table.';
  if (r.decidedBy === 'sets') return 'The deck ran out, and the winners had more sets.';
  if (r.decidedBy === 'numbers') return 'The deck ran out with equal sets; the higher cards decided it.';
  return 'The deck ran out with equal sets and equal cards.';
}

export function DealEnd({ room, game, result, us, teamName, name, onNext, onClose }: {
  room: RoomSnapshot;
  game: PublicState;
  result: DealResult;
  us: Team;
  teamName: (team: Team) => string;
  name: (seat: Seat) => string;
  onNext?: () => void;
  onClose: () => void;
}) {
  const { match, settings } = room;
  const title =
    result.winner === null
      ? 'The deal is a draw'
      : `${teamName(result.winner)} win ${match.winner !== null && settings.bestOf > 1 ? 'the match' : 'the deal'}`;
  const teams: Team[] = result.winner === null ? [us, (1 - us) as Team] : [result.winner, (1 - result.winner) as Team];
  const score = settings.bestOf > 1 ? match.wins : match.totals;

  return (
    <Dialog title={title} onClose={onClose} wide>
      <p>{explain(result)}</p>
      {teams.map((team) => (
        <section key={team} className={`end-team ${team === us ? 'us' : 'them'}`}>
          <h3>{teamName(team)}: {teamSets(game, team).count} {teamSets(game, team).count === 1 ? 'set' : 'sets'}</h3>
          <div className="end-sets">
            {SEATS.filter((s) => teamOf(s) === team).flatMap((seat) =>
              setsOf(game, seat).sets.map((set) => (
                <figure key={`${seat}${set.cards.join()}`}>
                  <div className="example">
                    {set.cards.map((id) => <CardView key={id} id={id} trump={game.trump} jokers={game.jokers} />)}
                  </div>
                  <figcaption>{setLabel(set, game)}, {name(seat)}</figcaption>
                </figure>
              )),
            )}
          </div>
        </section>
      ))}
      <p className="score">
        {settings.bestOf > 1 ? `Match score (best of ${settings.bestOf})` : 'Deals won'}: <b>{score[us]}</b> for {teamName(us)}, <b>{score[1 - us]}</b> for {teamName((1 - us) as Team)}
      </p>
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>View the table</button>
        {onNext ? (
          <button type="button" className="primary" onClick={onNext}>
            {match.winner !== null && settings.bestOf > 1 ? 'New match' : 'Next deal'}
          </button>
        ) : (
          <p className="hint">The host starts the next deal.</p>
        )}
      </div>
    </Dialog>
  );
}
