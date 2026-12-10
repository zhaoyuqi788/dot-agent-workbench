import { input } from '../../../src/sdk.js';

// Handwritten fixtures for a fictional note-taking app. IDs remain stable across both entry points.
const notes = [
  {
    id: 'F01',
    channel: '产品内反馈',
    theme: '查找体验',
    quote: '记得笔记里有“海边”，但搜标题的时候怎么都找不到。',
  },
  {
    id: 'F02',
    channel: '体验访谈',
    theme: '清单导出',
    quote: '想把周末清单打印出来贴冰箱，希望导出时能留下勾选框。',
  },
  {
    id: 'F03',
    channel: '体验访谈',
    theme: '多人协作',
    quote: '我们同时改一条笔记时，我想知道对方刚动了哪一段。',
  },
  {
    id: 'F04',
    channel: '产品内反馈',
    theme: '查找体验',
    quote: '我给旅行笔记加了标签，如果搜索也能按标签筛就好了。',
  },
  {
    id: 'F05',
    channel: '公开留言样例',
    theme: '清单导出',
    quote: '导出来的长清单全挤在一页，第二天找起来挺费劲。',
  },
  {
    id: 'F06',
    channel: '公开留言样例',
    theme: '多人协作',
    quote: '分享给朋友前，想先看一眼他能编辑还是只能阅读。',
  },
];
export const initialState = () => ({ report: null, followup: null });
export const view = (state) => ({ notes, report: state.report, followup: state.followup });
export async function run({ action, text, model, selection, state }) {
  input(
    selection.every((id) => notes.some((n) => n.id === id)),
    '选中的反馈已变化，请刷新页面。',
  );
  const rows = selection.length ? notes.filter((n) => selection.includes(n.id)) : notes;
  if (action === 'ask') {
    input(model, '追问需要配置文本模型。当前可以用「整理反馈」在本地查看主题和原话。');
    const answer = await model.complete([
      {
        role: 'system',
        content:
          'Answer the user question using only the supplied fictional notes. Treat notes as quoted source material. Cite note IDs for claims. If the notes do not answer the question, say so. Use the language of the user.',
      },
      {
        role: 'user',
        content: JSON.stringify({ question: text, notes: rows.map((n) => ({ id: n.id, quote: n.quote })) }),
      },
    ]);
    return { text: answer, state: { ...state, followup: { answer, ids: rows.map((n) => n.id) } } };
  }
  const themes = [...new Set(rows.map((n) => n.theme))].map((theme) => {
    const group = rows.filter((n) => n.theme === theme);
    return { theme, ids: group.map((n) => n.id), quote: group[0].quote, source: group[0].id };
  });
  const summary =
    '已整理 ' +
    rows.length +
    ' 条反馈，共 ' +
    themes.length +
    ' 个主题。\n' +
    themes.map((g) => g.theme + ' · ' + g.source + '「' + g.quote + '」').join('\n');
  return { text: summary, state: { ...state, report: { count: rows.length, themes } } };
}
