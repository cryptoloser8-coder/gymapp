import { useState } from 'react';
import type { AllData } from '../data';
import type { Cycle, CycleGoals, Lift, LiftGoal, WeightGoal } from '../db';
import {
  effortsFor, fmtD, fmtLift, GOAL_TXT, isBw, liftGoalStatus, liftKind, num, parseNum, weightAt, weightGoalStatus
} from '../logic';
import { nav } from '../router';
import { Chip } from './ui';

/** Pole liczby z przecinkiem; puste = brak wartości. */
function NumField({ label, value, onChange, placeholder, unit }: { label: string; value?: number; onChange: (v: number | undefined) => void; placeholder?: string; unit?: string }) {
  const [t, setT] = useState(value != null ? num(value) : '');
  return (
    <label className="field">
      <span className="label">{label}</span>
      <span className="input-unit">
        <input className="input" inputMode="decimal" value={t} placeholder={placeholder} onChange={(e) => {
          setT(e.target.value);
          const n = parseNum(e.target.value);
          onChange(e.target.value.trim() && Number.isFinite(n) ? n : undefined);
        }} />
        {unit && <span className="muted">{unit}</span>}
      </span>
    </label>
  );
}

/** Wyczyść cele z pustych pól przed zapisem; brak celów = undefined. */
export function cleanGoals(g: CycleGoals): CycleGoals | undefined {
  const w = g.weight && (g.weight.dir || g.weight.start != null || g.weight.target != null) ? g.weight : undefined;
  const lifts = (g.lifts ?? []).filter((l) => l.target.reps > 0);
  if (!w && !lifts.length) return undefined;
  return { ...(w ? { weight: w } : {}), ...(lifts.length ? { lifts } : {}) };
}

/**
 * Edycja celu cyklu: waga (kierunek, start, cel) i cele siłowe. Wszystko opcjonalne.
 * Start bez wpisu bierze się z historii (pomiar / najlepszy wynik sprzed cyklu) i nie jest nigdzie zapisywany drugi raz.
 */
