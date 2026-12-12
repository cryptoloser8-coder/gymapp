import type { Cycle, Exercise, ExerciseResult, Lift, LiftGoal, PR, SetUnit, Feel, Freq, Measurement, Plan, PlanItem, ProgMode, WeightGoal, Workout, WorkoutSet } from './db';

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
export const musclesOf = (e?: Exercise) => (e ? (e.muscles?.length ? e.muscles : [e.muscle]) : []);
export const exMeta = (e?: Exercise) => (e ? musclesOf(e).join(', ') + ' · ' + e.equipment : '');
export const FEEL_OPTIONS: [Feel, string][] = [['easy', 'Lekko'], ['good', 'Dobrze'], ['hard', 'Ciężko'], ['fail', 'Za ciężko']];
export const FEEL_TXT: Record<Feel, string> = { easy: 'lekko', good: 'dobrze', hard: 'ciężko', fail: 'za ciężko' };
/** Krótki opis wyniku ćwiczenia, np. „dobrze · pełne serie · notatka”. */
export function resultTxt(r?: ExerciseResult, withNote = true) {
  if (!r) return '';
  return [r.feel ? FEEL_TXT[r.feel] : '', r.full === true ? 'pełne serie' : r.full === false ? 'nie wszystkie serie w pełni' : '', withNote ? r.note ?? '' : '']
    .filter(Boolean).join(' · ');
}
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
export const MODE_OPTIONS: [ProgMode, string][] = [['weight', 'Ciężar (kg)'], ['reps', 'Powtórzenia'], ['double', 'Powtórzenia, potem kg']];
export const modeOptions = (unit?: SetUnit): [ProgMode, string][] =>
  unit === 'time' ? [['weight', 'Ciężar (kg)'], ['reps', 'Czas'], ['double', 'Czas, potem kg']] : MODE_OPTIONS;
