import { useRef, useState } from 'react';
import type { AllData } from '../data';
import { ALL_TABLES, db } from '../db';
import {
  activeCycle, fmtD, fmtLongY, fmtW, isBw, measInScope, measureKeys, num, effortsFor, epley, fmtAmt, fmtSec, pluralSets, recordsOf, resolveScope, resultTxt, ruleTxt, sessionsFor, strengthProgress, target, type Scope
} from '../logic';
import { TopBar } from '../components/ui';
import { goalsText } from '../components/CycleGoals';
import { nav } from '../router';

/** Tekst dla AI: plany, progres (całość + aktywny cykl) i pomiary. */
export function aiSummary(data: AllData) {
  const L: string[] = ['# Dziennik siłowni: eksport (' + fmtLongY() + ')', ''];
  const ac0 = activeCycle(data.cycles);
  const cyc = ac0 ? [ac0] : [];
  L.push('## Treningi w cyklu' + (ac0 ? ' „' + ac0.name + '” (od ' + fmtD(ac0.startDate, true) + (ac0.perWeek ? ', ' + ac0.perWeek + '× w tygodniu' : '') + ')' : '') + ': ciężar na dziś i progresja');
  if (ac0?.note) L.push('Notatka do cyklu: ' + ac0.note);
  const gl = ac0 ? goalsText(data, ac0) : [];
  if (gl.length) L.push('Cele cyklu:', ...gl.map((x) => '- ' + x));
  data.plans.filter((p) => !p.archived && cyc.some((c) => c.id === p.cycleId)).forEach((p) => {
    L.push('### ' + p.name);
    data.planItems.filter((i) => i.planId === p.id).forEach((i) => {
      const e = data.exMap.get(i.exerciseId);
      const t = target(i, sessionsFor(i.id, data.sets, data.wMap));
      L.push('- ' + e?.name + ': ' + i.sets + '×' + fmtAmt(t.reps, i.unit) + ' @ ' + fmtW(t.weight, isBw(e) || i.unit === 'time') + ' (start ' + fmtW(i.baseWeight, isBw(e)) + ', ' + ruleTxt(i) + ', przerwa ' + i.restSec + ' s)' + (i.note ? '. Notatka: ' + i.note : ''));
    });
  });
  const block = (title: string, scope: Scope) => {
    const info = resolveScope(scope, data.workouts, data.plans, data.cycles);
    const st = strengthProgress(data.sets, data.workouts, info);
    L.push('', '## Progres siłowy: ' + title + (info.from ? ' (od ' + fmtD(info.from, true) + ')' : '') + ', treningów: ' + info.workoutIds.size);
    if (!st.length) L.push('- brak danych');
    st.forEach((x) => {
      const e = data.exMap.get(x.exerciseId);
      if (x.timed) { L.push('- ' + e?.name + ' (na czas): ' + fmtSec(x.first.reps) + ' → ' + fmtSec(x.last.reps) + (x.last.weight ? ' z +' + num(x.last.weight) + ' kg' : '') + ', ' + x.sessions.length + ' sesji'); return; }
      L.push('- ' + e?.name + ': ' + fmtW(x.first.weight, isBw(e)) + ' → ' + fmtW(x.last.weight, isBw(e)) + ' (' + (x.gain >= 0 ? '+' : '') + num(x.gain) + ' kg, ' + x.sessions.length + ' sesji, e1RM ' + num(Math.round(x.first.e1rm)) + ' → ' + num(Math.round(x.last.e1rm)) + ' kg)');
    });
    const meas = measInScope(data.measurements, info);
    const keys = measureKeys(data.measurements);
    const lines = keys.map(([k, l, u]) => {
      const v = meas.filter((m) => m.values[k] != null);
      return v.length ? '- ' + l + ': ' + num(v[0].values[k]) + ' → ' + num(v[v.length - 1].values[k]) + ' ' + u : null;
    }).filter(Boolean) as string[];
    if (lines.length) L.push('Pomiary ciała w tym zakresie:', ...lines);
    const notes = meas.filter((m) => m.note).slice(-5);
    if (notes.length) L.push('Notatki do pomiarów (ostatnie):', ...notes.map((m) => '- ' + fmtD(m.date, true) + ': ' + m.note));
  };
  block('całość', { kind: 'all' });
  const ac = activeCycle(data.cycles);
  if (ac) block('aktywny cykl „' + ac.name + '”', { kind: 'cycle', id: ac.id });
  // rekordy (wszystkie czasy, z ręcznie wpisanymi wynikami historycznymi)
  const recLines: string[] = [];
  data.exercises.forEach((e) => {
    const ef = effortsFor(e.id, data.sets, data.wMap, data.prs);
    if (!ef.length) return;
    const r = recordsOf(ef);
    const parts: string[] = [];
    if (r.maxTime) parts.push('najdłużej ' + fmtSec(r.maxTime.reps) + (r.maxTime.weight ? ' z +' + num(r.maxTime.weight) + ' kg' : '') + ' (' + fmtD(r.maxTime.date, true) + ')');
    if (r.e1rm && r.e1rm.weight > 0) parts.push('szac. 1RM ' + num(Math.round(r.e1rm.e1rm * 2) / 2) + ' kg z ' + num(r.e1rm.weight) + '×' + r.e1rm.reps + ' (' + fmtD(r.e1rm.date, true) + ')');
    r.rm.forEach((x) => { if (x.best && x.best.weight > 0) parts.push(x.reps + 'RM ' + num(x.best.weight) + ' kg'); });
    if (r.maxReps && (isBw(e) || !r.e1rm?.weight)) parts.push('max ' + r.maxReps.reps + ' powt.');
    const man = data.prs.filter((p) => p.exerciseId === e.id);
    recLines.push('- ' + e.name + ': ' + parts.join(', ') + (man.length ? '. Wpisane ręcznie: ' + man.map((p) => (p.unit === 'time' ? fmtSec(p.reps) : num(p.weight) + '×' + p.reps) + ' (' + fmtD(p.date, true) + (p.note ? ', ' + p.note : '') + ')').join('; ') : ''));
  });
  if (recLines.length) L.push('', '## Rekordy', ...recLines);
  const recent = data.workouts.filter((w) => w.endedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 5);
  if (recent.length) {
    L.push('', '## Ostatnie treningi (✗ = seria niezrobiona, MC = masa ciała)');
    recent.forEach((w) => {
      const s = data.sets.filter((x) => x.workoutId === w.id && x.done);
      L.push('- ' + fmtD(w.startedAt, true) + ' ' + w.name + ': ' + pluralSets(s.length) + (w.note ? '. Notatka: ' + w.note : ''));
      const groups = new Map<number, typeof s>();
      data.sets.filter((x) => x.workoutId === w.id).forEach((x) => { if (!groups.has(x.planItemId)) groups.set(x.planItemId, []); groups.get(x.planItemId)!.push(x); });
      groups.forEach((arr, pid) => {
        if (!arr.some((x) => x.done)) return;
        const e = data.exMap.get(arr[0].exerciseId);
        const sets = arr.sort((a, b) => a.idx - b.idx).map((x) => (x.done ? '' : '✗') + (x.unit === 'time' ? (x.weight ? '+' + num(x.weight) + 'kg ' : '') + fmtSec(x.reps) : (isBw(e) && !x.weight ? 'MC' : num(x.weight)) + '×' + x.reps)).join(', ');
        const r = resultTxt(w.exResults?.[pid]);
        L.push('  - ' + e?.name + ': ' + sets + (r ? ' (' + r + ')' : ''));
      });
    });
  }
  return L.join('\n');
}

