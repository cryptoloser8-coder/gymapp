import { useEffect, useRef, useState } from 'react';
import { discardWorkout, finishWorkout } from '../actions';
import type { AllData } from '../data';
import { db, type ExerciseResult, type Workout, type WorkoutSet } from '../db';
import { clock, effortsFor, FEEL_OPTIONS, fmtAmt, newRecordsIn, fmtW, isBw, num, parseNum, resultTxt, ruleTxt } from '../logic';
import { Chip } from '../components/ui';
import { nav } from '../router';
import { beep, defaultRest, useRestTimer } from '../timer';
import { Icon, ICONS, TopBar } from '../components/ui';
import { ExerciseDetailBody } from './Detail';

export default function Live({ data, workoutId, wide }: { data: AllData; workoutId: number; wide: boolean }) {
  const w = data.wMap.get(workoutId);
  const timer = useRestTimer();
  const [now, setNow] = useState(Date.now());
  const [sel, setSel] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [resOpen, setResOpen] = useState<number | null>(null);
  // seria na czas w toku: id serii i moment startu (zapamiętane, gdyby odświeżyć stronę)
  const [run, setRun] = useState<{ id: number; start: number } | null>(() => { try { return JSON.parse(localStorage.getItem('set-run') || 'null'); } catch { return null; } });
  useEffect(() => { localStorage.setItem('set-run', JSON.stringify(run)); }, [run]);
  const finishing = useRef<number | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), run ? 250 : 1000); return () => clearInterval(t); }, [run]);

  if (!w) return <div className="page"><TopBar title="Trening nie istnieje" backTo="" /></div>;
  if (w.endedAt) return <div className="page"><TopBar title="Trening zakończony" backTo="" /><button className="btn" onClick={() => nav('workout/' + w.id)}>Zobacz podsumowanie</button></div>;

  const sets = data.sets.filter((s) => s.workoutId === workoutId);
  const groups = new Map<number, WorkoutSet[]>();
  sets.sort((a, b) => a.idx - b.idx).forEach((s) => { if (!groups.has(s.planItemId)) groups.set(s.planItemId, []); groups.get(s.planItemId)!.push(s); });
  const order = data.planItems.filter((p) => p.planId === w.planId).map((p) => p.id);
  const groupIds = [...groups.keys()].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  const doneCount = sets.filter((s) => s.done).length;
  const selected = sel ?? groupIds[0];

  const toggle = async (s: WorkoutSet, actual?: number) => {
    const done = !s.done;
    await db.sets.update(s.id, { done, doneAt: done ? new Date().toISOString() : null, ...(actual != null ? { reps: actual } : {}) });
    if (done) {
      const rest = sets.filter((x) => x.planItemId === s.planItemId && x.id !== s.id && !x.done);
      if (!rest.length && !w.exResults?.[s.planItemId]) setResOpen(s.planItemId); // ostatnia seria: zapytaj, jak poszło
      const pi = data.planItems.find((p) => p.id === s.planItemId);
      timer.start(pi?.restSec ?? defaultRest(), data.exMap.get(s.exerciseId)?.name.split(' ').slice(0, 2).join(' '));
    }
  };
  const elapsed = (now - new Date(w.startedAt).getTime()) / 1000;
  const runSet = run ? sets.find((x) => x.id === run.id && !x.done) : undefined;
  const runSec = runSet && run ? Math.floor((now - run.start) / 1000) : 0;
  const finishRun = (secs: number) => { if (!runSet) return; setRun(null); toggle(runSet, secs); };
  // koniec odliczania: sygnał i zaliczenie pełnego czasu
  if (runSet && runSec >= runSet.targetReps && finishing.current !== runSet.id) {
    finishing.current = runSet.id;
    const target = runSet.targetReps;
    setTimeout(() => { beep(); finishRun(target); }, 0);
  }
  const tapSet = (s: WorkoutSet) => {
    if (s.unit !== 'time' || s.done) { toggle(s); return; }
    if (runSet?.id === s.id) { finishRun(runSec); return; } // zatrzymaj wcześniej: zapisz faktyczny czas
    timer.stop();
    setRun({ id: s.id, start: Date.now() });
  };

  const list = (
    <div className="col gap-s">
      {groupIds.map((pid) => {
        const arr = groups.get(pid)!;
        const pi = data.planItems.find((p) => p.id === pid);
        const e = data.exMap.get(arr[0].exerciseId);
        const bw = isBw(e);
        const isSel = wide && pid === selected;
        const isPR = arr.some((x) => x.done) && newRecordsIn(w.id, arr[0].exerciseId, effortsFor(arr[0].exerciseId, data.sets, data.wMap, data.prs, w.id));
        return (
          <div key={pid} className={'card ex-card' + (isSel ? ' sel' : '')}>
            <div className="ex-head">
              <button className="col grow plain" onClick={() => (wide ? setSel(pid) : nav('exercise/' + arr[0].exerciseId + '/' + pid))}>
                <span className="strong">{e?.name}{isPR && <span className="pr-badge">NOWY REKORD</span>}</span>
                <span className="muted small">{pi ? ruleTxt(pi) : 'Usunięte z planu'}{!wide ? ' · Szczegóły ›' : ''}</span>
              </button>
              <button className="weight-btn" onClick={() => setEditing(editing === pid ? null : pid)} aria-label="Zmień ciężar i powtórzenia">
                {fmtW(arr.find((s) => !s.done)?.weight ?? arr[0].weight, bw)} <Icon d={ICONS.edit} size={14} />
              </button>
            </div>
            {pi?.note && <div className="ex-note">Notatka: {pi.note}</div>}
            {editing === pid && <SetEditor sets={arr} bw={bw || arr[0].unit === 'time'} onClose={() => setEditing(null)} />}
            <div className="sets-row">
              {arr.map((s) => (
                <button key={s.id} className={'set-btn' + (s.done ? ' on' : '') + (runSet?.id === s.id ? ' running' : '')} aria-pressed={s.done}
                  aria-label={'Seria ' + (s.idx + 1) + (s.done ? ', zrobiona' : runSet?.id === s.id ? ', trwa, dotknij aby zakończyć' : s.unit === 'time' ? ', dotknij aby odliczać' : '')} onClick={() => tapSet(s)}>
                  <span className="tiny">{runSet?.id === s.id ? 'Stop' : s.unit === 'time' && !s.done ? '▶ Seria ' + (s.idx + 1) : 'Seria ' + (s.idx + 1)}</span>
                  <span className="strong">{runSet?.id === s.id ? clock(Math.max(0, s.targetReps - runSec)) : (s.unit === 'time' && (bw || !s.weight) && !s.weight ? '' : (bw || s.unit === 'time' ? (s.weight ? '+' + num(s.weight) : 'MC') : num(s.weight)) + ' × ') + fmtAmt(s.reps, s.unit)}</span>
                </button>
              ))}
            </div>
            {runSet && runSet.planItemId === pid && (
              <div className="run-bar">
                <span className="grow small">Trwa seria {runSet.idx + 1}: {clock(runSec)} z {clock(runSet.targetReps)}</span>
                <button className="btn primary sm" onClick={() => finishRun(runSec)}>Zakończ teraz</button>
                <button className="btn ghost sm" onClick={() => setRun(null)}>Anuluj</button>
              </div>
            )}
            {resOpen === pid ? (
              <ResultPanel w={w} pid={pid} sets={arr} onClose={() => setResOpen(null)} />
            ) : w.exResults?.[pid] ? (
              <button className="result-line" onClick={() => setResOpen(pid)}>
                <span className={w.exResults[pid].full === false || w.exResults[pid].feel === 'fail' ? 'warn' : 'accent'}>✓</span>
                <span className="grow">{resultTxt(w.exResults[pid]) || 'Podsumowane'}</span>
                <span className="muted">Zmień</span>
              </button>
            ) : arr.some((x) => x.done) ? (
              <button className="link small ex-note-add" onClick={() => setResOpen(pid)}>{arr.every((x) => x.done) ? 'Podsumuj ćwiczenie: jak poszło?' : 'Zakończ ćwiczenie i podsumuj'}</button>
            ) : null}
          </div>
        );
      })}
      <div className="card pad col gap-s">
        <span className="strong">Notatka do treningu</span>
        <NoteField value={w.note ?? ''} placeholder="Jak poszło, samopoczucie, sen…" onSave={(v) => db.workouts.update(w.id, { note: v })} open />
      </div>
      <p className="note">Dotknij serii, aby ją odhaczyć: stoper przerwy włączy się sam. Serie na czas (▶) odliczają czas: dotknij, aby zacząć, i jeszcze raz, aby skończyć wcześniej. Po ostatniej serii zapytam, jak poszło ćwiczenie. Ołówek przy ciężarze zmienia ciężar i powtórzenia.</p>
      <button className="btn ghost danger" onClick={() => { if (window.confirm('Odrzucić ten trening? Serie nie zostaną zapisane.')) { timer.stop(); discardWorkout(w.id); } }}>Odrzuć trening</button>
    </div>
  );

  return (
    <div className={'page' + (wide ? ' page-wide' : '')}>
      <header className="live-head">
        <button className="icon-btn" aria-label="Wróć do listy" onClick={() => nav('')}><Icon d={ICONS.back} /></button>
        <div className="col grow">
          <span className="kicker accent">W TOKU</span>
          <h1 className="h-sub">{w.name}</h1>
        </div>
        <div className="col right">
          <span className="clock">{clock(elapsed)}</span>
          <span className="muted small">{doneCount}/{sets.length} serii</span>
        </div>
        <button className="icon-btn" aria-label="Pokaż stoper przerwy" onClick={() => (timer.state.visible ? null : timer.show())}><Icon d={ICONS.timer} /></button>
        <button className="btn sm" onClick={() => {
          const left = sets.length - doneCount;
          if (!doneCount && !window.confirm('Żadna seria nie jest odhaczona. Zakończyć? Pusty trening nie zostanie zapisany.')) return;
          if (doneCount && left && !window.confirm('Zostało ' + left + ' z ' + sets.length + ' serii nieodhaczonych. Zakończyć trening? Przy ćwiczeniach z niezrobionymi seriami progresja następnym razem poczeka.')) return;
          timer.stop(); finishWorkout(w.id);
        }}>Zakończ</button>
      </header>
      <div className="progress"><div style={{ width: (sets.length ? Math.round((doneCount / sets.length) * 100) : 0) + '%' }} /></div>
      {wide ? (
        <div className="split">
          <div className="split-left">{list}</div>
          <aside className="split-right">
            {selected != null && (() => {
              const arr = groups.get(selected)!;
              const e = data.exMap.get(arr[0].exerciseId);
              return (
                <>
                  <span className="kicker muted">SZCZEGÓŁY ĆWICZENIA</span>
                  <h2 className="h-sub">{e?.name}</h2>
                  <ExerciseDetailBody data={data} exerciseId={arr[0].exerciseId} planItemId={data.planItems.some((p) => p.id === selected) ? selected : undefined} compact />
                </>
              );
            })()}
          </aside>
        </div>
      ) : list}
    </div>
  );
}

