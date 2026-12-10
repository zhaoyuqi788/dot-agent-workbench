'use strict';
window.workbenchTrace = (() => {
  const h = (s) => esc(s ?? ''),
    p = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const duration = (n) =>
    !Number.isFinite(n) || n < 0
      ? '未留存'
      : n < 1000
        ? Math.round(n) + ' ms'
        : n < 60000
          ? (n / 1000).toFixed(1) + ' 秒'
          : Math.floor(n / 60000) + ' 分 ' + Math.round((n % 60000) / 1000) + ' 秒';
  const badge = (s, type = '') => '<span class="tr-tag ' + type + '">' + h(s) + '</span>';
  const fact = (k, v) => '<div><small>' + h(k) + '</small><strong>' + h(v ?? '未留存') + '</strong></div>';
  function url(mods = {}, base = p()) {
    const q = new URLSearchParams(base);
    for (const [k, v] of Object.entries(mods)) {
      if (v === null || v === undefined || v === '') q.delete(k);
      else q.set(k, String(v));
    }
    return '#traces' + (q.size ? '?' + q : '');
  }
  const link = (text, mods, cls = 'tr-link', base) =>
    '<a class="' + cls + '" href="' + h(url(mods, base)) + '">' + h(text) + '</a>';
  function selector(k, label, vals, fmt = (x) => x) {
    const q = p();
    return (
      '<label>' +
      h(label) +
      '<select name="' +
      h(k) +
      '"><option value="">全部</option>' +
      vals
        .filter(Boolean)
        .map(
          (x) =>
            '<option value="' +
            h(x) +
            '"' +
            (q.get(k) === x ? ' selected' : '') +
            '>' +
            h(fmt(x)) +
            '</option>',
        )
        .join('') +
      '</select></label>'
    );
  }
  const statuses = { pending: '等待执行', done: '已完成', failed: '失败' };
  const intents = { discuss: '讨论', clarify: '澄清', execute: '执行' };
  const choices = new Set();
  function person(r) {
    return r.name || who(r.owner);
  }
  function status(r) {
    return statuses[r.status] || r.status;
  }
  function traceCard(r) {
    const facts = [
      ['用户', person(r)],
      ['模块', mod(r.module)],
      ['来源', r.source === 'dot' ? 'DOT' : '页面'],
      ['模块版本', r.version],
      ['执行状态', status(r)],
      ['开始时间', dateTime(r.at)],
      ['结束时间', dateTime(r.finished)],
      ['耗时', duration(r.finished == null ? null : r.finished - r.at)],
      ['模型', r.model],
      ['已确认 Token', r.tokens],
      ['意图', intents[r.intent]],
      ['页面回执', r.result],
    ];
    const body = meta.content
      ? btn('查看本次问答', 'turn', `data-id="${h(r.id)}" data-owner="${h(r.owner)}"`)
      : '';
    const actions = r.actions.map((a) => badge(a)).join(' ');
    const steps = r.steps
      .map((s) =>
        link('步骤 ' + s.step + ' · ' + (statuses[s.status] || s.status), {
          run: s.id,
          left: null,
          right: null,
        }),
      )
      .join('　');
    return `<section class="panel op-panel"><div class="row-between"><h2>${h(mod(r.module))} · 执行详情</h2>${body}</div><p class="sub">${h(r.id)}</p><div class="tr-facts">${facts.map(([k, v]) => fact(k, v)).join('')}</div>${actions ? '<h3>页面动作</h3><p>' + actions + '</p>' : ''}${steps ? '<h3>连续步骤</h3><p>' + steps + '</p>' : ''}</section>`;
  }
  async function render(signal) {
    const q = p();
    const back = link('返回执行列表', { run: null, left: null, right: null }, 'op-link');
    if (q.has('run'))
      return '<p>' + back + '</p>' + traceCard(await api('trace', { id: q.get('run') }, null, signal));
    if (q.has('left') && q.has('right')) {
      const pair = await Promise.all(
        ['left', 'right'].map((k) => api('trace', { id: q.get(k) }, null, signal)),
      );
      return '<p>' + back + '</p><div class="op-tr-compare">' + pair.map(traceCard).join('') + '</div>';
    }
    const offset = Number(q.get('offset') || 0);
    const data = await api('traces', { ...Object.fromEntries(q), days: state.days }, null, signal);
    const rows = data.items.map(
      (r) =>
        `<tr><td><input type="checkbox" data-tr-pick="${h(r.id)}" aria-label="选择 ${h(r.id)}" ${choices.has(r.id) ? 'checked' : ''}/></td><td>${link(mod(r.module) + ' · ' + r.id.slice(0, 8), { run: r.id }, 'tr-title-link')}</td><td>${h(person(r))}</td><td>${r.source === 'dot' ? 'DOT' : '页面'}</td><td>${h(status(r))}</td><td>${dateTime(r.at)}</td></tr>`,
    );
    const controls =
      selector(
        'owner',
        '用户',
        users.map((u) => u.owner),
        who,
      ) +
      selector('module', '模块', meta.modules, mod) +
      selector('status', '状态', Object.keys(statuses), (v) => statuses[v]);
    const pair = [...choices];
    return `<section class="panel op-panel"><div class="tr-filters" id="tr-filters">${controls}${q.has('conversation') ? link('清除对话筛选', { conversation: null, owner: null, offset: null }) : ''}</div><div class="row-between"><h2>执行记录</h2><a id="tr-compare" class="op-link" ${pair.length === 2 ? 'href="' + h(url({ left: pair[0], right: pair[1] })) + '"' : 'aria-disabled="true"'}>对比所选（${pair.length}/2）</a></div>${table(['对比', '运行', '用户', '来源', '状态', '开始时间'], rows)}<div class="pager"><span>共 ${data.total} 条 · 第 ${Math.floor(offset / 25) + 1} 页</span><div>${offset ? link('上一页', { offset: Math.max(0, offset - 25) }) : ''}　${offset + 25 < data.total ? link('下一页', { offset: offset + 25 }) : ''}</div></div></section>`;
  }
  document.addEventListener('change', (e) => {
    const field = e.target;
    if (field.closest('#tr-filters') && field.name) {
      location.hash = url({ [field.name]: field.value, offset: null });
      return;
    }
    const id = field.dataset.trPick;
    if (!id) return;
    if (field.checked && choices.size === 2) {
      field.checked = false;
      return;
    }
    if (field.checked) choices.add(id);
    else choices.delete(id);
    const a = document.getElementById('tr-compare'),
      pair = [...choices];
    a.textContent = '对比所选（' + pair.length + '/2）';
    if (pair.length === 2) {
      a.href = url({ left: pair[0], right: pair[1] });
      a.removeAttribute('aria-disabled');
    } else {
      a.removeAttribute('href');
      a.setAttribute('aria-disabled', 'true');
    }
  });
  return { render };
})();
