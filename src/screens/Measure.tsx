import { useState } from 'react';
import type { AllData } from '../data';
import { db, type Measurement } from '../db';
import { fmtLongY, measureKeys, num, parseNum, todayStr } from '../logic';
import { back } from '../router';
import { TopBar } from '../components/ui';

/** Szybki pomiar ciała: wpisujesz tylko to, co mierzysz dziś. */
export default function Measure({ data }: { data: AllData }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState<[string, string, string][]>([]);
  const [newKey, setNewKey] = useState('');
  const [date, setDate] = useState(todayStr());
  const keys = measureKeys(data.measurements).concat(extra);
  const last = (k: string) => { for (let i = data.measurements.length - 1; i >= 0; i--) { const v = data.measurements[i].values[k]; if (v != null) return v; } return null; };
  const save = async () => {
    const values: Record<string, number> = {};
    Object.entries(vals).forEach(([k, v]) => { const n = parseNum(v); if (Number.isFinite(n)) values[k] = n; });
    if (!Object.keys(values).length) return;
    const existing = await db.measurements.where('date').equals(date).first();
    if (existing) await db.measurements.update(existing.id, { values: { ...existing.values, ...values } });
    else await db.measurements.add({ date, values } as Measurement);
    back('progress');
  };
  const filled = Object.values(vals).some((v) => Number.isFinite(parseNum(v)));
  return (
    <div className="page">
      <TopBar title="Pomiar ciała" sub={date === todayStr() ? 'Dziś, ' + fmtLongY() : undefined} backTo="progress" />
      <p className="note">Wpisz tylko to, co mierzysz dziś. Szare liczby to ostatni pomiar.</p>
      <label className="field"><span className="label">Data</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <div className="two">
        {keys.map(([k, l, u]) => (
          <label className="field" key={k}>
            <span className="label">{l}</span>
            <span className="input-unit">
              <input className="input" inputMode="decimal" placeholder={last(k) != null ? num(last(k)!) : ''} value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
              <span className="muted">{u}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="row gap">
        <input className="input grow" placeholder="Własny pomiar (np. przedramię)" value={newKey} onChange={(e) => setNewKey(e.target.value)} aria-label="Nazwa własnego pomiaru" />
        <button className="btn ghost" disabled={!newKey.trim()} onClick={() => {
          const k = newKey.trim().toLowerCase();
          if (!keys.some(([x]) => x === k)) setExtra([...extra, [k, newKey.trim(), 'cm']]);
          setNewKey('');
        }}>+ Dodaj</button>
      </div>
      <div className="sticky-foot"><button className="btn primary block" disabled={!filled} onClick={save}>Zapisz pomiar</button></div>
    </div>
  );
}
