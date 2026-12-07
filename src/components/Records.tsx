import { useState } from 'react';
import type { AllData } from '../data';
import { db, type PR, type SetUnit } from '../db';
import { effortsFor, epley, fmtD, fmtEffort, fmtSec, fmtW, isBw, num, oneRepBest, parseNum, recordsOf, seriesBest, todayStr, type Effort } from '../logic';
import { Chip } from './ui';
import TimeChart, { type ChartPoint } from './Chart';

const src = (e: Effort) => (e.source === 'manual' ? 'wpisane' : 'trening');

/** Rekordy ćwiczenia: realny rekord ×1 i w serii, a pod nimi szacunki (1RM, nRM); ręczne wyniki historyczne i wykres siły w czasie. */
export default function Records({ data, exerciseId }: { data: AllData; exerciseId: number }) {
  const e = data.exMap.get(exerciseId);
  const bw = isBw(e);
  const efforts = effortsFor(exerciseId, data.sets, data.wMap, data.prs);
  const r = recordsOf(efforts);
  const one = oneRepBest(efforts), ser = seriesBest(efforts);
  const manual = data.prs.filter((p) => p.exerciseId === exerciseId).sort((a, b) => b.date.localeCompare(a.date));
  const [adding, setAdding] = useState(false);
  const timedDefault = e?.timed || r.timed || data.planItems.some((p) => p.exerciseId === exerciseId && p.unit === 'time');

  // siła w czasie: najlepszy szacowany 1RM dnia (albo czas)
  const byDay = new Map<string, { v: number; e: Effort }>();
  efforts.forEach((x) => {
    const d = x.date.slice(0, 10);
    const v = timedDefault ? (x.timed ? x.reps : 0) : x.e1rm;
    if (v > (byDay.get(d)?.v ?? 0)) byDay.set(d, { v, e: x });
  });
  const chart: ChartPoint[] = [...byDay.entries()].sort().map(([d, { v, e: x }]) => ({
    d, v: Math.round(v * 10) / 10, hollow: x.source === 'manual',
    tip: timedDefault ? fmtSec(x.reps) + (x.weight ? ' z +' + num(x.weight) + ' kg' : '') : num(Math.round(v * 2) / 2) + ' kg (z ' + num(x.weight) + ' × ' + x.reps + ')' + (x.source === 'manual' ? ', wpisane' : '')
  }));

  return (
    <div className="col gap-s">
      <div className="row between">
        <h3 className="h-sec">Rekordy</h3>
        <button className="link small" onClick={() => setAdding(!adding)}>{adding ? 'Anuluj' : '+ Dodaj wynik historyczny'}</button>
      </div>
      {adding && <PRForm exerciseId={exerciseId} timed={timedDefault} bw={bw} onDone={() => setAdding(false)} />}
      {efforts.length ? (
        <div className="stat-grid">
          {!timedDefault && (
            <div className="stat hi-soft"><span className="muted small">Rekord ×1 (faktycznie podniesione)</span><span className="strong">{one ? fmtW(one.weight, bw) : 'brak próby'}</span><span className="muted small">{one ? fmtD(one.date, true) + ' · ' + src(one) : 'Wpisz wynik albo zrób serię na 1 powtórzenie.'}</span></div>
          )}
          {!timedDefault && ser && (
            <div className="stat hi-soft"><span className="muted small">Rekord w serii</span><span className="strong">{fmtEffort(ser, bw)}</span><span className="muted small">{fmtD(ser.date, true)} · {src(ser)}</span></div>
          )}
          {r.maxTime && (
            <div className="stat hi-soft"><span className="muted small">Najdłuższy czas</span><span className="strong">{fmtSec(r.maxTime.reps)}{r.maxTime.weight ? ' z +' + num(r.maxTime.weight) + ' kg' : ''}</span><span className="muted small">{fmtD(r.maxTime.date, true)} · {src(r.maxTime)}</span></div>
          )}
          {r.e1rm && r.e1rm.weight > 0 && (
            <div className="stat"><span className="muted small">Szacowany 1RM (przybliżenie)</span><span className="strong">{num(Math.round(r.e1rm.e1rm * 2) / 2)} kg</span><span className="muted small">z {fmtW(r.e1rm.weight, bw)} × {r.e1rm.reps} · {fmtD(r.e1rm.date, true)}</span></div>
          )}
          {r.rm.filter((x) => x.reps > 1 && x.best && x.best.weight > 0).map((x) => (
            <div className="stat" key={x.reps}><span className="muted small">Najcięższe na {x.reps}+ powt.</span><span className="strong">{fmtW(x.best!.weight, bw)}</span><span className="muted small">{x.best!.reps} powt. · {fmtD(x.best!.date, true)} · {src(x.best!)}</span></div>
          ))}
          {r.maxReps && (bw || !r.e1rm?.weight) && (
            <div className="stat"><span className="muted small">Najwięcej powtórzeń</span><span className="strong">{r.maxReps.reps} powt.</span><span className="muted small">{fmtW(r.maxReps.weight, bw)} · {fmtD(r.maxReps.date, true)}</span></div>
          )}
        </div>
      ) : <p className="note">Brak wyników. Dopisz swoje maksy sprzed korzystania z apki albo zrób pierwszy trening.</p>}
      {chart.length >= 2 && (
        <div className="card pad col gap-s">
          <span className="strong">{timedDefault ? 'Najdłuższy czas w czasie' : 'Szacowany 1RM w czasie'}</span>
          <span className="muted small">{timedDefault ? 'Najlepszy czas każdego dnia.' : 'Najlepszy szacowany 1RM każdego dnia (wzór Epleya).'} Puste kółka to wyniki wpisane ręcznie.</span>
          <TimeChart pts={chart} unit={timedDefault ? 's' : 'kg'} fmt={timedDefault ? (v) => String(Math.round(v)) : undefined} ranges />
        </div>
      )}
      {manual.length > 0 && (
        <div className="list card">
          {manual.map((p) => (
            <div className="list-row" key={p.id}>
              <span className="col grow">
                <span className="strong">{p.unit === 'time' ? fmtSec(p.reps) + (p.weight ? ' z +' + num(p.weight) + ' kg' : '') : fmtW(p.weight, bw) + ' × ' + p.reps}</span>
                <span className="muted small">{fmtD(p.date, true)} · wpisane ręcznie{p.unit !== 'time' && p.weight ? ' · 1RM ≈ ' + num(Math.round(epley(p.weight, p.reps) * 2) / 2) + ' kg' : ''}{p.note ? ' · ' + p.note : ''}</span>
              </span>
              <button className="icon-btn sm" aria-label="Usuń wynik" onClick={() => { if (window.confirm('Usunąć ten wynik?')) db.prs.delete(p.id); }}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PRForm({ exerciseId, timed: t0, bw, onDone }: { exerciseId: number; timed: boolean; bw: boolean; onDone: () => void }) {
  const [unit, setUnit] = useState<SetUnit>(t0 ? 'time' : 'reps');
  const [kind, setKind] = useState<number | 'other'>(1);
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState('');
  const timed = unit === 'time';
  const n = timed ? parseInt(reps, 10) : kind === 'other' ? parseInt(reps, 10) : kind;
  const w = parseNum(weight);
  const ok = Number.isFinite(n) && n > 0 && (timed || bw ? true : Number.isFinite(w) && w > 0);
  const save = async () => {
    if (!ok) return;
    await db.prs.add({ exerciseId, date, weight: Number.isFinite(w) ? w : 0, reps: n, unit: timed ? 'time' : undefined, note: note.trim() || undefined } as PR);
    onDone();
  };
  return (
    <div className="card pad col gap">
      <div className="chips wrap">
        <Chip active={!timed} onClick={() => setUnit('reps')}>Ciężar × powtórzenia</Chip>
        <Chip active={timed} onClick={() => setUnit('time')}>Czas</Chip>
      </div>
      {!timed && (
        <div className="field">
          <span className="label">Jaki wynik</span>
          <div className="chips wrap">
            {[1, 3, 5, 8, 10].map((k) => <Chip key={k} active={kind === k} onClick={() => setKind(k)}>{k === 1 ? '×1 (rekord)' : 'na ' + k + ' powt.'}</Chip>)}
            <Chip active={kind === 'other'} onClick={() => setKind('other')}>Inna liczba powt.</Chip>
          </div>
        </div>
      )}
      <div className="two">
        <label className="field"><span className="label">{timed || bw ? 'Dodatkowy ciężar (kg)' : 'Ciężar (kg)'}</span><input className="input" inputMode="decimal" value={weight} placeholder="0" onChange={(e) => setWeight(e.target.value)} /></label>
        {(timed || kind === 'other') && (
          <label className="field"><span className="label">{timed ? 'Czas (s)' : 'Powtórzenia'}</span><input className="input" inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value.replace(/\D/g, ''))} /></label>
        )}
      </div>
      <label className="field"><span className="label">Data</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="field"><span className="label">Notatka (opcjonalnie)</span><input className="input" value={note} placeholder="np. zawody, pas, inna siłownia" onChange={(e) => setNote(e.target.value)} /></label>
      <button className="btn primary" disabled={!ok} onClick={save}>Zapisz wynik</button>
    </div>
  );
}
