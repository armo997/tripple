import { useMemo, useState } from 'react';
import {
  COLORS,
  COLOR_NAMES,
  NUMBERS,
  SIGNS,
  bestSets,
  cardsOf,
  faceId,
  faceName,
  jokerTradeCards,
  setsOf,
  type Face,
  type PublicState,
  type Seat,
} from '../engine';
import { CardView } from './CardView';
import { Dialog } from './Dialog';

export function JokerDialog({ game, seat, onClose, onTake }: {
  game: PublicState;
  seat: Seat;
  onClose: () => void;
  onTake: (as: Face) => void;
}) {
  const [face, setFace] = useState<Face | null>(null);
  const colors = COLORS.filter((c) => c !== game.trump);
  /** How many sets each declaration would add. */
  const gains = useMemo(() => {
    const now = setsOf(game, seat).sets.length;
    const spent = jokerTradeCards(game, seat) ?? [];
    const joker = game.jokersLeft[0];
    const held = [...cardsOf(game, seat).filter((id) => !spent.includes(id)), joker];
    const out = new Map<string, number>();
    for (const color of COLORS)
      if (color !== game.trump)
        for (const sign of SIGNS)
          for (const number of NUMBERS) {
            const f: Face = { color, number, sign };
            const gain = bestSets(held, game.trump, { ...game.jokers, [joker]: f }).sets.length - now;
            if (gain > 0) out.set(faceId(f), gain);
          }
    return out;
  }, [game, seat]);

  return (
    <Dialog title="Which card is your Joker?" onClose={onClose} wide>
      <p>You give up a Wild, a Thief and a Shield. The Joker stays this card for the whole deal, can’t be stolen, and you still get your normal move.</p>
      <div className="joker-grid">
        {colors.map((color) => (
          <div key={color} role="group" aria-label={COLOR_NAMES[color]}>
            {SIGNS.map((sign) =>
              NUMBERS.map((number) => {
                const f: Face = { color, number, sign };
                const id = faceId(f);
                const gain = gains.get(id);
                return (
                  <span key={id} className="joker-option">
                    <CardView
                      id={id}
                      trump={game.trump}
                      jokers={{}}
                      state={face && faceId(face) === id ? 'selected' : 'idle'}
                      reason={gain ? `Adds ${gain} ${gain === 1 ? 'set' : 'sets'}` : null}
                      onClick={() => setFace(f)}
                    />
                    {gain && <b className="gain" aria-hidden="true">+{gain}</b>}
                  </span>
                );
              }),
            )}
          </div>
        ))}
      </div>
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="primary" disabled={!face} onClick={() => face && onTake(face)}>
          {face ? `Take it as ${faceName(face)}` : 'Pick a card'}
        </button>
      </div>
    </Dialog>
  );
}
