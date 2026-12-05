import { useMemo, useRef, useState } from 'react';
import type { AllData } from '../data';
import { db, MUSCLES, type Cycle, type Exercise, type Measurement, type PlanItem, type Workout, type WorkoutSet } from '../db';
import { fmtD, fmtSec, isBw, measureKeys, num, todayStr } from '../logic';
import { defaultRest } from '../timer';
import { nav } from '../router';
import { Chip, NumChoice, Stepper, TopBar } from '../components/ui';
import {
  addDays, candidates, defaultOffsets, detectKind, guessFor, norm, parseCsv, parseMeasurements, parseProgression,
  rememberedMap, rememberMap, SURE, newImpId, undoMeasImport, undoCycleImport, importHistory, deleteAllMeasurements, typicalStep, unitOf, withYear, type MeasRow, type ProgEntry
} from '../importer';

const DAY_NAMES = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const weekday = (date: string) => DAY_NAMES[new Date(date + 'T12:00:00').getDay()];

type Choice =
  | { kind: 'ex'; id: number }
  | { kind: 'new'; name: string; muscles: string[]; equipment: string }
  | { kind: 'skip' };
interface MapRow { choice: Choice; ok: boolean; sets: number; reps: number }

/** Import starych zapisków z CSV: pomiary ciała i progresja ciężarów z przypisaniem ćwiczeń. */
export default function Import({ data }: { data: AllData }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const [meas, setMeas] = useState<{ file: string; rows: MeasRow[]; skipped: number } | null>(null);
  const [prog, setProg] = useState<{ file: string; entries: ProgEntry[]; empty: number; bad: string[] } | null>(null);

  const load = async (files: FileList) => {
    setErr('');
    for (const f of Array.from(files)) {
      const rows = parseCsv(await f.text());
      const kind = detectKind(rows);
      if (kind === 'measurements') setMeas({ file: f.name, ...parseMeasurements(rows) });
      else if (kind === 'progression') setProg({ file: f.name, ...parseProgression(rows) });
      else setErr('Nie rozpoznano pliku „' + f.name + '”. Potrzebne kolumny: date i pomiary (np. weight_kg) albo exercise, week_T, value, unit.');
    }
  };

  return (
    <div className="page">
      <TopBar title="Import starych zapisków" backTo="export" />
      <p className="note">Wczytaj pliki CSV z pomiarami i z progresją ciężarów. Nic nie zapisze się, dopóki nie sprawdzisz podglądu i nie klikniesz „Zapisz”.</p>
      <button className="btn primary" onClick={() => fileRef.current?.click()}>Wybierz pliki CSV</button>
      <input ref={fileRef} type="file" accept=".csv,text/csv" multiple hidden data-testid="import-file"
        onChange={(e) => { if (e.target.files?.length) load(e.target.files); e.target.value = ''; }} />
      {err && <p className="note warn">{err}</p>}
      {meas && <MeasImport key={meas.file} data={data} {...meas} />}
      {prog && <ProgImport key={prog.file} data={data} {...prog} />}
      <ImportHistory data={data} />
    </div>
  );
}

// ---------------- pomiary ----------------

