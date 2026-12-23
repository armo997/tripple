import { useEffect, useMemo, useRef, useState } from 'react';
import {
  COLOR_NAMES,
  CYCLES_PER_ROUND,
  SEATS,
  SETS_TO_WIN,
  describeAction,
  jokerTradeBlock,
  nextSeat,
  partnerOf,
  setsOf,
  stealsLeft,
  swapsLeft,
  teamOf,
  teamSets,
  type Action,
  type CardId,
  type CardSet,
  type PublicState,
  type Seat,
  type Team,
} from '../engine';
import type { Member, RoomSnapshot, Session, SessionState } from '../session/types';
import { CardChip, CardView } from './CardView';
import { DealEnd } from './DealEnd';
import { JokerDialog } from './JokerDialog';
import { LogLine } from './LogLine';
import { blockedCards, choiceFor, displayName, setLabel, sortHand } from './logic';

interface Picking {
  /** Identifies the turn the choice was made in; a new turn clears it. */
  turn: string;
  card: CardId | null;
  target: CardId | null;
  hint: string | null;
}

export function Table({ session, state, room, game, onLeave, onRules }: {
  session: Session;
  state: SessionState;
  room: RoomSnapshot;
  game: PublicState;
  onLeave: () => void;
  onRules: () => void;
}) {
  const bySeat = (seat: Seat) => room.members.find((m) => m.seat === seat);
  const mover = bySeat(game.turn);

  // Online you always look from your own seat. On a shared screen the table turns to
  // whichever person is to move and stays there while bots play.
  const lastHuman = useRef<Seat | null>(null);
  let viewer: Seat;
  if (session.kind === 'local') {
    if (mover?.kind === 'human') lastHuman.current = game.turn;
    viewer = lastHuman.current ?? room.members.find((m) => m.kind === 'human')?.seat ?? 0;
  } else {
    viewer = room.members.find((m) => m.id === session.me())?.seat ?? 0;
  }
  const myTurn = !game.result && game.turn === viewer && mover?.kind === 'human';
  const connected = state.status === null || state.status.level !== 'busy' || session.kind === 'host';

  const turnKey = `${room.match.deal}/${game.turnNo}/${game.players[viewer].hand.join()}`;
  const [stored, setPicking] = useState<Picking | null>(null);
  const picking: Picking =
    stored?.turn === turnKey ? stored : { turn: turnKey, card: null, target: null, hint: null };
  const pick = (patch: Partial<Picking>) => setPicking({ ...picking, hint: null, ...patch });

  const [joker, setJoker] = useState(false);
  const [showEnd, setShowEnd] = useState(true);
  const [marked, setMarked] = useState<string | null>(null);
  const ended = game.result !== null;
  useEffect(() => setShowEnd(true), [ended, room.match.deal]);
  useEffect(() => setJoker(false), [turnKey]);

  const blocked = useMemo(() => (myTurn ? blockedCards(game, viewer) : null), [game, viewer, myTurn]);
  const chosen = picking.card && picking.target ? choiceFor(game, viewer, picking.card, picking.target).action : null;

  const act = (action: Action) => {
    setPicking(null);
    session.act(action, game.turnNo);
  };

  const fresh = useMemo(() => {
    const last = game.log.at(-1);
    return new Set([last?.card, last?.target, last?.drew?.card].filter((x) => x !== undefined));
  }, [game]);

  /** Everything a card on the table needs to know about the current choice. */
  const cardProps = (id: CardId, zone: 'mine' | 'theirs' | 'market') => {
    const base = { id, trump: game.trump, jokers: game.jokers, fresh: fresh.has(id) };
    if (!myTurn) return base;
    if (zone === 'mine') {
      const reason = blocked?.get(id) ?? null;
      if (picking.card === id) return { ...base, state: 'selected' as const, onClick: () => pick({ card: null, target: null }) };
      return {
        ...base,
        reason,
        state: reason ? ('dim' as const) : ('idle' as const),
        onClick: () => pick(reason ? { hint: reason } : { card: id, target: null }),
      };
    }
    if (!picking.card)
      return { ...base, onClick: () => pick({ hint: 'First pick a card from your hand' }) };
    const { action, reason } = choiceFor(game, viewer, picking.card, id);
    if (!action) return { ...base, reason, state: 'dim' as const, onClick: () => pick({ hint: reason }) };
    const isChosen = picking.target === id;
    return {
      ...base,
      state: isChosen ? ('chosen' as const) : ('target' as const),
      // A second tap on the same target plays it.
      onClick: () => (isChosen ? act(action) : pick({ target: id })),
    };
  };

  const left = nextSeat(viewer);
  const across = partnerOf(viewer);
  const right = nextSeat(across);
  const panel = (seat: Seat, area: string) => (
    <PlayerPanel
      key={area}
      area={area}
      seat={seat}
      member={bySeat(seat)}
      game={game}
      mine={teamOf(seat) === teamOf(viewer)}
      you={seat === viewer}
      zone={seat === viewer ? 'mine' : 'theirs'}
      cardProps={cardProps}
      marked={marked}
      onMark={setMarked}
    />
  );

  const names = (team: Team) =>
    SEATS.filter((s) => teamOf(s) === team)
      .sort((a) => (a === viewer ? -1 : 1))
      .map((s) => (s === viewer && session.kind !== 'local' ? 'You' : bySeat(s)?.name))
      .join(' & ');
  const us = teamOf(viewer);
  const them = (1 - us) as Team;
  const jokerBlock = jokerTradeBlock(game, viewer);
  const swaps = swapsLeft(game, viewer);
  const steals = stealsLeft(game, viewer);

  return (
    <main className={`table trump-${game.trump}`}>
      <header className="bar">
        <TeamScore name={names(us)} count={teamSets(game, us).count} wins={room.match.wins[us]} bestOf={room.settings.bestOf} side="us" />
        <div className="facts">
          <span className="trump-tag"><i /> Trump: {COLOR_NAMES[game.trump]}</span>
          <span>Round {game.round} · Cycle {Math.min(game.countedCycles + 1, CYCLES_PER_ROUND)} of {CYCLES_PER_ROUND}{game.cycleHasSpecial && <em> (won’t count)</em>}</span>
          <span>Deck {game.deckCount}</span>
        </div>
        <TeamScore name={names(them)} count={teamSets(game, them).count} wins={room.match.wins[them]} bestOf={room.settings.bestOf} side="them" />
        <nav>
          {ended && !showEnd && <button type="button" onClick={() => setShowEnd(true)}>Result</button>}
          <button type="button" onClick={onRules}>Rules</button>
          <button type="button" onClick={onLeave}>Leave</button>
        </nav>
        {state.status && state.status.level !== 'ok' && (
          <p className={`status ${state.status.level}`} role="status">{state.status.text}</p>
        )}
      </header>

      <div className="board">
        <section className="log" aria-label="Recent moves">
          <ol>
            {[...game.log].reverse().slice(0, 12).map((e) => (
              <li key={e.n}><LogLine entry={e} game={game} name={(s) => bySeat(s)?.name ?? ''} /></li>
            ))}
          </ol>
        </section>
        {panel(across, 'partner')}
        {panel(left, 'left')}
        <section className="market" aria-label="Market">
          <h2>Market</h2>
          <div className="cards">
            {game.market.map((id) => <CardView key={id} {...cardProps(id, 'market')} />)}
          </div>
        </section>
        {panel(right, 'right')}
        {panel(viewer, 'me')}
      </div>

      <footer className={myTurn ? 'actions my-turn' : 'actions'}>
        <div className="prompt" role="status">
          {ended ? 'The deal is over'
            : !connected ? 'Waiting for the connection…'
            : !myTurn ? <>Waiting for <b>{displayName(mover)}</b></>
            : picking.hint ? <span className="why">{picking.hint}</span>
            : chosen ? <b>{describeAction(game, chosen)}</b>
            : picking.card ? <>Play <CardChip id={picking.card} trump={game.trump} jokers={game.jokers} /> on a highlighted card</>
            : <><b>{session.kind === 'local' ? `${mover?.name}, your turn.` : 'Your turn.'}</b> Pick a card from your hand.</>}
        </div>
        {!ended && <Countdown room={room} receivedAt={state.receivedAt} />}
        <div className="buttons">
          {myTurn && !picking.card && (
            <span className="quota">
              <span className={swaps ? '' : 'spent'}>{plural(swaps, 'swap')}</span>
              <span className={steals ? '' : 'spent'}>{plural(steals, 'steal')} left</span>
            </span>
          )}
          {picking.card ? (
            <>
              <button type="button" onClick={() => pick({ card: null, target: null })}>Cancel</button>
              <button type="button" className="primary" disabled={!chosen} onClick={() => chosen && act(chosen)}>Play</button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-disabled={!myTurn || jokerBlock !== null}
                title={jokerBlock ?? undefined}
                onClick={() => (myTurn && !jokerBlock ? setJoker(true) : myTurn && pick({ hint: jokerBlock }))}
              >
                Joker trade
              </button>
              <button type="button" disabled={!myTurn} onClick={() => act({ type: 'pass' })}>Pass</button>
            </>
          )}
        </div>
        {state.notice && <Notice key={state.notice.n} text={state.notice.text} />}
      </footer>

      {joker && myTurn && !jokerBlock && (
        <JokerDialog game={game} seat={viewer} onClose={() => setJoker(false)} onTake={(as) => act({ type: 'joker', as })} />
      )}
      {game.result && showEnd && (
        <DealEnd
          room={room}
          game={game}
          result={game.result}
          us={us}
          teamName={names}
          name={(s) => displayName(bySeat(s))}
          onNext={session.host?.nextDeal}
          onClose={() => setShowEnd(false)}
        />
      )}
    </main>
  );
}

