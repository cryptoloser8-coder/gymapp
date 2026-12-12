import { useEffect, useRef, useState } from 'react';
import { deletePlan, savePlan, type DraftItem } from '../actions';
import type { AllData } from '../data';
import type { Exercise, Freq, ProgMode, SetUnit } from '../db';
import { exMeta, fmtAmt, fmtSec, fmtStep, ruleShort, FREQ_OPTIONS, modeOptions, STEPS, fmtD, fmtW, isBw, num, parseNum, ruleTxt, sessionsFor, target, todayStr, type Target } from '../logic';
import { back, nav } from '../router';
import { defaultRest } from '../timer';
import { Chip, Icon, ICONS, Menu, NumChoice, RestStepper, Stepper, TopBar } from '../components/ui';
import { ExerciseList } from './Library';

type Mode = { m: 'list' } | { m: 'pick' } | { m: 'item'; idx: number | null; draft: ItemForm };
interface ItemForm { exerciseId: number; sets: number; reps: number; weight: string; step: number; freq: Freq; restSec: number; mode: ProgMode; repStep: number; repsMax: number; note: string; warmup: string; unit: SetUnit; }

export default function Editor({ data, planId, cycleId: cycleIn }: { data: AllData; planId: number | null; cycleId?: number }) {
  const plan = planId != null ? data.plans.find((p) => p.id === planId) : undefined;
  const cycleId = plan?.cycleId ?? cycleIn;
  const cycle = data.cycles.find((c) => c.id === cycleId);
  const [name, setName] = useState(plan?.name ?? 'Trening ' + 'ABCDEFGHIJ'[Math.min(9, data.plans.filter((p) => p.cycleId === cycleId && !p.archived).length)]);
  const [items, setItems] = useState<DraftItem[]>(() => data.planItems.filter((i) => i.planId === planId).map((i) => ({ ...i })));
  const [mode, setMode] = useState<Mode>({ m: 'list' });
  const [busy, setBusy] = useState(false);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const drag = useRef<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  useEffect(() => { window.scrollTo(0, 0); }, [mode.m]);
  // przeciąganie za uchwyt: wiersz zamienia się miejscem z tym, nad którym jest palec.
  // Nasłuch na oknie, bo przenoszony wiersz zmienia miejsce w drzewie i gubi przechwycony wskaźnik.
  const isDragging = dragging != null;
  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: PointerEvent) => {
      const from = drag.current;
      if (from == null) return;
      const to = rows.current.findIndex((el) => { if (!el) return false; const r = el.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
      if (to < 0 || to === from) return;
      setItems((cur) => { const n = cur.slice(); const [x] = n.splice(from, 1); n.splice(to, 0, x); return n; });
      drag.current = to; setDragging(to);
    };
    const end = () => { drag.current = null; setDragging(null); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
  }, [isDragging]);

  if ((planId != null && !plan) || cycleId == null) return <div className="page"><TopBar title="Nie znaleziono treningu" backTo="" /></div>;

  if (mode.m === 'pick') {
    return <ExerciseList data={data} title="Dodaj do planu" inPlan={new Set(items.map((i) => i.exerciseId))} onBack={() => setMode({ m: 'list' })}
      onPick={(e: Exercise) => setMode({ m: 'item', idx: null, draft: e.timed
        ? { exerciseId: e.id, sets: 3, reps: 30, weight: '', step: 0, freq: 'week', restSec: defaultRest(), mode: 'reps', repStep: 5, repsMax: 60, note: '', warmup: '', unit: 'time' }
        : { exerciseId: e.id, sets: 3, reps: 10, weight: '', step: 2.5, freq: 'week', restSec: defaultRest(), mode: 'weight', repStep: 1, repsMax: 12, note: '', warmup: '', unit: 'reps' } })} />;
  }

  if (mode.m === 'item') {
    const prevId = mode.idx === null ? undefined : items[mode.idx]?.id;
    const prevPi = prevId ? data.planItems.find((x) => x.id === prevId) : undefined;
    const hist = prevPi ? sessionsFor(prevPi.id, data.sets, data.wMap) : [];
    const current = prevPi && hist.length ? target(prevPi, hist) : undefined;
    return <PlanItemForm data={data} ctx={name} form={mode.draft} isNew={mode.idx === null} current={current}
      onBack={() => setMode({ m: mode.idx === null ? 'pick' : 'list' })}
      onSave={(f) => {
        const prev = mode.idx === null ? null : items[mode.idx];
        const it: DraftItem = { id: prev?.id, exerciseId: f.exerciseId, sets: f.sets, reps: f.reps, baseWeight: parseNum(f.weight) || 0, step: f.step, freq: f.freq, restSec: f.restSec, startDate: prev?.startDate ?? todayStr(), mode: f.mode, repStep: f.repStep, repsMax: f.mode === 'double' ? Math.max(f.repsMax, f.reps) : undefined, startReps: prev?.unit === f.unit ? prev?.startReps : undefined, note: f.note.trim(), warmup: f.warmup.trim() || undefined, unit: f.unit };
        const n = items.slice();
        if (mode.idx === null) n.push(it); else n[mode.idx] = it;
        setItems(n); setMode({ m: 'list' });
      }} />;
  }

  const move = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= items.length) return;
    const n = items.slice(); [n[i], n[j]] = [n[j], n[i]]; setItems(n);
  };
  const startDrag = (i: number) => { drag.current = i; setDragging(i); };
  const save = async () => {
    setBusy(true);
    const id = await savePlan(planId, cycleId, name.trim() || 'Trening', items);
    setBusy(false);
    if (planId == null) nav('plan'); else back('plan');
    return id;
  };

  return (
    <div className="page">
      <TopBar title={planId == null ? 'Nowy trening' : 'Edytuj trening'} sub={cycle ? 'Cykl: ' + cycle.name : undefined} backTo="plan" right={planId != null ? (
        <button className="icon-btn" aria-label="Usuń trening" onClick={async () => { if (confirmDelete()) { await deletePlan(planId); nav('plan'); } }}><Icon d={ICONS.trash} /></button>
      ) : undefined} />
      <label className="field">
        <span className="label">Nazwa treningu</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="section-head"><h2 className="h-sec">Ćwiczenia w planie</h2><span className="muted small">{items.length}</span></div>
      <div className="list card open">
        {items.map((c, i) => {
          const e = data.exMap.get(c.exerciseId);
          const bw = isBw(e) || c.unit === 'time';
          const edit = () => setMode({ m: 'item', idx: i, draft: { exerciseId: c.exerciseId, sets: c.sets, reps: c.reps, weight: num(c.baseWeight), step: c.step, freq: c.freq, restSec: c.restSec, mode: c.mode ?? 'weight', repStep: c.repStep ?? 1, repsMax: c.repsMax ?? c.reps + 2, note: c.note ?? '', warmup: c.warmup ?? '', unit: c.unit ?? 'reps' } });
          return (
            <div className={'list-row ed-row' + (dragging === i ? ' dragging' : '')} key={c.id ?? 'n' + c.exerciseId} ref={(el) => { rows.current[i] = el; }}>
              <button className="grip" aria-label={'Przeciągnij, aby przenieść: ' + e?.name}
                onPointerDown={(ev) => { ev.preventDefault(); startDrag(i); }}><Icon d={ICONS.grip} w={3} size={20} /></button>
              <button className="col grow plain ed-main" onClick={edit}>
                <span className="strong">{e?.name}</span>
                <span className="tags">
                  <span className="tag">{c.sets} × {fmtAmt(c.reps, c.unit)}</span>
                  {(c.baseWeight > 0 || !bw) && <span className="tag">start {fmtW(c.baseWeight, bw)}</span>}
                  <span className="tag accent">{ruleShort(c)}</span>
                  <span className="tag muted">{fmtSec(c.restSec)}</span>
                </span>
                {c.warmup && <span className="muted small">Rozgrzewka: {c.warmup}</span>}
                {c.note && <span className="muted small">Notatka: {c.note}</span>}
              </button>
              <Menu label={'Więcej: ' + e?.name} vertical small items={[
                { label: 'Edytuj ustawienia', onClick: edit },
                { label: 'Przenieś wyżej', onClick: () => move(i, -1), disabled: i === 0 },
                { label: 'Przenieś niżej', onClick: () => move(i, 1), disabled: i === items.length - 1 },
                { label: 'Usuń z treningu', danger: true, onClick: () => setItems(items.filter((_, k) => k !== i)) }
              ]} />
            </div>
          );
        })}
        {!items.length && <div className="empty">Plan jest pusty. Dodaj ćwiczenia z biblioteki.</div>}
      </div>
      <p className="note">Dotknij ćwiczenia, aby zmienić serie, ciężar startowy, progresję lub przerwę. Kolejność zmienisz, przeciągając za uchwyt po lewej.</p>
      <button className="btn dashed block" onClick={() => setMode({ m: 'pick' })}>+ Dodaj ćwiczenie z biblioteki</button>


      <div className="sticky-foot"><button className="btn primary block" disabled={busy} onClick={save}>Zapisz trening</button></div>
    </div>
  );
}

