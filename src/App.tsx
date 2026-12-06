import { useEffect, useState } from 'react';
import { useData, useSelectedCycle } from './data';
import Cycles from './screens/Cycles';
import Account from './screens/Account';
import { syncConfigured, useSync } from './sync';
import { nav, useRoute } from './router';
import { Icon, ICONS } from './components/ui';
import RestTimer from './components/RestTimer';
import Home from './screens/Home';
import Library from './screens/Library';
import Editor from './screens/Editor';
import Live from './screens/Live';
import Detail from './screens/Detail';
import Progress, { parseScope } from './screens/Progress';
import Measure from './screens/Measure';
import Export from './screens/Export';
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
  if (!data) return <div className="loading">Ładowanie…</div>;

  const [r0, r1, r2] = route;
  const live = data.workouts.find((w) => !w.endedAt);
  let screen;
  switch (r0) {
    case 'library': screen = <Library data={data} />; break;
    case 'editor': screen = <Editor key={route.join('/')} data={data} planId={r1 && r1 !== 'new' ? Number(r1) : null} cycleId={r1 === 'new' ? Number(r2) || cycle?.id : undefined} />; break;
    case 'cycles': screen = <Cycles key={route.join('/')} data={data} creating={r1 === 'new'} editId={r1 === 'edit' ? Number(r2) : undefined} />; break;
    case 'live': screen = <Live data={data} workoutId={Number(r1)} wide={wide} />; break;
    case 'exercise': screen = <Detail key={r1 + '/' + (r2 ?? '')} data={data} exerciseId={Number(r1)} fromItem={Number(r2) || undefined} />; break;
    case 'progress': screen = <Progress key={route.join('/')} data={data} scope={parseScope(route.slice(1))} />; break;
    case 'body': screen = <Progress data={data} scope={{ kind: 'all' }} seg="body" />; break;
    case 'measure': screen = <Measure data={data} />; break;
    case 'export': screen = <Export data={data} />; break;
    case 'import': screen = <Import data={data} />; break;
    case 'account': screen = <Account data={data} />; break;
    case 'workout': screen = r2 === 'edit' ? <WorkoutEdit key={r1} data={data} workoutId={Number(r1)} /> : <WorkoutView data={data} workoutId={Number(r1)} />; break;
    case 'past': screen = <PastWorkout data={data} cycleId={Number(r1) || cycle?.id} />; break;
    default: screen = <Home data={data} />;
  }
  const tab = r0 === 'cycles' ? 'home' : r0 === 'library' || r0 === 'exercise' ? 'lib' : r0 === 'progress' || r0 === 'export' || r0 === 'import' || r0 === 'measure' || r0 === 'body' ? 'stats' : r0 === 'live' ? 'live' : r0 === 'account' ? 'account' : 'home';
  const items: [string, string, string, string][] = [
    ['home', 'Treningi', ICONS.home, ''],
    ...(live ? [['live', 'W toku', ICONS.live, 'live/' + live.id] as [string, string, string, string]] : []),
    ['lib', 'Ćwiczenia', ICONS.lib, 'library'],
    ['stats', 'Postępy', ICONS.stats, 'progress'],
    ['account', !syncConfigured ? 'Ustawienia' : sync.session ? 'Konto' : 'Zaloguj', ICONS.user, 'account']
  ];
  const syncDot = sync.error ? 'err' : sync.session ? (sync.busy ? 'busy' : 'ok') : 'off';
  const showTabs = wide || ['', 'library', 'progress', 'account', undefined].includes(r0);

  return (
    <div className={'app' + (wide ? ' wide' : '')}>
      {showTabs && (
        <nav className="nav" aria-label="Nawigacja">
          {wide && <span className="brand">Dziennik siłowni</span>}
          {items.map(([k, l, ic, path]) => (
            <button key={k} className={'nav-item' + (tab === k ? ' on' : '')} aria-current={tab === k ? 'page' : undefined} onClick={() => nav(path)}>
              <span className="nav-ic"><Icon d={ic} />{k === 'account' && syncConfigured && <span className={'sync-dot ' + syncDot} aria-hidden="true" />}</span><span>{l}</span>
            </button>
          ))}
          {wide && (
            <div className="nav-plans">
              <button className="nav-cycle" onClick={() => nav('cycles')}>
                <span className="kicker muted">CYKL</span>
                <span className="strong">{cycle ? cycle.name : 'Wybierz cykl'}</span>
              </button>
              {cycle && data.plans.filter((p) => p.cycleId === cycle.id && !p.archived).map((p) => (
                <button key={p.id} className={'nav-plan' + (r0 === 'editor' && Number(r1) === p.id ? ' on' : '')} onClick={() => nav('editor/' + p.id)}>{p.name}</button>
              ))}
              {cycle && <button className="nav-plan dashed" onClick={() => nav('editor/new/' + cycle.id)}>+ Dodaj trening</button>}
            </div>
          )}
        </nav>
      )}
      <main className={'main' + (showTabs && !wide ? ' with-tabs' : '')}>{screen}</main>
      <RestTimer />
    </div>
  );
}
