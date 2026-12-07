import { useState } from 'react';
import type { AllData } from '../data';
import type { Cycle, Measurement, WeightGoal } from '../db';
import { agoTxt, daysSince, fmtD, fmtDay, measureGoalStatus, measureKeys, num, todayStr, toDate, weightGoalStatus } from '../logic';
import { nav } from '../router';
import { Chip, Empty, Icon, ICONS } from './ui';
import TimeChart from './Chart';
import figUrl from '../assets/sylwetka.webp';

// ---------- kierunek zmian: co jest „dobre” ----------
const LOWER_BETTER = new Set(['waga', 'talia', 'bf', 'biodra']);
const HIGHER_BETTER = new Set(['biceps']);
/** Kolor zmiany. Cel wagi z cyklu (redukcja/masa/utrzymanie): przy masie wzrost wagi jest dobry, przy utrzymaniu bez koloru. */
export const tone = (k: string, d: number, goal: WeightGoal = 'cut') => (Math.abs(d) < 1e-9 ? 'flat'
  : k === 'waga' && goal !== 'cut' ? (goal === 'bulk' ? (d > 0 ? 'good' : 'bad') : 'flat')
  : LOWER_BETTER.has(k) ? (d < 0 ? 'good' : 'bad') : HIGHER_BETTER.has(k) ? (d > 0 ? 'good' : 'bad') : 'flat');
const arrow = (d: number) => (Math.abs(d) < 1e-9 ? '=' : d > 0 ? '▲' : '▼');
const signed = (d: number) => (d > 0 ? '+' : d < 0 ? '−' : '') + num(Math.abs(Math.round(d * 100) / 100));

const RANGES: [string, string, number][] = [['1m', '1M', 31], ['3m', '3M', 92], ['6m', '6M', 183], ['1y', 'Rok', 366], ['all', 'Całość', 0]];
const SHORT: Record<string, string> = { bf: 'BF', waga: 'Waga' };
const DAY = 864e5;

interface Stat { k: string; label: string; unit: string; pts: { d: string; v: number }[]; cur: number; first: number; firstDate: string; delta: number }

/**
 * Zakładka Ciało: kiedy był ostatni pomiar, karta wagi (średnia, tempo, linia i postęp celu cyklu),
 * sylwetka z obwodami (dotknięcie obwodu pokazuje jego wykres) i historia pomiarów jako lista.
 */
