import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtD, num, toDate } from '../logic';
import { Chip } from './ui';

/** Punkt wykresu: data (YYYY-MM-DD albo ISO), wartość, opcjonalny opis do dymka, pusty = np. wpisany ręcznie. */
export interface ChartPoint { d: string; v: number; tip?: string; hollow?: boolean }

const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const DAY = 864e5;
const GAP_DAYS = 90; // dłuższa przerwa w danych = przerwa na osi (//), żeby lata bez wpisów nie spłaszczały wykresu
const BREAK_PX = 22;

export const RANGES: [string, string, number][] = [['1m', '1 mies.', 31], ['3m', '3 mies.', 92], ['6m', '6 mies.', 183], ['1y', 'Rok', 366], ['all', 'Wszystko', 0]];

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** Podziałka czasu dla odcinka: dni, tygodnie, miesiące albo lata, tyle ile się zmieści. */
function timeTicks(t0: number, t1: number, px: number): { t: number; l: string }[] {
  const max = Math.max(1, Math.floor(px / 64));
  const span = (t1 - t0) / DAY;
  const d0 = new Date(t0);
  if (span < 1) return [{ t: t0, l: (px > 90 ? d0.getDate() + ' ' : '') + MON[d0.getMonth()] + ' ' + String(d0.getFullYear()).slice(2) }];
  const out: { t: number; l: string }[] = [];
  const d = new Date(t0); d.setHours(12, 0, 0, 0);
  if (span / 365 > max * 0.9) {
    const every = Math.ceil(span / 365 / max);
    d.setMonth(0, 1); if (d.getTime() < t0) d.setFullYear(d.getFullYear() + 1);
    while (d.getTime() <= t1) { out.push({ t: d.getTime(), l: String(d.getFullYear()) }); d.setFullYear(d.getFullYear() + every); }
  } else if (span / 30 > max * 0.9 || span > 70) {
    const every = [1, 2, 3, 6, 12].find((m) => span / 30 / m <= max) ?? 12;
    d.setDate(1); if (d.getTime() < t0) d.setMonth(d.getMonth() + 1);
    while (d.getMonth() % every) d.setMonth(d.getMonth() + 1);
    let lastY = -1;
    while (d.getTime() <= t1) { out.push({ t: d.getTime(), l: MON[d.getMonth()] + (d.getFullYear() !== lastY ? ' ' + String(d.getFullYear()).slice(2) : '') }); lastY = d.getFullYear(); d.setMonth(d.getMonth() + every); }
  } else {
    const every = [1, 2, 7, 14].find((n) => span / n <= max) ?? 14;
    while (d.getTime() <= t1) { if (d.getTime() >= t0 - DAY / 2) out.push({ t: d.getTime(), l: d.getDate() + ' ' + MON[d.getMonth()] }); d.setDate(d.getDate() + every); }
  }
  return out.length ? out : [{ t: t0, l: MON[d0.getMonth()] + ' ' + String(d0.getFullYear()).slice(2) }];
}

/** Średnia z ostatnich `days` dni (po dacie). */
function rolling(pts: { t: number; v: number }[], days: number) {
  return pts.map((p, i) => {
    let s = 0, n = 0;
    for (let j = i; j >= 0 && p.t - pts[j].t < days * DAY; j--) { s += pts[j].v; n++; }
    return { t: p.t, v: s / n };
  });
}

/**
 * Wspólny wykres w czasie: oś dat z podziałką, oś wartości z siatką i jednostką,
 * przerwy w danych zaznaczone na osi, podgląd wartości po dotknięciu/najechaniu, opcjonalny wybór okresu i średnia.
 */
