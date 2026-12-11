import { requireValue, RequestError } from './shared.js';
import { voiceEndpoint } from './voice.js';

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const instructions =
  '你是 DOT 的语音助手。自然地用用户的语言回答。用户需要操作工作台、查看当前页面或提出需要主 Agent 回答的问题时，调用 ask_workbench 并逐字传入用户的原话。收到工作台的真实回执后简洁复述。不要自行声称页面已更新。';
const tool = {
  type: 'function',
  name: 'ask_workbench',
  description: '把用户本轮的原话交给当前工作台 DOT，按当前账号权限处理并返回真实结果。',
  parameters: {
    type: 'object',
    properties: { text: { type: 'string' } },
    required: ['text'],
    additionalProperties: false,
  },
};

export function voiceCalls(env) {
  const remote = voiceEndpoint(env, 'DOT_REALTIME'),
    calls = new Map();
  async function hangup(call) {
    if (!call.providerId) return;
    const response = await fetch(
      remote.base + '/realtime/calls/' + encodeURIComponent(call.providerId) + '/hangup',
      {
        method: 'POST',
        headers: remote.headers,
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok && response.status !== 404 && response.status !== 410) throw new Error('hangup');
  }
  async function end(call) {
    call.ended = true;
    if (call.ending) return call.ending;
    call.ending = (async () => {
      if (call.opening) await call.opening.catch(() => {});
      try {
        await hangup(call);
        calls.delete(call.id);
      } catch {
        if (Date.now() > call.created + 3600000) calls.delete(call.id);
        throw new RequestError(502, '麦克风已关闭，服务端将重试结束通话。');
      }
    })().finally(() => {
      call.ending = null;
    });
    return call.ending;
  }
  const timer = setInterval(() => {
    for (const call of calls.values())
      if (call.ended || Date.now() - call.touch > 45000 || Date.now() - call.created > 15 * 60000)
        void end(call).catch(() => {});
  }, 10000);
  timer.unref();
  async function start(owner, login, { id, sdp }) {
    requireValue(remote, 503, '请先配置实时语音服务。');
    requireValue(
      typeof id === 'string' &&
        uuid.test(id) &&
        typeof sdp === 'string' &&
        sdp.length < 120000 &&
        sdp.startsWith('v=0') &&
        /(?:^|\r?\n)m=audio /.test(sdp),
      400,
      '通话请求无效。',
    );
    requireValue(
      !calls.has(id) && ![...calls.values()].some((c) => c.owner === owner) && calls.size < 32,
      409,
      '已有语音连接正在处理。',
    );
    const call = { id, owner, login, created: Date.now(), touch: Date.now(), ended: false };
    calls.set(id, call);
    call.opening = (async () => {
      const form = new FormData();
      form.set('sdp', sdp);
      form.set(
        'session',
        JSON.stringify({
          type: 'realtime',
          model: remote.model,
          instructions,
          tools: [tool],
          tool_choice: 'auto',
          audio: {
            input: {
              turn_detection: { type: 'server_vad', interrupt_response: true, create_response: true },
            },
          },
        }),
      );
      const response = await fetch(remote.base + '/realtime/calls', {
        method: 'POST',
        headers: remote.headers,
        body: form,
        redirect: 'error',
        signal: AbortSignal.timeout(25000),
      });
      requireValue(response.ok, 502, '实时语音服务未能建立通话。');
      const location = response.headers.get('location') || '';
      const providerId = location.split('/').at(-1);
      requireValue(
        providerId && /^[A-Za-z0-9_-]{1,160}$/.test(providerId),
        502,
        '实时语音回执缺少通话编号。',
      );
      call.providerId = providerId;
      const answer = await response.text();
      requireValue(
        answer.length < 120000 && answer.startsWith('v=0') && /(?:^|\r?\n)m=audio /.test(answer),
        502,
        '实时语音握手回执无效。',
      );
      return answer;
    })();
    try {
      const answer = await call.opening;
      requireValue(!call.ended, 409, '通话已结束。');
      return { sdp: answer };
    } catch (error) {
      await end(call);
      if (error instanceof RequestError) throw error;
      throw new RequestError(502, '实时语音连接中断。');
    }
  }
  async function update(id, owner, login, action) {
    requireValue(uuid.test(id), 400, '通话编号无效。');
    const call = calls.get(id);
    if (!call && action === 'end') return { ok: true };
    requireValue(call && call.owner === owner && call.login === login, 404, '此通话不存在。');
    if (action === 'end') await end(call);
    else {
      requireValue(!call.ended, 410, '通话已结束。');
      call.touch = Date.now();
    }
    return { ok: true };
  }
  return {
    available: !!remote,
    start,
    update,
    logout(login) {
      for (const c of calls.values()) if (c.login === login) void end(c).catch(() => {});
    },
    async close() {
      clearInterval(timer);
      await Promise.allSettled([...calls.values()].map(end));
    },
  };
}
