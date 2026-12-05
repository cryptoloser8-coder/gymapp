import { useState } from 'react';
import type { AllData } from '../data';
import { exMeta, fmtAmt, resultTxt, pluralWorkouts, fmtD, fmtW, isBw, nextStepTxt, nextTarget, num, rankPlanItems, ruleTxt, sessionsFor, target, toDate, FREQ_TXT } from '../logic';
import { nav } from '../router';
import { Bars, Chip, Icon, ICONS, TopBar } from '../components/ui';
import { NewExercise } from './Library';
import Records from '../components/Records';

/** Szczegóły ćwiczenia: ciężar na dziś, progresja w planie, wykres i historia. */
export function ExerciseDetailBody({ data, exerciseId, planItemId, initialItem, compact }: { data: AllData; exerciseId: number; planItemId?: number; initialItem?: number; compact?: boolean }) {
  const e = data.exMap.get(exerciseId);
  // kolejność: plan, z którego przyszedłeś, potem aktywny cykl, trwające, a zakończone (np. stare zapiski) na końcu
  const items = rankPlanItems(data.planItems.filter((i) => i.exerciseId === exerciseId), data.plans, data.cycles);
  const [sel, setSel] = useState<number | undefined>(planItemId ?? initialItem);
  const pi = items.find((i) => i.id === (planItemId ?? sel)) ?? items[0];
  if (!e) return <div className="empty">Nie znaleziono ćwiczenia.</div>;
  const bw = isBw(e);

  if (!pi) {
    // ćwiczenie bez planu: pokaż tylko historię z poprzednich planów (jeśli była)
    const done = data.sets.filter((s) => s.exerciseId === exerciseId && s.done);
    return (
      <div className="col gap">
        <p className="note">To ćwiczenie nie jest jeszcze w żadnym planie. Dodaj je do treningu, a ustawisz tam ciężar startowy i progresję.</p>
        {done.length > 0 && <p className="muted small">W historii: {done.length} serii.</p>}
        <button className="btn ghost" onClick={() => nav('editor/new')}>Nowy trening z tym ćwiczeniem</button>
      </div>
    );
  }

  const plan = data.plans.find((p) => p.id === pi.planId);
  const sessions = sessionsFor(pi.id, data.sets, data.wMap);
  const tgt = target(pi, sessions);
  const cur = tgt.weight;
  const nxt = nextTarget(pi, tgt);
  const mode = pi.mode ?? 'weight';
  const u = pi.unit;
  const A = (n: number) => fmtAmt(n, u);
  const byReps = mode === 'reps' || (mode === 'double' && bw && !cur) || (u === 'time' && !cur);
  const pts: { val: number; label: string; text: string; cur?: boolean }[] = sessions.slice(compact ? -6 : -8).map((s) => byReps
    ? { val: s.reps, label: fmtD(s.date), text: A(s.reps) }
    : { val: s.weight + (mode === 'double' ? s.reps / 100 : 0), label: fmtD(s.date), text: mode === 'double' ? num(s.weight) + '×' + A(s.reps) : num(s.weight) });
  const allPts = pts.concat([byReps ? { val: tgt.reps, label: 'dziś', text: A(tgt.reps), cur: true } : { val: cur + (mode === 'double' ? tgt.reps / 100 : 0), label: 'dziś', text: mode === 'double' ? num(cur) + '×' + A(tgt.reps) : num(cur), cur: true }]);
  const hist = sessions.slice().reverse();
  const n = sessions.length;
  const weeks = n ? Math.max(1, Math.round((Date.now() - toDate(sessions[0].date).getTime()) / (7 * 864e5))) : 0;

  return (
    <div className="col gap">
      {items.length > 1 && !planItemId && (
        <div className="chips wrap">
          {items.map((i) => <Chip key={i.id} active={i.id === pi.id} onClick={() => setSel(i.id)}>{(() => { const p = data.plans.find((x) => x.id === i.planId); const c = data.cycles.find((x) => x.id === p?.cycleId); return (p?.name ?? 'Trening') + (c ? ' · ' + c.name : ''); })()}</Chip>)}
        </div>
      )}
      <div className={'stat-grid' + (compact ? '' : ' wide4')}>
        <div className="stat hi">
          <span className="kicker">{mode === 'weight' ? 'CIĘŻAR NA DZIŚ' : 'CEL NA DZIŚ'}</span>
          <span className="stat-big">{mode === 'weight' && u !== 'time' ? fmtW(cur, bw) : ((bw || u === 'time') && !cur ? '' : fmtW(cur, bw || u === 'time') + ' × ') + A(tgt.reps) + ((bw || u === 'time') && !cur && u !== 'time' ? ' powt.' : '')}</span>
          <span className="small strong">{pi.sets} × {A(tgt.reps)}</span>
        </div>
        <div className="stat">
          <span className="muted small">Robisz od</span>
          <span className="strong">{fmtD(n ? sessions[0].date : pi.startDate, true)}</span>
          <span className="muted small">{n ? weeks + ' tyg. · ' + pluralWorkouts(n) : 'zaczynasz dziś'}</span>
        </div>
        <div className="stat">
          <span className="muted small">Progresja w {plan?.name}</span>
          <span className="strong">{mode === 'weight' ? (pi.step ? '+' + num(pi.step) + ' kg' : 'Brak') : mode === 'reps' ? (u === 'time' ? '+' + (pi.repStep || 1) + ' s' : '+' + (pi.repStep || 1) + ' powt.') : A(pi.reps) + '–' + A(pi.repsMax ?? pi.reps) + (u === 'time' ? '' : ' powt.') + ', +' + num(pi.step) + ' kg'}</span>
          <span className="muted small">{mode === 'weight' && !pi.step ? 'stały ciężar' : FREQ_TXT[pi.freq]}</span>
        </div>
        <div className="stat">
          <span className="muted small">Następny cel</span>
          <span className="strong">{fmtW(nxt.weight, bw || u === 'time')} × {A(nxt.reps)}</span>
          <span className="muted small">{nextStepTxt(pi, sessions)}</span>
        </div>
      </div>
      <div className="card pad col gap-s">
        <div className="row between">
          <span className="strong">{byReps ? (u === 'time' ? 'Czas trening po treningu' : 'Powtórzenia trening po treningu') : 'Ciężar roboczy trening po treningu'}</span>
          <span className="accent small strong">{cur - pi.baseWeight >= 0 ? '+' : ''}{num(cur - pi.baseWeight)} kg od startu</span>
        </div>
        <Bars points={allPts} />
        <span className="muted small">Start: {fmtW(pi.baseWeight, bw)} · {ruleTxt(pi)}</span>
        {pi.note && <span className="small">Notatka: {pi.note}</span>}
      </div>
      <div className="col gap-s">
        <h3 className="h-sec">Historia</h3>
        <div className="list card">
          {hist.slice(0, compact ? 5 : 30).map((h, i) => {
            const prev = hist[i + 1];
            const diff = prev ? h.weight - prev.weight : null;
            const rdiff = prev ? h.reps - prev.reps : 0;
            const note = resultTxt(h.result);
            const up = (diff ?? 0) > 0 || (diff === 0 && rdiff > 0);
            return (
              <div className="hist-row" key={h.workoutId}>
                <span className="muted">{fmtD(h.date, true)}</span>
                <span className="strong">{h.setsDone}/{h.setsTotal} × {A(h.reps)}{h.weight || !(bw || u === 'time') ? ' @ ' + fmtW(h.weight, bw || u === 'time') : ''}</span>
                <span className={'small strong right ' + (up ? 'accent' : 'muted')}>{diff === null ? 'start' : diff > 0 ? '+' + num(diff) + ' kg' : diff < 0 ? num(diff) + ' kg' : rdiff > 0 ? '+' + rdiff + (u === 'time' ? ' s' : ' powt.') : rdiff < 0 ? rdiff + (u === 'time' ? ' s' : ' powt.') : 'bez zmian'}</span>
                {note && <span className={'small hist-note ' + (h.result?.full === false || h.result?.feel === 'fail' ? 'warn' : 'muted')}>{note}</span>}
              </div>
            );
          })}
          {!hist.length && <div className="empty">Brak historii. Pierwszy trening zapisze się tutaj.</div>}
        </div>
      </div>
    </div>
  );
}

export default function Detail({ data, exerciseId, fromItem }: { data: AllData; exerciseId: number; fromItem?: number }) {
  const e = data.exMap.get(exerciseId);
  const [editing, setEditing] = useState(false);
  if (editing && e) return <NewExercise data={data} exercise={e} onDone={() => setEditing(false)} />;
  return (
    <div className="page">
      <TopBar title={e?.name ?? 'Ćwiczenie'} sub={exMeta(e)} backTo="library"
        right={e && <button className="icon-btn" aria-label="Edytuj ćwiczenie" onClick={() => setEditing(true)}><Icon d={ICONS.edit} /></button>} />
      <ExerciseDetailBody data={data} exerciseId={exerciseId} initialItem={fromItem} />
      <Records data={data} exerciseId={exerciseId} />
    </div>
  );
}
