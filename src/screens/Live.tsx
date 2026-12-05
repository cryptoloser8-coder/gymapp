import { useEffect, useState } from 'react';
import { discardWorkout, finishWorkout } from '../actions';
import type { AllData } from '../data';
import { db, type WorkoutSet } from '../db';
import { clock, fmtW, isBw, num, parseNum, ruleTxt } from '../logic';
import { nav } from '../router';
import { defaultRest, useRestTimer } from '../timer';
import { Icon, ICONS, TopBar } from '../components/ui';
import { ExerciseDetailBody } from './Detail';

export default function Live({ data, workoutId, wide }: { data: AllData; workoutId: number; wide: boolean }) {
  const w = data.wMap.get(workoutId);
  const timer = useRestTimer();
  const [now, setNow] = useState(Date.now());
  const [sel, setSel] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  if (!w) return <div className="page"><TopBar title="Trening nie istnieje" backTo="" /></div>;
  if (w.endedAt) return <div className="page"><TopBar title="Trening zakończony" backTo="" /><button className="btn" onClick={() => nav('workout/' + w.id)}>Zobacz podsumowanie</button></div>;

  const sets = data.sets.filter((s) => s.workoutId === workoutId);
  const groups = new Map<number, WorkoutSet[]>();
  sets.sort((a, b) => a.idx - b.idx).forEach((s) => { if (!groups.has(s.planItemId)) groups.set(s.planItemId, []); groups.get(s.planItemId)!.push(s); });
  const order = data.planItems.filter((p) => p.planId === w.planId).map((p) => p.id);
  const groupIds = [...groups.keys()].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  const doneCount = sets.filter((s) => s.done).length;
  const selected = sel ?? groupIds[0];

  const toggle = async (s: WorkoutSet) => {
    const done = !s.done;
    await db.sets.update(s.id, { done, doneAt: done ? new Date().toISOString() : null });
    if (done) {
      const pi = data.planItems.find((p) => p.id === s.planItemId);
      timer.start(pi?.restSec ?? defaultRest(), data.exMap.get(s.exerciseId)?.name.split(' ').slice(0, 2).join(' '));
    }
  };
  const elapsed = (now - new Date(w.startedAt).getTime()) / 1000;

  const list = (
    <div className="col gap-s">
      {groupIds.map((pid) => {
        const arr = groups.get(pid)!;
        const pi = data.planItems.find((p) => p.id === pid);
        const e = data.exMap.get(arr[0].exerciseId);
        const bw = isBw(e);
        const isSel = wide && pid === selected;
        return (
          <div key={pid} className={'card ex-card' + (isSel ? ' sel' : '')}>
            <div className="ex-head">
              <button className="col grow plain" onClick={() => (wide ? setSel(pid) : nav('exercise/' + arr[0].exerciseId + '/' + pid))}>
                <span className="strong">{e?.name}</span>
                <span className="muted small">{pi ? ruleTxt(pi) : 'Usunięte z planu'}{!wide ? ' · Szczegóły ›' : ''}</span>
              </button>
              <button className="weight-btn" onClick={() => setEditing(editing === pid ? null : pid)} aria-label="Zmień ciężar i powtórzenia">
                {fmtW(arr.find((s) => !s.done)?.weight ?? arr[0].weight, bw)} <Icon d={ICONS.edit} size={14} />
              </button>
            </div>
            {pi?.note && <div className="ex-note">Notatka: {pi.note}</div>}
            {editing === pid && <SetEditor sets={arr} bw={bw} onClose={() => setEditing(null)} />}
            <div className="sets-row">
              {arr.map((s) => (
                <button key={s.id} className={'set-btn' + (s.done ? ' on' : '')} aria-pressed={s.done} aria-label={'Seria ' + (s.idx + 1) + (s.done ? ', zrobiona' : '')} onClick={() => toggle(s)}>
                  <span className="tiny">Seria {s.idx + 1}</span>
                  <span className="strong">{bw ? (s.weight ? '+' + num(s.weight) : 'MC') : num(s.weight)} × {s.reps}</span>
                </button>
              ))}
            </div>
            <NoteField key={'n' + pid} value={w.exNotes?.[pid] ?? ''} placeholder="Notatka do tego ćwiczenia dziś (np. bolał bark)" small
              onSave={(v) => db.workouts.update(w.id, { exNotes: { ...(w.exNotes ?? {}), [pid]: v } })} />
          </div>
        );
      })}
      <div className="card pad col gap-s">
        <span className="strong">Notatka do treningu</span>
        <NoteField value={w.note ?? ''} placeholder="Jak poszło, samopoczucie, sen…" onSave={(v) => db.workouts.update(w.id, { note: v })} open />
      </div>
      <p className="note">Dotknij serii, aby ją odhaczyć: stoper przerwy włączy się sam. Ołówek przy ciężarze zmienia ciężar i powtórzenia.</p>
      <button className="btn ghost danger" onClick={() => { if (window.confirm('Odrzucić ten trening? Serie nie zostaną zapisane.')) { timer.stop(); discardWorkout(w.id); } }}>Odrzuć trening</button>
    </div>
  );

  return (
    <div className={'page' + (wide ? ' page-wide' : '')}>
      <header className="live-head">
        <button className="icon-btn" aria-label="Wróć do listy" onClick={() => nav('')}><Icon d={ICONS.back} /></button>
        <div className="col grow">
          <span className="kicker accent">TRENING W TOKU</span>
          <h1 className="h-sub">{w.name}</h1>
        </div>
        <div className="col right">
          <span className="clock">{clock(elapsed)}</span>
          <span className="muted small">{doneCount}/{sets.length} serii</span>
        </div>
        <button className="icon-btn" aria-label="Pokaż stoper przerwy" onClick={() => (timer.state.visible ? null : timer.show())}><Icon d={ICONS.timer} /></button>
        <button className="btn sm" onClick={() => { timer.stop(); finishWorkout(w.id); }}>Zakończ</button>
      </header>
      <div className="progress"><div style={{ width: (sets.length ? Math.round((doneCount / sets.length) * 100) : 0) + '%' }} /></div>
      {wide ? (
        <div className="split">
          <div className="split-left">{list}</div>
          <aside className="split-right">
            {selected != null && (() => {
              const arr = groups.get(selected)!;
              const e = data.exMap.get(arr[0].exerciseId);
              return (
                <>
                  <span className="kicker muted">SZCZEGÓŁY ĆWICZENIA</span>
                  <h2 className="h-sub">{e?.name}</h2>
                  <ExerciseDetailBody data={data} exerciseId={arr[0].exerciseId} planItemId={data.planItems.some((p) => p.id === selected) ? selected : undefined} compact />
                </>
              );
            })()}
          </aside>
        </div>
      ) : list}
    </div>
  );
}

