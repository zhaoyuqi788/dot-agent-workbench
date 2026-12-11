import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AudioLines, LoaderCircle, Mic, PhoneOff, Square, Volume2 } from 'lucide-react';
import { request } from '../protocol/accountSession';
import { browserRecognition, listenOnce, speak, type VoiceSupport } from './listen';
import { realtime } from './realtime';
import './voice.css';

type Mode = 'dictation' | 'call';
type Phase = 'idle' | 'connecting' | 'listening' | 'processing' | 'thinking' | 'speaking';
type Props = {
  owner: string;
  expanded: boolean;
  waiting: boolean;
  petName: string;
  dockButton: HTMLElement | null;
  dockPanel: HTMLElement | null;
  composerPanel: HTMLElement | null;
  insert: (text: string) => void;
  reply: (text: string) => Promise<string>;
};
export function VoiceControls(props: Props) {
  const { owner, expanded, waiting, petName, dockButton, dockPanel, composerPanel } = props;
  const [support, setSupport] = useState<VoiceSupport | null>(null),
    [mode, setMode] = useState<Mode | null>(null),
    [phase, setPhase] = useState<Phase>('idle'),
    [message, setMessage] = useState(''),
    [partial, setPartial] = useState(''),
    [play, setPlay] = useState<(() => void) | null>(null);
  const lifetime = useRef<AbortController | null>(null),
    finish = useRef<(() => void) | null>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const c = new AbortController();
    const leave = () => {
      lifetime.current?.abort();
    };
    void request<VoiceSupport>('/api/voice/status', undefined, c.signal)
      .then((v) => {
        if (!c.signal.aborted) setSupport(v);
      })
      .catch(() => {
        if (!c.signal.aborted) setMessage('语音设置读取失败，请刷新重试。');
      });
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && lifetime.current) leave();
    };
    window.addEventListener('keydown', escape, true);
    window.addEventListener('pagehide', leave);
    return () => {
      c.abort();
      leave();
      lifetime.current = null;
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('pagehide', leave);
    };
  }, [owner]);
  useEffect(() => {
    if (!expanded && mode === 'dictation') lifetime.current?.abort();
  }, [expanded, mode]);
  async function start(next: Mode) {
    if (!support || lifetime.current || waiting) return;
    const cloud = next === 'call' && support.realtime;
    if (!cloud && !support.transcription && !browserRecognition()) {
      setMessage('此浏览器缺少听写服务，请在部署设置中接入转写。');
      return;
    }
    const c = new AbortController();
    lifetime.current = c;
    const current = () => lifetime.current === c && !c.signal.aborted;
    setMode(next);
    setPhase('connecting');
    setMessage('');
    setPartial('');
    setPlay(null);
    try {
      if (cloud) {
        await realtime(c.signal, {
          state: (s) => {
            if (current()) setPhase(s);
          },
          reply: (text) => latest.current.reply(text),
          audioBlocked: (resume) => {
            if (current()) setPlay(() => resume);
          },
        });
      } else {
        do {
          setPhase('connecting');
          setPartial('');
          const text = await listenOnce(support, c.signal, next === 'call', {
            ready: (stop) => {
              if (current()) {
                finish.current = stop;
                setPhase('listening');
              }
            },
            partial: (t) => {
              if (current()) setPartial(t);
            },
            processing: () => {
              if (current()) {
                finish.current = null;
                setPhase('processing');
              }
            },
          });
          if (!current()) break;
          finish.current = null;
          if (!text) {
            setMessage('没有听到清晰的语音，可以再试一次。');
            break;
          }
          if (next === 'dictation') {
            latest.current.insert(text);
            setMessage('听写已填入，可以编辑后发送。');
            break;
          }
          setPartial(text);
          setPhase('thinking');
          const reply = await latest.current.reply(text);
          if (!current()) break;
          setPhase('speaking');
          await speak(reply, c.signal);
        } while (current());
      }
    } catch (error) {
      if (current())
        setMessage(
          error instanceof DOMException && error.name === 'NotAllowedError'
            ? '未获得麦克风权限，请在浏览器中允许后再试。'
            : error instanceof Error
              ? error.message
              : '语音暂不可用。',
        );
    } finally {
      if (lifetime.current === c) {
        lifetime.current = null;
        finish.current = null;
        setMode(null);
        setPhase('idle');
        setPlay(null);
        setPartial('');
      }
    }
  }
  const stop = () => {
    if (mode === 'dictation' && finish.current) finish.current();
    else lifetime.current?.abort();
  };
  const target = expanded ? composerPanel : dockPanel;
  const stages = {
    idle: '',
    connecting: '正在连接麦克风…',
    listening: mode === 'dictation' ? '正在听写…' : '在听，请说话…',
    processing: '正在转写…',
    thinking: 'DOT 正在处理…',
    speaking: petName + '正在说话…',
  };
  const provider =
    support?.transcription === 'local'
      ? '本机识别'
      : support?.transcription === 'api'
        ? '转写服务'
        : '浏览器听写服务';
  const call = (
    <button
      type="button"
      className={'chat-icon-button dot-voice-button' + (mode === 'call' ? ' is-recording' : '')}
      title={mode === 'call' ? '结束通话' : support?.realtime ? '实时语音通话' : '语音通话 · ' + provider}
      aria-label={mode === 'call' ? '结束语音通话' : '开始语音通话'}
      aria-pressed={mode === 'call'}
      disabled={!support || mode === 'dictation' || (!mode && waiting)}
      onClick={() => (mode === 'call' ? stop() : void start('call'))}
    >
      {mode === 'call' ? <PhoneOff size={16} /> : <AudioLines size={17} />}
    </button>
  );
  return (
    <>
      {expanded && (
        <button
          type="button"
          className={'chat-icon-button dot-voice-button' + (mode === 'dictation' ? ' is-recording' : '')}
          title={mode === 'dictation' ? '完成听写' : '听写到输入框 · ' + provider}
          aria-label={mode === 'dictation' ? '完成听写' : '语音输入'}
          aria-pressed={mode === 'dictation'}
          disabled={!support || mode === 'call' || (!mode && waiting)}
          onClick={() => (mode === 'dictation' ? stop() : void start('dictation'))}
        >
          {mode === 'dictation' ? <Square size={14} /> : <Mic size={17} />}
        </button>
      )}
      {expanded ? call : dockButton && createPortal(call, dockButton)}
      {target &&
        (mode || message) &&
        createPortal(
          <div className="dot-voice-status" role="status">
            {mode &&
              (phase === 'connecting' || phase === 'processing' || phase === 'thinking' ? (
                <LoaderCircle size={14} className="chat-icon-spin" />
              ) : (
                <i className="chat-recording-dot" />
              ))}
            <span>{mode ? partial || stages[phase] : message}</span>
            {mode === 'call' && phase === 'listening' && finish.current && (
              <button type="button" className="text-button" onClick={() => finish.current?.()}>
                说完了
              </button>
            )}
            {mode === 'dictation' && (
              <button type="button" className="text-button" onClick={() => lifetime.current?.abort()}>
                取消
              </button>
            )}
            {play && (
              <button type="button" className="text-button" onClick={play}>
                <Volume2 size={14} />
                播放声音
              </button>
            )}
          </div>,
          target,
        )}
    </>
  );
}