/** Czas serii: 45 s, 1:30 min. */
export const fmtSec = (sec: number) => (sec < 60 ? sec + ' s' : Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') + ' min');
/** Powtórzenia albo czas, zależnie od jednostki: „8” lub „45 s”. */
export const fmtAmt = (n: number, unit?: SetUnit) => (unit === 'time' ? fmtSec(n) : String(n));
/** Krok powtórzeń/czasu: „+1 powt.” lub „+5 s”. */
export const fmtStep = (n: number, unit?: SetUnit) => (unit === 'time' ? '+' + n + ' s' : '+' + n + ' powt.');
export const repsWord = (n: number) => (n === 1 ? 'powtórzenie' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'powtórzenia' : 'powtórzeń');
type RuleFields = Pick<PlanItem, 'step' | 'freq' | 'reps'> & Partial<Pick<PlanItem, 'mode' | 'repStep' | 'repsMax' | 'unit'>>;
export function ruleTxt(pi: RuleFields) {
  const mode = pi.mode ?? 'weight';
  const rs = pi.repStep || 1;
  if (mode === 'reps') return fmtStep(rs, pi.unit) + ' ' + FREQ_TXT[pi.freq];
  if (mode === 'double') return fmtStep(rs, pi.unit) + ' do ' + fmtAmt(pi.repsMax ?? pi.reps, pi.unit) + ', potem +' + num(pi.step) + ' kg';
  return pi.step ? '+' + num(pi.step) + ' kg ' + FREQ_TXT[pi.freq] : 'Bez progresji';
}

/** Krótki opis progresji do etykiety: „+2,5 kg / tydz.”, „+1 powt. / trening”. */
export function ruleShort(pi: RuleFields) {
  const mode = pi.mode ?? 'weight';
  const when = pi.freq === 'week' ? ' / tydz.' : pi.freq === 'session' ? ' / trening' : ' po pełnych seriach';
  if (mode === 'reps') return fmtStep(pi.repStep || 1, pi.unit) + when;
  if (mode === 'double') return fmtAmt(pi.reps, pi.unit) + '–' + fmtAmt(pi.repsMax ?? pi.reps, pi.unit) + ', potem +' + num(pi.step) + ' kg';
  return pi.step ? '+' + num(pi.step) + ' kg' + when : 'bez progresji';
}

// ---------- progresja ----------

export interface Session {
  workoutId: number;
  date: string; // ISO
  weight: number; // najcięższy zrobiony ciężar
  reps: number; // przy timed: sekundy
  targetReps: number; // zaplanowane powtórzenia (lub sekundy) w tej sesji
  timed: boolean;
  setsDone: number;
  setsTotal: number;
  allDone: boolean;
  result?: ExerciseResult;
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
  return [...byW.entries()].map(([wid, arr]) => sessionFromSets(wid, workouts.get(wid)!.startedAt, arr, workouts.get(wid)!.exResults?.[planItemId]))
    .filter((s) => s.setsDone > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Wszystkie sesje ćwiczenia ze wszystkich planów i cykli (także z planów, z których je usunięto), od najstarszej. */
export function exerciseSessions(exerciseId: number, sets: WorkoutSet[], workouts: Map<number, Workout>): (Session & { planItemId: number; planId: number })[] {
  const byW = new Map<number, WorkoutSet[]>();
  for (const s of sets) {
    if (s.exerciseId !== exerciseId) continue;
    const w = workouts.get(s.workoutId);
    if (!w || !w.endedAt) continue;
    if (!byW.has(s.workoutId)) byW.set(s.workoutId, []);
    byW.get(s.workoutId)!.push(s);
  }
  return [...byW.entries()].map(([wid, arr]) => {
    const w = workouts.get(wid)!;
    return { ...sessionFromSets(wid, w.startedAt, arr, w.exResults?.[arr[0].planItemId]), planItemId: arr[0].planItemId, planId: w.planId };
  }).filter((s) => s.setsDone > 0).sort((a, b) => a.date.localeCompare(b.date));
}

export function sessionFromSets(workoutId: number, date: string, arr: WorkoutSet[], result?: ExerciseResult): Session {
  const done = arr.filter((s) => s.done);
  // dodatkowa próba na 1 powtórzenie (test maksa) obok zwykłych serii nie jest ciężarem roboczym treningu
  const planned = arr.reduce((m, s) => Math.max(m, s.targetReps), 0);
  const multi = done.filter((s) => s.reps >= 2);
  const work = arr[0]?.unit !== 'time' && planned > 1 && multi.length ? multi : done;
  const top = work.reduce((m, s) => Math.max(m, s.weight), 0);
  const topReps = work.filter((s) => s.weight === top).reduce((m, s) => Math.max(m, s.reps), 0);
  return {
    workoutId, date,
    weight: done.length ? top : arr[0]?.weight ?? 0,
    reps: topReps,
    timed: arr[0]?.unit === 'time',
    targetReps: arr.reduce((m, s) => Math.max(m, s.targetReps), 0),
    setsDone: done.length,
    setsTotal: arr.length,
    // „pełne serie”: wszystkie odhaczone z docelowymi powtórzeniami, chyba że zaznaczysz, że nie
    allDone: done.length === arr.length && done.every((s) => s.reps >= s.targetReps) && result?.full !== false,
    result,
    volume: done.reduce((a, s) => a + s.weight * s.reps, 0),
    e1rm: arr[0]?.unit === 'time' ? 0 : done.reduce((m, s) => Math.max(m, epley(s.weight, s.reps)), 0)
  };
}

export const epley = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30));

export interface Target { weight: number; reps: number; }

/** Czy reguła „kiedy” każe dziś zrobić krok progresji. */
function triggered(pi: PlanItem, sessions: Session[], now: Date) {
  const last = sessions[sessions.length - 1];
  if (last.result?.full === false || last.result?.feel === 'fail') return false; // nie podnosimy po niepełnym ćwiczeniu
  // niezrobione serie albo mniej powtórzeń niż cel też blokują krok (chyba że w podsumowaniu zaznaczysz „Tak, wszystkie”)
  if (!last.allDone && last.result?.full !== true) return false;
  if (pi.freq === 'session') return true;
  if (pi.freq === 'allsets') return last.allDone || last.result?.full === true;
  // co tydzień: od pierwszej sesji na obecnym ciężarze i powtórzeniach minęło >= 6 dni
  return (now.getTime() - new Date(firstAtCurrent(sessions).date).getTime()) / 864e5 >= 6;
}
function firstAtCurrent(sessions: Session[]) {
  const last = sessions[sessions.length - 1];
  let f = last;
  for (let i = sessions.length - 1; i >= 0 && sessions[i].weight === last.weight && sessions[i].targetReps === last.targetReps; i--) f = sessions[i];
  return f;
}

/** Ciężar i powtórzenia na dziś wg reguły progresji ustawionej w planie. */
export function target(pi: PlanItem, sessions: Session[], now = new Date()): Target {
  const mode = pi.mode ?? 'weight';
  const minReps = pi.reps;
  if (!sessions.length) return { weight: pi.baseWeight, reps: mode === 'weight' ? pi.reps : pi.startReps ?? pi.reps };
  const last = sessions[sessions.length - 1];
  const lw = last.weight, lr = last.targetReps || pi.reps;
  const rs = pi.repStep || 1;
  if (mode === 'weight') {
    if (!pi.step) return { weight: lw, reps: pi.reps };
    return { weight: triggered(pi, sessions, now) ? lw + pi.step : lw, reps: pi.reps };
  }
  if (!triggered(pi, sessions, now)) return { weight: lw, reps: lr };
  if (mode === 'reps') return { weight: lw, reps: lr + rs };
  // podwójna progresja
  const max = Math.max(pi.repsMax ?? minReps, minReps);
  if (lr + rs <= max) return { weight: lw, reps: lr + rs };
  return { weight: lw + pi.step, reps: minReps };
}
export const targetWeight = (pi: PlanItem, sessions: Session[], now = new Date()) => target(pi, sessions, now).weight;

/** Następny krok po dzisiejszym treningu (zakładając, że go zaliczysz). */
export function nextTarget(pi: PlanItem, cur: Target): Target {
  const mode = pi.mode ?? 'weight';
  const rs = pi.repStep || 1;
  if (mode === 'weight') return { weight: cur.weight + pi.step, reps: cur.reps };
  if (mode === 'reps') return { weight: cur.weight, reps: cur.reps + rs };
  const max = Math.max(pi.repsMax ?? pi.reps, pi.reps);
  return cur.reps + rs <= max ? { weight: cur.weight, reps: cur.reps + rs } : { weight: cur.weight + pi.step, reps: pi.reps };
}

/** Kiedy będzie następny krok (opis). */
export function nextStepTxt(pi: PlanItem, sessions: Session[]) {
  if ((pi.mode ?? 'weight') === 'weight' && !pi.step) return 'stały ciężar';
  if (pi.freq === 'session') return 'po następnym treningu';
  if (pi.freq === 'allsets') return 'gdy zrobisz wszystkie serie';
  if (!sessions.length) return 'za tydzień';
  const d = new Date(new Date(firstAtCurrent(sessions).date).getTime() + 7 * 864e5);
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
/** Który tydzień cyklu trwa dziś (albo w dniu zakończenia), licząc od 1. */
export function weekOfCycle(c: Cycle, day = todayStr()) {
  const end = c.endDate && c.endDate < day ? c.endDate : day;
  return Math.max(1, Math.floor((toDate(end).getTime() - toDate(c.startDate).getTime()) / (7 * 864e5)) + 1);
}
/** Dni bieżącego tygodnia (od poniedziałku) jako YYYY-MM-DD. */
export function weekDays(now = new Date()) {
  const mon = new Date(now); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  return [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return dayOf(d.toISOString()); });
}
/** Ile dni minęło od danego dnia (YYYY-MM-DD). */
export const daysSince = (day: string) => Math.round((toDate(todayStr()).getTime() - toDate(day).getTime()) / 864e5);
export const agoTxt = (n: number) => (n <= 0 ? 'dziś' : n === 1 ? 'wczoraj' : n + ' dni temu');

export interface ExerciseProgress {
  exerciseId: number;
  sessions: Session[];
  first: Session;
  last: Session;
  best: Session;
  gain: number;
  e1rmGain: number;
  timed: boolean;
  timeGain: number; // sekundy (ćwiczenia na czas)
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
    const sessions = [...m.entries()].map(([wid, arr]) => sessionFromSets(wid, wmap.get(wid)!.startedAt, arr, wmap.get(wid)!.exResults?.[arr[0].planItemId]))
      .filter((s) => s.setsDone > 0).sort((a, b) => a.date.localeCompare(b.date));
    if (!sessions.length) continue;
    const first = sessions[0], last = sessions[sessions.length - 1];
    const best = sessions.reduce((a, b) => (b.weight > a.weight ? b : a));
    out.push({ exerciseId, sessions, first, last, best, gain: last.weight - first.weight, e1rmGain: last.e1rm - first.e1rm, timed: last.timed, timeGain: last.timed ? last.reps - first.reps : 0 });
  }
  return out.sort((a, b) => b.sessions.length - a.sessions.length);
}

