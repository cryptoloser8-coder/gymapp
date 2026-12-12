import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { activeCycle } from './logic';
import { db, EQUIPMENT, SETTINGS_ID, type Settings, type Cycle, type Exercise, type Measurement, type PR, type Plan, type PlanItem, type Workout, type WorkoutSet } from './db';

export interface AllData {
  exercises: Exercise[];
  plans: Plan[];
  planItems: PlanItem[];
  cycles: Cycle[];
  workouts: Workout[];
  sets: WorkoutSet[];
  measurements: Measurement[];
  prs: PR[];
  settings: Settings;
  exMap: Map<number, Exercise>;
  equipment: string[];
  wMap: Map<number, Workout>;
}

/** Cała baza na żywo (aktualizuje się przy każdej zmianie). Dane osobiste są małe, więc wystarczy. */
export function useData(): AllData | undefined {
  return useLiveQuery(async () => {
    const [exercises, plans, planItems, cycles, workouts, sets, measurements, eq, prs, st] = await Promise.all([
      db.exercises.toArray(), db.plans.toArray(), db.planItems.toArray(), db.cycles.toArray(),
      db.workouts.toArray(), db.sets.toArray(), db.measurements.orderBy('date').toArray(), db.equipment.toArray(), db.prs.toArray(),
      db.settings.get(SETTINGS_ID)
    ]);
    const settings: Settings = { id: SETTINGS_ID, ...(st ?? {}) };
    // domyślna przerwa jest potrzebna też poza Reactem (nowe ćwiczenie, import)
    if (settings.restSec) localStorage.setItem('rest-default', String(settings.restSec));
    localStorage.setItem('rest-step', String(settings.restStep || 15));
    const equipment = [...new Set([...EQUIPMENT, ...eq.map((x) => x.name), ...exercises.map((e) => e.equipment)])];
    planItems.sort((a, b) => a.order - b.order);
    return {
      exercises, plans: plans.filter((p) => !p.archived).concat(plans.filter((p) => p.archived)), planItems, cycles, workouts, sets, measurements, prs, settings,
      exMap: new Map(exercises.map((e) => [e.id, e])),
      equipment,
      wMap: new Map(workouts.map((w) => [w.id, w]))
    };
  });
}

const SEL_KEY = 'cycle-selected';
const listeners = new Set<() => void>();
/** Zapisz ustawienie (wiersz o stałym id, synchronizowany). */
export async function saveSettings(p: Partial<Omit<Settings, 'id'>>) {
  const cur = await db.settings.get(SETTINGS_ID);
  if (cur) await db.settings.update(SETTINGS_ID, p);
  else await db.settings.add({ id: SETTINGS_ID, ...p });
}

/** Wybierz cykl, w którym pracujesz (zapamiętywane w przeglądarce). */
export function selectCycle(id: number) {
  localStorage.setItem(SEL_KEY, String(id));
  listeners.forEach((l) => l());
}
/** Wybrany cykl: ten, który wybrałeś, a gdy brak, trwający. */
export function useSelectedCycle(data: AllData | undefined) {
  const [sel, setSel] = useState(() => Number(localStorage.getItem(SEL_KEY)) || 0);
  useEffect(() => {
    const on = () => setSel(Number(localStorage.getItem(SEL_KEY)) || 0);
    listeners.add(on);
    return () => { listeners.delete(on); };
  }, []);
  if (!data) return undefined;
  return data.cycles.find((c) => c.id === sel) ?? activeCycle(data.cycles);
}
