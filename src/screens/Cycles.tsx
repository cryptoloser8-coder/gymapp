import { useState } from 'react';
import { createCycle } from '../actions';
import { selectCycle, useSelectedCycle, type AllData } from '../data';
import { db, loadSamplePlans } from '../db';
import { fmtD, pluralWorkouts, todayStr } from '../logic';
import type { Cycle } from '../db';
import { back, nav } from '../router';
import { Chip, TopBar } from '../components/ui';
import { cleanGoals, GoalsEditor } from '../components/CycleGoals';
import type { CycleGoals } from '../db';

/** Lista cykli: wybór cyklu, w którym pracujesz, i tworzenie nowego. */
export default function Cycles({ data, creating, editId }: { data: AllData; creating?: boolean; editId?: number }) {
  const sel = useSelectedCycle(data);
  const cycles = [...data.cycles].sort((a, b) => b.startDate.localeCompare(a.startDate) || b.id - a.id);
  if (creating) return <NewCycle data={data} />;
  const editing = editId != null ? data.cycles.find((c) => c.id === editId) : undefined;
  if (editing) return <EditCycle data={data} cycle={editing} />;
  return (
    <div className="page">
      <TopBar title="Cykle treningowe" backTo="plan" right={<button className="btn primary sm" onClick={() => nav('cycles/new')}>+ Nowy cykl</button>} />
      <p className="note">Cykl to blok treningowy, np. 3–4 treningi w tygodniu przez kilka tygodni. W cyklu są treningi (A, B, C…), a w nich ćwiczenia z progresją. Każdy cykl ma swój osobny postęp.</p>
      <div className="list card">
        {cycles.map((c) => {
          const plans = data.plans.filter((p) => p.cycleId === c.id && !p.archived);
          const done = data.workouts.filter((w) => w.endedAt && (w.cycleId === c.id)).length;
          return (
            <div className="list-row" key={c.id}>
              <button className="col grow plain" onClick={() => { selectCycle(c.id); nav(''); }}>
                <span className="strong">{c.id === sel?.id ? '● ' : ''}{c.name}</span>
                <span className="muted small">{fmtD(c.startDate, true)} – {c.endDate ? fmtD(c.endDate, true) : 'trwa'}{c.perWeek ? ' · ' + c.perWeek + '× w tygodniu' : ''}</span>
                <span className="muted small">{plans.map((p) => p.name).join(', ') || 'brak treningów'} · {pluralWorkouts(done)} zrobionych</span>
                {c.note && <span className="small cycle-note">{c.note}</span>}
              </button>
              <span className="col gap-s">
                <button className="btn ghost sm" onClick={() => nav('progress/cycle/' + c.id)}>Postęp</button>
                <button className="btn ghost sm" onClick={() => nav('cycles/edit/' + c.id)}>Edytuj</button>
              </span>
            </div>
          );
        })}
        {!cycles.length && (
          <div className="empty">
            Nie masz jeszcze cyklu. Utwórz pierwszy albo wczytaj przykładowy (Push / Pull / Nogi, 3× w tygodniu).
            <div className="row gap wrap">
              <button className="btn primary" onClick={() => nav('cycles/new')}>Nowy cykl</button>
              <button className="btn ghost" onClick={async () => { const id = await loadSamplePlans(); selectCycle(id); nav(''); }}>Wczytaj przykładowy</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function NewCycle({ data }: { data: AllData }) {
  const prev = useSelectedCycle(data);
  const [name, setName] = useState('Cykl ' + (data.cycles.length + 1));
  const [perWeek, setPerWeek] = useState(prev?.perWeek ?? 3);
  const [start, setStart] = useState(todayStr());
  const [note, setNote] = useState('');
  const [goals, setGoals] = useState<CycleGoals>({});
  const [copy, setCopy] = useState<number | null>(prev && data.plans.some((p) => p.cycleId === prev.id && !p.archived) ? prev.id : null);
  const source = data.cycles.filter((c) => data.plans.some((p) => p.cycleId === c.id && !p.archived));
  const open = data.cycles.filter((c) => !c.endDate && c.startDate <= start);
  return (
    <div className="page">
      <TopBar title="Nowy cykl" backTo="cycles" />
      <label className="field"><span className="label">Nazwa cyklu</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="field">
        <span className="label">Treningów w tygodniu</span>
        <div className="chips wrap">{[2, 3, 4, 5, 6].map((n) => <Chip key={n} active={perWeek === n} onClick={() => setPerWeek(n)}>{n}×</Chip>)}</div>
      </div>
      <label className="field"><span className="label">Start</span><input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      <div className="field">
        <span className="label">Treningi na start</span>
        <div className="chips wrap">
          <Chip active={copy === null} onClick={() => setCopy(null)}>Pusty, dodam treningi</Chip>
          {source.map((c) => <Chip key={c.id} active={copy === c.id} onClick={() => setCopy(c.id)}>Kopiuj z: {c.name}</Chip>)}
        </div>
        {copy !== null && <span className="note">Skopiuję treningi i ćwiczenia. Ciężar startowy każdego ćwiczenia = Twój obecny ciężar, więc progresja jedzie dalej, a postęp nowego cyklu liczy się od zera.</span>}
      </div>
      <label className="field"><span className="label">Notatka do cyklu (opcjonalnie)</span><textarea className="input textarea" rows={3} placeholder="np. cel: redukcja do 90 kg, 4 treningi, deload w 5. tygodniu" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <GoalsEditor data={data} value={goals} onChange={setGoals} startDate={start} cycleId={copy ?? undefined} preview />
      {open.length > 0 && <p className="note">Trwający cykl ({open.map((c) => c.name).join(', ')}) zakończy się dzień przed startem nowego. Jego postęp zostaje w historii.</p>}
      <div className="sticky-foot">
        <button className="btn primary block" onClick={async () => {
          const id = await createCycle({ name: name.trim() || 'Cykl', startDate: start, perWeek, copyFrom: copy, note: note.trim() || undefined, goals: cleanGoals(goals) });
          if (copy === null) nav('editor/new/' + id); else nav('');
        }}>{copy === null ? 'Utwórz cykl i dodaj pierwszy trening' : 'Utwórz cykl'}</button>
      </div>
    </div>
  );
}

export function CycleActions({ data, id }: { data: AllData; id: number }) {
  const c = data.cycles.find((x) => x.id === id);
  if (!c) return null;
  return (
    <span className="row gap wrap">
      <button className="btn sm" onClick={() => nav('cycles/edit/' + c.id)}>Edytuj</button>
      {!c.endDate ? (
        <button className="btn sm" onClick={() => { if (window.confirm('Zakończyć cykl „' + c.name + '” dziś?')) db.cycles.update(c.id, { endDate: todayStr() }); }}>Zakończ cykl</button>
      ) : (
        <button className="btn sm" onClick={() => db.cycles.update(c.id, { endDate: null })}>Wznów</button>
      )}
      <button className="btn ghost sm" onClick={async () => {
        const plans = data.plans.filter((p) => p.cycleId === c.id);
        const used = data.workouts.some((w) => w.cycleId === c.id);
        if (used) { window.alert('Ten cykl ma zapisane treningi, więc go nie usuwam. Możesz go zakończyć.'); return; }
        if (!window.confirm('Usunąć pusty cykl „' + c.name + '” razem z ' + plans.length + ' treningami?')) return;
        await db.transaction('rw', db.cycles, db.plans, db.planItems, async () => {
          for (const p of plans) { await db.planItems.where('planId').equals(p.id).delete(); await db.plans.delete(p.id); }
          await db.cycles.delete(c.id);
        });
        back('cycles');
      }}>Usuń</button>
    </span>
  );
}

/** Edycja cyklu: nazwa, daty, treningi w tygodniu i notatka. */
function EditCycle({ data, cycle }: { data: AllData; cycle: Cycle }) {
  const [name, setName] = useState(cycle.name);
  const [perWeek, setPerWeek] = useState(cycle.perWeek ?? 3);
  const [start, setStart] = useState(cycle.startDate);
  const [ended, setEnded] = useState(!!cycle.endDate);
  const [end, setEnd] = useState(cycle.endDate ?? todayStr());
  const [note, setNote] = useState(cycle.note ?? '');
  const [goals, setGoals] = useState<CycleGoals>(cycle.goals ?? {});
  const ws = data.workouts.filter((w) => w.cycleId === cycle.id && w.endedAt).map((w) => w.startedAt.slice(0, 10)).sort();
  const before = ws.filter((d) => d < start).length;
  const after = ended ? ws.filter((d) => d > end).length : 0;
  const bad = ended && end < start;
  const save = async () => {
    await db.transaction('rw', db.cycles, db.plans, db.planItems, async () => {
      await db.cycles.update(cycle.id, { name: name.trim() || cycle.name, perWeek, startDate: start, endDate: ended ? end : null, note: note.trim(), goals: cleanGoals(goals) });
      // ćwiczenia, które startowały razem z cyklem, startują z nową datą
      if (start !== cycle.startDate) {
        const pids = data.plans.filter((p) => p.cycleId === cycle.id).map((p) => p.id);
        for (const pi of data.planItems.filter((i) => pids.includes(i.planId) && i.startDate === cycle.startDate)) await db.planItems.update(pi.id, { startDate: start });
      }
    });
    back('cycles');
  };
  return (
    <div className="page">
      <TopBar title="Edytuj cykl" sub={cycle.name} backTo="cycles" />
      <label className="field"><span className="label">Nazwa cyklu</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="field">
        <span className="label">Treningów w tygodniu</span>
        <div className="chips wrap">{[2, 3, 4, 5, 6].map((n) => <Chip key={n} active={perWeek === n} onClick={() => setPerWeek(n)}>{n}×</Chip>)}</div>
      </div>
      <label className="field"><span className="label">Start cyklu</span><input className="input" type="date" aria-label="Start cyklu" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
      <div className="field">
        <span className="label">Koniec</span>
        <div className="chips wrap">
          <Chip active={!ended} onClick={() => setEnded(false)}>Trwa</Chip>
          <Chip active={ended} onClick={() => setEnded(true)}>Zakończony</Chip>
        </div>
        {ended && <input className="input" type="date" aria-label="Koniec cyklu" value={end} onChange={(e) => e.target.value && setEnd(e.target.value)} />}
      </div>
      <label className="field"><span className="label">Notatka do cyklu</span><textarea className="input textarea" rows={4} placeholder="np. cel cyklu, dieta, jak się czułeś, co zmienić w następnym" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <GoalsEditor data={data} value={goals} onChange={setGoals} startDate={start} cycleId={cycle.id} />
      {bad && <p className="note warn">Koniec nie może być przed startem.</p>}
      {(before > 0 || after > 0) && <p className="note warn">{before > 0 ? before + ' treningów z tego cyklu jest przed nową datą startu' : ''}{before > 0 && after > 0 ? ', a ' : ''}{after > 0 ? after + ' po dacie końca' : ''}. Zostaną w cyklu, ale sprawdź, czy daty się zgadzają.</p>}
      <div className="sticky-foot"><button className="btn primary block" disabled={bad} onClick={save}>Zapisz zmiany</button></div>
    </div>
  );
}
