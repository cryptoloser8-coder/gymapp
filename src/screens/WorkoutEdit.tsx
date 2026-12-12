import { useState } from 'react';
import type { AllData } from '../data';
import { db, type ExerciseResult, type Feel, type Workout, type WorkoutSet } from '../db';
import { dayOf, FEEL_OPTIONS, fmtAmt, isBw, num, parseNum, sessionsFor, target, todayStr } from '../logic';
import { back, nav } from '../router';
import { Chip, TopBar } from '../components/ui';

const hhmm = (iso: string) => { const d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const localIso = (day: string, time: string) => new Date(day + 'T' + (time || '12:00') + ':00').toISOString();

type DraftSet = Omit<WorkoutSet, 'id'> & { id?: number; w: string };

/** Edycja zakończonego treningu: data, godzina, czas trwania, serie (ciężar, powtórzenia, zrobione), wyniki ćwiczeń i notatka. */
export default function WorkoutEdit({ data, workoutId }: { data: AllData; workoutId: number }) {
  const w = data.wMap.get(workoutId);
  // świeżo dopisany trening może jeszcze nie być w danych: formularz startuje dopiero, gdy jest
  if (!w) return <div className="page"><TopBar title="Edytuj trening" backTo="" /><p className="note">Ładowanie treningu… Jeśli to trwa, trening nie istnieje.</p></div>;
  return <EditForm data={data} w={w} />;
}

function EditForm({ data, w }: { data: AllData; w: Workout }) {
  const workoutId = w.id;
  const [day, setDay] = useState(dayOf(w.startedAt));
  const [time, setTime] = useState(hhmm(w.startedAt));
  const [mins, setMins] = useState(String(Math.max(1, Math.round((new Date(w.endedAt ?? w.startedAt).getTime() - new Date(w.startedAt).getTime()) / 60000))));
  const [note, setNote] = useState(w.note ?? '');
  const [sets, setSets] = useState<DraftSet[]>(() => data.sets.filter((s) => s.workoutId === workoutId).sort((a, b) => a.idx - b.idx).map((s) => ({ ...s, w: num(s.weight) })));
  const [results, setResults] = useState<Record<number, ExerciseResult>>(() => ({ ...(w.exResults ?? {}) }));
  const [busy, setBusy] = useState(false);
  if (!w.endedAt) return <div className="page"><TopBar title="Trening jest w toku" backTo="" /><button className="btn" onClick={() => nav('live/' + w.id)}>Wróć do treningu</button></div>;

  const order = data.planItems.filter((p) => p.planId === w.planId).map((p) => p.id);
  const groupIds = [...new Set(sets.map((s) => s.planItemId))].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  const upd = (i: number, p: Partial<DraftSet>) => setSets(sets.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const setRes = (pid: number, p: Partial<ExerciseResult>) => setResults({ ...results, [pid]: { ...(results[pid] ?? {}), ...p } });
  const addSet = (pid: number) => {
    const arr = sets.filter((s) => s.planItemId === pid);
    const last = arr[arr.length - 1];
    const { id: _o, ...rest } = last; void _o;
    setSets([...sets, { ...rest, idx: last.idx + 1, done: true }]);
  };
  const removeSet = (pid: number) => {
    const arr = sets.filter((s) => s.planItemId === pid);
    if (arr.length < 2) return;
    const last = arr[arr.length - 1];
    setSets(sets.filter((s) => s !== last));
  };
  const start = localIso(day, time);
  const end = new Date(new Date(start).getTime() + Math.max(1, parseInt(mins, 10) || 1) * 60000).toISOString();
  const doneCount = sets.filter((s) => s.done).length;

  const save = async () => {
    setBusy(true);
    const keep = new Set(sets.filter((s) => s.id).map((s) => s.id));
    const old = data.sets.filter((s) => s.workoutId === w.id);
    await db.transaction('rw', db.workouts, db.sets, async () => {
      await db.sets.bulkDelete(old.filter((s) => !keep.has(s.id)).map((s) => s.id));
      for (const d of sets) {
        const { w: wt, id, ...row } = d;
        const weight = parseNum(wt);
        const r = { ...row, weight: Number.isFinite(weight) ? weight : row.weight, doneAt: row.done ? row.doneAt ?? end : null };
        if (id) await db.sets.update(id, r);
        else await db.sets.add(r as WorkoutSet);
      }
      const clean: Record<number, ExerciseResult> = {};
      for (const [k, v] of Object.entries(results)) if (v && (v.feel || v.full != null || v.note)) clean[Number(k)] = { ...v, note: v.note?.trim() || undefined };
      await db.workouts.update(w.id, { startedAt: start, endedAt: end, note: note.trim(), exResults: clean } as Partial<Workout>);
    });
    setBusy(false);
    nav('workout/' + w.id);
  };

  return (
    <div className="page page-wide">
      <TopBar title="Edytuj trening" sub={w.name} onBack={() => back('workout/' + w.id)} />
      <div className="two">
        <label className="field"><span className="label">Data</span><input className="input" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
        <label className="field"><span className="label">Godzina startu</span><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Czas trwania (min)</span><input className="input" inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value.replace(/\D/g, ''))} /></label>
      <p className="note">Odhaczone serie liczą się do progresji i rekordów. Odznacz serie, których nie zrobiłeś, i popraw ciężar albo powtórzenia.</p>
      <div className="card-grid">
      {groupIds.map((pid) => {
        const idxs = sets.map((s, i) => [s, i] as const).filter(([s]) => s.planItemId === pid);
        const first = idxs[0][0];
        const e = data.exMap.get(first.exerciseId);
        const timed = first.unit === 'time';
        const st = timed ? 5 : 1;
        const res = results[pid] ?? {};
        return (
          <div key={pid} className="card pad col gap-s">
            <span className="strong">{e?.name ?? 'Ćwiczenie'}</span>
            {idxs.map(([s, i]) => (
              <div className="edit-set" key={i}>
                <button className={'chip' + (s.done ? ' on' : '')} aria-pressed={s.done} onClick={() => upd(i, { done: !s.done })}>Seria {s.idx + 1}</button>
                <span className="input-unit edit-w">
                  <input className="input" inputMode="decimal" aria-label={'Ciężar, seria ' + (s.idx + 1)} value={s.w} onChange={(ev) => upd(i, { w: ev.target.value })} />
                  <span className="muted">{isBw(e) || timed ? '+kg' : 'kg'}</span>
                </span>
                <div className="stepper sm">
                  <button aria-label={timed ? 'Krócej' : 'Mniej powtórzeń'} onClick={() => upd(i, { reps: Math.max(0, s.reps - st) })}>−</button>
                  <span>{fmtAmt(s.reps, s.unit)}</span>
                  <button aria-label={timed ? 'Dłużej' : 'Więcej powtórzeń'} onClick={() => upd(i, { reps: s.reps + st })}>+</button>
                </div>
                {s.reps !== s.targetReps && <span className="muted small edit-cel">cel {fmtAmt(s.targetReps, s.unit)}</span>}
              </div>
            ))}
            <div className="row gap">
              <button className="btn ghost sm" onClick={() => addSet(pid)}>+ seria</button>
              <button className="btn ghost sm" disabled={idxs.length < 2} onClick={() => removeSet(pid)}>− seria</button>
            </div>
            <span className="muted small">Jak poszło</span>
            <div className="chips wrap">{FEEL_OPTIONS.map(([k, l]) => <Chip key={k} active={res.feel === k} onClick={() => setRes(pid, { feel: res.feel === k ? undefined : (k as Feel) })}>{l}</Chip>)}</div>
            <div className="chips wrap">
              <Chip active={res.full === true} onClick={() => setRes(pid, { full: res.full === true ? undefined : true })}>Wszystkie serie w pełni</Chip>
              <Chip active={res.full === false} onClick={() => setRes(pid, { full: res.full === false ? undefined : false })}>Nie wszystkie</Chip>
            </div>
            <input className="input" value={res.note ?? ''} placeholder="Notatka do ćwiczenia" onChange={(ev) => setRes(pid, { note: ev.target.value })} />
          </div>
        );
      })}
      </div>
      <label className="field"><span className="label">Notatka do treningu</span><textarea className="input textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {!doneCount && <p className="note warn">Żadna seria nie jest odhaczona: trening nie wpłynie na progresję ani postępy.</p>}
      <div className="sticky-foot"><button className="btn primary block" disabled={busy} onClick={save}>Zapisz zmiany</button></div>
    </div>
  );
}

