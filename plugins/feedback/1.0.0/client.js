import { h, button } from '/ui.js';

export function mount(root, ctx) {
  const { notes, report } = ctx.view;
  const selected = new Set(ctx.selection.filter((id) => notes.some((note) => note.id === id)));
  const count = h('span', { class: 'feedback-count' });
  const go = button(
    '整理全部反馈',
    () =>
      ctx.run('summarize', {}, selected.size ? '整理选中的 ' + selected.size + ' 条反馈' : '整理全部反馈'),
    'primary',
  );
  const checks = [];
  const all = h('input', {
    type: 'checkbox',
    'aria-label': '选择全部反馈',
    onChange: () => {
      selected.clear();
      if (all.checked) for (const n of notes) selected.add(n.id);
      checks.forEach(([id, box]) => {
        box.checked = selected.has(id);
      });
      update();
    },
  });
  function update() {
    ctx.select([...selected]);
    all.checked = selected.size === notes.length;
    all.indeterminate = selected.size > 0 && !all.checked;
    count.textContent = selected.size
      ? '已选 ' + selected.size + ' / ' + notes.length
      : notes.length + ' 条反馈';
    go.textContent = selected.size ? '整理所选反馈' : '整理全部反馈';
  }
  const rows = notes.map((note, index) => {
    const box = h('input', {
      type: 'checkbox',
      checked: selected.has(note.id),
      'aria-label': '选择 ' + note.id,
      onChange: () => {
        if (box.checked) selected.add(note.id);
        else selected.delete(note.id);
        update();
      },
    });
    checks.push([note.id, box]);
    return h(
      'label',
      { class: 'feedback-row' },
      box,
      h('span', { class: 'note-id' }, note.id),
      h('span', { class: 'quote' }, note.quote, h('small', {}, note.channel)),
      h('span', { class: 'theme theme-' + (index % 3) }, note.theme),
    );
  });
  const reportBox = h(
    'section',
    { class: 'panel feedback-report' },
    h(
      'div',
      { class: 'panel-title' },
      h('h2', {}, '整理结果'),
      report ? h('span', { class: 'small muted' }, report.count + ' 条来源') : null,
    ),
  );
  if (report)
    for (const theme of report.themes)
      reportBox.append(
        h(
          'div',
          { class: 'report-theme' },
          h('strong', {}, theme.theme),
          h('p', {}, '「' + theme.quote + '」'),
          h('small', {}, '原话 ' + theme.source + ' · 关联 ' + theme.ids.join('、')),
        ),
      );
  else reportBox.append(h('p', { class: 'muted' }, '整理后将显示主题和对应的反馈原话。'));
  if (ctx.view.followup)
    reportBox.append(
      h(
        'div',
        { class: 'report-theme' },
        h('strong', {}, '最近追问'),
        h('p', {}, ctx.view.followup.answer),
        h('small', {}, '本次使用的反馈 ' + ctx.view.followup.ids.join('、')),
      ),
    );
  root.append(
    h(
      'header',
      { class: 'page-head' },
      h('div', {}, h('h1', {}, '反馈收件箱'), h('p', {}, '挑选反馈，按主题整理，随时对回原话。')),
      h('span', { class: 'version' }, 'v' + ctx.manifest.version),
    ),
    h(
      'section',
      { class: 'panel feedback-panel' },
      h('div', { class: 'feedback-bar' }, h('label', { class: 'feedback-select' }, all, count), go),
      ...rows,
      h('div', { class: 'feedback-foot' }, '样例数据 · 虚构笔记产品的用户反馈'),
    ),
    reportBox,
  );
  update();
}
