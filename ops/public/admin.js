'use strict';
const byId = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pages = {
  overview: '使用概览',
  usage: '用量统计',
  timeline: '用户日时间线',
  logins: '登录历史',
  chats: '对话记录',
  traces: '执行追踪',
};
const labels = { home: '工作台', chat: 'DOT', pets: '宠物工坊', history: '任务记录' };
const kinds = {
  auth_succeeded: '成功登录',
  auth_failed: '登录失败',
  auth_signed_out: '退出工作台',
  workspace_ready: '进入工作台',
  module_opened: '打开模块',
  result_viewed: '查看运行结果',
  question: '用户提问',
  answer: '工作台回复',
};
const outcomes = { completed: '已回复', failed: '失败或中断', pending: '等待回复' };
const formatDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const formatTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const date = (v) => formatDate.format(new Date(v)),
  time = (v) => formatTime.format(new Date(v)),
  dateTime = (v) => (v == null ? '未留存' : date(v) + ' ' + time(v)),
  today = () => date(Date.now());
const shift = (day, by) =>
  new Date(Date.parse(day + 'T12:00:00Z') + by * 86400000).toISOString().slice(0, 10);
let meta,
  users = [],
  version = 0,
  detailVersion = 0,
  request,
  drawerRequest;
const state = {
  page: 'overview',
  days: 14,
  day: today(),
  owner: '',
  filterOwner: '',
  usageDays: 0,
  usageDay: '',
  status: '',
  module: '',
  mode: '',
  visit: '',
  q: '',
  offset: 0,
};
const mod = (s) => labels[s] || s || '—';
const who = (id) => users.find((x) => x.owner === id)?.name || id || '身份未识别';
const detailText = (v) =>
  String(v ?? '')
    .split('/')
    .map(
      (s) =>
        ({
          interactive: '互动登录',
          demo: '体验登录',
          explicit: '主动退出',
          completed: '任务已完成',
          failed: '任务失败',
          stopped: '任务已停止',
          interrupted: '任务已中断',
          paused: '任务已暂停',
          needs_input: '等待补充信息',
          membership_denied: '未开通工作台',
          provider_incomplete: '身份认证未完成',
          verification_failed: '身份校验失败',
          exchange_failed: '会话交换失败',
          exchange_unavailable: '身份服务暂不可用',
        })[s] || s,
    )
    .filter(Boolean)
    .join(' · ');
