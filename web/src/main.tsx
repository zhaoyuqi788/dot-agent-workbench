import './protocol/module-runtime';
import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { request } from './protocol/accountSession';
import './theme.css';
import './workbench/workbench.css';
import { PetStudioProvider } from './companion/PetStudio';
import { Workbench } from './workbench/Workbench';
import type { State } from './workbench/host';
import './workbench/blue.css';

function App() {
  const [state, setState] = useState<State | null>(null),
    [ready, setReady] = useState(false),
    [demo, setDemo] = useState(false),
    [error, setError] = useState('');
  const opsLogin = new URLSearchParams(location.search).get('return_to') === 'ops';
  async function load(auto: boolean) {
    try {
      const session = await request('/api/session');
      setDemo(session.demo);
      if (opsLogin) {
        setState(null);
        return;
      }
      if (!session.account && auto && session.demo) await request('/api/demo', {});
      else if (!session.account) {
        setState(null);
        return;
      }
      setState(await request('/api/workbench'));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法连接工作台。');
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    void load(!opsLogin && !sessionStorage.getItem('dot-signed-out'));
  }, []);
  const session = useMemo(
    () => state && { user: { id: state.account.id, username: state.account.label } },
    [state?.account.id],
  );
  if (state && session)
    return (
      <PetStudioProvider key={session.user.id} session={session} enabled allowWelcome>
        <Workbench
          session={session}
          initial={state}
          logout={async () => {
            await request('/api/logout', {});
            sessionStorage.setItem('dot-signed-out', '1');
            setState(null);
          }}
        />
      </PetStudioProvider>
    );
  if (!ready)
    return (
      <main className="signin">
        <p>正在打开工作台…</p>
      </main>
    );
  return (
    <main className="signin">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          try {
            await request('/api/login', { name: form.get('name'), secret: form.get('secret') });
            sessionStorage.removeItem('dot-signed-out');
            if (opsLogin) {
              location.replace('/ops/');
              return;
            }
            await load(false);
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <h1>Master Agent</h1>
        <p>登录工作台</p>
        <label>
          账号
          <input name="name" autoComplete="username" required />
        </label>
        <label>
          访问密钥
          <input name="secret" type="password" autoComplete="current-password" required />
        </label>
        <button type="submit">登录</button>
        {demo && !opsLogin && (
          <button
            type="button"
            onClick={() => {
              sessionStorage.removeItem('dot-signed-out');
              void load(true);
            }}
          >
            进入体验空间
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </form>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
