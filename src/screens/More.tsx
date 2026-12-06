import type { AllData } from '../data';
import { fmtD, pluralWorkouts } from '../logic';
import { nav } from '../router';
import { syncConfigured, useSync } from '../sync';
import { Icon, ICONS } from '../components/ui';

/** Zakładka „Więcej”: wszystko, czego nie używasz co trening (konto, ustawienia, dane). */
export default function More({ data }: { data: AllData }) {
  const sync = useSync();
  const lastMeas = data.measurements[data.measurements.length - 1];
  const rows: [string, string, string][] = [
    ['account', syncConfigured ? 'Konto i synchronizacja' : 'Ustawienia', syncConfigured ? (sync.error ? 'Błąd synchronizacji, dotknij' : sync.session ? 'Zalogowano · dane na wszystkich urządzeniach' : 'Zaloguj się, żeby mieć dane na wszystkich urządzeniach') + ' · przerwa, dźwięk stopera' : 'Domyślna przerwa, dźwięk stopera'],
    ['measure', 'Nowy pomiar ciała', lastMeas ? 'Ostatni: ' + fmtD(lastMeas.date, true) : 'Waga, obwody, BF'],
    ['library', 'Biblioteka ćwiczeń', data.exercises.length + ' ćwiczeń · partie, sprzęt, scalanie'],
    ['cycles', 'Cykle treningowe', data.cycles.length ? data.cycles.length + ' · ' + pluralWorkouts(data.workouts.filter((w) => w.endedAt).length) + ' w historii' : 'Utwórz pierwszy cykl'],
    ['export', 'Eksport i tekst dla AI', 'Podsumowanie dla AI, kopia JSON, pliki CSV'],
    ['import', 'Import i usuwanie danych', 'Stare pomiary i progresja z CSV, cofanie importów']
  ];
  return (
    <div className="page">
      <header className="page-head"><h1 className="h-title">Więcej</h1></header>
      <div className="list card">
        {rows.map(([path, title, sub]) => (
          <button key={path} className="list-row" onClick={() => nav(path)}>
            <span className="col grow"><span className="strong">{title}</span><span className="muted small">{sub}</span></span>
            <span className="muted"><Icon d={ICONS.chevron} size={18} /></span>
          </button>
        ))}
      </div>
    </div>
  );
}
