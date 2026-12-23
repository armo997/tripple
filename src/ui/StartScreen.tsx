import { useState, type FormEvent, type ReactNode } from 'react';
import type { GuestDetails } from '../net/guestSession';
import { createHostSession } from '../net/hostSession';
import { normalizeCode, peerHost } from '../net/peer';
import { createLocalSession, type LocalPlayer } from '../session/local';
import { cleanName, secureRandom } from '../session/room';
import { NAME_LIMIT, type Session, type Settings } from '../session/types';
import { CardView } from './CardView';
import { LevelSelect, SettingsFields } from './fields';
import { browserToken, loadName, saveName } from './storage';

type Mode = 'host' | 'join' | 'local';

const codeFromLink = () => normalizeCode(/^#join=(.+)$/.exec(location.hash)?.[1] ?? '');
const suggestPassword = () => String(1000 + Math.floor(secureRandom() * 9000));

export function StartScreen({ onSession, onJoin, onRules }: {
  onSession: (s: Session) => void;
  onJoin: (d: GuestDetails) => void;
  onRules: () => void;
}) {
  const [mode, setMode] = useState<Mode>(() => (codeFromLink() ? 'join' : 'host'));
  const tab = (id: Mode, title: string, sub: string) => (
    <button type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)}>
      <b>{title}</b>
      <span>{sub}</span>
    </button>
  );
  return (
    <main className="start">
      <header className="hero">
        <div className="fan" aria-hidden="true">
          {['r3t', 'b3t', 'y3t'].map((id) => <CardView key={id} id={id} trump="g" jokers={{}} />)}
        </div>
        <h1>Tripple</h1>
        <p>Four players, two teams, every hand face up. Hold 4 sets before they steal them.</p>
        <button type="button" className="link" onClick={onRules}>How to play</button>
      </header>
      <section className="panel">
        <div className="modes" role="tablist" aria-label="Game mode">
          {tab('host', 'Host a game', 'Open a room for friends')}
          {tab('join', 'Join a game', 'With a room code')}
          {tab('local', 'Local game', 'On this screen')}
        </div>
        {mode === 'host' && <HostForm onSession={onSession} />}
        {mode === 'join' && <JoinForm onJoin={onJoin} />}
        {mode === 'local' && <LocalForm onSession={onSession} />}
      </section>
    </main>
  );
}

function Form({ onSubmit, children, action, error }: {
  onSubmit: () => void;
  children: ReactNode;
  action: string;
  error: string | null;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form onSubmit={submit} noValidate>
      {children}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" className="primary big">{action}</button>
    </form>
  );
}

function TextField({ label, value, onChange, ...rest }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  maxLength?: number;
  className?: string;
  autoCapitalize?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input value={value} autoComplete="off" spellCheck={false} onChange={(e) => onChange(e.target.value)} {...rest} />
    </label>
  );
}

function HostForm({ onSession }: { onSession: (s: Session) => void }) {
  const [name, setName] = useState(loadName);
  const [password, setPassword] = useState(suggestPassword);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    if (!cleanName(name)) return setError('Enter a nickname');
    if (!password.trim()) return setError('Choose a password for the room');
    saveName(cleanName(name));
    onSession(createHostSession(peerHost, name, password.trim()));
  };
  return (
    <Form onSubmit={submit} action="Open the room" error={error}>
      <TextField label="Your nickname" value={name} onChange={setName} maxLength={NAME_LIMIT} />
      <TextField label="Room password" value={password} onChange={setPassword} maxLength={40} autoCapitalize="none" />
      <p className="hint">The game runs in your browser, so keep this page open while you play. Bots can fill empty seats.</p>
    </Form>
  );
}

function JoinForm({ onJoin }: { onJoin: (d: GuestDetails) => void }) {
  const [code, setCode] = useState(codeFromLink);
  const [name, setName] = useState(loadName);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    if (code.length !== 5) return setError('Enter the 5-character room code');
    if (!cleanName(name)) return setError('Enter a nickname');
    if (!password.trim()) return setError('Enter the room password');
    saveName(cleanName(name));
    onJoin({ code, name: cleanName(name), password: password.trim(), token: browserToken() });
  };
  return (
    <Form onSubmit={submit} action="Join the room" error={error}>
      <TextField label="Room code" value={code} onChange={(v) => setCode(normalizeCode(v))} className="code-input" autoCapitalize="characters" />
      <TextField label="Your nickname" value={name} onChange={setName} maxLength={NAME_LIMIT} />
      <TextField label="Room password" value={password} onChange={setPassword} maxLength={40} autoCapitalize="none" />
      <p className="hint">Coming back to a game? Use the same nickname to take your seat again.</p>
    </Form>
  );
}

function LocalForm({ onSession }: { onSession: (s: Session) => void }) {
  const [players, setPlayers] = useState<LocalPlayer[]>(() => [
    { kind: 'human', name: loadName() || 'Player 1' },
    { kind: 'bot', level: 'normal' },
    { kind: 'bot', level: 'normal' },
    { kind: 'bot', level: 'normal' },
  ]);
  const [settings, setSettings] = useState<Settings>({ timer: null, bestOf: 1 });
  const [error, setError] = useState<string | null>(null);
  const change = (i: number, p: LocalPlayer) => setPlayers((all) => all.map((x, k) => (k === i ? p : x)));
  const submit = () => {
    const names = players.flatMap((p) => (p.kind === 'human' ? [cleanName(p.name).toLowerCase()] : []));
    if (names.some((n) => !n)) return setError('Give every player a name');
    if (new Set(names).size !== names.length) return setError('Every player needs a different name');
    onSession(createLocalSession(players, settings));
  };
  return (
    <Form onSubmit={submit} action="Deal the cards" error={error}>
      <ul className="seats">
        {players.map((p, i) => (
          <li key={i}>
            {p.kind === 'human' ? (
              <input
                aria-label={`Name of player ${i + 1}`}
                value={p.name}
                maxLength={NAME_LIMIT}
                onChange={(e) => change(i, { kind: 'human', name: e.target.value })}
              />
            ) : (
              <>
                <span className="who">Bot</span>
                <LevelSelect label={`Difficulty of bot in seat ${i + 1}`} value={p.level} onChange={(level) => change(i, { kind: 'bot', level })} />
              </>
            )}
            {i > 0 && (
              <button
                type="button"
                onClick={() => change(i, p.kind === 'human' ? { kind: 'bot', level: 'normal' } : { kind: 'human', name: `Player ${i + 1}` })}
              >
                {p.kind === 'human' ? 'Make it a bot' : 'Make it a person'}
              </button>
            )}
          </li>
        ))}
      </ul>
      <SettingsFields value={settings} onChange={(s) => setSettings((old) => ({ ...old, ...s }))} />
      <p className="hint">Teams are drawn at random. No internet connection needed.</p>
    </Form>
  );
}
