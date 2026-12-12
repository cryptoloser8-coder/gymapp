import type { AllData } from '../data';
import { db } from '../db';
import { duration, effortsFor, fmtDay, fmtSec, newRecordsIn, fmtW, isBw, num, resultTxt } from '../logic';
import { nav } from '../router';
import { Icon, ICONS, TopBar } from '../components/ui';

/** Podsumowanie zakończonego treningu. */
export default function WorkoutView({ data, workoutId }: { data: AllData; workoutId: number }) {
  const w = data.wMap.get(workoutId);
  if (!w) return <div className="page"><TopBar title="Nie znaleziono treningu" backTo="" /></div>;
  const sets = data.sets.filter((s) => s.workoutId === w.id).sort((a, b) => a.idx - b.idx);
  const byEx = new Map<number, typeof sets>();
  sets.forEach((s) => { if (!byEx.has(s.planItemId)) byEx.set(s.planItemId, []); byEx.get(s.planItemId)!.push(s); });
  const vol = sets.filter((s) => s.done).reduce((a, s) => a + (s.unit === 'time' ? 0 : s.weight * s.reps), 0);
  const del = async () => {
    if (!window.confirm('Usunąć ten trening z historii?')) return;
    await db.transaction('rw', db.workouts, db.sets, async () => {
      await db.sets.where('workoutId').equals(w.id).delete();
      await db.workouts.delete(w.id);
    });
    nav('');
  };
  return (
    <div className="page page-wide">
      <TopBar title={w.name} sub={fmtDay(w.startedAt) + ' · ' + duration(w.startedAt, w.endedAt) + ' min'} backTo=""
        right={<span className="row gap-s">
          <button className="icon-btn" aria-label="Edytuj trening" onClick={() => nav('workout/' + w.id + '/edit')}><Icon d={ICONS.edit} /></button>
          <button className="icon-btn" aria-label="Usuń trening" onClick={del}><Icon d={ICONS.trash} /></button>
        </span>} />
      <div className="stat-grid wide4">
        <div className="stat"><span className="muted small">Serie</span><span className="strong">{sets.filter((s) => s.done).length}/{sets.length}</span></div>
        <div className="stat"><span className="muted small">Objętość</span><span className="strong">{num(Math.round(vol))} kg</span></div>
        <div className="stat"><span className="muted small">Czas</span><span className="strong">{duration(w.startedAt, w.endedAt)} min</span></div>
        <div className="stat"><span className="muted small">Ćwiczenia</span><span className="strong">{byEx.size}</span></div>
      </div>
      {w.note && <div className="card pad"><span className="muted small">Notatka do treningu</span><p className="note" style={{ color: 'var(--text)' }}>{w.note}</p></div>}
      <div className="list card grid-list">
        {[...byEx.values()].map((arr) => {
          const e = data.exMap.get(arr[0].exerciseId);
          return (
            <button key={arr[0].planItemId} className="list-row" onClick={() => nav('exercise/' + arr[0].exerciseId + '/' + arr[0].planItemId)}>
              <span className="col grow">
                <span className="strong">{e?.name}{newRecordsIn(w.id, arr[0].exerciseId, effortsFor(arr[0].exerciseId, data.sets, data.wMap, data.prs)) && <span className="pr-badge">REKORD</span>}</span>
                {w.warmDone?.[arr[0].planItemId] && <span className="muted small">Rozgrzewka ✓</span>}
                {w.exResults?.[arr[0].planItemId] && <span className={'small ' + (w.exResults[arr[0].planItemId].full === false ? 'warn' : '')}>{resultTxt(w.exResults[arr[0].planItemId])}</span>}
                <span className="muted small">{arr.map((s) => (s.done ? '' : '✗ ') + (s.unit === 'time' ? (s.weight ? '+' + num(s.weight) + ' kg ' : '') + fmtSec(s.reps) : (isBw(e) && !s.weight ? 'MC' : fmtW(s.weight, isBw(e)).replace(' kg', '')) + '×' + s.reps)).join(' · ')}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
