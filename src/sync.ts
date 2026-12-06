import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { ALL_TABLES, db, seedRows } from './db';
import { nav } from './router';

/**
 * Synchronizacja z Supabase (tylko dla Ciebie, po zalogowaniu).
 * Aplikacja dalej działa offline na lokalnej bazie; w tle:
 *  - wysyła wiersze zmienione lokalnie (pole _u = czas zmiany) i usunięte (lista w localStorage),
 *  - pobiera zmiany z serwera zapisane od ostatniej synchronizacji.
 * Konflikt: wygrywa niewysłana zmiana z tego urządzenia, w pozostałych przypadkach ostatni zapis.
 */

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const syncConfigured = !!(URL && KEY);
export const supabase: SupabaseClient | null = syncConfigured ? createClient(URL!, KEY!) : null;

type Tbl = (typeof ALL_TABLES)[number];
const LS = { push: 'sync-last-push', pull: 'sync-last-pull', dead: 'sync-deleted', user: 'sync-user', at: 'sync-at', owner: 'sync-owner' };

// ---------- śledzenie zmian lokalnych ----------
let applyingRemote = false;
let lastId = 0;
/** Unikalne id między urządzeniami: czas w ms × 1000 + losowa końcówka. */
export function newId() {
  const id = Math.max(Date.now() * 1000 + Math.floor(Math.random() * 1000), lastId + 1);
  lastId = id;
  return id;
}

const readDead = (): { t: Tbl; id: number }[] => { try { return JSON.parse(localStorage.getItem(LS.dead) || '[]'); } catch { return []; } };
const writeDead = (d: { t: Tbl; id: number }[]) => localStorage.setItem(LS.dead, JSON.stringify(d));

for (const t of ALL_TABLES) {
  const table = db.table(t);
  table.hook('creating', function (primKey, obj) {
    if (applyingRemote) return undefined;
    (obj as Record<string, unknown>)._u = Date.now();
    if (primKey === undefined || primKey === null) {
      const id = newId();
      (obj as Record<string, unknown>).id = id;
      scheduleSync();
      return id;
    }
    scheduleSync();
    return undefined;
  });
  table.hook('updating', function () {
    if (applyingRemote) return undefined;
    scheduleSync();
    return { _u: Date.now() };
  });
  table.hook('deleting', function (primKey) {
    if (applyingRemote) return;
    const d = readDead();
    d.push({ t, id: primKey as number });
    writeDead(d);
    scheduleSync();
  });
}

// ---------- stan dla interfejsu ----------
export interface SyncState { session: Session | null; busy: boolean; error: string; info: string; lastAt: string | null; needsChoice: boolean; }
let state: SyncState = { session: null, busy: false, error: '', info: '', lastAt: localStorage.getItem(LS.at), needsChoice: false };
const subs = new Set<(s: SyncState) => void>();
const setState = (p: Partial<SyncState>) => { state = { ...state, ...p }; subs.forEach((f) => f(state)); };
export function useSync() {
  const [s, setS] = useState(state);
  useEffect(() => { subs.add(setS); return () => { subs.delete(setS); }; }, []);
  return s;
}

// ---------- konto ----------
/** Adres powrotu z linku w mailu: ta sama strona apki (np. https://…github.io/gymapp/). */
const appUrl = () => location.origin + location.pathname;
const plError = (m: string) =>
  m === 'Invalid login credentials' ? 'Zły e-mail lub hasło.'
  : m.includes('Signups not allowed') ? 'Rejestracja nowych kont jest wyłączona.'
  : m.includes('rate limit') ? 'Za dużo prób wysłania maila. Spróbuj za kilka minut.'
  : m;

/** Krok 1: wyślij maila z linkiem logowania (i kodem, jeśli szablon go zawiera). Nowy e-mail = nowe konto. */
export async function sendCode(email: string) {
  if (!supabase) return false;
  setState({ error: '', info: '', busy: true });
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: appUrl() } });
  setState({ busy: false });
  if (error) { setState({ error: plError(error.message) }); return false; }
  setState({ info: 'Wysłaliśmy maila na ' + email + '. Kliknij w nim link (otwórz go w tej samej przeglądarce) albo wpisz kod, jeśli jest w mailu.' });
  return true;
}
/** Krok 2: wpisz kod z maila. */
export async function verifyCode(email: string, token: string) {
  if (!supabase) return;
  setState({ error: '', info: '', busy: true });
  const { error } = await supabase.auth.verifyOtp({ email, token: token.replace(/\s/g, ''), type: 'email' });
  setState({ busy: false });
  if (error) setState({ error: /expired|invalid/i.test(error.message) ? 'Kod jest zły albo wygasł. Wyślij nowy.' : plError(error.message) });
}