function SetEditor({ sets, bw, onClose }: { sets: WorkoutSet[]; bw: boolean; onClose: () => void }) {
  const open = sets.filter((s) => !s.done);
  const ref = open[0] ?? sets[sets.length - 1];
  const [weight, setWeight] = useState(num(ref.weight));
  const [reps, setReps] = useState(ref.reps);
  const timed = ref.unit === 'time';
  const st = timed ? 5 : 1;
  const apply = async (onlyOpen: boolean) => {
    const w = parseNum(weight);
    const target = onlyOpen ? open : sets;
    await db.transaction('rw', db.sets, async () => {
      for (const s of target) await db.sets.update(s.id, { weight: Number.isFinite(w) ? w : s.weight, reps });
    });
    onClose();
  };
  const addSet = async () => {
    const last = sets[sets.length - 1];
    const { id: _omit, ...rest } = last; void _omit;
    await db.sets.add({ ...rest, idx: last.idx + 1, done: false, doneAt: null } as WorkoutSet);
  };
  const removeSet = async () => {
    const last = [...sets].reverse().find((s) => !s.done);
    if (last && sets.length > 1) await db.sets.delete(last.id);
  };
  return (
    <div className="set-editor">
      <label className="field grow">
        <span className="label">{bw ? 'Dodatkowy ciężar (kg)' : 'Ciężar (kg)'}</span>
        <input className="input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
      </label>
      <div className="field">
        <span className="label">{timed ? 'Czas (s)' : 'Powtórzenia'}</span>
        <div className="stepper">
          <button aria-label={timed ? 'Krócej' : 'Mniej powtórzeń'} onClick={() => setReps(Math.max(0, reps - st))}>−</button>
          <span>{timed ? fmtAmt(reps, 'time') : reps}</span>
          <button aria-label={timed ? 'Dłużej' : 'Więcej powtórzeń'} onClick={() => setReps(reps + st)}>+</button>
        </div>
      </div>
      <div className="row gap wrap full">
        <button className="btn primary sm" onClick={() => apply(true)}>Zmień niezrobione serie</button>
        <button className="btn sm" onClick={() => apply(false)}>Zmień wszystkie</button>
        <button className="btn ghost sm" onClick={addSet}>+ seria</button>
        <button className="btn ghost sm" onClick={removeSet}>− seria</button>
      </div>
    </div>
  );
}

