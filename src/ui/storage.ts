import type { GuestDetails } from '../net/guestSession';

/** Browser storage can be blocked; the game works without it. */
function attempt<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export const loadName = () => attempt(() => localStorage.getItem('tripple.name') ?? '', '');
export const saveName = (name: string) => attempt(() => localStorage.setItem('tripple.name', name), undefined);

const newToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

export function browserToken(): string {
  const fresh = newToken();
  return attempt(() => {
    const saved = localStorage.getItem('tripple.token');
    if (saved) return saved;
    localStorage.setItem('tripple.token', fresh);
    return fresh;
  }, fresh);
}

/** The room this tab is in, so a reload goes straight back to the seat. */
export const saveGuest = (d: GuestDetails | null) =>
  attempt(() => {
    if (d) sessionStorage.setItem('tripple.guest', JSON.stringify(d));
    else sessionStorage.removeItem('tripple.guest');
  }, undefined);

export const loadGuest = (): GuestDetails | null =>
  attempt(() => {
    const d = JSON.parse(sessionStorage.getItem('tripple.guest') ?? 'null') as Partial<GuestDetails> | null;
    return d && [d.code, d.name, d.password, d.token].every((v) => typeof v === 'string')
      ? (d as GuestDetails)
      : null;
  }, null);