const download = (name: string, text: string, type: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const csvCell = (v: unknown) => { const s = v == null ? '' : String(v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = (rows: unknown[][]) => '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\n');

export default function Export({ data }: { data: AllData }) {
  const text = aiSummary(data);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const stamp = new Date().toISOString().slice(0, 10);

  const exportJson = async () => {
    const out: Record<string, unknown> = { app: 'dziennik-silowni', version: 1, exportedAt: new Date().toISOString() };
    for (const t of ALL_TABLES) out[t] = await db.table(t).toArray();
    download('silownia-' + stamp + '.json', JSON.stringify(out, null, 2), 'application/json');
  };
  /** CSV pobierane pojedynczo (telefon zwykle przepuszcza tylko jedno pobieranie naraz). */
  const csvSets = () => {
    const rows: unknown[][] = [['data', 'cykl', 'trening', 'ćwiczenie', 'seria', 'ciężar_kg', 'powtórzenia_lub_sekundy', 'cel', 'jednostka', 'zrobiona', 'wynik_ćwiczenia', 'notatka_ćwiczenia', 'notatka_treningu']];
    const sorted = data.sets.filter((s) => data.wMap.get(s.workoutId)?.endedAt)
      .sort((a, b) => data.wMap.get(a.workoutId)!.startedAt.localeCompare(data.wMap.get(b.workoutId)!.startedAt) || a.workoutId - b.workoutId || a.planItemId - b.planItemId || a.idx - b.idx);
    sorted.forEach((s) => {
      const w = data.wMap.get(s.workoutId)!;
      rows.push([w.startedAt.slice(0, 10), data.cycles.find((c) => c.id === w.cycleId)?.name ?? '', w.name, data.exMap.get(s.exerciseId)?.name, s.idx + 1, num(s.weight), s.reps, s.targetReps, s.unit === 'time' ? 's' : 'powt', s.done ? 'tak' : 'nie', s.idx === 0 ? resultTxt(w.exResults?.[s.planItemId], false) : '', s.idx === 0 ? w.exResults?.[s.planItemId]?.note ?? '' : '', s.idx === 0 ? w.note ?? '' : '']);
    });
    download('silownia-serie-' + stamp + '.csv', csv(rows), 'text/csv');
  };
  const csvMeas = () => {
    const keys = measureKeys(data.measurements);
    const m: unknown[][] = [['data', ...keys.map(([, l, u]) => l + ' (' + u + ')'), 'notatka']];
    data.measurements.forEach((x) => m.push([x.date, ...keys.map(([k]) => (x.values[k] != null ? num(x.values[k]) : '')), x.note ?? '']));
    download('silownia-pomiary-' + stamp + '.csv', csv(m), 'text/csv');
  };
  const csvPrs = () => {
    const prRows: unknown[][] = [['data', 'ćwiczenie', 'ciężar_kg', 'powtórzenia_lub_sekundy', 'jednostka', 'szac_1RM_kg', 'notatka']];
    data.prs.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach((p) => prRows.push([p.date, data.exMap.get(p.exerciseId)?.name, num(p.weight), p.reps, p.unit === 'time' ? 's' : 'powt', p.unit === 'time' ? '' : num(Math.round(epley(p.weight, p.reps) * 10) / 10), p.note ?? '']));
    download('silownia-rekordy-' + stamp + '.csv', csv(prRows), 'text/csv');
  };
  const csvCycles = () => {
    const rows: unknown[][] = [['cykl', 'start', 'koniec', 'treningów_w_tygodniu', 'treningi_zrobione', 'notatka', 'cele']];
    [...data.cycles].sort((a, b) => a.startDate.localeCompare(b.startDate)).forEach((c) => rows.push([
      c.name, c.startDate, c.endDate ?? '', c.perWeek ?? '', data.workouts.filter((w) => w.endedAt && w.cycleId === c.id).length, c.note ?? '', goalsText(data, c).join(' | ')
    ]));
    download('silownia-cykle-' + stamp + '.csv', csv(rows), 'text/csv');
  };
  const csvEx = () => {
    const exRows: unknown[][] = [['nazwa', 'partie', 'sprzęt', 'na_czas']];
    data.exercises.forEach((e) => exRows.push([e.name, (e.muscles ?? [e.muscle]).join(', '), e.equipment, e.timed ? 'tak' : '']));
    download('silownia-cwiczenia-' + stamp + '.csv', csv(exRows), 'text/csv');
  };
  const importJson = async (f: File) => {
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== 'dziennik-silowni') throw new Error('To nie jest kopia z tej aplikacji.');
      if (!window.confirm('Zastąpić wszystkie obecne dane danymi z pliku?')) return;
      await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
        for (const t of ALL_TABLES) { await db.table(t).clear(); if (Array.isArray(j[t])) await db.table(t).bulkAdd(j[t]); }
      });
      setMsg('Wczytano kopię z ' + (j.exportedAt ? fmtD(j.exportedAt, true) : 'pliku') + '.');
    } catch (e) { setMsg('Nie udało się wczytać: ' + (e as Error).message); }
  };

  return (
    <div className="page">
      <TopBar title="Eksport i AI" backTo="progress" />
      <section className="card pad col gap">
        <span className="strong">Podsumowanie dla AI</span>
        <span className="muted small">Gotowy tekst do wklejenia w czat z AI: plany, progres siłowy (całość i aktywny cykl), rekordy i pomiary.</span>
        <pre className="mono">{text}</pre>
        <button className="btn primary" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>{copied ? 'Skopiowano ✓' : 'Kopiuj tekst'}</button>
      </section>

      <section className="col gap-s">
        <h2 className="h-sec">Pobierz dane</h2>
        <button className="card pad col tile" onClick={exportJson}><span className="strong">JSON</span><span className="muted small">Wszystko w jednym pliku (kopia zapasowa)</span></button>
        <div className="card pad col gap-s">
          <span className="strong">CSV (Excel)</span>
          <span className="muted small">Każdy plik pobierasz osobno.</span>
          <div className="two">
            <button className="btn" onClick={csvSets}>Serie z treningów</button>
            <button className="btn" onClick={csvMeas} disabled={!data.measurements.length}>Pomiary ciała</button>
            <button className="btn" onClick={csvPrs} disabled={!data.prs.length}>Rekordy wpisane</button>
            <button className="btn" onClick={csvEx}>Ćwiczenia</button>
            <button className="btn" onClick={csvCycles} disabled={!data.cycles.length}>Cykle i cele</button>
          </div>
        </div>
        <button className="btn ghost" onClick={() => fileRef.current?.click()}>Wczytaj kopię JSON</button>
        <button className="card pad col tile" onClick={() => nav('import')}><span className="strong">Import starych zapisków (CSV)</span><span className="muted small">Pomiary ciała i progresja ciężarów z przypisaniem do Twoich ćwiczeń</span></button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} />
        {msg && <p className="note">{msg}</p>}
      </section>

      <section className="card pad col gap">
        <span className="strong">Połącz agenta AI</span>
        <span className="muted small">Następny krok: serwer MCP, przez który agent (np. Claude) będzie czytał Twoje treningi i pomiary, a za Twoją zgodą zmieniał plan i progresję. Synchronizacja z Supabase jest już podstawą, do której agent się podłączy. Na razie użyj tekstu powyżej albo pliku JSON.</span>
      </section>

      <p className="note">Dane są zapisane w tej przeglądarce, a po zalogowaniu także w Twojej chmurze Supabase. Kopia JSON i tak się przyda. Domyślną przerwę i cel wagi ustawisz w <button className="link" onClick={() => nav('account')}>Ustawieniach</button>.</p>
    </div>
  );
}
