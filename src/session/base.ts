import type { RoomSnapshot, SessionState } from './types';

/** Observable session state for React's useSyncExternalStore. */
export class SessionStore {
  private state: SessionState = {
    room: null, receivedAt: 0, status: null, ended: null, notice: null,
  };
  private listeners = new Set<() => void>();

  getState = (): SessionState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  set(patch: Partial<SessionState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  setRoom(room: RoomSnapshot, patch: Partial<SessionState> = {}) {
    this.set({ room, receivedAt: performance.now(), ...patch });
  }

  notify(text: string) {
    this.set({ notice: { n: (this.state.notice?.n ?? 0) + 1, text } });
  }
}
