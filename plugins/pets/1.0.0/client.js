import { h, field, button } from '/ui.js';
import { species, colors, moods, styles, artStyles } from './options.js';
import { actor } from './sprite.js';

const select = (options, value) =>
  h(
    'select',
    {},
    ...Object.entries(options).map(([id, text]) =>
      h('option', { value: id, selected: id === value }, text),
    ),
  );
async function referencePng(file) {
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw new Error('请选择 8 MiB 以内的 PNG、JPEG 或 WebP。');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 384 / Math.max(bitmap.width, bitmap.height));
    const canvas = h('canvas', {
      width: Math.max(1, Math.round(bitmap.width * scale)),
      height: Math.max(1, Math.round(bitmap.height * scale)),
    });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  } finally {
    bitmap.close();
  }
}
export function mountAvatar(host, view) {
  host.replaceChildren(actor(view.active));
  host.title = view.active.name + ' · 打开宠物工坊';
}
export function mount(root, ctx) {
  const { view, memory } = ctx;
  const newest = view.designs.at(-1);
  if (memory.newest !== newest.id) {
    memory.previewId = newest.id;
    memory.newest = newest.id;
  }
  let chosen = view.designs.find((p) => p.id === memory.previewId) || view.active;
  let mood = memory.mood || 'idle';
  const preview = h('div', { class: 'pet-display' });
  const actions = h('div', { class: 'mood-list', role: 'group', 'aria-label': '预览动作' });
  const gallery = h('div', { class: 'pet-gallery' });
  const name = h('input', {
    value: memory.name ?? '',
    maxlength: 24,
    placeholder: '给新伙伴起个名字',
    required: true,
  });
  const brief = h(
    'textarea',
    { rows: 2, maxlength: 600, placeholder: '例如，一只爱打盹、喜欢晒太阳的小狐狸', required: true },
    memory.brief ?? '',
  );
  const kind = select(species, memory.kind || 'fox'),
    look = select(styles, memory.look || 'patch');
  const renderer = select(
    { pixel: '本地像素', ...(view.imageEnabled && { image: '配置的图像模型' }) },
    memory.renderer || 'pixel',
  );
  const art = select(artStyles, memory.art || 'plush');
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  const more = h(
    'div',
    { class: 'image-options', hidden: renderer.value !== 'image' },
    field('插画风格', art),
    field('参考图（可选）', file),
    h('small', { class: 'muted' }, '生成时会将描述和所选参考图发送给配置的图像服务。'),
  );
  renderer.onchange = () => {
    more.hidden = renderer.value !== 'image';
  };
  const formError = h('small', { role: 'status' });
  let color = memory.color || 'apricot';
  const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': '配色' });
  function paintSwatches() {
    swatches.replaceChildren(
      ...Object.entries(colors).map(([id, c]) =>
        h('button', {
          type: 'button',
          class: 'swatch',
          title: c.label,
          'aria-label': c.label,
          'aria-pressed': id === color,
          style: { backgroundColor: c.body },
          onClick: () => {
            color = id;
            memory.color = id;
            paintSwatches();
          },
        }),
      ),
    );
  }
  function repaint() {
    memory.previewId = chosen.id;
    memory.mood = mood;
    const active = view.activeId === chosen.id;
    actions.replaceChildren(
      ...Object.entries(moods).map(([id, label]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'mood',
            'aria-pressed': id === mood,
            onClick: () => {
              mood = id;
              repaint();
            },
          },
          label,
        ),
      ),
    );
    const figure = h(
      'div',
      { class: 'pet-stage' },
      h('span', { class: 'stage-label' }, '动作预览'),
      h('span', { class: 'stage-corner', 'aria-hidden': 'true' }, '✧'),
      h('div', { class: 'pet-floor' }),
      actor(chosen, mood),
      h('div', { class: 'stage-coordinates' }, chosen.renderer === 'image' ? 'PNG' : '40 × 40 PX'),
    );
    preview.replaceChildren(
      figure,
      h(
        'div',
        { class: 'pet-caption' },
        h(
          'div',
          {},
          h('h2', {}, chosen.name),
          h(
            'p',
            {},
            species[chosen.species] +
              ' · ' +
              colors[chosen.color].label +
              ' · ' +
              (artStyles[chosen.artStyle] || styles[chosen.style]),
          ),
        ),
        active
          ? h('span', { class: 'current-pet' }, '当前伙伴')
          : button(
              '设为伙伴',
              () => ctx.run('activate', { designId: chosen.id }, '启用伙伴 ' + chosen.name),
              'primary',
            ),
      ),
      actions,
    );
    gallery.replaceChildren(
      ...view.designs.map((p) =>
        h(
          'button',
          {
            type: 'button',
            class: 'pet-card',
            'aria-pressed': chosen.id === p.id,
            onClick: () => {
              chosen = p;
              repaint();
            },
          },
          actor(p),
          h('span', {}, p.name),
          p.id === view.activeId ? h('small', {}, '使用中') : null,
        ),
      ),
    );
  }
  function values() {
    return {
      name: name.value.trim(),
      brief: brief.value.trim(),
      species: kind.value,
      style: look.value,
      color,
      renderer: renderer.value,
    };
  }
  const form = h(
    'form',
    {
      class: 'panel pet-form',
      onInput: () =>
        Object.assign(memory, {
          name: name.value,
          brief: brief.value,
          kind: kind.value,
          look: look.value,
          renderer: renderer.value,
          art: art.value,
        }),
      onSubmit: async (e) => {
        e.preventDefault();
        formError.textContent = '';
        const valuesNow = values();
        try {
          if (valuesNow.renderer === 'image') {
            valuesNow.artStyle = art.value;
            valuesNow.referencePng = await referencePng(file.files[0]);
          }
          await ctx.run('design', valuesNow, '生成伙伴 ' + valuesNow.name);
        } catch (error) {
          formError.textContent = error.message;
        }
      },
    },
    h('h2', {}, '设计新伙伴'),
    field('名字', name),
    h('div', { class: 'pet-fields' }, field('物种', kind), field('风格', look)),
    h('div', { class: 'field' }, h('span', {}, '配色'), swatches),
    field('设计描述', brief),
    view.imageEnabled ? field('生成方式', renderer) : null,
    view.imageEnabled ? more : null,
    h('button', { class: 'button primary', type: 'submit' }, '生成设计'),
    formError,
  );
  ctx.context((line) =>
    /当前表单|右侧设置|右边的设置/.test(line) ? { ...values(), renderer: 'pixel' } : {},
  );
  paintSwatches();
  repaint();
  root.append(
    h(
      'header',
      { class: 'page-head' },
      h('div', {}, h('h1', {}, '宠物工坊'), h('p', {}, '设计自己的伙伴，带它一起使用 DOT。')),
      h('span', { class: 'version' }, 'v' + ctx.manifest.version),
    ),
    h('div', { class: 'pet-layout' }, h('section', { class: 'panel pet-preview' }, preview), form),
    h(
      'section',
      { class: 'pet-collection' },
      h(
        'div',
        { class: 'panel-title' },
        h('h2', {}, '我的伙伴'),
        h('span', { class: 'muted small' }, view.designs.length + ' 个设计'),
      ),
      gallery,
    ),
  );
}
