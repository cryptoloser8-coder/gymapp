import { useEffect, useRef, useState, type ReactNode } from 'react';
import { back } from '../router';
import { fmtSec } from '../logic';
import { restStep } from '../timer';

export const ICONS = {
  home: 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11',
  live: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  lib: 'M4 6h16M4 12h16M4 18h10',
  stats: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  report: 'M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6',
  back: 'M15 18l-6-6 6-6',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  timer: 'M10 2h4M12 14l3-3M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  share: 'M12 3v12M7 8l5-5 5 5M5 15v4h14v-4',
  chevron: 'M9 6l6 6-6 6',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  edit: 'M4 20h4L19 9l-4-4L4 16v4z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  moreV: 'M12 5h.01M12 12h.01M12 19h.01',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'
};

export function Icon({ d, size = 22, w = 2 }: { d: string; size?: number; w?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
}

export function TopBar({ title, sub, onBack, right, backTo }: { title: ReactNode; sub?: ReactNode; onBack?: () => void; backTo?: string; right?: ReactNode }) {
  return (
    <header className="topbar">
      <button className="icon-btn" aria-label="Wróć" onClick={onBack ?? (() => back(backTo))}><Icon d={ICONS.back} /></button>
      <div className="topbar-title">
        {sub && <span className="muted small">{sub}</span>}
        <h1 className="h-sub">{title}</h1>
      </div>
      {right}
    </header>
  );
}

export function Chip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return <button className={'chip' + (active ? ' on' : '')} aria-pressed={!!active} onClick={onClick}>{children}</button>;
}

export function Stepper({ label, value, onChange, min = 1 }: { label: string; value: number; onChange: (v: number) => void; min?: number }) {
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div className="stepper">
        <button aria-label={label + ' mniej'} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
        <span>{value}</span>
        <button aria-label={label + ' więcej'} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}

/** Przerwa: −/+ o krok z ustawień (Więcej → Ustawienia → „Krok przycisków przerwy”). */
export function RestStepper({ value, onChange, small }: { value: number; onChange: (v: number) => void; small?: boolean }) {
  const st = restStep();
  return (
    <div className={'stepper' + (small ? ' sm' : '')}>
      <button aria-label={'Krótsza przerwa o ' + st + ' s'} onClick={() => onChange(Math.max(5, value - st))}>−</button>
      <span>{fmtSec(value)}</span>
      <button aria-label={'Dłuższa przerwa o ' + st + ' s'} onClick={() => onChange(value + st)}>+</button>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Bars({ points, height = 110 }: { points: { val: number; label: string; cur?: boolean; text?: string }[]; height?: number }) {
  if (!points.length) return null;
  const vs = points.map((p) => p.val);
  const mn = Math.min(...vs), mx = Math.max(...vs);
  return (
    <div className="bars" style={{ height: height + 40 }}>
      {points.map((p, i) => (
        <div className="bar-col" key={i}>
          <span className="bar-val">{p.text ?? p.val}</span>
          <div className="bar" style={{ height: Math.round(16 + (mx > mn ? (p.val - mn) / (mx - mn) : 1) * (height - 16)), background: p.cur ? 'var(--accent)' : '#3A3F47' }} />
          <span className="bar-label">{p.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Spark({ values }: { values: number[] }) {
  if (!values.length) return null;
  const mn = Math.min(...values), mx = Math.max(...values);
  return (
    <div className="spark" aria-hidden="true">
      {values.map((w, i) => (
        <span key={i} style={{ height: Math.round(6 + (mx > mn ? (w - mn) / (mx - mn) : 1) * 22), background: i === values.length - 1 ? 'var(--accent)' : '#4A4F57' }} />
      ))}
    </div>
  );
}

/** Wykres liniowy (np. waga ciała). */
export function LineChart({ points, unit }: { points: { d: string; v: number }[]; unit: string }) {
  if (points.length < 2) return null;
  const W = 600, H = 160, P = 24;
  const vs = points.map((p) => p.v);
  const mn = Math.min(...vs), mx = Math.max(...vs);
  const t0 = new Date(points[0].d).getTime(), t1 = new Date(points[points.length - 1].d).getTime();
  const x = (d: string) => P + ((new Date(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - 2 * P);
  const y = (v: number) => H - P - (mx > mn ? (v - mn) / (mx - mn) : 0.5) * (H - 2 * P);
  const path = points.map((p, i) => (i ? 'L' : 'M') + x(p.d).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="line-chart" role="img" aria-label={'Wykres, od ' + vs[0] + ' do ' + vs[vs.length - 1] + ' ' + unit}>
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((p, i) => <circle key={i} cx={x(p.d)} cy={y(p.v)} r={i === points.length - 1 ? 5 : 3} fill={i === points.length - 1 ? 'var(--accent)' : '#7E848E'} />)}
      <text x={P} y={14} fill="#A0A6B0" fontSize="12">{String(mx).replace('.', ',')} {unit}</text>
      <text x={P} y={H - 4} fill="#A0A6B0" fontSize="12">{String(mn).replace('.', ',')} {unit}</text>
    </svg>
  );
}

/** Chipy z gotowymi wartościami + pole na własną wartość. */
export function NumChoice({ label, values, value, onChange, fmt, unit, allowZero }: {
  label: string; values: number[]; value: number; onChange: (v: number) => void; fmt: (v: number) => string; unit: string; allowZero?: boolean;
}) {
  const custom = !values.includes(value);
  const [text, setText] = useState(custom ? String(value).replace('.', ',') : '');
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div className="chips wrap">
        {values.map((v) => <Chip key={v} active={v === value} onClick={() => { onChange(v); setText(''); }}>{fmt(v)}</Chip>)}
        <span className={'chip-input' + (custom ? ' on' : '')}>
          <input inputMode="decimal" placeholder="własna" aria-label={label + ': własna wartość'} value={text}
            onChange={(e) => {
              setText(e.target.value);
              const n = parseFloat(e.target.value.replace(',', '.'));
              if (Number.isFinite(n) && (n > 0 || (allowZero && n === 0))) onChange(Math.round(n * 1000) / 1000);
            }} />
          <span>{unit}</span>
        </span>
      </div>
    </div>
  );
}

export interface MenuItem { label: string; onClick: () => void; danger?: boolean; disabled?: boolean }
/** Przycisk z rozwijanym menu (np. „⋯”). Zamyka się po wyborze albo dotknięciu obok. */
export function Menu({ label, items, children, vertical, small, btnClass }: { label: string; items: (MenuItem | false | null | undefined)[]; children?: ReactNode; vertical?: boolean; small?: boolean; btnClass?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', on);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', on); document.removeEventListener('keydown', key); };
  }, [open]);
  const list = items.filter(Boolean) as MenuItem[];
  return (
    <span className="menu" ref={ref}>
      <button className={btnClass ?? 'icon-btn' + (small ? ' sm' : '')} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {children ?? <Icon d={vertical ? ICONS.moreV : ICONS.more} w={3} size={small ? 18 : 22} />}
      </button>
      {open && (
        <span className="menu-pop" role="menu">
          {list.map((it) => (
            <button key={it.label} role="menuitem" disabled={it.disabled} className={'menu-item' + (it.danger ? ' danger' : '')} onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>
          ))}
        </span>
      )}
    </span>
  );
}
