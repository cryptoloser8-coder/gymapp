import { useMemo, useState, type ReactNode } from 'react';
import type { AllData } from '../data';
import type { Feel } from '../db';
import { activeCycle, dayOf, fmtD, fmtEffort, isBw, num, pluralWorkouts, todayStr, toDate, FEEL_TXT } from '../logic';
import {
  addDays, buildReport, cyclePeriod, fmtMin, fmtVol, listMonths, listWeeks, listYears, monthPeriod, nextPeriod, parsePeriod, periodSub, pluralRec, prevPeriod,
  rangePeriod, reportText, weekPeriod, yearPeriod, indexOf, type Bucket, type Period, type PeriodRow, type Report, type StrRow, type TextOpts
} from '../reports';
import { nav } from '../router';
import { Empty, Icon, ICONS, Spark } from '../components/ui';
import TimeChart from '../components/Chart';
import { Sheet } from './Progress';

const KIND: Record<Period['kind'], string> = { week: 'RAPORT TYGODNIOWY', month: 'RAPORT MIESIĘCZNY', year: 'RAPORT ROCZNY', cycle: 'RAPORT CYKLU', range: 'RAPORT Z ZAKRESU' };
const signed = (d: number, digits = 1) => (d > 0 ? '+' : d < 0 ? '−' : '') + num(Math.abs(Math.round(d * 10 ** digits) / 10 ** digits));

export default function Reports({ data, parts }: { data: AllData; parts: string[] }) {
  if (!parts.length) return <Hub data={data} />;
  const p = parsePeriod(parts, data);
  if (!p) return <div className="page"><Head title="Raport" /><Empty>Nie ma takiego raportu.<button className="btn sm" onClick={() => nav('reports')}>Wszystkie raporty</button></Empty></div>;
  return <ReportView key={p.path} data={data} p={p} />;
}

function Head({ title, kicker, sub, right }: { title: string; kicker?: string; sub?: string; right?: ReactNode }) {
  return (
    <header className="rep-head">
      <button className="icon-btn no-print" aria-label="Wszystkie raporty" onClick={() => nav('reports')}><Icon d={ICONS.back} /></button>
      <div className="col grow">
        {kicker && <span className="kicker accent">{kicker}</span>}
        <h1 className="h-sub">{title}</h1>
        {sub && <span className="muted small">{sub}</span>}
      </div>
      {right}
    </header>
  );
}

// ---------- przegląd ----------

