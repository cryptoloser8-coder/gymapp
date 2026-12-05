import { useEffect, useMemo, useRef, useState } from 'react';
import type { AllData } from '../data';
import { db, type Measurement } from '../db';
import { fmtD, measureKeys, num, todayStr, toDate } from '../logic';
import { nav } from '../router';
import { Chip, Empty } from './ui';

// ---------- kierunek zmian: co jest „dobre” ----------
const LOWER_BETTER = new Set(['waga', 'talia', 'bf', 'biodra']);
const HIGHER_BETTER = new Set(['biceps']);
export const tone = (k: string, d: number) => (Math.abs(d) < 1e-9 ? 'flat' : LOWER_BETTER.has(k) ? (d < 0 ? 'good' : 'bad') : HIGHER_BETTER.has(k) ? (d > 0 ? 'good' : 'bad') : 'flat');
const arrow = (d: number) => (Math.abs(d) < 1e-9 ? '=' : d > 0 ? '▲' : '▼');
const signed = (d: number) => (d > 0 ? '+' : d < 0 ? '−' : '') + num(Math.abs(Math.round(d * 100) / 100));

const RANGES: [string, string, number][] = [['1m', '1 mies.', 31], ['3m', '3 mies.', 92], ['6m', '6 mies.', 183], ['1y', 'Rok', 366], ['all', 'Wszystko', 0]];
const SHORT: Record<string, string> = { bf: 'BF', waga: 'Waga' };

interface Stat { k: string; label: string; unit: string; pts: { d: string; v: number }[]; cur: number; first: number; firstDate: string; delta: number }

