import { useState } from 'react';
import type { AllData } from '../data';
import { exerciseSessions, exMeta, fmtAmt, resultTxt, pluralWorkouts, fmtD, fmtW, isBw, nextStepTxt, nextTarget, num, rankPlanItems, ruleTxt, sessionsFor, target, toDate, todayStr, FREQ_TXT } from '../logic';
import { nav } from '../router';
import { Chip, Icon, ICONS, TopBar } from '../components/ui';
import TimeChart, { type ChartPoint } from '../components/Chart';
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

  const all = exerciseSessions(exerciseId, data.sets, data.wMap);
  if (!pi) {
    // ćwiczenie bez planu (np. usunięte z planu): historia ze wszystkich treningów zostaje
    return (
      <div className="col gap">
        <p className="note">To ćwiczenie nie jest teraz w żadnym planie. Dodaj je do treningu, a ustawisz tam ciężar startowy i progresję.</p>
        <button className="btn ghost" onClick={() => nav('editor/new')}>Nowy trening</button>
        <ExHistory data={data} sessions={all} bw={bw} timed={all.some((x) => x.timed)} compact={compact} />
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
  const tipOf = (w: number, r: number, done?: string) => (byReps ? A(r) + (u === 'time' ? '' : ' powt.') + (w ? ' z ' + fmtW(w, bw || u === 'time') : '') : num(w) + ' kg × ' + A(r)) + (done ? ' · ' + done : '');
  const chartPts: ChartPoint[] = sessions.map((s) => ({ d: s.date, v: byReps ? s.reps : s.weight, tip: tipOf(s.weight, s.reps, s.setsDone + '/' + s.setsTotal + ' serii') }));
  const today = todayStr();
  const lastDay = sessions.length ? sessions[sessions.length - 1].date.slice(0, 10) : '';
  const chartExtra = { d: lastDay >= today ? lastDay : today, v: byReps ? tgt.reps : cur, label: 'Cel na dziś', tip: tipOf(cur, tgt.reps) };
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
          <span className="accent small strong">{byReps ? (n ? (tgt.reps - sessions[0].reps >= 0 ? '+' : '') + (tgt.reps - sessions[0].reps) + (u === 'time' ? ' s' : ' powt.') + ' od startu' : '') : (cur - pi.baseWeight >= 0 ? '+' : '') + num(cur - pi.baseWeight) + ' kg od startu'}</span>
        </div>
        <TimeChart pts={chartPts} extra={chartExtra} unit={byReps ? (u === 'time' ? 's' : 'powt.') : 'kg'} fmt={(v) => num(v)} ranges={!compact} height={compact ? 180 : undefined} emptyText="Wykres pojawi się po pierwszym treningu." />
        <span className="chart-legend small muted"><span><i className="lg-dot acc" /> trening</span><span><i className="lg-ring" /> cel na dziś</span></span>
        <span className="muted small">Start: {fmtW(pi.baseWeight, bw)} · {ruleTxt(pi)}</span>
        {pi.note && <span className="small">Notatka: {pi.note}</span>}
      </div>
      <ExHistory data={data} sessions={all} bw={bw} timed={u === 'time'} compact={compact} currentItem={pi.id} />
    </div>
  );
}

/** Historia ćwiczenia ze wszystkich planów i cykli; przy wpisach z innego planu widać, skąd są. */
function ExHistory({ data, sessions, bw, timed, compact, currentItem }: { data: AllData; sessions: ReturnType<typeof exerciseSessions>; bw: boolean; timed: boolean; compact?: boolean; currentItem?: number }) {
  const [onlyThis, setOnlyThis] = useState(false);
  const many = currentItem != null && sessions.some((s) => s.planItemId !== currentItem);
  const list = (onlyThis && currentItem != null ? sessions.filter((s) => s.planItemId === currentItem) : sessions).slice().reverse();
  const A = (n: number) => fmtAmt(n, timed ? 'time' : 'reps');
  const where = (h: (typeof sessions)[number]) => {
    const p = data.plans.find((x) => x.id === h.planId);
    const c = data.cycles.find((x) => x.id === p?.cycleId);
    return (p?.name ?? 'Trening') + (c ? ' · ' + c.name : '') + (data.planItems.some((i) => i.id === h.planItemId) ? '' : ' · usunięte z planu');
  };
  return (
    <div className="col gap-s">
      <div className="row between wrap gap-s">
        <h3 className="h-sec">Historia</h3>
        {many && (
          <div className="chips">
            <Chip active={!onlyThis} onClick={() => setOnlyThis(false)}>Wszystkie plany</Chip>
            <Chip active={onlyThis} onClick={() => setOnlyThis(true)}>Ten plan</Chip>
          </div>
        )}
      </div>
      <div className="list card">
        {list.slice(0, compact ? 5 : 40).map((h, i) => {
          const prev = list[i + 1];
          const diff = prev ? h.weight - prev.weight : null;
          const rdiff = prev ? h.reps - prev.reps : 0;
          const note = resultTxt(h.result);
          const up = (diff ?? 0) > 0 || (diff === 0 && rdiff > 0);
          return (
            <div className="hist-row" key={h.workoutId}>
              <span className="muted">{fmtD(h.date, true)}</span>
              <span className="strong">{h.setsDone}/{h.setsTotal} × {A(h.reps)}{h.weight || !(bw || timed) ? ' @ ' + fmtW(h.weight, bw || timed) : ''}</span>
              <span className={'small strong right ' + (up ? 'accent' : 'muted')}>{diff === null ? 'start' : diff > 0 ? '+' + num(diff) + ' kg' : diff < 0 ? num(diff) + ' kg' : rdiff > 0 ? '+' + rdiff + (timed ? ' s' : ' powt.') : rdiff < 0 ? rdiff + (timed ? ' s' : ' powt.') : 'bez zmian'}</span>
              {(h.planItemId !== currentItem) && <span className="small hist-note muted">{where(h)}</span>}
              {note && <span className={'small hist-note ' + (h.result?.full === false || h.result?.feel === 'fail' ? 'warn' : 'muted')}>{note}</span>}
            </div>
          );
        })}
        {!list.length && <div className="empty">Brak historii. Pierwszy trening zapisze się tutaj.</div>}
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
