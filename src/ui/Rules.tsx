import { CardView } from './CardView';
import { Dialog } from './Dialog';

const Example = ({ cards }: { cards: string[] }) => (
  <div className="example">
    {cards.map((id) => (
      <CardView key={id} id={id} trump="g" jokers={{}} />
    ))}
  </div>
);

export function Rules({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="How to play" onClose={onClose} wide>
      <div className="rules">
        <p>
          Two teams of two, partners opposite each other. The first team to hold <b>4 sets</b> wins the deal.
          All hands are open. A set must sit within one player’s cards.
        </p>
        <h3>Sets</h3>
        <div className="set-examples">
          <figure><Example cards={['r1t', 'r1o', 'r1x']} /><figcaption><b>Signs</b> Same color and number, all 3 signs</figcaption></figure>
          <figure><Example cards={['b4x', 'b5x', 'b6x']} /><figcaption><b>Run</b> Same color and sign, 3 numbers in a row</figcaption></figure>
          <figure><Example cards={['r7t', 'b7t', 'y7t']} /><figcaption><b>Colors</b> Same number and sign, the 3 set colors</figcaption></figure>
        </div>
        <p>
          A card can be in 2 sets at most. Two sets can share 1 card if they are of different types. The fourth
          color is <b>trump</b>, shown as outlined cards: it only steals and never counts in a set.
        </p>
        <h3>On your turn, do one thing</h3>
        <ul>
          <li><b>Market swap</b> (2 per round): trade a card from your hand for one in the market.</li>
          <li>
            <b>Trump steal</b> (2 per round): take an opponent’s set-color card of the same sign and an equal or
            lower number. The two cards form a stack in front of you until the round ends.
          </li>
          <li>
            <b>Take a stack</b>: opponents need a trump card as high as the active one, any sign. The holder’s
            partner can use any trump card. This counts as a trump steal.
          </li>
          <li><b>Play a special card</b> (no limit), or <b>pass</b>.</li>
        </ul>
        <p>Whoever loses a card to a steal draws one from the deck.</p>
        <h3>Special cards</h3>
        <ul>
          <li><b>Wild</b>: steals any set-color card, or any stack whose active card is a trump card. Only a Shield stops it.</li>
          <li><b>Thief</b>: steals a Wild from an opponent’s hand.</li>
          <li><b>Shield</b>: undoes a Wild or Thief steal against your team, and locks the stack for the round.</li>
          <li>
            <b>Joker</b>: trade in a Wild, a Thief and a Shield before your move, and declare which card it is. It
            can’t be stolen.
          </li>
        </ul>
        <h3>Rounds</h3>
        <p>
          A round is 4 cycles of the table. A cycle in which someone plays a special card doesn’t count. When the
          round ends, stolen cards join their holder’s hand and the market is replaced. If the deck runs out, the
          team with more sets wins; ties go to the higher cards.
        </p>
      </div>
      <div className="dialog-actions"><button type="button" className="primary" onClick={onClose}>Close</button></div>
    </Dialog>
  );
}
