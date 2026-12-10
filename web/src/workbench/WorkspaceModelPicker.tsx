import { Cpu } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { accountRequest, type AccountSession } from '../protocol/accountSession';
import './workspace-model-picker.css';

interface Choice {
  preferred: string;
  effective: string;
  forced_until: number | null;
  models: { id: string; name: string }[];
}
const displayName = (model: Choice['models'][number]) => model.name;
export function WorkspaceModelPicker({ session }: { session: AccountSession }) {
  const [choice, setChoice] = useState<Choice>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mutation = useRef(0);
  const descriptionId = useId();
  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    async function refresh() {
      if (document.hidden || inFlight || mutation.current % 2) return;
      const version = mutation.current;
      inFlight = true;
      try {
        const value = await accountRequest<Choice>(
          '/api',
          '/master/model',
          session,
          undefined,
          controller.signal,
        );
        if (!controller.signal.aborted && version === mutation.current) {
          setChoice(value);
          setError('');
        }
      } catch {
        if (!controller.signal.aborted && version === mutation.current) setError('模型状态读取失败');
      } finally {
        inFlight = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [session]);
  const forced = !!choice?.forced_until && choice.forced_until > Date.now();
  const current = choice?.models.find((m) => m.id === choice.effective);
  const index = choice?.models.findIndex((m) => m.id === choice.effective) ?? -1;
  const next =
    choice && choice.models.length > 1 ? choice.models[(index + 1) % choice.models.length] : undefined;
  const disabled = busy || forced || !next;
  async function choose() {
    if (disabled || !next || mutation.current % 2) return;
    mutation.current++;
    setBusy(true);
    setError('');
    try {
      setChoice(await accountRequest<Choice>('/api', '/master/model', session, { model: next.id }));
    } catch {
      setError('模型切换失败，请重试');
    } finally {
      mutation.current++;
      setBusy(false);
    }
  }
  const action = busy
    ? '正在切换模型'
    : forced
      ? '模型暂不可用'
      : next
        ? '点击切换到 ' + displayName(next)
        : choice
          ? ''
          : '正在读取模型';
  const hint = [current && '当前使用 ' + displayName(current), error, action].filter(Boolean).join('。');
  return (
    <div className="wb-model-picker">
      <button
        type="button"
        className="wb-model-toggle"
        aria-label="工作台模型"
        aria-describedby={descriptionId}
        aria-disabled={disabled}
        aria-busy={busy || (!choice && !error)}
        title={hint}
        onClick={() => void choose()}
      >
        <span className="wb-model-mark" aria-hidden="true">
          <Cpu size={20} />
        </span>
      </button>
      <span id={descriptionId} role="status" className="wb-model-hint" data-warning={!!error || forced}>
        {hint}
      </span>
    </div>
  );
}
