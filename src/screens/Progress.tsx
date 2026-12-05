import { useState } from 'react';
import type { AllData } from '../data';
import { db } from '../db';
import { CycleActions } from './Cycles';
import {
  activeCycle, effortsFor, fmtD, fmtSec, fmtW, recordsOf, isBw, measInScope, measureKeys, num, pluralWorkouts, resolveScope, strengthProgress, type Scope
} from '../logic';
import { nav } from '../router';
import { Chip, Empty, LineChart, Spark } from '../components/ui';

export function parseScope(parts: string[]): Scope {
  if (parts[0] === 'plan' && parts[1]) return { kind: 'plan', id: Number(parts[1]) };
  if (parts[0] === 'cycle' && parts[1]) return { kind: 'cycle', id: Number(parts[1]) };
  return { kind: 'all' };
}
const scopePath = (s: Scope) => (s.kind === 'all' ? 'progress' : 'progress/' + s.kind + '/' + s.id);

export default function Progress({ data, scope, seg: segIn }: { data: AllData; scope: Scope; seg?: string }) {
  const [seg, setSeg] = useState(segIn === 'body' ? 'body' : segIn === 'records' ? 'records' : 'strength');
  const info = resolveScope(scope, data.workouts, data.plans, data.cycles);
  const cycles = [...data.cycles].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const scopeCycleId = scope.kind === 'cycle' ? scope.id : scope.kind === 'plan' ? data.plans.find((p) => p.id === scope.id)?.cycleId : undefined;
  const scopeCycle = data.cycles.find((c) => c.id === scopeCycleId);
  const cyclePlans = scopeCycle ? data.plans.filter((p) => p.cycleId === scopeCycle.id) : [];
  const ac = activeCycle(data.cycles);
  const sameScope = (s: Scope) => s.kind === scope.kind && (s.kind === 'all' || (s as { id: number }).id === (scope as { id: number }).id);

  const strength = strengthProgress(data.sets, data.workouts, info);
  const wsIn = data.workouts.filter((w) => info.workoutIds.has(w.id));
  const vol = data.sets.filter((s) => s.done && info.workoutIds.has(s.workoutId)).reduce((a, s) => a + (s.unit === 'time' ? 0 : s.weight * s.reps), 0);
  const meas = measInScope(data.measurements, info);
  const keys = measureKeys(data.measurements);

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="h-title">Postępy</h1>
        <button className="btn ghost sm" onClick={() => nav('export')}>Eksport / AI</button>
      </header>

      <div className="field">
        <div className="row between"><span className="label">Zakres postępu</span><button className="link small" onClick={() => nav('cycles/new')}>+ Nowy cykl</button></div>
        <div className="chips scroll-x">
          <Chip active={scope.kind === 'all'} onClick={() => nav('progress')}>Całość</Chip>
          {cycles.map((c) => (
            <Chip key={'c' + c.id} active={c.id === scopeCycleId} onClick={() => nav(scopePath({ kind: 'cycle', id: c.id }))}>
              {c.id === ac?.id ? '● ' : ''}Cykl: {c.name}
            </Chip>
          ))}
        </div>
      </div>

      {scopeCycle && (
        <div className="card pad col gap">
          <div className="row between wrap gap">
            <span className="col">
              <span className="strong">Cykl: {scopeCycle.name}</span>
              <span className="muted small">{fmtD(scopeCycle.startDate, true)} – {scopeCycle.endDate ? fmtD(scopeCycle.endDate, true) : 'trwa'}{scopeCycle.perWeek ? ' · ' + scopeCycle.perWeek + '× w tygodniu' : ''}</span>
            </span>
            <CycleActions data={data} id={scopeCycle.id} />
          </div>
          {cyclePlans.length > 1 && (
            <div className="chips wrap">
              <Chip active={scope.kind === 'cycle'} onClick={() => nav(scopePath({ kind: 'cycle', id: scopeCycle.id }))}>Cały cykl</Chip>
              {cyclePlans.map((p) => <Chip key={p.id} active={sameScope({ kind: 'plan', id: p.id })} onClick={() => nav(scopePath({ kind: 'plan', id: p.id }))}>{p.name}</Chip>)}
            </div>
          )}
        </div>
      )}

      <div className="stat-grid wide4">
        <div className="stat"><span className="muted small">{info.label}</span><span className="strong">{info.from ? 'od ' + fmtD(info.from, true) : 'od początku'}</span><span className="muted small">{info.to ? 'do ' + fmtD(info.to, true) : 'trwa'}</span></div>
        <div className="stat"><span className="muted small">Treningi</span><span className="strong">{wsIn.length}</span></div>
        <div className="stat"><span className="muted small">Objętość</span><span className="strong">{vol >= 1000 ? num(Math.round(vol / 100) / 10) + ' t' : num(Math.round(vol)) + ' kg'}</span></div>
        <div className="stat"><span className="muted small">Ćwiczenia z postępem</span><span className="strong">{strength.filter((x) => x.gain > 0 || x.timeGain > 0).length}/{strength.length}</span></div>
      </div>

      <div className="seg" role="tablist">
        <button role="tab" aria-selected={seg === 'strength'} className={seg === 'strength' ? 'on' : ''} onClick={() => setSeg('strength')}>Siła</button>
        <button role="tab" aria-selected={seg === 'records'} className={seg === 'records' ? 'on' : ''} onClick={() => setSeg('records')}>Rekordy</button>
        <button role="tab" aria-selected={seg === 'body'} className={seg === 'body' ? 'on' : ''} onClick={() => setSeg('body')}>Ciało</button>
      </div>

      {seg === 'records' ? (
        <RecordsList data={data} from={info.from} to={info.to ?? undefined} scoped={scope.kind !== 'all'} />
      ) : seg === 'strength' ? (
        <div className="list card">
          {strength.map((x) => {
            const e = data.exMap.get(x.exerciseId);
            return (
              <button key={x.exerciseId} className="list-row" onClick={() => nav('exercise/' + x.exerciseId)}>
                <span className="col grow">
                  <span className="strong">{e?.name}</span>
                  <span className="muted small">{pluralWorkouts(x.sessions.length)} · {x.timed ? fmtSec(x.first.reps) + ' → ' + fmtSec(x.last.reps) + (x.last.weight ? ' · +' + num(x.last.weight) + ' kg' : '') : fmtW(x.first.weight, isBw(e)) + ' → ' + fmtW(x.last.weight, isBw(e)) + ' · e1RM ' + num(Math.round(x.last.e1rm)) + ' kg'}</span>
                </span>
                <Spark values={x.sessions.slice(-10).map((s) => (x.timed && !x.last.weight ? s.reps : s.weight))} />
                <span className="col right">
                  <span className="strong">{x.timed ? fmtSec(x.last.reps) : fmtW(x.last.weight, isBw(e))}</span>
                  <span className={'small strong ' + (x.gain > 0 || x.timeGain > 0 ? 'accent' : 'muted')}>{x.timed && !x.gain ? (x.timeGain > 0 ? '+' : '') + x.timeGain + ' s' : (x.gain > 0 ? '+' : '') + num(x.gain) + ' kg'}</span>
                </span>
              </button>
            );
          })}
          {!strength.length && <Empty>Brak zakończonych treningów w tym zakresie. Postęp pojawi się po pierwszym treningu.</Empty>}
        </div>
      ) : (
        <div className="col gap">
          <div className="row gap">
            <button className="btn dashed grow" onClick={() => nav('measure')}>+ Dodaj pomiar</button>
            <button className="btn ghost" onClick={() => nav('import')}>Import i usuwanie</button>
          </div>
          {meas.length ? (
            <>
              <div className="stat-grid">
                {keys.map(([k, l, u]) => {
                  const vals = meas.filter((m) => m.values[k] != null);
                  if (!vals.length) return null;
                  const a = vals[vals.length - 1].values[k], f = vals[0].values[k];
                  const d = a - f;
                  return (
                    <div className="stat" key={k}>
                      <span className="muted small">{l}</span>
                      <span className="strong">{num(a)} {u}</span>
                      <span className="muted small">{vals.length < 2 ? 'brak porównania' : d === 0 ? 'bez zmian' : (d > 0 ? '▲ ' : '▼ ') + num(Math.abs(d)) + ' ' + u + ' w zakresie'}</span>
                    </div>
                  );
                })}
              </div>
              {meas.filter((m) => m.values.waga != null).length >= 2 && (
                <div className="card pad col gap-s">
                  <span className="strong">Waga ciała</span>
                  <LineChart unit="kg" points={meas.filter((m) => m.values.waga != null).map((m) => ({ d: m.date, v: m.values.waga }))} />
                </div>
              )}
              <h3 className="h-sec">Historia pomiarów</h3>
              <div className="list card">
                {meas.slice().reverse().map((m) => (
                  <div className="list-row" key={m.id}>
                    <span className="col grow">
                      <span className="strong">{fmtD(m.date, true)}</span>
                      <span className="muted small">{keys.filter(([k]) => m.values[k] != null).map(([k, l, u]) => l + ' ' + num(m.values[k]) + ' ' + u).join(' · ')}</span>
                      {m.note && <span className="muted small">{m.note}</span>}
                    </span>
                    <button className="icon-btn sm" aria-label="Usuń pomiar" onClick={() => { if (window.confirm('Usunąć pomiar?')) db.measurements.delete(m.id); }}>×</button>
                  </div>
                ))}
              </div>
            </>
          ) : <Empty>Brak pomiarów w tym zakresie.</Empty>}
        </div>
      )}
    </div>
  );
}

