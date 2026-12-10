import { createContext, useContext, useEffect, useState } from 'react';

export const SheepMotionContext = createContext(true);

export function useSheepMotion(enabled = true) {
  const allowed = useContext(SheepMotionContext);
  const [available, setAvailable] = useState(
    () =>
      typeof document !== 'undefined' &&
      !document.hidden &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setAvailable(!document.hidden && !media?.matches);
    update();
    media?.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      media?.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return enabled && allowed && available;
}
