import { useState, type ReactNode } from 'react';
import type { AllData } from '../data';
import { db, type Cycle, type Exercise } from '../db';
import { CycleActions } from './Cycles';
import {
  activeCycle, weightDir, dayOf, fmtD, fmtEffort, fmtSec, fmtW, isBw, measInScope, musclesOf, num, oneRepBest, pluralWorkouts, resolveScope, seriesBest,
  type Effort, type RecordEvent, type Scope, type Session
} from '../logic';
import { indexOf } from '../reports';
import { nav } from '../router';
import { Chip, Empty, Icon, ICONS, Spark } from '../components/ui';
import BodyView from '../components/Body';
import { GoalsView } from '../components/CycleGoals';
import { PRForm } from '../components/Records';
import TimeChart, { type ChartPoint } from '../components/Chart';

export function parseScope(parts: string[]): Scope {
  if (parts[0] === 'plan' && parts[1]) return { kind: 'plan', id: Number(parts[1]) };
  if (parts[0] === 'cycle' && parts[1]) return { kind: 'cycle', id: Number(parts[1]) };
  return { kind: 'all' };
}
const scopePath = (s: Scope) => 'progress' + (s.kind === 'all' ? '' : '/' + s.kind + '/' + s.id);

/** Postępy = „gdzie jestem teraz”: Siła (główne boje z rekordem ×1, reszta ćwiczeń, ostatnie rekordy) i Ciało. Podsumowania okresów są w Raportach. */
export default function Progress({ data, scope, seg: segIn, wide }: { data: AllData; scope: Scope; seg?: string; wide?: boolean }) {
  const [seg, setSeg] = useState(segIn === 'body' ? 'body' : 'strength');
  const info = resolveScope(scope, data.workouts, data.plans, data.cycles);
  const cycles = [...data.cycles].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const scopeCycleId = scope.kind === 'cycle' ? scope.id : scope.kind === 'plan' ? data.plans.find((p) => p.id === scope.id)?.cycleId : undefined;
  const scopeCycle = data.cycles.find((c) => c.id === scopeCycleId);
  const ac = activeCycle(data.cycles);
  const meas = measInScope(data.measurements, info);

  return (
    <div className="page page-wide">
      <header className="page-head">
        <h1 className="h-title">Postępy</h1>
        <select className="input scope-select" aria-label="Zakres postępu" value={scopePath(scope)} onChange={(e) => nav(seg === 'body' ? e.target.value.replace(/^progress/, 'body') : e.target.value)}>
          <option value="progress">Całość</option>
          {cycles.map((c) => (
            <optgroup key={c.id} label={(c.id === ac?.id ? '● ' : '') + c.name}>
              <option value={scopePath({ kind: 'cycle', id: c.id })}>Cykl: {c.name}</option>
              {data.plans.filter((p) => p.cycleId === c.id).length > 1 && data.plans.filter((p) => p.cycleId === c.id).map((p) => <option key={p.id} value={scopePath({ kind: 'plan', id: p.id })}>{c.name} · {p.name}</option>)}
            </optgroup>
          ))}
        </select>
      </header>

      <div className="seg seg-narrow" role="tablist">
        <button role="tab" aria-selected={seg === 'strength'} className={seg === 'strength' ? 'on' : ''} onClick={() => setSeg('strength')}>Siła</button>
        <button role="tab" aria-selected={seg === 'body'} className={seg === 'body' ? 'on' : ''} onClick={() => setSeg('body')}>Ciało</button>
      </div>

      {scopeCycle && seg !== 'body' && (
        <details className="card cycle-details">
          <summary>
            <span className="col grow">
              <span className="strong">{scope.kind === 'plan' ? info.label + ' · ' : ''}{scopeCycle.name}</span>
              <span className="muted small">{fmtD(scopeCycle.startDate, true)} – {scopeCycle.endDate ? fmtD(scopeCycle.endDate, true) : 'trwa'}{scopeCycle.perWeek ? ' · ' + scopeCycle.perWeek + '× w tygodniu' : ''}</span>
            </span>
            <span className="muted small">Cele i edycja</span>
          </summary>
          <div className="col gap cycle-details-body">
            {scopeCycle.note && <span className="small cycle-note">{scopeCycle.note}</span>}
            <GoalsView data={data} cycle={scopeCycle} compact />
            <div className="row gap wrap">
              <button className="btn sm" onClick={() => nav('reports/cycle/' + scopeCycle.id)}>Raport cyklu</button>
              <CycleActions data={data} id={scopeCycle.id} />
            </div>
          </div>
        </details>
      )}

      {seg === 'strength'
        ? <StrengthView data={data} cycle={scopeCycle ?? ac ?? cycles[0]} scoped={scope.kind !== 'all'} wide={!!wide} />
        : <BodyView data={data} meas={meas} goal={weightDir(scopeCycle ?? ac, data.measurements)} cycle={scopeCycle ?? ac} />}
    </div>
  );
}