function Hub({ data }: { data: AllData }) {
  const today = todayStr();
  const [allW, setAllW] = useState(false);
  const [allM, setAllM] = useState(false);
  const weeks = useMemo(() => listWeeks(data, allW ? 0 : 7), [data, allW]);
  const months = useMemo(() => listMonths(data, allM ? 0 : 7), [data, allM]);
  const years = useMemo(() => listYears(data), [data]);
  const cycles = [...data.cycles].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const ac = activeCycle(data.cycles);
  const ix = indexOf(data);
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const presets: [string, string, string][] = [
    ['Ostatnie 30 dni', addDays(today, -29), today], ['Ostatnie 90 dni', addDays(today, -89), today],
    ['Ostatnie 12 miesięcy', addDays(today, -364), today], ['Od początku', ix.firstDay ?? today, today]
  ];

  if (!ix.firstDay) {
    return (
      <div className="page">
        <header className="page-head"><h1 className="h-title">Raporty</h1></header>
        <Empty>Raporty pojawią się po pierwszym zakończonym treningu albo pomiarze. Znajdziesz tu podsumowanie każdego tygodnia, miesiąca, roku i cyklu oraz raport z dowolnego zakresu dat.</Empty>
      </div>
    );
  }
  const now: { k: string; row: PeriodRow }[] = [
    { k: 'TEN TYDZIEŃ', row: weeks[0] },
    { k: 'TEN MIESIĄC', row: months[0] },
    ...(years[0] ? [{ k: 'TEN ROK', row: years[0] }] : [])
  ].filter((x) => x.row);
  const list = (rows: PeriodRow[]) => (
    <div className="list card">
      {rows.map((r) => (
        <button key={r.p.path} className="list-row" onClick={() => nav(r.p.path)}>
          <span className="col grow">
            <span className="strong">{r.p.label}{r.p.open && <span className="tag-open">trwa</span>}</span>
            <span className="muted small">{r.t.workouts.length || r.records ? periodSub(r) : 'bez treningów, tylko pomiary'}</span>
          </span>
          {r.weight != null && Math.abs(r.weight) >= 0.05 && <span className="muted small nowrap">{signed(r.weight)} kg</span>}
          <span className="muted"><Icon d={ICONS.chevron} size={16} /></span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div className="col"><h1 className="h-title">Raporty</h1><span className="muted small">Co się wydarzyło w danym okresie. Każdy raport skopiujesz jako tekst dla AI albo wydrukujesz.</span></div>
      </header>

      <div className="now-grid">
        {now.map(({ k, row }) => (
          <button key={k} className="card pad col gap-s now-card" onClick={() => nav(row.p.path)}>
            <span className="kicker accent">{k}</span>
            <span className="strong big">{row.p.label}</span>
            <span className="row gap now-stats">
              <span className="col"><span className="rep-num">{row.t.workouts.length}{row.t.planned && row.p.kind !== 'year' ? <span className="muted">/{row.t.planned}</span> : null}</span><span className="muted small">treningi</span></span>
              <span className="col"><span className="rep-num">{fmtVol(row.t.volume)}</span><span className="muted small">objętość</span></span>
              <span className="col"><span className={'rep-num' + (row.records ? ' accent' : '')}>{row.records}</span><span className="muted small">{pluralRec(row.records).replace(/^\d+ /, '')}</span></span>
            </span>
            <span className="accent strong small">Otwórz raport ›</span>
          </button>
        ))}
        {ac && (
          <button className="card pad col gap-s now-card" onClick={() => nav('reports/cycle/' + ac.id)}>
            <span className="kicker accent">AKTYWNY CYKL</span>
            <span className="strong big clamp">{ac.name}</span>
            <span className="muted small">od {fmtD(ac.startDate, true)}{ac.perWeek ? ' · ' + ac.perWeek + '× w tygodniu' : ''} · {pluralWorkouts(ix.finished.filter((w) => w.cycleId === ac.id).length)}</span>
            <span className="muted small">Raport cyklu możesz wygenerować w każdej chwili, także po jego zakończeniu.</span>
            <span className="accent strong small">Otwórz raport ›</span>
          </button>
        )}
      </div>

      <div className="hub-grid">
        <section className="col gap-s">
          <h2 className="h-sec">Tygodnie</h2>
          {list(weeks)}
          {(weeks.length >= 7 || allW) && <button className="btn ghost" onClick={() => setAllW(!allW)}>{allW ? 'Pokaż mniej' : 'Pokaż wszystkie tygodnie'}</button>}
        </section>
        <section className="col gap-s">
          <h2 className="h-sec">Miesiące</h2>
          {list(months)}
          {(months.length >= 7 || allM) && <button className="btn ghost" onClick={() => setAllM(!allM)}>{allM ? 'Pokaż mniej' : 'Pokaż wszystkie miesiące'}</button>}
          <h2 className="h-sec hub-gap">Lata</h2>
          {list(years)}
        </section>
        <section className="col gap-s">
          <h2 className="h-sec">Cykle</h2>
          {cycles.length ? (
            <div className="list card">
              {cycles.map((c) => (
                <button key={c.id} className="list-row" onClick={() => nav('reports/cycle/' + c.id)}>
                  <span className="col grow">
                    <span className="strong">{c.name}{(!c.endDate || c.endDate >= today) && <span className="tag-open">trwa</span>}</span>
                    <span className="muted small">{fmtD(c.startDate, true)} – {c.endDate ? fmtD(c.endDate, true) : 'dziś'} · {pluralWorkouts(ix.finished.filter((w) => w.cycleId === c.id).length)}</span>
                  </span>
                  <span className="muted"><Icon d={ICONS.chevron} size={16} /></span>
                </button>
              ))}
            </div>
          ) : <p className="note">Nie masz jeszcze cykli.</p>}

          <h2 className="h-sec hub-gap">Własny zakres</h2>
          <div className="card pad col gap">
            <div className="chips wrap sm">
              {presets.map(([l, a, b]) => <button key={l} className={'chip' + (from === a && to === b ? ' on' : '')} onClick={() => { setFrom(a); setTo(b); }}>{l}</button>)}
            </div>
            <div className="two">
              <label className="field"><span className="label">Od</span><input className="input" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="field"><span className="label">Do</span><input className="input" type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></label>
            </div>
            <button className="btn primary" disabled={!from || !to} onClick={() => nav(rangePeriod(from, to).path)}>Pokaż raport z zakresu</button>
            <span className="muted small">Raport porówna ten zakres z takim samym okresem tuż przed nim.</span>
          </div>
        </section>
      </div>
    </div>
  );
}

// ---------- raport ----------

function ReportView({ data, p }: { data: AllData; p: Period }) {
  const r = useMemo(() => buildReport(data, p), [data, p.path]); // eslint-disable-line react-hooks/exhaustive-deps
  const [copy, setCopy] = useState(false);
  const pp = p.kind === 'week' || p.kind === 'month' || p.kind === 'year' ? prevPeriod(p, data) : null;
  const np = nextPeriod(p);
  const first = indexOf(data).firstDay;
  const sub = p.kind === 'cycle' ? fmtD(p.from, true) + ' – ' + (p.open ? 'trwa' : fmtD(p.to, true)) + (p.cycle?.perWeek ? ' · ' + p.cycle.perWeek + '× w tygodniu' : '')
    : (p.kind === 'week' || p.kind === 'range' ? '' : fmtD(p.from, true) + ' – ' + fmtD(p.to, true)) + (r.cycle && p.kind !== 'year' ? (p.kind === 'month' ? ' · ' : '') + 'cykl „' + r.cycle.name + '”' + (r.weekNo ? ', tydzień ' + r.weekNo : '') : '');
  const groups: [string, string, StrRow[]][] = [
    ['W górę', 'up', r.strength.filter((s) => s.status === 'up')],
    ['Zablokowane', 'blocked', r.strength.filter((s) => s.status === 'blocked')],
    ['W dół', 'blocked', r.strength.filter((s) => s.status === 'down')],
    ['Bez zmian', 'held', r.strength.filter((s) => s.status === 'held' || s.status === 'new')]
  ];

  return (
    <div className="page page-wide report">
      <Head kicker={KIND[p.kind] + (p.open ? ' · TRWA' : '')} title={p.label} sub={sub} right={(
        <span className="row gap-s no-print rep-actions">
          {pp && <button className="icon-btn" aria-label="Poprzedni okres" disabled={!!first && pp.to < first} onClick={() => nav(pp.path)}><Icon d={ICONS.back} size={18} /></button>}
          {(pp || np) && <button className="icon-btn" aria-label="Następny okres" disabled={!np} onClick={() => np && nav(np.path)}><Icon d={ICONS.chevron} size={18} /></button>}
          <button className="btn sm primary" onClick={() => setCopy(true)}>Kopiuj dla AI</button>
          <button className="btn sm rep-print" onClick={() => window.print()}>Drukuj / PDF</button>
        </span>
      )} />

      <section className="card pad rep-hero">
        <div className="col gap-s grow">
          <span className="rep-headline">{r.headline}</span>
          <span className="muted">{r.summary}</span>
          <span className="row gap rep-kpis wrap">
            <Kpi v={fmtVol(r.t.volume)} l="objętość" />
            <Kpi v={String(r.t.sets)} l="serie" />
            <Kpi v={fmtMin(r.t.minutes)} l="na siłowni" />
            {r.weight?.delta != null && <Kpi v={signed(r.weight.delta) + ' kg'} l="waga (śr. 7 dni)" />}
          </span>
        </div>
        <div className="rings">
          {r.rings.map((x) => <Ring key={x.label} {...x} />)}
        </div>
      </section>

      {r.insights.length > 0 && (
        <section className="card pad col gap-s">
          <h2 className="h-sec">{p.open ? 'Co dalej' : 'Wnioski'}</h2>
          {r.insights.map((i, n) => (
            <div key={n} className="insight"><span className={'ins-dot ' + i.t} aria-hidden="true" /><span>{i.text.split('**').map((s, k) => (k % 2 ? <b key={k}>{s}</b> : s))}</span></div>
          ))}
        </section>
      )}

      {!r.t.workouts.length && !r.body.length ? <Empty>W tym okresie nie ma treningów ani pomiarów.</Empty> : (
        <div className="rep-grid">
          {p.kind === 'year' && <Card title="Rok dzień po dniu" sub={r.t.days.size + ' dni treningowych'} span><YearMap r={r} /></Card>}

          {r.buckets.length > 1 && (
            <Card title={r.bucketKind === 'month' ? 'Miesiąc po miesiącu' : 'Tydzień po tygodniu'} sub="objętość; nad słupkiem treningi" span={p.kind === 'year' || r.buckets.length > 14}>
              <BucketBars list={r.buckets} />
            </Card>
          )}

          {p.kind === 'month' && r.sessions.length > 0 && <Card title="Kalendarz" sub={pluralWorkouts(r.sessions.length)}><MonthCal r={r} /></Card>}

          {r.sessions.length > 0 && r.sessions.length <= 31 && (
            <Card title="Treningi" sub={r.t.planned ? r.sessions.length + ' z ' + r.t.planned : undefined} flush>
              <div className="list">
                {r.sessions.map((s) => {
                  const feels = (['easy', 'good', 'hard', 'fail'] as Feel[]).filter((k) => s.feel[k]);
                  const total = feels.reduce((a, k) => a + s.feel[k], 0);
                  return (
                    <button key={s.w.id} className="list-row" onClick={() => nav('workout/' + s.w.id)}>
                      <span className="hist-date"><span className="strong">{fmtD(s.day)}</span><span className="muted tiny">{['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'][toDate(s.day).getDay()]}</span></span>
                      <span className="col grow">
                        <span className="strong clamp">{s.w.name}{s.records.length > 0 && <span className="pr-badge">REKORD</span>}</span>
                        <span className="muted small">{s.minutes} min · {s.sets} serii · {fmtVol(s.volume)}</span>
                        {total > 0 && <span className="feel-bar" title={feels.map((k) => s.feel[k] + '× ' + FEEL_TXT[k]).join(', ')}>{feels.map((k) => <i key={k} className={'f-' + k} style={{ flex: s.feel[k] }} />)}</span>}
                        {total > 0 && <span className="muted small">{feels.map((k) => s.feel[k] + '× ' + FEEL_TXT[k]).join(' · ')}</span>}
                        {s.records.map((x, i) => <span key={i} className="accent small">{data.exMap.get(x.exerciseId)?.name}: {fmtEffort(x.ev.e, isBw(data.exMap.get(x.exerciseId)))}</span>)}
                        {s.notes.slice(0, 2).map((n, i) => <span key={i} className="muted small clamp2">„{n}”</span>)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          {r.strength.length > 0 && (
            <Card title="Siła" sub={[r.up + ' w górę', r.blocked + ' zablokowane', r.down ? r.down + ' w dół' : '', r.held + ' bez zmian'].filter(Boolean).join(' · ')} flush>
              {groups.filter(([, , rows]) => rows.length).map(([title, cls, rows]) => (
                <div key={title} className="str-group">
                  <span className={'kicker str-k ' + cls}>{title.toUpperCase()} · {rows.length}</span>
                  <div className="list">
                    {rows.map((s) => (
                      <button key={s.e.id} className="list-row" onClick={() => nav('exercise/' + s.e.id)}>
                        <span className="col grow">
                          <span className="strong clamp">{s.e.main ? <span className="accent">★ </span> : null}{s.e.name}{s.record && <span className="pr-badge">REKORD</span>}</span>
                          <span className="muted small">{s.sub}{s.status === 'blocked' && s.stall > 1 ? ' · ' + s.stall + '. trening na tym ciężarze' : ''}</span>
                        </span>
                        <Spark values={s.spark} />
                        <span className={'strong small nowrap gain ' + (s.status === 'up' ? 'accent' : s.status === 'blocked' || s.status === 'down' ? 'tone-bad' : 'muted')}>{s.delta}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </Card>
          )}

          {r.compare.length > 0 && r.prev && (
            <Card title="Na tle poprzedniego okresu" sub={r.prev.p.label}>
              <div className="col gap">
                {r.compare.map((c) => (
                  <div key={c.label} className="col gap-s">
                    <div className="row between baseline gap-s"><span className="strong small">{c.label}</span>{c.delta && <span className={'small strong ' + (c.good == null ? 'muted' : c.good ? 'accent' : 'tone-bad')}>{c.delta}</span>}</div>
                    <div className="cmp-row"><span className="cmp-bar"><i style={{ width: Math.max(2, c.a * 100) + '%' }} /></span><span className="small strong nowrap cmp-v">{c.now}</span></div>
                    <div className="cmp-row"><span className="cmp-bar prev"><i style={{ width: Math.max(2, c.b * 100) + '%' }} /></span><span className="small muted nowrap cmp-v">{c.prev}</span></div>
                  </div>
                ))}
                <span className="muted small"><i className="lg-sq" /> ten okres <i className="lg-sq prev" /> {r.prev.p.label}</span>
              </div>
            </Card>
          )}

          {r.muscles.length > 0 && (
            <Card title="Serie na partię" sub={r.t.sets + ' serii'}>
              <div className="col gap-s">
                {r.muscles.map(([m, n]) => (
                  <div key={m} className="mus-row"><span className="small mus-l clamp">{m}</span><span className="cmp-bar"><i style={{ width: (n / r.muscles[0][1]) * 100 + '%' }} /></span><span className="small strong mus-n">{n}</span></div>
                ))}
              </div>
            </Card>
          )}

          {r.body.length > 0 && (
            <Card title="Ciało" sub={r.weight ? 'waga ' + num(r.weight.cur) + ' kg' : undefined}>
              <div className="col gap-s">
                {r.weight && r.weight.pts.length >= 2 && <TimeChart pts={r.weight.pts} unit="kg" height={170} avgDays={r.weight.pts.length >= 8 ? 7 : undefined} goal={r.weight.target != null ? { v: r.weight.target, label: 'cel ' + num(r.weight.target) + ' kg' } : undefined} />}
                <div className="body-rows">
                  {r.body.map((b) => (
                    <div key={b.k} className="row between gap-s body-row">
                      <span className="small">{b.label}</span>
                      <span className="small"><b>{num(b.cur)} {b.unit}</b>{b.delta != null && Math.abs(b.delta) >= 0.05 && <span className="muted"> ({signed(b.delta)})</span>}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {r.goals.length > 0 && (
            <Card title="Cele cyklu" sub={r.cycle?.name}>
              <div className="col gap">
                {r.goals.map((g) => (
                  <div key={g.label} className="col gap-s">
                    <div className="row between baseline gap-s"><span className="strong small">{g.label}</span><span className={'small strong nowrap ' + (g.achieved ? 'accent' : '')}>{g.achieved ? '✓ ' : ''}{g.pct != null ? Math.round(g.pct * 100) + '%' : g.right}</span></div>
                    {g.pct != null && (
                      <span className="goal-bar rep-goal">
                        <i style={{ width: Math.round(g.pct * 100) + '%' }} />
                        {g.before != null && p.kind !== 'cycle' && g.before < g.pct && <b style={{ left: Math.round(g.before * 100) + '%' }} title="na początku okresu" />}
                      </span>
                    )}
                    <span className="muted small">{g.sub}{g.before != null && g.pct != null && p.kind !== 'cycle' && Math.round((g.pct - g.before) * 100) !== 0 ? ' · w tym okresie ' + signed((g.pct - g.before) * 100, 0) + ' pp' : ''}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {r.records.length > 0 && (
            <Card title="Rekordy" sub={pluralRec(r.records.length)} flush>
              <div className="list">
                {[...r.records].reverse().slice(0, 30).map((x, i) => {
                  const e = data.exMap.get(x.exerciseId);
                  return (
                    <button key={i} className="list-row" onClick={() => nav('exercise/' + x.exerciseId)}>
                      <span className="col grow">
                        <span className="strong clamp">{e?.main ? <span className="accent">★ </span> : null}{e?.name}</span>
                        <span className="muted small">{fmtD(x.ev.e.date, true)}{x.ev.prev ? ' · wcześniej ' + fmtEffort(x.ev.prev, isBw(e)) : ''}{x.ev.e.source === 'manual' ? ' · wpisany' : ''}</span>
                      </span>
                      <span className="strong accent nowrap">{fmtEffort(x.ev.e, isBw(e))}</span>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          {r.cycles.length > 0 && (
            <Card title="Cykle w tym okresie" flush>
              <div className="list">
                {r.cycles.map((x) => (
                  <button key={x.c.id} className="list-row" onClick={() => nav('reports/cycle/' + x.c.id)}>
                    <span className="col grow">
                      <span className="strong">{x.c.name}</span>
                      <span className="muted small">{fmtD(x.c.startDate, true)} – {x.c.endDate ? fmtD(x.c.endDate, true) : 'trwa'} · {pluralWorkouts(x.workouts)}</span>
                    </span>
                    {x.goals.length > 0 && <span className="small strong nowrap">{x.goals.filter((g) => g.achieved).length}/{x.goals.length} celów</span>}
                    <span className="muted"><Icon d={ICONS.chevron} size={16} /></span>
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      <p className="note no-print">Raport liczy się na bieżąco z Twoich treningów i pomiarów. Rekord to seria nigdy wcześniej niezrobiona; siła porównuje najcięższą serię z początku i końca okresu.</p>
      {copy && <CopySheet data={data} r={r} onClose={() => setCopy(false)} />}
    </div>
  );
}

const Kpi = ({ v, l }: { v: string; l: string }) => <span className="col"><span className="rep-num">{v}</span><span className="muted small">{l}</span></span>;

function Card({ title, sub, children, span, flush }: { title: string; sub?: string; children: ReactNode; span?: boolean; flush?: boolean }) {
  return (
    <section className={'card rep-card' + (span ? ' span2' : '') + (flush ? ' flush' : '')}>
      <div className="row between baseline gap-s rep-card-head"><h2 className="h-sec">{title}</h2>{sub && <span className="muted small right-txt">{sub}</span>}</div>
      {children}
    </section>
  );
}

function Ring({ label, txt, v, max }: { label: string; txt: string; v: number; max: number }) {
  const R = 30, C = 2 * Math.PI * R;
  const pct = max > 0 ? Math.max(0, Math.min(1, v / max)) : 0;
  return (
    <span className="ring" role="img" aria-label={label + ': ' + txt}>
      <svg viewBox="0 0 76 76" width="76" height="76">
        <circle cx="38" cy="38" r={R} className="ring-bg" />
        <circle cx="38" cy="38" r={R} className="ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 38 38)" />
        <text x="38" y="43" textAnchor="middle" className={'ring-t' + (txt.length > 4 ? ' sm' : '')}>{txt}</text>
      </svg>
      <span className="muted small">{label}</span>
    </span>
  );
}

function BucketBars({ list }: { list: Bucket[] }) {
  const mx = Math.max(...list.map((b) => b.volume), 1);
  return (
    <div className="bk-wrap">
      <div className="bk" style={{ minWidth: list.length * 30 }}>
        {list.map((b, i) => {
          const full = b.planned != null && b.done >= b.planned;
          const inner = (
            <>
              <span className={'bk-sub' + (full ? ' accent' : '')}>{b.open ? '' : b.sub}</span>
              <span className="bk-bar-box"><span className={'bk-bar' + (b.volume > 0 && (full || b.planned == null) ? ' full' : '') + (b.open ? ' open' : '')} style={{ height: b.open ? 4 : Math.max(4, Math.round((b.volume / mx) * 100)) + '%' }} /></span>
              <span className="bk-label">{b.label}</span>
            </>
          );
          return b.path && !b.open ? <button key={i} className="bk-col" title={fmtVol(b.volume)} onClick={() => nav(b.path!)}>{inner}</button> : <span key={i} className="bk-col" title={fmtVol(b.volume)}>{inner}</span>;
        })}
      </div>
    </div>
  );
}

/** Kalendarz miesiąca: dni z treningiem wyróżnione, dotknięcie otwiera trening. */
function MonthCal({ r }: { r: Report }) {
  const first = toDate(r.p.from);
  const lead = (first.getDay() + 6) % 7;
  const n = toDate(r.p.to).getDate();
  const byDay = new Map(r.sessions.map((s) => [s.day, s]));
  const today = todayStr();
  return (
    <div className="cal">
      {['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'].map((d) => <span key={d} className="cal-h muted tiny">{d}</span>)}
      {Array.from({ length: lead }, (_, i) => <span key={'e' + i} />)}
      {Array.from({ length: n }, (_, i) => {
        const day = r.p.from.slice(0, 8) + String(i + 1).padStart(2, '0');
        const s = byDay.get(day);
        return s ? <button key={day} className={'cal-d on' + (s.records.length ? ' rec' : '')} title={s.w.name} onClick={() => nav('workout/' + s.w.id)}>{i + 1}</button>
          : <span key={day} className={'cal-d' + (day === today ? ' today' : '') + (day > today ? ' future' : '')}>{i + 1}</span>;
      })}
    </div>
  );
}

/** Rok jako siatka dni (kolumny = tygodnie): im więcej serii, tym jaśniej. */
function YearMap({ r }: { r: Report }) {
  const sets = new Map<string, number>();
  r.sessions.forEach((s) => sets.set(s.day, (sets.get(s.day) ?? 0) + s.sets));
  const mx = Math.max(...sets.values(), 1);
  const start = addDays(r.p.from, -((toDate(r.p.from).getDay() + 6) % 7));
  const weeks: string[][] = [];
  for (let d = start; d <= r.p.to; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
  return (
    <div className="bk-wrap">
      <div className="ymap">
        {weeks.map((w, i) => {
          const m = w.find((d) => d.slice(8) === '01' && d >= r.p.from && d <= r.p.to);
          return (
            <span key={i} className="ymap-col">
              <span className="ymap-m muted tiny">{m ? MON[Number(m.slice(5, 7)) - 1] : ''}</span>
              {w.map((d) => {
                const n = sets.get(d) ?? 0;
                const out = d < r.p.from || d > r.p.to;
                return <i key={d} title={out ? undefined : fmtD(d, true) + (n ? ': ' + n + ' serii' : '')} className={out ? 'out' : n ? 'l' + Math.min(4, 1 + Math.floor((n / mx) * 3.99)) : ''} />;
              })}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function CopySheet({ data, r, onClose }: { data: AllData; r: Report; onClose: () => void }) {
  const [o, setO] = useState<TextOpts>({ plan: r.p.open, sets: r.p.kind === 'week', allRecords: false });
  const [copied, setCopied] = useState(false);
  const text = useMemo(() => reportText(data, r, o), [data, r, o]);
  const doCopy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  const opt = (k: keyof TextOpts, l: string, s: string) => (
    <label className="check-row">
      <input type="checkbox" checked={!!o[k]} onChange={(e) => setO({ ...o, [k]: e.target.checked })} />
      <span className="col"><span className="strong small">{l}</span><span className="muted small">{s}</span></span>
    </label>
  );
  return (
    <Sheet title="Kopiuj dla AI" onClose={onClose} wide>
      <span className="muted small">Raport „{r.p.label}” jako tekst do wklejenia w czat z AI. Dołącz, co potrzebne:</span>
      <div className="col">
        {opt('plan', 'Obecny plan i progresja', 'Ćwiczenia z celem na dziś i zasadami progresji (aktywny cykl).')}
        {opt('sets', 'Wszystkie serie z okresu', 'Każda seria każdego treningu. Przy długich okresach tekst będzie długi.')}
        {opt('allRecords', 'Rekordy wszech czasów', 'Rekord ×1, rekord w serii i szacowany 1RM każdego ćwiczenia.')}
      </div>
      <pre className="mono">{text}</pre>
      <div className="row between gap-s">
        <span className="muted small">{num(Math.round(text.length / 100) / 10)} tys. znaków</span>
        <button className="btn primary" onClick={doCopy}>{copied ? 'Skopiowano ✓' : 'Kopiuj tekst'}</button>
      </div>
    </Sheet>
  );
}

void dayOf; void cyclePeriod; void monthPeriod; void weekPeriod; void yearPeriod;