/** Rekordy wszystkich ćwiczeń (w zakresie: pobite w tym cyklu/planie). */
function RecordsList({ data, from, to, scoped }: { data: AllData; from?: string; to?: string; scoped: boolean }) {
  const rows = data.exercises.map((e) => {
    const all = effortsFor(e.id, data.sets, data.wMap, data.prs);
    const inRange = all.filter((x) => (!from || x.date.slice(0, 10) >= from) && (!to || x.date.slice(0, 10) <= to));
    const r = recordsOf(scoped ? inRange : all);
    const best = r.timed ? r.maxTime : r.e1rm && r.e1rm.weight > 0 ? r.e1rm : r.maxReps;
    return { e, r, best, n: inRange.length };
  }).filter((x) => x.best && x.n > 0).sort((a, b) => b.best!.date.localeCompare(a.best!.date));
  if (!rows.length) return <Empty>Brak wyników w tym zakresie. Swoje maksy sprzed apki dopiszesz w szczegółach ćwiczenia (Ćwiczenia → ćwiczenie → Rekordy).</Empty>;
  const recent = new Date(Date.now() - 14 * 864e5).toISOString();
  return (
    <div className="list card">
      {rows.map(({ e, r, best }) => (
        <button key={e.id} className="list-row" onClick={() => nav('exercise/' + e.id)}>
          <span className="col grow">
            <span className="strong">{e.name}{best!.date >= recent && <span className="pr-badge">NOWY</span>}</span>
            <span className="muted small">
              {r.timed ? 'najdłużej' : best === r.e1rm ? 'z ' + fmtW(best!.weight, isBw(e)) + ' × ' + best!.reps : 'najwięcej powtórzeń'} · {fmtD(best!.date, true)} · {best!.source === 'manual' ? 'wpisane' : 'trening'}
              {!r.timed && r.rm.filter((x) => x.best && x.best.weight > 0 && x.reps !== 1).slice(0, 2).map((x) => ' · ' + x.reps + 'RM ' + num(x.best!.weight) + ' kg').join('')}
            </span>
          </span>
          <span className="col right">
            <span className="strong">{r.timed ? fmtSec(best!.reps) : best === r.e1rm ? num(Math.round(best!.e1rm * 2) / 2) + ' kg' : best!.reps + ' powt.'}</span>
            <span className="muted small">{r.timed ? 'czas' : best === r.e1rm ? 'szac. 1RM' : ''}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
