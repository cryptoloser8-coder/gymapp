import type { Cycle, Exercise, Freq, Measurement, Plan, PlanItem, Workout, WorkoutSet } from './db';

// ---------- formatowanie ----------
const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const DAYS = ['Nd', 'Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob'];
const DAYS_LONG = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const MON_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

export const num = (w: number) => String(Math.round(w * 100) / 100).replace('.', ',');
export const parseNum = (s: string) => {
  const v = parseFloat(String(s).replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
};
export const isBw = (e?: Exercise) => e?.equipment === 'Masa ciała';
export const fmtW = (w: number, bw?: boolean) => (bw ? (w ? '+' + num(w) + ' kg' : 'Masa ciała') : num(w) + ' kg');
export const toDate = (s: string) => new Date(s.length <= 10 ? s + 'T12:00:00' : s);
export const fmtD = (d: Date | string, year = false) => {
  const x = typeof d === 'string' ? toDate(d) : d;
  return x.getDate() + ' ' + MON[x.getMonth()] + (year ? ' ' + x.getFullYear() : '');
};
export const fmtDay = (d: Date | string) => {
  const x = typeof d === 'string' ? toDate(d) : d;
  return DAYS[x.getDay()] + ', ' + fmtD(x);
};
export const fmtLong = (d = new Date()) => DAYS_LONG[d.getDay()] + ', ' + d.getDate() + ' ' + MON_GEN[d.getMonth()];
export const fmtLongY = (d = new Date()) => d.getDate() + ' ' + MON_GEN[d.getMonth()] + ' ' + d.getFullYear();
export const todayStr = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
export const dayOf = (iso: string) => {
  const d = new Date(iso);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
export const pluralSets = (n: number) => n + (n === 1 ? ' seria' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? ' serie' : ' serii');
export const pluralEx = (n: number) => n + (n === 1 ? ' ćwiczenie' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? ' ćwiczenia' : ' ćwiczeń');
export const pluralWorkouts = (n: number) => n + (n === 1 ? ' trening' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? ' treningi' : ' treningów');
export const duration = (a: string, b?: string | null) => {
  const ms = (b ? new Date(b) : new Date()).getTime() - new Date(a).getTime();
  return Math.max(0, Math.round(ms / 60000));
};
export const clock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(r).padStart(2, '0');
};
export const abbr = (name: string) => name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export const FREQ_OPTIONS: [Freq, string][] = [['week', 'Co tydzień'], ['session', 'Co trening'], ['allsets', 'Gdy zrobię wszystkie serie']];
export const FREQ_TXT: Record<Freq, string> = { week: 'co tydzień', session: 'co trening', allsets: 'gdy zrobisz wszystkie serie' };
export const STEPS = [1, 1.25, 2.5, 5, 0];
export const ruleTxt = (pi: Pick<PlanItem, 'step' | 'freq'>) => (pi.step ? '+' + num(pi.step) + ' kg ' + FREQ_TXT[pi.freq] : 'Bez progresji');

// ---------- progresja ----------

export interface Session {
  workoutId: number;
  date: string; // ISO
  weight: number; // najcięższy zrobiony ciężar
  reps: number;
  setsDone: number;
  setsTotal: number;
  allDone: boolean;
  volume: number;
  e1rm: number;
}

/** Sesje danego ćwiczenia w planie, z zakończonych treningów, od najstarszej. */
export function sessionsFor(planItemId: number, sets: WorkoutSet[], workouts: Map<number, Workout>): Session[] {
  const byW = new Map<number, WorkoutSet[]>();
  for (const s of sets) {
    if (s.planItemId !== planItemId) continue;
    const w = workouts.get(s.workoutId);
    if (!w || !w.endedAt) continue;
    if (!byW.has(s.workoutId)) byW.set(s.workoutId, []);
    byW.get(s.workoutId)!.push(s);
  }
  return [...byW.entries()].map(([wid, arr]) => sessionFromSets(wid, workouts.get(wid)!.startedAt, arr))
    .filter((s) => s.setsDone > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function sessionFromSets(workoutId: number, date: string, arr: WorkoutSet[]): Session {
  const done = arr.filter((s) => s.done);
  const top = done.reduce((m, s) => Math.max(m, s.weight), 0);
  const topReps = done.filter((s) => s.weight === top).reduce((m, s) => Math.max(m, s.reps), 0);
  return {
    workoutId, date,
    weight: done.length ? top : arr[0]?.weight ?? 0,
    reps: topReps,
    setsDone: done.length,
    setsTotal: arr.length,
    allDone: done.length === arr.length && done.every((s) => s.reps >= s.targetReps),
    volume: done.reduce((a, s) => a + s.weight * s.reps, 0),
    e1rm: done.reduce((m, s) => Math.max(m, epley(s.weight, s.reps)), 0)
  };
}

export const epley = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30));

/** Ciężar na dziś wg reguły progresji ustawionej w planie. */
export function targetWeight(pi: PlanItem, sessions: Session[], now = new Date()): number {
  if (!sessions.length) return pi.baseWeight;
  const last = sessions[sessions.length - 1];
  if (!pi.step) return last.weight;
  if (pi.freq === 'session') return last.weight + pi.step;
  if (pi.freq === 'allsets') return last.allDone ? last.weight + pi.step : last.weight;
  // co tydzień: podnieś, jeśli od pierwszej sesji na obecnym ciężarze minęło >= 6 dni
  let firstAt = last;
  for (let i = sessions.length - 1; i >= 0 && sessions[i].weight === last.weight; i--) firstAt = sessions[i];
  const days = (now.getTime() - new Date(firstAt.date).getTime()) / 864e5;
  return days >= 6 ? last.weight + pi.step : last.weight;
}

/** Kiedy będzie następny skok ciężaru (opis). */
export function nextStepTxt(pi: PlanItem, sessions: Session[]) {
  if (!pi.step) return 'stały ciężar';
  if (pi.freq === 'session') return 'po następnym treningu';
  if (pi.freq === 'allsets') return 'gdy zrobisz wszystkie serie';
  if (!sessions.length) return 'za tydzień';
  const last = sessions[sessions.length - 1];
  let firstAt = last;
  for (let i = sessions.length - 1; i >= 0 && sessions[i].weight === last.weight; i--) firstAt = sessions[i];
  const d = new Date(new Date(firstAt.date).getTime() + 7 * 864e5);
  return 'od ' + fmtD(d);
}

// ---------- zakres postępu: całość / plan / cykl ----------

export type Scope = { kind: 'all' } | { kind: 'plan'; id: number } | { kind: 'cycle'; id: number };

export interface ScopeInfo {
  label: string;
  from?: string; // YYYY-MM-DD
  to?: string | null;
  workoutIds: Set<number>;
}

export function resolveScope(scope: Scope, workouts: Workout[], plans: Plan[], cycles: Cycle[]): ScopeInfo {
  const finished = workouts.filter((w) => w.endedAt);
  if (scope.kind === 'plan') {
    const p = plans.find((x) => x.id === scope.id);
    const ws = finished.filter((w) => w.planId === scope.id);
    const from = ws.length ? dayOf(ws.map((w) => w.startedAt).sort()[0]) : p ? dayOf(p.createdAt) : undefined;
    return { label: p?.name ?? 'Plan', from, to: null, workoutIds: new Set(ws.map((w) => w.id)) };
  }
  if (scope.kind === 'cycle') {
    const c = cycles.find((x) => x.id === scope.id);
    if (!c) return { label: 'Cykl', workoutIds: new Set() };
    const ws = finished.filter((w) => inCycle(w, c, plans));
    return { label: c.name, from: c.startDate, to: c.endDate ?? null, workoutIds: new Set(ws.map((w) => w.id)) };
  }
  return { label: 'Całość', workoutIds: new Set(finished.map((w) => w.id)) };
}

export function inCycle(w: Workout, c: Cycle, plans?: Plan[]) {
  if (w.cycleId != null) return w.cycleId === c.id;
  return plans?.find((p) => p.id === w.planId)?.cycleId === c.id;
}

/** Trwający cykl (wg dat); gdy brak, ostatnio rozpoczęty. */
export function activeCycle(cycles: Cycle[]) {
  const t = todayStr();
  const sorted = [...cycles].sort((a, b) => b.startDate.localeCompare(a.startDate) || b.id - a.id);
  return sorted.find((c) => c.startDate <= t && (!c.endDate || c.endDate >= t)) ?? sorted.find((c) => !c.endDate) ?? sorted[0];
}
export const isCycleOpen = (c: Cycle) => !c.endDate || c.endDate >= todayStr();

export interface ExerciseProgress {
  exerciseId: number;
  sessions: Session[];
  first: Session;
  last: Session;
  best: Session;
  gain: number;
  e1rmGain: number;
}

/** Postęp siłowy per ćwiczenie w danym zakresie (wszystkie plany razem). */
export function strengthProgress(sets: WorkoutSet[], workouts: Workout[], scope: ScopeInfo): ExerciseProgress[] {
  const wmap = new Map(workouts.map((w) => [w.id, w]));
  const byEx = new Map<number, Map<number, WorkoutSet[]>>();
  for (const s of sets) {
    if (!scope.workoutIds.has(s.workoutId)) continue;
    if (!byEx.has(s.exerciseId)) byEx.set(s.exerciseId, new Map());
    const m = byEx.get(s.exerciseId)!;
    if (!m.has(s.workoutId)) m.set(s.workoutId, []);
    m.get(s.workoutId)!.push(s);
  }
  const out: ExerciseProgress[] = [];
  for (const [exerciseId, m] of byEx) {
    const sessions = [...m.entries()].map(([wid, arr]) => sessionFromSets(wid, wmap.get(wid)!.startedAt, arr))
      .filter((s) => s.setsDone > 0).sort((a, b) => a.date.localeCompare(b.date));
    if (!sessions.length) continue;
    const first = sessions[0], last = sessions[sessions.length - 1];
    const best = sessions.reduce((a, b) => (b.weight > a.weight ? b : a));
    out.push({ exerciseId, sessions, first, last, best, gain: last.weight - first.weight, e1rmGain: last.e1rm - first.e1rm });
  }
  return out.sort((a, b) => b.sessions.length - a.sessions.length);
}

export const MEASURE_KEYS: [string, string, string][] = [
  ['waga', 'Waga', 'kg'], ['talia', 'Talia', 'cm'], ['klatka', 'Klatka', 'cm'],
  ['biceps', 'Biceps', 'cm'], ['udo', 'Udo', 'cm'], ['biodra', 'Biodra', 'cm']
];

export function measureKeys(meas: Measurement[]): [string, string, string][] {
  const known = new Set(MEASURE_KEYS.map((k) => k[0]));
  const extra = new Set<string>();
  meas.forEach((m) => Object.keys(m.values).forEach((k) => { if (!known.has(k)) extra.add(k); }));
  return MEASURE_KEYS.concat([...extra].map((k) => [k, k.charAt(0).toUpperCase() + k.slice(1), 'cm'] as [string, string, string]));
}

export function measInScope(meas: Measurement[], scope: ScopeInfo) {
  return meas.filter((m) => (!scope.from || m.date >= scope.from) && (!scope.to || m.date <= scope.to))
    .sort((a, b) => a.date.localeCompare(b.date));
}
