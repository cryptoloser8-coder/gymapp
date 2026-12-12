import SyncCard from '../components/SyncCard';
import { Chip, NumChoice, TopBar } from '../components/ui';
import { saveSettings, type AllData } from '../data';
import { fmtSec } from '../logic';
import { beep } from '../timer';
import { syncConfigured } from '../sync';


/** Konto (logowanie, synchronizacja) i ustawienia apki. */
export default function Account({ data }: { data: AllData }) {
  const s = data.settings;
  const rest = s.restSec ?? 90;
  return (
    <div className="page">
      <TopBar title={syncConfigured ? 'Konto i ustawienia' : 'Ustawienia'} backTo="more" />
      <SyncCard />
      <section className="card pad col gap">
        <span className="strong">Ustawienia</span>
        <div className="field">
          <span className="label">Domyślna przerwa dla nowych ćwiczeń</span>
          <div className="chips wrap">{[60, 90, 120, 180].map((v) => <Chip key={v} active={rest === v} onClick={() => saveSettings({ restSec: v })}>{fmtSec(v)}</Chip>)}</div>
          <span className="note">Przerwę każdego ćwiczenia zmienisz w planie treningu albo w trakcie treningu („Ciężar, serie i przerwa”).</span>
        </div>
        <NumChoice label="Krok przycisków −/+ przy przerwie" values={[5, 10, 15, 30]} value={s.restStep ?? 15} fmt={(v) => v + ' s'} unit="s"
          onChange={(v) => saveSettings({ restStep: Math.min(300, Math.max(1, Math.round(v))) })} />
        <span className="note">Dotyczy stopera przerwy, przerwy w planie i zmiany przerwy w trakcie treningu.</span>
        <p className="note">Cel wagi i cele siłowe ustawiasz w cyklu (Plan → Edytuj przy cyklu).</p>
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