/** Pole notatki: zapisuje się samo po wyjściu z pola. */
function NoteField({ value, placeholder, onSave, small, open: startOpen }: { value: string; placeholder: string; onSave: (v: string) => void; small?: boolean; open?: boolean }) {
  const [open, setOpen] = useState(!!startOpen || !!value);
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  if (!open) return <button className="link small ex-note-add" onClick={() => setOpen(true)}>+ Notatka</button>;
  return (
    <textarea className={'input textarea' + (small ? ' ex-note-input' : '')} rows={small ? 1 : 2} value={v} placeholder={placeholder}
      onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== value) onSave(v.trim()); }} />
  );
}

/** Podsumowanie ćwiczenia po ostatniej serii: jak poszło, czy pełne serie (z faktycznymi powtórzeniami), notatka. */
function ResultPanel({ w, pid, sets, onClose }: { w: Workout; pid: number; sets: WorkoutSet[]; onClose: () => void }) {
  const prev = w.exResults?.[pid];
  const auto = sets.every((s) => s.done && s.reps >= s.targetReps);
  const [feel, setFeel] = useState(prev?.feel);
  const [full, setFull] = useState<boolean>(prev?.full ?? auto);
  const [note, setNote] = useState(prev?.note ?? '');
  const setReps = (s: WorkoutSet, reps: number) => db.sets.update(s.id, { reps: Math.max(0, reps) });
  const timed = sets[0]?.unit === 'time';
  const st = timed ? 5 : 1;
  const save = async () => {
    const r: ExerciseResult = { feel, full, note: note.trim() || undefined };
    await db.workouts.update(w.id, { exResults: { ...(w.exResults ?? {}), [pid]: r } });
    onClose();
  };
  return (
    <div className="result-panel">
      <span className="strong">Jak poszło to ćwiczenie?</span>
      <div className="chips wrap">{FEEL_OPTIONS.map(([k, l]) => <Chip key={k} active={feel === k} onClick={() => setFeel(feel === k ? undefined : k)}>{l}</Chip>)}</div>
      <span className="strong">Wszystkie serie zrobione w pełni?</span>
      <div className="chips wrap">
        <Chip active={full} onClick={() => setFull(true)}>Tak, wszystkie</Chip>
        <Chip active={!full} onClick={() => setFull(false)}>Nie</Chip>
      </div>
      {!full && (
        <div className="col gap-s">
          <span className="muted small">{timed ? 'Ustaw, ile sekund faktycznie wytrzymałeś.' : 'Wpisz, ile powtórzeń faktycznie zrobiłeś.'} Niezrobione serie zostaw nieodhaczone. Przy niepełnym ćwiczeniu progresja następnym razem poczeka.</span>
          {sets.map((s) => (
            <div className="row gap rep-row" key={s.id}>
              <button className={'chip' + (s.done ? ' on' : '')} aria-pressed={s.done} onClick={() => db.sets.update(s.id, { done: !s.done, doneAt: s.done ? null : new Date().toISOString() })}>Seria {s.idx + 1}</button>
              <div className="stepper sm">
                <button aria-label={timed ? 'Krócej' : 'Mniej powtórzeń'} onClick={() => setReps(s, s.reps - st)}>−</button>
                <span>{fmtAmt(s.reps, s.unit)}</span>
                <button aria-label={timed ? 'Dłużej' : 'Więcej powtórzeń'} onClick={() => setReps(s, s.reps + st)}>+</button>
              </div>
              <span className="muted small">cel {fmtAmt(s.targetReps, s.unit)}</span>
            </div>
          ))}
        </div>
      )}
      <textarea className="input textarea" rows={2} value={note} placeholder="Notatka (np. technika, ból, sprzęt zajęty)" onChange={(e) => setNote(e.target.value)} />
      <div className="row gap">
        <button className="btn primary sm" onClick={save}>Zapisz</button>
        <button className="btn ghost sm" onClick={onClose}>Później</button>
      </div>
    </div>
  );
}
