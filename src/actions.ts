import { db, type Cycle, type Freq, type PlanItem, type Workout, type WorkoutSet } from './db';
import { activeCycle, sessionsFor, targetWeight, todayStr } from './logic';
import { nav } from './router';

export async function startWorkout(planId: number) {
  const open = await db.workouts.filter((w) => !w.endedAt).first();
  if (open) { nav('live/' + open.id); return; }
  const plan = await db.plans.get(planId);
  if (!plan) return;
  const items = (await db.planItems.where('planId').equals(planId).toArray()).sort((a, b) => a.order - b.order);
  const workouts = await db.workouts.toArray();
  const wMap = new Map(workouts.map((w) => [w.id, w]));
  const cycles = await db.cycles.toArray();
  const ac = activeCycle(cycles.filter((c) => !c.planId || c.planId === planId));
  const id = await db.transaction('rw', db.workouts, db.sets, async () => {
    const wid = (await db.workouts.add({ planId, name: plan.name, cycleId: ac?.id ?? null, startedAt: new Date().toISOString(), endedAt: null } as Workout)) as number;
    for (const pi of items) {
      const prev = await db.sets.where('planItemId').equals(pi.id).toArray();
      const target = targetWeight(pi, sessionsFor(pi.id, prev, wMap));
      for (let k = 0; k < pi.sets; k++) {
        await db.sets.add({ workoutId: wid, planItemId: pi.id, exerciseId: pi.exerciseId, idx: k, weight: target, reps: pi.reps, targetReps: pi.reps, done: false, doneAt: null } as WorkoutSet);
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
}

export async function savePlan(planId: number | null, name: string, items: DraftItem[], newCycle: boolean) {
  return db.transaction('rw', db.plans, db.planItems, db.cycles, async () => {
    let id = planId;
    if (id == null) {
      id = (await db.plans.add({ name, createdAt: new Date().toISOString() } as never)) as number;
    } else {
      await db.plans.update(id, { name });
    }
    const existing = await db.planItems.where('planId').equals(id).toArray();
    const keep = new Set(items.filter((i) => i.id).map((i) => i.id));
    // usunięte z planu: zostają w historii serii, ale znikają z planu
    await db.planItems.bulkDelete(existing.filter((e) => !keep.has(e.id)).map((e) => e.id));
    let order = 0;
    for (const it of items) {
      const row = { planId: id, exerciseId: it.exerciseId, order: order++, sets: it.sets, reps: it.reps, baseWeight: it.baseWeight, step: it.step, freq: it.freq, restSec: it.restSec, startDate: it.startDate };
      if (it.id) await db.planItems.update(it.id, row);
      else await db.planItems.add(row as PlanItem);
    }
    if (newCycle) await startCycle(name, id);
    return id;
  });
}

/** Nowy cykl: kończy wczoraj trwające cykle tego samego planu (lub ogólne) i zaczyna nowy od dziś. */
export async function startCycle(name: string, planId: number | null, startDate = todayStr()) {
  const all = await db.cycles.toArray();
  const y = new Date(startDate + 'T12:00:00'); y.setDate(y.getDate() - 1);
  const yStr = y.toISOString().slice(0, 10);
  for (const c of all) {
    if (!c.endDate && (c.planId ?? null) === (planId ?? null) && c.startDate < startDate) await db.cycles.update(c.id, { endDate: yStr });
  }
  return db.cycles.add({ name, planId, startDate, endDate: null } as Cycle);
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
