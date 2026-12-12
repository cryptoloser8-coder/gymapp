import { useState } from 'react';
import type { AllData } from '../data';
import { db, type Measurement } from '../db';
import { activeCycle, fmtD, measureKeys, num, parseNum, todayStr, weightGoalStatus } from '../logic';
import { back } from '../router';
import { Icon, ICONS, TopBar } from '../components/ui';
import { tone } from '../components/Body';

const signed = (d: number) => (d > 0 ? '+' : d < 0 ? '−' : '') + num(Math.abs(Math.round(d * 100) / 100));

/** Pomiar ciała: waga na górze (z przyciskami ±0,1), niżej obwody. Wpisujesz tylko to, co mierzysz; ten sam ekran poprawia stary pomiar. */
export default function Measure({ data, editId }: { data: AllData; editId?: number }) {
  const editing = editId != null ? data.measurements.find((m) => m.id === editId) : undefined;
  const [vals, setVals] = useState<Record<string, string>>(() => (editing ? Object.fromEntries(Object.entries(editing.values).map(([k, v]) => [k, num(v)])) : {}));
  const [extra, setExtra] = useState<[string, string, string][]>([]);
  const [newKey, setNewKey] = useState('');
  const [date, setDate] = useState(editing?.date ?? todayStr());
  const [note, setNote] = useState(editing?.note ?? '');
  if (editId != null && !editing) return <div className="page"><TopBar title="Nie znaleziono pomiaru" backTo="body" /></div>;

  const keys = measureKeys(data.measurements).concat(extra);
  // poprzednia wartość: ostatni pomiar sprzed wybranego dnia
  const prev = (k: string) => {
    for (let i = data.measurements.length - 1; i >= 0; i--) {
      const m = data.measurements[i];
      if (m.id !== editing?.id && m.date < date && m.values[k] != null) return { v: m.values[k], date: m.date };
    }
    return null;
  };
  const cycle = activeCycle(data.cycles);
  const ws = cycle ? weightGoalStatus(cycle, data.measurements) : undefined;
  const dir = ws?.dir ?? 'cut';
  const set = (k: string, v: string) => setVals({ ...vals, [k]: v });
  const valOf = (k: string) => parseNum(vals[k] ?? '');
  const filledKeys = keys.filter(([k]) => Number.isFinite(valOf(k)));

  const save = async () => {
    const values: Record<string, number> = {};
    filledKeys.forEach(([k]) => { values[k] = valOf(k); });
    const n = note.trim();
    if (editing) {
      if (!Object.keys(values).length && !n) return;
      const clash = await db.measurements.where('date').equals(date).first();
      if (clash && clash.id !== editing.id) { window.alert('W dniu ' + fmtD(date, true) + ' jest już inny pomiar. Popraw tamten albo wybierz inną datę.'); return; }
      await db.measurements.update(editing.id, { date, values, note: n || undefined });
    } else {
      if (!Object.keys(values).length && !n) return;
      const existing = await db.measurements.where('date').equals(date).first();
      if (existing) await db.measurements.update(existing.id, { values: { ...existing.values, ...values }, ...(n ? { note: existing.note && existing.note !== n ? existing.note + ' | ' + n : n } : {}) });
      else if (Object.keys(values).length) await db.measurements.add({ date, values, ...(n ? { note: n } : {}) } as Measurement);
      else return;
    }
    back('body');
  };
  const del = async () => {
    if (!editing || !window.confirm('Usunąć pomiar z ' + fmtD(editing.date, true) + '?')) return;
    await db.measurements.delete(editing.id);
    back('body');
  };

  const wPrev = prev('waga');
  const w = valOf('waga');
  const hasW = Number.isFinite(w);
  const bump = (d: number) => {
    const base = hasW ? w : wPrev?.v;
    if (base == null) return;
    set('waga', num(Math.max(0, Math.round((base + d) * 10) / 10)));
  };
  const wDiff = hasW && wPrev ? w - wPrev.v : null;
  const toGoal = hasW && ws?.target != null ? Math.abs(w - ws.target) : null;
  const others = keys.filter(([k]) => k !== 'waga');
  const lastGirth = others.map(([k]) => prev(k)?.date ?? '').sort().pop();
  const saveTxt = filledKeys.length ? filledKeys.slice(0, 3).map(([, l]) => l.split(' (')[0].toLowerCase()).join(', ') + (filledKeys.length > 3 ? ' i ' + (filledKeys.length - 3) + ' więcej' : '') : '';

  return (
    <div className="page page-wide measure">
      <TopBar title={editing ? 'Popraw pomiar' : 'Nowy pomiar'} backTo="body" right={
        <span className="row gap-s">
          <input className="input date-input" type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value || todayStr())} aria-label="Data pomiaru" />
          {editing && <button className="icon-btn" aria-label="Usuń pomiar" onClick={del}><Icon d={ICONS.trash} /></button>}
        </span>
      } />

      <div className="card pad col gap weight-entry">
        <div className="row between baseline gap-s">
          <label className="strong" htmlFor="m-waga">Waga</label>
          <span className="muted small">{wPrev ? 'ostatnio ' + num(wPrev.v) + ' kg · ' + fmtD(wPrev.date) : 'pierwszy pomiar wagi'}</span>
        </div>
        <div className="row between gap">
          <button className="step-btn" aria-label="Odejmij 0,1 kg" disabled={!hasW && !wPrev} onClick={() => bump(-0.1)}>−0,1</button>
          <span className="row baseline gap-s weight-big">
            <input id="m-waga" inputMode="decimal" value={vals.waga ?? ''} placeholder={wPrev ? num(wPrev.v) : '0,0'} onChange={(e) => set('waga', e.target.value)} />
            <span className="muted">kg</span>
          </span>
          <button className="step-btn" aria-label="Dodaj 0,1 kg" disabled={!hasW && !wPrev} onClick={() => bump(0.1)}>+0,1</button>
        </div>
        <div className="row between small gap-s">
          {wDiff != null ? <span className={'strong tone-' + tone('waga', wDiff, dir)}>{Math.abs(wDiff) < 1e-9 ? '= bez zmian' : (wDiff > 0 ? '▲ ' : '▼ ') + signed(wDiff) + ' kg od ostatniego'}</span>
            : <span className="muted">{wPrev ? 'Dotknij −0,1 lub +0,1, żeby zacząć od ostatniej wagi.' : 'Wpisz wagę.'}</span>}
          {toGoal != null && <span className="muted nowrap">{toGoal < 0.05 ? 'cel osiągnięty' : 'do celu ' + num(Math.round(toGoal * 10) / 10) + ' kg'}</span>}
        </div>
      </div>

      <div className="list card">
        <div className="row between baseline gap-s girth-head"><span className="strong">Obwody i BF</span><span className="muted small">{lastGirth ? 'ostatnio ' + fmtD(lastGirth) : 'wpisz tylko to, co mierzysz'}</span></div>
        {others.map(([k, l, u]) => {
          const p = prev(k);
          const v = valOf(k);
          const d = Number.isFinite(v) && p ? v - p.v : null;
          return (
            <label className="girth-row" key={k}>
              <span className="col grow">
                <span className="strong">{l}</span>
                {d != null ? <span className={'small strong tone-' + tone(k, d, dir)}>{Math.abs(d) < 1e-9 ? '= bez zmian' : (d > 0 ? '▲ ' : '▼ ') + signed(d) + ' od ' + num(p!.v)}</span>
                  : <span className="muted small">{p ? 'ostatnio ' + num(p.v) + ' · ' + fmtD(p.date) : 'jeszcze nie mierzone'}</span>}
              </span>
              <input className={'input girth-input' + (Number.isFinite(v) ? ' on' : '')} inputMode="decimal" placeholder={p ? num(p.v) : '—'} value={vals[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
              <span className="muted girth-unit">{u}</span>
            </label>
          );
        })}
      </div>

      <div className="row gap">
        <input className="input grow" placeholder="Własny pomiar (np. przedramię)" value={newKey} onChange={(e) => setNewKey(e.target.value)} aria-label="Nazwa własnego pomiaru" />
        <button className="btn ghost" disabled={!newKey.trim()} onClick={() => {
          const k = newKey.trim().toLowerCase();
          if (!keys.some(([x]) => x === k)) setExtra([...extra, [k, newKey.trim(), 'cm']]);
          setNewKey('');
        }}>+ Dodaj</button>
      </div>
      <label className="field"><span className="label">Notatka (opcjonalnie)</span><input className="input" value={note} placeholder="np. rano na czczo, po dniu ładowania" onChange={(e) => setNote(e.target.value)} /></label>
      <div className="sticky-foot col gap-s">
        <button className="btn primary block" disabled={!filledKeys.length && !(editing && note.trim())} onClick={save}>{editing ? 'Zapisz zmiany' : saveTxt ? 'Zapisz pomiar: ' + saveTxt : 'Zapisz pomiar'}</button>
        <span className="muted small center">Puste pola nie są zapisywane.</span>
      </div>
    </div>
  );
}
