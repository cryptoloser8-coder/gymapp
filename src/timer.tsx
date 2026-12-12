import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export interface RestTimerState {
  endAt: number | null; // ms timestamp, null = zatrzymany
  remainingPaused: number | null; // sekundy, gdy pauza
  total: number; // sekundy
  label: string;
  sub?: string; // co będzie po przerwie (np. następna seria)
  visible: boolean;
}

interface Ctx {
  state: RestTimerState;
  remaining: number;
  start: (sec: number, label?: string, sub?: string) => void;
  add: (sec: number) => void;
  togglePause: () => void;
  stop: () => void;
  show: () => void;
}

const TimerCtx = createContext<Ctx | null>(null);
const KEY = 'rest-timer';
export const DEFAULT_REST_KEY = 'rest-default';

export function beep() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new AC();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ac.createOscillator(); const g = ac.createGain();
      // wyższy ton niż wcześniej (880 Hz), lepiej słychać na siłowni
      o.type = 'triangle'; o.frequency.value = 1175; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(0.0001, ac.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.45, ac.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.18);
      o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.2);
    });
    setTimeout(() => ac.close(), 1200);
  } catch { /* brak dźwięku */ }
  navigator.vibrate?.([300, 150, 300]);
}

export function RestTimerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<RestTimerState>(() => {
    try { return { ...JSON.parse(localStorage.getItem(KEY) || ''), }; } catch { return { endAt: null, remainingPaused: null, total: 90, label: '', visible: false }; }
  });
  const [now, setNow] = useState(Date.now());
  // przerwa, która skończyła się, zanim otworzyłeś apkę, nie piszczy drugi raz
  const fired = useRef<number | null>(state.endAt && state.endAt <= Date.now() ? state.endAt : null);

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)); }, [state]);
  useEffect(() => {
    if (!state.endAt) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [state.endAt]);

  const remaining = state.endAt ? Math.max(0, (state.endAt - now) / 1000) : state.remainingPaused ?? 0;

  useEffect(() => {
    if (state.endAt && remaining <= 0 && fired.current !== state.endAt) {
      fired.current = state.endAt;
      beep();
    }
  }, [remaining, state.endAt]);

  const start = useCallback((sec: number, label = '', sub = '') => {
    setNow(Date.now());
    setState({ endAt: Date.now() + sec * 1000, remainingPaused: null, total: sec, label, sub, visible: true });
  }, []);
  const add = useCallback((sec: number) => setState((s) => {
    if (s.endAt) {
      const left = Math.max(0, (s.endAt - Date.now()) / 1000) + sec;
      return { ...s, endAt: Date.now() + Math.max(0, left) * 1000, total: Math.max(s.total + sec, 1) };
    }
    return { ...s, remainingPaused: Math.max(0, (s.remainingPaused ?? 0) + sec), total: Math.max(s.total + sec, 1) };
  }), []);
  const togglePause = useCallback(() => setState((s) => {
    if (s.endAt) return { ...s, endAt: null, remainingPaused: Math.max(0, (s.endAt - Date.now()) / 1000) };
    const left = s.remainingPaused && s.remainingPaused > 0 ? s.remainingPaused : s.total;
    setNow(Date.now());
    return { ...s, endAt: Date.now() + left * 1000, remainingPaused: null };
  }), []);
  const stop = useCallback(() => setState((s) => ({ ...s, endAt: null, remainingPaused: null, visible: false })), []);
  const show = useCallback(() => setState((s) => ({ ...s, visible: true, remainingPaused: s.endAt ? s.remainingPaused : s.remainingPaused ?? s.total })), []);

  const value = useMemo(() => ({ state, remaining, start, add, togglePause, stop, show }), [state, remaining, start, add, togglePause, stop, show]);
  return <TimerCtx.Provider value={value}>{children}</TimerCtx.Provider>;
}

export function useRestTimer() {
  const c = useContext(TimerCtx);
  if (!c) throw new Error('RestTimerProvider missing');
  return c;
}

/** O ile sekund zmieniają przerwę przyciski −/+ (ustawienie użytkownika, domyślnie 15 s). */
export function restStep() {
  return Number(localStorage.getItem('rest-step')) || 15;
}
export function defaultRest() {
  return Number(localStorage.getItem(DEFAULT_REST_KEY)) || 90;
}
