import { useState } from 'react';
import type { AllData } from '../data';
import { db, type Measurement, type WeightGoal } from '../db';
import { fmtD, measureKeys, num, todayStr, toDate } from '../logic';
import { nav } from '../router';
import { Chip, Empty } from './ui';
import TimeChart from './Chart';
import figUrl from '../assets/sylwetka.webp';

// ---------- kierunek zmian: co jest „dobre” ----------
const LOWER_BETTER = new Set(['waga', 'talia', 'bf', 'biodra']);
const HIGHER_BETTER = new Set(['biceps']);
// cel wagi z cyklu (redukcja/masa/utrzymanie): przy masie wzrost wagi jest dobry, przy utrzymaniu bez koloru
let goal: WeightGoal = 'cut';
export const tone = (k: string, d: number) => (Math.abs(d) < 1e-9 ? 'flat'
  : k === 'waga' && goal !== 'cut' ? (goal === 'bulk' ? (d > 0 ? 'good' : 'bad') : 'flat')
  : LOWER_BETTER.has(k) ? (d < 0 ? 'good' : 'bad') : HIGHER_BETTER.has(k) ? (d > 0 ? 'good' : 'bad') : 'flat');
const arrow = (d: number) => (Math.abs(d) < 1e-9 ? '=' : d > 0 ? '▲' : '▼');
const signed = (d: number) => (d > 0 ? '+' : d < 0 ? '−' : '') + num(Math.abs(Math.round(d * 100) / 100));

const RANGES: [string, string, number][] = [['1m', '1 mies.', 31], ['3m', '3 mies.', 92], ['6m', '6 mies.', 183], ['1y', 'Rok', 366], ['all', 'Wszystko', 0]];
const SHORT: Record<string, string> = { bf: 'BF', waga: 'Waga' };

interface Stat { k: string; label: string; unit: string; pts: { d: string; v: number }[]; cur: number; first: number; firstDate: string; delta: number }

/** Zakładka Ciało: sylwetka z obwodami, kafle z trendem, wykres w czasie i tabela historii. */
export default function BodyView({ data, meas, goal: g }: { data: AllData; meas: Measurement[]; goal: WeightGoal }) {
  goal = g;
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
                  <TimeChart key={sel.k + range} pts={sel.pts} unit={sel.unit} avgDays={sel.pts.length > 20 ? 7 : undefined} />
                  <div className="chart-legend small muted">
                    {sel.pts.length > 20 ? <><span><i className="lg-dot" /> pomiar</span><span><i className="lg-line" /> średnia 7 dni</span></> : <span><i className="lg-line" /> pomiary</span>}
                    <span><i className="lg-dash" /> przerwa w pomiarach</span>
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
  // [klucz, y na sylwetce, x punktu, strona etykiety]; punkty dopasowane do obrazka sylwetki
  const spots: [string, number, number, 'L' | 'R'][] = [['klatka', 113, 180, 'L'], ['biceps', 130, 233, 'R'], ['talia', 165, 181, 'L'], ['biodra', 190, 181, 'R'], ['udo', 259, 161, 'L']];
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
    <svg viewBox="0 0 360 400" className="body-fig" role="img" aria-label="Sylwetka z pomiarami">
      <image href={figUrl} x="84.5" y="10" width="191" height="380" preserveAspectRatio="xMidYMid meet" />
      {spots.filter(([k]) => by[k]).map(([k, y, x, side]) => {
        const lx = side === 'L' ? 88 : 272;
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
