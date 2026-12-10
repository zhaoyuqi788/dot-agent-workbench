type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);

export function readFlowSession(storage: Storage, owner: string) {
  const key = `dot-workspace-flow:${encodeURIComponent(owner)}`;
  let value: { id?: unknown; handled?: unknown } = {};
  try {
    value = JSON.parse(storage.getItem(key) || '{}') || {};
  } catch {}
  const id = validId(value.id) ? value.id : crypto.randomUUID();
  const handled = new Set<string>(
    Array.isArray(value.handled) ? value.handled.filter(validId).slice(-1000) : [],
  );
  const save = () => {
    try {
      storage.setItem(key, JSON.stringify({ id, handled: [...handled].slice(-1000) }));
    } catch {}
  };
  save();
  return {
    id,
    handled,
    mark(messageId: string) {
      handled.add(messageId);
      save();
    },
  };
}
