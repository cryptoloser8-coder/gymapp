import { useEffect, useState } from 'react';
import { useData, useSelectedCycle } from './data';
import Cycles from './screens/Cycles';
import Account from './screens/Account';
import { syncConfigured, useSync } from './sync';
import { nav, useRoute } from './router';
import { Icon, ICONS } from './components/ui';
import RestTimer from './components/RestTimer';
import { useRestTimer } from './timer';
import Home from './screens/Home';
import PlanScreen from './screens/Plan';
import More from './screens/More';
import Library from './screens/Library';
import Editor from './screens/Editor';
import Live from './screens/Live';
import Detail from './screens/Detail';
import Progress, { parseScope } from './screens/Progress';
import Measure from './screens/Measure';
import Export from './screens/Export';
import Reports from './screens/Reports';
import WorkoutView from './screens/Workout';
import Import from './screens/Import';
import WorkoutEdit, { PastWorkout } from './screens/WorkoutEdit';

function useWide() {
  const q = '(min-width: 900px)';
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

export default function App() {
  const route = useRoute();
  const data = useData();
  const wide = useWide();
  const cycle = useSelectedCycle(data);
  const sync = useSync();
  const timer = useRestTimer();
  if (!data) return <div className="loading">Ładowanie…</div>;

  const [r0, r1, r2] = route;
  const live = data.workouts.find((w) => !w.endedAt);
  let screen;
  switch (r0) {
    case 'plan': screen = <PlanScreen data={data} wide={wide} />; break;
    case 'more': screen = <More data={data} />; break;
    case 'library': screen = <Library data={data} />; break;
    case 'editor': screen = <Editor key={route.join('/')} data={data} planId={r1 && r1 !== 'new' ? Number(r1) : null} cycleId={r1 === 'new' ? Number(r2) || cycle?.id : undefined} />; break;
    case 'cycles': screen = <Cycles key={route.join('/')} data={data} creating={r1 === 'new'} editId={r1 === 'edit' ? Number(r2) : undefined} />; break;
    case 'live': screen = <Live data={data} workoutId={Number(r1)} wide={wide} />; break;
    case 'exercise': screen = <Detail key={r1 + '/' + (r2 ?? '')} data={data} exerciseId={Number(r1)} fromItem={Number(r2) || undefined} />; break;
    case 'progress': screen = <Progress key={route.join('/')} data={data} scope={parseScope(route.slice(1))} wide={wide} />; break;
    case 'body': screen = <Progress key={route.join('/')} data={data} scope={parseScope(route.slice(1))} seg="body" wide={wide} />; break;
    case 'reports': screen = <Reports data={data} parts={route.slice(1)} />; break;
    case 'measure': screen = <Measure key={r1 ?? 'new'} data={data} editId={r1 ? Number(r1) : undefined} />; break;
    case 'export': screen = <Export data={data} />; break;
    case 'import': screen = <Import data={data} />; break;
    case 'account': screen = <Account data={data} />; break;
    case 'workout': screen = r2 === 'edit' ? <WorkoutEdit key={r1} data={data} workoutId={Number(r1)} /> : <WorkoutView data={data} workoutId={Number(r1)} />; break;
    case 'past': screen = <PastWorkout data={data} cycleId={Number(r1) || cycle?.id} />; break;
    default: screen = <Home data={data} wide={wide} />;
  }
  const tab = ['plan', 'cycles', 'editor', 'library', 'exercise'].includes(r0) ? 'plan'
    : ['progress', 'body', 'measure'].includes(r0) ? 'stats'
    : r0 === 'reports' ? 'reports'
    : ['more', 'account', 'export', 'import'].includes(r0) ? 'more'
    : r0 === 'live' ? 'live' : 'home';
  const items: [string, string, string, string][] = [
    ['home', 'Dziś', ICONS.home, ''],
    ...(live && wide ? [['live', 'W toku', ICONS.live, 'live/' + live.id] as [string, string, string, string]] : []),
    ['plan', 'Plan', ICONS.lib, 'plan'],
    ['stats', 'Postępy', ICONS.stats, 'progress'],
    ['reports', 'Raporty', ICONS.report, 'reports'],
    ['more', 'Więcej', ICONS.more, 'more']
  ];
  const syncDot = sync.error ? 'err' : sync.session ? (sync.busy ? 'busy' : 'ok') : 'off';
  const syncTxt = sync.error ? 'Błąd synchronizacji' : sync.session ? (sync.busy ? 'Synchronizuję…' : 'Zsynchronizowano') : 'Niezalogowany';
  const showTabs = wide || ['', 'plan', 'progress', 'body', 'more', undefined].includes(r0) || (r0 === 'reports' && !r1);
  // na telefonie stoper przerwy jest zadokowany na dole: nad dolnym menu albo przy samej krawędzi
  const docked = !wide && timer.state.visible;

  return (
    <div className={'app' + (wide ? ' wide' : '')}>
      {showTabs && (
        <nav className="nav" aria-label="Nawigacja">
          {wide && <span className="brand">Dziennik siłowni</span>}
          {items.map(([k, l, ic, path]) => (
            <button key={k} className={'nav-item' + (tab === k ? ' on' : '')} aria-current={tab === k ? 'page' : undefined} onClick={() => nav(path)}>
              <span className="nav-ic"><Icon d={ic} w={k === 'more' ? 3 : 2} />{k === 'more' && syncConfigured && <span className={'sync-dot ' + syncDot} aria-hidden="true" />}</span><span>{l}</span>
            </button>
          ))}
          {wide && (
            <div className="nav-plans">
              <span className="kicker muted nav-kicker">SZYBKIE DODAWANIE</span>
              <button className="nav-plan" onClick={() => nav('measure')}>+ Pomiar ciała</button>
              {cycle && <button className="nav-plan" onClick={() => nav('past/' + cycle.id)}>+ Trening z przeszłości</button>}
            </div>
          )}
          {wide && (
            <div className="nav-plans">
              <button className="nav-cycle" onClick={() => nav('plan')}>
                <span className="kicker muted">CYKL</span>
                <span className="strong">{cycle ? cycle.name : 'Wybierz cykl'}</span>
              </button>
              {cycle && data.plans.filter((p) => p.cycleId === cycle.id && !p.archived).map((p) => (
                <button key={p.id} className={'nav-plan' + (r0 === 'editor' && Number(r1) === p.id ? ' on' : '')} onClick={() => nav('editor/' + p.id)}>{p.name}</button>
              ))}
              {cycle && <button className="nav-plan dashed" onClick={() => nav('editor/new/' + cycle.id)}>+ Dodaj trening</button>}
            </div>
          )}
          {wide && syncConfigured && (
            <button className="nav-sync" onClick={() => nav('account')}><span className={'sync-dot static ' + syncDot} aria-hidden="true" />{syncTxt}</button>
          )}
        </nav>
      )}
      <main className={'main' + (showTabs && !wide ? ' with-tabs' : '') + (docked ? ' with-dock' : '')}>{screen}</main>
      <RestTimer docked={!wide} aboveTabs={showTabs && !wide} />
    </div>
  );
}
