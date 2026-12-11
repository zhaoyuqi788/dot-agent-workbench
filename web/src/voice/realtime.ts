import { request } from '../protocol/accountSession';
import { microphone } from './listen';

type LiveEvents = {
  state: (stage: 'listening' | 'thinking' | 'speaking' | 'connecting') => void;
  reply: (text: string) => Promise<string>;
  audioBlocked: (resume: (() => void) | null) => void;
};
// The browser exchanges only SDP with its host. The provider credential stays on the server.
export async function realtime(signal: AbortSignal, events: LiveEvents) {
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
    throw Error('当前浏览器不能建立实时语音通话。');
  const id = crypto.randomUUID(),
    endpoint = '/api/voice/calls/' + id;
  const stream = await microphone(signal);
  let peer: RTCPeerConnection | undefined,
    channel: RTCDataChannel | undefined,
    audio: HTMLAudioElement | undefined,
    submitted = false;
  let heartbeat = 0,
    deadline = 0,
    disconnect = 0,
    stopped = false;
  let finish: (err?: Error) => void = () => {};
  const ended = new Promise<Error | undefined>((resolve) => {
    finish = resolve;
  });
  const cancel = () => finish();
  try {
    signal.throwIfAborted();
    peer = new RTCPeerConnection();
    const pc = peer;
    audio = new Audio();
    audio.autoplay = true;
    const player = audio;
    async function play() {
      try {
        await player.play();
        if (!stopped) events.audioBlocked(null);
      } catch {
        if (!stopped) events.audioBlocked(() => void play());
      }
    }
    stream.getTracks().forEach((track) => {
      pc.addTrack(track, stream);
      track.onended = () => finish(Error('麦克风已断开。'));
    });
    pc.ontrack = (e) => {
      player.srcObject = e.streams[0] || new MediaStream([e.track]);
      void play();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        clearTimeout(disconnect);
        clearTimeout(deadline);
        events.state('listening');
      } else if (pc.connectionState === 'failed') finish(Error('实时语音连接已断开。'));
      else if (pc.connectionState === 'disconnected') {
        events.state('connecting');
        clearTimeout(disconnect);
        disconnect = window.setTimeout(() => finish(Error('连接未恢复，请重新开始通话。')), 8000);
      }
    };
    channel = pc.createDataChannel('oai-events');
    const ch = channel;
    const handled = new Set<string>();
    ch.onclose = () => finish(Error('语音通道已关闭。'));
    ch.onmessage = async (e) => {
      if (signal.aborted || stopped || typeof e.data !== 'string') return;
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === 'error') {
        finish(Error('实时语音服务返回错误，请重新连接。'));
        return;
      }
      if (msg.type === 'input_audio_buffer.speech_started' || msg.type === 'response.done')
        events.state('listening');
      if (
        msg.type === 'response.output_audio_transcript.delta' ||
        msg.type === 'output_audio_buffer.started'
      )
        events.state('speaking');
      if (
        msg.type !== 'response.function_call_arguments.done' ||
        msg.name !== 'ask_workbench' ||
        typeof msg.call_id !== 'string' ||
        handled.has(msg.call_id)
      )
        return;
      handled.add(msg.call_id);
      events.state('thinking');
      let output;
      try {
        const args = JSON.parse(msg.arguments);
        if (typeof args.text !== 'string' || !args.text.trim() || args.text.length > 6000)
          throw Error('语音指令无效。');
        output = await events.reply(args.text.trim());
      } catch {
        output = '工作台未能完成这项请求，请查看当前对话。';
      }
      if (stopped || signal.aborted || ch.readyState !== 'open') return;
      ch.send(
        JSON.stringify({
          type: 'conversation.item.create',
          item: { type: 'function_call_output', call_id: msg.call_id, output },
        }),
      );
      ch.send(JSON.stringify({ type: 'response.create' }));
    };
    signal.addEventListener('abort', cancel, { once: true });
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    signal.throwIfAborted();
    submitted = true;
    const result = await request<{ sdp: string }>(
      '/api/voice/calls',
      { id, sdp: pc.localDescription?.sdp },
      AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    );
    signal.throwIfAborted();
    deadline = window.setTimeout(() => finish(Error('语音连接超时。')), 18000);
    await pc.setRemoteDescription({ type: 'answer', sdp: result.sdp });
    heartbeat = window.setInterval(() => {
      void request(endpoint + '/heartbeat', {}, AbortSignal.timeout(6000)).catch(() =>
        finish(Error('通话会话已失效。')),
      );
    }, 12000);
    const failure = await ended;
    if (failure && !signal.aborted) throw failure;
  } finally {
    stopped = true;
    signal.removeEventListener('abort', cancel);
    clearTimeout(deadline);
    clearTimeout(disconnect);
    clearInterval(heartbeat);
    stream.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    if (channel) {
      channel.onclose = null;
      channel.onmessage = null;
      channel.close();
    }
    if (peer) {
      peer.ontrack = null;
      peer.onconnectionstatechange = null;
      peer.close();
    }
    if (audio) {
      audio.pause();
      audio.srcObject = null;
    }
    if (submitted)
      void fetch(endpoint + '/end', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
        keepalive: true,
      }).catch(() => {});
  }
}
