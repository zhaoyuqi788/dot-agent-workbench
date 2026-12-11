import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { client, demo, fakeProvider, listen, workbench } from './harness.js';

const offer = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n';
const wav = Buffer.alloc(48);
wav.write('RIFF');
wav.write('WAVE', 8);

test('voice uploads require a session, use only the configured provider and keep credentials server-side', async (t) => {
  let files = 0;
  const secret = randomUUID();
  const source = await fakeProvider(t, async (path, body) => {
    assert.equal(path, '/audio/transcriptions');
    assert.equal(body.get('model'), 'test-speech');
    assert.equal(body.get('file').size, wav.length);
    files++;
    return { text: '查看任务记录' };
  });
  const app = await workbench(t, {
    env: { DOT_SPEECH_BASE_URL: source, DOT_SPEECH_MODEL: 'test-speech', DOT_SPEECH_API_KEY: secret },
  });
  const user = await demo(app);
  const status = await user.call('/api/voice/status');
  assert.deepEqual(status.data, { transcription: 'api', realtime: false });
  const upload = (bytes, extra = {}) =>
    fetch(app.url + '/api/voice/transcribe', {
      method: 'POST',
      headers: { 'content-type': 'audio/wav', cookie: user.cookie, ...extra },
      body: bytes,
    });
  assert.equal((await upload(wav, { cookie: '' })).status, 401);
  assert.equal((await upload(wav, { origin: 'https://example.org' })).status, 403);
  assert.equal((await upload(wav, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await upload(Buffer.from('invalid'))).status, 422);
  assert.deepEqual(await (await upload(wav)).json(), { text: '查看任务记录' });
  assert.equal(files, 1);
  assert.equal((await user.call('/api/voice/calls', { sdp: offer, id: randomUUID() })).status, 503);
});
test('real-time call creation, ownership, cancellation during negotiation and provider hangup', async (t) => {
  const secret = randomUUID(),
    entered = Promise.withResolvers(),
    allowed = Promise.withResolvers();
  let count = 0;
  const ended = [];
  const upstream = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer ' + secret);
    if (req.url.endsWith('/hangup')) {
      ended.push(req.url);
      res.writeHead(204);
      res.end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const form = await new Response(Buffer.concat(chunks), { headers: req.headers }).formData();
    const conf = JSON.parse(form.get('session'));
    assert.equal(conf.model, 'test-live');
    assert.equal(conf.tools[0].name, 'ask_workbench');
    assert.equal(form.get('sdp'), offer);
    const n = ++count;
    if (n === 2) {
      entered.resolve();
      await allowed.promise;
    }
    res.writeHead(201, { 'content-type': 'application/sdp', location: '/realtime/calls/test-' + n });
    res.end(offer);
  });
  t.after(() => new Promise((r) => upstream.close(r)));
  const app = await workbench(t, {
    env: {
      DOT_REALTIME_BASE_URL: await listen(upstream),
      DOT_REALTIME_MODEL: 'test-live',
      DOT_REALTIME_API_KEY: secret,
    },
  });
  const a = await demo(app),
    b = await demo(app),
    id = randomUUID(),
    path = '/api/voice/calls';
  assert.equal((await client(app).call(path, { id, sdp: offer })).status, 401);
  const started = await a.call(path, { id, sdp: offer });
  assert.deepEqual(started.data, { sdp: offer });
  assert.equal((await a.call(path, { id: randomUUID(), sdp: offer })).status, 409);
  assert.equal((await b.call(path + '/' + id + '/end', {})).status, 404);
  assert.equal((await a.call(path + '/' + id + '/heartbeat', {})).status, 200);
  assert.equal((await a.call(path + '/' + id + '/end', {})).status, 200);
  const next = randomUUID(),
    opening = a.call(path, { id: next, sdp: offer });
  await entered.promise;
  const closing = a.call(path + '/' + next + '/end', {});
  // Wait for the server to observe end before allowing the provider to allocate the call.
  const deadline = Date.now() + 3000;
  try {
    while ((await a.call(path + '/' + next + '/heartbeat', {})).status !== 410) {
      assert.ok(Date.now() < deadline, 'pending call should acknowledge cancellation');
      await new Promise((r) => setTimeout(r, 2));
    }
  } finally {
    allowed.resolve();
  }
  assert.equal((await opening).status, 409);
  assert.equal((await closing).status, 200);
  assert.deepEqual(ended, ['/realtime/calls/test-1/hangup', '/realtime/calls/test-2/hangup']);
});
