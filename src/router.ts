import { useEffect, useState } from 'react';

/** Prosty router na hashu: #/ekran/param. Działa na GitHub Pages bez konfiguracji serwera. */
export function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => { setR(read()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}

export const nav = (path: string) => { location.hash = '#/' + path.replace(/^\//, ''); };
export const back = (fallback = '') => {
  if (history.length > 1) history.back();
  else nav(fallback);
};
