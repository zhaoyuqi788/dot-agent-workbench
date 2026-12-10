import { ChartNoAxesColumnIncreasing } from 'lucide-react';
import { useEffect, useState } from 'react';

export function ObservabilityEntry({ owner }: { owner: string }) {
  const [access, setAccess] = useState<'pending' | 'hidden' | 'reviewer'>('pending');
  useEffect(() => {
    const lifecycle = new AbortController();
    let fetching = false;
    async function refresh() {
      if (fetching) return;
      fetching = true;
      try {
        const response = await fetch('/ops/api/bootstrap', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: AbortSignal.any([lifecycle.signal, AbortSignal.timeout(15000)]),
        });
        const grant = response.ok ? await response.json() : null;
        if (!lifecycle.signal.aborted)
          setAccess(grant?.owner === owner && grant.reviewer === true ? 'reviewer' : 'hidden');
      } catch {
        if (!lifecycle.signal.aborted) setAccess('hidden');
      } finally {
        fetching = false;
      }
    }
    void refresh();
    const whenVisible = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('masteragent:ops', whenVisible);
    window.addEventListener('focus', whenVisible);
    document.addEventListener('visibilitychange', whenVisible);
    return () => {
      lifecycle.abort();
      window.removeEventListener('masteragent:ops', whenVisible);
      window.removeEventListener('focus', whenVisible);
      document.removeEventListener('visibilitychange', whenVisible);
    };
  }, [owner]);
  const allowed = access === 'reviewer';
  return (
    <a
      className="wb-ops-entry"
      data-ops-entry="true"
      data-ops-access={access}
      hidden={!allowed}
      href={allowed ? '/ops/' : undefined}
      aria-label="运营观察台"
      title="运营观察台"
    >
      <ChartNoAxesColumnIncreasing size={17} aria-hidden="true" />
    </a>
  );
}
