import { useRef, useState } from 'react';
import type { AllData } from '../data';
import { ALL_TABLES, db } from '../db';
import { fmtD, measureKeys, num, epley, resultTxt } from '../logic';
import { TopBar } from '../components/ui';
import { goalsText } from '../components/CycleGoals';
import { nav } from '../router';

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
    const rows: unknown[][] = [['data', 'cykl', 'trening', 'ćwiczenie', 'seria', 'ciężar_kg', 'powtórzenia_lub_sekundy', 'cel', 'jednostka', 'zrobiona', 'wynik_ćwiczenia', 'notatka_ćwiczenia', 'notatka_treningu', 'rozgrzewka']];
    const sorted = data.sets.filter((s) => data.wMap.get(s.workoutId)?.endedAt)
      .sort((a, b) => data.wMap.get(a.workoutId)!.startedAt.localeCompare(data.wMap.get(b.workoutId)!.startedAt) || a.workoutId - b.workoutId || a.planItemId - b.planItemId || a.idx - b.idx);
    sorted.forEach((s) => {
      const w = data.wMap.get(s.workoutId)!;
      rows.push([w.startedAt.slice(0, 10), data.cycles.find((c) => c.id === w.cycleId)?.name ?? '', w.name, data.exMap.get(s.exerciseId)?.name, s.idx + 1, num(s.weight), s.reps, s.targetReps, s.unit === 'time' ? 's' : 'powt', s.done ? 'tak' : 'nie', s.idx === 0 ? resultTxt(w.exResults?.[s.planItemId], false) : '', s.idx === 0 ? w.exResults?.[s.planItemId]?.note ?? '' : '', s.idx === 0 ? w.note ?? '' : '', s.idx === 0 && w.warmDone?.[s.planItemId] ? 'tak' : '']);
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
    const exRows: unknown[][] = [['nazwa', 'partie', 'sprzęt', 'na_czas', 'główny_bój']];
    data.exercises.forEach((e) => exRows.push([e.name, (e.muscles ?? [e.muscle]).join(', '), e.equipment, e.timed ? 'tak' : '', e.main ? 'tak' : '']));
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
      <TopBar title="Eksport i kopia danych" backTo="more" />
      <button className="card pad col tile" onClick={() => nav('reports')}><span className="strong">Tekst dla AI jest teraz w Raportach</span><span className="muted small">Otwórz raport (tydzień, miesiąc, cykl, własny zakres) i użyj „Kopiuj dla AI”. Możesz dołączyć plan, wszystkie serie i rekordy.</span></button>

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
        <span className="muted small">Następny krok: serwer MCP, przez który agent (np. Claude) będzie czytał Twoje treningi i pomiary, a za Twoją zgodą zmieniał plan i progresję. Synchronizacja z Supabase jest już podstawą, do której agent się podłączy. Na razie użyj „Kopiuj dla AI” w Raportach albo pliku JSON.</span>
      </section>

      <p className="note">Dane są zapisane w tej przeglądarce, a po zalogowaniu także w Twojej chmurze Supabase. Kopia JSON i tak się przyda. Domyślną przerwę i cel wagi ustawisz w <button className="link" onClick={() => nav('account')}>Ustawieniach</button>.</p>
    </div>
  );
}
