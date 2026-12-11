export type VoiceSupport = { transcription: 'local' | 'api' | null; realtime: boolean };
export type ListenEvents = {
  ready: (finish: () => void) => void;
  partial: (text: string) => void;
  processing: () => void;
};

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
interface BrowserRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
export function browserRecognition() {
  const win = window as Window & {
    SpeechRecognition?: new () => BrowserRecognition;
    webkitSpeechRecognition?: new () => BrowserRecognition;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition;
}
function recognize(signal: AbortSignal, automatic: boolean, events: ListenEvents): Promise<string> {
  const Recognition = browserRecognition();
  if (!Recognition) throw Error('当前浏览器没有听写服务，请配置本机转写或转写 API。');
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const recognition = new Recognition();
    let final = '';
    recognition.lang = document.documentElement.lang || 'zh-CN';
    recognition.continuous = !automatic;
    recognition.interimResults = true;
    const stop = () => recognition.stop();
    const timer = setTimeout(stop, 60000);
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      recognition.onresult = null;
      recognition.onstart = null;
      recognition.onerror = null;
      recognition.onend = null;
    }
    function cancel() {
      cleanup();
      reject(signal.reason);
      recognition.abort();
    }
    signal.addEventListener('abort', cancel, { once: true });
    recognition.onstart = () => events.ready(stop);
    recognition.onresult = (e) => {
      const parts = Array.from(e.results);
      final = parts
        .filter((r) => r.isFinal)
        .map((r) => r[0].transcript)
        .join('');
      events.partial(parts.map((r) => r[0].transcript).join(''));
    };
    recognition.onerror = (e) => {
      cleanup();
      if (e.error === 'no-speech') return resolve('');
      reject(
        Error(
          e.error === 'not-allowed'
            ? '请在浏览器中允许麦克风访问。'
            : '浏览器听写服务暂不可用，可配置本机转写或转写 API。',
        ),
      );
    };
    recognition.onend = () => {
      cleanup();
      resolve(final.trim());
    };
    try {
      recognition.start();
    } catch (e) {
      cleanup();
      reject(e);
    }
  });
}
export function microphone(signal: AbortSignal): Promise<MediaStream> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then((stream) => {
        if (signal.aborted) stream.getTracks().forEach((track) => track.stop());
        else resolve(stream);
      }, reject)
      .finally(() => signal.removeEventListener('abort', cancel));
  });
}
// Capture and stop follow the original studio recorder's MediaRecorder lifecycle.
async function capture(
  signal: AbortSignal,
  automatic: boolean,
  events: ListenEvents,
): Promise<Blob | null> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
    throw Error('请用支持录音的浏览器，通过 HTTPS 或本机地址打开工作台。');
  const media = await microphone(signal);
  let context: AudioContext | undefined;
  let recorder: MediaRecorder | undefined;
  let timer = 0,
    sample = 0;
  try {
    signal.throwIfAborted();
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    );
    const rec = new MediaRecorder(media, {
      ...(type ? { mimeType: type } : {}),
      audioBitsPerSecond: 64000,
    });
    recorder = rec;
    let analyser: AnalyserNode | undefined;
    if (automatic) {
      context = new AudioContext();
      const resume = context.resume();
      const closeContext = () => void context?.close().catch(() => {});
      signal.addEventListener('abort', closeContext, { once: true });
      try {
        await resume;
      } finally {
        signal.removeEventListener('abort', closeContext);
      }
      signal.throwIfAborted();
      analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(media).connect(analyser);
    }
    return await new Promise<Blob | null>((resolve, reject) => {
      const chunks: Blob[] = [];
      let silent = false,
        speechAt = 0;
      const started = performance.now();
      const stop = () => {
        if (rec.state === 'recording') rec.stop();
      };
      const detach = () => signal.removeEventListener('abort', cancel);
      const cancel = () => {
        detach();
        reject(signal.reason);
      };
      signal.addEventListener('abort', cancel, { once: true });
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onerror = () => {
        detach();
        reject(Error('录音中断，请重新录制。'));
      };
      for (const track of media.getAudioTracks())
        track.onended = () => {
          detach();
          reject(Error('麦克风已断开。'));
        };
      rec.onstop = () => {
        detach();
        resolve(silent ? null : new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' }));
      };
      try {
        rec.start(500);
      } catch (e) {
        detach();
        reject(e);
        return;
      }
      timer = window.setTimeout(stop, 60000);
      if (analyser) {
        const node = analyser,
          data = new Uint8Array(node.fftSize);
        sample = window.setInterval(() => {
          node.getByteTimeDomainData(data);
          const energy = data.reduce((sum, v) => sum + (v - 128) ** 2, 0) / data.length;
          const now = performance.now();
          if (energy > 8) speechAt = now;
          if (speechAt && now - speechAt >= 950) stop();
          if (!speechAt && now - started > 20000) {
            silent = true;
            stop();
          }
        }, 90);
      }
      events.ready(stop);
    });
  } finally {
    clearTimeout(timer);
    clearInterval(sample);
    if (recorder?.state === 'recording') recorder.stop();
    media.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    if (context) void context.close().catch(() => {});
  }
}
export async function listenOnce(
  support: VoiceSupport,
  signal: AbortSignal,
  automatic: boolean,
  events: ListenEvents,
) {
  if (!support.transcription) return recognize(signal, automatic, events);
  const audio = await capture(signal, automatic, events);
  signal.throwIfAborted();
  if (!audio?.size) return '';
  events.processing();
  const res = await fetch('/api/voice/transcribe', { method: 'POST', body: audio, signal });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || '录音转写失败。');
  return String(data.text || '').trim();
}
export function speak(text: string, signal: AbortSignal): Promise<void> {
  if (!window.speechSynthesis || !text) return Promise.resolve();
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 2400));
    utterance.lang = document.documentElement.lang || 'zh-CN';
    const timer = window.setTimeout(() => {
      done();
      speechSynthesis.cancel();
    }, 90000);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      utterance.onend = null;
      utterance.onerror = null;
      resolve();
    }
    function cancel() {
      clearTimeout(timer);
      utterance.onend = null;
      utterance.onerror = null;
      speechSynthesis.cancel();
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
    utterance.onend = done;
    utterance.onerror = done;
    speechSynthesis.speak(utterance);
  });
}