// ---------- siła ----------

interface Row {
  e: Exercise; bw: boolean; timed: boolean;
  efforts: Effort[]; sessions: Session[];
  one?: Effort; cur?: Effort; ser?: Effort;
  last?: Session; lastRec?: RecordEvent;
  cyc: Session[]; // sesje w cyklu
  cycDelta: string; cycUp: boolean;
}
const metric = (s: Session) => (s.timed || !s.weight ? s.reps : s.weight);
const src = (e: Effort) => (e.source === 'manual' ? 'wpisany' : 'trening');
const REC_KIND: Record<RecordEvent['kind'], string> = { weight: 'większy ciężar', reps: 'więcej powtórzeń', time: 'dłuższy czas', manual: 'wpisany' };

function buildRows(data: AllData, cycle?: Cycle): Row[] {
  const ix = indexOf(data);
  const from = cycle?.startDate, to = cycle?.endDate ?? undefined;
  const lastRec = new Map<number, RecordEvent>();
  ix.records.forEach((r) => lastRec.set(r.exerciseId, r.ev));
  const rows: Row[] = [];
  for (const e of data.exercises) {
    const efforts = ix.efforts.get(e.id) ?? [];
    if (!efforts.length && !e.main) continue;
    const sessions = ix.sessions.get(e.id) ?? [];
    const last = sessions[sessions.length - 1];
    const cyc = from ? sessions.filter((s) => dayOf(s.date) >= from && (!to || dayOf(s.date) <= to)) : [];
    let cycDelta = '', cycUp = false;
    if (cyc.length >= 2) {
      const a = cyc[0], b = cyc[cyc.length - 1];
      const dW = b.weight - a.weight, dR = (b.timed || !b.weight ? b.reps : b.targetReps) - (a.timed || !a.weight ? a.reps : a.targetReps);
      cycUp = dW > 1e-9 || (Math.abs(dW) < 1e-9 && dR > 0);
      cycDelta = Math.abs(dW) > 1e-9 ? (dW > 0 ? '+' : '−') + num(Math.abs(dW)) + ' kg' : dR ? (dR > 0 ? '+' : '−') + Math.abs(dR) + (b.timed ? ' s' : ' powt.') : '=';
    } else if (cyc.length === 1) cycDelta = '1 trening';
    rows.push({
      e, bw: isBw(e), timed: !!(e.timed || last?.timed), efforts, sessions, last, cyc, cycDelta, cycUp,
      one: oneRepBest(efforts), cur: from ? oneRepBest(efforts, from, to) : undefined, ser: seriesBest(efforts), lastRec: lastRec.get(e.id)
    });
  }
  return rows;
}

