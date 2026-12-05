import { useState } from 'react';
import { startCycle } from '../actions';
import type { AllData } from '../data';
import { db } from '../db';
import {
  activeCycle, fmtD, fmtW, isBw, measInScope, measureKeys, num, pluralWorkouts, resolveScope, strengthProgress, todayStr, type Scope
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
  const [seg, setSeg] = useState(segIn === 'body' ? 'body' : 'strength');
  const [newCyc, setNewCyc] = useState(false);
  const info = resolveScope(scope, data.workouts, data.plans, data.cycles);
  const cycles = [...data.cycles].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const usedPlans = data.plans.filter((p) => data.workouts.some((w) => w.planId === p.id && w.endedAt));
  const ac = activeCycle(data.cycles);
  const sameScope = (s: Scope) => s.kind === scope.kind && (s.kind === 'all' || (s as { id: number }).id === (scope as { id: number }).id);

  const strength = strengthProgress(data.sets, data.workouts, info);
  const wsIn = data.workouts.filter((w) => info.workoutIds.has(w.id));
  const vol = data.sets.filter((s) => s.done && info.workoutIds.has(s.workoutId)).reduce((a, s) => a + s.weight * s.reps, 0);
  const meas = measInScope(data.measurements, info);
  const keys = measureKeys(data.measurements);

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="h-title">Postępy</h1>
        <button className="btn ghost sm" onClick={() => nav('export')}>Eksport / AI</button>
      </header>

      <div className="field">
        <div className="row between"><span className="label">Zakres postępu</span><button className="link small" onClick={() => setNewCyc(true)}>+ Nowy cykl</button></div>
        <div className="chips scroll-x">
          <Chip active={scope.kind === 'all'} onClick={() => nav('progress')}>Całość</Chip>
          {cycles.map((c) => (
            <Chip key={'c' + c.id} active={sameScope({ kind: 'cycle', id: c.id })} onClick={() => nav(scopePath({ kind: 'cycle', id: c.id }))}>
              {c.id === ac?.id ? '● ' : ''}Cykl: {c.name}
            </Chip>
          ))}
          {usedPlans.map((p) => (
            <Chip key={'p' + p.id} active={sameScope({ kind: 'plan', id: p.id })} onClick={() => nav(scopePath({ kind: 'plan', id: p.id }))}>Plan: {p.name}</Chip>
          ))}
        </div>
      </div>

      {newCyc && <NewCycle data={data} onClose={() => setNewCyc(false)} />}

      {scope.kind === 'cycle' && <CycleBar data={data} id={scope.id} />}

      <div className="stat-grid wide4">
        <div className="stat"><span className="muted small">{info.label}</span><span className="strong">{info.from ? 'od ' + fmtD(info.from, true) : 'od początku'}</span><span className="muted small">{info.to ? 'do ' + fmtD(info.to, true) : 'trwa'}</span></div>
        <div className="stat"><span className="muted small">Treningi</span><span className="strong">{wsIn.length}</span></div>
        <div className="stat"><span className="muted small">Objętość</span><span className="strong">{vol >= 1000 ? num(Math.round(vol / 100) / 10) + ' t' : num(Math.round(vol)) + ' kg'}</span></div>
        <div className="stat"><span className="muted small">Ćwiczenia z postępem</span><span className="strong">{strength.filter((x) => x.gain > 0).length}/{strength.length}</span></div>
      </div>

      <div className="seg" role="tablist">
        <button role="tab" aria-selected={seg === 'strength'} className={seg === 'strength' ? 'on' : ''} onClick={() => setSeg('strength')}>Siła</button>
        <button role="tab" aria-selected={seg === 'body'} className={seg === 'body' ? 'on' : ''} onClick={() => setSeg('body')}>Ciało</button>
      </div>

      {seg === 'strength' ? (
        <div className="list card">
          {strength.map((x) => {
            const e = data.exMap.get(x.exerciseId);
            return (
              <button key={x.exerciseId} className="list-row" onClick={() => nav('exercise/' + x.exerciseId)}>
                <span className="col grow">
                  <span className="strong">{e?.name}</span>
                  <span className="muted small">{pluralWorkouts(x.sessions.length)} · {fmtW(x.first.weight, isBw(e))} → {fmtW(x.last.weight, isBw(e))} · e1RM {num(Math.round(x.last.e1rm))} kg</span>
                </span>
                <Spark values={x.sessions.slice(-10).map((s) => s.weight)} />
                <span className="col right">
                  <span className="strong">{fmtW(x.last.weight, isBw(e))}</span>
                  <span className={'small strong ' + (x.gain > 0 ? 'accent' : 'muted')}>{x.gain > 0 ? '+' : ''}{num(x.gain)} kg</span>
                </span>
              </button>
            );
          })}
          {!strength.length && <Empty>Brak zakończonych treningów w tym zakresie. Postęp pojawi się po pierwszym treningu.</Empty>}
        </div>
      ) : (
        <div className="col gap">
          <button className="btn dashed block" onClick={() => nav('measure')}>+ Dodaj pomiar</button>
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

function CycleBar({ data, id }: { data: AllData; id: number }) {
  const c = data.cycles.find((x) => x.id === id);
  if (!c) return null;
  const plan = c.planId ? data.plans.find((p) => p.id === c.planId) : null;
  return (
    <div className="card pad row between wrap gap">
      <span className="col">
        <span className="strong">Cykl: {c.name}</span>
        <span className="muted small">{plan ? 'Plan ' + plan.name + ' · ' : 'Wszystkie plany · '}{fmtD(c.startDate, true)} – {c.endDate ? fmtD(c.endDate, true) : 'trwa'}</span>
      </span>
      <span className="row gap">
        {!c.endDate && <button className="btn sm" onClick={() => db.cycles.update(c.id, { endDate: todayStr() })}>Zakończ cykl</button>}
        <button className="btn ghost sm" onClick={async () => { if (window.confirm('Usunąć ten cykl? Treningi zostają, znika tylko osobny widok postępu.')) { await db.workouts.where('cycleId').equals(c.id).modify({ cycleId: null }); await db.cycles.delete(c.id); nav('progress'); } }}>Usuń</button>
      </span>
    </div>
  );
}

function NewCycle({ data, onClose }: { data: AllData; onClose: () => void }) {
  const [name, setName] = useState('Cykl ' + (data.cycles.length + 1));
  const [planId, setPlanId] = useState<number | null>(null);
  const [start, setStart] = useState(todayStr());
  return (
    <div className="card pad col gap">
      <span className="strong">Nowy cykl treningowy</span>
      <p className="muted small">Od daty startu postęp liczy się osobno, od zera. Postęp całościowy zostaje bez zmian. Trwający cykl tego samego planu zakończy się dzień wcześniej.</p>
      <label className="field"><span className="label">Nazwa</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="field">
        <span className="label">Dotyczy</span>
        <div className="chips wrap">
          <Chip active={planId === null} onClick={() => setPlanId(null)}>Wszystkich planów</Chip>
          {data.plans.filter((p) => !p.archived).map((p) => <Chip key={p.id} active={planId === p.id} onClick={() => setPlanId(p.id)}>{p.name}</Chip>)}
        </div>
      </div>
      <label className="field"><span className="label">Start</span><input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      <div className="row gap">
        <button className="btn primary" onClick={async () => { const id = await startCycle(name.trim() || 'Cykl', planId, start); onClose(); nav('progress/cycle/' + id); }}>Zacznij cykl</button>
        <button className="btn ghost" onClick={onClose}>Anuluj</button>
      </div>
    </div>
  );
}
