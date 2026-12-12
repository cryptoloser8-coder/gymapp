import Dexie, { type EntityTable } from 'dexie';

// ---- Tabele bazy danych (IndexedDB w przeglądarce) ----

/** Biblioteka: tylko opis ćwiczenia, bez progresji. */
export interface Exercise {
  id: number;
  name: string;
  muscle: string; // główna partia (= muscles[0])
  muscles?: string[]; // wszystkie partie, które ćwiczenie angażuje
  equipment: string;
  custom?: boolean;
  timed?: boolean; // mierzone czasem (np. deska), nie powtórzeniami
  imp?: string; // utworzone przez import
  main?: boolean; // główny bój (★): pokazywany na górze Postępów z rekordem ×1
}

/** Czym mierzysz serię: powtórzeniami albo czasem w sekundach. */
export type SetUnit = 'reps' | 'time';

/** Sprzęt: lista domyślna + dodany przez Ciebie. */
export interface Equipment {
  id: number;
  name: string;
}

export type Feel = 'easy' | 'good' | 'hard' | 'fail';
/** Podsumowanie ćwiczenia po jego skończeniu w treningu. */
export interface ExerciseResult {
  feel?: Feel; // jak poszło
  full?: boolean; // czy wszystkie serie zrobione w pełni
  note?: string;
}

/** Plan / szablon treningu. */
export interface Plan {
  id: number;
  cycleId: number; // trening należy do cyklu
  name: string;
  createdAt: string; // ISO
  archived?: boolean;
}

export type Freq = 'week' | 'session' | 'allsets';
/** weight: dokładaj kg · reps: dokładaj powtórzenia · double: powtórzenia do górnej granicy, potem kg i powrót do dolnej. */
export type ProgMode = 'weight' | 'reps' | 'double';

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
  mode?: ProgMode; // brak = 'weight'
  repStep?: number; // o ile powtórzeń (tryb reps/double), domyślnie 1
  repsMax?: number; // górna granica powtórzeń (tryb double)
  startReps?: number; // powtórzenia na start (np. po skopiowaniu cyklu)
  note?: string; // stała notatka do ćwiczenia w tym planie
  warmup?: string; // opis rozgrzewki (pusty = bez rozgrzewki); na treningu jedna pozycja przed seriami, nie liczy się do serii/tonażu/rekordów
  unit?: SetUnit; // 'time': pola reps/repsMax/repStep/startReps są w sekundach
}

/** Cykl treningowy (blok, np. 3–4 treningi w tygodniu). Zawiera treningi, a te ćwiczenia. */
export interface Cycle {
  id: number;
  name: string;
  perWeek?: number; // ile treningów w tygodniu
  startDate: string; // YYYY-MM-DD
  endDate?: string | null; // YYYY-MM-DD, null = trwa
  note?: string;
  imp?: string; // id importu (cykl ze starych zapisków)
  planId?: number | null; // pole z wersji 1, nieużywane
  goals?: CycleGoals; // cel cyklu (wszystko opcjonalne)
}

/** Wynik: ciężar × powtórzenia (przy ćwiczeniach na czas: sekundy). */
export interface Lift { weight: number; reps: number }
/** Cel pomiaru ciała (np. talia): klucz jak w pomiarach, start bez wpisu = ostatni pomiar do startu cyklu. */
export interface BodyGoal { key: string; start?: number; target?: number }
/** Cel siłowy w cyklu. Start bez wpisu = ciężar startowy z planu cyklu albo ostatni wynik sprzed cyklu, więc nic się nie dubluje. */
export interface LiftGoal { exerciseId: number; target: Lift; start?: Lift }
/**
 * Cel cyklu. Waga startowa bez wpisu = ostatni pomiar sprzed startu cyklu (z historii pomiarów),
 * a obecna = ostatni pomiar w cyklu. Wpisane tu wartości startowe NIE trafiają do historii pomiarów ani rekordów.
 */
export interface CycleGoals {
  weight?: { dir?: WeightGoal; start?: number; target?: number };
  body?: BodyGoal[]; // obwody i BF, np. talia
  lifts?: LiftGoal[];
}

/** Wykonany (lub trwający) trening. */
export interface Workout {
  id: number;
  planId: number;
  cycleId?: number | null;
  name: string;
  startedAt: string; // ISO
  endedAt?: string | null; // null = w toku
  note?: string; // notatka do całego treningu
  exResults?: Record<number, ExerciseResult>; // podsumowanie ćwiczeń w tym treningu (klucz: planItemId)
  exNotes?: Record<number, string>; // stare notatki (wersja 2), przeniesione do exResults
  warmDone?: Record<number, boolean>; // rozgrzewka odhaczona w tym treningu (klucz: planItemId)
  rest?: Record<number, number>; // przerwa zmieniona w trakcie tego treningu (klucz: planItemId, sekundy)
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
  targetReps: number; // przy unit 'time': sekundy
  unit?: SetUnit; // 'time': reps = faktyczny czas w sekundach
  done: boolean;
  doneAt?: string | null;
}