function SetEditor({ sets, bw, onClose }: { sets: WorkoutSet[]; bw: boolean; onClose: () => void }) {
  const open = sets.filter((s) => !s.done);
  const ref = open[0] ?? sets[sets.length - 1];
  const [weight, setWeight] = useState(num(ref.weight));
  const [reps, setReps] = useState(ref.reps);
  const apply = async (onlyOpen: boolean) => {
    const w = parseNum(weight);
    const target = onlyOpen ? open : sets;
    await db.transaction('rw', db.sets, async () => {
      for (const s of target) await db.sets.update(s.id, { weight: Number.isFinite(w) ? w : s.weight, reps });
    });
    onClose();
  };
  const addSet = async () => {
    const last = sets[sets.length - 1];
    const { id: _omit, ...rest } = last; void _omit;
    await db.sets.add({ ...rest, idx: last.idx + 1, done: false, doneAt: null } as WorkoutSet);
  };
  const removeSet = async () => {
    const last = [...sets].reverse().find((s) => !s.done);
    if (last && sets.length > 1) await db.sets.delete(last.id);
  };
  return (
    <div className="set-editor">
      <label className="field grow">
        <span className="label">{bw ? 'Dodatkowy ciężar (kg)' : 'Ciężar (kg)'}</span>
        <input className="input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
      </label>
      <div className="field">
        <span className="label">Powtórzenia</span>
        <div className="stepper">
          <button aria-label="Mniej powtórzeń" onClick={() => setReps(Math.max(0, reps - 1))}>−</button>
          <span>{reps}</span>
          <button aria-label="Więcej powtórzeń" onClick={() => setReps(reps + 1)}>+</button>
        </div>
      </div>
      <div className="row gap wrap full">
        <button className="btn primary sm" onClick={() => apply(true)}>Zmień niezrobione serie</button>
        <button className="btn sm" onClick={() => apply(false)}>Zmień wszystkie</button>
        <button className="btn ghost sm" onClick={addSet}>+ seria</button>
        <button className="btn ghost sm" onClick={removeSet}>− seria</button>
      </div>
    </div>
  );
}

/** Pole notatki: zapisuje się samo po wyjściu z pola. */
function NoteField({ value, placeholder, onSave, small, open: startOpen }: { value: string; placeholder: string; onSave: (v: string) => void; small?: boolean; open?: boolean }) {
  const [open, setOpen] = useState(!!startOpen || !!value);
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  if (!open) return <button className="link small ex-note-add" onClick={() => setOpen(true)}>+ Notatka</button>;
  return (
    <textarea className={'input textarea' + (small ? ' ex-note-input' : '')} rows={small ? 1 : 2} value={v} placeholder={placeholder}
      onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== value) onSave(v.trim()); }} />
  );
}
