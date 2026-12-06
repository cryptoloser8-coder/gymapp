import { startWorkout } from '../actions';
import { selectCycle, useSelectedCycle, type AllData } from '../data';
import { loadSamplePlans } from '../db';
import { duration, fmtD, fmtDay, fmtLong, pluralEx, pluralSets, todayStr } from '../logic';
import { nav } from '../router';
import { useState } from 'react';
import { syncConfigured, useSync } from '../sync';
import { Empty, Icon, ICONS } from '../components/ui';
import { GoalsView } from '../components/CycleGoals';

/** Ekran główny: wybrany cykl → jego treningi → start. */
export default function Home({ data }: { data: AllData }) {
  const { plans, planItems, workouts, sets, exMap } = data;
  const cycle = useSelectedCycle(data);
  const sync = useSync();
  const [hideLogin, setHideLogin] = useState(() => localStorage.getItem('hide-login') === '1');
  const loginBanner = syncConfigured && !sync.session && !hideLogin && (
    <div className="card pad login-banner">
      <span className="col grow">
        <span className="strong">Zaloguj się, żeby mieć dane na wszystkich urządzeniach</span>
        <span className="muted small">Bez hasła: dostaniesz link na maila. Twoje dane widzisz tylko Ty.</span>
      </span>
      <span className="row gap">
        <button className="btn primary sm" onClick={() => nav('account')}>Zaloguj</button>
        <button className="btn ghost sm" onClick={() => { localStorage.setItem('hide-login', '1'); setHideLogin(true); }}>Później</button>
      </span>
    </div>
  );
  const live = workouts.find((w) => !w.endedAt);

  if (!cycle) {
    return (
      <div className="page">
        <header className="page-head"><div><span className="muted small">{fmtLong()}</span><h1 className="h-title">Treningi</h1></div></header>
        {loginBanner}
        <Empty>
          Zacznij od cyklu treningowego, np. 3–4 treningi w tygodniu. W cyklu dodasz treningi (A, B, C…), a w nich ćwiczenia z progresją.
          <div className="row gap wrap">
            <button className="btn primary" onClick={() => nav('cycles/new')}>Utwórz cykl</button>
            <button className="btn ghost" onClick={async () => { const id = await loadSamplePlans(); selectCycle(id); }}>Wczytaj przykładowy (Push / Pull / Nogi)</button>
          </div>
        </Empty>
      </div>
    );
  }

  const cPlans = plans.filter((p) => p.cycleId === cycle.id && !p.archived);
  const cDone = workouts.filter((w) => w.endedAt && w.cycleId === cycle.id).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const itemsOf = (id: number) => planItems.filter((i) => i.planId === id);
  const lastByPlan = new Map<number, string>();
  cDone.forEach((w) => { if (!lastByPlan.has(w.planId)) lastByPlan.set(w.planId, w.startedAt); });
  // następny trening: w kolejności A → B → C po ostatnio zrobionym
  const withItems = cPlans.filter((p) => itemsOf(p.id).length);
  const lastIdx = cDone.length ? withItems.findIndex((p) => p.id === cDone[0].planId) : -1;
  const next = withItems.length ? withItems[(lastIdx + 1) % withItems.length] : undefined;
  const liveSets = live ? sets.filter((s) => s.workoutId === live.id) : [];
  // treningi w tym tygodniu (od poniedziałku)
  const mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const thisWeek = cDone.filter((w) => new Date(w.startedAt) >= mon).length;
  const ended = cycle.endDate && cycle.endDate < todayStr();

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="muted small">{fmtLong()}</span>
          <h1 className="h-title">Treningi</h1>
        </div>
        <button className="btn ghost sm" onClick={() => nav('measure')}>+ Pomiar ciała</button>
      </header>
      {loginBanner}

      <button className="card cycle-card" onClick={() => nav('cycles')}>
        <span className="col grow">
          <span className="kicker accent">{ended ? 'CYKL ZAKOŃCZONY' : 'CYKL'}</span>
          <span className="h-sub">{cycle.name}</span>
          <span className="muted small">od {fmtD(cycle.startDate, true)}{cycle.endDate ? ' do ' + fmtD(cycle.endDate, true) : ''} · {cPlans.length} {cPlans.length === 1 ? 'trening' : 'treningi'} w cyklu{cycle.perWeek ? ' · w tym tygodniu ' + thisWeek + '/' + cycle.perWeek : ''}</span>
          {cycle.note && <span className="small cycle-note clamp2">{cycle.note}</span>}
          <GoalsView data={data} cycle={cycle} compact links={false} />
        </span>
        <span className="muted small row">Zmień <Icon d={ICONS.chevron} size={16} /></span>
      </button>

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
          <span className="kicker">NASTĘPNY W CYKLU</span>
          <h2 className="h-hero">{next.name}</h2>
          <span className="muted">{pluralEx(itemsOf(next.id).length)} · {pluralSets(itemsOf(next.id).reduce((a, b) => a + b.sets, 0))}</span>
          <button className="btn primary block" onClick={() => startWorkout(next.id)}>Rozpocznij trening</button>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2 className="h-sec">Treningi w cyklu</h2>
          <button className="link" onClick={() => nav('editor/new/' + cycle.id)}>+ Dodaj trening</button>
        </div>
        {!cPlans.length && (
          <Empty>
            Ten cykl nie ma jeszcze treningów. Dodaj pierwszy (np. Trening A) i ćwiczenia do niego.
            <button className="btn primary" onClick={() => nav('editor/new/' + cycle.id)}>Dodaj trening</button>
          </Empty>
        )}
        <div className="grid-cards">
          {cPlans.map((p) => {
            const it = itemsOf(p.id);
            const last = lastByPlan.get(p.id);
            return (
              <div className={'card tpl' + (p.id === next?.id && !live ? ' next' : '')} key={p.id}>
                <button className="tpl-main" onClick={() => nav('editor/' + p.id)}>
                  <span className="strong">{p.name}</span>
                  <span className="muted small">{pluralEx(it.length)} · {pluralSets(it.reduce((a, b) => a + b.sets, 0))}{last ? ' · ostatnio ' + fmtD(last) : ''}</span>
                  <span className="muted small clamp">{it.map((x) => exMap.get(x.exerciseId)?.name).join(', ') || 'Dotknij, aby dodać ćwiczenia'}</span>
                </button>
                <button className="btn sm" onClick={() => startWorkout(p.id)} disabled={!it.length}>Start</button>
              </div>
            );
          })}
        </div>
        {cPlans.length > 0 && <button className="link small past-link" onClick={() => nav('past/' + cycle.id)}>+ Dopisz trening z przeszłości</button>}
      </section>

      {cDone.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="h-sec">Ostatnie treningi w cyklu</h2>
            <button className="link" onClick={() => nav('progress/cycle/' + cycle.id)}>Postęp cyklu</button>
          </div>
          <div className="list card">
            {cDone.slice(0, 8).map((w) => (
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