function TeamScore({ name, count, wins, bestOf, side }: {
  name: string; count: number; wins: number; bestOf: number; side: 'us' | 'them';
}) {
  return (
    <div className={`team ${side}`} role="group" aria-label={`${name}: ${count} of ${SETS_TO_WIN} sets`}>
      <span className="team-name">{name}</span>
      <span className="pips" aria-hidden="true">
        {Array.from({ length: SETS_TO_WIN }, (_, i) => <i key={i} className={i < count ? 'on' : ''} />)}
      </span>
      <span className="team-count">{plural(count, 'set')}{bestOf > 1 && ` · ${wins} won`}</span>
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`;

const LETTERS = 'ABCDEFGH';

function PlayerPanel({ area, seat, member, game, mine, you, zone, cardProps, marked, onMark }: {
  area: string;
  seat: Seat;
  member: Member | undefined;
  game: PublicState;
  mine: boolean;
  you: boolean;
  zone: 'mine' | 'theirs';
  cardProps: (id: CardId, zone: 'mine' | 'theirs' | 'market') => Parameters<typeof CardView>[0];
  marked: string | null;
  onMark: (key: string | null) => void;
}) {
  const sets = useMemo(() => setsOf(game, seat).sets, [game, seat]);
  const lettersOf = (id: CardId) => sets.flatMap((s, i) => (s.cards.includes(id) ? [LETTERS[i]] : []));
  const markKey = (i: number) => `${seat}/${i}`;
  const isMarked = (id: CardId) => sets.some((s, i) => marked === markKey(i) && s.cards.includes(id));
  const stacks = game.stacks.filter((s) => s.holder === seat);
  const active = !game.result && game.turn === seat;
  const swaps = swapsLeft(game, seat);
  const steals = stealsLeft(game, seat);

  return (
    <section
      className={`player ${mine ? 'us' : 'them'}${active ? ' active' : ''}${you ? ' you' : ''}${area === 'partner' ? ' across' : ''}`}
      style={{ gridArea: area }}
      aria-label={`${displayName(member)}${active ? ', to move' : ''}`}
      data-seat={seat}
    >
      <header>
        <h2>{displayName(member)}</h2>
        {area === 'partner' && <span className="role">partner</span>}
        {member && !member.connected && <span className="away">away, passing</span>}
        <span className="left" title="Market swaps and trump steals left this round">
          <span className={swaps ? '' : 'spent'}>{plural(swaps, 'swap')}</span>{' '}
          <span className={steals ? '' : 'spent'}>{plural(steals, 'steal')}</span>
        </span>
      </header>
      {stacks.length > 0 && (
        <div className="stacks">
          {stacks.map((stack) => {
            // Your own stacks can't be played on, so they only show.
            const props = zone === 'mine'
              ? { id: stack.target, trump: game.trump, jokers: game.jokers, fresh: false }
              : cardProps(stack.target, 'theirs');
            return (
              <div key={stack.target} className={`stack${stack.locked ? ' locked' : ''}`}>
                <span className={isMarked(stack.target) ? 'mark' : ''}><CardView {...props} sets={lettersOf(stack.target)} /></span>
                {stack.layers.map((l, i) => (
                  <span key={l.card} className={i === stack.layers.length - 1 ? 'layer active-layer' : 'layer'}>
                    <CardView id={l.card} trump={game.trump} jokers={game.jokers} />
                  </span>
                ))}
                {stack.locked && <span className="lock">locked</span>}
              </div>
            );
          })}
        </div>
      )}
      <div className="cards">
        {sortHand(game.players[seat].hand, game.trump).map((id) => (
          <span key={id} className={isMarked(id) ? 'mark' : ''}>
            <CardView {...cardProps(id, zone)} sets={lettersOf(id)} />
          </span>
        ))}
      </div>
      {sets.length > 0 && (
        <SetList sets={sets} game={game} marked={(i) => marked === markKey(i)} onMark={(i) => onMark(marked === markKey(i) ? null : markKey(i))} />
      )}
    </section>
  );
}

function SetList({ sets, game, marked, onMark }: {
  sets: CardSet[]; game: PublicState; marked: (i: number) => boolean; onMark: (i: number) => void;
}) {
  return (
    <ul className="set-list" aria-label="Sets">
      {sets.map((s, i) => (
        <li key={i}>
          <button type="button" aria-pressed={marked(i)} onClick={() => onMark(i)}><b>{LETTERS[i]}</b> {setLabel(s, game)}</button>
        </li>
      ))}
    </ul>
  );
}

function Countdown({ room, receivedAt }: { room: RoomSnapshot; receivedAt: number }) {
  const [now, setNow] = useState(() => performance.now());
  const timer = room.timer;
  useEffect(() => {
    if (!timer) return;
    setNow(performance.now());
    const id = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(id);
  }, [timer]);
  if (!timer) return null;
  const left = Math.min(timer.totalMs, Math.max(0, timer.remainingMs - Math.max(0, now - receivedAt)));
  return (
    <div className={left < 5500 ? 'countdown low' : 'countdown'} role="timer" aria-label={`${Math.ceil(left / 1000)} seconds left`}>
      <i style={{ transform: `scaleX(${left / timer.totalMs})` }} />
      <span>{Math.ceil(left / 1000)} s</span>
    </div>
  );
}

function Notice({ text }: { text: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setVisible(false), 4000);
    return () => clearTimeout(id);
  }, []);
  return visible ? <p className="notice" role="alert">{text}</p> : null;
}

