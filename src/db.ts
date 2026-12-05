import Dexie, { type EntityTable } from 'dexie';

// ---- Tabele bazy danych (IndexedDB w przeglądarce) ----

/** Biblioteka: tylko opis ćwiczenia, bez progresji. */
export interface Exercise {
  id: number;
  name: string;
  muscle: string;
  equipment: string;
  custom?: boolean;
}

/** Plan / szablon treningu. */
export interface Plan {
  id: number;
  name: string;
  createdAt: string; // ISO
  archived?: boolean;
}

export type Freq = 'week' | 'session' | 'allsets';

/** Ćwiczenie w planie: serie, ciężar startowy i progresja ustawione w tym planie. */
export interface PlanItem {
  id: number;
  planId: number;
  exerciseId: number;
  order: number;
  sets: number;
  reps: number;
  baseWeight: number;
  step: number; // kg, 0 = bez progresji
  freq: Freq;
  restSec: number;
  startDate: string; // YYYY-MM-DD
}

/** Cykl treningowy: osobny widok postępu od daty startu. */
export interface Cycle {
  id: number;
  name: string;
  planId?: number | null;
  startDate: string; // YYYY-MM-DD
  endDate?: string | null; // YYYY-MM-DD, null = trwa
  note?: string;
}

/** Wykonany (lub trwający) trening. */
export interface Workout {
  id: number;
  planId: number;
  cycleId?: number | null;
  name: string;
  startedAt: string; // ISO
  endedAt?: string | null; // null = w toku
}

/** Pojedyncza seria w treningu. */
export interface WorkoutSet {
  id: number;
  workoutId: number;
  planItemId: number;
  exerciseId: number;
  idx: number;
  weight: number;
  reps: number;
  targetReps: number;
  done: boolean;
  doneAt?: string | null;
}

/** Pomiar ciała: dowolne klucze (waga, talia, własne). */
export interface Measurement {
  id: number;
  date: string; // YYYY-MM-DD
  values: Record<string, number>;
}

export const db = new Dexie('dziennik-silowni') as Dexie & {
  exercises: EntityTable<Exercise, 'id'>;
  plans: EntityTable<Plan, 'id'>;
  planItems: EntityTable<PlanItem, 'id'>;
  cycles: EntityTable<Cycle, 'id'>;
  workouts: EntityTable<Workout, 'id'>;
  sets: EntityTable<WorkoutSet, 'id'>;
  measurements: EntityTable<Measurement, 'id'>;
};

db.version(1).stores({
  exercises: '++id, name, muscle',
  plans: '++id, name',
  planItems: '++id, planId, exerciseId',
  cycles: '++id, startDate, planId',
  workouts: '++id, planId, cycleId, startedAt, endedAt',
  sets: '++id, workoutId, planItemId, exerciseId',
  measurements: '++id, date'
});

export const MUSCLES = ['Klatka', 'Plecy', 'Nogi', 'Barki', 'Ramiona', 'Brzuch'];
export const EQUIPMENT = ['Sztanga', 'Hantle', 'Maszyna', 'Wyciąg', 'Masa ciała'];

const SEED_EXERCISES: Omit<Exercise, 'id'>[] = [
  { name: 'Wyciskanie sztangi na ławce płaskiej', muscle: 'Klatka', equipment: 'Sztanga' },
  { name: 'Wyciskanie żołnierskie', muscle: 'Barki', equipment: 'Sztanga' },
  { name: 'Wyciskanie hantli na skosie', muscle: 'Klatka', equipment: 'Hantle' },
  { name: 'Pompki na poręczach', muscle: 'Ramiona', equipment: 'Masa ciała' },
  { name: 'Wznosy hantli bokiem', muscle: 'Barki', equipment: 'Hantle' },
  { name: 'Podciąganie nachwytem', muscle: 'Plecy', equipment: 'Masa ciała' },
  { name: 'Wiosłowanie sztangą', muscle: 'Plecy', equipment: 'Sztanga' },
  { name: 'Ściąganie drążka wyciągu', muscle: 'Plecy', equipment: 'Wyciąg' },
  { name: 'Uginanie ramion z hantlami', muscle: 'Ramiona', equipment: 'Hantle' },
  { name: 'Przysiad ze sztangą', muscle: 'Nogi', equipment: 'Sztanga' },
  { name: 'Rumuński martwy ciąg', muscle: 'Nogi', equipment: 'Sztanga' },
  { name: 'Wypychanie nóg na suwnicy', muscle: 'Nogi', equipment: 'Maszyna' },
  { name: 'Face pull na wyciągu', muscle: 'Barki', equipment: 'Wyciąg' },
  { name: 'Deska', muscle: 'Brzuch', equipment: 'Masa ciała' }
];

db.on('populate', async (tx) => {
  await tx.table('exercises').bulkAdd(SEED_EXERCISES);
});

/** Przykładowe plany z makiety (wczytywane na życzenie z pustego ekranu). */
export async function loadSamplePlans() {
  const ex = await db.exercises.toArray();
  const byName = (n: string) => ex.find((e) => e.name === n)?.id;
  const today = new Date().toISOString().slice(0, 10);
  const plans: [string, [string, number, number, number, number][]][] = [
    ['Push A', [
      ['Wyciskanie sztangi na ławce płaskiej', 4, 6, 60, 2.5],
      ['Wyciskanie żołnierskie', 3, 8, 35, 1.25],
      ['Wyciskanie hantli na skosie', 3, 10, 20, 1],
      ['Pompki na poręczach', 3, 10, 0, 2.5],
      ['Wznosy hantli bokiem', 3, 15, 8, 0.5]
    ]],
    ['Pull A', [
      ['Podciąganie nachwytem', 4, 6, 0, 1.25],
      ['Wiosłowanie sztangą', 4, 8, 50, 2.5],
      ['Ściąganie drążka wyciągu', 3, 10, 45, 2.5],
      ['Uginanie ramion z hantlami', 3, 10, 10, 1]
    ]],
    ['Nogi', [
      ['Przysiad ze sztangą', 4, 6, 70, 2.5],
      ['Rumuński martwy ciąg', 3, 8, 60, 2.5],
      ['Wypychanie nóg na suwnicy', 3, 12, 120, 5]
    ]]
  ];
  await db.transaction('rw', db.plans, db.planItems, async () => {
    for (const [name, items] of plans) {
      const planId = await db.plans.add({ name, createdAt: new Date().toISOString() } as Plan);
      let order = 0;
      for (const [exName, sets, reps, base, step] of items) {
        const exerciseId = byName(exName);
        if (!exerciseId) continue;
        await db.planItems.add({
          planId: planId as number, exerciseId, order: order++, sets, reps, baseWeight: base, step,
          freq: 'week', restSec: 90, startDate: today
        } as PlanItem);
      }
    }
  });
}

export const ALL_TABLES = ['exercises', 'plans', 'planItems', 'cycles', 'workouts', 'sets', 'measurements'] as const;