export function GoalsEditor({ data, value, onChange, startDate, cycleId }: { data: AllData; value: CycleGoals; onChange: (g: CycleGoals) => void; startDate: string; cycleId?: number }) {
  const w = value.weight ?? {};
  const lifts = value.lifts ?? [];
  const autoW = weightAt(data.measurements, startDate);
  const setW = (p: Partial<NonNullable<CycleGoals['weight']>>) => onChange({ ...value, weight: { ...w, ...p } });
  const setLift = (i: number, l: LiftGoal) => onChange({ ...value, lifts: lifts.map((x, j) => (j === i ? l : x)) });
  const fake: Cycle = { id: cycleId ?? 0, name: '', startDate, endDate: null };
  // ćwiczenia z planów tego cyklu na początku listy
  const inCycle = new Set(data.planItems.filter((i) => data.plans.find((p) => p.id === i.planId)?.cycleId === cycleId).map((i) => i.exerciseId));
  const exs = [...data.exercises].filter((e) => !lifts.some((l) => l.exerciseId === e.id)).sort((a, b) => Number(inCycle.has(b.id)) - Number(inCycle.has(a.id)) || a.name.localeCompare(b.name, 'pl'));
  const addLift = (id: number) => {
    const e = data.exMap.get(id);
    const st = liftGoalStatus({ exerciseId: id, target: { weight: 0, reps: 1 } }, fake, e, effortsFor(id, data.sets, data.wMap, data.prs));
    const base = st.start ?? { weight: 0, reps: e?.timed ? 30 : 5 };
    onChange({ ...value, lifts: [...lifts, { exerciseId: id, target: { weight: base.weight, reps: base.reps } }] });
  };

  return (
    <div className="card pad col gap">
      <span className="strong">Cel cyklu <span className="muted small">(opcjonalnie)</span></span>
      <span className="muted small">Start bierze się z Twojej historii (ostatni pomiar i najlepsze wyniki sprzed startu cyklu). Wpisz go tylko, jeśli w historii go nie ma albo chcesz inny. Nic z tego nie trafia do historii pomiarów ani rekordów.</span>

      <div className="field">
        <span className="label">Waga ciała</span>
        <div className="chips wrap">
          <Chip active={!w.dir} onClick={() => setW({ dir: undefined })}>Bez celu</Chip>
          {(Object.keys(GOAL_TXT) as WeightGoal[]).map((k) => <Chip key={k} active={w.dir === k} onClick={() => setW({ dir: k })}>{GOAL_TXT[k]}</Chip>)}
        </div>
      </div>
      <div className="two">
        <NumField label="Start" unit="kg" value={w.start} onChange={(v) => setW({ start: v })} placeholder={autoW ? num(autoW.v) : '—'} />
        <NumField label="Cel" unit="kg" value={w.target} onChange={(v) => setW({ target: v })} placeholder="np. 80" />
      </div>
      <span className="muted small">{w.start != null ? 'Start wpisany ręcznie (tylko w cyklu, nie w historii pomiarów).' : autoW ? 'Puste pole startu = ' + num(autoW.v) + ' kg z pomiaru ' + fmtD(autoW.date, true) + '.' : 'Brak pomiaru wagi sprzed cyklu: wpisz start albo dodaj pomiar.'}</span>

      <div className="field">
        <span className="label">Cele siłowe</span>
        {lifts.map((l, i) => {
          const e = data.exMap.get(l.exerciseId);
          const kind = liftKind(e, l.target);
          const bw = isBw(e);
          const st = liftGoalStatus(l, fake, e, effortsFor(l.exerciseId, data.sets, data.wMap, data.prs));
          const auto = liftGoalStatus({ ...l, start: undefined }, fake, e, effortsFor(l.exerciseId, data.sets, data.wMap, data.prs)).start;
          return (
            <div key={l.exerciseId} className="goal-edit col gap-s">
              <div className="row between gap-s">
                <span className="strong">{e?.name ?? 'Ćwiczenie'}</span>
                <button className="icon-btn sm" aria-label={'Usuń cel ' + (e?.name ?? '')} onClick={() => onChange({ ...value, lifts: lifts.filter((_, j) => j !== i) })}>×</button>
              </div>
              <span className="muted small">Start: {st.start ? fmtLift(st.start, kind, bw) + (st.start.auto ? ' (najlepszy wynik sprzed cyklu' + (st.start.date ? ', ' + fmtD(st.start.date, true) : '') + ')' : ' (wpisany)') : 'brak wyników sprzed cyklu'}</span>
              <LiftInputs label="Cel" timed={kind === 'time'} bw={bw} value={l.target} onChange={(t) => setLift(i, { ...l, target: t })} />
              {l.start ? (
                <>
                  <LiftInputs label="Start (wpisany)" timed={kind === 'time'} bw={bw} value={l.start} onChange={(s) => setLift(i, { ...l, start: s })} />
                  <button className="link small" onClick={() => setLift(i, { exerciseId: l.exerciseId, target: l.target })}>{auto ? 'Weź start z historii' : 'Usuń wpisany start'}</button>
                </>
              ) : (
                <button className="link small" onClick={() => setLift(i, { ...l, start: auto ? { weight: auto.weight, reps: auto.reps } : { weight: 0, reps: kind === 'time' ? 30 : 5 } })}>Wpisz start ręcznie</button>
              )}
            </div>
          );
        })}
        <select className="input" value="" onChange={(e) => { if (e.target.value) addLift(Number(e.target.value)); }}>
          <option value="">+ Dodaj cel siłowy…</option>
          {exs.some((e) => inCycle.has(e.id)) && <optgroup label="W treningach cyklu">{exs.filter((e) => inCycle.has(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>}
          <optgroup label="Wszystkie">{exs.filter((e) => !inCycle.has(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>
        </select>
      </div>
    </div>
  );
}

function LiftInputs({ label, value, onChange, timed, bw }: { label: string; value: Lift; onChange: (l: Lift) => void; timed: boolean; bw: boolean }) {
  return (
    <div className="two">
      <NumField label={label + (timed || bw ? ': dodatkowy ciężar' : ': ciężar')} unit="kg" value={value.weight || undefined} placeholder="0" onChange={(v) => onChange({ ...value, weight: v ?? 0 })} />
      <NumField label={timed ? 'czas' : 'powtórzenia'} unit={timed ? 's' : 'powt.'} value={value.reps} onChange={(v) => onChange({ ...value, reps: Math.max(0, Math.round(v ?? 0)) })} />
    </div>
  );
}

/** Postęp celów cyklu: waga i cele siłowe (start → teraz → cel). */
export function GoalsView({ data, cycle, compact, links = true }: { data: AllData; cycle: Cycle; compact?: boolean; links?: boolean }) {
  const g = cycle.goals;
  if (!g || (!g.weight && !g.lifts?.length)) return null;
  const ws = g.weight ? weightGoalStatus(cycle, data.measurements) : undefined;
  const rows: { key: string; title: string; start?: string; cur?: string; target?: string; pct?: number; done?: boolean; onClick?: () => void }[] = [];
  if (ws && (ws.dir || ws.target != null)) {
    rows.push({
      key: 'w', title: 'Waga' + (ws.dir ? ' · ' + GOAL_TXT[ws.dir].toLowerCase() : ''),
      start: ws.start ? num(ws.start.v) + ' kg' : undefined, cur: ws.cur ? num(ws.cur.v) + ' kg' : undefined,
      target: ws.target != null ? num(ws.target) + ' kg' : undefined, pct: ws.pct,
      done: ws.pct === 1, onClick: () => nav('body')
    });
  }
  for (const l of g.lifts ?? []) {
    const e = data.exMap.get(l.exerciseId);
    const st = liftGoalStatus(l, cycle, e, effortsFor(l.exerciseId, data.sets, data.wMap, data.prs));
    const bw = isBw(e);
    rows.push({
      key: 'l' + l.exerciseId, title: e?.name ?? 'Ćwiczenie',
      start: st.start ? fmtLift(st.start, st.kind, bw) : undefined, cur: st.cur ? fmtLift(st.cur, st.kind, bw) : undefined,
      target: fmtLift(st.target, st.kind, bw), pct: st.pct, done: st.achieved, onClick: () => nav('exercise/' + l.exerciseId)
    });
  }
  if (!rows.length) return null;
  return (
    <div className={'col gap-s' + (compact ? '' : ' card pad')}>
      {!compact && <span className="strong">Cel cyklu</span>}
      {rows.map((r) => {
        const body = (<>
          <span className="row between gap-s">
            <span className="small strong clamp">{r.title}</span>
            <span className={'small strong ' + (r.done ? 'accent' : 'muted')}>{r.done ? '✓ cel osiągnięty' : r.pct != null ? Math.round(r.pct * 100) + '%' : ''}</span>
          </span>
          {r.pct != null && <span className="goal-bar"><i style={{ width: Math.round(r.pct * 100) + '%' }} /></span>}
          <span className="muted small">{[r.start ? 'start ' + r.start : '', r.cur ? 'teraz ' + r.cur : 'brak wyniku w cyklu', r.target ? 'cel ' + r.target : ''].filter(Boolean).join(' → ')}</span>
        </>);
        // w karcie, która sama jest przyciskiem, wiersze nie mogą być przyciskami
        return links
          ? <button key={r.key} className="goal-row plain" onClick={() => r.onClick?.()}>{body}</button>
          : <span key={r.key} className="goal-row">{body}</span>;
      })}
    </div>
  );
}

/** Cele cyklu jako tekst (eksport dla AI i CSV). */
export function goalsText(data: AllData, cycle: Cycle): string[] {
  const g = cycle.goals;
  if (!g) return [];
  const out: string[] = [];
  if (g.weight) {
    const ws = weightGoalStatus(cycle, data.measurements);
    if (ws.dir || ws.target != null) out.push('Waga' + (ws.dir ? ' (' + GOAL_TXT[ws.dir].toLowerCase() + ')' : '') + ': start ' + (ws.start ? num(ws.start.v) + ' kg' : '?') + ', teraz ' + (ws.cur ? num(ws.cur.v) + ' kg' : '?') + (ws.target != null ? ', cel ' + num(ws.target) + ' kg' : '') + (ws.pct != null ? ' (' + Math.round(ws.pct * 100) + '%)' : ''));
  }
  for (const l of g.lifts ?? []) {
    const e = data.exMap.get(l.exerciseId);
    const st = liftGoalStatus(l, cycle, e, effortsFor(l.exerciseId, data.sets, data.wMap, data.prs));
    const bw = isBw(e);
    out.push((e?.name ?? 'Ćwiczenie') + ': start ' + (st.start ? fmtLift(st.start, st.kind, bw) : '?') + ', najlepszy w cyklu ' + (st.cur ? fmtLift(st.cur, st.kind, bw) : '—') + ', cel ' + fmtLift(st.target, st.kind, bw) + (st.achieved ? ' (osiągnięty)' : st.pct != null ? ' (' + Math.round(st.pct * 100) + '%)' : ''));
  }
  return out;
}