function btn(text, cmd, attrs = '', klass = 'soft-btn') {
  return `<button class="${klass}" data-cmd="${cmd}" ${attrs}>${esc(text)}</button>`;
}
function select(label, id, items, value) {
  return `<label>${esc(label)}<select id="${id}">${items.map(([v, n]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
}
function table(head, rows) {
  return `<div class="table-wrap"><table><thead><tr>${head.map((n) => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}" class="empty">当前条件下没有记录。</td></tr>`}</tbody></table></div>`;
}
async function api(route, query = {}, body, signal) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v != null));
  const r = await fetch('/ops/api/' + route + (qs.size ? '?' + qs : ''), {
    cache: 'no-store',
    signal,
    method: body ? 'POST' : 'GET',
    headers: body ? { 'X-CSRF-Token': meta.csrf, 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok)
    throw Error(
      r.status === 401
        ? '会话已结束，请返回工作台重新登录。'
        : r.status === 403
          ? '当前账号没有查看权限。'
          : '数据暂未读取（HTTP ' + r.status + '）。',
    );
  return r.json();
}
function nav() {
  byId('nav').innerHTML =
    '<div class="nav-label">工作空间</div>' +
    Object.entries(pages)
      .map(
        ([k, v]) =>
          `<button class="nav-btn" data-cmd="page" data-page="${k}" ${state.page === k ? 'aria-current="page"' : ''}>${v}</button>`,
      )
      .join('');
  byId('title').textContent = pages[state.page];
  byId('subtitle').textContent =
    state.page === 'timeline'
      ? '按北京时间还原一位用户当天的操作、提问和工作台回复。'
      : state.page === 'usage' && state.usageDay
        ? state.usageDay + ' · 北京时间自然日'
        : state.page === 'usage' && !state.usageDays
          ? '全部已留存的用量回执 · 截至当前时刻'
          : `${shift(today(), 1 - (state.page === 'usage' ? state.usageDays : state.days))} — ${today()} · 今天截至当前时刻`;
  byId('period').innerHTML =
    state.page === 'timeline' || (state.page === 'usage' && state.usageDay)
      ? ''
      : `<div class="range">${(state.page === 'usage' ? [0, 7, 14, 30] : [7, 14, 30]).map((n) => `<button data-cmd="days" data-n="${n}" aria-pressed="${n === (state.page === 'usage' ? state.usageDays : state.days)}">${n ? n + ' 天' : '累计'}</button>`).join('')}</div>`;
}
async function overview(signal) {
  const v = await api('overview', { days: state.days }, null, signal),
    m = v.metrics,
    fin = m.completed + m.failed;
  const cards = [
    ['登录人数', m.logins, '期间成功登录的独立账号'],
    ['提问人数', m.askers, '期间有有效提问的独立账号'],
    ['活跃对话', m.conversations, m.turns + ' 轮提问'],
    [
      '回复完成率',
      fin ? ((100 * m.completed) / fin).toFixed(1) + '%' : '—',
      m.failed + ' 轮失败或中断 · ' + m.pending + ' 轮待回复',
    ],
  ];
  const previous = v.comparison;
  const pct = (c, f) => (c + f ? (100 * c) / (c + f) : null);
  const current = [m.logins, m.askers, m.conversations, pct(m.completed, m.failed)];
  const baseline = [
    previous.logins,
    ...(previous.known_history
      ? [previous.askers, previous.conversations, pct(previous.completed, previous.failed)]
      : [null, null, null]),
  ];
  const differences = current.map((now, i) => {
    if (now == null || baseline[i] == null) return '尚无可比周期';
    const change = Number((now - baseline[i]).toFixed(i === 3 ? 1 : 0));
    return (
      '较前 ' +
      state.days +
      ' 天同期 ' +
      (change > 0 ? '+' : '') +
      change +
      (i === 3 ? ' 个百分点' : i === 2 ? ' 条' : ' 人')
    );
  });
  const recent = table(
    ['最近对话', '用户', '末轮状态'],
    v.recent.map(
      (r) =>
        `<tr><td>${btn(mod(r.module) + '对话', 'conversation', `data-owner="${esc(r.owner)}" data-id="${esc(r.id)}"`, 'op-link')}</td><td>${esc(r.name)}</td><td>${esc(outcomes[r.outcome])}</td></tr>`,
    ),
  );
  const max = Math.max(1, ...v.daily.flatMap((d) => [d.logins || 0, d.askers]));
  const stages = [
    ['成功登录', v.funnel.login],
    ['进入工作台', v.funnel.ready],
    ['发出提问', v.funnel.asked],
    ['打开关联结果', v.funnel.viewed],
  ];
  return `<div class="metrics">${cards.map(([n, x, s], i) => `<div class="metric ${i ? '' : 'primary'}"><div class="metric-title">${n}</div><b class="metric-value">${x}</b><div class="metric-bottom">${esc(s)}</div><small class="cell-small">${esc(differences[i])}</small></div>`).join('')}</div><div class="analytics"><section class="panel"><h2>每日用户趋势</h2><div class="legend"><span><i></i>登录人数</span><span><i class="gold"></i>提问人数</span></div><div class="op-over">${v.daily.map((d) => `<button class="op-pair" data-cmd="point" data-text="${esc(`${d.day} · 登录 ${d.logins ?? '未采集'} · 提问 ${d.askers} 人`)}" aria-label="${esc(d.day + ' 登录 ' + (d.logins ?? '未采集') + ' 提问 ' + d.askers)}"><i style="height:${((d.logins || 0) * 100) / max}%"></i><i style="height:${(d.askers * 100) / max}%"></i></button>`).join('')}</div><div class="op-range"><span>${v.daily[0].day}</span><span>${v.daily.at(-1).day}</span></div><p class="sub" id="point">选择日期可查看人数。</p></section><section class="panel funnel"><h2>登录后的使用路径</h2><div class="steps">${stages.map(([n, x]) => `<div><div class="step-line"><span>${n}</span><b>${x} 人</b></div><div class="bar-track"><i style="width:${v.funnel.login ? (100 * x) / v.funnel.login : 0}%"></i></div></div>`).join('')}</div><p class="sub">同次登录会话按序匹配，末步仅计已关联同一任务的结果。</p></section></div><div class="lower"><section class="panel"><div class="row-between"><h2>最近对话</h2>${btn('查看全部', 'page', 'data-page="chats"', 'small-link')}</div>${recent}</section><section class="panel"><h2>模块提问分布</h2>${v.modules.map((r) => btn(mod(r.module) + '　' + r.amount + ' 轮', 'module', `data-module="${esc(r.module)}"`, 'op-module')).join('') || '<p class="op-muted">本期还没有提问。</p>'}</section></div><p class="op-muted">登录与页面埋点从 ${esc(dateTime(m.coverage))} 开始。此前的提问按本工作台已有的运行记录统计。</p>`;
}
const quantities = new Intl.NumberFormat('zh-CN');
const quantity = (value) => quantities.format(value);
const usageLabels = { master: '主 Agent', pet: '宠物生成', plugin: '模块执行' };
const tokenLabel = (r) => (r.known ? quantity(r.tokens) : r.missing ? '—' : '0');
async function usage(signal) {
  const v = await api(
    'usage',
    { days: state.usageDays, owner: state.filterOwner, day: state.usageDay },
    null,
    signal,
  );
  const m = v.totals;
  const controls = `<div class="op-controls">${select('查看范围', 'usage-owner', [['', '全部用户'], ...users.map((u) => [u.owner, u.name])], state.filterOwner)}<label>单日查看<input type="date" id="usage-day" value="${esc(state.usageDay)}" max="${today()}" /></label>${state.usageDay ? btn('返回期间统计', 'usage-period') : ''}${btn('刷新用量', 'refresh')}<span class="sub">更新于 ${esc(dateTime(v.measuredAt))}</span></div>`;
  const metrics = [
    ['已确认 Token', tokenLabel(m), m.known + ' 笔有用量回执 · ' + m.missing + ' 笔用量未留存'],
    ['主 Agent 调用', quantity(m.master), '已留存模型回执的对话和后续步骤'],
    ['模块执行', quantity(m.plugin), '实际调用模块执行器的次数'],
    ['宠物生成', quantity(m.pet), '基础形象和表情图集的生成尝试'],
  ];
  const cards = `<div class="metrics">${metrics.map(([label, n, hint], i) => `<div class="metric ${i ? '' : 'primary'}"><div class="metric-title">${label}</div><b class="metric-value">${n}</b><div class="metric-bottom">${hint}</div></div>`).join('')}</div>`;

  const owners = table(
    ['用户', '已确认 Token', '主 Agent', '模块执行', '宠物生成', '缺少用量'],
    v.people.map(
      (r) =>
        `<tr><td>${btn(who(r.owner), 'usage-owner', `data-owner="${esc(r.owner)}"`, 'op-link')}</td><td><b>${tokenLabel(r)}</b></td><td>${r.master}</td><td>${r.plugin}</td><td>${r.pet}</td><td>${r.missing}</td></tr>`,
    ),
  );
  const sources = table(
    ['来源', '模型或模块', '次数', '已确认 Token', '缺少用量'],
    v.sources.map(
      (r) =>
        `<tr><td>${usageLabels[r.source]}</td><td>${esc(r.name)}</td><td>${r.amount}</td><td>${r.source === 'plugin' ? '—' : tokenLabel(r)}</td><td>${r.source === 'plugin' ? '—' : r.missing}</td></tr>`,
    ),
  );
  return (
    controls +
    cards +
    `<section class="panel op-panel"><h2>用户用量</h2>${owners}</section><section class="panel op-panel"><h2>按来源和模型</h2>${sources}</section><p class="op-muted">Token 仅汇总供应方实际返回的用量。本地指令不产生模型调用；模块内部自行发起的外部调用需由插件单独记录。</p>`
  );
}
async function timeline(signal) {
  const owner = state.owner;
  const rows = owner ? (await api('timeline', { owner, day: state.day }, null, signal)).items : [];
  const asks = rows.filter((r) => r.kind === 'question').length,
    answers = rows.filter((r) => r.kind === 'answer').length;
  const controls = `<div class="op-controls">${select(
    '用户',
    'person',
    users.map((u) => [u.owner, u.name]),
    owner,
  )}<label>北京时间日期<input type="date" id="day" value="${esc(state.day)}" max="${today()}"/></label>${btn('前一天', 'prevday')}${btn('后一天', 'nextday', state.day >= today() ? 'disabled' : '')}${btn('今天', 'today')}${btn('查看当日用量', 'usage-day', `data-owner="${esc(owner)}" data-day="${esc(state.day)}"`, 'soft-btn')}</div>`;
  return (
    controls +
    `<section class="panel op-inner"><div class="panel-head"><div><h2>${esc(who(owner))} · ${esc(state.day)}</h2><p class="sub">${rows.length} 项活动 · ${asks} 次提问 · ${answers} 条工作台回复</p></div></div><div style="margin-top:15px">${rows.map((r) => `<article class="op-row" data-type="${esc(r.kind)}"><time>${time(r.at)}</time><i class="op-dot"></i><div><strong>${esc(kinds[r.kind] || r.kind)}</strong> ${r.module ? `<span class="op-badge">${esc(mod(r.module))}</span>` : ''}${r.detail ? `<span class="sub"> ${esc(detailText(r.detail))}</span>` : ''}${meta.content && ['question', 'answer'].includes(r.kind) ? btn(r.kind === 'answer' ? '查看工作台回复' : '查看本轮问答', 'turn', `data-id="${esc(r.id)}" data-owner="${esc(owner)}"`, 'small-link') : ''}${r.outcome ? `<div class="sub">${esc(outcomes[r.outcome])}</div>` : ''}</div></article>`).join('') || '<p class="empty">这一天没有可回看的活动。可以切换日期或用户。</p>'}</div></section>`
  );
}
async function listings(signal) {
  const auth = state.page === 'logins';
  const data = await api(
    state.page,
    {
      days: state.days,
      owner: state.filterOwner,
      status: state.status,
      q: state.q,
      offset: state.offset,
      module: state.module,
      mode: state.mode,
      visit: state.visit,
    },
    null,
    signal,
  );
  const statuses = auth ? ['auth_succeeded', 'auth_failed', 'auth_signed_out'] : Object.keys(outcomes);
  const extra = auth
    ? select(
        '登录方式',
        'mode',
        [
          ['', '全部方式'],
          ['interactive', '互动登录'],
          ['demo', '体验登录'],
          ['explicit', '主动退出'],
        ],
        state.mode,
      )
    : select('模块', 'module', [['', '全部模块'], ...meta.modules.map((v) => [v, mod(v)])], state.module);
  const filters = `<form class="op-controls" id="filterForm">${select('用户', 'filterOwner', [['', '全部用户'], ...users.map((u) => [u.owner, u.name])], state.filterOwner)}<label>搜索<input id="query" placeholder="用户或记录 ID" value="${esc(state.q)}"/></label>${select('状态', 'status', [['', '全部状态'], ...statuses.map((k) => [k, kinds[k] || outcomes[k]])], state.status)}${extra}${btn('搜索', 'search', 'type="submit"', 'dark-btn')}${btn('清除筛选', 'reset', 'type="button"')}</form>`;
  const chips = [
    state.filterOwner ? who(state.filterOwner) : null,
    state.module ? mod(state.module) : null,
    state.visit ? '同次登录访问' : null,
  ]
    .filter(Boolean)
    .map((x) => `<span class="op-badge">${esc(x)}</span>`)
    .join(' ');
  const rows = data.items.map((r) => {
    const u = r.owner
      ? btn(who(r.owner), 'day', `data-owner="${esc(r.owner)}" data-day="${date(r.at)}"`, 'op-link')
      : '身份未识别';
    return auth
      ? `<tr><td class="mono">${dateTime(r.at)}</td><td>${u}</td><td>${esc(kinds[r.kind])}</td><td>${esc(detailText(r.detail))}</td><td>${esc(r.device)}</td><td>${r.visit ? btn('同次对话', 'visit', `data-visit="${esc(r.visit)}" data-owner="${esc(r.owner)}"`, 'small-link') : ''}</td></tr>`
      : `<tr><td>${btn(mod(r.module) + '对话', 'conversation', `data-owner="${esc(r.owner)}" data-id="${esc(r.id)}"`, 'op-link')}<small class="cell-small">${esc(r.id.slice(0, 8))}</small></td><td>${u}</td><td>${r.amount}</td><td>${dateTime(r.at)}</td><td>${esc(outcomes[r.outcome])}</td></tr>`;
  });
  return `<section class="panel op-panel">${filters}${chips}${table(auth ? ['发生时间', '用户 · 日时间线', '事件', '方式 / 原因', '设备', '关联记录'] : ['对话', '用户 · 日时间线', '期间轮次', '最近提问', '末轮状态'], rows)}<div class="pager"><span>共 ${data.total} 条 · 第 ${Math.floor(state.offset / 25) + 1} 页</span><div>${btn('上一页', 'back', state.offset ? '' : 'disabled')}${btn('下一页', 'more', state.offset + 25 < data.total ? '' : 'disabled')}</div></div></section>`;
}
async function render() {
  const generation = ++version;
  request?.abort();
  request = new AbortController();
  nav();
  byId('content').innerHTML = '<div class="panel op-muted">正在读取…</div>';
  try {
    const html = await (
      state.page === 'traces'
        ? window.workbenchTrace.render
        : state.page === 'overview'
          ? overview
          : state.page === 'usage'
            ? usage
            : state.page === 'timeline'
              ? timeline
              : listings
    )(request.signal);
    if (generation === version) byId('content').innerHTML = html;
  } catch (e) {
    if (generation === version) {
      byId('content').innerHTML =
        `<section class="panel"><p class="op-muted op-error">${esc(e.message)}</p>${btn('重试', 'refresh')}</section>`;
    }
  }
}
function reset() {
  Object.assign(state, {
    usageDay: '',
    filterOwner: '',
    status: '',
    module: '',
    mode: '',
    visit: '',
    q: '',
    offset: 0,
  });
}
function go(page) {
  state.page = page;
  history.replaceState(null, '', '#' + page);
  render();
  window.scrollTo(0, 0);
}
function drawer(title, body) {
  const d = byId('detail');
  byId('drawer').innerHTML =
    `<div class="drawer-head row-between"><b>${esc(title)}</b>${btn('关闭', 'close')}</div>${body}`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
async function inspect(cmd, id, owner) {
  const generation = ++detailVersion;
  drawerRequest?.abort();
  drawerRequest = new AbortController();
  drawer('对话详情', '<p class="op-muted">正在读取…</p>');
  try {
    let html;
    if (cmd === 'turn') {
      const r = await api('turn', {}, { id, owner }, drawerRequest.signal);
      html = `<h2 class="drawer-title">本轮问答</h2><p class="sub">${esc(who(owner))} · 已记录本次查看 · 常见凭据与联系方式已遮盖</p>${r.items.map((m) => `<article class="turn ${m.role === 'assistant' ? 'agent' : ''}"><header><b>${m.role === 'assistant' ? '工作台回复' : '用户提问'}</b><time>${dateTime(m.at)}</time></header><p class="op-text">${esc(m.content) || '（空文本）'}</p></article>`).join('')}${r.items.some((m) => m.role === 'assistant') ? '' : '<p class="op-muted">这轮尚无可关联的工作台回复。</p>'}`;
    } else {
      const r = await api(
        'conversation',
        { id, owner, days: state.days, visit: state.visit },
        null,
        drawerRequest.signal,
      );
      html = `<h2 class="drawer-title">对话轮次</h2><p class="sub">${esc(who(owner))} · ${r.items.length} 轮</p>${r.items.map((t) => `<article class="turn"><header><b>${dateTime(t.at)}</b><span>${esc(outcomes[t.outcome])}</span></header><div class="op-actions">${meta.content ? btn('查看提问与工作台回复', 'turn', `data-owner="${esc(owner)}" data-id="${esc(t.id)}"`) : ''}${btn('当天时间线', 'day', `data-owner="${esc(owner)}" data-day="${date(t.at)}"`)}</div></article>`).join('')}`;
    }
    if (cmd === 'conversation' && !meta.content)
      html += '<p class="sub">当前权限可查看轮次和执行状态，阅读正文需另行授权。</p>';
    if (cmd === 'conversation')
      html +=
        '<p><a class="op-link" href="#traces?conversation=' +
        encodeURIComponent(id) +
        '&owner=' +
        encodeURIComponent(owner) +
        '">查看关联执行</a></p>';
    if (generation === detailVersion) drawer('对话详情', html);
  } catch (e) {
    if (generation === detailVersion)
      drawer('对话详情', `<p class="op-muted op-error">${esc(e.message)}</p>`);
  }
}
byId('detail').addEventListener('close', () => {
  detailVersion++;
  drawerRequest?.abort();
  byId('drawer').replaceChildren();
});
document.addEventListener('submit', (e) => {
  if (e.target.id === 'filterForm') {
    e.preventDefault();
    state.q = byId('query').value;
    state.offset = 0;
    render();
  }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'usage-owner' || e.target.id === 'usage-day') {
    if (e.target.id === 'usage-owner') state.filterOwner = e.target.value;
    else if (!e.target.value || e.target.value <= today()) state.usageDay = e.target.value;
    render();
    return;
  }
  if (e.target.id === 'person') {
    state.owner = e.target.value;
    render();
  }
  if (e.target.id === 'day' && e.target.value && e.target.value <= today()) {
    state.day = e.target.value;
    render();
  }
  if (['status', 'module', 'mode', 'filterOwner'].includes(e.target.id)) {
    state[e.target.id] = e.target.value;
    state.q = byId('query').value;
    state.offset = 0;
    render();
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-cmd]');
  if (!b) return;
  const { cmd, page, n, owner, day, id, module, visit, text } = b.dataset;
  if (cmd === 'usage-owner') {
    state.filterOwner = owner;
    render();
  } else if (cmd === 'usage-period') {
    state.usageDay = '';
    render();
  } else if (cmd === 'usage-day') {
    state.filterOwner = owner;
    state.usageDay = day;
    go('usage');
  } else if (cmd === 'page') {
    reset();
    go(page);
  } else if (cmd === 'days') {
    if (state.page === 'usage') state.usageDays = Number(n);
    else state.days = Number(n);
    state.offset = 0;
    render();
  } else if (cmd === 'module') {
    reset();
    state.module = module;
    go('chats');
  } else if (cmd === 'visit') {
    reset();
    state.filterOwner = owner;
    state.visit = visit;
    go('chats');
  } else if (cmd === 'day') {
    if (byId('detail').open) byId('detail').close();
    state.owner = owner;
    state.day = day;
    go('timeline');
  } else if (['prevday', 'nextday', 'today'].includes(cmd)) {
    state.day = cmd === 'today' ? today() : shift(state.day, cmd === 'nextday' ? 1 : -1);
    render();
  } else if (cmd === 'back' || cmd === 'more') {
    state.offset += cmd === 'more' ? 25 : -25;
    render();
  } else if (cmd === 'reset') {
    reset();
    render();
  } else if (cmd === 'point') byId('point').textContent = text;
  else if (cmd === 'refresh') render();
  else if (cmd === 'turn' || cmd === 'conversation') void inspect(cmd, id, owner);
  else if (cmd === 'close') byId('detail').close();
});
function route() {
  const hash = location.hash.slice(1).split('?')[0];
  if (byId('detail').open) byId('detail').close();
  state.page = Object.hasOwn(pages, hash) ? hash : 'overview';
  reset();
  render();
}
(async () => {
  try {
    meta = await api('bootstrap');
    users = (await api('people')).items;
    state.owner = users.find((u) => u.owner === meta.owner)?.owner || users[0]?.owner || '';
    route();
    window.addEventListener('hashchange', route);
  } catch (e) {
    byId('content').textContent = e.message;
  }
})();

document.addEventListener('refresh-trace', () => {
  if (state.page === 'traces') render();
});
