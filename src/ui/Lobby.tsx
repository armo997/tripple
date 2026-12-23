import { useState } from 'react';
import type { BotLevel } from '../bots/bot';
import { TABLE_SIZE, type RoomSnapshot, type Session, type SessionState } from '../session/types';
import { LevelSelect, SettingsFields, settingsText } from './fields';
import { displayName } from './logic';

export function Lobby({ session, state, room, onLeave, onRules }: {
  session: Session;
  state: SessionState;
  room: RoomSnapshot;
  onLeave: () => void;
  onRules: () => void;
}) {
  const host = session.host;
  const me = room.members.find((m) => m.id === session.me());
  const bots = room.members.flatMap((m) => (m.level ? [m.level] : []));
  const open = TABLE_SIZE - room.members.length;
  const waiting = room.members.filter((m) => !m.ready).map((m) => (m === me ? 'you' : m.name));

  return (
    <main className="lobby">
      <header className="lobby-head">
        <p className={`status ${state.status?.level}`} role="status">{state.status?.text}</p>
        <button type="button" className="link" onClick={onRules}>How to play</button>
        <button type="button" className="link" onClick={onLeave}>{host ? 'Close room' : 'Leave'}</button>
      </header>
      <section className="panel invite">
        <div>
          <h2>Room code</h2>
          <p className="room-code">{room.code}</p>
        </div>
        {host?.password && (
          <div>
            <h2>Password</h2>
            <p className="room-password">{host.password}</p>
          </div>
        )}
        <CopyLink code={room.code ?? ''} />
      </section>
      <section className="panel">
        <h2>At the table</h2>
        <ul className="seats">
          {room.members.map((m) => (
            <li key={m.id}>
              <span className="who">
                {m.kind === 'bot' && !host ? displayName(m) : m.name}
                {m === me && <em> (you)</em>}
                {m.isHost && <em> · host</em>}
              </span>
              {m.kind === 'human' ? (
                <span className={m.ready ? 'ready yes' : 'ready'}>{m.ready ? 'Ready' : 'Not ready'}</span>
              ) : host ? (
                <BotControls index={room.members.filter((x) => x.kind === 'bot').indexOf(m)} name={m.name} bots={bots} onChange={host.setBots} />
              ) : null}
            </li>
          ))}
          {Array.from({ length: open }, (_, i) => (
            <li key={`open${i}`} className="open">
              <span className="who">Open seat</span>
              {host && i === 0 && bots.length < 3 && (
                <button type="button" onClick={() => host.setBots([...bots, 'normal'])}>Add a bot</button>
              )}
            </li>
          ))}
        </ul>
        {host ? (
          <SettingsFields value={room.settings} onChange={host.setSettings} />
        ) : (
          <p className="hint">{settingsText(room.settings)}</p>
        )}
        <button
          type="button"
          className={me?.ready ? 'big' : 'primary big'}
          aria-pressed={me?.ready}
          onClick={() => session.setReady(!me?.ready)}
        >
          {me?.ready ? 'Not ready after all' : 'Ready'}
        </button>
        <p className="hint" role="status">
          {open > 0
            ? `Waiting for ${open} more ${open === 1 ? 'player' : 'players'}. ${host ? 'Share the link and password, or add bots.' : ''}`
            : `The game starts when everyone is ready. Waiting for ${waiting.join(' and ')}.`}
        </p>
        {state.notice && <p className="form-error" role="alert">{state.notice.text}</p>}
      </section>
    </main>
  );
}

function BotControls({ index, name, bots, onChange }: {
  index: number;
  name: string;
  bots: BotLevel[];
  onChange: (levels: BotLevel[]) => void;
}) {
  return (
    <>
      <LevelSelect
        label={`Difficulty of ${name}`}
        value={bots[index]}
        onChange={(level) => onChange(bots.map((b, i) => (i === index ? level : b)))}
      />
      <button type="button" aria-label={`Remove ${name}`} onClick={() => onChange(bots.filter((_, i) => i !== index))}>Remove</button>
    </>
  );
}

function CopyLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${location.pathname}#join=${code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', link);
    }
  };
  return (
    <div className="copy">
      <input readOnly aria-label="Link to this room" value={link} onFocus={(e) => e.target.select()} />
      <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
    </div>
  );
}