/** Zakładka Ciało: sylwetka z obwodami, kafle z trendem, wykres w czasie i tabela historii. */
export default function BodyView({ data, meas }: { data: AllData; meas: Measurement[] }) {
  const keys = measureKeys(data.measurements);
  const lastDate = meas.length ? meas[meas.length - 1].date : todayStr();
  const daysAgo = (n: number) => { const d = toDate(lastDate); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  const [range, setRange] = useState(() => (meas.filter((m) => m.date >= daysAgo(92)).length >= 3 ? '3m' : 'all'));
  const days = RANGES.find((r) => r[0] === range)![2];
  const from = days ? daysAgo(days) : '';
  const inRange = meas.filter((m) => !from || m.date >= from);

  const stats: Stat[] = keys.map(([k, l, u]) => {
    const pts = inRange.filter((m) => m.values[k] != null).map((m) => ({ d: m.date, v: m.values[k] }));
    if (!pts.length) return null;
    return { k, label: l, unit: u, pts, cur: pts[pts.length - 1].v, first: pts[0].v, firstDate: pts[0].d, delta: pts[pts.length - 1].v - pts[0].v };
  }).filter(Boolean) as Stat[];
  const [metric, setMetric] = useState('waga');
  const sel = stats.find((s) => s.k === metric) ?? stats[0];
  const by = Object.fromEntries(stats.map((s) => [s.k, s]));

  return (
    <div className="col gap">
      <div className="row gap">
        <button className="btn dashed grow" onClick={() => nav('measure')}>+ Dodaj pomiar</button>
        <button className="btn ghost" onClick={() => nav('import')}>Import i usuwanie</button>
      </div>
      {!meas.length ? <Empty>Brak pomiarów w tym zakresie.</Empty> : (
        <>
          <div className="chips wrap" role="group" aria-label="Okres">
            {RANGES.map(([k, l]) => <Chip key={k} active={range === k} onClick={() => setRange(k)}>{l}</Chip>)}
          </div>
          {!stats.length ? <Empty>Brak pomiarów w tym okresie. Wybierz dłuższy.</Empty> : (
            <>
              <div className="body-hero">
                <div className="card pad col gap-s body-fig-card">
                  <div className="row between"><span className="strong">Sylwetka</span><span className="muted small">zmiana {from ? 'od ' + fmtD(inRange[0].date, true) : 'od pierwszego pomiaru'}</span></div>
                  <BodyFigure by={by} />
                </div>
                <div className="body-tiles">
                  {stats.map((s) => (
                    <button key={s.k} className={'stat body-tile' + (s.k === sel?.k ? ' on' : '')} onClick={() => setMetric(s.k)} aria-pressed={s.k === sel?.k}>
                      <span className="row between gap-s"><span className="muted small">{s.label}</span><MiniLine pts={s.pts} tone={tone(s.k, s.delta)} /></span>
                      <span className="strong big">{num(s.cur)} <span className="muted small">{s.unit}</span></span>
                      <span className={'small strong tone-' + tone(s.k, s.delta)}>{s.pts.length < 2 ? 'jeden pomiar' : arrow(s.delta) + ' ' + signed(s.delta) + ' ' + s.unit}</span>
                      {s.pts.length >= 2 && <span className="muted small">od {num(s.first)} ({fmtD(s.firstDate, true)})</span>}
                    </button>
                  ))}
                </div>
              </div>
              {sel && sel.pts.length >= 2 && (
                <div className="card pad col gap-s">
                  <div className="row between wrap gap-s">
                    <span className="col"><span className="strong">{sel.label}</span><span className="muted small">{sel.pts.length} pomiarów · {fmtD(sel.pts[0].d, true)} – {fmtD(sel.pts[sel.pts.length - 1].d, true)}</span></span>
                    <span className={'pill tone-' + tone(sel.k, sel.delta)}>{arrow(sel.delta)} {signed(sel.delta)} {sel.unit}</span>
                  </div>
                  <TimeChart pts={sel.pts} unit={sel.unit} />
                  <div className="chart-legend small muted">
                    <span><i className="lg-dot" /> pomiar</span>
                    <span><i className="lg-line" /> średnia 7 dni</span>
                    <span>min {num(Math.min(...sel.pts.map((p) => p.v)))} · max {num(Math.max(...sel.pts.map((p) => p.v)))} {sel.unit}</span>
                  </div>
                </div>
              )}
              <History meas={inRange} keys={keys.filter(([k]) => stats.some((s) => s.k === k))} />
            </>
          )}
        </>
      )}
    </div>
  );
}

// ---------- sylwetka z obwodami ----------

/** Sylwetka: punkty pomiaru na ciele i etykiety z wartością i zmianą. */
function BodyFigure({ by }: { by: Record<string, Stat> }) {
  // [klucz, y na sylwetce, x punktu, strona etykiety]
  const spots: [string, number, number, 'L' | 'R'][] = [['klatka', 118, 180, 'L'], ['biceps', 128, 242, 'R'], ['talia', 178, 180, 'L'], ['biodra', 214, 180, 'R'], ['udo', 262, 160, 'L']];
  const lbl = (k: string, y: number, side: 'L' | 'R') => {
    const s = by[k];
    const x = side === 'L' ? 8 : 352;
    const anchor = side === 'L' ? 'start' : 'end';
    const t = s ? tone(k, s.delta) : 'flat';
    return (
      <g key={'l' + k}>
        <text x={x} y={y - 14} textAnchor={anchor} className="fig-name">{s?.label ?? k}</text>
        <text x={x} y={y + 4} textAnchor={anchor} className="fig-val">{s ? num(s.cur) + ' ' + s.unit : '—'}</text>
        {s && s.pts.length >= 2 && <text x={x} y={y + 20} textAnchor={anchor} className={'fig-delta tone-' + t}>{arrow(s.delta)} {signed(s.delta)}</text>}
      </g>
    );
  };
  const top = ['waga', 'bf'].filter((k) => by[k]);
  return (
    <svg viewBox="0 0 360 340" className="body-fig" role="img" aria-label="Sylwetka z pomiarami">
      {/* sylwetka */}
      <g className="fig-body">
        <circle cx="180" cy="42" r="22" />
        <rect x="171" y="62" width="18" height="12" rx="4" />
        <path d="M134 82 Q180 70 226 82 L232 150 Q214 168 206 196 L154 196 Q146 168 128 150 Z" />
        <path d="M128 84 Q112 90 110 112 L102 196 Q100 206 108 208 Q116 208 118 198 L130 128 Z" />
        <path d="M232 84 Q248 90 250 112 L258 196 Q260 206 252 208 Q244 208 242 198 L230 128 Z" />
        <path d="M152 194 L208 194 Q216 214 212 232 L200 232 L180 222 L160 232 L148 232 Q144 214 152 194 Z" />
        <path d="M148 230 L178 226 L174 300 Q172 322 168 330 L156 330 Q152 312 150 296 Z" />
        <path d="M212 230 L182 226 L186 300 Q188 322 192 330 L204 330 Q208 312 210 296 Z" />
      </g>
      {spots.filter(([k]) => by[k]).map(([k, y, x, side]) => {
        const lx = side === 'L' ? 96 : 264;
        return (
          <g key={k}>
            <line x1={x} y1={y} x2={lx} y2={y} className="fig-lead" />
            <circle cx={x} cy={y} r="4.5" className={'fig-dot tone-' + tone(k, by[k].delta)} />
          </g>
        );
      })}
      {spots.filter(([k]) => by[k]).map(([k, y, , side]) => lbl(k, y, side))}
      {top.map((k, i) => {
        const s = by[k];
        const x = i === 0 ? 8 : 352, anchor = i === 0 ? 'start' : 'end';
        return (
          <g key={k}>
            <text x={x} y={20} textAnchor={anchor} className="fig-name">{SHORT[k] ?? s.label}</text>
            <text x={x} y={44} textAnchor={anchor} className="fig-big">{num(s.cur)}<tspan className="fig-unit"> {s.unit}</tspan></text>
            {s.pts.length >= 2 && <text x={x} y={62} textAnchor={anchor} className={'fig-delta tone-' + tone(k, s.delta)}>{arrow(s.delta)} {signed(s.delta)} {s.unit}</text>}
          </g>
        );
      })}
    </svg>
  );
}

// ---------- wykresy ----------

function MiniLine({ pts, tone: t }: { pts: { d: string; v: number }[]; tone: string }) {
  if (pts.length < 2) return null;
  const W = 64, H = 22;
  const vs = pts.map((p) => p.v), mn = Math.min(...vs), mx = Math.max(...vs);
  const t0 = toDate(pts[0].d).getTime(), t1 = toDate(pts[pts.length - 1].d).getTime();
  const d = pts.map((p, i) => (i ? 'L' : 'M') + (((toDate(p.d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - 4) + 2).toFixed(1) + ' ' + (H - 2 - (mx > mn ? (p.v - mn) / (mx - mn) : 0.5) * (H - 4)).toFixed(1)).join(' ');
  return <svg viewBox={`0 0 ${W} ${H}`} className={'mini-line tone-' + t} aria-hidden="true"><path d={d} /></svg>;
}

const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

/** Średnia krocząca z ostatnich `days` dni (po dacie, nie po liczbie punktów). */
function rolling(pts: { t: number; v: number }[], days: number) {
  return pts.map((p, i) => {
    let s = 0, n = 0;
    for (let j = i; j >= 0 && p.t - pts[j].t < days * 864e5; j--) { s += pts[j].v; n++; }
    return { t: p.t, v: s / n };
  });
}

/** Wykres w czasie: oś dat, siatka z wartościami, średnia 7 dni, przerwy w pomiarach przerywaną linią, podgląd po dotknięciu. */
export function TimeChart({ pts, unit }: { pts: { d: string; v: number }[]; unit: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // szerokość w pikselach ekranu, żeby napisy miały stały, czytelny rozmiar
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setW(Math.max(260, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 500 ? 220 : 280, L = 40, R = 10, T = 34, B = 26;
  const g = useMemo(() => {
    const P = pts.map((p) => ({ t: toDate(p.d).getTime(), v: p.v, d: p.d }));
    const t0 = P[0].t, t1 = P[P.length - 1].t;
    const vs = P.map((p) => p.v);
    let mn = Math.min(...vs), mx = Math.max(...vs);
    const pad = Math.max((mx - mn) * 0.12, 0.5); mn -= pad; mx += pad;
    const step = niceStep((mx - mn) / 4);
    const yTicks: number[] = [];
    for (let v = Math.ceil(mn / step) * step; v <= mx; v += step) yTicks.push(Math.round(v * 100) / 100);
    const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
    const y = (v: number) => T + (1 - (v - mn) / (mx - mn)) * (H - T - B);
    // oś czasu: dni / miesiące / lata zależnie od rozpiętości
    const span = (t1 - t0) / 864e5;
    const xTicks: { t: number; l: string }[] = [];
    const d = new Date(t0); d.setHours(12, 0, 0, 0);
    if (span > 730) { d.setMonth(0, 1); while (d.getTime() <= t1) { if (d.getTime() >= t0) xTicks.push({ t: d.getTime(), l: String(d.getFullYear()) }); d.setFullYear(d.getFullYear() + Math.max(1, Math.ceil(span / 365 / Math.max(3, Math.floor(W / 60))))); } }
    else if (span > 75) { d.setDate(1); const every = Math.max(1, Math.ceil((span / 30) / Math.max(3, Math.floor(W / 70)))); while (d.getTime() <= t1) { if (d.getTime() >= t0 && d.getMonth() % every === 0) xTicks.push({ t: d.getTime(), l: MON[d.getMonth()] + (d.getMonth() === 0 || !xTicks.length ? ' ' + String(d.getFullYear()).slice(2) : '') }); d.setMonth(d.getMonth() + 1); } }
    else { const every = Math.max(1, Math.ceil(span / Math.max(3, Math.floor(W / 70)))); while (d.getTime() <= t1) { xTicks.push({ t: d.getTime(), l: d.getDate() + ' ' + MON[d.getMonth()] }); d.setDate(d.getDate() + every); } }
    // linie: kawałki bez długich przerw; przerwa > 45 dni = linia przerywana
    const avg = rolling(P, 7);
    const segs: string[] = [], gaps: string[] = [];
    let cur = '';
    avg.forEach((p, i) => {
      const gap = i > 0 && p.t - avg[i - 1].t > 45 * 864e5;
      if (gap) { segs.push(cur); gaps.push(`M${x(avg[i - 1].t).toFixed(1)} ${y(avg[i - 1].v).toFixed(1)} L${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`); cur = ''; }
      cur += (cur ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1) + ' ';
    });
    segs.push(cur);
    return { P, x, y, yTicks, xTicks, segs, gaps, avg };
  }, [pts, W, H]);

  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0, bd = Infinity;
    g.P.forEach((p, i) => { const dd = Math.abs(g.x(p.t) - px); if (dd < bd) { bd = dd; best = i; } });
    setHover(best);
  };
  const h = hover != null ? g.P[hover] : g.P[g.P.length - 1];
  const hx = g.x(h.t);
  const tipW = 168, tipX = Math.min(Math.max(hx - tipW / 2, L), W - R - tipW);

  return (
    <div ref={box} className="tc-box">
    <svg ref={ref} width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="time-chart" role="img" aria-label={'Wykres: od ' + num(pts[0].v) + ' do ' + num(pts[pts.length - 1].v) + ' ' + unit}
      onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
      {g.yTicks.map((v) => (
        <g key={v}><line x1={L} x2={W - R} y1={g.y(v)} y2={g.y(v)} className="tc-grid" /><text x={L - 8} y={g.y(v) + 4} textAnchor="end" className="tc-lbl">{num(v)}</text></g>
      ))}
      {g.xTicks.map((t) => (
        <g key={t.t}><line x1={g.x(t.t)} x2={g.x(t.t)} y1={H - B} y2={H - B + 5} className="tc-axis" /><text x={g.x(t.t)} y={H - 8} textAnchor="middle" className="tc-lbl">{t.l}</text></g>
      ))}
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="tc-axis" />
      {g.P.map((p, i) => <circle key={i} cx={g.x(p.t)} cy={g.y(p.v)} r={g.P.length > 60 ? 2 : 3} className="tc-pt" />)}
      {g.gaps.map((d, i) => <path key={'g' + i} d={d} className="tc-gap" />)}
      {g.segs.filter(Boolean).map((d, i) => <path key={'s' + i} d={d} className="tc-avg" />)}
      <line x1={hx} x2={hx} y1={T} y2={H - B} className="tc-cursor" />
      <circle cx={hx} cy={g.y(h.v)} r="6" className="tc-hl" />
      <g transform={`translate(${tipX},4)`}>
        <rect width={tipW} height="26" rx="8" className="tc-tip" />
        <text x={tipW / 2} y="17" textAnchor="middle" className="tc-tip-t">{fmtD(h.d, true)} · {num(h.v)} {unit}</text>
      </g>
    </svg>
    </div>
  );
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

// ---------- tabela historii ----------

function History({ meas, keys }: { meas: Measurement[]; keys: [string, string, string][] }) {
  const [all, setAll] = useState(false);
  const rows = meas.slice().reverse();
  const shown = all ? rows : rows.slice(0, 15);
  const prevOf = (i: number, k: string) => { for (let j = i + 1; j < rows.length; j++) if (rows[j].values[k] != null) return rows[j].values[k]; return null; };
  return (
    <div className="col gap-s">
      <h3 className="h-sec">Historia pomiarów</h3>
      <div className="card hist-wrap">
        <table className="hist">
          <thead><tr><th>Data</th>{keys.map(([k, l, u]) => <th key={k}>{SHORT[k] ?? l}<span className="muted"> {u}</span></th>)}<th aria-label="Usuń" /></tr></thead>
          <tbody>
            {shown.map((m) => {
              const i = rows.indexOf(m);
              return (
                <tr key={m.id}>
                  <td className="nowrap"><span className="strong">{fmtD(m.date, true)}</span>{m.note && <span className="hist-note muted" title={m.note}>{m.note}</span>}</td>
                  {keys.map(([k]) => {
                    const v = m.values[k], p = prevOf(i, k);
                    const d = v != null && p != null ? v - p : 0;
                    return <td key={k} className="num">{v != null ? <>{num(v)}{p != null && Math.abs(d) > 1e-9 && <span className={'hist-d tone-' + tone(k, d)}>{signed(d)}</span>}</> : <span className="muted">·</span>}</td>;
                  })}
                  <td><button className="icon-btn sm" aria-label={'Usuń pomiar z ' + fmtD(m.date, true)} onClick={() => { if (window.confirm('Usunąć pomiar z ' + fmtD(m.date, true) + '?')) db.measurements.delete(m.id); }}>×</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 15 && <button className="btn ghost" onClick={() => setAll(!all)}>{all ? 'Pokaż mniej' : 'Pokaż wszystkie (' + rows.length + ')'}</button>}
    </div>
  );
}
