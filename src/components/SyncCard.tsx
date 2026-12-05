import { useState } from 'react';
import { fmtD } from '../logic';
import { resolveFirst, sendCode, signOut, syncConfigured, syncNow, useSync, verifyCode } from '../sync';

/** Logowanie i stan synchronizacji między Twoimi urządzeniami. */
export default function SyncCard() {
  const s = useSync();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  if (!syncConfigured) {
    return (
      <section className="card pad col gap">
        <span className="strong">Synchronizacja urządzeń</span>
        <span className="muted small">Nieskonfigurowana. Ustaw VITE_SUPABASE_URL i VITE_SUPABASE_ANON_KEY (instrukcja w README), a pojawi się tu logowanie.</span>
      </section>
    );
  }
  if (!s.session) {
    return (
      <form className="card pad col gap" onSubmit={async (e) => {
        e.preventDefault();
        if (!sent) { if (await sendCode(email.trim())) setSent(true); } else verifyCode(email.trim(), code);
      }}>
        <span className="strong">Konto i synchronizacja</span>
        <span className="muted small">Zaloguj się mailem, bez hasła: dostaniesz link (albo kod). Pierwsze logowanie zakłada konto. Na każdym swoim urządzeniu zaloguj się tym samym mailem, a dane będą wszędzie te same. Twoje dane widzisz tylko Ty.</span>
        <label className="field"><span className="label">E-mail</span><input className="input" type="email" autoComplete="email" value={email} disabled={sent} onChange={(e) => setEmail(e.target.value)} /></label>
        {sent && (
          <label className="field"><span className="label">Kod z maila (jeśli jest)</span>
            <input className="input code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={code} autoFocus onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
        )}
        {s.info && <span className="accent small">{s.info}</span>}
        {s.error && <span className="warn small">{s.error}</span>}
        <button className="btn primary" type="submit" disabled={s.busy || !email.includes('@') || (sent && code.length < 6)}>{sent ? 'Zaloguj kodem' : 'Wyślij link logowania'}</button>
        {sent && (
          <div className="row gap wrap">
            <button type="button" className="btn ghost sm" disabled={s.busy} onClick={() => sendCode(email.trim())}>Wyślij ponownie</button>
            <button type="button" className="btn ghost sm" onClick={() => { setSent(false); setCode(''); }}>Zmień e-mail</button>
          </div>
        )}
      </form>
    );
  }
  return (
    <section className="card pad col gap">
      <span className="strong">Konto i synchronizacja</span>
      <span className="muted small">Zalogowano: {s.session.user.email}</span>
      {s.needsChoice ? (
        <div className="col gap-s">
          <span className="small">Masz dane i na tym urządzeniu, i w chmurze. Skąd je wziąć?</span>
          <button className="btn primary" onClick={() => resolveFirst('cloud')}>Pobierz z chmury (zastąpi dane na tym urządzeniu)</button>
          <button className="btn ghost" onClick={() => { if (window.confirm('Na pewno? Dane w chmurze zostaną zastąpione danymi z tego urządzenia.')) resolveFirst('local'); }}>Wyślij z tego urządzenia (zastąpi chmurę)</button>
        </div>
      ) : (
        <span className="small">{s.busy ? 'Synchronizuję…' : s.lastAt ? 'Ostatnia synchronizacja: ' + fmtD(s.lastAt) + ', ' + new Date(s.lastAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : 'Jeszcze nie zsynchronizowano'}</span>
      )}
      {s.error && <span className="warn small">{s.error}</span>}
      <div className="row gap wrap">
        <button className="btn sm" disabled={s.busy || s.needsChoice} onClick={() => syncNow()}>Synchronizuj teraz</button>
        <button className="btn ghost sm" onClick={() => { if (window.confirm('Wylogować? Dane zostaną w chmurze, a z tego urządzenia znikną, dopóki znów się nie zalogujesz.')) signOut(); }}>Wyloguj</button>
      </div>
    </section>
  );
}
