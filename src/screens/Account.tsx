import SyncCard from '../components/SyncCard';
import { Chip } from '../components/ui';
import { saveSettings, type AllData } from '../data';
import type { WeightGoal } from '../db';
import { fmtSec } from '../logic';
import { beep } from '../timer';
import { syncConfigured } from '../sync';

const GOALS: [WeightGoal, string, string][] = [
  ['cut', 'Redukcja', 'spadek wagi na zielono'],
  ['bulk', 'Masa', 'wzrost wagi na zielono'],
  ['keep', 'Utrzymanie', 'zmiany wagi bez koloru']
];

/** Konto (logowanie, synchronizacja) i ustawienia apki. */
export default function Account({ data }: { data: AllData }) {
  const s = data.settings;
  const rest = s.restSec ?? 90;
  const goal = s.weightGoal ?? 'cut';
  return (
    <div className="page">
      <header className="page-head"><h1 className="h-title">{syncConfigured ? 'Konto i ustawienia' : 'Ustawienia'}</h1></header>
      <SyncCard />
      <section className="card pad col gap">
        <span className="strong">Ustawienia</span>
        <div className="field">
          <span className="label">Domyślna przerwa dla nowych ćwiczeń</span>
          <div className="chips wrap">{[60, 90, 120, 180].map((v) => <Chip key={v} active={rest === v} onClick={() => saveSettings({ restSec: v })}>{fmtSec(v)}</Chip>)}</div>
          <span className="note">Przerwę każdego ćwiczenia zmienisz w planie treningu.</span>
        </div>
        <div className="field">
          <span className="label">Cel wagi</span>
          <div className="chips wrap">{GOALS.map(([k, l]) => <Chip key={k} active={goal === k} onClick={() => saveSettings({ weightGoal: k })}>{l}</Chip>)}</div>
          <span className="note">Kolory w Postępach → Ciało: {GOALS.find((g) => g[0] === goal)![2]}. Talia, biodra i BF: spadek zawsze na zielono.</span>
        </div>
        <div className="field">
          <span className="label">Dźwięk stopera</span>
          <div className="row gap"><button className="btn sm" onClick={() => beep()}>Odtwórz sygnał</button></div>
          <span className="note">Przy zablokowanym telefonie przeglądarka usypia apkę, więc sygnał zabrzmi dopiero po jej odblokowaniu.</span>
        </div>
        <span className="muted small">Ustawienia synchronizują się między Twoimi urządzeniami (po zalogowaniu).</span>
      </section>
    </div>
  );
}