export default function BodyView({ data, meas, goal, cycle }: { data: AllData; meas: Measurement[]; goal: WeightGoal; cycle?: Cycle }) {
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
  const by = Object.fromEntries(stats.map((s) => [s.k, s]));
  const girths = stats.filter((s) => s.k !== 'waga');
  const [metric, setMetric] = useState<string | undefined>(undefined);
  const sel = girths.find((s) => s.k === metric) ?? girths.find((s) => s.pts.length >= 2) ?? girths[0];

  // kiedy ostatnio: cokolwiek i osobno obwody (ze wszystkich pomiarów, nie tylko z zakresu)
  const all = data.measurements;
  const lastAny = all[all.length - 1];
  const lastGirth = [...all].reverse().find((m) => Object.keys(m.values).some((k) => k !== 'waga'));

  const header = (
    <div className="row between gap">
      <span className="col">
        <span className="strong">{lastAny ? 'Ostatni pomiar: ' + fmtDay(lastAny.date).toLowerCase() : 'Nie masz jeszcze pomiarów'}</span>
        <span className="muted small">{lastAny ? agoTxt(daysSince(lastAny.date)) + (lastGirth ? ' · obwody ' + agoTxt(daysSince(lastGirth.date)) : ' · bez obwodów') : 'Zacznij od wagi, obwody dodasz, kiedy chcesz.'}</span>
      </span>
      <button className="btn primary sm nowrap" onClick={() => nav('measure')}>+ Pomiar</button>
    </div>
  );

  if (!meas.length) return <div className="col gap">{header}<Empty>Brak pomiarów w tym zakresie.</Empty></div>;

  const w = by.waga as Stat | undefined;
  const gs = cycle ? weightGoalStatus(cycle, data.measurements) : undefined;

  return (
    <div className="col gap">
      {header}
      <div className="chips even" role="group" aria-label="Okres">
        {RANGES.map(([k, l]) => <Chip key={k} active={range === k} onClick={() => setRange(k)}>{l}</Chip>)}
      </div>
      {!stats.length ? <Empty>Brak pomiarów w tym okresie. Wybierz dłuższy.</Empty> : (
        <div className="body-grid">
          {w && <WeightCard w={w} goal={goal} target={gs?.target} gs={gs} cycle={cycle} />}

          {girths.length > 0 && (
            <div className="card pad col gap-s body-figcard">
              <div className="row between baseline gap-s"><span className="strong">Obwody</span><span className="muted small">zmiana od {fmtD(inRange[0].date, true)}</span></div>
              <BodyFigure by={by} goal={goal} sel={sel?.k} onSel={setMetric} />
            </div>
          )}

          {girths.length > 0 && (
            <div className="card pad col gap-s body-girths">
              <div className="row between baseline gap-s"><span className="strong">Pomiary</span><span className="muted small">dotknij, żeby zobaczyć wykres</span></div>
              <div className="girth-list">
                {girths.map((s) => (
                  <button key={s.k} className={'girth-item' + (s.k === sel?.k ? ' on' : '')} aria-pressed={s.k === sel?.k} onClick={() => setMetric(s.k)}>
                    <span className="col grow">
                      <span className="strong">{SHORT[s.k] ?? s.label}</span>
                      <span className="muted small">{s.pts.length >= 2 ? num(s.first) + ' → ' + num(s.cur) + ' ' + s.unit : fmtD(s.firstDate, true)}</span>
                    </span>
                    <span className="girth-val">{num(s.cur)}<span className="muted small"> {s.unit}</span></span>
                    {s.pts.length >= 2 ? <span className={'pill tone-' + tone(s.k, s.delta, goal)}>{arrow(s.delta)} {signed(s.delta)}</span> : <span className="pill tone-flat">1 pomiar</span>}
                  </button>
                ))}
              </div>
              {sel && sel.pts.length >= 2 && (
                <div className="col gap-s girth-detail">
                  <span className="muted small">{SHORT[sel.k] ?? sel.label} · {sel.pts.length} pomiarów{(() => { const g = cycle?.goals?.body?.find((b) => b.key === sel.k); const st = g && cycle ? measureGoalStatus(cycle, data.measurements, sel.k, g) : undefined; return st?.target != null ? ' · cel cyklu ' + num(st.target) + ' ' + sel.unit : ''; })()}</span>
                  <TimeChart key={sel.k + range} pts={sel.pts} unit={sel.unit} height={180} goal={(() => { const t = cycle?.goals?.body?.find((b) => b.key === sel.k)?.target; return t != null ? { v: t, label: 'cel ' + num(t) + ' ' + sel.unit } : undefined; })()} />
                </div>
              )}
            </div>
          )}

          <History meas={inRange} keys={keys.filter(([k]) => stats.some((s) => s.k === k))} goal={goal} />
        </div>
      )}
    </div>
  );
}

// ---------- waga ----------

