import { h, button, mark, api, field } from './ui.js';

const $ = (id) => document.getElementById(id);
let boot,
  page,
  pin = null,
  selection = [],
  capture = () => ({}),
  busy = false,
  generation = 0;
const local = new Map();
const showNotice = (text) => {
  $('notice').textContent = text || '';
};
const attempt =
  (fn) =>
  (...args) =>
    Promise.resolve()
      .then(() => fn(...args))
      .catch((error) => showNotice(error.message));
function dialog(title, ...children) {
  $('dialog-body').replaceChildren(
    h(
      'div',
      { class: 'dialog-title' },
      h('h2', {}, title),
      button('关闭', () => $('dialog').close(), 'quiet'),
    ),
    ...children,
  );
  if (!$('dialog').open) $('dialog').showModal();
}
function updateContext() {
  $('context').textContent = page
    ? page.manifest.title + (selection.length ? ' · 已选 ' + selection.length + ' 条' : '')
    : '';
}
function renderFeed() {
  const feed = $('feed');
  if (!boot.history.length) {
    const list = h('div', { class: 'quick-list' });
    for (const mod of boot.modules)
      list.append(
        button(
          mod.title + ' ↗',
          attempt(() => submit('dot', '@' + mod.id + ' 打开')),
          'quick',
        ),
      );
    feed.replaceChildren(
      h(
        'div',
        { class: 'welcome' },
        mark(),
        h('h3', {}, '从哪里开始？'),
        h('p', {}, '打开一个工作区，或告诉我想处理的任务。'),
        list,
      ),
    );
    return;
  }
  feed.replaceChildren();
  for (const row of boot.history.slice(-20)) {
    const message = row.prompt || row.action || '页面操作';
    feed.append(
      h(
        'div',
        { class: 'chat-pair' },
        h('div', { class: 'chat-who' }, row.source === 'page' ? '你 · 页面操作' : '你'),
        h('div', { class: 'bubble user' }, message),
        h('div', { class: 'chat-who dot-who' }, mark(), 'DOT'),
        h(
          'div',
          { class: 'bubble' + (row.status === 'failed' ? ' failed' : '') },
          row.answer || '正在处理…',
        ),
      ),
    );
  }
  feed.scrollTop = feed.scrollHeight;
}
function wrapModule(manifest) {
  const base = '/plugins/' + manifest.id + '/' + manifest.version + '/';
  if (
    manifest.assets.includes('style.css') &&
    !document.querySelector('link[data-release="' + manifest.id + '-' + manifest.version + '"]')
  ) {
    document.head.append(
      h('link', {
        rel: 'stylesheet',
        href: base + 'style.css',
        'data-release': manifest.id + '-' + manifest.version,
      }),
    );
  }
  return import(base + 'client.js');
}
async function avatar() {
  const node = $('avatar');
  const mod = boot.modules.find((item) => item.surfaces.includes('avatar'));
  node.replaceChildren(mark());
  if (!mod) return;
  const [data, entry] = await Promise.all([api('/api/workspaces/' + mod.id), wrapModule(mod)]);
  if (entry.mountAvatar) {
    const btn = h('button', {
      class: 'avatar-button',
      title: '打开' + mod.title,
      'aria-label': '打开' + mod.title,
      onClick: attempt(() => openView(mod.id)),
    });
    entry.mountAvatar(btn, data.view);
    node.replaceChildren(btn);
  }
}
function tabs() {
  $('tabs').replaceChildren(
    ...boot.modules.map((mod) =>
      h(
        'button',
        {
          type: 'button',
          class: 'tab' + (page?.manifest.id === mod.id ? ' active' : ''),
          'aria-current': page?.manifest.id === mod.id ? 'page' : 'false',
          onClick: attempt(() => openView(mod.id)),
        },
        h('i', { class: 'nav-dot' }),
        mod.title,
      ),
    ),
  );
}
async function openView(id, runId = null, keep = false) {
  const ticket = ++generation;
  const data = await api('/api/workspaces/' + id + (runId ? '?run=' + encodeURIComponent(runId) : ''));
  const entry = await wrapModule(data.manifest);
  if (ticket !== generation) return;
  if (!keep || page?.manifest.id !== id || page.manifest.version !== data.manifest.version) selection = [];
  page = data;
  pin = runId;
  capture = () => ({});
  showNotice('');
  const key = id + '/' + data.manifest.version;
  if (!local.has(key)) local.set(key, {});
  tabs();
  updateContext();
  $('pinned').replaceChildren(
    ...(pin
      ? [
          h(
            'div',
            { class: 'pin-bar' },
            '正在继续原任务 · v' + data.manifest.version,
            button(
              '返回当前版本',
              attempt(() => openView(id)),
              'quiet',
            ),
          ),
        ]
      : []),
  );
  const outlet = $('outlet');
  outlet.replaceChildren();
  entry.mount(outlet, {
    view: data.view,
    manifest: data.manifest,
    memory: local.get(key),
    selection: [...selection],
    select(ids) {
      selection = [...new Set(ids)];
      updateContext();
    },
    context(read) {
      capture = read;
    },
    run: (action, fields = {}, label = '') =>
      submit(
        'page',
        label || data.manifest.actions.find((a) => a.id === action)?.title || action,
        action,
        fields,
      ),
  });
}
async function submit(source, text, actionId = null, fields = {}) {
  if (busy || !text.trim()) return;
  busy = true;
  $('send').disabled = true;
  $('composer').setAttribute('aria-busy', 'true');
  showNotice('正在处理…');
  const previous = page?.manifest.id;
  try {
    const row = await api('/api/runs', {
      requestId: crypto.randomUUID(),
      source,
      text,
      moduleId: previous || null,
      actionId,
      fields: source === 'dot' ? capture(text) : fields,
      selection: [...selection],
      parentRunId: pin,
    });
    boot = await api('/api/workbench');
    renderFeed();
    if (source === 'dot') $('message').value = '';
    if (row.status === 'failed') throw new Error(row.answer);
    if (row.module) await openView(row.module, pin ? row.id : null, row.module === previous);
    if (row.module && boot.modules.find((m) => m.id === row.module)?.surfaces.includes('avatar'))
      await avatar();
    showNotice('');
    return row;
  } catch (error) {
    showNotice(error.message);
    try {
      boot = await api('/api/workbench');
      renderFeed();
    } catch {}
  } finally {
    busy = false;
    $('send').disabled = false;
    $('composer').removeAttribute('aria-busy');
  }
}
function login(allowDemo, account) {
  const name = h('input', { required: true, autocomplete: 'username' });
  const secret = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const error = h('p', { role: 'status', class: 'login-message' });
  const form = h(
    'form',
    {
      class: 'login-form',
      onSubmit: async (e) => {
        e.preventDefault();
        try {
          await api('/api/login', { name: name.value, secret: secret.value });
          location.reload();
        } catch (err) {
          error.textContent = err.message;
        }
      },
    },
    field('账号', name),
    field('访问密钥', secret),
    error,
    h('button', { class: 'button primary', type: 'submit' }, '成员登录'),
  );
  const controls = [];
  if (!account && allowDemo)
    controls.push(
      button(
        '进入独立体验空间',
        attempt(async () => {
          await api('/api/demo', {});
          location.reload();
        }),
      ),
    );
  if (account)
    controls.push(
      button(
        '退出当前账号',
        attempt(async () => {
          await api('/api/logout', {});
          sessionStorage.setItem('manual-login', '1');
          location.reload();
        }),
      ),
    );
  dialog(
    '账号与空间',
    ...(account ? [h('p', { class: 'muted' }, '当前空间 · ' + account.label)] : []),
    form,
    ...controls,
  );
}
$('account-button').onclick = attempt(async () => {
  const session = await api('/api/session');
  login(session.demo, session.account);
});
$('history-button').onclick = attempt(async () => {
  const state = await api('/api/workbench');
  const list = h('div', { class: 'history-list' });
  for (const row of [...state.history].reverse()) {
    list.append(
      h(
        'div',
        { class: 'history-row' },
        h(
          'div',
          {},
          h('strong', {}, row.prompt || row.action),
          h(
            'small',
            {},
            [
              row.module || 'DOT',
              row.version && 'v' + row.version,
              { done: '已完成', failed: '失败', pending: '处理中' }[row.status],
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        ),
        row.module && row.status === 'done'
          ? button(
              '按原版继续',
              attempt(async () => {
                await openView(row.module, row.id);
                $('dialog').close();
              }),
            )
          : null,
      ),
    );
  }
  if (!list.childElementCount)
    list.append(h('p', { class: 'muted' }, '完成第一项任务后，记录会保存在这里。'));
  dialog('任务记录', list);
});
$('composer').onsubmit = (e) => {
  e.preventDefault();
  void submit('dot', $('message').value.trim());
};
$('message').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    $('composer').requestSubmit();
  }
};
async function start() {
  const session = await api('/api/session');
  if (!session.account) {
    if (!session.demo || sessionStorage.getItem('manual-login')) {
      login(session.demo, null);
      return;
    }
    await api('/api/demo', {});
  }
  boot = await api('/api/workbench');
  $('account-button').textContent = boot.account.label;
  $('mode').textContent = boot.modelEnabled ? '模型已连接' : '本地路由';
  renderFeed();
  if (boot.modules.length) {
    await openView(boot.modules[0].id);
    await avatar();
  } else {
    $('outlet').append(h('p', { class: 'muted empty' }, '此账号尚未获授工作区模块。'));
  }
}
void attempt(start)();
