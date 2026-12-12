import { useEffect, useRef, useState } from 'react';
import { clock } from '../logic';
import { restStep, useRestTimer } from '../timer';

const POS_KEY = 'rest-timer-pos';
const MIN_KEY = 'rest-timer-min';

/**
 * Stoper przerwy. Na telefonie zadokowany na dole ekranu (nad dolnym menu, jeśli jest), żeby nie zasłaniał serii;
 * na szerokim ekranie pływający: można go przeciągać i zwinąć.
 */
export default function RestTimer({ docked, aboveTabs }: { docked?: boolean; aboveTabs?: boolean }) {
  const { state, remaining, add, togglePause, stop, start } = useRestTimer();
  const st = restStep();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try { return JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch { return null; }
  });
  const [mini, setMini] = useState(() => localStorage.getItem(MIN_KEY) === '1');
  const drag = useRef<{ dx: number; dy: number; moved: boolean; id: number } | null>(null);

  useEffect(() => { localStorage.setItem(MIN_KEY, mini ? '1' : '0'); }, [mini]);

  // trzymaj stoper w granicach ekranu (np. po obrocie tabletu)
  useEffect(() => {
    const fit = () => setPos((p) => (p ? clamp(p.x, p.y) : p));
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const clamp = (x: number, y: number) => {
    const el = ref.current;
    const w = el?.offsetWidth ?? 200, h = el?.offsetHeight ?? 120;
    return { x: Math.min(Math.max(8, x), window.innerWidth - w - 8), y: Math.min(Math.max(8, y), window.innerHeight - h - 8) };
  };

  if (!state.visible) return null;

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button:not(.rt-handle)')) return;
    const r = ref.current!.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false, id: e.pointerId };
    ref.current!.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = clamp(e.clientX - d.dx, e.clientY - d.dy);
    if (!d.moved) {
      const r = ref.current!.getBoundingClientRect();
      if (Math.abs(p.x - r.left) + Math.abs(p.y - r.top) < 4) return;
    }
    d.moved = true;
    setPos(p);
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    try { ref.current!.releasePointerCapture(e.pointerId); } catch { /* */ }
    if (d.moved && pos) localStorage.setItem(POS_KEY, JSON.stringify(pos));
    else if (!d.moved && mini) setMini(false);
  };

  const running = !!state.endAt;
  const finished = running && remaining <= 0;
  const frac = state.total ? Math.min(1, remaining / state.total) : 0;
  if (docked) {
    const r = 24, c = 2 * Math.PI * r;
    return (
      <div className={'rest-dock' + (aboveTabs ? ' above-tabs' : '') + (finished ? ' done' : '')} role="timer" aria-label={'Przerwa: ' + clock(remaining)}>
        <div className="rd-row">
          <div className="rt-ring">
            <svg width={(r + 4) * 2} height={(r + 4) * 2} aria-hidden="true">
              <circle cx={r + 4} cy={r + 4} r={r} stroke="#2E3238" strokeWidth={5} fill="none" />
              <circle cx={r + 4} cy={r + 4} r={r} stroke="var(--accent)" strokeWidth={5} fill="none"
                strokeDasharray={c} strokeDashoffset={c * (1 - frac)} strokeLinecap="round" transform={`rotate(-90 ${r + 4} ${r + 4})`} />
            </svg>
            <span className="rt-time rd-time">{finished ? '0:00' : clock(Math.ceil(remaining))}</span>
          </div>
          <div className="col grow">
            <span className="strong clamp">{finished ? 'Koniec przerwy!' : running ? 'Przerwa' : 'Pauza'}{state.label ? ' · ' + state.label : ''}</span>
            {state.sub && <span className="muted small clamp">{state.sub}</span>}
          </div>
          <button className="btn primary sm" onClick={stop}>{finished ? 'Zamknij' : 'Pomiń'}</button>
        </div>
        <div className="rd-btns">
          <button onClick={() => add(-st)} aria-label={'Odejmij ' + st + ' sekund'}>−{st} s</button>
          <button onClick={finished ? () => start(state.total, state.label, state.sub) : togglePause}>{running && !finished ? 'Pauza' : finished ? 'Od nowa' : 'Start'}</button>
          <button onClick={() => add(st)} aria-label={'Dodaj ' + st + ' sekund'}>+{st} s</button>
        </div>
      </div>
    );
  }
  const R = mini ? 16 : 34, C = 2 * Math.PI * R;
  const style: React.CSSProperties = pos ? { left: pos.x, top: pos.y } : { right: 16, bottom: 96 };

  return (
    <div
      ref={ref}
      className={'rest-timer' + (mini ? ' mini' : '') + (finished ? ' done' : '')}
      style={style}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      role="timer"
      aria-label={'Przerwa: ' + clock(remaining)}
    >
      <div className="rt-ring">
        <svg width={(R + 5) * 2} height={(R + 5) * 2} aria-hidden="true">
          <circle cx={R + 5} cy={R + 5} r={R} stroke="#2E3238" strokeWidth={mini ? 4 : 6} fill="none" />
          <circle cx={R + 5} cy={R + 5} r={R} stroke="var(--accent)" strokeWidth={mini ? 4 : 6} fill="none"
            strokeDasharray={C} strokeDashoffset={C * (1 - frac)} strokeLinecap="round"
            transform={`rotate(-90 ${R + 5} ${R + 5})`} />
        </svg>
        <span className="rt-time">{finished ? '0:00' : clock(Math.ceil(remaining))}</span>
      </div>
      {!mini && (
        <div className="rt-body">
          <div className="rt-top">
            <span className="rt-label">{finished ? 'Koniec przerwy!' : running ? 'Przerwa' : 'Pauza'}{state.label ? ' · ' + state.label : ''}</span>
            <button className="rt-icon" aria-label="Zwiń stoper" onClick={() => setMini(true)}>–</button>
            <button className="rt-icon" aria-label="Zamknij stoper" onClick={stop}>×</button>
          </div>
          <div className="rt-btns">
            <button onClick={() => add(-st)} aria-label={'Odejmij ' + st + ' sekund'}>−{st}</button>
            <button className="rt-main" onClick={finished ? () => start(state.total, state.label) : togglePause}>{running && !finished ? 'Pauza' : finished ? 'Od nowa' : 'Start'}</button>
            <button onClick={() => add(st)} aria-label={'Dodaj ' + st + ' sekund'}>+{st}</button>
          </div>
        </div>
      )}
    </div>
  );
}
