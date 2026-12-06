import { startWorkout } from '../actions';
import { selectCycle, useSelectedCycle, type AllData } from '../data';
import { loadSamplePlans } from '../db';
import { dayOf, duration, fmtAmt, fmtD, fmtDay, fmtLong, fmtW, isBw, num, pluralEx, pluralSets, sessionsFor, target, todayStr, toDate, weekDays, weekOfCycle } from '../logic';
import { nav } from '../router';
import { useState } from 'react';
import { syncConfigured, useSync } from '../sync';
import { Empty, Icon, ICONS, Menu } from '../components/ui';
import { GoalsView } from '../components/CycleGoals';

const DAY_SHORT = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb', 'Nd'];

/** Ekran „Dziś”: tydzień w cyklu, następny trening z dzisiejszymi ciężarami, cel i ostatnie treningi. */
export default function Home({ data, wide }: { data: AllData; wide?: boolean }) {
  const { plans, planItems, workouts, sets, exMap } = data;
  const cycle = useSelectedCycle(data);
  const sync = useSync();
  const [hideLogin, setHideLogin] = useState(() => localStorage.getItem('hide-login') === '1');
  const [allRecent, setAllRecent] = useState(false);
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
  const head = (right?: React.ReactNode) => (
    <header className="page-head">
      <div><span className="muted small">{fmtLong()}</span><h1 className="h-title">Dziś</h1></div>
      {right}
    </header>
  );

  if (!cycle) {
    return (
      <div className="page">
        {head()}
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
  // następny trening: w kolejności A → B → C po ostatnio zrobionym
  const withItems = cPlans.filter((p) => itemsOf(p.id).length);
  const lastIdx = cDone.length ? withItems.findIndex((p) => p.id === cDone[0].planId) : -1;
  const next = withItems.length ? withItems[(lastIdx + 1) % withItems.length] : undefined;
  const liveSets = live ? sets.filter((s) => s.workoutId === live.id) : [];
  const ended = !!cycle.endDate && cycle.endDate < todayStr();

  // tydzień: dni z zakończonym treningiem w tym cyklu
  const days = weekDays();
  const today = todayStr();
  const doneDays = new Set(cDone.map((w) => dayOf(w.startedAt)));
  const thisWeek = cDone.filter((w) => dayOf(w.startedAt) >= days[0] && dayOf(w.startedAt) <= days[6]).length;

  // następny trening: dzisiejsze cele i zmiana względem ostatniego razu
  const nextItems = next ? itemsOf(next.id).map((pi) => {
    const e = exMap.get(pi.exerciseId);
    const ss = sessionsFor(pi.id, sets, data.wMap);
    const t = target(pi, ss);
    const last = ss[ss.length - 1];
    const bw = isBw(e) || pi.unit === 'time';
    const dw = last ? t.weight - last.weight : 0;
    const dr = last ? t.reps - (last.targetReps || last.reps) : 0;
    const diff = !last ? '' : dw > 0 ? '+' + num(dw) : dr > 0 ? '+' + dr + (pi.unit === 'time' ? ' s' : ' powt.') : '';
    const val = pi.unit === 'time' ? (t.weight ? '+' + num(t.weight) + ' kg' : '') : bw && !t.weight ? 'masa ciała' : fmtW(t.weight, bw);
    return { id: pi.id, name: e?.name ?? 'Ćwiczenie', val, amt: pi.sets + ' × ' + fmtAmt(t.reps, pi.unit), diff };
  }) : [];
  const nextSets = next ? itemsOf(next.id).reduce((a, b) => a + b.sets, 0) : 0;
  const nextPast = next ? cDone.filter((w) => w.planId === next.id) : [];
  const avgMin = nextPast.length ? Math.round(nextPast.slice(0, 5).reduce((a, w) => a + duration(w.startedAt, w.endedAt), 0) / Math.min(5, nextPast.length) / 5) * 5 : 0;
  const shownItems = wide ? nextItems : nextItems.slice(0, 3);
  const others = withItems.filter((p) => p.id !== next?.id);
  const hasGoals = !!cycle.goals && !!(cycle.goals.weight || cycle.goals.lifts?.length || cycle.goals.body?.length);
  const recent = cDone.slice(0, allRecent ? 30 : 3);

  return (
    <div className={'page' + (wide ? ' page-wide today' : '')}>
      {head(
        <Menu label="Dodaj" btnClass="icon-btn" items={[
          { label: 'Pomiar ciała', onClick: () => nav('measure') },
          { label: 'Trening z przeszłości', onClick: () => nav('past/' + cycle.id) },
          { label: 'Nowy trening w cyklu', onClick: () => nav('editor/new/' + cycle.id) },
          { label: 'Nowy cykl', onClick: () => nav('cycles/new') }
        ]}><Icon d={ICONS.plus} /></Menu>
      )}
      {loginBanner}

      <div className="today-grid">
        <div className="today-main">
          {live && (
            <button className="card live-banner" onClick={() => nav('live/' + live.id)}>
              <span className="col grow">
                <span className="kicker">TRENING W TOKU</span>
                <span className="strong">{live.name} · {liveSets.filter((s) => s.done).length}/{liveSets.length} serii · {duration(live.startedAt)} min</span>
              </span>
              <span className="btn primary sm">Wróć</span>
            </button>
          )}

          {!live && next && (
            <section className="card hero next-card">
              <span className="kicker">NASTĘPNY TRENING</span>
              <div className="row between baseline gap wrap">
                <h2 className="h-hero">{next.name}</h2>
                <span className="muted small">{[avgMin ? 'ok. ' + avgMin + ' min' : '', nextPast[0] ? 'ostatnio ' + fmtD(nextPast[0].startedAt) : 'pierwszy raz'].filter(Boolean).join(' · ')}</span>
              </div>
              <div className="next-list">
                {shownItems.map((x) => (
                  <div className="next-row" key={x.id}>
                    <span className="grow clamp">{x.name}</span>
                    <span className="nowrap">{x.val && <b>{x.val} </b>}<span className="muted">{x.amt}</span>{x.diff && <span className="accent small strong"> {x.diff}</span>}</span>
                  </div>
                ))}
              </div>
              <span className="muted small">{nextItems.length > shownItems.length ? 'i ' + pluralEx(nextItems.length - shownItems.length).replace('ćwiczenie', 'kolejne ćwiczenie').replace('ćwiczenia', 'kolejne ćwiczenia').replace('ćwiczeń', 'kolejnych ćwiczeń') + ' · ' : ''}razem {pluralSets(nextSets)}</span>
              <button className="btn primary block" onClick={() => startWorkout(next.id)}>Rozpocznij trening</button>
              {others.length > 0 && (
                <div className="row gap-s wrap other-row">
                  <span className="muted small">Inny dziś:</span>
                  {others.map((p) => <button key={p.id} className="chip" onClick={() => startWorkout(p.id)}>{p.name}</button>)}
                </div>
              )}
            </section>
          )}

          {!live && !next && (
            <Empty>
              {cPlans.length ? 'Treningi w tym cyklu nie mają jeszcze ćwiczeń. Dodaj je w zakładce Plan.' : 'Ten cykl nie ma jeszcze treningów. Dodaj pierwszy (np. Trening A) i ćwiczenia do niego.'}
              <button className="btn primary" onClick={() => nav(cPlans.length ? 'plan' : 'editor/new/' + cycle.id)}>{cPlans.length ? 'Otwórz plan' : 'Dodaj trening'}</button>
            </Empty>
          )}
        </div>

        <div className="today-side">
          <button className="card week-card" onClick={() => nav('plan')}>
            <span className="row between gap-s">
              <span className="col">
                <span className="strong">{cycle.name}</span>
                <span className="muted small">{ended ? 'Cykl zakończony ' + fmtD(cycle.endDate!, true) : 'Tydzień ' + weekOfCycle(cycle) + (cycle.perWeek ? ' · ' + thisWeek + ' z ' + cycle.perWeek + ' treningów w tym tygodniu' : ' · w tym tygodniu ' + thisWeek)}</span>
              </span>
              <span className="muted"><Icon d={ICONS.chevron} size={18} /></span>
            </span>
            <span className="week" aria-label={'Treningi w tym tygodniu: ' + thisWeek}>
              {days.map((d, i) => (
                <span className="week-day" key={d}>
                  <span className="tiny strong">{DAY_SHORT[i]}</span>
                  <span className={'week-dot' + (doneDays.has(d) ? ' done' : '') + (d === today ? ' today' : '')}>{doneDays.has(d) ? <Icon d={ICONS.check} size={16} w={3} /> : toDate(d).getDate()}</span>
                </span>
              ))}
            </span>
          </button>

          {hasGoals && (
            <div className="card pad col gap-s">
              <span className="strong">Cel cyklu</span>
              <GoalsView data={data} cycle={cycle} compact />
            </div>
          )}

          {cDone.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2 className="h-sec">Ostatnie treningi</h2>
                {cDone.length > 3 && <button className="link" onClick={() => setAllRecent(!allRecent)}>{allRecent ? 'Pokaż mniej' : 'Cała historia'}</button>}
              </div>
              <div className="list card">
                {recent.map((w) => (
                  <button className="list-row" key={w.id} onClick={() => nav('workout/' + w.id)}>
                    <span className="col grow">
                      <span className="strong">{w.name}</span>
                      <span className="muted small">{fmtDay(w.startedAt)}</span>
                    </span>
                    <span className="muted small nowrap">{duration(w.startedAt, w.endedAt)} min · {pluralSets(sets.filter((s) => s.workoutId === w.id && s.done).length)}</span>
                  </button>
                ))}
              </div>
              <button className="link small past-link" onClick={() => nav('progress/cycle/' + cycle.id)}>Postęp cyklu</button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
