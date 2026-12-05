import { startWorkout } from '../actions';
import type { AllData } from '../data';
import { loadSamplePlans } from '../db';
import { activeCycle, duration, fmtDay, fmtLong, fmtD, pluralEx, pluralSets } from '../logic';
import { nav } from '../router';
import { Empty } from '../components/ui';

export default function Home({ data }: { data: AllData }) {
  const { plans, planItems, workouts, sets, exMap, cycles } = data;
  const active = plans.filter((p) => !p.archived);
  const live = workouts.find((w) => !w.endedAt);
  const done = workouts.filter((w) => w.endedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const cyc = activeCycle(cycles);

  // następny w planie: plan, który najdłużej czekał
  const lastByPlan = new Map<number, string>();
  done.forEach((w) => { if (!lastByPlan.has(w.planId)) lastByPlan.set(w.planId, w.startedAt); });
  const next = [...active].filter((p) => planItems.some((i) => i.planId === p.id))
    .sort((a, b) => (lastByPlan.get(a.id) ?? '').localeCompare(lastByPlan.get(b.id) ?? '') || a.id - b.id)[0];
  const itemsOf = (id: number) => planItems.filter((i) => i.planId === id);
  const liveSets = live ? sets.filter((s) => s.workoutId === live.id) : [];

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="muted small">{fmtLong()}</span>
          <h1 className="h-title">Treningi</h1>
        </div>
        <button className="btn ghost sm" onClick={() => nav('measure')}>+ Pomiar ciała</button>
      </header>

      {cyc && (
        <button className="cycle-pill" onClick={() => nav('progress/cycle/' + cyc.id)}>
          <span className="dot" /> Cykl: <b>{cyc.name}</b> · od {fmtD(cyc.startDate)}
        </button>
      )}

      {live && (
        <button className="card live-banner" onClick={() => nav('live/' + live.id)}>
          <span className="col">
            <span className="kicker">TRENING W TOKU</span>
            <span className="strong">{live.name} · {liveSets.filter((s) => s.done).length}/{liveSets.length} serii · {duration(live.startedAt)} min</span>
          </span>
          <span className="btn sm">Wróć</span>
        </button>
      )}

      {!live && next && (
        <section className="card hero">
          <span className="kicker">NASTĘPNY W PLANIE</span>
          <h2 className="h-hero">{next.name}</h2>
          <span className="muted">{pluralEx(itemsOf(next.id).length)} · {pluralSets(itemsOf(next.id).reduce((a, b) => a + b.sets, 0))}</span>
          <button className="btn primary block" onClick={() => startWorkout(next.id)}>Rozpocznij trening</button>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2 className="h-sec">Szablony</h2>
          <button className="link" onClick={() => nav('editor/new')}>+ Nowy trening</button>
        </div>
        {!active.length && (
          <Empty>
            Nie masz jeszcze żadnego planu. Utwórz pierwszy trening albo wczytaj przykładowe plany z makiety (Push A, Pull A, Nogi).
            <div className="row gap">
              <button className="btn primary" onClick={() => nav('editor/new')}>Nowy trening</button>
              <button className="btn ghost" onClick={() => loadSamplePlans()}>Wczytaj przykładowe</button>
            </div>
          </Empty>
        )}
        <div className="grid-cards">
          {active.map((p) => {
            const it = itemsOf(p.id);
            const last = lastByPlan.get(p.id);
            return (
              <div className="card tpl" key={p.id}>
                <button className="tpl-main" onClick={() => nav('editor/' + p.id)}>
                  <span className="strong">{p.name}</span>
                  <span className="muted small">{pluralEx(it.length)} · {pluralSets(it.reduce((a, b) => a + b.sets, 0))}{last ? ' · ostatnio ' + fmtD(last) : ''}</span>
                  <span className="muted small clamp">{it.map((x) => exMap.get(x.exerciseId)?.name).join(', ')}</span>
                </button>
                <button className="btn sm" onClick={() => startWorkout(p.id)} disabled={!it.length}>Start</button>
              </div>
            );
          })}
        </div>
      </section>

      {done.length > 0 && (
        <section className="section">
          <h2 className="h-sec">Ostatnie treningi</h2>
          <div className="list card">
            {done.slice(0, 8).map((w) => (
              <button className="list-row" key={w.id} onClick={() => nav('workout/' + w.id)}>
                <span className="col">
                  <span className="strong">{w.name}</span>
                  <span className="muted small">{fmtDay(w.startedAt)} · {duration(w.startedAt, w.endedAt)} min</span>
                </span>
                <span className="muted small">{pluralSets(sets.filter((s) => s.workoutId === w.id && s.done).length)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