function StrengthView({ data, cycle, scoped, wide }: { data: AllData; cycle?: Cycle; scoped: boolean; wide: boolean }) {
  const rows = buildRows(data, cycle);
  const ix = indexOf(data);
  const [sel, setSel] = useState<number | undefined>(undefined);
  const [filt, setFilt] = useState('Wszystkie');
  const [sheet, setSheet] = useState<null | 'pr' | 'main'>(null);
  const [prFor, setPrFor] = useState<number | undefined>(undefined);
  const [showAll, setShowAll] = useState(false);

  const mains = rows.filter((r) => r.e.main).sort((a, b) => (b.one?.weight ?? b.ser?.weight ?? 0) - (a.one?.weight ?? a.ser?.weight ?? 0));
  const rest = rows.filter((r) => !r.e.main && r.efforts.length && (!scoped || r.cyc.length)).sort((a, b) => (b.last?.date ?? '').localeCompare(a.last?.date ?? '') || a.e.name.localeCompare(b.e.name, 'pl'));
  const muscles = [...new Set(rest.map((r) => musclesOf(r.e)[0]).filter(Boolean))];
  const shownAll = rest.filter((r) => filt === 'Wszystkie' || musclesOf(r.e)[0] === filt);
  const LIMIT = wide ? 14 : 8;
  const shown = showAll ? shownAll : shownAll.slice(0, LIMIT);
  const selRow = rows.find((r) => r.e.id === sel) ?? mains.find((r) => r.sessions.length >= 2) ?? rest.find((r) => r.sessions.length >= 2) ?? mains[0] ?? rest[0];
  const pick = (id: number) => { setSel(id); if (!wide) document.getElementById('lift-chart')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const openPr = (id?: number) => { setPrFor(id ?? selRow?.e.id ?? data.exercises[0]?.id); setSheet('pr'); };
  const recent = [...ix.records].reverse().slice(0, 8);
  const cycName = cycle ? cycle.name : '';

  if (!rows.some((r) => r.efforts.length) && !mains.length) {
    return (
      <div className="col gap">
        <Empty>Brak zakończonych treningów. Po pierwszym treningu zobaczysz tu swoje główne boje i rekordy. Maksy sprzed apki możesz wpisać od razu.
          <button className="btn primary sm" onClick={() => openPr()}>+ Wpisz rekord</button>
        </Empty>
        {sheet === 'pr' && <PrSheet data={data} exerciseId={prFor} onPick={setPrFor} onClose={() => setSheet(null)} />}
      </div>
    );
  }

  return (
    <div className="col gap">
      <div className="row between gap-s wrap">
        <div className="col">
          <h2 className="h-sec">Główne boje</h2>
          <span className="muted small">Rekord to ciężar faktycznie podniesiony na 1 powtórzenie. Szacunki są w szczegółach ćwiczenia.</span>
        </div>
        <div className="row gap-s">
          <button className="btn sm ghost" onClick={() => setSheet('main')}>★ Wybierz boje</button>
          <button className="btn sm primary" onClick={() => openPr()}>+ Wpisz rekord</button>
        </div>
      </div>

      {mains.length ? (
        <div className="main-grid">
          {mains.map((r) => <MainCard key={r.e.id} r={r} cycName={cycName} on={selRow?.e.id === r.e.id} onPick={() => pick(r.e.id)} onPr={() => openPr(r.e.id)} />)}
        </div>
      ) : <Empty>Nie masz oznaczonych głównych bojów. Wybierz ćwiczenia, które chcesz śledzić na górze (np. wyciskanie, przysiad, martwy ciąg, podciąganie).<button className="btn sm" onClick={() => setSheet('main')}>★ Wybierz boje</button></Empty>}

      <div className="sila-grid">
        <div className="col gap-s">
          <div className="row between baseline gap-s">
            <h2 className="h-sec">{scoped ? 'Pozostałe ćwiczenia w tym zakresie' : 'Pozostałe ćwiczenia'}</h2>
            <span className="muted small">{shownAll.length}</span>
          </div>
          {muscles.length > 1 && (
            <div className="chips sm scroll-x" role="group" aria-label="Partia">
              {['Wszystkie', ...muscles].map((m) => <Chip key={m} active={m === filt} onClick={() => { setFilt(m); setShowAll(false); }}>{m}</Chip>)}
            </div>
          )}
          {!shown.length ? <Empty>Brak innych ćwiczeń z historią w tym zakresie.</Empty> : wide ? (
            <div className="card lift-table-wrap">
              <table className="lift-table">
                <thead><tr><th>Ćwiczenie</th><th>Ostatni trening</th><th>Rekord ×1</th><th>Obecnie ×1</th><th>Rekord w serii</th><th>Ostatnie 8</th><th className="r">{cycName ? 'W cyklu' : ''}</th></tr></thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.e.id} className={selRow?.e.id === r.e.id ? 'on' : ''} onClick={() => pick(r.e.id)} tabIndex={0} onKeyDown={(ev) => { if (ev.key === 'Enter') pick(r.e.id); }}>
                      <td><span className="strong">{r.e.name}</span><span className="muted small sub">{musclesOf(r.e)[0]}</span></td>
                      <td>{r.last ? <>{fmtEffort(r.last, r.bw)}<span className="muted small sub">{fmtD(r.last.date, true)}</span></> : <span className="muted">—</span>}</td>
                      <td>{r.one ? <><span className="strong">{fmtW(r.one.weight, r.bw)}</span><span className="muted small sub">{fmtD(r.one.date, true)}{r.one.source === 'manual' ? ' · wpisany' : ''}</span></> : <span className="muted">—</span>}</td>
                      <td>{r.cur ? <span className={r.one && r.cur.weight >= r.one.weight - 1e-9 ? 'accent strong' : ''}>{fmtW(r.cur.weight, r.bw)}</span> : <span className="muted">—</span>}</td>
                      <td>{r.ser ? <>{fmtEffort(r.ser, r.bw)}<span className="muted small sub">{fmtD(r.ser.date, true)}</span></> : <span className="muted">—</span>}</td>
                      <td><Spark values={r.sessions.slice(-8).map(metric)} /></td>
                      <td className={'r strong nowrap ' + (r.cycUp ? 'accent' : 'muted')}>{r.cycDelta || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="list card">
              {shown.map((r) => (
                <button key={r.e.id} className={'list-row' + (selRow?.e.id === r.e.id ? ' row-on' : '')} onClick={() => pick(r.e.id)}>
                  <span className="col grow">
                    <span className="strong clamp">{r.e.name}</span>
                    <span className="muted small">{r.last ? 'ostatnio ' + fmtEffort(r.last, r.bw) + ' · ' + fmtD(r.last.date) : 'bez treningu'}</span>
                    <span className="muted small">{[r.one ? 'rekord ×1 ' + fmtW(r.one.weight, r.bw) : '', r.ser ? 'w serii ' + fmtEffort(r.ser, r.bw) : ''].filter(Boolean).join(' · ')}</span>
                  </span>
                  <Spark values={r.sessions.slice(-6).map(metric)} />
                  {r.cycDelta && r.cyc.length >= 2 && <span className={'strong small nowrap gain ' + (r.cycUp ? 'accent' : 'muted')}>{r.cycDelta}</span>}
                </button>
              ))}
            </div>
          )}
          {shownAll.length > LIMIT && <button className="btn ghost" onClick={() => setShowAll(!showAll)}>{showAll ? 'Pokaż mniej' : 'Pokaż wszystkie (' + shownAll.length + ')'}</button>}
        </div>

        <div className="col gap">
          {selRow && <LiftChart r={selRow} onPr={() => openPr(selRow.e.id)} />}
          <div className="col gap-s">
            <div className="row between baseline"><h2 className="h-sec">Ostatnie rekordy</h2><button className="link small" onClick={() => nav('reports')}>Raporty ›</button></div>
            {recent.length ? (
              <div className="list card">
                {recent.map((x, i) => {
                  const e = data.exMap.get(x.exerciseId);
                  return (
                    <button key={i} className="list-row" onClick={() => nav(x.ev.e.workoutId ? 'workout/' + x.ev.e.workoutId : 'exercise/' + x.exerciseId)}>
                      <span className="col grow">
                        <span className="strong clamp">{e?.main ? '★ ' : ''}{e?.name}</span>
                        <span className="muted small">{REC_KIND[x.ev.kind]}{x.ev.prev ? ' · wcześniej ' + fmtEffort(x.ev.prev, isBw(e)) : ''}</span>
                      </span>
                      <span className="col right">
                        <span className="strong nowrap">{fmtEffort(x.ev.e, isBw(e))}</span>
                        <span className="muted small nowrap">{fmtD(x.ev.e.date, true)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : <p className="note">Rekord to seria, której nigdy wcześniej nie zrobiłeś: większy ciężar albo więcej powtórzeń na tym samym lub większym ciężarze. Dochodzenie do starych ciężarów w nowym cyklu się nie liczy.</p>}
          </div>
        </div>
      </div>

      {sheet === 'pr' && <PrSheet data={data} exerciseId={prFor} onPick={setPrFor} onClose={() => setSheet(null)} />}
      {sheet === 'main' && <MainSheet data={data} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** Karta głównego boju: u góry rekord historyczny ×1, pod nim obecny wynik ×1 z cyklu, niżej ostatni trening i rekord w serii. */
function MainCard({ r, cycName, on, onPick, onPr }: { r: Row; cycName: string; on: boolean; onPick: () => void; onPr: () => void }) {
  const { one, cur, ser, last, bw } = r;
  const pct = one && cur ? Math.min(1, cur.weight / one.weight) : 0;
  const left = one && cur ? Math.round((one.weight - cur.weight) * 100) / 100 : 0;
  // bez prób ×1 (np. podciąganie bez obciążenia, ćwiczenie na czas): rekordem jest najlepsza seria
  const alt = !one && !!ser && (r.timed || (bw && !ser.weight));
  const fresh = !!r.lastRec && r.lastRec.e.date.slice(0, 10) >= new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  return (
    <div className={'card main-card' + (on ? ' on' : '')}>
      <button className="main-top" onClick={onPick} aria-pressed={on} aria-label={r.e.name + ', pokaż na wykresie'}>
        <span className="row between gap-s">
          <span className="strong clamp2 main-name"><span className="accent">★</span> {r.e.name}</span>
          {fresh && <span className="pr-badge">NOWY</span>}
        </span>
        <span className="kicker muted">{alt ? (r.timed ? 'REKORD · NAJDŁUŻEJ' : 'REKORD · NAJWIĘCEJ POWTÓRZEŃ') : 'REKORD HISTORYCZNY ×1'}</span>
        {alt ? (
          <>
            <span className="main-big">{r.timed ? fmtSec(ser!.reps) : ser!.reps}<span className="muted unit"> {r.timed ? (ser!.weight ? 'z +' + num(ser!.weight) + ' kg' : '') : 'powt.'}</span></span>
            <span className="muted small">{fmtD(ser!.date, true)} · {src(ser!)}</span>
          </>
        ) : one ? (
          <>
            <span className="main-big">{bw ? '+' : ''}{num(one.weight)}<span className="muted unit"> kg</span></span>
            <span className="muted small">{fmtD(one.date, true)} · {src(one)}{one.note ? ' · ' + one.note : ''}</span>
          </>
        ) : (
          <>
            <span className="main-big muted">—</span>
            <span className="muted small">Brak próby na 1 powtórzenie.</span>
          </>
        )}
      </button>
      {!alt && (
        <div className="main-now">
          <div className="row between baseline gap-s">
            <span className="kicker muted clamp">OBECNIE ×1{cycName ? ' · ' + cycName : ''}</span>
            {cur && <span className="strong main-cur nowrap">{fmtW(cur.weight, bw)}</span>}
          </div>
          {cur && one ? (
            <>
              <span className="goal-bar"><i style={{ width: Math.round(pct * 100) + '%' }} /></span>
              <span className={'small ' + (left <= 0 ? 'accent strong' : 'muted')}>{left <= 0 ? '= rekord historyczny' : 'brakuje ' + num(left) + ' kg do rekordu'} · {fmtD(cur.date)}</span>
            </>
          ) : <span className="muted small">{cycName ? 'Brak próby ×1 w tym cyklu.' : 'Brak aktywnego cyklu.'} {!one && <button className="link-btn" onClick={onPr}>Wpisz rekord</button>}</span>}
        </div>
      )}
      <div className="main-lines">
        <div className="row between gap-s"><span className="muted small">Ostatni trening</span><span className="small strong">{last ? fmtEffort(last, bw) + ' · ' + fmtD(last.date) : '—'}</span></div>
        {!alt && <div className="row between gap-s"><span className="muted small">Rekord w serii</span><span className="small strong">{ser ? fmtEffort(ser, bw) + ' · ' + fmtD(ser.date, true) : '—'}</span></div>}
        {r.sessions.length >= 2 && (
          <div className="row between gap-s">
            <span className="muted small">{r.cyc.length >= 2 ? <>W cyklu <b className={r.cycUp ? 'accent' : ''}>{r.cycDelta}</b></> : 'Ostatnie treningi'}</span>
            <Spark values={r.sessions.slice(-10).map(metric)} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Wykres wybranego ćwiczenia: najcięższa seria każdego treningu (realne kg), z linią rekordu ×1. */
function LiftChart({ r, onPr }: { r: Row; onPr: () => void }) {
  const repsMode = !r.timed && r.sessions.every((s) => !s.weight);
  const kind = r.timed ? 'time' : repsMode ? 'reps' : 'kg';
  const pts: ChartPoint[] = r.sessions.map((s) => ({ d: s.date, v: metric(s), tip: fmtEffort(s, r.bw) }));
  if (kind === 'kg') r.efforts.filter((x) => x.source === 'manual' && !x.timed && x.weight > 0).forEach((x) => pts.push({ d: x.date, v: x.weight, hollow: true, tip: fmtEffort(x, r.bw) + ', wpisany' }));
  const goal = kind === 'kg' && r.one ? { v: r.one.weight, label: 'rekord ×1 ' + num(r.one.weight) + ' kg' } : undefined;
  return (
    <div className="card pad col gap-s" id="lift-chart">
      <div className="row between gap-s">
        <span className="col">
          <span className="strong">{r.e.main ? '★ ' : ''}{r.e.name}</span>
          <span className="muted small">{kind === 'time' ? 'Czas najdłuższej serii' : kind === 'reps' ? 'Powtórzenia w serii (masa ciała)' : 'Najcięższa seria treningu, kg'} · {pluralWorkouts(r.sessions.length)}</span>
        </span>
        <button className="link small nowrap" onClick={() => nav('exercise/' + r.e.id)}>Szczegóły ›</button>
      </div>
      <TimeChart key={r.e.id} pts={pts} unit={kind === 'time' ? 's' : kind === 'reps' ? 'powt.' : 'kg'} ranges goal={goal} emptyText="Za mało treningów na wykres (potrzeba co najmniej dwóch)." />
      <div className="lift-sum">
        <Sum label="Rekord ×1" v={r.one ? fmtW(r.one.weight, r.bw) : '—'} sub={r.one ? fmtD(r.one.date, true) : 'brak próby'} />
        <Sum label="Rekord w serii" v={r.ser ? fmtEffort(r.ser, r.bw) : '—'} sub={r.ser ? fmtD(r.ser.date, true) : ''} />
        <Sum label="Ostatni rekord" v={r.lastRec ? fmtEffort(r.lastRec.e, r.bw) : '—'} sub={r.lastRec ? fmtD(r.lastRec.e.date, true) : 'jeszcze nie padł'} />
      </div>
      <button className="link small goal-add" onClick={onPr}>+ Wpisz rekord dla tego ćwiczenia</button>
    </div>
  );
}
const Sum = ({ label, v, sub }: { label: string; v: string; sub: string }) => (
  <span className="col"><span className="muted small">{label}</span><span className="strong">{v}</span><span className="muted small">{sub}</span></span>
);

// ---------- okna ----------

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="sheet-back no-print" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'sheet' + (wide ? ' sheet-wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between gap-s">
          <h2 className="h-sec">{title}</h2>
          <button className="icon-btn sm" aria-label="Zamknij" onClick={onClose}><Icon d={ICONS.close} size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function PrSheet({ data, exerciseId, onPick, onClose }: { data: AllData; exerciseId?: number; onPick: (id: number) => void; onClose: () => void }) {
  const list = [...data.exercises].sort((a, b) => Number(!!b.main) - Number(!!a.main) || a.name.localeCompare(b.name, 'pl'));
  const e = data.exMap.get(exerciseId ?? -1) ?? list[0];
  if (!e) return <Sheet title="Wpisz rekord" onClose={onClose}><p className="note">Najpierw dodaj ćwiczenie w bibliotece.</p></Sheet>;
  return (
    <Sheet title="Wpisz rekord" onClose={onClose}>
      <label className="field">
        <span className="label">Ćwiczenie</span>
        <select className="input" value={e.id} onChange={(ev) => onPick(Number(ev.target.value))}>
          {list.map((x) => <option key={x.id} value={x.id}>{x.main ? '★ ' : ''}{x.name}</option>)}
        </select>
      </label>
      <p className="note">Wynik sprzed apki albo z innej siłowni. Liczy się do rekordów, celów i wykresów.</p>
      <PRForm key={e.id} exerciseId={e.id} timed={!!e.timed} bw={isBw(e)} onDone={onClose} />
    </Sheet>
  );
}

function MainSheet({ data, onClose }: { data: AllData; onClose: () => void }) {
  const ix = indexOf(data);
  const [q, setQ] = useState('');
  const list = data.exercises.filter((e) => e.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(!!b.main) - Number(!!a.main) || (ix.sessions.get(b.id)?.length ?? 0) - (ix.sessions.get(a.id)?.length ?? 0) || a.name.localeCompare(b.name, 'pl'));
  return (
    <Sheet title="Główne boje" onClose={onClose}>
      <p className="note">Zaznaczone ćwiczenia są na górze Postępów i mają gwiazdkę w raportach.</p>
      <input className="input" placeholder="Szukaj ćwiczenia" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Szukaj ćwiczenia" />
      <div className="list card sheet-list">
        {list.map((e) => (
          <label key={e.id} className="list-row pick-row">
            <input type="checkbox" checked={!!e.main} onChange={() => db.exercises.update(e.id, { main: !e.main })} />
            <span className="col grow"><span className="strong">{e.name}</span><span className="muted small">{musclesOf(e)[0]} · {pluralWorkouts(ix.sessions.get(e.id)?.length ?? 0)}</span></span>
          </label>
        ))}
      </div>
      <button className="btn primary" onClick={onClose}>Gotowe</button>
    </Sheet>
  );
}
