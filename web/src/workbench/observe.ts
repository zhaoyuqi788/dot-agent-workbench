// Record a page or result only after the corresponding workspace is visible.
export function observeWorkbench(owner: string) {
  const lifecycle = new AbortController();
  const bootstrap = fetch('/ops/api/bootstrap', { cache: 'no-store', signal: lifecycle.signal })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  let ready = false,
    lastPage = '',
    lastResult = '',
    frame = 0;
  let queue: Promise<void> = Promise.resolve();
  function send(kind: string, module: string, resource?: string) {
    const id = crypto.randomUUID();
    queue = queue
      .then(async () => {
        const meta = await bootstrap;
        if (lifecycle.signal.aborted || meta?.owner !== owner) return;
        const options = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': meta.csrf },
          credentials: 'same-origin' as const,
          signal: lifecycle.signal,
          body: JSON.stringify({ id, kind, module, resource }),
        };
        const response = await fetch('/ops/api/event', options);
        if (response.status >= 500 && !lifecycle.signal.aborted) await fetch('/ops/api/event', options);
      })
      .catch(() => {});
  }
  function inspect() {
    frame = 0;
    const main = document.querySelector<HTMLElement>('main.wb-page');
    if (!main || document.visibilityState !== 'visible' || !main.getClientRects().length) return;
    const page = document.querySelector('.pet-dialog[open]')
      ? 'pets'
      : main.dataset.opsChat === 'true'
        ? 'chat'
        : main.dataset.opsPage;
    if (!page) return;
    if (!ready) {
      ready = true;
      send('workspace_ready', page);
    }
    if (lastPage !== page) {
      lastPage = page;
      if (page !== 'home') send('module_opened', page);
    }
    const resource = main.dataset.opsResult || '';
    if (resource !== lastResult) {
      lastResult = resource;
      if (resource) send('result_viewed', page, resource);
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(inspect);
  }
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['open', 'data-ops-page', 'data-ops-result', 'data-ops-chat'],
  });
  document.addEventListener('visibilitychange', schedule);
  schedule();
  return () => {
    lifecycle.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', schedule);
  };
}
