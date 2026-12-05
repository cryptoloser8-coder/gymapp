import { useState } from 'react';
import type { AllData } from '../data';
import { db, EQUIPMENT, MUSCLES, type Exercise } from '../db';
import { abbr, fmtW, isBw, sessionsFor, target } from '../logic';
import { nav } from '../router';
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
    .filter((e) => (filt === 'Wszystkie' || e.muscle === filt) && e.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));

  const currentWeight = (e: Exercise) => {
    const pi = data.planItems.filter((i) => i.exerciseId === e.id && !data.plans.find((p) => p.id === i.planId)?.archived).sort((a, b) => b.id - a.id)[0];
    if (!pi) return '';
    const t = target(pi, sessionsFor(pi.id, data.sets, data.wMap));
    return fmtW(t.weight, isBw(e)) + ' × ' + t.reps;
  };

  if (creating) return <NewExercise initialName={q} onDone={(e) => { setCreating(false); if (e && onPick) onPick(e); }} />;

  return (
    <div className="page">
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
        {['Wszystkie', ...MUSCLES].map((m) => <Chip key={m} active={m === filt} onClick={() => setFilt(m)}>{m}</Chip>)}
      </div>
      <div className="list card">
        {list.map((e) => {
          const added = inPlan?.has(e.id);
          return (
            <button key={e.id} className="list-row" disabled={pick && added}
              onClick={() => (pick ? onPick!(e) : nav('exercise/' + e.id))}>
              <span className="abbr">{abbr(e.name)}</span>
              <span className="col grow">
                <span className="strong">{e.name}</span>
                <span className="muted small">{e.muscle} · {e.equipment}</span>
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

export function NewExercise({ initialName = '', onDone }: { initialName?: string; onDone: (e: Exercise | null) => void }) {
  const [name, setName] = useState(initialName);
  const [muscle, setMuscle] = useState('Klatka');
  const [eq, setEq] = useState('Sztanga');
  const save = async () => {
    if (!name.trim()) return;
    const id = (await db.exercises.add({ name: name.trim(), muscle, equipment: eq, custom: true } as Exercise)) as number;
    onDone({ id, name: name.trim(), muscle, equipment: eq, custom: true });
  };
  return (
    <div className="page">
      <TopBar title="Nowe ćwiczenie" onBack={() => onDone(null)} />
      <label className="field">
        <span className="label">Nazwa ćwiczenia</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <div className="field">
        <span className="label">Partia mięśniowa</span>
        <div className="chips wrap">{MUSCLES.map((m) => <Chip key={m} active={m === muscle} onClick={() => setMuscle(m)}>{m}</Chip>)}</div>
      </div>
      <div className="field">
        <span className="label">Sprzęt</span>
        <div className="chips wrap">{EQUIPMENT.map((m) => <Chip key={m} active={m === eq} onClick={() => setEq(m)}>{m}</Chip>)}</div>
      </div>
      <p className="note">Biblioteka trzyma tylko opis ćwiczenia. Serie, ciężar startowy i progresję ustawiasz osobno w każdym planie, do którego je dodasz.</p>
      <div className="sticky-foot"><button className="btn primary block" disabled={!name.trim()} onClick={save}>Zapisz ćwiczenie</button></div>
    </div>
  );
}

export default function Library({ data }: { data: AllData }) {
  return <ExerciseList data={data} title="Ćwiczenia" />;
}
