import { useEffect, useState } from 'react';
import { deletePlan, savePlan, type DraftItem } from '../actions';
import type { AllData } from '../data';
import type { Exercise, Freq } from '../db';
import { FREQ_OPTIONS, FREQ_TXT, STEPS, fmtD, fmtW, isBw, num, parseNum, ruleTxt, todayStr } from '../logic';
import { back, nav } from '../router';
import { defaultRest } from '../timer';
import { Chip, Icon, ICONS, Stepper, TopBar } from '../components/ui';
import { ExerciseList } from './Library';

type Mode = { m: 'list' } | { m: 'pick' } | { m: 'item'; idx: number | null; draft: ItemForm };
interface ItemForm { exerciseId: number; sets: number; reps: number; weight: string; step: number; freq: Freq; restSec: number; }

export default function Editor({ data, planId }: { data: AllData; planId: number | null }) {
  const plan = planId != null ? data.plans.find((p) => p.id === planId) : undefined;
  const [name, setName] = useState(plan?.name ?? 'Nowy trening');
  const [items, setItems] = useState<DraftItem[]>(() => data.planItems.filter((i) => i.planId === planId).map((i) => ({ ...i })));
  const [mode, setMode] = useState<Mode>({ m: 'list' });
  const [newCycle, setNewCycle] = useState(planId == null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { window.scrollTo(0, 0); }, [mode.m]);

  if (planId != null && !plan) return <div className="page"><TopBar title="Nie znaleziono planu" backTo="" /></div>;

  if (mode.m === 'pick') {
    return <ExerciseList data={data} title="Dodaj do planu" inPlan={new Set(items.map((i) => i.exerciseId))} onBack={() => setMode({ m: 'list' })}
      onPick={(e: Exercise) => setMode({ m: 'item', idx: null, draft: { exerciseId: e.id, sets: 3, reps: 10, weight: '', step: 2.5, freq: 'week', restSec: defaultRest() } })} />;
  }

  if (mode.m === 'item') {
    return <PlanItemForm data={data} ctx={name} form={mode.draft} isNew={mode.idx === null}
      onBack={() => setMode({ m: mode.idx === null ? 'pick' : 'list' })}
      onSave={(f) => {
        const prev = mode.idx === null ? null : items[mode.idx];
        const it: DraftItem = { id: prev?.id, exerciseId: f.exerciseId, sets: f.sets, reps: f.reps, baseWeight: parseNum(f.weight) || 0, step: f.step, freq: f.freq, restSec: f.restSec, startDate: prev?.startDate ?? todayStr() };
        const n = items.slice();
        if (mode.idx === null) n.push(it); else n[mode.idx] = it;
        setItems(n); setMode({ m: 'list' });
      }} />;
  }

  const move = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= items.length) return;
    const n = items.slice(); [n[i], n[j]] = [n[j], n[i]]; setItems(n);
  };
  const save = async () => {
    setBusy(true);
    const id = await savePlan(planId, name.trim() || 'Trening', items, newCycle);
    setBusy(false);
    if (planId == null) nav(''); else back('');
    return id;
  };

  return (
    <div className="page">
      <TopBar title={planId == null ? 'Nowy trening' : 'Edytuj trening'} backTo="" right={planId != null ? (
        <button className="icon-btn" aria-label="Usuń plan" onClick={async () => { if (confirmDelete()) { await deletePlan(planId); nav(''); } }}><Icon d={ICONS.trash} /></button>
      ) : undefined} />
      <label className="field">
        <span className="label">Nazwa treningu</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="section-head"><h2 className="h-sec">Ćwiczenia w planie</h2><span className="muted small">{items.length}</span></div>
      <div className="list card">
        {items.map((c, i) => {
          const e = data.exMap.get(c.exerciseId);
          return (
            <div className="list-row" key={i}>
              <span className="num-badge">{i + 1}</span>
              <button className="col grow plain" onClick={() => setMode({ m: 'item', idx: i, draft: { exerciseId: c.exerciseId, sets: c.sets, reps: c.reps, weight: num(c.baseWeight), step: c.step, freq: c.freq, restSec: c.restSec } })}>
                <span className="strong">{e?.name}</span>
                <span className="muted small">{c.sets} × {c.reps} · start {fmtW(c.baseWeight, isBw(e))} · przerwa {c.restSec} s</span>
                <span className="accent small">Progresja: {ruleTxt(c)}</span>
              </button>
              <div className="reorder">
                <button className="icon-btn sm" aria-label="W górę" onClick={() => move(i, -1)}><Icon d={ICONS.up} size={16} /></button>
                <button className="icon-btn sm" aria-label="W dół" onClick={() => move(i, 1)}><Icon d={ICONS.down} size={16} /></button>
              </div>
              <button className="icon-btn sm" aria-label={'Usuń ' + e?.name} onClick={() => setItems(items.filter((_, j) => j !== i))}><Icon d={ICONS.trash} size={16} /></button>
            </div>
          );
        })}
        {!items.length && <div className="empty">Plan jest pusty. Dodaj ćwiczenia z biblioteki.</div>}
      </div>
      <p className="note">Dotknij ćwiczenia, aby zmienić serie, ciężar startowy, progresję lub przerwę w tym planie.</p>
      <button className="btn dashed block" onClick={() => setMode({ m: 'pick' })}>+ Dodaj ćwiczenie z biblioteki</button>

      <label className="check">
        <input type="checkbox" checked={newCycle} onChange={(e) => setNewCycle(e.target.checked)} />
        <span><b>Zacznij nowy cykl od dziś</b><br /><span className="muted small">Postęp tego planu liczy się wtedy osobno, od zera. Postęp całościowy zostaje.</span></span>
      </label>

      <div className="sticky-foot"><button className="btn primary block" disabled={busy} onClick={save}>Zapisz szablon</button></div>
    </div>
  );
}