/** Rekord / wynik historyczny wpisany ręcznie (np. 1RM sprzed korzystania z apki). */
export interface PR {
  id: number;
  exerciseId: number;
  date: string; // YYYY-MM-DD
  weight: number; // kg (przy masie ciała: dodatkowy ciężar)
  reps: number; // powtórzenia albo sekundy (unit 'time')
  unit?: SetUnit;
  note?: string;
}

/** Pomiar ciała: dowolne klucze (waga, talia, własne). */
export interface Measurement {
  id: number;
  date: string; // YYYY-MM-DD
  values: Record<string, number>;
  note?: string;
  imp?: string; // id importu, z którego pochodzi pomiar
  impFill?: Record<string, string[]>; // import → klucze dopisane do istniejącego pomiaru
}

/** Cel wagi: redukcja (spadek = dobrze), masa (wzrost = dobrze), utrzymanie. */
export type WeightGoal = 'cut' | 'bulk' | 'keep';
/** Ustawienia (jeden wiersz o stałym id, synchronizowany między urządzeniami). */
export interface Settings {
  id: number;
  restSec?: number; // domyślna przerwa dla nowych ćwiczeń
  restStep?: number; // o ile sekund zmieniają przerwę przyciski −/+ (stoper, plan, trening); domyślnie 15
  weightGoal?: WeightGoal; // tylko wersja 6: od wersji 7 cel wagi jest w cyklu
}
export const SETTINGS_ID = 1;

export const db = new Dexie('dziennik-silowni') as Dexie & {
  exercises: EntityTable<Exercise, 'id'>;
  plans: EntityTable<Plan, 'id'>;
  planItems: EntityTable<PlanItem, 'id'>;
  cycles: EntityTable<Cycle, 'id'>;
  workouts: EntityTable<Workout, 'id'>;
  sets: EntityTable<WorkoutSet, 'id'>;
  measurements: EntityTable<Measurement, 'id'>;
  equipment: EntityTable<Equipment, 'id'>;
  prs: EntityTable<PR, 'id'>;
  settings: EntityTable<Settings, 'id'>;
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

// Wersja 2: hierarchia cykl → treningi. Stare plany trafiają do jednego cyklu.
db.version(2).stores({
  plans: '++id, name, cycleId',
  cycles: '++id, startDate'
}).upgrade(async (tx) => {
  const plans = await tx.table('plans').toArray();
  if (!plans.length) return;
  const cycles = await tx.table('cycles').toArray();
  let cid: number;
  if (cycles.length) {
    cid = cycles.sort((a, b) => b.startDate.localeCompare(a.startDate))[0].id;
  } else {
    const first = plans.map((p) => p.createdAt).sort()[0] ?? new Date().toISOString();
    cid = (await tx.table('cycles').add({ name: 'Cykl 1', startDate: first.slice(0, 10), endDate: null, perWeek: plans.length })) as number;
  }
  await tx.table('plans').toCollection().modify((p) => { if (p.cycleId == null) p.cycleId = cid; });
  await tx.table('workouts').toCollection().modify((w) => { if (w.cycleId == null) w.cycleId = cid; });
});

export const MUSCLES = ['Klatka', 'Plecy', 'Nogi', 'Pośladki', 'Barki', 'Biceps', 'Triceps', 'Przedramiona', 'Ramiona', 'Brzuch', 'Łydki'];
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
  { name: 'Deska', muscle: 'Brzuch', equipment: 'Masa ciała', timed: true }
];

// Wersja 3: kilka partii na ćwiczenie, własny sprzęt, podsumowanie ćwiczenia w treningu.
db.version(3).stores({
  exercises: '++id, name, muscle, *muscles',
  equipment: '++id, &name'
}).upgrade(async (tx) => {
  await tx.table('exercises').toCollection().modify((e) => { if (!e.muscles) e.muscles = [e.muscle]; });
  const used = new Set<string>(EQUIPMENT);
  (await tx.table('exercises').toArray()).forEach((e) => used.add(e.equipment));
  await tx.table('equipment').bulkAdd([...used].map((name) => ({ name })));
  await tx.table('workouts').toCollection().modify((w) => {
    if (!w.exNotes) return;
    const r = { ...(w.exResults ?? {}) };
    for (const [k, v] of Object.entries(w.exNotes as Record<string, string>)) if (v) r[Number(k)] = { ...(r[Number(k)] ?? {}), note: v };
    w.exResults = r;
    delete w.exNotes;
  });
});

/**
 * Rodzaj głównego boju po nazwie (do automatycznego oznaczenia ★): wyciskanie leżąc, przysiad, martwy ciąg, podciąganie.
 * Warianty pomocnicze (rumuński, skos, hantle, bułgarski itd.) nie są głównym bojem.
 */
