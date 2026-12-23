import { useEffect, useState, useSyncExternalStore } from 'react';
import { createGuestSession, type GuestDetails } from '../net/guestSession';
import { peerGuest } from '../net/peer';
import type { Session } from '../session/types';
import { Dialog } from './Dialog';
import { Lobby } from './Lobby';
import { Rules } from './Rules';
import { StartScreen } from './StartScreen';
import { Table } from './Table';
import { loadGuest, saveGuest } from './storage';

const joinGuest = (details: GuestDetails): Session => {
  saveGuest(details);
  return createGuestSession(peerGuest, details);
};

/** After a reload, go straight back to the room this tab was in. Runs once per page load. */
const saved = loadGuest();
const resumed = saved && joinGuest(saved);

export function App() {
  const [session, setSession] = useState<Session | null>(resumed);
  const [rules, setRules] = useState(false);
  const leave = () => {
    session?.leave();
    saveGuest(null);
    setSession(null);
  };
  return (
    <>
      {session ? (
        <SessionScreen session={session} onLeave={leave} onRules={() => setRules(true)} />
      ) : (
        <StartScreen
          onSession={setSession}
          onJoin={(details) => setSession(joinGuest(details))}
          onRules={() => setRules(true)}
        />
      )}
      {rules && <Rules onClose={() => setRules(false)} />}
    </>
  );
}

function SessionScreen({ session, onLeave, onRules }: {
  session: Session;
  onLeave: () => void;
  onRules: () => void;
}) {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const { room, ended, status } = state;

  // Closing the host's tab ends the game for everyone, so ask first.
  const guard = session.kind === 'host' && room !== null;
  useEffect(() => {
    if (!guard) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [guard]);

  return (
    <>
      {room?.game ? (
        <Table session={session} state={state} room={room} game={room.game} onLeave={onLeave} onRules={onRules} />
      ) : room ? (
        <Lobby session={session} state={state} room={room} onLeave={onLeave} onRules={onRules} />
      ) : (
        <main className="waiting">
          <p className={`status ${status?.level ?? 'busy'}`} role="status">{status?.text ?? 'Connecting…'}</p>
          <button type="button" onClick={onLeave}>Cancel</button>
        </main>
      )}
      {ended && (
        <Dialog title={ended.title}>
          <p>{ended.detail}</p>
          <div className="dialog-actions">
            <button type="button" className={ended.canRetry ? '' : 'primary'} onClick={onLeave}>Back to start</button>
            {ended.canRetry && <button type="button" className="primary" onClick={session.retry}>Try again</button>}
          </div>
        </Dialog>
      )}
    </>
  );
}
