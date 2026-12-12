import { useState } from 'react';
import { startWorkout } from '../actions';
import { selectCycle, useSelectedCycle, type AllData } from '../data';
import { loadSamplePlans } from '../db';
import { fmtAmt, fmtD, fmtSec, fmtW, isBw, pluralEx, pluralSets, ruleShort, sessionsFor, target, todayStr, weekOfCycle } from '../logic';
import { nav } from '../router';
import { Empty, Icon, ICONS } from '../components/ui';

/** Zakładka „Plan”: aktywny cykl, jego treningi z ćwiczeniami i wejście do biblioteki. */
export default function PlanScreen({ data, wide }: { data: AllData; wide?: boolean }) {
  const cycle = useSelectedCycle(data);
  const [open, setOpen] = useState<number | null | undefined>(undefined);
  if (!cycle) {
    return (
      <div className="page">
        <header className="page-head"><h1 className="h-title">Plan</h1></header>
        <Empty>
          Zacznij od cyklu treningowego, np. 3–4 treningi w tygodniu. W cyklu dodasz treningi (A, B, C…), a w nich ćwiczenia z progresją.
          <div className="row gap wrap">
            <button className="btn primary" onClick={() => nav('cycles/new')}>Utwórz cykl</button>
            <button className="btn ghost" onClick={async () => { const id = await loadSamplePlans(); selectCycle(id); }}>Wczytaj przykładowy (Push / Pull / Nogi)</button>
          </div>
        </Empty>
        <LibraryRow n={data.exercises.length} />
      </div>
    );
  }
  const plans = data.plans.filter((p) => p.cycleId === cycle.id && !p.archived);
  const itemsOf = (id: number) => data.planItems.filter((i) => i.planId === id);
  const last = new Map<number, string>();
  data.workouts.filter((w) => w.endedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).forEach((w) => { if (!last.has(w.planId)) last.set(w.planId, w.startedAt); });
  const ended = !!cycle.endDate && cycle.endDate < todayStr();
  const opened = open === undefined ? plans[0]?.id : open;
  const live = data.workouts.some((w) => !w.endedAt);
  return (
    <div className="page page-wide">
      <header className="page-head">
        <h1 className="h-title">Plan</h1>
        <button className="btn ghost sm" onClick={() => nav('cycles')}>Wszystkie cykle</button>
      </header>

      <div className="card pad row gap">
        <span className="col grow">
          <span className="kicker accent">{ended ? 'CYKL ZAKOŃCZONY' : 'AKTYWNY CYKL · TYDZIEŃ ' + weekOfCycle(cycle)}</span>
          <span className="h-sub">{cycle.name}</span>
          <span className="muted small">od {fmtD(cycle.startDate, true)}{cycle.endDate ? ' do ' + fmtD(cycle.endDate, true) : ''}{cycle.perWeek ? ' · ' + cycle.perWeek + '× w tygodniu' : ''}</span>
          {cycle.note && <span className="small cycle-note clamp2">{cycle.note}</span>}
        </span>
        <button className="btn sm" onClick={() => nav('cycles/edit/' + cycle.id)}>Edytuj</button>
      </div>

      <section className="section plan-grid">
        {!plans.length && (
          <Empty>
            Ten cykl nie ma jeszcze treningów. Dodaj pierwszy (np. Trening A) i ćwiczenia do niego.
            <button className="btn primary" onClick={() => nav('editor/new/' + cycle.id)}>Dodaj trening</button>
          </Empty>
        )}
        {plans.map((p) => {
          const it = itemsOf(p.id);
          const isOpen = wide || opened === p.id; // na PC wszystkie treningi rozwinięte obok siebie
          const l = last.get(p.id);
          return (
            <div key={p.id} className={'card plan-card' + (isOpen ? ' open' : '')}>
              <button className="plan-head" aria-expanded={isOpen} disabled={wide} onClick={() => setOpen(isOpen ? null : p.id)}>
                <span className="col grow">
                  <span className="strong big">{p.name}</span>
                  <span className="muted small">{pluralEx(it.length)} · {pluralSets(it.reduce((a, b) => a + b.sets, 0))}{l ? ' · ostatnio ' + fmtD(l) : ''}</span>
                </span>
                {!wide && <span className="muted"><Icon d={isOpen ? ICONS.up : ICONS.down} size={18} /></span>}
              </button>
              {isOpen && (
                <>
                  {it.map((pi) => {
                    const e = data.exMap.get(pi.exerciseId);
                    const t = target(pi, sessionsFor(pi.id, data.sets, data.wMap));
                    const bw = isBw(e) || pi.unit === 'time';
                    return (
                      <button key={pi.id} className="plan-ex" onClick={() => nav('exercise/' + pi.exerciseId + '/' + pi.id)}>
                        <span className="strong">{e?.name}</span>
                        <span className="tags">
                          <span className="tag">{pi.sets} × {fmtAmt(t.reps, pi.unit)}</span>
                          {(t.weight > 0 || !bw) && <span className="tag">{fmtW(t.weight, bw)}</span>}
                          {bw && !t.weight && pi.unit !== 'time' && <span className="tag">masa ciała</span>}
                          <span className="tag accent">{ruleShort(pi)}</span>
                          <span className="tag muted">{fmtSec(pi.restSec)}</span>
                        </span>
                        {pi.warmup && <span className="muted small">Rozgrzewka: {pi.warmup}</span>}
                        {pi.note && <span className="muted small">Notatka: {pi.note}</span>}
                      </button>
                    );
                  })}
                  {!it.length && <div className="empty">Ten trening jest pusty. Dodaj ćwiczenia z biblioteki.</div>}
                  <div className="plan-foot">
                    <button className="btn sm grow" onClick={() => nav('editor/' + p.id)}>Edytuj trening</button>
                    <button className="btn primary sm grow" disabled={!it.length} onClick={() => startWorkout(p.id)}>{live ? 'Wróć do treningu' : 'Start'}</button>
                  </div>
                </>
              )}
            </div>
          );
        })}
        <button className="btn dashed block plan-add" onClick={() => nav('editor/new/' + cycle.id)}>+ Dodaj trening do cyklu</button>
      </section>
      {plans.length > 0 && <button className="link small past-link" onClick={() => nav('past/' + cycle.id)}>+ Dopisz trening z przeszłości</button>}

      <LibraryRow n={data.exercises.length} />
    </div>
  );
}

function LibraryRow({ n }: { n: number }) {
  return (
    <button className="card list-row lib-row" onClick={() => nav('library')}>
      <span className="col grow"><span className="strong">Biblioteka ćwiczeń</span><span className="muted small">{pluralEx(n)} · partie, sprzęt, scalanie</span></span>
      <span className="muted"><Icon d={ICONS.chevron} size={18} /></span>
    </button>
  );
}
