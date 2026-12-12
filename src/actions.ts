import { db, type Cycle, type CycleGoals, type Freq, type PlanItem, type ProgMode, type SetUnit, type Workout, type WorkoutSet } from './db';
import { sessionsFor, target, todayStr } from './logic';
import { selectCycle } from './data';
import { nav } from './router';

export async function startWorkout(planId: number) {
  const open = await db.workouts.filter((w) => !w.endedAt).first();
  if (open) { nav('live/' + open.id); return; }
  const plan = await db.plans.get(planId);
  if (!plan) return;
  const items = (await db.planItems.where('planId').equals(planId).toArray()).sort((a, b) => a.order - b.order);
  const workouts = await db.workouts.toArray();
  const wMap = new Map(workouts.map((w) => [w.id, w]));
  const id = await db.transaction('rw', db.workouts, db.sets, async () => {
    const wid = (await db.workouts.add({ planId, name: plan.name, cycleId: plan.cycleId ?? null, startedAt: new Date().toISOString(), endedAt: null } as Workout)) as number;
    for (const pi of items) {
      const prev = await db.sets.where('planItemId').equals(pi.id).toArray();
      const t = target(pi, sessionsFor(pi.id, prev, wMap));
      for (let k = 0; k < pi.sets; k++) {
        await db.sets.add({ workoutId: wid, planItemId: pi.id, exerciseId: pi.exerciseId, idx: k, weight: t.weight, reps: t.reps, targetReps: t.reps, unit: pi.unit === 'time' ? 'time' : undefined, done: false, doneAt: null } as WorkoutSet);
      }
    }
    return wid;
  });
  nav('live/' + id);
}

export async function finishWorkout(id: number) {
  const sets = await db.sets.where('workoutId').equals(id).toArray();
  if (!sets.some((s) => s.done)) {
    // pusty trening: usuń zamiast zapisywać
    await db.transaction('rw', db.workouts, db.sets, async () => {
      await db.sets.where('workoutId').equals(id).delete();
      await db.workouts.delete(id);
    });
  } else {
    await db.workouts.update(id, { endedAt: new Date().toISOString() });
  }
  nav('');
}

export async function discardWorkout(id: number) {
  await db.transaction('rw', db.workouts, db.sets, async () => {
    await db.sets.where('workoutId').equals(id).delete();
    await db.workouts.delete(id);
  });
  nav('');
}

export interface DraftItem {
  id?: number;
  exerciseId: number;
  sets: number;
  reps: number;
  baseWeight: number;
  step: number;
  freq: Freq;
  restSec: number;
  startDate: string;
  mode?: ProgMode;
  repStep?: number;
  repsMax?: number;
  startReps?: number;
  note?: string;
  warmup?: string;
  unit?: SetUnit;
}

export async function savePlan(planId: number | null, cycleId: number, name: string, items: DraftItem[]) {
  return db.transaction('rw', db.plans, db.planItems, async () => {
    let id = planId;
    if (id == null) {
      id = (await db.plans.add({ cycleId, name, createdAt: new Date().toISOString() } as never)) as number;
    } else {
      await db.plans.update(id, { name });
    }
    const existing = await db.planItems.where('planId').equals(id).toArray();
    const keep = new Set(items.filter((i) => i.id).map((i) => i.id));
    // usunięte z planu: zostają w historii serii, ale znikają z planu
    await db.planItems.bulkDelete(existing.filter((e) => !keep.has(e.id)).map((e) => e.id));
    let order = 0;
    for (const it of items) {
      const row = { planId: id, exerciseId: it.exerciseId, order: order++, sets: it.sets, reps: it.reps, baseWeight: it.baseWeight, step: it.step, freq: it.freq, restSec: it.restSec, startDate: it.startDate, mode: it.mode ?? 'weight', repStep: it.repStep ?? 1, repsMax: it.repsMax, startReps: it.startReps, note: it.note ?? '', warmup: it.warmup?.trim() || undefined, unit: it.unit ?? 'reps' };
      if (it.id) await db.planItems.update(it.id, row);
      else await db.planItems.add(row as PlanItem);
    }
    return id;
  });
}

/**
 * Nowy cykl. Trwające cykle kończą się dzień przed startem nowego.
 * Opcjonalnie kopiuje treningi z innego cyklu: ciężar startowy = obecny ciężar na dziś,
 * więc progresja jedzie dalej, a postęp nowego cyklu liczy się od zera.
 */
export async function createCycle(opts: { name: string; startDate?: string; perWeek?: number; copyFrom?: number | null; note?: string; goals?: CycleGoals }) {
  const startDate = opts.startDate ?? todayStr();
  const [cycles, plans, items, sets, workouts] = await Promise.all([
    db.cycles.toArray(), db.plans.toArray(), db.planItems.toArray(), db.sets.toArray(), db.workouts.toArray()
  ]);
  const wMap = new Map(workouts.map((w) => [w.id, w]));
  const y = new Date(startDate + 'T12:00:00'); y.setDate(y.getDate() - 1);
  const yStr = y.toISOString().slice(0, 10);
  const id = await db.transaction('rw', db.cycles, db.plans, db.planItems, async () => {
    for (const c of cycles) if (!c.endDate && c.startDate <= startDate) await db.cycles.update(c.id, { endDate: c.startDate < startDate ? yStr : startDate });
    const cid = (await db.cycles.add({ name: opts.name, perWeek: opts.perWeek, startDate, endDate: null, ...(opts.note ? { note: opts.note } : {}), ...(opts.goals ? { goals: opts.goals } : {}) } as Cycle)) as number;
    if (opts.copyFrom != null) {
      for (const p of plans.filter((x) => x.cycleId === opts.copyFrom && !x.archived)) {
        const pid = (await db.plans.add({ cycleId: cid, name: p.name, createdAt: new Date().toISOString() } as never)) as number;
        for (const pi of items.filter((i) => i.planId === p.id).sort((a, b) => a.order - b.order)) {
          const cur = target(pi, sessionsFor(pi.id, sets, wMap));
          const { id: _old, ...rest } = pi; void _old;
          await db.planItems.add({ ...rest, planId: pid, baseWeight: cur.weight, startReps: (pi.mode ?? 'weight') === 'weight' ? undefined : cur.reps, startDate } as PlanItem);
        }
      }
    }
    return cid;
  });
  selectCycle(id);
  return id;
}

