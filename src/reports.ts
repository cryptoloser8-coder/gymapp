import type { AllData } from './data';
import type { Cycle, Exercise, Feel, Measurement, Workout, WorkoutSet } from './db';
import {
  activeCycle, dayOf, duration, effortsFor, epley, exerciseSessions, fmtAmt, fmtD, fmtEffort, fmtSec, fmtW, inCycle, isBw, liftGoalStatus, fmtLift,
  measureGoalStatus, measureKeys, musclesOf, num, oneRepBest, pluralWorkouts, recordEvents, resultTxt, ruleTxt, seriesBest, sessionsFor, target, toDate, todayStr,
  weightAt, weightGoalStatus, GOAL_TXT, type Effort, type RecordEvent, type Session
} from './logic';

// ---------- okresy ----------

export type ReportKind = 'week' | 'month' | 'year' | 'cycle' | 'range';
export interface Period {
  kind: ReportKind;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD (włącznie)
  label: string;
  path: string; // adres raportu
  open: boolean; // okres jeszcze trwa
  cycle?: Cycle;
}

const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const MON_FULL = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const addDays = (day: string, n: number) => { const d = toDate(day); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 864e5);
export const mondayOf = (day: string) => { const d = toDate(day); return addDays(day, -((d.getDay() + 6) % 7)); };
const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toDate(s).getTime());

/** „23–29 lis 2026”, „26 paź – 1 lis 2026”, „28 gru 2026 – 3 sty 2027”. */
export function rangeLabel(from: string, to: string, year = true) {
  const a = toDate(from), b = toDate(to);
  const y = year ? ' ' + b.getFullYear() : '';
  if (a.getFullYear() !== b.getFullYear()) return fmtD(a, true) + ' – ' + fmtD(b, true);
  if (a.getMonth() === b.getMonth()) return a.getDate() + '–' + b.getDate() + ' ' + MON[b.getMonth()] + y;
  return fmtD(a) + ' – ' + fmtD(b) + y;
}

export function weekPeriod(day: string): Period {
  const from = mondayOf(day), to = addDays(from, 6);
  return { kind: 'week', from, to, label: rangeLabel(from, to), path: 'reports/week/' + from, open: to >= todayStr() };
}
export function monthPeriod(ym: string): Period {
  const [y, m] = ym.split('-').map(Number);
  const from = y + '-' + pad(m) + '-01';
  const to = iso(new Date(y, m, 0, 12));
  return { kind: 'month', from, to, label: MON_FULL[m - 1] + ' ' + y, path: 'reports/month/' + y + '-' + pad(m), open: to >= todayStr() };
}
export function yearPeriod(y: number): Period {
  return { kind: 'year', from: y + '-01-01', to: y + '-12-31', label: 'Rok ' + y, path: 'reports/year/' + y, open: y + '-12-31' >= todayStr() };
}
export function cyclePeriod(c: Cycle): Period {
  const t = todayStr();
  const open = !c.endDate || c.endDate >= t;
  return { kind: 'cycle', from: c.startDate, to: open ? (c.startDate > t ? c.startDate : t) : c.endDate!, label: c.name, path: 'reports/cycle/' + c.id, open, cycle: c };
}
export function rangePeriod(from: string, to: string): Period {
  if (from > to) [from, to] = [to, from];
  return { kind: 'range', from, to, label: rangeLabel(from, to), path: 'reports/range/' + from + '/' + to, open: to > todayStr() };
}

/** Okres z adresu (#/reports/week/2026-11-23 itd.). */
export function parsePeriod(parts: string[], data: AllData): Period | null {
  const [k, a, b] = parts;
  if (k === 'week' && isDay(a)) return weekPeriod(a);
  if (k === 'month' && /^\d{4}-\d{2}$/.test(a ?? '')) return monthPeriod(a);
  if (k === 'year' && /^\d{4}$/.test(a ?? '')) return yearPeriod(Number(a));
  if (k === 'cycle') { const c = data.cycles.find((x) => x.id === Number(a)); return c ? cyclePeriod(c) : null; }
  if (k === 'range' && isDay(a) && isDay(b)) return rangePeriod(a, b);
  return null;
}

/** Okres tuż przed (do porównania): poprzedni tydzień/miesiąc/rok, poprzedni cykl albo tyle samo dni wcześniej. */
export function prevPeriod(p: Period, data: AllData): Period | null {
  if (p.kind === 'week') return weekPeriod(addDays(p.from, -7));
  if (p.kind === 'month') { const d = toDate(p.from); d.setMonth(d.getMonth() - 1); return monthPeriod(d.getFullYear() + '-' + pad(d.getMonth() + 1)); }
  if (p.kind === 'year') return yearPeriod(Number(p.from.slice(0, 4)) - 1);
  if (p.kind === 'cycle') {
    const prev = data.cycles.filter((c) => c.id !== p.cycle?.id && c.startDate < p.from).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
    return prev ? cyclePeriod(prev) : null;
  }
  const n = daysBetween(p.from, p.to) + 1;
  return rangePeriod(addDays(p.from, -n), addDays(p.from, -1));
}
export function nextPeriod(p: Period): Period | null {
  if (p.open) return null;
  if (p.kind === 'week') return weekPeriod(addDays(p.from, 7));
  if (p.kind === 'month') { const d = toDate(p.from); d.setMonth(d.getMonth() + 1); return monthPeriod(d.getFullYear() + '-' + pad(d.getMonth() + 1)); }
  if (p.kind === 'year') return yearPeriod(Number(p.from.slice(0, 4)) + 1);
  return null;
}

// ---------- indeksy (liczone raz na stan danych) ----------

