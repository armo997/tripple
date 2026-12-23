import type { BotLevel } from '../bots/bot';
import { BEST_OF_OPTIONS, TIMER_OPTIONS, type Settings } from '../session/types';

const timerLabel = (t: Settings['timer']) => (t === null ? 'No limit' : t < 60 ? `${t} s` : `${t / 60} min`);
const bestOfLabel = (n: Settings['bestOf']) => (n === 1 ? 'Single deal' : `Best of ${n}`);

export function SettingsFields({ value, onChange }: {
  value: Settings;
  onChange: (patch: Partial<Settings>) => void;
}) {
  return (
    <div className="field-row">
      <label className="field">
        <span>Turn timer</span>
        <select
          value={String(value.timer)}
          onChange={(e) => onChange({ timer: TIMER_OPTIONS.find((t) => String(t) === e.target.value) })}
        >
          {TIMER_OPTIONS.map((t) => <option key={String(t)} value={String(t)}>{timerLabel(t)}</option>)}
        </select>
      </label>
      <label className="field">
        <span>Match</span>
        <select
          value={value.bestOf}
          onChange={(e) => onChange({ bestOf: BEST_OF_OPTIONS.find((n) => String(n) === e.target.value) })}
        >
          {BEST_OF_OPTIONS.map((n) => <option key={n} value={n}>{bestOfLabel(n)}</option>)}
        </select>
      </label>
    </div>
  );
}

export const settingsText = (s: Settings) =>
  `${s.timer === null ? 'No turn limit' : `${timerLabel(s.timer)} per turn`}, ${bestOfLabel(s.bestOf).toLowerCase()}`;

export function LevelSelect({ value, label, onChange }: {
  value: BotLevel;
  label: string;
  onChange: (level: BotLevel) => void;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value === 'easy' ? 'easy' : 'normal')}>
      <option value="easy">Easy</option>
      <option value="normal">Normal</option>
    </select>
  );
}
