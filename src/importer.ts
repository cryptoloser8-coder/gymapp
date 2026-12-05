import type { Exercise, SetUnit } from './db';

// ---------- CSV ----------

/** Prosty parser CSV: przecinek albo średnik, cudzysłowy, BOM. Zwraca wiersze jako obiekty po nagłówkach. */
export function parseCsv(text: string): Record<string, string>[] {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  return rows.filter((r) => r.some((x) => x.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

const toNum = (s?: string) => {
  if (!s) return NaN;
  const n = Number(s.replace(',', '.').replace(/[^\d.-]/g, ''));
  return s.trim() && Number.isFinite(n) ? n : NaN;
};

export type CsvKind = 'measurements' | 'progression' | 'unknown';
export function detectKind(rows: Record<string, string>[]): CsvKind {
  const h = Object.keys(rows[0] ?? {});
  if (h.includes('exercise') || h.includes('ćwiczenie') || h.includes('cwiczenie')) return 'progression';
  if (h.includes('date') || h.includes('data')) return 'measurements';
  return 'unknown';
}

// ---------- pomiary ----------

/** Kolumna w pliku → klucz pomiaru w aplikacji. */
const MEAS_COLS: [string[], string][] = [
  [['weight_kg', 'waga', 'weight'], 'waga'],
  [['waist_cm', 'talia', 'pas', 'waist'], 'talia'],
  [['bf_pct', 'bf', 'bf%'], 'bf'],
  [['biceps_cm', 'biceps'], 'biceps'],
  [['thigh_cm', 'udo', 'thigh'], 'udo'],
  [['chest_cm', 'klatka', 'chest'], 'klatka'],
  [['hips_cm', 'biodra', 'hips'], 'biodra']
];
export const YEAR_FLAG = 'ROK DO POTWIERDZENIA';

export interface MeasRow {
  source: string;
  date: string; // YYYY-MM-DD z pliku
  values: Record<string, number>;
  note: string; // oczyszczona notatka
  yearFlag: boolean; // rok trzeba potwierdzić
}

export function parseMeasurements(rows: Record<string, string>[]): { rows: MeasRow[]; skipped: number } {
  const out: MeasRow[] = [];
  let skipped = 0;
  for (const r of rows) {
    const date = (r.date ?? r.data ?? '').slice(0, 10);
    const values: Record<string, number> = {};
    for (const [cols, key] of MEAS_COLS) {
      const col = cols.find((c) => r[c] != null && r[c] !== '');
      const n = toNum(col ? r[col] : undefined);
      if (Number.isFinite(n)) values[key] = n;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Object.keys(values).length) { skipped++; continue; }
    const raw = r.note ?? r.notatka ?? '';
    const note = raw.split('|').map((x) => x.trim())
      .filter((x) => x && x !== YEAR_FLAG && !/^kolejnosc dat jak w zrodle/i.test(x)).join('; ');
    out.push({ source: r.source || r.zrodlo || 'plik', date, values, note, yearFlag: raw.includes(YEAR_FLAG) });
  }
  return { rows: out, skipped };
}

export const withYear = (date: string, year: number) => year + date.slice(4);

// ---------- progresja ciężarów ----------

export interface ProgEntry {
  day: number;
  name: string; // nazwa ćwiczenia z pliku
  week: number;
  kind: 'kg' | 'reps' | 'time';
  weight?: number; // przy 'kg'
  sets?: number; // przy 'reps' i 'time'
  amount?: number; // powtórzenia albo sekundy
  note: string;
}

export function parseProgression(rows: Record<string, string>[]): { entries: ProgEntry[]; empty: number; bad: string[] } {
  const entries: ProgEntry[] = [];
  const bad: string[] = [];
  let empty = 0;
  for (const r of rows) {
    const name = (r.exercise ?? r['ćwiczenie'] ?? r.cwiczenie ?? '').trim();
    const day = Number(r.day_no ?? r.dzien ?? 1) || 1;
    const week = Number(r.week_t ?? r.week ?? r.tydzien ?? 0);
    const value = (r.value ?? r.wartosc ?? '').trim();
    const unit = (r.unit ?? r.jednostka ?? '').trim().toLowerCase();
    const note = (r.note ?? r.notatka ?? '').trim();
    if (!name || !week) continue;
    if (!value) { empty++; continue; }
    const m = value.match(/^(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)$/i);
    if (m && (/sec|sek/.test(unit) || unit === 's')) entries.push({ day, name, week, kind: 'time', sets: +m[1], amount: Math.round(toNum(m[2])), note });
    else if (m) entries.push({ day, name, week, kind: 'reps', sets: +m[1], amount: Math.round(toNum(m[2])), note });
    else if (Number.isFinite(toNum(value))) entries.push({ day, name, week, kind: 'kg', weight: toNum(value), note });
    else bad.push(name + ' T' + week + ': „' + value + '”');
  }
  return { entries, empty, bad };
}

// ---------- dopasowanie nazw ćwiczeń ----------

export const norm = (s: string) => s.toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l')
  .replace(/dumb+e+l+/g, 'dumbbell').replace(/facepull/g, 'face pull').replace(/pushdown/g, 'push down')
  .replace(/pull-?up|pullup/g, 'pull up').replace(/[^a-z0-9]+/g, ' ').trim();

const STOP = new Set(['na', 'z', 'ze', 'w', 'do', 'the', 'with', 'of', 'i']);
const tokens = (s: string) => norm(s).split(' ').filter((t) => t && !STOP.has(t));

/** Podobieństwo nazw 0..1 (wspólne słowa, z tolerancją literówek w słowie). */
export function similarity(a: string, b: string) {
  const A = tokens(a), B = tokens(b);
  if (!A.length || !B.length) return 0;
  if (A.join(' ') === B.join(' ')) return 1;
  const close = (x: string, y: string) => x === y || (x.length > 4 && y.length > 4 && (x.startsWith(y.slice(0, -1)) || y.startsWith(x.slice(0, -1)) || lev(x, y) <= 1));
  const hit = A.filter((x) => B.some((y) => close(x, y))).length;
  return (2 * hit) / (A.length + B.length);
}
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Słownik: angielska/potoczna nazwa → nazwa w aplikacji + partie i sprzęt dla nowego ćwiczenia. Dłuższe frazy mają pierwszeństwo. */
const DICT: [string[], string, string[], string][] = [
  [['front squat', 'przysiad przedni'], 'Przysiad przedni', ['Nogi'], 'Sztanga'],
  [['squat', 'przysiad'], 'Przysiad ze sztangą', ['Nogi', 'Pośladki'], 'Sztanga'],
  [['romanian deadlift', 'rdl', 'rumunski'], 'Rumuński martwy ciąg', ['Nogi'], 'Sztanga'],
  [['deadlift', 'martwy ciag'], 'Martwy ciąg', ['Plecy', 'Nogi', 'Pośladki'], 'Sztanga'],
  [['dumbbell incline press', 'incline dumbbell press', 'skos hantle'], 'Wyciskanie hantli na skosie', ['Klatka'], 'Hantle'],
  [['bench press', 'lawka plaska'], 'Wyciskanie sztangi na ławce płaskiej', ['Klatka'], 'Sztanga'],
  [['military press', 'ohp', 'zolnierskie'], 'Wyciskanie żołnierskie', ['Barki'], 'Sztanga'],
  [['push dumbbell above head', 'dumbbell overhead press', 'dumbbell shoulder press'], 'Wyciskanie hantli nad głowę', ['Barki'], 'Hantle'],
  [['jm press'], 'JM press', ['Triceps'], 'Sztanga'],
  [['triceps push down', 'tricep push down', 'push down'], 'Prostowanie ramion na wyciągu', ['Triceps'], 'Wyciąg'],
  [['hammer curl'], 'Uginanie młotkowe', ['Biceps', 'Przedramiona'], 'Hantle'],
  [['curl bar', 'ez bar curl', 'barbell curl'], 'Uginanie ramion ze sztangą łamaną', ['Biceps'], 'Sztanga'],
  [['rotation face pull'], 'Face pull z rotacją', ['Barki', 'Plecy'], 'Wyciąg'],
  [['face pull'], 'Face pull na wyciągu', ['Barki'], 'Wyciąg'],
  [['seal row'], 'Wiosłowanie hantlami na ławce (seal row)', ['Plecy'], 'Hantle'],
  [['hip thrust'], 'Hip thrust', ['Pośladki', 'Nogi'], 'Sztanga'],
  [['powell raise'], 'Powell raise', ['Barki'], 'Hantle'],
  [['ab wheel', 'kolko'], 'Kółko do brzucha (ab wheel)', ['Brzuch'], 'Masa ciała'],
  [['plank', 'deska'], 'Deska', ['Brzuch'], 'Masa ciała'],
  [['chin up'], 'Podciąganie podchwytem', ['Plecy', 'Biceps'], 'Masa ciała'],
  [['pull up', 'podciaganie'], 'Podciąganie nachwytem', ['Plecy', 'Biceps'], 'Masa ciała'],
  [['dips', 'poreczach'], 'Pompki na poręczach', ['Klatka', 'Triceps'], 'Masa ciała'],
  [['lateral raise'], 'Wznosy hantli bokiem', ['Barki'], 'Hantle'],
  [['leg press', 'suwnic'], 'Wypychanie nóg na suwnicy', ['Nogi'], 'Maszyna'],
  [['lat pulldown', 'pulldown'], 'Ściąganie drążka wyciągu', ['Plecy'], 'Wyciąg'],
  [['barbell row', 'bent over row'], 'Wiosłowanie sztangą', ['Plecy'], 'Sztanga']
].sort((a, b) => Math.max(...(b[0] as string[]).map((x) => x.length)) - Math.max(...(a[0] as string[]).map((x) => x.length))) as [string[], string, string[], string][];

export interface Guess { name: string; muscles: string[]; equipment: string }

/** Polska nazwa i opis nowego ćwiczenia na podstawie nazwy z pliku. */
export function guessFor(src: string, kind: ProgEntry['kind']): Guess {
  const n = ' ' + norm(src) + ' ';
  for (const [keys, name, muscles, equipment] of DICT) {
    if (keys.some((k) => n.includes(' ' + norm(k) + ' ') || (k.length > 5 && n.includes(norm(k))))) return { name, muscles, equipment };
  }
  const clean = src.replace(/\s*\(.*?\)\s*/g, ' ').trim();
  return { name: clean.charAt(0).toUpperCase() + clean.slice(1), muscles: [kind === 'time' ? 'Brzuch' : 'Klatka'], equipment: kind === 'kg' ? 'Sztanga' : 'Masa ciała' };
}

export interface Match { exercise: Exercise; score: number }

/**
 * Kandydaci z biblioteki dla nazwy z pliku. Porównujemy nazwę z pliku, jej część w nawiasie i nazwę ze słownika.
 * Wynik 1 = ta sama nazwa (po słowniku), niższy = tylko podobna.
 */
export function candidates(src: string, kind: ProgEntry['kind'], exercises: Exercise[]): Match[] {
  const g = guessFor(src, kind);
  const variants = [src, ...(src.match(/\((.*?)\)/g) ?? []).map((x) => x.slice(1, -1)), src.replace(/\(.*?\)/g, '')];
  return exercises.map((e) => {
    let score = norm(e.name) === norm(g.name) ? 1 : 0.97 * similarity(g.name, e.name);
    for (const v of variants) score = Math.max(score, norm(v) === norm(e.name) ? 1 : 0.9 * similarity(v, e.name));
    if (kind === 'time' && !e.timed) score *= 0.8;
    if (kind !== 'time' && e.timed) score *= 0.8;
    return { exercise: e, score };
  }).filter((m) => m.score >= 0.35).sort((a, b) => b.score - a.score).slice(0, 4);
}

/** Pewne dopasowanie: tylko gdy nazwa (po słowniku) jest identyczna. Inaczej proponujemy nowe ćwiczenie i pokazujemy podobne. */
export const SURE = 0.99;

// zapamiętane przypisania z poprzednich importów
const MAP_KEY = 'import-map';
export const rememberedMap = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(MAP_KEY) || '{}'); } catch { return {}; } };
export const rememberMap = (m: Record<string, number>) => localStorage.setItem(MAP_KEY, JSON.stringify({ ...rememberedMap(), ...m }));

export const unitOf = (kind: ProgEntry['kind']): SetUnit => (kind === 'time' ? 'time' : 'reps');

/** Dni treningowe rozłożone w tygodniu: 4 dni → pn, śr, pt, sb (przesunięcia 0, 2, 4, 5). */
export const defaultOffsets = (days: number[]) => Object.fromEntries(days.map((d, i) => [d, Math.round((i * 7) / days.length)]));

export const addDays = (date: string, n: number) => {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

/** Typowy krok ciężaru między tygodniami (mediana dodatnich różnic). */
export function typicalStep(weights: number[]) {
  const diffs = weights.slice(1).map((w, i) => Math.round((w - weights[i]) * 100) / 100).filter((d) => d > 0).sort((a, b) => a - b);
  return diffs.length ? diffs[Math.floor(diffs.length / 2)] : 0;
}