function confirmDelete() {
  return window.confirm('Usunąć ten trening z cyklu? Jeśli ma historię, zostanie zarchiwizowany, a postępy zostaną.');
}

function PlanItemForm({ data, ctx, form, isNew, current, onBack, onSave }: {
  data: AllData; ctx: string; form: ItemForm; isNew: boolean; current?: Target; onBack: () => void; onSave: (f: ItemForm) => void;
}) {
  const [f, setF] = useState(form);
  const e = data.exMap.get(f.exerciseId);
  const set = (p: Partial<ItemForm>) => setF({ ...f, ...p });
  const w = parseNum(f.weight) || 0;
  const timed = f.unit === 'time';
  const amtStep = timed ? 5 : 1; // krok przycisków −/+
  const what = timed ? 'czas' : 'powtórzenia';
  const switchUnit = (u: SetUnit) => {
    if (u === f.unit) return;
    setF(u === 'time'
      ? { ...f, unit: u, reps: 30, repsMax: 60, repStep: 5, mode: f.mode === 'weight' ? 'reps' : f.mode }
      : { ...f, unit: u, reps: 10, repsMax: 12, repStep: 1 });
  };
  return (
    <div className="page">
      <TopBar title="Ustawienia w planie" sub={ctx} onBack={onBack} />
      <div className="card pad col">
        <span className="strong big">{e?.name}</span>
        <span className="muted small">{exMeta(e)}</span>
      </div>
      <div className="field">
        <span className="label">Seria mierzona</span>
        <div className="chips wrap">
          <Chip active={!timed} onClick={() => switchUnit('reps')}>Powtórzeniami</Chip>
          <Chip active={timed} onClick={() => switchUnit('time')}>Czasem (np. deska)</Chip>
        </div>
      </div>
      <div className="two">
        <Stepper label="Serie" value={f.sets} onChange={(v) => set({ sets: v })} />
        <AmtStepper label={(f.mode === 'double' ? (timed ? 'Czas od' : 'Powtórzenia od') : (timed ? 'Czas serii' : 'Powtórzenia'))} value={f.reps} step={amtStep} timed={timed}
          onChange={(v) => set({ reps: v, repsMax: Math.max(f.repsMax, v) })} />
      </div>
      <label className="field">
        <span className="label">{isBw(e) || timed ? 'Dodatkowy ciężar startowy (kg)' : 'Ciężar startowy (kg)'}</span>
        <input className="input" inputMode="decimal" value={f.weight} placeholder="0" onChange={(ev) => set({ weight: ev.target.value })} />
        {current && <span className="note">Obecny cel: {fmtW(current.weight, isBw(e) || timed)} × {fmtAmt(current.reps, f.unit)}. Liczy się z ostatniego treningu, więc zmiana ciężaru startowego go nie zmieni. Inny ciężar ustawisz na treningu (ołówek przy ciężarze), a progresja pojedzie od niego.</span>}
      </label>
      <div className="field">
        <span className="label">Progresja: co zwiększać</span>
        <div className="chips wrap">{modeOptions(f.unit).map(([k, l]) => <Chip key={k} active={k === f.mode} onClick={() => set({ mode: k, freq: k === 'double' && f.freq === 'week' ? 'allsets' : f.freq, step: k === 'double' && !f.step ? 2.5 : f.step })}>{l}</Chip>)}</div>
        <span className="note">{f.mode === 'weight' ? 'Dokładasz kilogramy, ' + what + ' zostaje stałe.' : f.mode === 'reps' ? (timed ? 'Wydłużasz czas serii przy tym samym ciężarze.' : 'Dokładasz powtórzenia przy tym samym ciężarze (np. podciąganie, pompki).') : 'Podwójna progresja: zwiększasz ' + what + ' aż do górnej granicy, potem dokładasz kg i wracasz do dolnej granicy.'}</span>
      </div>
      {f.mode === 'double' && <AmtStepper label={timed ? 'Czas do (górna granica)' : 'Powtórzenia do (górna granica)'} value={f.repsMax} min={f.reps} step={amtStep} timed={timed} onChange={(v) => set({ repsMax: v })} />}
      {f.mode !== 'weight' && (
        <NumChoice key={'rs' + f.unit} label={timed ? 'O ile wydłużać' : 'O ile powtórzeń'} values={timed ? [5, 10, 15, 30] : [1, 2, 3]} value={f.repStep}
          fmt={(v) => fmtStep(v, f.unit)} unit={timed ? 's' : 'powt.'} onChange={(v) => set({ repStep: Math.max(1, Math.round(v)) })} />
      )}
      {f.mode !== 'reps' && (
        <NumChoice key={'st' + f.mode} label={f.mode === 'double' ? 'O ile podnosić ciężar po górnej granicy' : 'O ile podnosić ciężar'} values={STEPS.filter((v) => f.mode === 'weight' || v)} value={f.step}
          fmt={(v) => (v ? '+' + num(v) + ' kg' : 'Bez progresji')} unit="kg" allowZero={f.mode === 'weight'} onChange={(v) => set({ step: v })} />
      )}
      {(f.mode !== 'weight' || f.step > 0) && (
        <div className="field">
          <span className="label">Kiedy robić krok</span>
          <div className="chips wrap">{FREQ_OPTIONS.map(([k, l]) => <Chip key={k} active={k === f.freq} onClick={() => set({ freq: k })}>{l}</Chip>)}</div>
        </div>
      )}
      <div className="field">
        <span className="label">Przerwa między seriami</span>
        <RestStepper value={f.restSec} onChange={(v) => set({ restSec: v })} />
        <div className="chips wrap">{[60, 90, 120, 180].map((v) => <Chip key={v} active={v === f.restSec} onClick={() => set({ restSec: v })}>{fmtSec(v)}</Chip>)}</div>
      </div>
      <label className="field">
        <span className="label">Notatka do ćwiczenia (widoczna na treningu)</span>
        <textarea className="input textarea" rows={2} value={f.note} placeholder="np. siedzenie na 4, uchwyt szeroki" onChange={(ev) => set({ note: ev.target.value })} />
      </label>
      <label className="field">
        <span className="label">Rozgrzewka (opcjonalnie)</span>
        <textarea className="input textarea" rows={2} value={f.warmup} placeholder="np. 20 kg × 10, 40 kg × 5, 50 kg × 3" onChange={(ev) => set({ warmup: ev.target.value })} />
        <span className="note">Na treningu pojawi się jako jedna pozycja „Rozgrzewka” przed seriami. Nie liczy się do serii, objętości, progresji ani rekordów.</span>
      </label>
      <div className="card pad col">
        <span className="kicker muted">PODGLĄD PLANU</span>
        <span className="strong">{f.sets} × {fmtAmt(f.reps, f.unit)} @ {fmtW(w, isBw(e) || timed)}, potem {f.mode === 'weight' && !f.step ? 'stały ciężar' : ruleTxt(f)}</span>
        <span className="muted small">Start: {isNew ? 'dziś, ' + fmtD(new Date(), true) : 'bez zmian, zachowujesz historię'}</span>
      </div>
      <div className="sticky-foot"><button className="btn primary block" onClick={() => onSave(f)}>{isNew ? 'Dodaj do treningu' : 'Zapisz zmiany'}</button></div>
    </div>
  );
}

/** −/+ z możliwością wpisania własnej liczby (powtórzenia albo sekundy). */
function AmtStepper({ label, value, onChange, step, timed, min = 1 }: { label: string; value: number; onChange: (v: number) => void; step: number; timed: boolean; min?: number }) {
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div className="stepper">
        <button aria-label={label + ' mniej'} onClick={() => onChange(Math.max(min, value - step))}>−</button>
        <input className="stepper-input" inputMode="numeric" aria-label={label} value={value}
          onChange={(e) => { const n = parseInt(e.target.value.replace(/\D/g, ''), 10); if (Number.isFinite(n)) onChange(Math.max(0, n)); }}
          onBlur={() => { if (value < min) onChange(min); }} />
        {timed && <span className="stepper-unit">s</span>}
        <button aria-label={label + ' więcej'} onClick={() => onChange(value + step)}>+</button>
      </div>
    </div>
  );
}