/** Karta wagi: obecna wartość, średnia z 7 dni, zmiana i tempo, wykres z linią celu oraz postęp do celu cyklu. */
function WeightCard({ w, goal, target, gs, cycle }: { w: Stat; goal: WeightGoal; target?: number; gs?: ReturnType<typeof weightGoalStatus>; cycle?: Cycle }) {
  const last = w.pts[w.pts.length - 1];
  const t1 = toDate(last.d).getTime();
  const week = w.pts.filter((p) => t1 - toDate(p.d).getTime() < 7 * DAY);
  const avg = week.reduce((a, p) => a + p.v, 0) / week.length;
  const spanDays = (t1 - toDate(w.firstDate).getTime()) / DAY;
  const tempo = w.pts.length >= 2 && spanDays >= 7 ? (w.delta / spanDays) * 7 : null;
  // prognoza: tylko gdy tempo prowadzi w stronę celu i cel jest w rozsądnym czasie
  let eta = '';
  if (tempo != null && target != null && Math.abs(tempo) >= 0.05 && Math.abs(target - avg) > 0.05) {
    const weeks = (target - avg) / tempo;
    if (weeks > 0 && weeks <= 104) { const d = new Date(); d.setDate(d.getDate() + Math.round(weeks * 7)); eta = 'w tym tempie ok. ' + fmtD(d, d.getFullYear() !== new Date().getFullYear()); }
  }
  const left = target != null ? Math.abs(last.v - target) : null;
  return (
    <div className="card pad col gap-s body-weight">
      <div className="row between gap">
        <span className="col">
          <span className="muted small strong">Waga{goal === 'cut' ? ' · redukcja' : goal === 'bulk' ? ' · masa' : ' · utrzymanie'}</span>
          <span className="stat-big">{num(last.v)} <span className="muted unit">kg</span></span>
          <span className="muted small">{week.length > 1 ? 'średnia z 7 dni: ' + num(Math.round(avg * 10) / 10) + ' kg' : fmtD(last.d, true)}</span>
        </span>
        {w.pts.length >= 2 && (
          <span className="col right">
            <span className={'pill tone-' + tone('waga', w.delta, goal)}>{arrow(w.delta)} {signed(w.delta)} kg</span>
            <span className="muted small">od {fmtD(w.firstDate, true)}</span>
            {tempo != null && <span className="small strong">{signed(Math.round(tempo * 100) / 100)} kg / tydzień</span>}
          </span>
        )}
      </div>
      {w.pts.length >= 2 ? (
        <>
          <TimeChart key={w.firstDate + w.pts.length} pts={w.pts} unit="kg" avgDays={w.pts.length >= 8 ? 7 : undefined} goal={target != null ? { v: target, label: 'cel ' + num(target) + ' kg' } : undefined} />
          <div className="chart-legend small muted">
            {w.pts.length >= 8 ? <><span><i className="lg-dot" /> pomiar</span><span><i className="lg-line" /> średnia 7 dni</span></> : <span><i className="lg-line" /> pomiary</span>}
            {target != null && <span><i className="lg-dash" /> cel</span>}
            <span>min {num(Math.min(...w.pts.map((p) => p.v)))} · max {num(Math.max(...w.pts.map((p) => p.v)))} kg</span>
          </div>
        </>
      ) : <p className="note">Wykres pojawi się po drugim pomiarze.</p>}
      {target != null && left != null ? (
        <div className="col gap-s goal-block">
          <div className="row between small"><span className="strong">{left < 0.05 || gs?.pct === 1 ? 'Cel osiągnięty' : 'Do celu zostało ' + num(Math.round(left * 10) / 10) + ' kg'}</span>{gs?.pct != null && <span className="accent strong">{Math.round(gs.pct * 100)}%</span>}</div>
          {gs?.pct != null && <span className="goal-bar"><i style={{ width: Math.round(gs.pct * 100) + '%' }} /></span>}
          <span className="muted small">{[gs?.start ? 'start ' + num(gs.start.v) + ' kg' : '', 'cel ' + num(target) + ' kg', eta].filter(Boolean).join(' · ')}</span>
        </div>
      ) : cycle && !cycle.endDate ? (
        <button className="link small goal-add" onClick={() => nav('cycles/edit/' + cycle.id)}>+ Ustaw wagę docelową w cyklu</button>
      ) : null}
    </div>
  );
}

// ---------- sylwetka z obwodami ----------

// [klucz, y na sylwetce, x punktu, strona etykiety]; punkty dopasowane do obrazka sylwetki
const SPOTS: [string, number, number, 'L' | 'R'][] = [['klatka', 113, 180, 'L'], ['biceps', 130, 233, 'R'], ['talia', 165, 181, 'L'], ['biodra', 190, 181, 'R'], ['udo', 259, 161, 'L']];
const SPOT_LBL: Record<string, string> = { klatka: 'Klatka', biceps: 'Biceps', talia: 'Talia', biodra: 'Biodra', udo: 'Udo' };