/** Wyczyść dane z tego urządzenia (zostaje tylko biblioteka startowa). Nie wysyła usunięć do chmury. */
async function clearLocal() {
  applyingRemote = true;
  try {
    await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
      for (const t of ALL_TABLES) await db.table(t).clear();
      const s = seedRows();
      await db.exercises.bulkAdd(s.exercises.map((e) => ({ ...e, _u: 0 })) as never);
      await db.equipment.bulkAdd(s.equipment.map((e) => ({ ...e, _u: 0 })) as never);
    });
  } finally {
    applyingRemote = false;
  }
  writeDead([]);
  [LS.push, LS.pull, LS.user, LS.at, LS.owner].forEach((k) => localStorage.removeItem(k));
  localStorage.removeItem('cycle-selected');
}

/** Wylogowanie: najpierw dośle zmiany, potem czyści to urządzenie, żeby kolejna osoba nie zobaczyła Twoich danych. */
export async function signOut() {
  if (!supabase) return;
  await syncNow();
  if (state.error && !window.confirm('Nie udało się wysłać ostatnich zmian. Wylogować mimo to? Niewysłane zmiany z tego urządzenia przepadną.')) return;
  await supabase.auth.signOut();
  await clearLocal();
  setState({ session: null, lastAt: null, needsChoice: false, error: '', info: '' });
  nav('');
}

// ---------- synchronizacja ----------
let timer: ReturnType<typeof setTimeout> | null = null;
export function scheduleSync(ms = 3000) {
  if (!supabase || !state.session) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; syncNow(); }, ms);
}

const userHasData = async () =>
  (await db.plans.count()) + (await db.workouts.count()) + (await db.measurements.count()) + (await db.cycles.count()) > 0;

/** Pierwsze połączenie urządzenia: decyduje, skąd wziąć dane. */
async function firstSync(uid: string) {
  const { count, error } = await supabase!.from('records').select('id', { count: 'exact', head: true }).eq('deleted', false);
  if (error) throw error;
  if (!count) { await pushAll(uid); return true; } // chmura pusta: wyślij wszystko z tego urządzenia
  if (await userHasData()) { setState({ needsChoice: true }); nav('account'); return false; } // obie strony mają dane: zapytaj
  await replaceLocalWithCloud(uid);
  return true;
}

let running = false;
export async function syncNow() {
  if (!supabase || !state.session || running || !navigator.onLine) return;
  const uid = state.session.user.id;
  running = true;
  setState({ busy: true, error: '' });
  try {
    if (localStorage.getItem(LS.user) !== uid) {
      // dane na tym urządzeniu należą do innego konta: nie mieszamy ich
      const owner = localStorage.getItem(LS.owner);
      if (owner && owner !== uid) await clearLocal();
      if (!(await firstSync(uid))) return;
      localStorage.setItem(LS.user, uid);
      localStorage.setItem(LS.owner, uid);
    }
    await pull();
    await push(uid);
    const at = new Date().toISOString();
    localStorage.setItem(LS.at, at);
    setState({ lastAt: at });
  } catch (e) {
    setState({ error: 'Synchronizacja nie wyszła: ' + ((e as Error).message || String(e)) });
  } finally {
    running = false;
    setState({ busy: false });
  }
}

/** Wybór przy pierwszym połączeniu, gdy dane są i tu, i w chmurze. */
export async function resolveFirst(choice: 'cloud' | 'local') {
  if (!supabase || !state.session) return;
  const uid = state.session.user.id;
  setState({ busy: true, needsChoice: false, error: '' });
  try {
    if (choice === 'cloud') await replaceLocalWithCloud(uid);
    else {
      const { error } = await supabase.from('records').delete().eq('user_id', uid);
      if (error) throw error;
      await pushAll(uid);
    }
    localStorage.setItem(LS.user, uid);
    localStorage.setItem(LS.owner, uid);
  } catch (e) {
    setState({ error: (e as Error).message });
  } finally {
    setState({ busy: false });
  }
  await syncNow();
}

async function upsert(rows: object[]) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase!.from('records').upsert(rows.slice(i, i + 500), { onConflict: 'user_id,tbl,id' });
    if (error) throw error;
  }
}

async function pushAll(uid: string) {
  const rows: object[] = [];
  const now = Date.now();
  for (const t of ALL_TABLES) (await db.table(t).toArray()).forEach((r) => rows.push({ user_id: uid, tbl: t, id: r.id, data: r, deleted: false, updated_at: r._u || now }));
  await upsert(rows);
  writeDead([]);
  localStorage.setItem(LS.push, String(now));
}