function MeasImport({ data, file, rows, skipped }: { data: AllData; file: string; rows: MeasRow[]; skipped: number }) {
  const sources = [...new Set(rows.map((r) => r.source))];
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(sources.map((s) => [s, true])));
  const flagged = sources.filter((s) => rows.some((r) => r.source === s && r.yearFlag));
  const [years, setYears] = useState<Record<string, number | undefined>>({});
  const [done, setDone] = useState<{ imp: string; text: string } | null>(null);
  const keys = measureKeys(data.measurements);

  // wiersze do zapisu (z poprawionym rokiem), scalone po dacie
  const plan = useMemo(() => {
    const byDate = new Map<string, { values: Record<string, number>; note: string; source: string }>();
    rows.forEach((r) => {
      if (!on[r.source]) return;
      const date = r.yearFlag && years[r.source] ? withYear(r.date, years[r.source]!) : r.date;
      const cur = byDate.get(date);
      byDate.set(date, { values: { ...cur?.values, ...r.values }, note: [cur?.note, r.note].filter(Boolean).join('; '), source: r.source });
    });
    return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, v]) => {
      const ex = data.measurements.find((m) => m.date === date);
      const add = ex ? Object.fromEntries(Object.entries(v.values).filter(([k]) => ex.values[k] == null)) : v.values;
      const conflicts = ex ? Object.entries(v.values).filter(([k, x]) => ex.values[k] != null && ex.values[k] !== x).length : 0;
      const status = !ex ? 'new' : Object.keys(add).length ? 'fill' : 'same';
      return { date, ...v, ex, add, conflicts, status };
    });
  }, [rows, on, years, data.measurements]);

  const missingYear = flagged.filter((s) => on[s] && !years[s]);
  const future = plan.filter((p) => p.date > todayStr()).length;
  const toWrite = plan.filter((p) => p.status !== 'same');
  const counts = { new: plan.filter((p) => p.status === 'new').length, fill: plan.filter((p) => p.status === 'fill').length, same: plan.filter((p) => p.status === 'same').length, conf: plan.reduce((a, p) => a + p.conflicts, 0) };
  const fmtVals = (v: Record<string, number>) => keys.filter(([k]) => v[k] != null).map(([k, l, u]) => (k === 'bf' ? 'BF' : l) + ' ' + num(v[k]) + ' ' + u).join(' · ');

  const save = async () => {
    const imp = newImpId(file);
    let added = 0, updated = 0;
    await db.transaction('rw', db.measurements, async () => {
      for (const p of toWrite) {
        if (p.ex) {
          updated++;
          await db.measurements.update(p.ex.id, { values: { ...p.ex.values, ...p.add }, impFill: { ...p.ex.impFill, [imp]: Object.keys(p.add) }, ...(p.note && !p.ex.note ? { note: p.note } : {}) });
        } else {
          added++;
          await db.measurements.add({ date: p.date, values: p.values, imp, ...(p.note ? { note: p.note } : {}) } as Measurement);
        }
      }
    });
    setDone({ imp, text: 'Zapisano pomiary: ' + added + ' nowych, ' + updated + ' uzupełnionych.' });
  };
  const undo = async () => {
    if (!done) return;
    await undoMeasImport(done.imp);
    setDone(null);
  };

  if (done) return (
    <section className="card pad col gap">
      <span className="strong">Pomiary ciała ✓</span>
      <span className="muted small">{done.text}</span>
      <div className="row gap wrap">
        <button className="btn sm" onClick={() => nav('body')}>Zobacz w Postępach</button>
        <button className="btn sm ghost danger" onClick={undo}>Cofnij ten import</button>
      </div>
    </section>
  );

  return (
    <section className="card pad col gap" aria-label="Import pomiarów">
      <div className="col">
        <span className="strong">Pomiary ciała</span>
        <span className="muted small">{file}: {rows.length} wierszy z wartościami{skipped ? ' (pustych pominiętych: ' + skipped + ')' : ''}. Waga, talia, BF, biceps, udo i klatka trafią do Twoich pomiarów.</span>
      </div>
      <div className="col gap-s">
        <span className="label">Które części pliku wczytać</span>
        {sources.map((s) => {
          const rs = rows.filter((r) => r.source === s);
          return (
            <label key={s} className="check-row">
              <input type="checkbox" checked={!!on[s]} onChange={(e) => setOn({ ...on, [s]: e.target.checked })} />
              <span className="col grow"><span className="strong">{s}</span><span className="muted small">{rs.length} wpisów, {fmtD(rs.map((r) => r.date).sort()[0], true)} – {fmtD(rs.map((r) => r.date).sort().at(-1)!, true)}</span></span>
            </label>
          );
        })}
      </div>
      {flagged.filter((s) => on[s]).map((s) => {
        const fileYear = Number(rows.find((r) => r.source === s && r.yearFlag)!.date.slice(0, 4));
        const n = rows.filter((r) => r.source === s && r.yearFlag).length;
        return (
          <div key={s} className="field warn-box">
            <span className="label">Rok do potwierdzenia: „{s}” ({n} wpisów, w pliku {fileYear})</span>
            <div className="chips wrap">
              {[fileYear - 1, fileYear, fileYear + 1].filter((y) => y <= new Date().getFullYear()).map((y) => (
                <Chip key={y} active={years[s] === y} onClick={() => setYears({ ...years, [s]: y })}>{String(y)}</Chip>
              ))}
            </div>
            {!years[s] && <span className="muted small">Wybierz rok, żeby te wpisy trafiły pod właściwe daty.</span>}
          </div>
        );
      })}
      <div className="col gap-s">
        <span className="label">Podgląd</span>
        <span className="small">{counts.new} nowych dni pomiarów{counts.fill ? ', ' + counts.fill + ' uzupełni istniejące' : ''}{counts.same ? ', ' + counts.same + ' już jest w aplikacji' : ''}.</span>
        {counts.conf > 0 && <span className="small warn">Wartości inne niż te, które już masz w aplikacji: {counts.conf}. Zostawię Twoje obecne, a z pliku dopiszę tylko brakujące.</span>}
        {future > 0 && <span className="small warn">{future} wpisów ma datę w przyszłości. Sprawdź rok.</span>}
        <div className="preview">
          {plan.map((p) => (
            <div key={p.date} className={'preview-row' + (p.status === 'same' ? ' dim' : '')}>
              <span className="strong nowrap">{fmtD(p.date, true)}</span>
              <span className="grow small">{fmtVals(p.values)}{p.note && <span className="muted"> · {p.note}</span>}</span>
              <span className={'small nowrap ' + (p.status === 'new' ? 'accent' : 'muted')}>{p.status === 'new' ? 'nowy' : p.status === 'fill' ? 'uzupełni' : 'jest'}</span>
            </div>
          ))}
        </div>
      </div>
      <button className="btn primary" disabled={!toWrite.length || missingYear.length > 0} onClick={save}>
        {missingYear.length ? 'Najpierw potwierdź rok' : 'Zapisz pomiary (' + toWrite.length + ')'}
      </button>
    </section>
  );
}