/** Sylwetka: punkty pomiaru na ciele i etykiety z wartością i zmianą. Etykieta jest przyciskiem: wybiera obwód do wykresu, a brakujący prowadzi do pomiaru. */
function BodyFigure({ by, goal, sel, onSel }: { by: Record<string, Stat>; goal: WeightGoal; sel?: string; onSel: (k: string) => void }) {
  const lbl = (k: string, y: number, side: 'L' | 'R') => {
    const s = by[k];
    const x = side === 'L' ? 8 : 352;
    const anchor = side === 'L' ? 'start' : 'end';
    const t = s ? tone(k, s.delta, goal) : 'flat';
    const act = () => (s ? onSel(k) : nav('measure'));
    return (
      <g key={'l' + k} className="fig-lbl" role="button" tabIndex={0} aria-pressed={s ? sel === k : undefined}
        aria-label={s ? s.label + ': ' + num(s.cur) + ' ' + s.unit + ', pokaż wykres' : SPOT_LBL[k] + ': brak pomiaru, dodaj'}
        onClick={act} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } }}>
        <rect x={side === 'L' ? 1 : 277} y={y - 29} width={82} height={54} rx={10} className={'fig-hit' + (sel === k && s ? ' on' : '')} />
        <text x={x} y={y - 14} textAnchor={anchor} className="fig-name">{s?.label ?? SPOT_LBL[k]}</text>
        <text x={x} y={y + 4} textAnchor={anchor} className={s ? 'fig-val' : 'fig-name'}>{s ? num(s.cur) + ' ' + s.unit : 'brak'}</text>
        {s ? s.pts.length >= 2 && <text x={x} y={y + 20} textAnchor={anchor} className={'fig-delta tone-' + t}>{arrow(s.delta)} {signed(s.delta)}</text>
          : <text x={x} y={y + 20} textAnchor={anchor} className="fig-delta tone-good">+ dodaj</text>}
      </g>
    );
  };
  return (
    <svg viewBox="0 0 360 400" className="body-fig" role="group" aria-label="Sylwetka z pomiarami">
      <image href={figUrl} x="84.5" y="10" width="191" height="380" preserveAspectRatio="xMidYMid meet" />
      {SPOTS.map(([k, y, x, side]) => {
        const lx = side === 'L' ? 88 : 272;
        return (
          <g key={k}>
            <line x1={x} y1={y} x2={lx} y2={y} className="fig-lead" />
            <circle cx={x} cy={y} r={sel === k ? 5.5 : 4.5} className={'fig-dot tone-' + (by[k] ? (sel === k ? 'good' : tone(k, by[k].delta, goal)) : 'flat')} />
          </g>
        );
      })}
      {SPOTS.map(([k, y, , side]) => lbl(k, y, side))}
    </svg>
  );
}

// ---------- historia ----------

/** Historia pomiarów jako lista: waga ze zmianą, pod spodem obwody i notatka. Dotknięcie otwiera pomiar do poprawienia. */
function History({ meas, keys, goal }: { meas: Measurement[]; keys: [string, string, string][]; goal: WeightGoal }) {
  const [all, setAll] = useState(false);
  const rows = meas.slice().reverse();
  const shown = all ? rows : rows.slice(0, 6);
  const prevOf = (i: number, k: string) => { for (let j = i + 1; j < rows.length; j++) if (rows[j].values[k] != null) return rows[j].values[k]; return null; };
  return (
    <div className="col gap-s body-hist">
      <div className="row between baseline"><h3 className="h-sec">Historia pomiarów</h3><span className="muted small">{rows.length} w tym okresie</span></div>
      <div className="list card">
        {shown.map((m) => {
          const i = rows.indexOf(m);
          const w = m.values.waga, pw = prevOf(i, 'waga');
          const dw = w != null && pw != null ? w - pw : 0;
          const rest = keys.filter(([k]) => k !== 'waga' && m.values[k] != null).map(([k, l, u]) => {
            const p = prevOf(i, k), d = p != null ? m.values[k] - p : 0;
            return { k, txt: (SHORT[k] ?? l).toLowerCase() + ' ' + num(m.values[k]) + (u === '%' ? '%' : ''), d };
          });
          return (
            <button className="list-row" key={m.id} onClick={() => nav('measure/' + m.id)} aria-label={'Pomiar z ' + fmtD(m.date, true) + ', popraw lub usuń'}>
              <span className="hist-date"><span className="strong">{fmtD(m.date)}</span><span className="muted tiny">{toDate(m.date).getFullYear()}</span></span>
              <span className="col grow">
                {w != null ? <span><b>{num(w)} kg</b>{Math.abs(dw) > 1e-9 && <span className={'small strong tone-' + tone('waga', dw, goal)}> {signed(dw)}</span>}</span> : <span className="muted">bez wagi</span>}
                {rest.length > 0 && <span className="muted small">{rest.map((r, n) => <span key={r.k}>{n ? ' · ' : ''}{r.txt}{Math.abs(r.d) > 1e-9 && <span className={'strong tone-' + tone(r.k, r.d, goal)}> ({signed(r.d)})</span>}</span>)}</span>}
                {m.note && <span className="muted small clamp">„{m.note}”</span>}
                {w != null && !rest.length && !m.note && <span className="muted small">tylko waga</span>}
              </span>
              <span className="muted"><Icon d={ICONS.chevron} size={16} /></span>
            </button>
          );
        })}
      </div>
      {rows.length > 6 && <button className="btn ghost" onClick={() => setAll(!all)}>{all ? 'Pokaż mniej' : 'Pokaż wszystkie (' + rows.length + ')'}</button>}
      <span className="muted small">Dotknij pomiaru, żeby go poprawić albo usunąć. Import z CSV i cofanie importów są w zakładce Więcej.</span>
    </div>
  );
}
