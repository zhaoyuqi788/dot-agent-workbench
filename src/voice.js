import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { requireValue, RequestError } from './shared.js';

const limit = 8 * 1024 * 1024;
const extensions = new Map([
  ['audio/webm', 'webm'],
  ['audio/mp4', 'm4a'],
  ['audio/ogg', 'ogg'],
  ['audio/wav', 'wav'],
]);
const worker = fileURLToPath(new URL('../core/voice/transcribe.py', import.meta.url));
export function voiceEndpoint(env, prefix) {
  const base = env[prefix + '_BASE_URL'],
    model = env[prefix + '_MODEL'];
  if (!base && !model) return null;
  if (!base || !model) throw Error(prefix + ' requires a base URL and model');
  const url = new URL(base);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (
    !(url.protocol === 'https:' || (url.protocol === 'http:' && local)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error('Invalid ' + prefix + ' endpoint');
  const key = env[prefix + '_API_KEY'];
  return { base: base.replace(/\/+$/, ''), model, headers: key ? { authorization: 'Bearer ' + key } : {} };
}
function localTranscript(python, model, language, data, signal) {
  return new Promise((resolve, reject) => {
    const proc = spawn(python, [worker, model, language], {
      stdio: ['pipe', 'pipe', 'ignore'],
      signal,
      killSignal: 'SIGKILL',
      env: { ...process.env, HF_HUB_OFFLINE: '1', TOKENIZERS_PARALLELISM: 'false' },
    });
    const output = [];
    let bytes = 0;
    proc.stdout.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes <= 100000) output.push(chunk);
      else proc.kill('SIGKILL');
    });
    proc.stdin.on('error', () => {});
    proc.once('error', () => reject(new RequestError(503, '本地转写进程未能完成。')));
    proc.once('close', (code) => {
      if (code === 2) return reject(new RequestError(422, '录音无法解码或时长超过限制。'));
      if (code !== 0 || bytes > 100000)
        return reject(new RequestError(503, '本地转写未完成，请检查模型和 Python 配置。'));
      try {
        resolve(JSON.parse(Buffer.concat(output).toString()).text);
      } catch {
        reject(new RequestError(502, '本地转写回执无效。'));
      }
    });
    proc.stdin.end(data);
  });
}
export function speechService(env) {
  const remote = voiceEndpoint(env, 'DOT_SPEECH'),
    local = env.DOT_WHISPER_MODEL_DIR;
  if (remote && local) throw Error('Choose DOT_WHISPER_MODEL_DIR or DOT_SPEECH_BASE_URL');
  const language = env.DOT_VOICE_LANGUAGE ?? 'zh';
  const active = new Set();
  return {
    mode: local ? 'local' : remote ? 'api' : null,
    async transcribe(req, owner, parentSignal) {
      requireValue(local || remote, 503, '请先配置转写服务或本机模型。');
      requireValue(!active.has(owner) && active.size < 4, 429, '已有转写正在进行，请稍后重试。');
      const mime = (req.headers['content-type'] || '').split(';')[0].toLowerCase(),
        ext = extensions.get(mime);
      requireValue(ext, 415, '录音格式不受支持。');
      requireValue(Number(req.headers['content-length'] || 0) <= limit, 413, '录音超过 8 MB。');
      active.add(owner);
      try {
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          requireValue(length <= limit, 413, '录音超过 8 MB。');
          chunks.push(chunk);
        }
        requireValue(length > 0, 400, '没有收到录音。');
        const data = Buffer.concat(chunks);
        const valid =
          ext === 'webm'
            ? data.readUInt8(0) === 0x1a && data.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'))
            : ext === 'ogg'
              ? data.toString('ascii', 0, 4) === 'OggS'
              : ext === 'm4a'
                ? data.toString('ascii', 4, 8) === 'ftyp'
                : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WAVE';
        requireValue(valid, 422, '录音格式与音频内容不匹配。');
        const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(90000)]);
        let text;
        if (local)
          text = await localTranscript(env.DOT_WHISPER_PYTHON || 'python3', local, language, data, signal);
        else {
          const form = new FormData();
          form.set('file', new Blob([data], { type: mime }), 'audio.' + ext);
          form.set('model', remote.model);
          if (language) form.set('language', language);
          const response = await fetch(remote.base + '/audio/transcriptions', {
            method: 'POST',
            headers: remote.headers,
            body: form,
            signal,
            redirect: 'error',
          });
          requireValue(response.ok, 502, '转写服务未能完成请求。');
          text = (await response.json()).text;
        }
        requireValue(typeof text === 'string' && text.length <= 60000, 502, '无效的转写回执。');
        return { text: text.trim() };
      } catch (error) {
        if (error instanceof RequestError) throw error;
        throw new RequestError(502, '转写中断，请重试。');
      } finally {
        active.delete(owner);
      }
    },
  };
}
