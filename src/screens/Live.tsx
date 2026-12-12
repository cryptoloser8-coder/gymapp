import { useEffect, useRef, useState } from 'react';
import { addExerciseToWorkout, discardWorkout, finishWorkout } from '../actions';
import type { AllData } from '../data';
import { db, type ExerciseResult, type Workout, type WorkoutSet } from '../db';
import { clock, effortsFor, fmtSec, exerciseSessions, FEEL_OPTIONS, fmtAmt, fmtD, newRecordsIn, fmtW, isBw, num, parseNum, pluralSets, resultTxt, ruleTxt } from '../logic';
import { nav } from '../router';
import { beep, defaultRest, useRestTimer } from '../timer';
import { Chip, Icon, ICONS, Menu, RestStepper, TopBar } from '../components/ui';
import { ExerciseDetailBody } from './Detail';
import { ExerciseList } from './Library';

/** Opis serii na przycisku: „60 × 8”, „MC × 10”, „+10 × 8”, „45 s”. */
function setTxt(s: WorkoutSet, bw: boolean) {
  const timed = s.unit === 'time';
  if (timed && !s.weight) return fmtAmt(s.reps, s.unit);
  return (bw || timed ? (s.weight ? '+' + num(s.weight) : 'MC') : num(s.weight)) + ' × ' + fmtAmt(s.reps, s.unit);
}

