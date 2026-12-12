import { useState } from 'react';
import type { AllData } from '../data';
import { effortsFor, exerciseSessions, exMeta, ruleShort, fmtAmt, resultTxt, pluralWorkouts, fmtD, fmtW, isBw, nextStepTxt, nextTarget, num, rankPlanItems, sessionsFor, target, toDate, todayStr } from '../logic';
import { nav } from '../router';
import { Chip, Icon, ICONS, TopBar } from '../components/ui';
import type { ReactNode } from 'react';
import TimeChart, { type ChartPoint } from '../components/Chart';
import { NewExercise } from './Library';
import Records from '../components/Records';

/** Szczegóły ćwiczenia: ciężar na dziś, progresja w planie, wykres i historia. */
export function ExerciseDetailBody({ data, exerciseId, planItemId, initialItem, compact, tabs, hideRun }: { data: AllData; exerciseId: number; planItemId?: number; initialItem?: number; compact?: boolean; tabs?: ReactNode; hideRun?: boolean }) {
  const e = data.exMap.get(exerciseId);
  // kolejność: plan, z którego przyszedłeś, potem aktywny cykl, trwające, a zakończone (np. stare zapiski) na końcu
  const items = rankPlanItems(data.planItems.filter((i) => i.exerciseId === exerciseId), data.plans, data.cycles);
  const [sel, setSel] = useState<number | undefined>(planItemId ?? initialItem);
  const [metric, setMetric] = useState<'w' | 'rm'>('w');
  const pi = items.find((i) => i.id === (planItemId ?? sel)) ?? items[0];
  if (!e) return <div className="empty">Nie znaleziono ćwiczenia.</div>;
  const bw = isBw(e);

  const all = exerciseSessions(exerciseId, data.sets, data.wMap);
  if (!pi) {
    // ćwiczenie bez planu (np. usunięte z planu): historia ze wszystkich treningów zostaje
    return (
      <div className="col gap">
        <p className="note">To ćwiczenie nie jest teraz w żadnym planie. Dodaj je do treningu, a ustawisz tam ciężar startowy i progresję.</p>
        <button className="btn ghost" onClick={() => nav('plan')}>Otwórz plan</button>
        {tabs}
        {!hideRun && <ExHistory data={data} sessions={all} bw={bw} timed={all.some((x) => x.timed)} compact={compact} />}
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

  const two = !hideRun && !compact;
  return (
    <div className={'ex-body' + (two ? ' two-col' : '')}>
    <div className="col gap">
      {items.length > 1 && !planItemId && (
        <div className="chips wrap">
          {items.map((i) => <Chip key={i.id} active={i.id === pi.id} onClick={() => setSel(i.id)}>{(() => { const p = data.plans.find((x) => x.id === i.planId); const c = data.cycles.find((x) => x.id === p?.cycleId); return (p?.name ?? 'Trening') + (c ? ' · ' + c.name : ''); })()}</Chip>)}
        </div>
      )}
      <div className="target-card">
        <span className="col">
          <span className="kicker">{mode === 'weight' ? 'CIĘŻAR NA DZIŚ' : 'CEL NA DZIŚ'}</span>
          <span className="stat-big">{mode === 'weight' && u !== 'time' ? fmtW(cur, bw) : ((bw || u === 'time') && !cur ? '' : fmtW(cur, bw || u === 'time') + ' × ') + A(tgt.reps) + ((bw || u === 'time') && !cur && u !== 'time' ? ' powt.' : '')}</span>
          <span className="strong">{pi.sets} {pi.sets === 1 ? 'seria' : pi.sets < 5 ? 'serie' : 'serii'} × {A(tgt.reps)}{u === 'time' ? '' : ' powt.'}</span>
        </span>
        <span className="col right small strong">
          <span>{ruleShort(pi)}</span>
          {!(mode === 'weight' && !pi.step) && <span>następny: {fmtW(nxt.weight, bw || u === 'time')} × {A(nxt.reps)}, {nextStepTxt(pi, sessions)}</span>}
          <span>{byReps ? (n ? 'od startu: ' + (tgt.reps - sessions[0].reps >= 0 ? '+' : '') + (tgt.reps - sessions[0].reps) + (u === 'time' ? ' s' : ' powt.') : 'zaczynasz dziś') : 'od startu: ' + (cur - pi.baseWeight >= 0 ? '+' : '') + num(cur - pi.baseWeight) + ' kg'}</span>
        </span>
      </div>
      <span className="muted small">W planie {plan?.name ?? 'Trening'} od {fmtD(n ? sessions[0].date : pi.startDate, true)}{n ? ' · ' + weeks + ' tyg. · ' + pluralWorkouts(n) : ''} · start {fmtW(pi.baseWeight, bw)}</span>
      {pi.note && <span className="small">Notatka: {pi.note}</span>}
      {tabs}
      {!hideRun && (() => {
        // szacowany 1RM dnia ze wszystkich serii i wpisanych wyników (ten sam wykres co w Rekordach)
        const byDay = new Map<string, { v: number; tip: string; hollow: boolean }>();
        if (u !== 'time') effortsFor(exerciseId, data.sets, data.wMap, data.prs).forEach((x) => {
          const d = x.date.slice(0, 10);
          if (!x.timed && x.e1rm > (byDay.get(d)?.v ?? 0)) byDay.set(d, { v: x.e1rm, hollow: x.source === 'manual', tip: num(Math.round(x.e1rm * 2) / 2) + ' kg (z ' + num(x.weight) + ' × ' + x.reps + ')' + (x.source === 'manual' ? ', wpisane' : '') });
        });
        const rmPts: ChartPoint[] = [...byDay.entries()].sort().map(([d, x]) => ({ d, v: Math.round(x.v * 10) / 10, tip: x.tip, hollow: x.hollow }));
        const canRm = rmPts.length >= 2 && rmPts.some((p) => p.v > 0);
        const rm = metric === 'rm' && canRm;
        return (
          <div className="card pad col gap-s">
            <div className="row between wrap gap-s">
              <span className="strong">{rm ? 'Szacowany 1RM w czasie' : byReps ? (u === 'time' ? 'Czas trening po treningu' : 'Powtórzenia trening po treningu') : 'Ciężar roboczy trening po treningu'}</span>
              {canRm && (
                <span className="chips sm" role="group" aria-label="Co pokazać na wykresie">
                  <Chip active={!rm} onClick={() => setMetric('w')}>{byReps ? (u === 'time' ? 'Czas' : 'Powtórzenia') : 'Ciężar'}</Chip>
                  <Chip active={rm} onClick={() => setMetric('rm')}>Szac. 1RM</Chip>
                </span>
              )}
            </div>
            {rm
              ? <TimeChart key="rm" pts={rmPts} unit="kg" ranges={!compact} height={compact ? 180 : undefined} />
              : <TimeChart key="w" pts={chartPts} extra={chartExtra} unit={byReps ? (u === 'time' ? 's' : 'powt.') : 'kg'} fmt={(v) => num(v)} ranges={!compact} height={compact ? 180 : undefined} emptyText="Wykres pojawi się po pierwszym treningu." />}
            <span className="chart-legend small muted">{rm ? <><span><i className="lg-dot acc" /> najlepszy 1RM dnia (wzór Epleya)</span><span>puste kółko = wynik wpisany</span></> : <><span><i className="lg-dot acc" /> trening</span><span><i className="lg-ring" /> cel na dziś</span></>}</span>
          </div>
        );
      })()}
    </div>
      {!hideRun && <ExHistory data={data} sessions={all} bw={bw} timed={u === 'time'} compact={compact} currentItem={pi.id} />}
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
  const [tab, setTab] = useState<'run' | 'rec'>('run');
  if (editing && e) return <NewExercise data={data} exercise={e} onDone={() => setEditing(false)} />;
  const tabs = (
    <div className="seg" role="tablist">
      <button role="tab" aria-selected={tab === 'run'} className={tab === 'run' ? 'on' : ''} onClick={() => setTab('run')}>Przebieg</button>
      <button role="tab" aria-selected={tab === 'rec'} className={tab === 'rec' ? 'on' : ''} onClick={() => setTab('rec')}>Rekordy</button>
    </div>
  );
  return (
    <div className="page page-wide">
      <TopBar title={e?.name ?? 'Ćwiczenie'} sub={exMeta(e)} backTo="plan"
        right={e && <button className="icon-btn" aria-label="Edytuj ćwiczenie" onClick={() => setEditing(true)}><Icon d={ICONS.edit} /></button>} />
      <ExerciseDetailBody data={data} exerciseId={exerciseId} initialItem={fromItem} tabs={tabs} hideRun={tab === 'rec'} />
      {tab === 'rec' && <Records data={data} exerciseId={exerciseId} />}
    </div>
  );
}