export default function TimeChart({ pts, unit, fmt = num, avgDays, ranges, extra, height, emptyText, goal }: {
  pts: ChartPoint[]; unit: string; fmt?: (v: number) => string; avgDays?: number; ranges?: boolean;
  extra?: ChartPoint & { label: string }; height?: number; emptyText?: string;
  goal?: { v: number; label: string }; // pozioma linia celu (np. waga docelowa)
}) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  const sorted = useMemo(() => [...pts].sort((a, b) => a.d.localeCompare(b.d)), [pts]);
  const lastD = extra?.d ?? sorted[sorted.length - 1]?.d;
  const fullSpan = sorted.length ? (toDate(lastD).getTime() - toDate(sorted[0].d).getTime()) / DAY : 0;
  const [range, setRange] = useState('all');
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(260, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const days = RANGES.find((r) => r[0] === range)![2];
  const from = days && lastD ? toDate(lastD).getTime() - days * DAY : -Infinity;
  const shown = sorted.filter((p) => toDate(p.d).getTime() >= from);
  const H = height ?? (W < 500 ? 210 : 260);
  const L = 46, R = 14, T = 34, B = 26;

  const g = useMemo(() => {
    const P = shown.map((p) => ({ ...p, t: toDate(p.d).getTime() }));
    const X = extra ? { ...extra, t: toDate(extra.d).getTime() } : null;
    const all = X ? [...P, X] : P;
    if (!all.length) return null;
    // odcinki bez długich przerw
    // przerwa = brak danych dłuższy niż 90 dni i niż 1/8 całego okresu (przy wielu latach tylko naprawdę długie)
    const gapMs = Math.max(GAP_DAYS * DAY, (all[all.length - 1].t - all[0].t) / 8);
    const segs: { t0: number; t1: number }[] = [];
    all.forEach((p, i) => {
      if (i && p.t - all[i - 1].t > gapMs) segs.push({ t0: p.t, t1: p.t });
      else if (!segs.length) segs.push({ t0: p.t, t1: p.t });
      else segs[segs.length - 1].t1 = p.t;
    });
    const plotW = W - L - R - (segs.length - 1) * BREAK_PX;
    const total = segs.reduce((a, s) => a + (s.t1 - s.t0), 0);
    // szerokość odcinka rośnie wolniej niż jego długość, żeby krótki, gęsty okres był czytelny obok kilku lat
    const weights = segs.length === 1 ? [1] : segs.map((s) => Math.sqrt(Math.max(s.t1 - s.t0, total * 0.03, DAY * 7)));
    const wsum = weights.reduce((a, b) => a + b, 0);
    let cx = L;
    const geo = segs.map((s, i) => {
      const w = (weights[i] / wsum) * plotW;
      const pad = segs.length > 1 || s.t1 === s.t0 ? Math.min(10, w * 0.15) : 0;
      const o = { ...s, x0: cx + pad, x1: cx + w - pad, left: cx, right: cx + w };
      cx += w + BREAK_PX;
      return o;
    });
    const x = (t: number) => {
      const s = geo.find((q) => t >= q.t0 && t <= q.t1) ?? geo.reduce((a, q) => (Math.abs(q.t0 - t) < Math.abs(a.t0 - t) ? q : a));
      return s.t1 === s.t0 ? (s.x0 + s.x1) / 2 : s.x0 + ((t - s.t0) / (s.t1 - s.t0)) * (s.x1 - s.x0);
    };
    const vs = all.map((p) => p.v).concat(goal ? [goal.v] : []);
    let mn = Math.min(...vs), mx = Math.max(...vs);
    const pad = Math.max((mx - mn) * 0.12, Math.abs(mx) * 0.02, 0.5); mn -= pad; mx += pad;
    if (Math.min(...vs) >= 0 && mn < 0) mn = 0;
    const step = niceStep((mx - mn) / (H < 230 ? 3 : 4));
    const yTicks: number[] = [];
    for (let v = Math.ceil(mn / step) * step; v <= mx + 1e-9; v += step) yTicks.push(Math.round(v * 1000) / 1000);
    const y = (v: number) => T + (1 - (v - mn) / (mx - mn)) * (H - T - B);
    // podpisy osi bez nachodzenia na siebie
    const xTicks: { t: number; l: string; x: number }[] = [];
    geo.flatMap((s) => timeTicks(s.t0, s.t1, s.x1 - s.x0 + 20).map((k) => ({ ...k, x: s.t1 === s.t0 ? (s.x0 + s.x1) / 2 : x(k.t) })))
      .sort((a, b) => a.x - b.x)
      .forEach((k) => {
        const w = k.l.length * 6.4 + 10, prev = xTicks[xTicks.length - 1];
        if (k.x - w / 2 < L - 20 || k.x + w / 2 > W + 4) return;
        if (!prev || k.x - w / 2 >= prev.x + (prev.l.length * 6.4 + 10) / 2) xTicks.push(k);
      });
    // linia: punkty albo średnia; między odcinkami linia przerywana
    const line = avgDays ? rolling(P, avgDays) : P;
    const solid: string[] = [], dashed: string[] = [];
    let cur = '';
    line.forEach((p, i) => {
      if (i && p.t - line[i - 1].t > gapMs) { solid.push(cur); dashed.push(`M${x(line[i - 1].t).toFixed(1)} ${y(line[i - 1].v).toFixed(1)} L${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`); cur = ''; }
      cur += (cur ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1) + ' ';
    });
    solid.push(cur);
    const toX = X && P.length ? `M${x(P[P.length - 1].t).toFixed(1)} ${y(P[P.length - 1].v).toFixed(1)} L${x(X.t).toFixed(1)} ${y(X.v).toFixed(1)}` : '';
    return { P, X, all, geo, x, y, yTicks, xTicks, solid, dashed, toX };
  }, [shown, extra, W, H, avgDays, goal?.v]);

  if (!g || sorted.length + (extra ? 1 : 0) < 2) return emptyText ? <p className="note">{emptyText}</p> : null;

  const onMove = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0, bd = Infinity;
    g.all.forEach((p, i) => { const dd = Math.abs(g.x(p.t) - px); if (dd < bd) { bd = dd; best = i; } });
    setHover(best);
  };
  const h = hover != null && g.all[hover] ? g.all[hover] : g.all[g.all.length - 1];
  const isX = g.X && h === g.X;
  const hx = g.x(h.t);
  const tip = (isX ? (g.X as { label: string }).label + ' · ' : fmtD(h.d, true) + ' · ') + (h.tip ?? fmt(h.v) + ' ' + unit);
  const tipW = Math.min(W - L - R, tip.length * 6.6 + 20);
  const tipX = Math.min(Math.max(hx - tipW / 2, L), W - R - tipW);
  const dense = g.P.length > 50;

  return (
    <div className="tchart col gap-s">
      {ranges && fullSpan > 40 && (
        <div className="chips wrap sm" role="group" aria-label="Okres wykresu">
          {RANGES.filter(([, , d]) => !d || d < fullSpan + 20).map(([k, l]) => <Chip key={k} active={range === k} onClick={() => { setRange(k); setHover(null); }}>{l}</Chip>)}
        </div>
      )}
      <div ref={box} className="tc-box">
        <svg ref={svg} width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="time-chart" role="img"
          aria-label={'Wykres od ' + fmtD(g.all[0].d, true) + ' do ' + fmtD(g.all[g.all.length - 1].d, true) + ', od ' + fmt(g.all[0].v) + ' do ' + fmt(g.all[g.all.length - 1].v) + ' ' + unit}
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
          <text x={4} y={T - 18} className="tc-unit">{unit}</text>
          {g.yTicks.map((v) => (
            <g key={v}><line x1={L} x2={W - R} y1={g.y(v)} y2={g.y(v)} className="tc-grid" /><text x={L - 8} y={g.y(v) + 4} textAnchor="end" className="tc-lbl">{fmt(v)}</text></g>
          ))}
          {g.geo.map((s, i) => <line key={'ax' + i} x1={s.left} x2={s.right} y1={H - B} y2={H - B} className="tc-axis" />)}
          {g.geo.slice(1).map((s, i) => (
            <g key={'br' + i} className="tc-break">
              <line x1={s.left - BREAK_PX + 6} y1={H - B + 5} x2={s.left - BREAK_PX + 12} y2={H - B - 5} />
              <line x1={s.left - 12} y1={H - B + 5} x2={s.left - 6} y2={H - B - 5} />
              <rect x={s.left - BREAK_PX + 1} y={T} width={BREAK_PX - 2} height={H - T - B} className="tc-break-bg" />
            </g>
          ))}
          {g.xTicks.map((t, i) => (
            <g key={'x' + i}><line x1={t.x} x2={t.x} y1={H - B} y2={H - B + 4} className="tc-axis" /><text x={t.x} y={H - 7} textAnchor="middle" className="tc-lbl">{t.l}</text></g>
          ))}
          {goal && (
            <g>
              <line x1={L} x2={W - R} y1={g.y(goal.v)} y2={g.y(goal.v)} className="tc-goal" />
              <text x={W - R} y={g.y(goal.v) - 6} textAnchor="end" className="tc-goal-t">{goal.label}</text>
            </g>
          )}
          {g.dashed.map((d, i) => <path key={'d' + i} d={d} className="tc-gap" />)}
          {g.toX && <path d={g.toX} className="tc-gap" />}
          {g.solid.filter(Boolean).map((d, i) => <path key={'s' + i} d={d} className="tc-line" />)}
          {g.P.map((p, i) => <circle key={i} cx={g.x(p.t)} cy={g.y(p.v)} r={dense ? 2 : 3.5} className={avgDays ? 'tc-pt' : p.hollow ? 'tc-pt-hollow' : 'tc-pt-main'} />)}
          {g.X && <circle cx={g.x(g.X.t)} cy={g.y(g.X.v)} r="5.5" className="tc-pt-target" />}
          <line x1={hx} x2={hx} y1={T} y2={H - B} className="tc-cursor" />
          <circle cx={hx} cy={g.y(h.v)} r="6" className={isX ? 'tc-pt-target' : 'tc-hl'} />
          <g transform={`translate(${tipX},4)`}>
            <rect width={tipW} height="24" rx="8" className="tc-tip" />
            <text x={tipW / 2} y="16" textAnchor="middle" className="tc-tip-t">{tip}</text>
          </g>
        </svg>
      </div>
    </div>
  );
}