export default function Live({ data, workoutId, wide }: { data: AllData; workoutId: number; wide: boolean }) {
  const w = data.wMap.get(workoutId);
  const timer = useRestTimer();
  const [now, setNow] = useState(Date.now());
  const [open, setOpen] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [resOpen, setResOpen] = useState<number | null>(null);
  const [picking, setPicking] = useState<{ replace?: number } | null>(null);
  const [help, setHelp] = useState(false);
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
  // ćwiczenia z planu w jego kolejności, potem dodane w trakcie (w kolejności dodania)
  const rank = (id: number) => order.indexOf(id) + 1 || 999;
  const groupIds = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || Math.abs(a) - Math.abs(b));
  const doneCount = sets.filter((s) => s.done).length;
  const finished = (pid: number) => groups.get(pid)!.every((s) => s.done);
  const firstOpen = groupIds.find((pid) => !finished(pid));
  const current = open != null && groups.has(open) ? open : firstOpen ?? null;
  const curIdx = current != null ? groupIds.indexOf(current) : -1;

  if (picking) {
    return <ExerciseList data={data} title={picking.replace != null ? 'Zamień na…' : 'Dodaj do treningu'} inPlan={new Set(sets.map((s) => s.exerciseId))} onBack={() => setPicking(null)}
      onPick={async (e) => {
        const g = await addExerciseToWorkout(w.id, e.id, picking.replace);
        setPicking(null);
        if (g != null) { setOpen(g); setEditing(g); }
      }} />;
  }

  /** Co będzie po przerwie: następna seria tego ćwiczenia albo pierwsza seria kolejnego. */
  const nextTxt = (s: WorkoutSet) => {
    const same = sets.filter((x) => x.planItemId === s.planItemId && x.id !== s.id && !x.done)[0];
    if (same) return 'Potem seria ' + (same.idx + 1) + ': ' + setTxt(same, isBw(data.exMap.get(same.exerciseId)));
    const pid = groupIds.find((g) => g !== s.planItemId && !finished(g));
    if (pid == null) return 'To była ostatnia seria';
    const n = groups.get(pid)!.find((x) => !x.done)!;
    const e = data.exMap.get(n.exerciseId);
    return 'Potem: ' + (e?.name ?? 'ćwiczenie') + ' · ' + setTxt(n, isBw(e));
  };
  const toggle = async (s: WorkoutSet, actual?: number) => {
    const done = !s.done;
    await db.sets.update(s.id, { done, doneAt: done ? new Date().toISOString() : null, ...(actual != null ? { reps: actual } : {}) });
    if (done) {
      const rest = sets.filter((x) => x.planItemId === s.planItemId && x.id !== s.id && !x.done);
      if (!rest.length) {
        if (!w.exResults?.[s.planItemId]) setResOpen(s.planItemId); // ostatnia seria: zapytaj, jak poszło
        setOpen(null); setEditing(null); // przejdź do następnego ćwiczenia
      }
      const pi = data.planItems.find((p) => p.id === s.planItemId);
      timer.start(w.rest?.[s.planItemId] ?? pi?.restSec ?? defaultRest(), data.exMap.get(s.exerciseId)?.name.split(' ').slice(0, 2).join(' '), nextTxt(s));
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
  const discard = () => { if (window.confirm('Odrzucić ten trening? Serie nie zostaną zapisane.')) { timer.stop(); discardWorkout(w.id); } };
  const finish = () => {
    const left = sets.length - doneCount;
    if (!doneCount && !window.confirm('Żadna seria nie jest odhaczona. Zakończyć? Pusty trening nie zostanie zapisany.')) return;
    if (doneCount && left && !window.confirm('Zostało ' + left + ' z ' + sets.length + ' serii nieodhaczonych. Zakończyć trening? Przy ćwiczeniach z niezrobionymi seriami progresja następnym razem poczeka.')) return;
    timer.stop(); finishWorkout(w.id);
  };

  /** Ostatni zakończony trening tego ćwiczenia: data, serie i najcięższy ciężar. */
  const lastOf = (exerciseId: number) => {
    const ss = exerciseSessions(exerciseId, data.sets, data.wMap);
    const last = ss[ss.length - 1];
    if (!last) return undefined;
    const e = data.exMap.get(exerciseId);
    const done = data.sets.filter((s) => s.workoutId === last.workoutId && s.exerciseId === exerciseId && s.done).sort((a, b) => a.idx - b.idx);
    const bw = isBw(e);
    const same = done.every((s) => s.weight === done[0].weight);
    const txt = last.timed ? (done[0].weight ? '+' + num(done[0].weight) + ' kg · ' : '') + done.map((s) => fmtAmt(s.reps, 'time')).join(', ')
      : same ? (bw && !done[0].weight ? 'masa ciała' : fmtW(done[0].weight, bw)) + ' × ' + done.map((s) => s.reps).join(', ')
      : done.map((s) => num(s.weight) + '×' + s.reps).join(', ');
    return { date: last.date, weight: last.weight, txt };
  };

  const list = (
    <div className="col gap-s">
      {groupIds.map((pid) => {
        const arr = groups.get(pid)!;
        const pi = data.planItems.find((p) => p.id === pid);
        const e = data.exMap.get(arr[0].exerciseId);
        const bw = isBw(e);
        const doneN = arr.filter((x) => x.done).length;
        const res = w.exResults?.[pid];
        const expanded = pid === current || resOpen === pid;
        const nextSet = arr.find((s) => !s.done);
        if (!expanded) {
          const all = doneN === arr.length;
          return (
            <button key={pid} className={'card ex-mini' + (all ? ' done' : '')} onClick={() => { setOpen(pid); setEditing(null); }} aria-label={(e?.name ?? 'Ćwiczenie') + ', rozwiń'}>
              <span className={'ex-mini-badge' + (all ? ' on' : '')}>{all ? <Icon d={ICONS.check} size={16} w={3} /> : groupIds.indexOf(pid) + 1}</span>
              <span className="col grow">
                <span className="strong">{e?.name}</span>
                <span className="muted small">{doneN ? doneN + '/' + arr.length + ' serii · ' : pluralSets(arr.length) + ' · '}{setTxt(nextSet ?? arr[arr.length - 1], bw)}{res ? ' · ' + resultTxt(res, false) : ''}</span>
              </span>
              <span className="muted"><Icon d={ICONS.down} size={18} /></span>
            </button>
          );
        }
        const isPR = doneN > 0 && newRecordsIn(w.id, arr[0].exerciseId, effortsFor(arr[0].exerciseId, data.sets, data.wMap, data.prs, w.id));
        const last = lastOf(arr[0].exerciseId);
        const curW = (nextSet ?? arr[0]).weight;
        const dw = last && arr[0].unit !== 'time' ? curW - last.weight : 0;
        return (
          <div key={pid} className={'card ex-card' + (pid === current ? ' sel' : '')}>
            <div className="ex-head">
              <div className="col grow">
                <span className="strong big">{e?.name}{isPR && <span className="pr-badge">NOWY REKORD</span>}</span>
                <span className="muted small">{last ? 'Ostatnio (' + fmtD(last.date) + '): ' + last.txt : 'Pierwszy raz: ustaw ciężar i serie poniżej'}</span>
                <span className="muted small">{pi ? ruleTxt(pi) : 'Poza planem, tylko w tym treningu'} · przerwa {fmtSec(w.rest?.[pid] ?? pi?.restSec ?? defaultRest())}</span>
              </div>
              <button className="weight-btn col right" onClick={() => setEditing(editing === pid ? null : pid)} aria-label="Zmień ciężar, powtórzenia i przerwę">
                <span className="row gap-s">{fmtW(curW, bw || arr[0].unit === 'time')} <Icon d={ICONS.edit} size={14} /></span>
                {dw !== 0 && <span className="weight-diff">{dw > 0 ? '+' : '−'}{num(Math.abs(dw))} od ostatniego</span>}
              </button>
            </div>
            {pi?.note && <div className="ex-note">Notatka: {pi.note}</div>}
            {pi?.warmup && <div className="ex-note">Rozgrzewka: {pi.warmup}</div>}
            {editing === pid && <SetEditor sets={arr} bw={bw || arr[0].unit === 'time'} w={w} planItemId={pi?.id} rest={w.rest?.[pid] ?? pi?.restSec ?? defaultRest()} warmup={pi?.warmup ?? ''} onClose={() => setEditing(null)} />}
            <div className="sets-row">
              {pi?.warmup && (
                <button className={'set-btn warm' + (w.warmDone?.[pid] ? ' on' : '')} aria-pressed={!!w.warmDone?.[pid]}
                  aria-label={'Rozgrzewka' + (w.warmDone?.[pid] ? ', zrobiona' : '')} onClick={() => db.workouts.update(w.id, { warmDone: { ...(w.warmDone ?? {}), [pid]: !w.warmDone?.[pid] } })}>
                  <span className="tiny">Rozgrzewka{w.warmDone?.[pid] ? ' ✓' : ''}</span>
                  <span className="strong">R</span>
                </button>
              )}
              {arr.map((s) => (
                <button key={s.id} className={'set-btn' + (s.done ? ' on' : '') + (runSet?.id === s.id ? ' running' : '') + (s.id === nextSet?.id && !runSet ? ' next' : '')} aria-pressed={s.done}
                  aria-label={'Seria ' + (s.idx + 1) + (s.done ? ', zrobiona' : runSet?.id === s.id ? ', trwa, dotknij aby zakończyć' : s.unit === 'time' ? ', dotknij aby odliczać' : '')} onClick={() => tapSet(s)}>
                  <span className="tiny">{runSet?.id === s.id ? 'Stop' : s.unit === 'time' && !s.done ? '▶ Seria ' + (s.idx + 1) : 'Seria ' + (s.idx + 1) + (s.done ? ' ✓' : '')}</span>
                  <span className="strong">{runSet?.id === s.id ? clock(Math.max(0, s.targetReps - runSec)) : setTxt(s, bw)}</span>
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
            <div className="ex-actions">
              <button className="btn sm" onClick={() => setEditing(editing === pid ? null : pid)}>Ciężar, serie i przerwa</button>
              {doneN < arr.length && <button className="btn sm" onClick={() => setPicking({ replace: pid })}>Zamień</button>}
              {!wide && <button className="btn sm" onClick={() => nav('exercise/' + arr[0].exerciseId + (pi ? '/' + pid : ''))}>Szczegóły</button>}
            </div>
            {resOpen === pid ? (
              <ResultPanel w={w} pid={pid} sets={arr} onClose={() => setResOpen(null)} />
            ) : res ? (
              <button className="result-line" onClick={() => setResOpen(pid)}>
                <span className={res.full === false || res.feel === 'fail' ? 'warn' : 'accent'}>✓</span>
                <span className="grow">{resultTxt(res) || 'Podsumowane'}</span>
                <span className="muted">Zmień</span>
              </button>
            ) : doneN > 0 ? (
              <button className="link small ex-note-add" onClick={() => setResOpen(pid)}>{doneN === arr.length ? 'Podsumuj ćwiczenie: jak poszło?' : 'Zakończ ćwiczenie i podsumuj'}</button>
            ) : null}
          </div>
        );
      })}
      <button className="btn dashed block" onClick={() => setPicking({})}>+ Dodaj ćwiczenie do tego treningu</button>
      <div className="card pad col gap-s">
        <span className="strong">Notatka do treningu</span>
        <NoteField value={w.note ?? ''} placeholder="Jak poszło, samopoczucie, sen…" onSave={(v) => db.workouts.update(w.id, { note: v })} open />
      </div>
      {help && <p className="note">Dotknij serii, aby ją odhaczyć: stoper przerwy włączy się sam. Serie na czas (▶) odliczają czas: dotknij, aby zacząć, i jeszcze raz, aby skończyć wcześniej. Po ostatniej serii zapytam, jak poszło ćwiczenie. „Rozgrzewka” (jeśli ćwiczenie ma ją w planie) odhaczasz osobno: nie liczy się do serii ani rekordów. „Ciężar, serie i przerwa” zmienia ciężar, powtórzenia, liczbę serii, czas przerwy i opis rozgrzewki. „Zamień” podmienia ćwiczenie tylko w tym treningu, plan zostaje bez zmian.</p>}
    </div>
  );

  return (
    <div className={'page' + (wide ? ' page-wide' : '')}>
      <header className="live-head">
        <button className="icon-btn" aria-label="Wróć do listy" onClick={() => nav('')}><Icon d={ICONS.back} /></button>
        <div className="col grow">
          <span className="kicker accent">W TOKU · {clock(elapsed)}</span>
          <h1 className="h-sub clamp">{w.name}</h1>
        </div>
        <Menu label="Więcej" items={[
          { label: 'Dodaj ćwiczenie', onClick: () => setPicking({}) },
          { label: timer.state.visible ? 'Ukryj stoper przerwy' : 'Pokaż stoper przerwy', onClick: () => (timer.state.visible ? timer.stop() : timer.show()) },
          { label: help ? 'Ukryj pomoc' : 'Jak to działa?', onClick: () => setHelp(!help) },
          { label: 'Odrzuć trening', danger: true, onClick: discard }
        ]} />
        <button className="btn sm" onClick={finish}>Zakończ</button>
      </header>
      <div className="col gap-s">
        <div className="progress-seg" aria-hidden="true">
          {groupIds.map((pid) => { const arr = groups.get(pid)!; return <div key={pid}><i style={{ width: Math.round((arr.filter((s) => s.done).length / arr.length) * 100) + '%' }} /></div>; })}
        </div>
        <span className="muted small">{curIdx >= 0 ? 'Ćwiczenie ' + (curIdx + 1) + ' z ' + groupIds.length + ' · ' : ''}{doneCount} z {sets.length} serii</span>
      </div>
      {wide ? (
        <div className="split">
          <div className="split-left">{list}</div>
          <aside className="split-right">
            {current != null && (() => {
              const arr = groups.get(current)!;
              const e = data.exMap.get(arr[0].exerciseId);
              return (
                <>
                  <span className="kicker muted">SZCZEGÓŁY ĆWICZENIA</span>
                  <h2 className="h-sub">{e?.name}</h2>
                  <ExerciseDetailBody data={data} exerciseId={arr[0].exerciseId} planItemId={data.planItems.some((p) => p.id === current) ? current : undefined} compact />
                </>
              );
            })()}
          </aside>
        </div>
      ) : list}
    </div>
  );
}

function SetEditor({ sets, bw, w, planItemId, rest, warmup, onClose }: { sets: WorkoutSet[]; bw: boolean; w: Workout; planItemId?: number; rest: number; warmup: string; onClose: () => void }) {
  const [warm, setWarm] = useState(warmup);
  // opis rozgrzewki należy do planu: zapis po wyjściu z pola
  const saveWarm = () => { if (planItemId != null && warm.trim() !== warmup) db.planItems.update(planItemId, { warmup: warm.trim() || undefined }); };
  const [restSec, setRestSec] = useState(rest);
  const [toPlan, setToPlan] = useState(true);
  // przerwa zapisuje się od razu: w tym treningu, a jeśli zaznaczone, także w planie (kolejne treningi)
  const saveRest = async (v: number, plan = toPlan) => {
    setRestSec(v);
    await db.workouts.update(w.id, { rest: { ...(w.rest ?? {}), [sets[0].planItemId]: v } });
    if (plan && planItemId != null) await db.planItems.update(planItemId, { restSec: v });
  };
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
      <div className="field">
        <span className="label">Przerwa</span>
        <RestStepper small value={restSec} onChange={(v) => saveRest(v)} />
      </div>
      {planItemId != null && (
        <label className="row gap-s small full">
          <input type="checkbox" checked={toPlan} onChange={(e) => { setToPlan(e.target.checked); if (e.target.checked) saveRest(restSec, true); }} />
          <span>Zapisz przerwę też w planie (kolejne treningi)</span>
        </label>
      )}
      {planItemId != null && (
        <label className="field full">
          <span className="label">Rozgrzewka (zapisuje się w planie)</span>
          <textarea className="input textarea" rows={2} value={warm} placeholder="np. 20 kg × 10, 40 kg × 5, 50 kg × 3" onChange={(e) => setWarm(e.target.value)} onBlur={saveWarm} />
        </label>
      )}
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
  // dopóki sam nie wybierzesz, odpowiedź wynika z serii (lista serii odświeża się chwilę po odhaczeniu ostatniej)
  const [fullSel, setFull] = useState<boolean | undefined>(prev?.full);
  const full = fullSel ?? auto;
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