async function push(uid: string) {
  const since = Number(localStorage.getItem(LS.push) || 0);
  const startedAt = Date.now();
  const rows: object[] = [];
  let maxU = since;
  for (const t of ALL_TABLES) {
    const changed = await db.table(t).filter((r) => (r._u || 0) > since).toArray();
    changed.forEach((r) => { rows.push({ user_id: uid, tbl: t, id: r.id, data: r, deleted: false, updated_at: r._u }); maxU = Math.max(maxU, r._u); });
  }
  const dead = readDead();
  // wiersz usunięty i dodany na nowo z tym samym id (np. wczytanie kopii JSON) wysyłamy raz, jako istniejący
  const seen = new Set(rows.map((r) => (r as { tbl: string }).tbl + ':' + (r as { id: number }).id));
  for (const d of dead) {
    const key = d.t + ':' + d.id;
    if (seen.has(key)) continue;
    if (await db.table(d.t).get(d.id)) continue; // wiersz znów istnieje: nie kasujemy go w chmurze
    seen.add(key);
    rows.push({ user_id: uid, tbl: d.t, id: d.id, data: null, deleted: true, updated_at: startedAt });
  }
  if (rows.length) await upsert(rows);
  // usunięcia zgłoszone w trakcie wysyłania zostają na następny raz
  writeDead(readDead().slice(dead.length));
  localStorage.setItem(LS.push, String(maxU));
}

interface Rec { tbl: Tbl; id: number; data: Record<string, unknown> | null; deleted: boolean; server_at: string; }

async function fetchSince(since: string | null) {
  const out: Rec[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase!.from('records').select('tbl,id,data,deleted,server_at').order('server_at').range(from, from + 999);
    if (since) q = q.gt('server_at', since);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data as Rec[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function apply(recs: Rec[]) {
  const lastPush = Number(localStorage.getItem(LS.push) || 0);
  const dead = new Set(readDead().map((d) => d.t + ':' + d.id));
  const byTbl = new Map<Tbl, Rec[]>();
  recs.forEach((r) => { if (!ALL_TABLES.includes(r.tbl)) return; if (!byTbl.has(r.tbl)) byTbl.set(r.tbl, []); byTbl.get(r.tbl)!.push(r); });
  applyingRemote = true;
  try {
    await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
      for (const [t, list] of byTbl) {
        const table = db.table(t);
        for (const r of list) {
          if (dead.has(t + ':' + r.id)) continue; // usunąłeś to tutaj, wyślemy usunięcie
          const local = await table.get(r.id);
          if (local && (local._u || 0) > lastPush) continue; // niewysłana zmiana z tego urządzenia wygrywa
          try {
            if (r.deleted) await table.delete(r.id);
            else if (r.data) await table.put({ ...r.data, _u: 0 });
          } catch { /* np. duplikat nazwy sprzętu: pomijamy ten wiersz */ }
        }
      }
    });
  } finally {
    applyingRemote = false;
  }
}

async function pull() {
  const since = localStorage.getItem(LS.pull);
  // mały zapas czasu, żeby nie zgubić zapisów zatwierdzonych równolegle
  const s = since ? new Date(new Date(since).getTime() - 5000).toISOString() : null;
  const recs = await fetchSince(s);
  if (!recs.length) return;
  await apply(recs);
  localStorage.setItem(LS.pull, recs[recs.length - 1].server_at);
}

async function replaceLocalWithCloud(uid: string) {
  void uid;
  const recs = (await fetchSince(null)).filter((r) => !r.deleted);
  applyingRemote = true;
  try {
    await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
      for (const t of ALL_TABLES) await db.table(t).clear();
    });
  } finally {
    applyingRemote = false;
  }
  writeDead([]);
  localStorage.setItem(LS.push, String(Date.now()));
  await apply(recs);
  if (recs.length) localStorage.setItem(LS.pull, recs[recs.length - 1].server_at);
}

// ---------- start ----------
export function initSync() {
  if (!supabase) return;
  // powrót z linku w mailu: supabase-js sam odczyta sesję z adresu (#access_token=…), a my sprzątamy adres
  const fromLink = /access_token=|error_description=/.test(location.hash);
  supabase.auth.getSession().then(({ data }) => {
    setState({ session: data.session });
    if (fromLink) {
      const err = new URLSearchParams(location.hash.slice(1)).get('error_description');
      history.replaceState(null, '', location.pathname + '#/account');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      if (err) setState({ error: /expired|invalid/i.test(err) ? 'Link wygasł albo był już użyty. Wyślij nowy.' : err });
    }
    if (data.session) syncNow();
  });
  supabase.auth.onAuthStateChange((_event, session) => {
    const was = state.session?.user.id;
    setState({ session });
    if (session && session.user.id !== was) syncNow();
  });
  setInterval(() => syncNow(), 60_000);
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
}