export const MEASURE_KEYS: [string, string, string][] = [
  ['waga', 'Waga', 'kg'], ['talia', 'Talia', 'cm'], ['klatka', 'Klatka', 'cm'],
  ['biceps', 'Biceps', 'cm'], ['udo', 'Udo', 'cm'], ['biodra', 'Biodra', 'cm'], ['bf', 'Tkanka tłuszczowa (BF)', '%']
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

// ---------- rekordy (ręczne wyniki historyczne + serie z treningów) ----------

export interface Effort {
  date: string; // ISO albo YYYY-MM-DD
  weight: number;
  reps: number; // powtórzenia albo sekundy
  timed: boolean;
  e1rm: number;
  source: 'manual' | 'workout';
  prId?: number;
  workoutId?: number;
  note?: string;
}

/** Wszystkie wysiłki w ćwiczeniu: zrobione serie i ręcznie wpisane wyniki. */
export function effortsFor(exerciseId: number, sets: WorkoutSet[], workouts: Map<number, Workout>, prs: PR[], openWorkoutId?: number): Effort[] {
  const out: Effort[] = [];
  for (const s of sets) {
    if (s.exerciseId !== exerciseId || !s.done) continue;
    const w = workouts.get(s.workoutId);
    if (!w || (!w.endedAt && w.id !== openWorkoutId)) continue;
    const timed = s.unit === 'time';
    out.push({ date: w.startedAt, weight: s.weight, reps: s.reps, timed, e1rm: timed ? 0 : epley(s.weight, s.reps), source: 'workout', workoutId: w.id });
  }
  for (const p of prs) {
    if (p.exerciseId !== exerciseId) continue;
    const timed = p.unit === 'time';
    out.push({ date: p.date, weight: p.weight, reps: p.reps, timed, e1rm: timed ? 0 : epley(p.weight, p.reps), source: 'manual', prId: p.id, note: p.note });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export const RM_REPS = [1, 3, 5, 8, 10];

export interface Records {
  e1rm?: Effort; // najwyższy szacowany 1RM
  rm: { reps: number; best?: Effort }[]; // najcięższy ciężar na co najmniej N powtórzeń
  maxReps?: Effort; // najwięcej powtórzeń (np. podciąganie bez obciążenia)
  maxTime?: Effort; // najdłuższy czas (ćwiczenia na czas)
  timed: boolean;
}

export function recordsOf(efforts: Effort[]): Records {
  const timed = efforts.length > 0 && efforts.every((e) => e.timed);
  const lift = efforts.filter((e) => !e.timed);
  const better = (a: Effort | undefined, b: Effort, key: (e: Effort) => number) => (!a || key(b) > key(a) ? b : a);
  let e1rm: Effort | undefined, maxReps: Effort | undefined, maxTime: Effort | undefined;
  for (const e of lift) { e1rm = better(e1rm, e, (x) => x.e1rm); maxReps = better(maxReps, e, (x) => x.reps); }
  for (const e of efforts.filter((x) => x.timed)) maxTime = better(maxTime, e, (x) => x.reps * 1000 + x.weight);
  const rm = RM_REPS.map((n) => {
    let best: Effort | undefined;
    for (const e of lift) if (e.reps >= n) best = better(best, e, (x) => x.weight);
    return { reps: n, best };
  });
  return { e1rm, rm, maxReps, maxTime, timed };
}

// ---- rekordy faktyczne (bez szacowania): rekord ×1 i rekord w serii ----

const covers = (a: Effort, b: Effort) => a.timed === b.timed && a.weight >= b.weight - 1e-9 && a.reps >= b.reps;

/** Rekord ×1: największy ciężar faktycznie podniesiony na jedno powtórzenie (z treningu albo wpisany), opcjonalnie w zakresie dat. */
export function oneRepBest(efforts: Effort[], from?: string, to?: string | null): Effort | undefined {
  let best: Effort | undefined;
  for (const e of efforts) {
    if (e.timed || e.reps !== 1 || e.weight <= 0) continue;
    const d = e.date.slice(0, 10);
    if ((from && d < from) || (to && d > to)) continue;
    if (!best || e.weight > best.weight + 1e-9) best = e;
  }
  return best;
}

/** Rekord w serii: najcięższa seria na co najmniej 2 powtórzenia (przy równym ciężarze więcej powtórzeń); masa ciała bez obciążenia: najwięcej powtórzeń; na czas: najdłużej. */
export function seriesBest(efforts: Effort[], from?: string, to?: string | null): Effort | undefined {
  let best: Effort | undefined;
  for (const e of efforts) {
    const d = e.date.slice(0, 10);
    if ((from && d < from) || (to && d > to)) continue;
    if (!e.timed && e.reps < 2) continue;
    if (!best) { best = e; continue; }
    if (e.timed !== best.timed) { if (!e.timed) best = e; continue; }
    if (e.timed ? e.reps > best.reps || (e.reps === best.reps && e.weight > best.weight)
      : e.weight > best.weight + 1e-9 || (Math.abs(e.weight - best.weight) < 1e-9 && e.reps > best.reps)) best = e;
  }
  return best;
}

/** Wynik do pokazania: „85 kg × 5”, „+7,5 kg × 8”, „12 powt.”, „2:40 min”. */
export function fmtEffort(e: Pick<Effort, 'weight' | 'reps' | 'timed'>, bw?: boolean) {
  if (e.timed) return fmtSec(e.reps) + (e.weight ? ' z +' + num(e.weight) + ' kg' : '');
  if (bw && !e.weight) return e.reps + ' powt.';
  return fmtW(e.weight, bw) + ' × ' + e.reps;
}

export interface RecordEvent {
  e: Effort;
  kind: 'weight' | 'reps' | 'time' | 'manual';
  prev?: Effort; // poprzedni najlepszy wynik na tym samym lub większym ciężarze (albo poprzedni najcięższy)
}

/**
 * Rekordy w kolejności dat: serie, których NIGDY wcześniej nie zrobiłeś, czyli większy ciężar niż kiedykolwiek
 * albo więcej powtórzeń (dłuższy czas) na tym samym lub większym ciężarze. Liczy się cała historia razem z wynikami wpisanymi.
 * Dochodzenie do starych ciężarów w nowym cyklu nie jest rekordem. Jeden (najlepszy) rekord na trening.
 * Pierwszy trening ćwiczenia nie jest rekordem; wynik wpisany ręcznie jest, jeśli nic go nie przebija.
 */
export function recordEvents(efforts: Effort[]): RecordEvent[] {
  const out: RecordEvent[] = [];
  let front: Effort[] = []; // dotychczasowe wyniki, których nic nie przebija
  const add = (e: Effort) => { if (front.some((f) => covers(f, e))) return; front = front.filter((f) => !covers(e, f)); front.push(e); };
  let i = 0;
  while (i < efforts.length) {
    const first = efforts[i];
    let j = i + 1;
    if (first.source === 'workout') while (j < efforts.length && efforts[j].source === 'workout' && efforts[j].workoutId === first.workoutId) j++;
    const group = efforts.slice(i, j);
    const fresh = group.filter((e) => (e.timed ? e.reps > 0 : e.weight > 0 || e.reps > 0) && !front.some((f) => covers(f, e)));
    const same = front.filter((f) => f.timed === first.timed);
    if (fresh.length && (first.source === 'manual' || same.length)) {
      const top = fresh.reduce((a, b) => (b.weight > a.weight + 1e-9 || (Math.abs(b.weight - a.weight) < 1e-9 && b.reps > a.reps) ? b : a));
      const maxW = same.reduce((m, f) => Math.max(m, f.weight), -1);
      const atW = same.filter((f) => f.weight >= top.weight - 1e-9).reduce<Effort | undefined>((a, f) => (!a || f.reps > a.reps ? f : a), undefined);
      const heaviest = same.reduce<Effort | undefined>((a, f) => (!a || f.weight > a.weight || (f.weight === a.weight && f.reps > a.reps) ? f : a), undefined);
      out.push({ e: top, kind: first.source === 'manual' && !same.length ? 'manual' : top.timed ? 'time' : top.weight > maxW + 1e-9 ? 'weight' : 'reps', prev: atW ?? heaviest });
    }
    group.forEach(add);
    i = j;
  }
  return out;
}

/** Czy w tym treningu padł rekord (seria nigdy wcześniej niezrobiona). */
export function newRecordsIn(workoutId: number, exerciseId: number, efforts: Effort[]) {
  void exerciseId;
  if (!efforts.some((e) => e.workoutId === workoutId)) return false;
  return recordEvents(efforts).some((r) => r.e.workoutId === workoutId);
}

/**
 * Plany z danym ćwiczeniem, od najważniejszego: aktywny cykl, potem trwające, potem zakończone (np. import ze starych zapisków)
 * od najnowszego startu; archiwalne plany na końcu.
 */
export function rankPlanItems(items: PlanItem[], plans: Plan[], cycles: Cycle[]) {
  const ac = activeCycle(cycles);
  const info = (i: PlanItem) => {
    const p = plans.find((x) => x.id === i.planId);
    const c = cycles.find((x) => x.id === p?.cycleId);
    const rank = p?.archived ? 3 : c && c.id === ac?.id ? 0 : c && isCycleOpen(c) ? 1 : 2;
    return { rank, start: c?.startDate ?? '' };
  };
  return [...items].sort((a, b) => {
    const A = info(a), B = info(b);
    return A.rank - B.rank || B.start.localeCompare(A.start) || b.id - a.id;
  });
}

// ---------- cele cyklu ----------
// Wartości startowe i obecne liczone są z historii (pomiary, serie, wyniki wpisane), więc nic się nie dubluje.

export const GOAL_TXT: Record<WeightGoal, string> = { cut: 'Redukcja', bulk: 'Masa', keep: 'Utrzymanie' };

export interface WeightGoalStatus {
  dir?: WeightGoal;
  start?: { v: number; date?: string; auto: boolean };
  cur?: { v: number; date: string };
  target?: number;
  pct?: number; // 0..1, droga od startu do celu
}

/** Ostatni pomiar danego klucza (domyślnie waga) do danego dnia włącznie. */
export function weightAt(meas: Measurement[], day: string, key = 'waga') {
  let r: { v: number; date: string } | undefined;
  for (const m of meas) if (m.values[key] != null && m.date <= day && (!r || m.date >= r.date)) r = { v: m.values[key], date: m.date };
  return r;
}

/** Postęp celu pomiaru w cyklu: start (wpisany albo ostatni pomiar do startu cyklu), teraz (ostatni pomiar w cyklu), cel. */
export function measureGoalStatus(c: Cycle, meas: Measurement[], key: string, g?: { start?: number; target?: number }) {
  const inCyc = meas.filter((m) => m.values[key] != null && m.date >= c.startDate && (!c.endDate || m.date <= c.endDate)).sort((a, b) => a.date.localeCompare(b.date));
  const before = weightAt(meas, c.startDate, key) ?? (inCyc[0] ? { v: inCyc[0].values[key], date: inCyc[0].date } : undefined);
  const start = g?.start != null ? { v: g.start, auto: false } as { v: number; date?: string; auto: boolean } : before ? { ...before, auto: true } : undefined;
  const last = inCyc[inCyc.length - 1];
  const cur = last ? { v: last.values[key], date: last.date } : undefined;
  const target = g?.target;
  const pct = start && target != null && cur && target !== start.v ? Math.max(0, Math.min(1, (cur.v - start.v) / (target - start.v))) : undefined;
  return { start, cur, target, pct };
}

export function weightGoalStatus(c: Cycle, meas: Measurement[]): WeightGoalStatus {
  const g = c.goals?.weight;
  const st = measureGoalStatus(c, meas, 'waga', g);
  const dir = g?.dir ?? (st.start && st.target != null ? (st.target < st.start.v ? 'cut' : st.target > st.start.v ? 'bulk' : 'keep') : undefined);
  return { dir, ...st };
}

/** Kierunek wagi do kolorów: z cyklu (wybrany albo z celu), domyślnie redukcja. */
export const weightDir = (c: Cycle | undefined, meas: Measurement[]): WeightGoal => (c ? weightGoalStatus(c, meas).dir : undefined) ?? 'cut';

export type LiftKind = 'kg' | 'reps' | 'time';
export interface LiftGoalStatus {
  kind: LiftKind;
  start?: Lift & { date?: string; auto: boolean; from?: 'plan' | 'last' };
  cur?: Lift & { date: string };
  target: Lift;
  achieved: boolean;
  pct?: number;
}

/** Czym mierzymy postęp celu: szacowanym 1RM, powtórzeniami (masa ciała bez obciążenia) albo czasem. */
export function liftKind(e: Exercise | undefined, target: Lift): LiftKind {
  if (e?.timed) return 'time';
  if (isBw(e) && !target.weight) return 'reps';
  return 'kg';
}
const liftMetric = (k: LiftKind, l: Lift) => (k === 'kg' ? epley(l.weight, l.reps) : l.reps);

/**
 * Postęp celu siłowego. Start bez wpisu: ciężar startowy z planu cyklu (planStart), a gdy ćwiczenia nie ma w planie,
 * ostatni wynik sprzed cyklu (najlepsza seria z ostatniego dnia, nie rekord sprzed lat).
 */
export function liftGoalStatus(g: LiftGoal, c: Cycle, e: Exercise | undefined, efforts: Effort[], planStart?: Lift): LiftGoalStatus {
  const kind = liftKind(e, g.target);
  const ok = (x: Effort) => (kind === 'time' ? x.timed : !x.timed);
  const day = (x: Effort) => x.date.slice(0, 10);
  const best = (arr: Effort[]) => arr.filter(ok).reduce<Effort | undefined>((a, x) => (!a || liftMetric(kind, x) > liftMetric(kind, a) ? x : a), undefined);
  // ostatni dzień z wynikiem przed cyklem; serie z treningów mają pierwszeństwo przed wpisanymi rekordami
  const prior = efforts.filter((x) => ok(x) && day(x) < c.startDate);
  const priorW = prior.filter((x) => x.source === 'workout');
  const pool = priorW.length ? priorW : prior;
  const lastDay = pool.reduce((m, x) => (day(x) > m ? day(x) : m), '');
  const before = best(pool.filter((x) => day(x) === lastDay));
  const inCyc = efforts.filter((x) => day(x) >= c.startDate && (!c.endDate || day(x) <= c.endDate));
  const now = best(inCyc);
  const start: LiftGoalStatus['start'] = g.start ? { ...g.start, auto: false }
    : planStart ? { ...planStart, auto: true, from: 'plan' }
    : before ? { weight: before.weight, reps: before.reps, date: before.date, auto: true, from: 'last' } : undefined;
  const cur = now ? { weight: now.weight, reps: now.reps, date: now.date } : undefined;
  const achieved = inCyc.filter(ok).some((x) => x.weight >= g.target.weight - 1e-9 && x.reps >= g.target.reps);
  const tm = liftMetric(kind, g.target), sm = start ? liftMetric(kind, start) : undefined, cm = cur ? liftMetric(kind, cur) : undefined;
  const pct = achieved ? 1 : cm != null && sm != null && tm > sm ? Math.max(0, Math.min(1, (cm - sm) / (tm - sm))) : cm != null && sm == null && tm > 0 ? Math.max(0, Math.min(1, cm / tm)) : undefined;
  return { kind, start, cur, target: g.target, achieved, pct };
}

/** Wynik do wyświetlenia: „100 kg × 5”, „12 powt.”, „1:30 min” (z dodatkowym ciężarem, jeśli jest). */
export function fmtLift(l: Lift, kind: LiftKind, bw?: boolean) {
  if (kind === 'time') return fmtSec(l.reps) + (l.weight ? ' z +' + num(l.weight) + ' kg' : '');
  if (kind === 'reps') return l.reps + ' powt.';
  return (bw ? '+' + num(l.weight) + ' kg' : num(l.weight) + ' kg') + ' × ' + l.reps;
}