/** Dopisanie treningu, którego nie zapisałeś na bieżąco: plan, data i godzina. Serie wypełnione celem z tamtego dnia. */
export function PastWorkout({ data, cycleId }: { data: AllData; cycleId?: number }) {
  const plans = data.plans.filter((p) => !p.archived && (cycleId == null || p.cycleId === cycleId) && data.planItems.some((i) => i.planId === p.id));
  const y = new Date(); y.setDate(y.getDate() - 1);
  const [planId, setPlanId] = useState<number | undefined>(plans[0]?.id);
  const [day, setDay] = useState(dayOf(y.toISOString()));
  const [time, setTime] = useState('18:00');
  const [mins, setMins] = useState('60');
  const [busy, setBusy] = useState(false);
  const plan = plans.find((p) => p.id === planId);
  const cycle = data.cycles.find((c) => c.id === plan?.cycleId);
  const outside = cycle && (day < cycle.startDate || (cycle.endDate && day > cycle.endDate));
  const future = day > todayStr();

  const create = async () => {
    if (!plan) return;
    setBusy(true);
    const start = localIso(day, time);
    const end = new Date(new Date(start).getTime() + Math.max(1, parseInt(mins, 10) || 60) * 60000).toISOString();
    const items = data.planItems.filter((i) => i.planId === plan.id).sort((a, b) => a.order - b.order);
    const id = await db.transaction('rw', db.workouts, db.sets, async () => {
      const wid = (await db.workouts.add({ planId: plan.id, name: plan.name, cycleId: plan.cycleId ?? null, startedAt: start, endedAt: end } as Workout)) as number;
      for (const pi of items) {
        // cel z tamtego dnia: tylko treningi sprzed dopisywanego
        const prior = sessionsFor(pi.id, data.sets, data.wMap).filter((s) => s.date < start);
        const t = target(pi, prior, new Date(start));
        for (let k = 0; k < pi.sets; k++) {
          await db.sets.add({ workoutId: wid, planItemId: pi.id, exerciseId: pi.exerciseId, idx: k, weight: t.weight, reps: t.reps, targetReps: t.reps, unit: pi.unit === 'time' ? 'time' : undefined, done: true, doneAt: end } as WorkoutSet);
        }
      }
      return wid;
    });
    setBusy(false);
    nav('workout/' + id + '/edit');
  };

  return (
    <div className="page">
      <TopBar title="Dopisz trening" sub="z przeszłości" backTo="" />
      <p className="note">Dla treningu, którego nie zapisałeś na bieżąco. Serie wypełnię celem z tamtego dnia i oznaczę jako zrobione, a w następnym kroku poprawisz ciężary, powtórzenia i odznaczysz to, czego nie zrobiłeś.</p>
      <div className="field">
        <span className="label">Trening</span>
        <div className="chips wrap">{plans.map((p) => <Chip key={p.id} active={p.id === planId} onClick={() => setPlanId(p.id)}>{p.name}</Chip>)}</div>
        {!plans.length && <span className="note">W tym cyklu nie ma treningów z ćwiczeniami.</span>}
      </div>
      <div className="two">
        <label className="field"><span className="label">Data</span><input className="input" type="date" value={day} max={todayStr()} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
        <label className="field"><span className="label">Godzina startu</span><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Czas trwania (min)</span><input className="input" inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value.replace(/\D/g, ''))} /></label>
      {outside && <p className="note warn">Ta data jest poza cyklem „{cycle!.name}”. Trening i tak trafi do tego cyklu.</p>}
      {future && <p className="note warn">Data jest w przyszłości.</p>}
      <div className="sticky-foot"><button className="btn primary block" disabled={!plan || busy || future} onClick={create}>Dalej: serie</button></div>
    </div>
  );
}
