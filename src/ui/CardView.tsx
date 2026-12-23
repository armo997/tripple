import type { CSSProperties, ReactNode } from 'react';
import { card, cardLabel, faceName, faceOf, type CardId, type Color, type Face, type Sign } from '../engine';

export function SignIcon({ sign }: { sign: Sign }) {
  return (
    <svg viewBox="0 0 24 24" className="sign" aria-hidden="true">
      {sign === 't' && <path d="M12 3.5 21.5 20h-19Z" />}
      {sign === 'o' && <circle cx="12" cy="12" r="8.6" />}
      {sign === 'x' && <path d="M4.5 4.5l15 15m0-15l-15 15" />}
    </svg>
  );
}

function SpecialIcon({ kind }: { kind: 'wild' | 'thief' | 'shield' }) {
  return (
    <svg viewBox="0 0 24 24" className="special-icon" aria-hidden="true">
      {kind === 'wild' && (
        <>
          <path d="M12 12V2a10 10 0 0 1 10 10Z" fill="var(--c-r)" />
          <path d="M12 12h10a10 10 0 0 1-10 10Z" fill="var(--c-b)" />
          <path d="M12 12v10A10 10 0 0 1 2 12Z" fill="var(--c-y)" />
          <path d="M12 12H2A10 10 0 0 1 12 2Z" fill="var(--c-g)" />
        </>
      )}
      {kind === 'thief' && (
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M1.5 8.5C5 6.6 8.500 6.200 12 8c3.500-1.800 7-1.400 10.500.5 0 5-2.200 8.500-5.700 8.500-2.300 0-3.700-2-4.800-2s-2.500 2-4.800 2c-3.500 0-5.700-3.500-5.700-8.500Zm3.700 2.300c1.200 2.400 3.200 2.900 4.900 1.900-1-1.900-2.800-2.600-4.900-1.900Zm13.600 0c-2.100-.7-3.900 0-4.900 1.900 1.700 1 3.700.5 4.900-1.900Z"
        />
      )}
      {kind === 'shield' && (
        <path fill="currentColor" d="M12 2 3.500 5v6.500c0 5 3.500 8.500 8.500 10.500 5-2 8.500-5.500 8.500-10.500V5Z" />
      )}
    </svg>
  );
}

function FaceMarks({ face }: { face: Face }) {
  return (
    <>
      <span className="num">{face.number}</span>
      <SignIcon sign={face.sign} />
      <span className="letter">{face.color}</span>
    </>
  );
}

export interface CardViewProps {
  id: CardId;
  trump: Color;
  jokers: Record<CardId, Face>;
  /** Letters of the sets this card belongs to. */
  sets?: string[];
  state?: 'idle' | 'selected' | 'target' | 'chosen' | 'dim';
  fresh?: boolean;
  /** Why the card can't be used now; shown as a tooltip and read out. */
  reason?: string | null;
  onClick?: () => void;
  style?: CSSProperties;
}

export function CardView({ id, trump, jokers, sets, state = 'idle', fresh, reason, onClick, style }: CardViewProps) {
  const c = card(id);
  const face = faceOf(id, jokers);
  const isTrump = c.kind === 'colored' && c.color === trump;

  let className = 'card';
  let body: ReactNode = null;
  let name = cardLabel(id, jokers);
  if (c.kind === 'colored') {
    className += ` c-${c.color}${isTrump ? ' trump' : ''}`;
    body = <FaceMarks face={c} />;
    name = faceName(c) + (isTrump ? ', trump' : '');
  } else if (c.kind === 'joker') {
    className += ' special joker';
    body = (
      <>
        <span className="kind">Joker</span>
        {face && (
          <span className={`joker-face c-${face.color}`}>
            <FaceMarks face={face} />
          </span>
        )}
      </>
    );
    if (face) name = `Joker as ${faceName(face)}`;
  } else if (c.kind !== 'hidden') {
    className += ` special ${c.kind}`;
    body = (
      <>
        <SpecialIcon kind={c.kind} />
        <span className="kind">{c.kind}</span>
      </>
    );
  }
  if (state !== 'idle') className += ` is-${state}`;
  if (fresh) className += ' fresh';
  if (sets?.length) className += ' in-set';

  const label = [name, sets?.length ? `in set ${sets.join(' and ')}` : '', reason ?? ''].filter(Boolean).join('. ');
  const content = (
    <>
      {body}
      {sets && sets.length > 0 && (
        <span className="tags" aria-hidden="true">
          {sets.map((s) => (
            <b key={s}>{s}</b>
          ))}
        </span>
      )}
    </>
  );
  return onClick ? (
    <button
      type="button"
      className={className}
      style={style}
      data-card={id}
      title={reason ?? undefined}
      aria-label={label}
      aria-pressed={state === 'selected' || state === 'chosen'}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <span className={className} style={style} data-card={id} role="img" aria-label={label}>
      {content}
    </span>
  );
}

/** Inline card name for the move log. */
export function CardChip({ id, trump, jokers }: Pick<CardViewProps, 'id' | 'trump' | 'jokers'>) {
  const c = card(id);
  const cls = c.kind === 'colored' ? `chip c-${c.color}${c.color === trump ? ' trump' : ''}` : 'chip special';
  return <span className={cls}>{cardLabel(id, jokers)}</span>;
}