export async function deletePlan(id: number) {
  // Plan z historią archiwizujemy, żeby nie zgubić postępów; pusty usuwamy.
  const used = await db.workouts.where('planId').equals(id).count();
  if (used) await db.plans.update(id, { archived: true });
  else await db.transaction('rw', db.plans, db.planItems, async () => {
    await db.planItems.where('planId').equals(id).delete();
    await db.plans.delete(id);
  });
}

/** Ile razy ćwiczenie jest użyte: w planach, seriach i ręcznych wynikach. */
export async function exerciseUsage(id: number) {
  const [items, sets, prs] = await Promise.all([
    db.planItems.where('exerciseId').equals(id).count(), db.sets.where('exerciseId').equals(id).count(), db.prs.where('exerciseId').equals(id).count()
  ]);
  return { items, sets, prs };
}

/** Usuń nieużywane ćwiczenie z biblioteki. */
export async function deleteExercise(id: number) {
  const u = await exerciseUsage(id);
  if (u.items + u.sets + u.prs) return false;
  await db.exercises.delete(id);
  return true;
}

/**
 * Scal ćwiczenie z innym (np. duplikat po imporcie): plany, serie i rekordy przechodzą na docelowe ćwiczenie,
 * a to ćwiczenie znika z biblioteki. Historia i progresja zostają.
 */
export async function mergeExercise(fromId: number, toId: number) {
  if (fromId === toId) return;
  await db.transaction('rw', db.exercises, db.planItems, db.sets, db.prs, async () => {
    await db.planItems.where('exerciseId').equals(fromId).modify({ exerciseId: toId });
    await db.sets.where('exerciseId').equals(fromId).modify({ exerciseId: toId });
    await db.prs.where('exerciseId').equals(fromId).modify({ exerciseId: toId });
    await db.exercises.delete(fromId);
  });
  // zapamiętane przypisania z importu wskazują teraz na docelowe ćwiczenie
  try {
    const m = JSON.parse(localStorage.getItem('import-map') || '{}') as Record<string, number>;
    for (const k of Object.keys(m)) if (m[k] === fromId) m[k] = toId;
    localStorage.setItem('import-map', JSON.stringify(m));
  } catch { /* brak mapy */ }
}

/**
 * Ćwiczenie spoza planu dodane w trakcie treningu (albo zamiana ćwiczenia z planu na inne tylko w tym treningu).
 * Serie dostają własny, ujemny identyfikator grupy, więc plan i jego progresja się nie zmieniają,
 * a wynik trafia do historii ćwiczenia, postępów, rekordów i eksportu jak każda inna seria.
 * Ciężar i powtórzenia startują od ostatniego treningu tego ćwiczenia.
 */
export async function addExerciseToWorkout(workoutId: number, exerciseId: number, replaceGroup?: number) {
  const ex = await db.exercises.get(exerciseId);
  if (!ex) return undefined;
  const [prev, workouts] = await Promise.all([db.sets.where('exerciseId').equals(exerciseId).toArray(), db.workouts.toArray()]);
  const wMap = new Map(workouts.map((w) => [w.id, w]));
  const done = prev.filter((s) => s.done && s.workoutId !== workoutId && wMap.get(s.workoutId)?.endedAt);
  const lastW = done.reduce<Workout | undefined>((m, s) => { const w = wMap.get(s.workoutId)!; return !m || w.startedAt > m.startedAt ? w : m; }, undefined);
  const lastSets = lastW ? prev.filter((s) => s.workoutId === lastW.id) : [];
  const top = lastSets.filter((s) => s.done).reduce((m, s) => Math.max(m, s.weight), 0);
  const timed = lastSets.length ? lastSets[0].unit === 'time' : !!ex.timed;
  const reps = lastSets.length ? lastSets.reduce((m, s) => Math.max(m, s.targetReps), 0) : timed ? 30 : 10;
  const count = lastSets.length || 3;
  const group = -Date.now();
  await db.transaction('rw', db.sets, async () => {
    if (replaceGroup != null) {
      const old = await db.sets.where('workoutId').equals(workoutId).toArray();
      await db.sets.bulkDelete(old.filter((s) => s.planItemId === replaceGroup && !s.done).map((s) => s.id));
    }
    for (let k = 0; k < count; k++) {
      await db.sets.add({ workoutId, planItemId: group, exerciseId, idx: k, weight: top, reps, targetReps: reps, unit: timed ? 'time' : undefined, done: false, doneAt: null } as WorkoutSet);
    }
  });
  return group;
}