interface Index {
  finished: Workout[]; // zakończone, od najstarszego
  setsByW: Map<number, WorkoutSet[]>;
  efforts: Map<number, Effort[]>;
  sessions: Map<number, (Session & { planItemId: number; planId: number })[]>;
  records: { exerciseId: number; ev: RecordEvent }[]; // od najstarszego
  firstDay?: string;
}
const cache = new WeakMap<AllData, Index>();
export function indexOf(data: AllData): Index {
  const hit = cache.get(data);
  if (hit) return hit;
  const finished = data.workouts.filter((w) => w.endedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const setsByW = new Map<number, WorkoutSet[]>();
  const exIds = new Set<number>();
  for (const s of data.sets) {
    if (!setsByW.has(s.workoutId)) setsByW.set(s.workoutId, []);
    setsByW.get(s.workoutId)!.push(s);
    exIds.add(s.exerciseId);
  }
  data.prs.forEach((p) => exIds.add(p.exerciseId));
  const efforts = new Map<number, Effort[]>();
  const sessions = new Map<number, (Session & { planItemId: number; planId: number })[]>();
  const records: Index['records'] = [];
  for (const id of exIds) {
    const ef = effortsFor(id, data.sets, data.wMap, data.prs);
    efforts.set(id, ef);
    // próba na 1 powtórzenie obok zwykłych serii nie jest „ciężarem treningu”: do postępu liczy się najcięższa seria robocza
    sessions.set(id, exerciseSessions(id, data.sets, data.wMap).map((s) => {
      if (s.timed || s.reps !== 1) return s;
      const work = (setsByW.get(s.workoutId) ?? []).filter((x) => x.exerciseId === id && x.done && x.reps >= 2);
      if (!work.length) return s;
      const top = work.reduce((m, x) => Math.max(m, x.weight), 0);
      return { ...s, weight: top, reps: work.filter((x) => x.weight === top).reduce((m, x) => Math.max(m, x.reps), 0) };
    }));
    recordEvents(ef).forEach((ev) => records.push({ exerciseId: id, ev }));
  }
  records.sort((a, b) => a.ev.e.date.localeCompare(b.ev.e.date));
  const days = [finished[0] ? dayOf(finished[0].startedAt) : '', data.measurements[0]?.date ?? ''].filter(Boolean).sort();
  const ix: Index = { finished, setsByW, efforts, sessions, records, firstDay: days[0] };
  cache.set(data, ix);
  return ix;
}
const inDays = (iso: string, from: string, to: string) => { const d = iso.length > 10 ? dayOf(iso) : iso; return d >= from && d <= to; };

// ---------- liczby okresu ----------

export interface Totals {
  workouts: Workout[];
  planned?: number;
  sets: number; setsTotal: number; setsFull: number;
  volume: number; // kg
  minutes: number;
  days: Set<string>;
}

/** Ile treningów wynikało z planu (treningi/tydzień cykli nachodzących na okres). */
export function plannedIn(data: AllData, from: string, to: string): number | undefined {
  let sum = 0, any = false;
  const t = todayStr();
  for (const c of data.cycles) {
    if (!c.perWeek) continue;
    const a = c.startDate > from ? c.startDate : from;
    const end = c.endDate ?? (to > t ? to : t);
    const b = end < to ? end : to;
    if (a > b) continue;
    any = true;
    sum += ((daysBetween(a, b) + 1) / 7) * c.perWeek;
  }
  return any ? Math.max(1, Math.round(sum)) : undefined;
}

export function totals(data: AllData, from: string, to: string): Totals {
  const ix = indexOf(data);
  const workouts = ix.finished.filter((w) => inDays(w.startedAt, from, to));
  let sets = 0, setsTotal = 0, setsFull = 0, volume = 0, minutes = 0;
  const days = new Set<string>();
  for (const w of workouts) {
    days.add(dayOf(w.startedAt));
    minutes += duration(w.startedAt, w.endedAt);
    for (const s of ix.setsByW.get(w.id) ?? []) {
      setsTotal++;
      if (!s.done) continue;
      sets++;
      if (s.reps >= s.targetReps) setsFull++;
      if (s.unit !== 'time') volume += s.weight * s.reps;
    }
  }
  return { workouts, planned: plannedIn(data, from, to), sets, setsTotal, setsFull, volume, minutes, days };
}

export const fmtVol = (kg: number) => (kg >= 1000 ? num(Math.round(kg / 100) / 10) + ' t' : num(Math.round(kg)) + ' kg');
export const fmtMin = (m: number) => (m >= 60 ? Math.floor(m / 60) + ' h ' + pad(m % 60) : m + ' min');
const signed = (d: number, digits = 2) => (d > 0 ? '+' : d < 0 ? '−' : '') + num(Math.abs(Math.round(d * 10 ** digits) / 10 ** digits));
const plural = (n: number, one: string, few: string, many: string) => n + ' ' + (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);
export const pluralRec = (n: number) => plural(n, 'rekord', 'rekordy', 'rekordów');

// ---------- raport ----------

export type StrStatus = 'up' | 'blocked' | 'held' | 'down' | 'new';
export interface StrRow {
  e: Exercise; status: StrStatus;
  base: Session; end: Session; sessions: number;
  delta: string; sub: string; spark: number[]; record: boolean; stall: number;
}
export interface SessionRow {
  w: Workout; day: string; minutes: number; sets: number; volume: number;
  feel: Record<Feel, number>; records: { exerciseId: number; ev: RecordEvent }[]; notes: string[];
}
export interface GoalRow { label: string; pct?: number; before?: number; right: string; sub: string; achieved: boolean }
export interface CmpRow { label: string; now: string; prev: string; a: number; b: number; delta: string; good?: boolean }
export interface Bucket { label: string; sub?: string; from: string; to: string; volume: number; done: number; planned?: number; open?: boolean; path?: string }
export interface Insight { t: 'ok' | 'warn' | 'info'; text: string }
export interface BodyRow { k: string; label: string; unit: string; cur: number; delta?: number; date: string; n: number }

export interface Report {
  p: Period;
  cycle?: Cycle; // cykl, którego dotyczy koniec okresu
  weekNo?: number;
  t: Totals;
  prev?: { p: Period; t: Totals };
  headline: string; summary: string;
  rings: { label: string; txt: string; v: number; max: number }[];
  sessions: SessionRow[];
  strength: StrRow[];
  up: number; blocked: number; held: number; down: number;
  muscles: [string, number][];
  body: BodyRow[];
  weight?: { cur: number; avg: number; delta?: number; pts: { d: string; v: number }[]; target?: number };
  goals: GoalRow[];
  compare: CmpRow[];
  buckets: Bucket[]; bucketKind: 'week' | 'month' | null;
  records: { exerciseId: number; ev: RecordEvent }[];
  insights: Insight[];
  cycles: { c: Cycle; goals: GoalRow[]; workouts: number }[]; // raport roczny
}

const sessMetric = (s: Session) => (s.timed || !s.weight ? s.reps : s.weight);

function strengthRows(data: AllData, from: string, to: string, recs: Report['records'], short: boolean): StrRow[] {
  const ix = indexOf(data);
  const out: StrRow[] = [];
  for (const [id, all] of ix.sessions) {
    const e = data.exMap.get(id);
    if (!e) continue;
    const inP = all.filter((s) => inDays(s.date, from, to));
    if (!inP.length) continue;
    const before = all.filter((s) => dayOf(s.date) < from);
    const end = inP[inP.length - 1];
    // krótki okres (tydzień): punkt wyjścia to ostatni trening sprzed okresu; dłuższy: pierwszy trening w okresie
    const base = (short || inP.length < 2 ? before[before.length - 1] : undefined) ?? inP[0];
    const bw = isBw(e);
    const dW = end.weight - base.weight, dR = end.reps - base.reps, dT = end.targetReps - base.targetReps;
    const repsMode = end.timed || (!end.weight && !base.weight);
    const single = base === end;
    const failed = !end.allDone || end.result?.full === false || end.result?.feel === 'fail';
    const up = dW > 1e-9 || (Math.abs(dW) < 1e-9 && (repsMode ? dR > 0 : dT > 0));
    const status: StrStatus = single ? (failed ? 'blocked' : 'new') : up ? 'up' : dW < -1e-9 ? 'down' : failed ? 'blocked' : 'held';
    let stall = 0;
    const upTo = all.filter((s) => s.date <= end.date);
    for (let i = upTo.length - 1; i >= 0 && upTo[i].weight === end.weight && upTo[i].targetReps === end.targetReps; i--) stall++;
    const unit = end.timed ? ' s' : ' powt.';
    const delta = single ? 'pierwszy raz' : Math.abs(dW) > 1e-9 ? signed(dW) + ' kg' : (repsMode ? dR : dT) ? signed(repsMode ? dR : dT, 0) + unit : 'bez zmian';
    const show = (s: Session) => fmtEffort({ weight: s.weight, reps: s.reps, timed: s.timed }, bw);
    out.push({
      e, status, base, end, sessions: inP.length, delta, stall,
      sub: single ? show(end) : show(base) + ' → ' + show(end),
      spark: upTo.slice(-8).map(sessMetric),
      record: recs.some((r) => r.exerciseId === id)
    });
  }
  const rank: Record<StrStatus, number> = { up: 0, blocked: 1, down: 2, held: 3, new: 4 };
  return out.sort((a, b) => rank[a.status] - rank[b.status] || Number(b.record) - Number(a.record) || b.sessions - a.sessions || a.e.name.localeCompare(b.e.name, 'pl'));
}

/** Stan celów cyklu na dany dzień (jakby pomiary i treningi kończyły się tego dnia). */
function goalsAt(data: AllData, c: Cycle, day: string) {
  const meas = data.measurements.filter((m) => m.date <= day);
  const ix = indexOf(data);
  const g = c.goals;
  const out: { key: string; label: string; pct?: number; right: string; sub: string; achieved: boolean }[] = [];
  if (!g) return out;
  if (g.weight && (g.weight.target != null || g.weight.dir)) {
    const st = weightGoalStatus(c, meas);
    if (st.target != null) out.push({
      key: 'waga', label: 'Waga · ' + (st.dir ? GOAL_TXT[st.dir].toLowerCase() : 'cel') + ' do ' + num(st.target) + ' kg', pct: st.pct,
      right: st.cur ? num(st.cur.v) + ' kg' : '—', achieved: st.pct === 1,
      sub: [st.start ? 'start ' + num(st.start.v) + ' kg' : '', st.cur ? 'teraz ' + num(st.cur.v) + ' kg' : '', st.cur ? 'zostało ' + num(Math.abs(Math.round((st.cur.v - st.target) * 10) / 10)) + ' kg' : ''].filter(Boolean).join(' · ')
    });
  }
  const keys = measureKeys(data.measurements);
  for (const b of g.body ?? []) {
    if (b.target == null) continue;
    const [, label, unit] = keys.find((x) => x[0] === b.key) ?? [b.key, b.key, 'cm'];
    const st = measureGoalStatus(c, meas, b.key, b);
    out.push({
      key: 'm:' + b.key, label: label + ' ' + num(b.target) + ' ' + unit, pct: st.pct, right: st.cur ? num(st.cur.v) + ' ' + unit : '—', achieved: st.pct === 1,
      sub: [st.start ? 'start ' + num(st.start.v) : '', st.cur ? 'teraz ' + num(st.cur.v) + ' ' + unit : ''].filter(Boolean).join(' → ').replace('start ', '').replace('teraz ', '')
    });
  }
  for (const l of g.lifts ?? []) {
    const e = data.exMap.get(l.exerciseId);
    const ef = (ix.efforts.get(l.exerciseId) ?? []).filter((x) => x.date.slice(0, 10) <= day);
    const pi = data.planItems.find((i) => i.exerciseId === l.exerciseId && data.plans.find((p) => p.id === i.planId)?.cycleId === c.id);
    const st = liftGoalStatus(l, c, e, ef, pi ? { weight: pi.baseWeight, reps: pi.startReps ?? pi.reps } : undefined);
    const bw = isBw(e);
    out.push({
      key: 'l:' + l.exerciseId, label: (e?.name ?? 'Ćwiczenie') + ' ' + fmtLift(st.target, st.kind, bw), pct: st.pct, achieved: st.achieved,
      right: st.cur ? fmtLift(st.cur, st.kind, bw) : '—',
      sub: st.achieved ? 'cel osiągnięty' : 'najlepszy w cyklu: ' + (st.cur ? fmtLift(st.cur, st.kind, bw) : 'brak')
    });
  }
  return out;
}

export function goalRows(data: AllData, c: Cycle, from: string, to: string): GoalRow[] {
  const end = c.endDate && c.endDate < to ? c.endDate : to;
  const now = goalsAt(data, c, end);
  const beforeDay = addDays(from, -1);
  const before = beforeDay >= c.startDate ? goalsAt(data, c, beforeDay) : [];
  return now.map((g) => ({ label: g.label, pct: g.pct, before: before.find((b) => b.key === g.key)?.pct, right: g.right, sub: g.sub, achieved: g.achieved }));
}

const avgWeight = (meas: Measurement[], day: string) => {
  const a = addDays(day, -6);
  const v = meas.filter((m) => m.values.waga != null && m.date >= a && m.date <= day).map((m) => m.values.waga);
  return v.length ? v.reduce((x, y) => x + y, 0) / v.length : weightAt(meas, day)?.v;
};

function buckets(data: AllData, p: Period): { list: Bucket[]; kind: Report['bucketKind'] } {
  const span = daysBetween(p.from, p.to) + 1;
  const today = todayStr();
  if (p.kind === 'year' || span > 140) {
    const list: Bucket[] = [];
    const d = toDate(p.from.slice(0, 7) + '-01');
    while (iso(d) <= p.to) {
      const mp = monthPeriod(d.getFullYear() + '-' + pad(d.getMonth() + 1));
      const from = mp.from < p.from ? p.from : mp.from, to = mp.to > p.to ? p.to : mp.to;
      const t = totals(data, from, to);
      list.push({ label: MON[d.getMonth()], sub: String(t.workouts.length), from, to, volume: t.volume, done: t.workouts.length, planned: t.planned, open: from > today, path: mp.path });
      d.setMonth(d.getMonth() + 1);
    }
    return { list, kind: 'month' };
  }
  if (p.kind === 'week' || span < 10) return { list: [], kind: null };
  const list: Bucket[] = [];
  let a = p.kind === 'cycle' ? p.from : mondayOf(p.from), n = 1;
  while (a <= p.to) {
    const b = addDays(a, 6);
    const from = a < p.from ? p.from : a, to = b > p.to ? p.to : b;
    const t = totals(data, from, to);
    const full = daysBetween(from, to) === 6;
    list.push({
      label: p.kind === 'cycle' ? String(n) : toDate(from).getDate() + (list.length === 0 || toDate(from).getDate() <= 7 ? ' ' + MON[toDate(from).getMonth()] : ''),
      sub: t.planned && full ? t.workouts.length + '/' + t.planned : String(t.workouts.length),
      from, to, volume: t.volume, done: t.workouts.length, planned: full ? t.planned : undefined, open: from > today, path: p.kind === 'cycle' ? undefined : 'reports/week/' + a
    });
    a = addDays(a, 7); n++;
  }
  return { list, kind: 'week' };
}

/** Cały raport dla okresu: liczby, treningi, siła, ciało, cele, porównanie i wnioski z reguł. */
export function buildReport(data: AllData, p: Period): Report {
  const ix = indexOf(data);
  const today = todayStr();
  const to = p.to > today ? today : p.to; // nie patrzymy w przyszłość
  const t = totals(data, p.from, p.to);
  const cycle = p.cycle ?? data.cycles.filter((c) => c.startDate <= to && (!c.endDate || c.endDate >= p.from)).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const weekNo = p.kind === 'week' && cycle && cycle.startDate <= p.to ? Math.floor(daysBetween(cycle.startDate, p.to) / 7) + 1 : undefined;
  const records = ix.records.filter((r) => inDays(r.ev.e.date, p.from, p.to));
  const strength = strengthRows(data, p.from, p.to, records, daysBetween(p.from, p.to) < 10);
  const up = strength.filter((s) => s.status === 'up').length, blocked = strength.filter((s) => s.status === 'blocked').length;
  const down = strength.filter((s) => s.status === 'down').length;
  const held = strength.length - up - blocked - down;

  // treningi
  const sessions: SessionRow[] = t.workouts.map((w) => {
    const ss = ix.setsByW.get(w.id) ?? [];
    const done = ss.filter((s) => s.done);
    const feel: Record<Feel, number> = { easy: 0, good: 0, hard: 0, fail: 0 };
    const notes: string[] = [];
    if (w.note) notes.push(w.note);
    for (const [pid, r] of Object.entries(w.exResults ?? {})) {
      if (r.feel) feel[r.feel]++;
      if (r.note) { const s = ss.find((x) => x.planItemId === Number(pid)); notes.push((data.exMap.get(s?.exerciseId ?? -1)?.name ?? 'Ćwiczenie') + ': ' + r.note); }
    }
    return {
      w, day: dayOf(w.startedAt), minutes: duration(w.startedAt, w.endedAt), sets: done.length,
      volume: done.reduce((a, s) => a + (s.unit === 'time' ? 0 : s.weight * s.reps), 0), feel, notes,
      records: records.filter((r) => r.ev.e.workoutId === w.id)
    };
  });

  // partie
  const mus = new Map<string, number>();
  for (const w of t.workouts) for (const s of ix.setsByW.get(w.id) ?? []) {
    if (!s.done) continue;
    const m = musclesOf(data.exMap.get(s.exerciseId))[0] ?? 'Inne';
    mus.set(m, (mus.get(m) ?? 0) + 1);
  }
  const muscles = [...mus.entries()].sort((a, b) => b[1] - a[1]);

  // ciało
  const meas = data.measurements;
  const before = addDays(p.from, -1);
  const body: BodyRow[] = [];
  for (const [k, label, unit] of measureKeys(meas)) {
    const inP = meas.filter((m) => m.values[k] != null && m.date >= p.from && m.date <= to);
    if (!inP.length) continue;
    const start = weightAt(meas, before, k) ?? (inP.length > 1 ? { v: inP[0].values[k], date: inP[0].date } : undefined);
    const last = inP[inP.length - 1];
    body.push({ k, label, unit, cur: last.values[k], delta: start ? last.values[k] - start.v : undefined, date: last.date, n: inP.length });
  }
  let weight: Report['weight'];
  const wRow = body.find((b) => b.k === 'waga');
  if (wRow) {
    const a1 = avgWeight(meas, to)!, a0 = avgWeight(meas, before);
    const chartFrom = p.kind === 'week' ? (cycle && cycle.startDate <= p.from && daysBetween(cycle.startDate, p.from) < 200 ? cycle.startDate : addDays(p.from, -56)) : p.from;
    const tgt = cycle ? weightGoalStatus(cycle, meas).target : undefined;
    weight = { cur: wRow.cur, avg: a1, delta: a0 != null ? a1 - a0 : wRow.delta, target: tgt, pts: meas.filter((m) => m.values.waga != null && m.date >= chartFrom && m.date <= to).map((m) => ({ d: m.date, v: m.values.waga })) };
  }

  const goals = cycle ? goalRows(data, cycle, p.kind === 'cycle' ? cycle.startDate : p.from, to) : [];

  // porównanie
  const pp = prevPeriod(p, data);
  const pt = pp ? totals(data, pp.from, pp.to) : undefined;
  const prev = pp && pt && pt.workouts.length ? { p: pp, t: pt } : undefined;
  const compare: CmpRow[] = [];
  if (prev) {
    const weeks = (x: Period) => Math.max(1, (daysBetween(x.from, x.to > today ? today : x.to) + 1) / 7);
    const perWeek = p.kind === 'cycle' || p.kind === 'range';
    const k1 = perWeek ? weeks(p) : 1, k0 = perWeek ? weeks(prev.p) : 1;
    const row = (label: string, a: number, b: number, f: (v: number) => string, d: string, good?: boolean) => {
      const mx = Math.max(a, b, 1e-9);
      compare.push({ label, now: f(a), prev: f(b), a: a / mx, b: b / mx, delta: d, good });
    };
    const pctD = (a: number, b: number) => (b > 0 ? signed(((a - b) / b) * 100, 0) + '%' : '');
    const v1 = t.volume / k1, v0 = prev.t.volume / k0;
    row('Objętość' + (perWeek ? ' na tydzień' : ''), v1, v0, fmtVol, pctD(v1, v0), v1 >= v0);
    if (perWeek) {
      const f1 = t.planned ? t.workouts.length / t.planned : 0, f0 = prev.t.planned ? prev.t.workouts.length / prev.t.planned : 0;
      if (f1 && f0) row('Frekwencja', f1 * 100, f0 * 100, (v) => Math.round(v) + '%', signed((f1 - f0) * 100, 0) + ' pp', f1 >= f0);
    } else {
      row('Serie zrobione', t.sets, prev.t.sets, (v) => String(v), signed(t.sets - prev.t.sets, 0), t.sets >= prev.t.sets);
      row('Czas na siłowni', t.minutes, prev.t.minutes, fmtMin, signed(t.minutes - prev.t.minutes, 0) + ' min');
    }
    const r0 = ix.records.filter((r) => inDays(r.ev.e.date, prev.p.from, prev.p.to)).length;
    if (p.kind !== 'week' && (records.length || r0)) row('Rekordy', records.length, r0, (v) => String(v), signed(records.length - r0, 0), records.length >= r0);
    if (weight) {
      const w0 = avgWeight(meas, prev.p.to);
      if (w0 != null) row('Waga (śr. 7 dni)', weight.avg, w0, (v) => num(Math.round(v * 10) / 10) + ' kg', signed(weight.avg - w0, 1) + ' kg');
    }
  }

  const { list: bl, kind: bucketKind } = buckets(data, p);

  // pierścienie
  const rings: Report['rings'] = [];
  if (t.planned) rings.push({ label: 'treningi z planu', txt: t.workouts.length + '/' + t.planned, v: Math.min(t.workouts.length, t.planned), max: t.planned });
  else rings.push({ label: 'treningi', txt: String(t.workouts.length), v: t.workouts.length ? 1 : 0, max: 1 });
  if (p.kind === 'cycle' && goals.length) rings.push({ label: 'cele osiągnięte', txt: goals.filter((g) => g.achieved).length + '/' + goals.length, v: goals.filter((g) => g.achieved).length, max: goals.length });
  if (t.setsTotal) rings.push({ label: 'serie w pełni', txt: t.setsTotal > 999 ? Math.round((t.setsFull / t.setsTotal) * 100) + '%' : t.setsFull + '/' + t.setsTotal, v: t.setsFull, max: t.setsTotal });
  if (strength.length) rings.push({ label: 'ćwiczenia w górę', txt: up + '/' + strength.length, v: up, max: strength.length });
  const wg = goals.find((g) => g.label.startsWith('Waga'));
  if (p.kind !== 'cycle' && wg?.pct != null) rings.push({ label: 'cel wagi', txt: Math.round(wg.pct * 100) + '%', v: wg.pct, max: 1 });
  else if (p.kind !== 'week' && records.length) rings.push({ label: records.length === 1 ? 'rekord' : 'rekordy', txt: String(records.length), v: 1, max: 1 });

  // nagłówek
  const n = t.workouts.length;
  const att = !n ? 'Bez treningów' : t.planned && n >= t.planned && p.kind !== 'year' ? 'Komplet treningów' : t.planned && p.kind !== 'year' ? n + ' z ' + t.planned + ' treningów' : pluralWorkouts(n);
  let headline = att + (records.length ? (att === 'Komplet treningów' ? ' i ' : ', ') + pluralRec(records.length) : '');
  if (p.kind === 'year') headline = [pluralWorkouts(n), fmtVol(t.volume), records.length ? pluralRec(records.length) : ''].filter(Boolean).join(', ');
  if (p.kind === 'cycle' && goals.length) headline = goals.filter((g) => g.achieved).length + ' z ' + goals.length + ' celów' + (weight?.delta ? ', waga ' + signed(weight.delta, 1) + ' kg' : '') + (records.length ? ', ' + pluralRec(records.length) : '');
  const sumParts: string[] = [];
  if (strength.length) sumParts.push(up + ' z ' + strength.length + ' ćwiczeń w górę');
  if (blocked) sumParts.push(blocked === 1 ? 'zablokowane: ' + strength.find((s) => s.status === 'blocked')!.e.name : blocked + ' zablokowane');
  if (weight?.delta != null && Math.abs(weight.delta) >= 0.05) sumParts.push('waga ' + signed(weight.delta, 1) + ' kg');
  if (n) sumParts.push('objętość ' + fmtVol(t.volume));
  const summary = sumParts.length ? sumParts.join(' · ') : p.open ? 'Okres dopiero się zaczął.' : 'W tym okresie nie ma zakończonych treningów.';

  // wnioski
  const insights: Insight[] = [];
  if (t.planned && n) insights.push(n >= t.planned ? { t: 'ok', text: 'Wszystkie zaplanowane treningi zrobione (' + n + ' z ' + t.planned + ').' } : p.open ? { t: 'info', text: 'Zrobione ' + n + ' z ' + t.planned + ' zaplanowanych treningów, okres jeszcze trwa.' } : { t: 'warn', text: 'Zrobione ' + n + ' z ' + t.planned + ' zaplanowanych treningów.' });
  strength.filter((s) => s.status === 'blocked').slice(0, 3).forEach((s) => insights.push({
    t: 'warn', text: '**' + s.e.name + '** stoi' + (s.stall > 1 ? ': ' + s.stall + '. trening na ' + fmtEffort({ weight: s.end.weight, reps: s.end.targetReps, timed: s.end.timed }, isBw(s.e)) : '') + ' bez pełnych serii. Rozważ mniejszy krok albo lżejszy tydzień.'
  }));
  if (records.length) insights.push({ t: 'ok', text: 'Nowe rekordy: ' + records.slice(-4).reverse().map((r) => (data.exMap.get(r.exerciseId)?.name ?? '') + ' ' + fmtEffort(r.ev.e, isBw(data.exMap.get(r.exerciseId)))).join(', ') + (records.length > 4 ? ' i ' + (records.length - 4) + ' więcej' : '') + '.' });
  if (cycle && n && (p.kind === 'week' || p.kind === 'month')) {
    const planned = new Set(data.planItems.filter((i) => { const pl = data.plans.find((x) => x.id === i.planId); return pl && !pl.archived && pl.cycleId === cycle.id; }).map((i) => musclesOf(data.exMap.get(i.exerciseId))[0]).filter(Boolean));
    const missing = [...planned].filter((m) => !mus.has(m));
    if (missing.length) insights.push({ t: 'info', text: 'Bez serii w tym okresie: ' + missing.join(', ') + '.' });
  }
  if (weight?.delta != null && weight.pts.length >= 2) {
    const span = daysBetween(p.from, to) + 1;
    const tempo = (weight.delta / span) * 7;
    let eta = '';
    if (weight.target != null && Math.abs(tempo) >= 0.05) {
      const weeks = (weight.target - weight.avg) / tempo;
      if (weeks > 0 && weeks <= 104) { const d = toDate(to); d.setDate(d.getDate() + Math.round(weeks * 7)); eta = ' Cel ' + num(weight.target) + ' kg w tym tempie ok. ' + fmtD(d, true) + '.'; }
    }
    if (Math.abs(tempo) >= 0.05) insights.push({ t: 'info', text: 'Tempo wagi ' + signed(tempo, 2) + ' kg/tydz.' + eta });
  }
  const ac = activeCycle(data.cycles);
  if (cycle && ac && cycle.id === ac.id && !ac.endDate && daysBetween(to, today) <= 8 && p.kind !== 'year') {
    const next: string[] = [];
    for (const i of data.planItems) {
      const pl = data.plans.find((x) => x.id === i.planId);
      if (!pl || pl.archived || pl.cycleId !== ac.id) continue;
      const ss = sessionsFor(i.id, data.sets, data.wMap);
      const last = ss[ss.length - 1];
      if (!last) continue;
      const tg = target(i, ss);
      const e = data.exMap.get(i.exerciseId);
      if (tg.weight > last.weight + 1e-9) next.push((e?.name ?? '') + ' ' + fmtW(tg.weight, isBw(e) || i.unit === 'time') + ' (' + signed(tg.weight - last.weight) + ')');
      else if (tg.reps > last.targetReps) next.push((e?.name ?? '') + ' ' + fmtAmt(tg.reps, i.unit) + (i.unit === 'time' ? '' : ' powt.') + ' (' + signed(tg.reps - last.targetReps, 0) + ')');
    }
    if (next.length) insights.push({ t: 'info', text: 'Następne podniesienia wg planu: ' + next.slice(0, 5).join(', ') + (next.length > 5 ? ' i ' + (next.length - 5) + ' więcej' : '') + '.' });
  }

  // cykle w roku
  const cycles = p.kind === 'year' || p.kind === 'range' ? data.cycles.filter((c) => c.startDate <= p.to && (c.endDate ?? today) >= p.from).sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((c) => ({ c, goals: goalRows(data, c, c.startDate, c.endDate ?? today), workouts: ix.finished.filter((w) => inCycle(w, c, data.plans)).length })) : [];

  return { p, cycle, weekNo, t, prev, headline, summary, rings, sessions, strength, up, blocked, held, down, muscles, body, weight, goals, compare, buckets: bl, bucketKind, records, insights, cycles };
}

// ---------- listy okresów (przegląd) ----------

export interface PeriodRow { p: Period; t: Totals; records: number; weight?: number; empty: boolean }
function rowFor(data: AllData, p: Period): PeriodRow {
  const ix = indexOf(data);
  const t = totals(data, p.from, p.to);
  const a1 = avgWeight(data.measurements, p.to > todayStr() ? todayStr() : p.to), a0 = avgWeight(data.measurements, addDays(p.from, -1));
  const has = data.measurements.some((m) => m.values.waga != null && m.date >= p.from && m.date <= p.to);
  const records = ix.records.filter((r) => inDays(r.ev.e.date, p.from, p.to)).length;
  // okres bez treningów, rekordów i pomiarów nie ma raportu do pokazania (poza bieżącym)
  return { p, t, records, weight: has && a1 != null && a0 != null ? a1 - a0 : undefined, empty: !t.workouts.length && !records && !has && !p.open };
}
export function listWeeks(data: AllData, limit = 0): PeriodRow[] {
  const first = indexOf(data).firstDay;
  if (!first) return [];
  const out: PeriodRow[] = [];
  let m = mondayOf(todayStr());
  const stop = mondayOf(first);
  while (m >= stop && (!limit || out.length < limit)) { const r = rowFor(data, weekPeriod(m)); if (!r.empty) out.push(r); m = addDays(m, -7); }
  return out;
}
export function listMonths(data: AllData, limit = 0): PeriodRow[] {
  const first = indexOf(data).firstDay;
  if (!first) return [];
  const out: PeriodRow[] = [];
  const d = toDate(todayStr().slice(0, 7) + '-01');
  while (d.getFullYear() + '-' + pad(d.getMonth() + 1) >= first.slice(0, 7) && (!limit || out.length < limit)) {
    const r = rowFor(data, monthPeriod(d.getFullYear() + '-' + pad(d.getMonth() + 1)));
    if (!r.empty) out.push(r);
    d.setMonth(d.getMonth() - 1);
  }
  return out;
}
export function listYears(data: AllData): PeriodRow[] {
  const first = indexOf(data).firstDay;
  if (!first) return [];
  const out: PeriodRow[] = [];
  for (let y = Number(todayStr().slice(0, 4)); y >= Number(first.slice(0, 4)); y--) { const r = rowFor(data, yearPeriod(y)); if (!r.empty) out.push(r); }
  return out;
}
export const periodSub = (r: PeriodRow) => {
  const n = r.t.workouts.length;
  return [r.t.planned && r.p.kind !== 'year' ? n + '/' + r.t.planned + (r.p.kind === 'week' ? ' treningi' : '') : pluralWorkouts(n), n ? fmtVol(r.t.volume) : '', r.records ? pluralRec(r.records) : ''].filter(Boolean).join(' · ');
};

// ---------- tekst dla AI ----------

export interface TextOpts { plan?: boolean; sets?: boolean; allRecords?: boolean }

/** Raport jako tekst do wklejenia w czat z AI (Markdown). */
export function reportText(data: AllData, r: Report, o: TextOpts = {}): string {
  const ix = indexOf(data);
  const kind = { week: 'tygodniowy', month: 'miesięczny', year: 'roczny', cycle: 'cyklu', range: 'z zakresu' }[r.p.kind];
  const L: string[] = ['# Raport ' + kind + ': ' + r.p.label + (r.p.kind === 'cycle' || r.p.kind === 'week' ? '' : ' (' + fmtD(r.p.from, true) + ' – ' + fmtD(r.p.to, true) + ')')];
  if (r.p.kind === 'cycle') L.push(fmtD(r.p.from, true) + ' – ' + (r.p.open ? 'trwa' : fmtD(r.p.to, true)));
  if (r.cycle && r.p.kind !== 'cycle') L.push('Cykl „' + r.cycle.name + '”' + (r.weekNo ? ', tydzień ' + r.weekNo : '') + (r.cycle.perWeek ? ', plan ' + r.cycle.perWeek + '× w tygodniu' : ''));
  if (r.cycle?.note) L.push('Notatka do cyklu: ' + r.cycle.note);
  L.push('', r.headline + '. ' + r.summary);
  L.push('', '## Treningi');
  L.push('- Zrobione: ' + r.t.workouts.length + (r.t.planned ? ' z ' + r.t.planned + ' zaplanowanych' : '') + ', czas ' + fmtMin(r.t.minutes));
  L.push('- Serie: ' + r.t.sets + ' zrobione z ' + r.t.setsTotal + ', w pełni (cel powtórzeń) ' + r.t.setsFull);
  if (!r.compare.some((c) => c.label === 'Objętość')) L.push('- Objętość: ' + fmtVol(r.t.volume));
  r.compare.forEach((c) => L.push('- ' + c.label + ': ' + c.now + ' (poprzednio ' + c.prev + (c.delta ? ', ' + c.delta : '') + ')'));
  if (r.sessions.length && r.sessions.length <= 40) {
    L.push('', '## Lista treningów');
    r.sessions.forEach((s) => {
      const f = (['easy', 'good', 'hard', 'fail'] as Feel[]).filter((k) => s.feel[k]).map((k) => s.feel[k] + '× ' + resultTxt({ feel: k }));
      L.push('- ' + fmtD(s.day, true) + ' ' + s.w.name + ': ' + s.minutes + ' min, ' + s.sets + ' serii, ' + fmtVol(s.volume) + (f.length ? ', odczucia: ' + f.join(', ') : '') + (s.notes.length ? '. Notatki: ' + s.notes.join('; ') : ''));
    });
  }
  if (r.strength.length) {
    L.push('', '## Siła (początek → koniec okresu; realne serie, najcięższa seria treningu)');
    const st = { up: 'w górę', blocked: 'ZABLOKOWANE (niepełne serie)', held: 'utrzymane', down: 'w dół', new: 'pierwszy raz' };
    r.strength.forEach((s) => L.push('- ' + (s.e.main ? '★ ' : '') + s.e.name + ': ' + s.sub + ' (' + s.delta + ', ' + st[s.status] + ', sesji: ' + s.sessions + ')' + (s.record ? ' REKORD' : '')));
  }
  if (r.records.length) {
    L.push('', '## Rekordy w okresie (serie nigdy wcześniej niezrobione)');
    r.records.forEach((x) => { const e = data.exMap.get(x.exerciseId); L.push('- ' + fmtD(x.ev.e.date, true) + ' ' + (e?.name ?? '') + ': ' + fmtEffort(x.ev.e, isBw(e)) + (x.ev.prev ? ' (wcześniej ' + fmtEffort(x.ev.prev, isBw(e)) + ')' : '') + (x.ev.e.source === 'manual' ? ', wpisany ręcznie' : '')); });
  }
  if (r.muscles.length) L.push('', '## Serie na partię', '- ' + r.muscles.map(([m, n]) => m + ' ' + n).join(', '));
  if (r.body.length) {
    L.push('', '## Ciało');
    if (r.weight) L.push('- Waga, średnia z 7 dni: ' + num(Math.round(r.weight.avg * 10) / 10) + ' kg' + (r.weight.delta != null ? ' (' + signed(r.weight.delta, 1) + ' kg w okresie)' : '') + (r.weight.target != null ? ', cel ' + num(r.weight.target) + ' kg' : ''));
    r.body.forEach((b) => L.push('- ' + b.label + ': ' + num(b.cur) + ' ' + b.unit + (b.delta != null && Math.abs(b.delta) >= 0.05 ? ' (' + signed(b.delta, 1) + ')' : '') + ', pomiarów: ' + b.n));
    const notes = data.measurements.filter((m) => m.note && m.date >= r.p.from && m.date <= r.p.to).slice(-5);
    if (notes.length) L.push('Notatki do pomiarów:', ...notes.map((m) => '- ' + fmtD(m.date, true) + ': ' + m.note));
  }
  if (r.goals.length) {
    L.push('', '## Cele cyklu' + (r.cycle ? ' „' + r.cycle.name + '”' : ''));
    r.goals.forEach((g) => L.push('- ' + g.label + ': ' + (g.achieved ? 'osiągnięty' : g.pct != null ? Math.round(g.pct * 100) + '%' : '?') + (g.before != null && g.pct != null && r.p.kind !== 'cycle' ? ' (na początku okresu ' + Math.round(g.before * 100) + '%)' : '') + '. ' + g.sub));
  }
  if (r.cycles.length) {
    L.push('', '## Cykle w okresie');
    r.cycles.forEach((x) => L.push('- ' + x.c.name + ' (' + fmtD(x.c.startDate, true) + ' – ' + (x.c.endDate ? fmtD(x.c.endDate, true) : 'trwa') + '): ' + pluralWorkouts(x.workouts) + (x.goals.length ? ', cele ' + x.goals.filter((g) => g.achieved).length + '/' + x.goals.length : '')));
  }
  if (r.insights.length) L.push('', '## Wnioski (z reguł aplikacji)', ...r.insights.map((i) => '- ' + i.text.replace(/\*\*/g, '')));

  if (o.plan) {
    const ac = activeCycle(data.cycles);
    if (ac) {
      L.push('', '## Obecny plan: cykl „' + ac.name + '” (cel na dziś i progresja)');
      data.plans.filter((p) => !p.archived && p.cycleId === ac.id).forEach((p) => {
        L.push('### ' + p.name);
        data.planItems.filter((i) => i.planId === p.id).forEach((i) => {
          const e = data.exMap.get(i.exerciseId);
          const tg = target(i, sessionsFor(i.id, data.sets, data.wMap));
          L.push('- ' + (e?.main ? '★ ' : '') + e?.name + ': ' + i.sets + '×' + fmtAmt(tg.reps, i.unit) + ' @ ' + fmtW(tg.weight, isBw(e) || i.unit === 'time') + ' (start ' + fmtW(i.baseWeight, isBw(e)) + ', ' + ruleTxt(i) + ', przerwa ' + i.restSec + ' s)' + (i.warmup ? '. Rozgrzewka: ' + i.warmup : '') + (i.note ? '. Notatka: ' + i.note : ''));
        });
      });
    }
  }
  if (o.allRecords) {
    L.push('', '## Rekordy wszech czasów (★ = główny bój)');
    [...data.exercises].sort((a, b) => Number(!!b.main) - Number(!!a.main) || a.name.localeCompare(b.name, 'pl')).forEach((e) => {
      const ef = ix.efforts.get(e.id);
      if (!ef?.length) return;
      const one = oneRepBest(ef), ser = seriesBest(ef), bw = isBw(e);
      const e1 = ef.filter((x) => !x.timed && x.weight > 0).reduce((m, x) => Math.max(m, x.e1rm), 0);
      const parts = [one ? 'rekord ×1 ' + fmtW(one.weight, bw) + ' (' + fmtD(one.date, true) + (one.source === 'manual' ? ', wpisany' : '') + ')' : '', ser ? 'rekord w serii ' + fmtEffort(ser, bw) + ' (' + fmtD(ser.date, true) + ')' : '', e1 ? 'szac. 1RM ' + num(Math.round(e1 * 2) / 2) + ' kg' : ''].filter(Boolean);
      if (parts.length) L.push('- ' + (e.main ? '★ ' : '') + e.name + ': ' + parts.join(', '));
    });
  }
  if (o.sets) {
    L.push('', '## Wszystkie serie z okresu (✗ = niezrobiona, MC = masa ciała)');
    r.t.workouts.forEach((w) => {
      L.push('- ' + fmtD(w.startedAt, true) + ' ' + w.name);
      const groups = new Map<number, WorkoutSet[]>();
      (ix.setsByW.get(w.id) ?? []).forEach((x) => { if (!groups.has(x.planItemId)) groups.set(x.planItemId, []); groups.get(x.planItemId)!.push(x); });
      groups.forEach((arr, pid) => {
        const e = data.exMap.get(arr[0].exerciseId);
        const txt = arr.sort((a, b) => a.idx - b.idx).map((x) => (x.done ? '' : '✗') + (x.unit === 'time' ? (x.weight ? '+' + num(x.weight) + 'kg ' : '') + fmtSec(x.reps) : (isBw(e) && !x.weight ? 'MC' : num(x.weight)) + '×' + x.reps)).join(', ');
        const res = resultTxt(w.exResults?.[pid]);
        L.push('  - ' + e?.name + ': ' + txt + (res ? ' (' + res + ')' : ''));
      });
    });
  }
  return L.join('\n');
}

void epley;