// ---------------- progresja ----------------

function ProgImport({ data, file, entries, empty, bad }: { data: AllData; file: string; entries: ProgEntry[]; empty: number; bad: string[] }) {
  const names = [...new Set(entries.map((e) => e.name))];
  const kindOf = (n: string) => entries.find((e) => e.name === n)!.kind;
  const days = [...new Set(entries.map((e) => e.day))].sort((a, b) => a - b);
  const weeks = [...new Set(entries.map((e) => e.week))].sort((a, b) => a - b);
  const exercises = data.exercises;

  const [map, setMap] = useState<Record<string, MapRow>>(() => {
    const mem = rememberedMap();
    return Object.fromEntries(names.map((n) => {
      const k = kindOf(n);
      const first = entries.find((e) => e.name === n)!;
      const base = { sets: first.sets ?? 3, reps: first.amount ?? 8 };
      const remembered = mem[norm(n)];
      if (remembered && data.exMap.has(remembered)) return [n, { choice: { kind: 'ex', id: remembered }, ok: false, ...base }];
      const best = candidates(n, k, exercises)[0];
      if (best && best.score >= SURE) return [n, { choice: { kind: 'ex', id: best.exercise.id }, ok: false, ...base }];
      const g = guessFor(n, k);
      const same = exercises.find((e) => norm(e.name) === norm(g.name));
      if (same) return [n, { choice: { kind: 'ex', id: same.id }, ok: false, ...base }];
      return [n, { choice: { kind: 'new', ...g }, ok: false, ...base }];
    }));
  });
  const set = (n: string, patch: Partial<MapRow>) => setMap((m) => ({ ...m, [n]: { ...m[n], ...patch } }));

  const [cycleName, setCycleName] = useState('Stare zapiski');
  const [start, setStart] = useState('');
  const [gap, setGap] = useState(7);
  const [offsets, setOffsets] = useState<Record<number, number>>(() => defaultOffsets(days));
  const [planNames, setPlanNames] = useState<Record<number, string>>(() => Object.fromEntries(days.map((d) => [d, 'Dzień ' + d])));
  const [done, setDone] = useState<{ cycleId: number; exIds: number[]; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [openMeta, setOpenMeta] = useState<Record<string, boolean>>({});

  const dateOf = (week: number, day: number) => addDays(start, (week - 1) * gap + (offsets[day] ?? 0));
  const active = names.filter((n) => map[n].choice.kind !== 'skip');
  const unconfirmed = names.filter((n) => !map[n].ok);
  const exName = (n: string) => { const c = map[n].choice; return c.kind === 'ex' ? data.exMap.get(c.id)?.name ?? '?' : c.kind === 'new' ? c.name : 'pominięte'; };
  const isBwFor = (n: string) => { const c = map[n].choice; return c.kind === 'ex' ? isBw(data.exMap.get(c.id)) : c.kind === 'new' && c.equipment === 'Masa ciała'; };
  // dwie różne nazwy z pliku → to samo ćwiczenie w aplikacji: warto sprawdzić
  const targetKey = (n: string) => { const c = map[n].choice; return c.kind === 'ex' ? 'id' + c.id : c.kind === 'new' ? 'n' + norm(c.name) : ''; };
  const dupes = new Set(active.filter((n) => active.some((m) => m !== n && targetKey(m) === targetKey(n))));

  const sessions = useMemo(() => {
    const out: { week: number; day: number; items: ProgEntry[] }[] = [];
    weeks.forEach((w) => days.forEach((d) => {
      const items = entries.filter((e) => e.week === w && e.day === d && map[e.name].choice.kind !== 'skip');
      if (items.length) out.push({ week: w, day: d, items });
    }));
    return out;
  }, [entries, map, weeks, days]);
  const skippedWeeks = weeks.length ? Array.from({ length: Math.max(...weeks) }, (_, i) => i + 1).filter((w) => !sessions.some((s) => s.week === w)) : [];
  const setTxt = (e: ProgEntry) => {
    const r = map[e.name];
    if (e.kind === 'kg') return r.sets + '×' + r.reps + ' @ ' + num(e.weight!) + ' kg';
    if (e.kind === 'time') return e.sets + '×' + fmtSec(e.amount!);
    return e.sets + '×' + e.amount + (isBwFor(e.name) ? '' : ' powt.');
  };
  const lastDate = start && sessions.length ? sessions.map((s) => dateOf(s.week, s.day)).sort().at(-1)! : '';
  const nSets = sessions.reduce((a, s) => a + s.items.reduce((b, e) => b + (e.kind === 'kg' ? map[e.name].sets : e.sets!), 0), 0);
  const newEx = [...new Set(active.filter((n) => map[n].choice.kind === 'new').map((n) => exName(n)))];
  const problems = [
    unconfirmed.length ? 'Potwierdź przypisanie ' + unconfirmed.length + ' ćwiczeń.' : '',
    !start ? 'Wybierz datę pierwszego treningu.' : '',
    lastDate > todayStr() ? 'Ostatni trening wypada w przyszłości (' + fmtD(lastDate, true) + '). Przesuń datę startu.' : '',
    !cycleName.trim() ? 'Wpisz nazwę cyklu.' : '',
    !sessions.length ? 'Nie ma nic do zapisania.' : ''
  ].filter(Boolean);

  const save = async () => {
    setBusy(true);
    const rest = defaultRest();
    const imp = newImpId(file);
    const exIds: number[] = [];
    const cycleId = await db.transaction('rw', [db.exercises, db.cycles, db.plans, db.planItems, db.workouts, db.sets], async () => {
      // 1. ćwiczenia: wybrane z biblioteki albo nowe (jedno nowe na tę samą nazwę)
      const exFor: Record<string, number> = {};
      const created: Record<string, number> = {};
      for (const n of active) {
        const c = map[n].choice;
        if (c.kind === 'ex') { exFor[n] = c.id; continue; }
        if (c.kind !== 'new') continue;
        const key = norm(c.name);
        if (!created[key]) {
          created[key] = (await db.exercises.add({ name: c.name.trim(), muscle: c.muscles[0] ?? 'Klatka', muscles: c.muscles.length ? c.muscles : ['Klatka'], equipment: c.equipment, custom: true, imp, timed: kindOf(n) === 'time' || undefined } as Exercise)) as number;
          exIds.push(created[key]);
        }
        exFor[n] = created[key];
      }
      // 2. cykl (zakończony) i treningi (plany) na każdy dzień
      const cid = (await db.cycles.add({ name: cycleName.trim(), perWeek: days.length, startDate: start, endDate: lastDate, note: 'Import z pliku ' + file, imp } as Cycle)) as number;
      const itemFor: Record<string, number> = {};
      const planFor: Record<number, number> = {};
      for (const d of days) {
        const pid = planFor[d] = (await db.plans.add({ cycleId: cid, name: planNames[d].trim() || 'Dzień ' + d, createdAt: new Date().toISOString() } as never)) as number;
        let order = 0;
        for (const n of active.filter((x) => entries.some((e) => e.name === x && e.day === d))) {
          const es = entries.filter((e) => e.name === n && e.day === d).sort((a, b) => a.week - b.week);
          const k = es[0].kind, r = map[n];
          const amounts = es.map((e) => e.amount ?? 0);
          itemFor[d + '|' + n] = (await db.planItems.add({
            planId: pid, exerciseId: exFor[n], order: order++,
            sets: k === 'kg' ? r.sets : es[0].sets!, reps: k === 'kg' ? r.reps : es[0].amount!,
            baseWeight: es[0].weight ?? 0, step: k === 'kg' ? typicalStep(es.map((e) => e.weight!)) : 0,
            freq: 'week', restSec: rest, startDate: start,
            mode: k === 'kg' ? 'weight' : 'reps', repStep: k === 'kg' ? 1 : typicalStep(amounts) || 1,
            unit: unitOf(k), note: ''
          } as PlanItem)) as number;
        }
      }
      // 3. treningi z seriami
      for (const s of sessions) {
        const date = dateOf(s.week, s.day);
        const t0 = new Date(date + 'T18:00:00');
        const exResults: Workout['exResults'] = {};
        s.items.forEach((e) => { if (e.note) exResults[itemFor[s.day + '|' + e.name]] = { note: e.note }; });
        const wid = (await db.workouts.add({
          planId: planFor[s.day], cycleId: cid,
          name: planNames[s.day].trim() || 'Dzień ' + s.day, startedAt: t0.toISOString(), endedAt: new Date(t0.getTime() + 3600e3).toISOString(),
          note: 'Import ze starych zapisków, tydzień ' + s.week, exResults
        } as Workout)) as number;
        for (const e of s.items) {
          const r = map[e.name];
          const n = e.kind === 'kg' ? r.sets : e.sets!;
          const reps = e.kind === 'kg' ? r.reps : e.amount!;
          for (let i = 0; i < n; i++) {
            await db.sets.add({ workoutId: wid, planItemId: itemFor[s.day + '|' + e.name], exerciseId: exFor[e.name], idx: i, weight: e.weight ?? 0, reps, targetReps: reps, unit: e.kind === 'time' ? 'time' : undefined, done: true, doneAt: t0.toISOString() } as WorkoutSet);
          }
        }
      }
      return cid;
    });
    rememberMap(Object.fromEntries(active.map((n) => [norm(n), map[n].choice.kind === 'ex' ? (map[n].choice as { id: number }).id : 0]).filter(([, v]) => v)));
    setBusy(false);
    setDone({ cycleId, exIds, text: 'Zapisano cykl „' + cycleName.trim() + '”: ' + sessions.length + ' treningów, ' + nSets + ' serii' + (exIds.length ? ', ' + exIds.length + ' nowych ćwiczeń' : '') + '.' });
  };
  const undo = async () => {
    if (!done) return;
    await undoCycleImport(done.cycleId);
    setDone(null);
  };

  if (done) return (
    <section className="card pad col gap">
      <span className="strong">Progresja ciężarów ✓</span>
      <span className="muted small">{done.text} Rekordy i wykresy już je uwzględniają.</span>
      <div className="row gap wrap">
        <button className="btn sm" onClick={() => nav('progress/cycle/' + done.cycleId)}>Zobacz postęp cyklu</button>
        <button className="btn sm" onClick={() => nav('progress')}>Rekordy i Postępy</button>
        <button className="btn sm ghost danger" onClick={undo}>Cofnij ten import</button>
      </div>
    </section>
  );

  const sorted = [...exercises].sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  return (
    <section className="col gap" aria-label="Import progresji">
      <div className="card pad col gap-s">
        <span className="strong">Progresja ciężarów</span>
        <span className="muted small">{file}: {names.length} ćwiczeń, {days.length} dni treningowych, {weeks.length} tygodni. {empty ? empty + ' pustych wpisów pominę' + (skippedWeeks.length ? ' (tydzień ' + skippedWeeks.join(', ') + ' bez wpisów)' : '') + '.' : ''}</span>
        {bad.length > 0 && <span className="small warn">Nie rozumiem wartości: {bad.join(', ')}. Te wpisy pominę.</span>}
      </div>

      <div className="col gap-s">
        <div className="row between gap wrap">
          <h2 className="h-sec">1. Przypisz ćwiczenia</h2>
          <button className="btn sm" disabled={!unconfirmed.length} onClick={() => setMap((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, ok: true }])))}>Potwierdź wszystkie</button>
        </div>
        <p className="note">Każda nazwa z pliku musi trafić do właściwego ćwiczenia, żeby rekordy nie dopisały się do innego. Sprawdź podpowiedź, wybierz inne z listy albo utwórz nowe.</p>
        {names.map((n) => {
          const r = map[n], k = kindOf(n), c = r.choice;
          const cands = candidates(n, k, exercises);
          const sure = c.kind === 'ex' && (cands.find((x) => x.exercise.id === c.id)?.score ?? 0) >= SURE;
          const sel = c.kind === 'ex' ? String(c.id) : c.kind;
          const daysOf = [...new Set(entries.filter((e) => e.name === n).map((e) => e.day))];
          return (
            <div key={n} className={'card pad col gap-s map-row' + (r.ok ? ' ok' : '')} data-testid="map-row">
              <div className="row between gap">
                <span className="col grow">
                  <span className="muted small">Z pliku · dzień {daysOf.join(', ')} · {k === 'kg' ? 'ciężar' : k === 'time' ? 'serie × sekundy' : 'serie × powtórzenia'}</span>
                  <span className="strong">{n}</span>
                </span>
                <label className="check-row tight">
                  <input type="checkbox" checked={r.ok} onChange={(e) => set(n, { ok: e.target.checked })} aria-label={'Potwierdź: ' + n} />
                  <span className="small">OK</span>
                </label>
              </div>
              <select className="input" aria-label={'Ćwiczenie dla: ' + n} value={sel} onChange={(e) => {
                const v = e.target.value;
                set(n, { ok: true, choice: v === 'new' ? { kind: 'new', ...guessFor(n, k) } : v === 'skip' ? { kind: 'skip' } : { kind: 'ex', id: Number(v) } });
              }}>
                <option value="new">➕ Nowe ćwiczenie…</option>
                <option value="skip">✕ Pomiń (nie importuj)</option>
                {cands.length > 0 && <optgroup label="Podobne">{cands.map((x) => <option key={'c' + x.exercise.id} value={x.exercise.id}>{x.exercise.name}</option>)}</optgroup>}
                <optgroup label="Wszystkie ćwiczenia">{sorted.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>
              </select>
              {c.kind === 'ex' && <span className={'small ' + (sure ? 'accent' : 'warn')}>{sure ? 'Ta sama nazwa w bibliotece.' : 'Tylko podobna nazwa. Upewnij się, że to to samo ćwiczenie.'}</span>}
              {c.kind === 'new' && (
                <div className="col gap-s">
                  <input className="input" aria-label={'Nazwa nowego ćwiczenia: ' + n} value={c.name} onChange={(e) => set(n, { choice: { ...c, name: e.target.value } })} />
                  {!openMeta[n] ? (
                    <span className="small muted">{c.muscles.join(', ') || 'bez partii'} · {c.equipment} <button className="link-btn" onClick={() => setOpenMeta({ ...openMeta, [n]: true })}>zmień partie i sprzęt</button></span>
                  ) : <>
                  <div className="chips wrap">
                    {[...new Set([...MUSCLES, ...c.muscles])].map((m) => <Chip key={m} active={c.muscles.includes(m)} onClick={() => set(n, { choice: { ...c, muscles: c.muscles.includes(m) ? c.muscles.filter((x) => x !== m) : [...c.muscles, m] } })}>{m}</Chip>)}
                  </div>
                  <div className="chips wrap">
                    {data.equipment.map((q) => <Chip key={q} active={c.equipment === q} onClick={() => set(n, { choice: { ...c, equipment: q } })}>{q}</Chip>)}
                  </div>
                  </>}
                  {cands.length > 0 && <span className="small muted">Podobne w bibliotece: {cands.map((x) => (
                    <button key={x.exercise.id} className="link-btn" onClick={() => set(n, { ok: true, choice: { kind: 'ex', id: x.exercise.id } })}>{x.exercise.name}</button>
                  ))}</span>}
                </div>
              )}
              {dupes.has(n) && <span className="small warn">Inna nazwa z pliku też trafia do tego ćwiczenia. Sprawdź, czy tak ma być.</span>}
              {k === 'kg' && c.kind !== 'skip' && (
                <div className="two">
                  <Stepper label="Serie" value={r.sets} onChange={(v) => set(n, { sets: v })} />
                  <Stepper label="Powtórzenia" value={r.reps} onChange={(v) => set(n, { reps: v })} />
                </div>
              )}
            </div>
          );
        })}
        <p className="note">W pliku przy ciężarze nie ma serii ani powtórzeń. Ustaw je dla każdego ćwiczenia (domyślnie 3×8), bo od nich zależy szacowany 1RM.</p>
      </div>

      <div className="card pad col gap">
        <h2 className="h-sec">2. Daty i cykl</h2>
        <label className="field"><span className="label">Nazwa cyklu</span><input className="input" value={cycleName} onChange={(e) => setCycleName(e.target.value)} /></label>
        <label className="field"><span className="label">Data pierwszego treningu (tydzień 1, dzień {days[0]})</span><input className="input" type="date" aria-label="Data pierwszego treningu" max={todayStr()} value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <NumChoice label="Odstęp między tygodniami z pliku" values={[7, 10, 14]} value={gap} onChange={(v) => setGap(Math.max(1, Math.round(v)))} fmt={(v) => v + ' dni'} unit="dni" />
        {days.map((d) => (
          <div key={d} className="field">
            <span className="label">Dzień {d} z pliku: który dzień tygodnia</span>
            <div className="row gap-s wrap">
              <input className="input day-name" aria-label={'Nazwa treningu dla dnia ' + d} value={planNames[d]} onChange={(e) => setPlanNames({ ...planNames, [d]: e.target.value })} />
              <div className="chips wrap">
                {Array.from({ length: Math.min(gap, 7) }, (_, o) => <Chip key={o} active={offsets[d] === o} onClick={() => setOffsets({ ...offsets, [d]: o })}>{start ? weekday(addDays(start, o)) : '+' + o}</Chip>)}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card pad col gap-s">
        <h2 className="h-sec">3. Podgląd</h2>
        {start ? (
          <>
            <span className="small">Cykl „{cycleName}” od {fmtD(start, true)} do {lastDate ? fmtD(lastDate, true) : '…'}: {sessions.length} treningów, {nSets} serii.{newEx.length ? ' Nowe ćwiczenia: ' + newEx.join(', ') + '.' : ''}</span>
            <div className="preview">
              {sessions.map((s) => {
                const date = dateOf(s.week, s.day);
                return (
                  <div key={s.week + '-' + s.day} className="preview-row top">
                    <span className="col nowrap"><span className="strong">{weekday(date)} {fmtD(date, true)}</span><span className="muted small">T{s.week} · {planNames[s.day]}</span></span>
                    <span className="grow small">{s.items.map((e) => <span key={e.name} className="pv-ex">{exName(e.name)} <span className="muted">{setTxt(e)}</span>{e.note && <span className="warn"> ({e.note})</span>}</span>)}</span>
                  </div>
                );
              })}
            </div>
          </>
        ) : <span className="muted small">Wybierz datę pierwszego treningu, a pokażę, kiedy wypadnie każdy trening.</span>}
      </div>

      {problems.length > 0 && <div className="col">{problems.map((p) => <span key={p} className="small warn">{p}</span>)}</div>}
      <button className="btn primary block" disabled={problems.length > 0 || busy} onClick={save}>Zapisz {sessions.length} treningów jako cykl</button>
    </section>
  );
}

// ---------------- historia importów ----------------

/** Wcześniejsze importy z możliwością cofnięcia, plus usunięcie wszystkich pomiarów. Usunięcia idą też do chmury. */
export function ImportHistory({ data }: { data: AllData }) {
  const list = importHistory(data.measurements, data.cycles);
  const [msg, setMsg] = useState('');
  const range = (e: { from?: string; to?: string }) => (e.from ? fmtD(e.from, true) + (e.to && e.to !== e.from ? ' – ' + fmtD(e.to, true) : '') : '');
  return (
    <section className="col gap-s" aria-label="Historia importów">
      <h2 className="h-sec">Historia importów</h2>
      {list.length ? (
        <div className="list card">
          {list.map((e) => (
            <div key={e.imp} className="list-row">
              <span className="col grow">
                <span className="strong">{e.kind === 'meas' ? 'Pomiary ciała' : 'Cykl „' + e.cycle!.name + '”'}</span>
                <span className="muted small">
                  {e.file}{e.at ? ', wczytano ' + fmtD(e.at, true) : ''} · {e.kind === 'meas' ? e.count + ' dni' + (e.filled ? ' + ' + e.filled + ' uzupełnionych' : '') : data.workouts.filter((w) => w.cycleId === e.cycle!.id).length + ' treningów'} · {range(e)}
                </span>
              </span>
              <button className="btn sm ghost danger" onClick={async () => {
                const what = e.kind === 'meas' ? 'pomiary z tego importu (' + e.count + ' dni' + (e.filled ? ', a z ' + e.filled + ' dni zdejmę dopisane wartości' : '') + ')' : 'cykl „' + e.cycle!.name + '” ze wszystkimi treningami i seriami';
                if (!window.confirm('Cofnąć import? Usunę ' + what + '. Z chmury też.')) return;
                if (e.kind === 'meas') await undoMeasImport(e.imp); else await undoCycleImport(e.cycle!.id);
                setMsg('Cofnięto import. Możesz wczytać plik jeszcze raz.');
              }}>Cofnij</button>
            </div>
          ))}
        </div>
      ) : <p className="note">Brak importów do cofnięcia.</p>}
      {msg && <p className="note accent">{msg}</p>}
      {data.measurements.length > 0 && (
        <button className="btn ghost danger" onClick={async () => {
          if (!window.confirm('Usunąć WSZYSTKIE pomiary ciała (' + data.measurements.length + ')? Tego nie da się cofnąć. Usunę je też z chmury.')) return;
          await deleteAllMeasurements();
          setMsg('Usunięto wszystkie pomiary.');
        }}>Usuń wszystkie pomiary ({data.measurements.length})</button>
      )}
      <p className="note">Pomiary z importu sprzed tej wersji nie mają znacznika importu. Jeśli wczytałeś je źle, usuń wszystkie pomiary albo pojedyncze w Postępy → Ciało, a potem wczytaj plik jeszcze raz.</p>
    </section>
  );
}
