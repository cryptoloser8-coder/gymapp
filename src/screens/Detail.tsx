import { useState } from 'react';
import type { AllData } from '../data';
import { fmtD, fmtW, isBw, nextStepTxt, num, ruleTxt, sessionsFor, targetWeight, toDate, FREQ_TXT } from '../logic';
import { nav } from '../router';
import { Bars, Chip, TopBar } from '../components/ui';

/** Szczegóły ćwiczenia: ciężar na dziś, progresja w planie, wykres i historia. */
export function ExerciseDetailBody({ data, exerciseId, planItemId, compact }: { data: AllData; exerciseId: number; planItemId?: number; compact?: boolean }) {
  const e = data.exMap.get(exerciseId);
  const items = data.planItems.filter((i) => i.exerciseId === exerciseId).sort((a, b) => b.id - a.id);
  const [sel, setSel] = useState<number | undefined>(planItemId);
  const pi = items.find((i) => i.id === (planItemId ?? sel)) ?? items.find((i) => !data.plans.find((p) => p.id === i.planId)?.archived) ?? items[0];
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
  const cur = targetWeight(pi, sessions);
  const pts = sessions.slice(compact ? -6 : -8).map((s) => ({ val: s.weight, label: fmtD(s.date), text: num(s.weight) }));
  const allPts = pts.concat([{ val: cur, label: 'dziś', text: num(cur), cur: true } as never]);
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
          <span className="kicker">CIĘŻAR NA DZIŚ</span>
          <span className="stat-big">{fmtW(cur, bw)}</span>
          <span className="small strong">{pi.sets} × {pi.reps}</span>
        </div>
        <div className="stat">
          <span className="muted small">Robisz od</span>
          <span className="strong">{fmtD(n ? sessions[0].date : pi.startDate, true)}</span>
          <span className="muted small">{n ? weeks + ' tyg. · ' + n + ' treningów' : 'zaczynasz dziś'}</span>
        </div>
        <div className="stat">
          <span className="muted small">Progresja w {plan?.name}</span>
          <span className="strong">{pi.step ? '+' + num(pi.step) + ' kg' : 'Brak'}</span>
          <span className="muted small">{pi.step ? FREQ_TXT[pi.freq] : 'stały ciężar'}</span>
        </div>
        <div className="stat">
          <span className="muted small">Następny cel</span>
          <span className="strong">{fmtW(cur + pi.step, bw)}</span>
          <span className="muted small">{nextStepTxt(pi, sessions)}</span>
        </div>
      </div>
      <div className="card pad col gap-s">
        <div className="row between">
          <span className="strong">Ciężar roboczy trening po treningu</span>
          <span className="accent small strong">{cur - pi.baseWeight >= 0 ? '+' : ''}{num(cur - pi.baseWeight)} kg od startu</span>
        </div>
        <Bars points={allPts} />
        <span className="muted small">Start: {fmtW(pi.baseWeight, bw)} · {ruleTxt(pi)}</span>
      </div>
      <div className="col gap-s">
        <h3 className="h-sec">Historia</h3>
        <div className="list card">
          {hist.slice(0, compact ? 5 : 30).map((h, i) => {
            const prev = hist[i + 1];
            const diff = prev ? h.weight - prev.weight : null;
            return (
              <div className="hist-row" key={h.workoutId}>
                <span className="muted">{fmtD(h.date, true)}</span>
                <span className="strong">{h.setsDone}/{h.setsTotal} × {h.reps} @ {fmtW(h.weight, bw)}</span>
                <span className={'small strong right ' + (diff && diff > 0 ? 'accent' : 'muted')}>{diff === null ? 'start' : diff > 0 ? '+' + num(diff) + ' kg' : diff < 0 ? num(diff) + ' kg' : 'bez zmian'}</span>
              </div>
            );
          })}
          {!hist.length && <div className="empty">Brak historii. Pierwszy trening zapisze się tutaj.</div>}
        </div>
      </div>
    </div>
  );
}

export default function Detail({ data, exerciseId }: { data: AllData; exerciseId: number }) {
  const e = data.exMap.get(exerciseId);
  return (
    <div className="page">
      <TopBar title={e?.name ?? 'Ćwiczenie'} sub={e ? e.muscle + ' · ' + e.equipment : ''} backTo="library" />
      <ExerciseDetailBody data={data} exerciseId={exerciseId} />
    </div>
  );
}
