import { useState } from 'react';
import { deleteExercise, mergeExercise } from '../actions';
import type { AllData } from '../data';
import { db, MUSCLES, type Exercise } from '../db';
import { abbr, exMeta, fmtAmt, fmtW, isBw, musclesOf, rankPlanItems, sessionsFor, target } from '../logic';
import { back, nav } from '../router';
import { Chip, Icon, ICONS, TopBar } from '../components/ui';

/** Lista ćwiczeń z wyszukiwarką i filtrem; używana w zakładce i przy dodawaniu do planu. */
export function ExerciseList({ data, onPick, inPlan, title, onBack }: {
  data: AllData; onPick?: (e: Exercise) => void; inPlan?: Set<number>; title: string; onBack?: () => void;
}) {
  const [q, setQ] = useState('');
  const [filt, setFilt] = useState('Wszystkie');
  const [creating, setCreating] = useState(false);
  const pick = !!onPick;
  const list = data.exercises
    .filter((e) => (filt === 'Wszystkie' || musclesOf(e).includes(filt)) && e.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));

  const currentWeight = (e: Exercise) => {
    const pi = rankPlanItems(data.planItems.filter((i) => i.exerciseId === e.id && !data.plans.find((p) => p.id === i.planId)?.archived), data.plans, data.cycles)[0];
    if (!pi) return '';
    const t = target(pi, sessionsFor(pi.id, data.sets, data.wMap));
    return pi.unit === 'time' ? (t.weight ? '+' + fmtW(t.weight) + ' · ' : '') + fmtAmt(t.reps, 'time') : fmtW(t.weight, isBw(e)) + ' × ' + t.reps;
  };

  if (creating) return <NewExercise data={data} initialName={q} onDone={(e) => { setCreating(false); if (e && onPick) onPick(e); }} />;

  return (
    <div className="page page-wide">
      {onBack ? <TopBar title={title} onBack={onBack} right={<button className="icon-btn" aria-label="Nowe ćwiczenie" onClick={() => setCreating(true)}><Icon d={ICONS.plus} /></button>} /> : (
        <header className="page-head">
          <h1 className="h-title">{title}</h1>
          <button className="icon-btn" aria-label="Nowe ćwiczenie" onClick={() => setCreating(true)}><Icon d={ICONS.plus} /></button>
        </header>
      )}
      <label className="search">
        <Icon d={ICONS.search} size={18} />
        <input placeholder="Szukaj ćwiczenia" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Szukaj ćwiczenia" />
      </label>
      <div className="chips scroll-x">
        {['Wszystkie', ...new Set([...MUSCLES, ...data.exercises.flatMap((e) => musclesOf(e))])].map((m) => <Chip key={m} active={m === filt} onClick={() => setFilt(m)}>{m}</Chip>)}
      </div>
      <div className="list card grid-list">
        {list.map((e) => {
          const added = inPlan?.has(e.id);
          return (
            <button key={e.id} className="list-row" disabled={pick && added}
              onClick={() => (pick ? onPick!(e) : nav('exercise/' + e.id))}>
              <span className="abbr">{abbr(e.name)}</span>
              <span className="col grow">
                <span className="strong">{e.name}</span>
                <span className="muted small">{exMeta(e)}</span>
              </span>
              <span className={'small strong ' + (pick && !added ? 'accent' : 'muted')}>{pick ? (added ? 'W planie' : '+ Dodaj') : currentWeight(e)}</span>
            </button>
          );
        })}
        {!list.length && (
          <div className="empty">
            Brak wyników.
            <button className="btn ghost" onClick={() => setCreating(true)}>Dodaj „{q || 'nowe ćwiczenie'}”</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Nowe ćwiczenie albo edycja istniejącego: kilka partii, sprzęt z listy lub własny. */
export function NewExercise({ data, initialName = '', exercise, onDone }: { data: AllData; initialName?: string; exercise?: Exercise; onDone: (e: Exercise | null) => void }) {
  const [name, setName] = useState(exercise?.name ?? initialName);
  const [muscles, setMuscles] = useState<string[]>(exercise ? musclesOf(exercise) : ['Klatka']);
  const [eq, setEq] = useState(exercise?.equipment ?? 'Sztanga');
  const [newEq, setNewEq] = useState('');
  const [newMuscle, setNewMuscle] = useState('');
  const [timed, setTimed] = useState(!!exercise?.timed);
  const [main, setMain] = useState(!!exercise?.main);
  const allMuscles = [...new Set([...MUSCLES, ...data.exercises.flatMap((e) => musclesOf(e)), ...muscles])];
  const toggleMuscle = (m: string) => setMuscles(muscles.includes(m) ? muscles.filter((x) => x !== m) : [...muscles, m]);
  const addEq = async () => {
    const n = newEq.trim();
    if (!n) return;
    if (!data.equipment.some((x) => x.toLowerCase() === n.toLowerCase())) await db.equipment.add({ name: n } as never);
    setEq(data.equipment.find((x) => x.toLowerCase() === n.toLowerCase()) ?? n);
    setNewEq('');
  };
  const save = async () => {
    if (!name.trim() || !muscles.length) return;
    const row = { name: name.trim(), muscle: muscles[0], muscles, equipment: eq, timed, main };
    if (exercise) {
      await db.exercises.update(exercise.id, row);
      onDone({ ...exercise, ...row });
    } else {
      const id = (await db.exercises.add({ ...row, custom: true } as Exercise)) as number;
      onDone({ id, ...row, custom: true });
    }
  };
  return (
    <div className="page">
      <TopBar title={exercise ? 'Edytuj ćwiczenie' : 'Nowe ćwiczenie'} onBack={() => onDone(null)} />
      <label className="field">
        <span className="label">Nazwa ćwiczenia</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!exercise} />
      </label>
      <div className="field">
        <span className="label">Partie mięśniowe (możesz zaznaczyć kilka, pierwsza to główna)</span>
        <div className="chips wrap">{allMuscles.map((m) => <Chip key={m} active={muscles.includes(m)} onClick={() => toggleMuscle(m)}>{muscles[0] === m ? '★ ' : ''}{m}</Chip>)}</div>
        <div className="row gap">
          <input className="input grow" placeholder="Inna partia" value={newMuscle} onChange={(e) => setNewMuscle(e.target.value)} aria-label="Nowa partia" />
          <button className="btn ghost" disabled={!newMuscle.trim()} onClick={() => { const m = newMuscle.trim(); if (!muscles.includes(m)) setMuscles([...muscles, m]); setNewMuscle(''); }}>+ Dodaj</button>
        </div>
      </div>
      <div className="field">
        <span className="label">Sprzęt</span>
        <div className="chips wrap">{data.equipment.map((m) => <Chip key={m} active={m === eq} onClick={() => setEq(m)}>{m}</Chip>)}</div>
        <div className="row gap">
          <input className="input grow" placeholder="Własny sprzęt (np. Kettlebell, Gumy)" value={newEq} onChange={(e) => setNewEq(e.target.value)} aria-label="Nowy sprzęt" />
          <button className="btn ghost" disabled={!newEq.trim()} onClick={addEq}>+ Dodaj</button>
        </div>
      </div>
      <div className="field">
        <span className="label">Zwykle mierzone</span>
        <div className="chips wrap">
          <Chip active={!timed} onClick={() => setTimed(false)}>Powtórzeniami</Chip>
          <Chip active={timed} onClick={() => setTimed(true)}>Czasem (np. deska)</Chip>
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={main} onChange={(e) => setMain(e.target.checked)} />
        <span className="col"><span className="strong">★ Główny bój</span><span className="muted small">Pokazywany na górze Postępów z rekordem ×1 i wyróżniony w raportach.</span></span>
      </label>
      <p className="note">Biblioteka trzyma tylko opis ćwiczenia. Serie, ciężar startowy i progresję ustawiasz osobno w każdym planie, do którego je dodasz.</p>
      {exercise && <RemoveExercise data={data} exercise={exercise} />}
      <div className="sticky-foot"><button className="btn primary block" disabled={!name.trim() || !muscles.length} onClick={save}>{exercise ? 'Zapisz zmiany' : 'Zapisz ćwiczenie'}</button></div>
    </div>
  );
}

/** Usuń nieużywane ćwiczenie albo scal je z innym (historia, plany i rekordy przechodzą na wybrane). */
function RemoveExercise({ data, exercise }: { data: AllData; exercise: Exercise }) {
  const [target, setTarget] = useState<number | ''>('');
  const items = data.planItems.filter((i) => i.exerciseId === exercise.id).length;
  const sets = data.sets.filter((s) => s.exerciseId === exercise.id).length;
  const prs = data.prs.filter((p) => p.exerciseId === exercise.id).length;
  const used = items + sets + prs > 0;
  const others = data.exercises.filter((e) => e.id !== exercise.id).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const tgt = data.exercises.find((e) => e.id === target);
  return (
    <div className="card pad col gap-s">
      <span className="strong">Usuń albo scal</span>
      <span className="muted small">{used ? 'Użyte: ' + [items ? items + ' w planach' : '', sets ? sets + ' serii' : '', prs ? prs + ' wyników wpisanych' : ''].filter(Boolean).join(', ') + '.' : 'Nieużywane: możesz je po prostu usunąć.'}</span>
      <label className="field">
        <span className="label">Scal z (np. duplikat po imporcie)</span>
        <select className="input" value={target} onChange={(e) => setTarget(e.target.value ? Number(e.target.value) : '')}>
          <option value="">Wybierz ćwiczenie…</option>
          {others.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </label>
      {tgt && <span className="note">Plany, serie i rekordy „{exercise.name}” przejdą na „{tgt.name}”, a „{exercise.name}” zniknie z biblioteki.</span>}
      <div className="row gap wrap">
        <button className="btn sm" disabled={!tgt} onClick={async () => {
          if (!tgt || !window.confirm('Scalić „' + exercise.name + '” z „' + tgt.name + '”? Tego nie da się cofnąć.')) return;
          await mergeExercise(exercise.id, tgt.id);
          nav('exercise/' + tgt.id);
        }}>Scal</button>
        <button className="btn ghost danger sm" disabled={used} onClick={async () => {
          if (!window.confirm('Usunąć „' + exercise.name + '” z biblioteki?')) return;
          if (await deleteExercise(exercise.id)) nav('library');
        }}>Usuń ćwiczenie</button>
      </div>
      {used && <span className="muted small">Użytego ćwiczenia nie usuniesz, żeby nie zgubić historii. Możesz je scalić z innym.</span>}
    </div>
  );
}

export default function Library({ data }: { data: AllData }) {
  return <ExerciseList data={data} title="Biblioteka ćwiczeń" onBack={() => back('plan')} />;
}
