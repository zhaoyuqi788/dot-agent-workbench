import { VoiceControls } from '../voice/VoiceControls';
import { useContext, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, ChevronDown, History, PanelLeftClose } from 'lucide-react';
import { PetAppearanceContext } from '../companion/petAppearance';
import { SheepSprite } from '../companion/SheepSprite';
import { defaultPetName } from '../../../core/pets/pet-name';
import type { Run } from './host';

export function ConversationPane({
  owner,
  expanded,
  onCollapse,
  contextLabel,
  runs,
  pending,
  error,
  onSend,
  onVoiceTurn,
  voiceButton,
  voicePanel,
}: {
  owner: string;
  expanded: boolean;
  onCollapse(): void;
  contextLabel: string;
  runs: Run[];
  pending: string;
  error: string;
  onSend(text: string): Promise<boolean>;
  onVoiceTurn(text: string): Promise<string>;
  voiceButton: HTMLElement | null;
  voicePanel: HTMLElement | null;
}) {
  const [composerPanel, setComposerPanel] = useState<HTMLDivElement | null>(null);
  const pet = useContext(PetAppearanceContext);
  const petName = pet.name ?? defaultPetName;
  const draftKey = `dot-chat-draft:${encodeURIComponent(owner)}`;
  const [draft, setDraft] = useState(() => {
    try {
      return sessionStorage.getItem(draftKey) || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey, draft);
    } catch {}
  }, [draftKey, draft]);
  const [showOlder, setShowOlder] = useState(false);
  const [petting, setPetting] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const userScrollUntil = useRef(0);
  const messages = runs.filter((run) => run.source === 'dot');
  const cutoff = Date.now() - 7 * 86400000;
  const older = messages.filter((item) => item.created < cutoff);
  const visible = showOlder ? messages : messages.filter((item) => item.created >= cutoff);
  const waiting = Boolean(pending);
  useEffect(() => {
    if (follow.current) scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: 'auto' });
  }, [runs, pending, visible.length]);
  useEffect(() => {
    if (!scroll.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (follow.current) scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: 'auto' });
    });
    observer.observe(scroll.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!petting) return;
    const timer = setTimeout(() => setPetting(false), 2600);
    return () => clearTimeout(timer);
  }, [petting]);
  async function send(event: FormEvent) {
    event.preventDefault();
    const sent = draft.trim();
    if (!sent || waiting) return;
    follow.current = true;
    if (await onSend(sent)) setDraft((current) => (current.trim() === sent ? '' : current));
  }
  return (
    <aside
      id="workbench-conversation"
      className="wb-conversation"
      aria-label={`${petName}常驻对话`}
      hidden={!expanded}
    >
      <header className="wb-companion-header">
        <button className="wb-sheep" aria-label={'摸摸' + petName} onClick={() => setPetting(true)}>
          <SheepSprite
            appearance={pet}
            pose={waiting ? 'thinking' : petting ? 'love' : 'awake'}
            animated={expanded}
            followPointer={expanded}
          />
        </button>
        <div>
          <strong title={petName}>{petName}</strong>
          {waiting && (
            <span>
              <i />
              正在处理，接着聊也可以
            </span>
          )}
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="收起对话"
          title="收起为可拖动的宠物"
          onClick={onCollapse}
        >
          <PanelLeftClose size={17} />
        </button>
      </header>
      <div className="wb-page-context">
        <span>正在一起看</span>
        <strong>{contextLabel}</strong>
      </div>
      <div
        className="wb-transcript"
        ref={scroll}
        role="log"
        aria-label="连续对话"
        aria-live="polite"
        onWheel={() => {
          userScrollUntil.current = Date.now() + 1000;
        }}
        onPointerDown={() => {
          userScrollUntil.current = Date.now() + 1000;
        }}
        onKeyDown={() => {
          userScrollUntil.current = Date.now() + 1000;
        }}
        onScroll={() => {
          const el = scroll.current;
          if (el && Date.now() < userScrollUntil.current)
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
        }}
      >
        {older.length > 0 && (
          <button className="wb-history" onClick={() => setShowOlder(!showOlder)}>
            <History size={14} />
            {showOlder ? '只显示最近一周' : '展开一周前的对话'}
            <ChevronDown size={13} />
          </button>
        )}
        {!messages.length && (
          <div className="wb-chat-empty">
            <p>从哪里开始？</p>
            <span>可以让我打开右侧页面、整理需求，或者接着上次的工作。</span>
          </div>
        )}
        {visible.map((item) => (
          <div key={item.id}>
            {!item.followup && (
              <article className="studio-message user">
                <strong>我</strong>
                <p>{item.prompt}</p>
              </article>
            )}
            <article className="studio-message">
              <strong>{petName}</strong>
              <p>{item.answer || '正在处理…'}</p>
            </article>
          </div>
        ))}
        {pending && (
          <article className="studio-message user">
            <strong>我</strong>
            <p>{pending}</p>
          </article>
        )}
      </div>
      <div className="wb-chat-footer">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="wb-voice-status" ref={setComposerPanel} />
        <form className="wb-composer" onSubmit={send}>
          <label className="sr-only" htmlFor="workbench-message">
            发送消息
          </label>
          <textarea
            id="workbench-message"
            value={draft}
            maxLength={60000}
            rows={3}
            placeholder={`和${petName}聊聊，也可以让我操作右侧…`}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div>
            <span>{waiting ? '正在处理…' : 'Shift + Enter 换行'}</span>
            <div className="wb-voice-buttons">
              <VoiceControls
                owner={owner}
                expanded={expanded}
                waiting={waiting}
                petName={petName}
                dockButton={voiceButton}
                dockPanel={voicePanel}
                composerPanel={composerPanel}
                insert={(text) =>
                  setDraft((old) => (old.trimEnd() + (old.trim() ? '\n' : '') + text).slice(0, 60000))
                }
                reply={onVoiceTurn}
              />
              <button aria-label="发送消息" disabled={!draft.trim() || waiting}>
                <ArrowUp size={18} />
              </button>
            </div>
          </div>
        </form>
      </div>
    </aside>
  );
}
