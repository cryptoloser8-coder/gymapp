import type { AllData } from '../data';
import { db } from '../db';
import { duration, fmtDay, fmtW, isBw, num } from '../logic';
import { nav } from '../router';
import { Icon, ICONS, TopBar } from '../components/ui';

/** Podsumowanie zakończonego treningu. */
export default function WorkoutView({ data, workoutId }: { data: AllData; workoutId: number }) {
  const w = data.wMap.get(workoutId);
  if (!w) return <div className="page"><TopBar title="Nie znaleziono treningu" backTo="" /></div>;
  const sets = data.sets.filter((s) => s.workoutId === w.id).sort((a, b) => a.idx - b.idx);
  const byEx = new Map<number, typeof sets>();
  sets.forEach((s) => { if (!byEx.has(s.planItemId)) byEx.set(s.planItemId, []); byEx.get(s.planItemId)!.push(s); });
  const vol = sets.filter((s) => s.done).reduce((a, s) => a + s.weight * s.reps, 0);
  const del = async () => {
    if (!window.confirm('Usunąć ten trening z historii?')) return;
    await db.transaction('rw', db.workouts, db.sets, async () => {
      await db.sets.where('workoutId').equals(w.id).delete();
      await db.workouts.delete(w.id);
    });
    nav('');
  };
  return (
    <div className="page">
      <TopBar title={w.name} sub={fmtDay(w.startedAt) + ' · ' + duration(w.startedAt, w.endedAt) + ' min'} backTo=""
        right={<button className="icon-btn" aria-label="Usuń trening" onClick={del}><Icon d={ICONS.trash} /></button>} />
      <div className="stat-grid">
        <div className="stat"><span className="muted small">Serie</span><span className="strong">{sets.filter((s) => s.done).length}/{sets.length}</span></div>
        <div className="stat"><span className="muted small">Objętość</span><span className="strong">{num(Math.round(vol))} kg</span></div>
      </div>
      <div className="list card">
        {[...byEx.values()].map((arr) => {
          const e = data.exMap.get(arr[0].exerciseId);
          return (
            <button key={arr[0].planItemId} className="list-row" onClick={() => nav('exercise/' + arr[0].exerciseId)}>
              <span className="col grow">
                <span className="strong">{e?.name}</span>
                <span className="muted small">{arr.map((s) => (s.done ? '' : '✗ ') + (isBw(e) && !s.weight ? 'MC' : fmtW(s.weight, isBw(e)).replace(' kg', '')) + '×' + s.reps).join(' · ')}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
