import { useState } from 'react';
import type { ExerciseProgress } from '../logic';
import type { AllData } from '../data';
import { CycleActions } from './Cycles';
import {
  activeCycle, weightDir, effortsFor, fmtD, fmtSec, fmtW, recordsOf, isBw, measInScope, num, pluralWorkouts, resolveScope, strengthProgress, type Scope
} from '../logic';
import { nav } from '../router';
import { Empty, Spark } from '../components/ui';
import BodyView from '../components/Body';
import { GoalsView } from '../components/CycleGoals';
import TimeChart from '../components/Chart';

export function parseScope(parts: string[]): Scope {
  if (parts[0] === 'plan' && parts[1]) return { kind: 'plan', id: Number(parts[1]) };
  if (parts[0] === 'cycle' && parts[1]) return { kind: 'cycle', id: Number(parts[1]) };
  return { kind: 'all' };
}
const scopePath = (s: Scope) => (s.kind === 'all' ? 'progress' : 'progress/' + s.kind + '/' + s.id);

export default function Progress({ data, scope, seg: segIn }: { data: AllData; scope: Scope; seg?: string }) {
  const [seg, setSeg] = useState(segIn === 'body' ? 'body' : segIn === 'records' ? 'records' : 'strength');
  const [chartSel, setChartSel] = useState<number | undefined>(undefined);
  const info = resolveScope(scope, data.workouts, data.plans, data.cycles);
  const cycles = [...data.cycles].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const scopeCycleId = scope.kind === 'cycle' ? scope.id : scope.kind === 'plan' ? data.plans.find((p) => p.id === scope.id)?.cycleId : undefined;
  const scopeCycle = data.cycles.find((c) => c.id === scopeCycleId);
  const ac = activeCycle(data.cycles);

  const strength = strengthProgress(data.sets, data.workouts, info);
  const wsIn = data.workouts.filter((w) => info.workoutIds.has(w.id));
  const vol = data.sets.filter((s) => s.done && info.workoutIds.has(s.workoutId)).reduce((a, s) => a + (s.unit === 'time' ? 0 : s.weight * s.reps), 0);
  const meas = measInScope(data.measurements, info);

  const scopeVal = scope.kind === 'all' ? 'progress' : scopePath(scope);
  const withGain = strength.filter((x) => x.gain > 0 || x.timeGain > 0 || (!x.timed && !x.last.weight && x.last.reps > x.first.reps)).length;
  const chartEx = strength.find((x) => x.exerciseId === chartSel) ?? strength[0];

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="h-title">Postępy</h1>
        <select className="input scope-select" aria-label="Zakres postępu" value={scopeVal} onChange={(e) => nav(e.target.value)}>
          <option value="progress">Całość</option>
          {cycles.map((c) => (
            <optgroup key={c.id} label={(c.id === ac?.id ? '● ' : '') + c.name}>
              <option value={scopePath({ kind: 'cycle', id: c.id })}>Cykl: {c.name}</option>
              {data.plans.filter((p) => p.cycleId === c.id).length > 1 && data.plans.filter((p) => p.cycleId === c.id).map((p) => <option key={p.id} value={scopePath({ kind: 'plan', id: p.id })}>{c.name} · {p.name}</option>)}
            </optgroup>
          ))}
        </select>
      </header>

      <div className="seg" role="tablist">
        <button role="tab" aria-selected={seg === 'strength'} className={seg === 'strength' ? 'on' : ''} onClick={() => setSeg('strength')}>Siła</button>
        <button role="tab" aria-selected={seg === 'body'} className={seg === 'body' ? 'on' : ''} onClick={() => setSeg('body')}>Ciało</button>
        <button role="tab" aria-selected={seg === 'records'} className={seg === 'records' ? 'on' : ''} onClick={() => setSeg('records')}>Rekordy</button>
      </div>

      {scopeCycle && seg !== 'body' && (
        <details className="card cycle-details">
          <summary>
            <span className="col grow">
              <span className="strong">{scope.kind === 'plan' ? info.label + ' · ' : ''}{scopeCycle.name}</span>
              <span className="muted small">{fmtD(scopeCycle.startDate, true)} – {scopeCycle.endDate ? fmtD(scopeCycle.endDate, true) : 'trwa'}{scopeCycle.perWeek ? ' · ' + scopeCycle.perWeek + '× w tygodniu' : ''}</span>
            </span>
            <span className="muted small">Cele i edycja</span>
          </summary>
          <div className="col gap cycle-details-body">
            {scopeCycle.note && <span className="small cycle-note">{scopeCycle.note}</span>}
            <GoalsView data={data} cycle={scopeCycle} compact />
            <CycleActions data={data} id={scopeCycle.id} />
          </div>
        </details>
      )}

      {seg === 'records' ? (
        <RecordsList data={data} from={info.from} to={info.to ?? undefined} scoped={scope.kind !== 'all'} />
      ) : seg === 'strength' ? (
        <div className="col gap">
          <div className="card stat-row">
            <span className="col"><span className="strong big">{wsIn.length}</span><span className="muted small">{pluralWorkouts(wsIn.length).replace(/^\d+ /, '')}</span></span>
            <span className="col"><span className="strong big">{vol >= 1000 ? num(Math.round(vol / 100) / 10) + ' t' : num(Math.round(vol)) + ' kg'}</span><span className="muted small">objętość</span></span>
            <span className="col"><span className={'strong big' + (withGain ? ' accent' : '')}>{withGain} z {strength.length}</span><span className="muted small">ćwiczeń z postępem</span></span>
          </div>
          <StrengthChart data={data} strength={strength} sel={chartEx?.exerciseId} onSel={setChartSel} />
          {strength.length > 0 && (
            <div className="col"><h2 className="h-sec">Wszystkie ćwiczenia</h2><span className="muted small">Dotknij ćwiczenia, aby pokazać je na wykresie powyżej.</span></div>
          )}
          <div className="list card">
            {strength.map((x) => {
              const e = data.exMap.get(x.exerciseId);
              const repsMode = !x.timed && x.first.weight === 0 && x.last.weight === 0;
              const repGain = x.last.reps - x.first.reps;
              const up = x.gain > 0 || x.timeGain > 0 || (repsMode && repGain > 0);
              const pct = !x.timed && !repsMode && x.first.weight > 0 ? Math.round((x.gain / x.first.weight) * 100) : null;
              const sub = x.timed ? fmtSec(x.first.reps) + ' → ' + fmtSec(x.last.reps) + (x.last.weight ? ' · +' + num(x.last.weight) + ' kg' : '')
                : repsMode ? x.first.reps + ' → ' + x.last.reps + ' powt. · masa ciała'
                : fmtW(x.first.weight, isBw(e)).replace(' kg', '') + ' → ' + fmtW(x.last.weight, isBw(e)) + (isBw(e) ? '' : ' · 1RM ' + num(Math.round(x.first.e1rm)) + ' → ' + num(Math.round(x.last.e1rm)));
              const on = x.exerciseId === chartEx?.exerciseId;
              return (
                <button key={x.exerciseId} className={'list-row' + (on ? ' row-on' : '')} aria-pressed={on} onClick={() => { setChartSel(x.exerciseId); document.getElementById('strength-chart')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
                  <span className="col grow">
                    <span className="strong clamp">{e?.name}</span>
                    <span className="muted small">{sub}</span>
                  </span>
                  <Spark values={x.sessions.slice(-8).map((s) => (x.timed && !x.last.weight) || repsMode ? s.reps : s.weight)} />
                  <span className={'strong nowrap gain ' + (up ? 'accent' : 'muted')}>{x.timed && !x.gain ? (x.timeGain > 0 ? '+' : '') + x.timeGain + ' s' : repsMode ? (repGain > 0 ? '+' : '') + repGain + ' powt.' : pct != null ? (pct > 0 ? '+' : '') + pct + '%' : (x.gain > 0 ? '+' : '') + num(x.gain) + ' kg'}</span>
                </button>
              );
            })}
            {!strength.length && <Empty>Brak zakończonych treningów w tym zakresie. Postęp pojawi się po pierwszym treningu.</Empty>}
          </div>
          <span className="muted small">{info.label}: {info.from ? 'od ' + fmtD(info.from, true) : 'od początku'}{info.to ? ' do ' + fmtD(info.to, true) : ''}</span>
        </div>
      ) : (
        <BodyView data={data} meas={meas} goal={weightDir(scopeCycle ?? ac, data.measurements)} cycle={scopeCycle ?? ac} />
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
  if (!rows.length) return <Empty>Brak wyników w tym zakresie. Swoje maksy sprzed apki dopiszesz w szczegółach ćwiczenia (Plan → Biblioteka ćwiczeń → ćwiczenie → Rekordy).</Empty>;
  const recent = new Date(Date.now() - 14 * 864e5).toISOString();
  return (
    <div className="rec-grid">
      {rows.map(({ e, r, best }) => {
        const isE = best === r.e1rm;
        const rms = r.rm.filter((x) => x.reps > 1);
        return (
          <button key={e.id} className="card rec-card" onClick={() => nav('exercise/' + e.id)}>
            <span className="row between gap-s">
              <span className="strong clamp2">{e.name}</span>
              {best!.date >= recent && <span className="pr-badge">NOWY</span>}
            </span>
            <span className="row gap-s baseline">
              <span className="rec-big">{r.timed ? fmtSec(best!.reps) : isE ? num(Math.round(best!.e1rm * 2) / 2) : best!.reps}</span>
              <span className="muted small">{r.timed ? 'najdłużej' : isE ? 'kg · szac. 1RM' : 'powt. · najwięcej'}</span>
            </span>
            <span className="muted small">{r.timed ? '' : isE ? 'z ' + fmtW(best!.weight, isBw(e)) + ' × ' + best!.reps + ' · ' : ''}{fmtD(best!.date, true)} · {best!.source === 'manual' ? 'wpisane' : 'trening'}</span>
            {!r.timed && isE && (
              <span className="rm-row">
                {rms.map((x) => <span key={x.reps} className={'rm' + (x.best && x.best.weight > 0 ? '' : ' empty')}><span className="muted">{x.reps}RM</span><span className="strong">{x.best && x.best.weight > 0 ? num(x.best.weight) : '—'}</span></span>)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Wykres siły w czasie dla wybranego ćwiczenia (szacowany 1RM, powtórzenia przy masie ciała albo czas). */
function StrengthChart({ data, strength, sel, onSel }: { data: AllData; strength: ExerciseProgress[]; sel?: number; onSel: (id: number) => void }) {
  if (!strength.length) return null;
  const x = strength.find((s) => s.exerciseId === sel) ?? strength[0];
  const repsMode = !x.timed && x.first.weight === 0 && x.last.weight === 0;
  const kind = x.timed ? 'time' : repsMode ? 'reps' : 'e1rm';
  const pts = x.sessions.map((s) => ({
    d: s.date,
    v: kind === 'time' ? s.reps : kind === 'reps' ? s.reps : Math.round(s.e1rm * 10) / 10,
    tip: kind === 'time' ? fmtSec(s.reps) + (s.weight ? ' z +' + num(s.weight) + ' kg' : '') : kind === 'reps' ? s.reps + ' powt. w serii' : num(Math.round(s.e1rm * 2) / 2) + ' kg (z ' + num(s.weight) + ' × ' + s.reps + ')'
  }));
  const sorted = [...strength].sort((a, b) => (data.exMap.get(a.exerciseId)?.name ?? '').localeCompare(data.exMap.get(b.exerciseId)?.name ?? '', 'pl'));
  return (
    <div className="card pad col gap-s" id="strength-chart">
      <select className="input" aria-label="Ćwiczenie na wykresie" value={x.exerciseId} onChange={(e) => onSel(Number(e.target.value))}>
        {sorted.map((s) => <option key={s.exerciseId} value={s.exerciseId}>{data.exMap.get(s.exerciseId)?.name}</option>)}
      </select>
      <div className="row between gap-s">
        <span className="muted small">{kind === 'time' ? 'Czas serii' : kind === 'reps' ? 'Powtórzenia w serii (masa ciała)' : 'Szacowany 1RM z najlepszej serii'} · {pluralWorkouts(x.sessions.length)}</span>
        <button className="link small nowrap" onClick={() => nav('exercise/' + x.exerciseId)}>Szczegóły ›</button>
      </div>
      <TimeChart key={x.exerciseId} pts={pts} unit={kind === 'time' ? 's' : kind === 'reps' ? 'powt.' : 'kg'} ranges emptyText="Za mało treningów na wykres (potrzeba co najmniej dwóch)." />
    </div>
  );
}