function confirmDelete() {
  return window.confirm('Usunąć ten plan? Jeśli ma historię treningów, zostanie zarchiwizowany, a postępy zostaną.');
}

function PlanItemForm({ data, ctx, form, isNew, onBack, onSave }: {
  data: AllData; ctx: string; form: ItemForm; isNew: boolean; onBack: () => void; onSave: (f: ItemForm) => void;
}) {
  const [f, setF] = useState(form);
  const e = data.exMap.get(f.exerciseId);
  const set = (p: Partial<ItemForm>) => setF({ ...f, ...p });
  const w = parseNum(f.weight) || 0;
  return (
    <div className="page">
      <TopBar title="Ustawienia w planie" sub={ctx} onBack={onBack} />
      <div className="card pad col">
        <span className="strong big">{e?.name}</span>
        <span className="muted small">{e?.muscle} · {e?.equipment}</span>
      </div>
      <div className="two">
        <Stepper label="Serie" value={f.sets} onChange={(v) => set({ sets: v })} />
        <Stepper label="Powtórzenia" value={f.reps} onChange={(v) => set({ reps: v })} />
      </div>
      <label className="field">
        <span className="label">{isBw(e) ? 'Dodatkowy ciężar startowy (kg)' : 'Ciężar startowy (kg)'}</span>
        <input className="input" inputMode="decimal" value={f.weight} placeholder="0" onChange={(ev) => set({ weight: ev.target.value })} />
      </label>
      <div className="field">
        <span className="label">Progresja: o ile podnosić ciężar</span>
        <div className="chips wrap">{STEPS.map((v) => <Chip key={v} active={v === f.step} onClick={() => set({ step: v })}>{v ? '+' + num(v) + ' kg' : 'Bez progresji'}</Chip>)}</div>
      </div>
      {f.step > 0 && (
        <div className="field">
          <span className="label">Kiedy podnosić</span>
          <div className="chips wrap">{FREQ_OPTIONS.map(([k, l]) => <Chip key={k} active={k === f.freq} onClick={() => set({ freq: k })}>{l}</Chip>)}</div>
        </div>
      )}
      <div className="field">
        <span className="label">Przerwa między seriami</span>
        <div className="chips wrap">{[60, 90, 120, 150, 180, 240].map((v) => <Chip key={v} active={v === f.restSec} onClick={() => set({ restSec: v })}>{v < 120 ? v + ' s' : num(v / 60) + ' min'}</Chip>)}</div>
      </div>
      <div className="card pad col">
        <span className="kicker muted">PODGLĄD PLANU</span>
        <span className="strong">{f.sets} × {f.reps} @ {fmtW(w, isBw(e))}, potem {f.step ? '+' + num(f.step) + ' kg ' + FREQ_TXT[f.freq] : 'stały ciężar'}</span>
        <span className="muted small">Start: {isNew ? 'dziś, ' + fmtD(new Date(), true) : 'bez zmian, zachowujesz historię'}</span>
      </div>
      <div className="sticky-foot"><button className="btn primary block" onClick={() => onSave(f)}>{isNew ? 'Dodaj do treningu' : 'Zapisz zmiany'}</button></div>
    </div>
  );
}

