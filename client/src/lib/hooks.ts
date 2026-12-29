import { useCallback, useEffect, useState } from 'react';
import { useStore } from './store';

export function useSize(): [(el: HTMLElement | null) => void, { w: number; h: number }] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [size, set] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    const read = () => set({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [useCallback((e) => setEl(e), []), size];
}

export function useMedia(query: string): boolean {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = () => set(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [query]);
  return on;
}

/** Whole seconds until a moment on the SERVER's clock. */
export function useCountdown(endsAt: number | null | undefined): number {
  const offset = useStore((s) => s.clockOffset);
  const calc = () => (endsAt ? Math.max(0, Math.ceil((endsAt - Date.now() - offset) / 1000)) : 0);
  const [n, set] = useState(calc);
  useEffect(() => {
    set(calc());
    if (!endsAt) return;
    const t = setInterval(() => set(calc()), 200);
    return () => clearInterval(t);
  }, [endsAt, offset]);
  return n;
}

export const fmt = (n: number) => Math.round(n).toLocaleString('en-IN');
