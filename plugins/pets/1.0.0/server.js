import { randomUUID, createHash } from 'node:crypto';
import { input } from '../../../src/sdk.js';
import { species, colors, styles, artStyles, originPet } from './options.js';

export const initialState = () => ({ activeId: originPet.id, designs: [originPet] });
export const view = (state, options) => ({
  ...state,
  active: state.designs.find((p) => p.id === state.activeId),
  imageEnabled: options.imageEnabled,
});
function option(field, options, line, aliases, fallback) {
  if (field !== undefined && field !== '') {
    input(typeof field === 'string' && Object.hasOwn(options, field), '宠物设计选项无效。');
    return field;
  }
  return (
    Object.keys(options).find((key) =>
      [
        key,
        typeof options[key] === 'string' ? options[key] : options[key].label,
        ...(aliases[key] || []),
      ].some((word) => line.toLowerCase().includes(word)),
    ) || fallback
  );
}
export async function run({ action, text, fields, state, image, savePng }) {
  const latest = state.designs.at(-1);
  if (action === 'studio') {
    const active = state.designs.find((p) => p.id === state.activeId);
    return {
      text:
        '当前 DOT 伙伴是' +
        active.name +
        '。工坊里有 ' +
        state.designs.length +
        ' 个设计，可以预览动作或创建新伙伴。',
    };
  }
  if (action === 'activate') {
    const named = [...state.designs].reverse().find((p) => text.includes(p.name));
    const designId = fields.designId || named?.id || latest.id;
    const pet = state.designs.find((p) => p.id === designId);
    input(pet, '请先选择当前账号保存的设计。');
    return { text: '已将' + pet.name + '设为你的 DOT 伙伴。', state: { ...state, activeId: pet.id } };
  }
  input(state.designs.length < 40, '此工坊已达到 40 个设计的上限。');
  input(
    (fields.brief === undefined || typeof fields.brief === 'string') &&
      (fields.name === undefined || typeof fields.name === 'string'),
    '名字和设计描述须为文字。',
  );
  input(fields.renderer === undefined || ['pixel', 'image'].includes(fields.renderer), '生成方式未知。');
  const brief = (fields.brief || text).trim();
  input(brief.length >= 1 && brief.length <= 600, '请把设计描述控制在 1 到 600 字。');
  const name = (
    fields.name ||
    /(?:名叫|叫做|叫|名为)[「“"]?([\p{L}\d_-]{1,18}?)(?=的|[，。、“”"\s]|$)/u.exec(brief)?.[1] ||
    '新伙伴'
  ).trim();
  input(name.length >= 1 && name.length <= 24, '伙伴名字需要 1 到 24 个字符。');
  const pet = {
    id: randomUUID(),
    name,
    brief,
    species: option(
      fields.species,
      species,
      brief,
      { rabbit: ['兔'], cat: ['猫'], bear: ['熊'], fox: ['狐'] },
      'fox',
    ),
    color: option(
      fields.color,
      colors,
      brief,
      { mint: ['绿'], lilac: ['紫'], blue: ['蓝'], apricot: ['橙'] },
      'apricot',
    ),
    style: option(fields.style, styles, brief, { patch: ['围巾'], dotted: ['斑点'] }, 'classic'),
    seed: createHash('sha256')
      .update(name + brief)
      .digest()[0],
    renderer: 'pixel',
  };
  if (fields.renderer === 'image') {
    input(image, '当前未配置图像服务，可以使用本地像素生成。');
    pet.artStyle = option(fields.artStyle, artStyles, brief, {}, 'plush');
    let reference;
    if (fields.referencePng) {
      input(
        typeof fields.referencePng === 'string' &&
          fields.referencePng.length <= 900000 &&
          /^[A-Za-z0-9+/]+=*$/.test(fields.referencePng),
        '参考图格式无效。',
      );
      reference = Buffer.from(fields.referencePng, 'base64');
      input(
        reference.length >= 24 && reference.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
        '请提供 PNG 参考图。',
      );
    }
    const bytes = await image.draw(
      'Draw one centered full-body friendly companion on a simple pastel background. Preserve any reference character identity. Character: ' +
        species[pet.species] +
        ', palette: ' +
        colors[pet.color].label +
        ', garment: ' +
        styles[pet.style] +
        ', illustration style: ' +
        artStyles[pet.artStyle] +
        '. User brief: ' +
        brief,
      reference,
    );
    pet.imageUrl = savePng(bytes);
    pet.renderer = 'image';
  }
  return {
    text: '已保存' + name + '的设计。可以在工坊预览，满意后点「设为伙伴」。',
    state: { ...state, designs: [...state.designs, pet] },
  };
}
