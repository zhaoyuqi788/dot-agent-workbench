import { ModuleOutlet } from './ModuleOutlet';
import { modulePages } from '../../../core/master/module-contract';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ObservabilityEntry } from './ObservabilityEntry';
import { observeWorkbench } from './observe';
import { WorkspaceModelPicker } from './WorkspaceModelPicker';
import { X } from 'lucide-react';
import { request, type AccountSession } from '../protocol/accountSession';
import { FloatingPet } from '../companion/FloatingPet';
import { usePetMenu } from '../companion/PetStudio';
import { WorkbenchShell } from './WorkbenchShell';
import { HomePage } from './HomePage';
import { ConversationPane } from './ConversationPane';
import { PluginPage } from './PluginPage';
import { History } from './History';
import { readPage, applyPageAction, type PluginBridge, type State, type Run, type Manifest } from './host';
import { readFlowSession } from './flow-session';
import { animateFields, flowOperationId } from './flow-execution';
import dialogCover from '../art/conversation.jpg';
import petCover from '../art/companion.jpg';
import historyCover from '../art/history.jpg';

const builtin = [
  {
    id: 'dialog',
    title: 'DOT 对话',
    description: '和主 Agent 聊聊，让它帮你操作当前页面。',
    image: dialogCover,
  },
  {
    id: 'pets',
    title: '宠物工坊',
    description: '选择工作伙伴，为它取名、换画风或设计新形象。',
    image: petCover,
  },
  {
    id: 'history',
    title: '任务记录',
    description: '查看最近的对话、模块任务和执行结果。',
    image: historyCover,
  },
];
const blankBridge = (): PluginBridge => ({ ready: true, selection: [], fields: () => ({}) });
export function Workbench({
  session,
  initial,
  logout,
}: {
  session: AccountSession;
  initial: State;
  logout(): void;
}) {
  useEffect(() => observeWorkbench(session.user.id), [session.user.id]);
  const [voiceButton, setVoiceButton] = useState<HTMLDivElement | null>(null),
    [voicePanel, setVoicePanel] = useState<HTMLDivElement | null>(null);
  const [data, setData] = useState(initial),
    [page, setPage] = useState('home'),
    [parent, setParent] = useState<Run | null>(null);
  const [collapsed, collapse] = useState(true),
    [pending, setPending] = useState(''),
    [error, setError] = useState('');
  const [detail, setDetail] = useState<Run | null>(null);
  const pet = usePetMenu(),
    active = useRef(true),
    busy = useRef(false),
    rev = useRef(0),
    userEdits = useRef(0),
    at = useRef('home');
  const bridge = useRef<PluginBridge>(blankBridge());
  const flow = useMemo(() => readFlowSession(sessionStorage, session.user.id), [session.user.id]);
  const refresh = async () => {
    const next = await request<State>('/api/workbench');
    if (active.current) setData(next);
  };
  useEffect(() => {
    const changed = (e: Event) => {
      if (e.isTrusted && (e.target as Element)?.closest?.('.wb-page,dialog,.wb-topbar')) {
        rev.current++;
        userEdits.current++;
      }
    };
    active.current = true;
    const events = new EventSource('/api/master/events?account_id=' + encodeURIComponent(session.user.id));
    events.onmessage = () => {
      if (!busy.current) void refresh().catch(() => {});
    };
    events.addEventListener('update', (event) => {
      if ((event as MessageEvent).data === 'pets') window.dispatchEvent(new Event('dot:pets'));
    });

    document.addEventListener('pointerdown', changed, true);
    document.addEventListener('input', changed, true);
    const dialogChanges = new MutationObserver((records) => {
      if (
        records.some(
          (r) =>
            r.target instanceof HTMLDialogElement ||
            [...r.addedNodes, ...r.removedNodes].some(
              (n) => n instanceof HTMLElement && (n.matches('dialog') || n.querySelector('dialog')),
            ),
        )
      )
        rev.current++;
    });
    dialogChanges.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    });
    return () => {
      active.current = false;
      events.close();
      dialogChanges.disconnect();
      document.removeEventListener('pointerdown', changed, true);
      document.removeEventListener('input', changed, true);
    };
  }, []);
  function open(id: string, previous: Run | null = null) {
    if (id === 'dialog') {
      collapse(false);
      return;
    }
    if (id === 'pets') {
      pet.open();
      return;
    }
    if (
      id !== 'home' &&
      id !== 'history' &&
      !data.modules.some((m) => modulePages(m).some((p) => p.id === id))
    )
      throw new Error('当前账号没有这个页面。');
    if (at.current !== id || previous) {
      rev.current++;
      at.current = id;
      bridge.current = blankBridge();
      bridge.current.ready = !data.modules.some((m) => modulePages(m).some((p) => p.id === id));
    }
    setParent(previous);
    setPage(id);
    setDetail(null);
  }
  const viewReady = useCallback(() => {
    rev.current++;
  }, []);
  const snapshot = () =>
    readPage(
      document.querySelector('.pet-dialog[open]') ? 'pets' : at.current,
      flow.id,
      rev.current,
      bridge.current,
    );
  async function perform(args: Record<string, unknown>) {
    try {
      const result = await request<Run>('/api/runs', { requestId: crypto.randomUUID(), ...args });
      await refresh();
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败。');
      return undefined;
    }
  }
  async function send(text: string, onReply?: (reply: string) => void) {
    if (busy.current) return false;
    busy.current = true;
    setPending(text);
    setError('');
    let accepted = false;
    let spokenReply = '';
    try {
      let previous: Run | undefined;
      for (let step = 0; step < 6; step++) {
        const workspace = snapshot();
        const module = data.modules.find((item) => modulePages(item).some((p) => p.id === workspace.page));
        const result: Run = await request('/api/runs', {
          requestId: previous ? await flowOperationId(previous.id, 'next') : crypto.randomUUID(),
          source: 'dot',
          text,
          workspace,
          moduleId: module?.id || null,
          parentRunId: parent?.id || null,
          fields: module ? bridge.current.fields(text) : {},
          selection: bridge.current.selection,
          ...(previous && { after: previous.id }),
        });
        accepted = true;
        if (result.answer) spokenReply = result.answer;
        const actions = result.plan?.routing.ui_actions || [];
        if (!actions.length || !active.current) break;
        if (flow.handled.has(result.id)) break;
        flow.mark(result.id);
        let status = 'applied',
          detail = '已应用页面动作。';
        try {
          if (rev.current !== workspace.revision || result.plan.revision !== workspace.revision)
            throw new Error('页面已变化，请重新确认。');
          const edits = userEdits.current;
          const check = () => {
            if (!active.current || result.plan.session !== flow.id || edits !== userEdits.current)
              throw new Error('页面已变化，请重新确认。');
          };
          check();
          await animateFields(
            actions,
            (action) => {
              applyPageAction(action, open, bridge.current);
            },
            check,
            { stepDelayMs: 0, characterDelayMs: 0 },
          );
        } catch (e) {
          status = 'failed';
          detail = e instanceof Error ? e.message : '执行失败。';
          setError(detail);
          spokenReply = detail;
        }
        await request('/api/runs/' + result.id + '/result', {
          session: flow.id,
          result: { reply_id: result.id, status, detail },
        });
        if (status === 'failed' || result.plan.routing.flow?.status !== 'continue') break;
        previous = result;
      }
      await refresh();
      if (spokenReply) onReply?.(spokenReply);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : '接收状态待核对。');
      await refresh().catch(() => {});
      return accepted;
    } finally {
      busy.current = false;
      if (active.current) setPending('');
    }
  }
  function openRun(run: Run) {
    setDetail(run);
  }
  const modules = data.modules;
  const selected = modules.find((item) => modulePages(item).some((p) => p.id === page));
  const pinned = selected && parent?.version ? { ...selected, version: parent.version } : selected;
  function nativeInput(module: Manifest, slot = 'workspace') {
    return {
      session,
      slot,
      page,
      navigate: open,
      model: { navigate: open },
      master: { runs: data.history },
      run: async (content: string, version = module.version) =>
        !!(await perform({
          source: 'page',
          moduleId: module.id,
          actionId: 'execute',
          expectedVersion: version,
          text: content,
          parentRunId: parent?.id || null,
        })),
    };
  }
  const entries = [...builtin, ...modules].map((m) => ({
    ...m,
    version: 'version' in m ? m.version : '1.0.0',
    protocol: 1,
    slot: 'workspace' as const,
    theme: 'blue' as const,
    routing: '',
    image:
      'image' in m
        ? m.image
        : m.assets.includes('cover.webp')
          ? '/plugins/' + m.id + '/' + m.version + '/cover.webp'
          : undefined,
  }));
  const recent = (
    <>
      {modules
        .filter((m) => m.native && m.homePanel)
        .map((m) => (
          <ModuleOutlet key={m.id + '/' + m.version} module={m} input={nativeInput(m, 'home')} />
        ))}
      <History runs={data.history} show={() => open('history')} open={openRun} />
    </>
  );
  return (
    <WorkbenchShell
      page={page}
      modules={[...builtin, ...modules]}
      openPage={open}
      logout={logout}
      name={session.user.username}
      collapsed={collapsed}
      resultId={detail?.id || parent?.id}
      chatOpen={!collapsed}
      tools={
        <>
          <ObservabilityEntry owner={session.user.id} />
          <WorkspaceModelPicker session={session} />
        </>
      }
      conversation={
        <ConversationPane
          owner={session.user.id}
          expanded={!collapsed}
          onCollapse={() => collapse(true)}
          contextLabel={selected?.title || (page === 'history' ? '任务记录' : '工作台')}
          runs={data.history}
          pending={pending}
          error={error}
          onSend={send}
          voiceButton={voiceButton}
          voicePanel={voicePanel}
          onVoiceTurn={async (text) => {
            let reply = '';
            const accepted = await send(text, (value) => {
              reply = value;
            });
            if (!accepted || !reply) throw Error('请查看对话中的工作台回执。');
            return reply;
          }}
        />
      }
      launcher={
        <FloatingPet
          owner={session.user.id}
          celebration={null}
          waiting={!!pending}
          error={!!error}
          onOpen={() => collapse(false)}
          onVoiceButton={setVoiceButton}
          onVoicePanel={setVoicePanel}
        />
      }
    >
      {page === 'home' && <HomePage entries={entries} ready onEntry={open} recent={recent} />}
      {page === 'history' && (
        <div className="wb-home">
          <History full runs={data.history} show={() => {}} open={openRun} />
        </div>
      )}
      {pinned?.native && (
        <section className="wb-home">
          <ModuleOutlet
            key={pinned.id + '/' + pinned.version + '/' + page}
            module={pinned}
            onReady={() => {
              bridge.current.ready = true;
            }}
            input={nativeInput(pinned)}
          />
        </section>
      )}
      {selected && !selected.native && (
        <PluginPage
          key={selected.id}
          module={selected}
          parent={parent}
          bridge={bridge}
          perform={perform}
          onView={viewReady}
        />
      )}
      {error && collapsed && (
        <p role="alert" className="wb-workspace-notice">
          {error}
        </p>
      )}
      {detail && (
        <Info close={() => setDetail(null)} title="任务详情">
          {
            <>
              <h3>{detail?.prompt}</h3>
              <p>{detail?.answer || '等待执行回执。'}</p>
              {detail?.module && detail.status === 'done' && (
                <button className="button primary" onClick={() => open(detail!.module!, detail)}>
                  继续此版本的任务
                </button>
              )}
            </>
          }
        </Info>
      )}
    </WorkbenchShell>
  );
}
function Info({ title, children, close }: { title: string; children: React.ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className="info-dialog" onCancel={close} aria-label={title}>
      <button className="icon-button" aria-label="关闭" onClick={close}>
        <X size={17} />
      </button>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}
