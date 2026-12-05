import { useEffect, useState } from 'react';
import { useData } from './data';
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
  if (!data) return <div className="loading">Ładowanie…</div>;

  const [r0, r1, r2] = route;
  const live = data.workouts.find((w) => !w.endedAt);
  let screen;
  switch (r0) {
    case 'library': screen = <Library data={data} />; break;
    case 'editor': screen = <Editor key={r1} data={data} planId={r1 && r1 !== 'new' ? Number(r1) : null} />; break;
    case 'live': screen = <Live data={data} workoutId={Number(r1)} wide={wide} />; break;
    case 'exercise': screen = <Detail key={r1} data={data} exerciseId={Number(r1)} />; break;
    case 'progress': screen = <Progress key={route.join('/')} data={data} scope={parseScope(route.slice(1))} />; break;
    case 'body': screen = <Progress data={data} scope={{ kind: 'all' }} seg="body" />; break;
    case 'measure': screen = <Measure data={data} />; break;
    case 'export': screen = <Export data={data} />; break;
    case 'workout': screen = <WorkoutView data={data} workoutId={Number(r1)} />; break;
    default: screen = <Home data={data} />;
  }
  void r2;
  const tab = r0 === 'library' || r0 === 'exercise' ? 'lib' : r0 === 'progress' || r0 === 'export' || r0 === 'measure' || r0 === 'body' ? 'stats' : r0 === 'live' ? 'live' : 'home';
  const items: [string, string, string, string][] = [
    ['home', 'Treningi', ICONS.home, ''],
    ...(live ? [['live', 'W toku', ICONS.live, 'live/' + live.id] as [string, string, string, string]] : []),
    ['lib', 'Ćwiczenia', ICONS.lib, 'library'],
    ['stats', 'Postępy', ICONS.stats, 'progress']
  ];
  const showTabs = wide || ['', 'library', 'progress', undefined].includes(r0);

  return (
    <div className={'app' + (wide ? ' wide' : '')}>
      {showTabs && (
        <nav className="nav" aria-label="Nawigacja">
          {wide && <span className="brand">Dziennik siłowni</span>}
          {items.map(([k, l, ic, path]) => (
            <button key={k} className={'nav-item' + (tab === k ? ' on' : '')} aria-current={tab === k ? 'page' : undefined} onClick={() => nav(path)}>
              <Icon d={ic} /><span>{l}</span>
            </button>
          ))}
          {wide && (
            <div className="nav-plans">
              <span className="kicker muted">SZABLONY</span>
              {data.plans.filter((p) => !p.archived).map((p) => (
                <button key={p.id} className={'nav-plan' + (r0 === 'editor' && Number(r1) === p.id ? ' on' : '')} onClick={() => nav('editor/' + p.id)}>{p.name}</button>
              ))}
              <button className="nav-plan dashed" onClick={() => nav('editor/new')}>+ Nowy trening</button>
            </div>
          )}
        </nav>
      )}
      <main className={'main' + (showTabs && !wide ? ' with-tabs' : '')}>{screen}</main>
      <RestTimer />
    </div>
  );
}