export function mainKind(name: string): 'bench' | 'squat' | 'dead' | 'pull' | null {
  const n = name.toLowerCase();
  if (/martwy ci[aą]g/.test(n)) return /rumu|prost|sumo na|hantl|jednon|kettl/.test(n) ? null : 'dead';
  if (/przysiad/.test(n)) return /bu[lł]gar|hack|goblet|przedni|jednon|sissy|maszyn|smith/.test(n) ? null : 'squat';
  if (/wyciskanie/.test(n) && /(le[zż][aą]c|[lł]awce p[lł]ask|[lł]awce$|[lł]awce poziom)/.test(n)) return /hantl|skos|w[aą]sk|maszyn|smith/.test(n) ? null : 'bench';
  if (/podci[aą]ganie/.test(n)) return /gum|maszyn|australij|sztangi|kolan/.test(n) ? null : 'pull';
  return null;
}
export const MAIN_ORDER = ['bench', 'squat', 'dead', 'pull'];

// stałe id, żeby te same ćwiczenia miały to samo id na każdym urządzeniu (synchronizacja)
export const seedRows = () => ({
  exercises: SEED_EXERCISES.map((e, i) => ({ ...e, id: i + 1, muscles: [e.muscle], ...(mainKind(e.name) ? { main: true } : {}) })),
  equipment: EQUIPMENT.map((name, i) => ({ id: i + 1, name }))
});

// Wersja 4: ćwiczenia na czas (deska oznaczona jako czasowa).
db.version(4).stores({}).upgrade(async (tx) => {
  await tx.table('exercises').toCollection().modify((e) => { if (e.name === 'Deska' && e.timed == null) e.timed = true; });
  const planks = (await tx.table('exercises').toArray()).filter((e) => e.timed).map((e) => e.id);
  await tx.table('planItems').toCollection().modify((pi) => { if (planks.includes(pi.exerciseId) && !pi.unit) pi.unit = 'time'; });
});

// Wersja 5: rekordy i wyniki historyczne wpisane ręcznie.
db.version(5).stores({ prs: '++id, exerciseId, date' });

// Wersja 6: ustawienia (domyślna przerwa, cel wagi) w bazie, żeby się synchronizowały. Przerwa przenoszona z przeglądarki.
db.version(6).stores({ settings: 'id' }).upgrade(async (tx) => {
  const rest = Number(localStorage.getItem('rest-default')) || 0;
  if (rest) await tx.table('settings').put({ id: SETTINGS_ID, restSec: rest });
});

db.on('populate', async (tx) => {
  const s = seedRows();
  await tx.table('exercises').bulkAdd(s.exercises);
  await tx.table('equipment').bulkAdd(s.equipment);
});

/** Przykładowe plany z makiety (wczytywane na życzenie z pustego ekranu). */
export async function loadSamplePlans() {
  const ex = await db.exercises.toArray();
  const byName = (n: string) => ex.find((e) => e.name === n)?.id;
  const d = new Date();
  const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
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
  return db.transaction('rw', db.plans, db.planItems, db.cycles, async () => {
    const cycleId = (await db.cycles.add({ name: 'Push / Pull / Nogi', perWeek: 3, startDate: today, endDate: null } as Cycle)) as number;
    for (const [name, items] of plans) {
      const planId = await db.plans.add({ cycleId, name, createdAt: new Date().toISOString() } as Plan);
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
    return cycleId;
  });
}

// Wersja 7: cel wagi przeniesiony z ustawień do cyklu (trwające cykle dostają kierunek z ustawień).
db.version(7).stores({}).upgrade(async (tx) => {
  const st = await tx.table('settings').get(SETTINGS_ID);
  const dir = st?.weightGoal as WeightGoal | undefined;
  if (!dir) return;
  await tx.table('cycles').toCollection().modify((c: Cycle) => {
    if (c.endDate) return;
    if (c.goals?.weight?.dir) return;
    c.goals = { ...(c.goals ?? {}), weight: { ...(c.goals?.weight ?? {}), dir } };
  });
  await tx.table('settings').update(SETTINGS_ID, { weightGoal: undefined });
});

// Wersja 8: główne boje (★). Oznaczane automatycznie po nazwie: po jednym ćwiczeniu na bój (to z największą liczbą serii).
// Nic nie jest usuwane ani zmieniane poza dopisaniem pola „main”; jeśli coś już jest oznaczone, migracja niczego nie rusza.
db.version(8).stores({}).upgrade(async (tx) => {
  const ex = (await tx.table('exercises').toArray()) as Exercise[];
  if (ex.some((e) => e.main)) return;
  const sets = (await tx.table('sets').toArray()) as WorkoutSet[];
  const count = new Map<number, number>();
  sets.forEach((s) => count.set(s.exerciseId, (count.get(s.exerciseId) ?? 0) + 1));
  const pick = new Map<string, Exercise>();
  for (const e of ex) {
    const k = mainKind(e.name);
    if (!k) continue;
    const cur = pick.get(k);
    if (!cur || (count.get(e.id) ?? 0) > (count.get(cur.id) ?? 0)) pick.set(k, e);
  }
  const ids = new Set([...pick.values()].map((e) => e.id));
  if (ids.size) await tx.table('exercises').toCollection().modify((e: Exercise & { _u?: number }) => { if (ids.has(e.id)) { e.main = true; e._u = Date.now(); } }); // _u: zmiana pójdzie do chmury
});

export const ALL_TABLES = ['exercises', 'equipment', 'plans', 'planItems', 'cycles', 'workouts', 'sets', 'measurements', 'prs', 'settings'] as const;
