import SyncCard from '../components/SyncCard';

/** Konto: logowanie linkiem z maila i stan synchronizacji. */
export default function Account() {
  return (
    <div className="page">
      <header className="page-head"><h1 className="h-title">Konto</h1></header>
      <SyncCard />
    </div>
  );
}
