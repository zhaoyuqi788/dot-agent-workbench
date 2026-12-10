import { requireValue, RequestError } from './shared.js';

function endpoint(env, prefix) {
  const base = env[prefix + '_BASE_URL'],
    model = env[prefix + (prefix === 'DOT_MODEL' ? '_NAME' : '_MODEL')];
  if (!base && !model) return null;
  if (!base || !model) throw new Error(prefix + ' requires a base URL and a model');
  const url = new URL(base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error('Invalid provider URL');
  return { url: base.replace(/\/+$/, ''), model, key: env[prefix + '_API_KEY'] };
}

async function post(provider, path, body) {
  try {
    const multipart = body instanceof FormData;
    const headers = multipart ? {} : { 'content-type': 'application/json' };
    if (provider.key) headers.authorization = 'Bearer ' + provider.key;
    const res = await fetch(provider.url + path, {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(90000),
      body: multipart ? body : JSON.stringify({ ...body, model: provider.model }),
    });
    if (!res.ok) throw new RequestError(502, '提供方请求失败（HTTP ' + res.status + '）。');
    return await res.json();
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(502, '未收到提供方的有效回复。');
  }
}
export function providers(env = {}) {
  const model = endpoint(env, 'DOT_MODEL'),
    image = endpoint(env, 'DOT_IMAGE');
  return {
    model: model && {
      async complete(messages) {
        const data = await post(model, '/chat/completions', { messages });
        const answer = data.choices?.[0]?.message?.content;
        requireValue(typeof answer === 'string' && answer.trim(), 502, '模型回复缺少正文。');
        return answer.trim().slice(0, 20000);
      },
    },
    image: image && {
      async draw(prompt, referencePng) {
        let data;
        if (referencePng) {
          const form = new FormData();
          form.set('model', image.model);
          form.set('prompt', prompt);
          form.set('size', '1024x1024');
          form.set('image', new Blob([referencePng], { type: 'image/png' }), 'reference.png');
          data = await post(image, '/images/edits', form);
        } else data = await post(image, '/images/generations', { prompt, n: 1, size: '1024x1024' });
        const encoded = data.data?.[0]?.b64_json;
        requireValue(
          typeof encoded === 'string' && encoded.length <= 8 * 1024 * 1024,
          502,
          '图像服务需要返回 base64 格式的 PNG。',
        );
        const bytes = Buffer.from(encoded, 'base64');
        requireValue(
          bytes.length > 24 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
          502,
          '图像服务返回了无效的 PNG。',
        );
        return bytes;
      },
    },
  };
}
