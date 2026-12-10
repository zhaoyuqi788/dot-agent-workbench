# 插件开发指南

一个插件负责一项业务如何执行、如何呈现。宿主负责账号、授权、DOT 路由、任务回执、版本选择和状态保存。[接口类型](plugin-api.d.ts)

## 从一个能运行的目录开始

~~~sh
npm run plugin:new -- notes 随手记
~~~

生成的目录如下。

~~~text
plugins/notes/1.0.0/
  manifest.json   注册信息、动作和浏览器资源
  server.js       处理页面或 DOT 发出的请求
  client.js       绘制页面并提交动作
~~~

用 `npm run dev` 启动开发工作台，默认地址为 `http://127.0.0.1:4174`。它每次启动使用新的临时数据库和独立会话，适合在同一开发版本里反复修改代码。改动后按 Ctrl+C 并重新启动，可在页面中保存笔记，也可输入 `@notes 保存 周五整理照片`。目录扫描自动发现插件。完成开发后，将稳定版本装入用 `npm start` 启动的持久工作台。

## 声明模块和动作

~~~json
{
  "protocol": 1,
  "id": "notes",
  "version": "1.0.0",
  "title": "随手记",
  "description": "保存笔记并在工作区查阅。",
  "keywords": ["笔记", "随手记"],
  "defaultAction": "save",
  "actions": [
    { "id": "save", "title": "保存笔记", "keywords": ["保存", "记录"] }
  ],
  "assets": ["client.js"],
  "surfaces": []
}
~~~

`id` 以小写字母开头，可含数字和连字符。版本为 `主.次.修订` 三段整数。清单与目录名称必须一致。`assets` 列出允许浏览器读取的同目录文件。可选 `style.css` 会被工作台自动加载，模块样式应把选择器限制在自己的页面内。

`@notes` 可以显式选定模块。DOT 会先匹配声明的动作和关键词，只有当前账号获授的模块才参与路由。无法匹配且已配置模型时，模型可以建议一个已声明的动作、打开页面或回答问题。执行前宿主会再次验证模块和动作。

## 接上执行逻辑

`initialState()` 提供某个账号在此版本的初始状态。`view(state, options)` 选择允许浏览器看到的字段。`run(input)` 执行一次请求，返回必填的 `text` 和可选的新 `state`。图片、密钥或内部提示词应留在需要它们的一端。

~~~js
export const initialState = () => ({ notes: [] });
export const view = state => state;

export function run({ fields, text, state }) {
  const note = String(fields.note || text).trim().slice(0, 2000);
  if (!note) return { text: '请输入一条笔记。' };
  const notes = [...state.notes, note].slice(-50);
  return { text: '已保存：' + note, state: { notes } };
}
~~~

已有 Agent 可直接在 `run` 中调用。如果 Agent 是 Python 服务，可以在模块服务端从部署配置获取固定地址，发送任务并把结果转换为 DOT 回执。下面的片段假设该服务接受 `question` 和 `selected_ids`，返回含 `answer` 的 JSON。

~~~js
export async function run({ text, selection }) {
  const response = await fetch(process.env.NOTES_AGENT_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question: text, selected_ids: selection }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error('Agent service returned ' + response.status);
  const result = await response.json();
  if (typeof result.answer !== 'string' || !result.answer.trim()) {
    throw new Error('Agent service returned an empty answer');
  }
  return { text: result.answer };
}
~~~

纯文本 Agent 也可以调用宿主提供的 `model.complete(messages)`。没有配置模型时该值为 `null`。反馈插件的 `ask` 动作展示了如何仅向模型发送本次选中资料，并在页面记录实际使用的来源。[反馈插件服务端](../plugins/feedback/1.0.0/server.js)

## 接入右侧页面

`client.js` 导出 `mount(root, ctx)`。宿主提供 `/ui.js` 中的原生 DOM 辅助函数，插件也可以使用自己的打包前端。浏览器使用 `ctx.run` 提交动作，执行完成后宿主刷新页面和 DOT 对话。

~~~js
import { h, button, field } from '/ui.js';

export function mount(root, ctx) {
  const input = h('input', { placeholder: '今天要记什么？' });
  root.append(
    h('h1', {}, ctx.manifest.title),
    field('新笔记', input),
    button('保存', () => ctx.run('save', { note: input.value }, '保存笔记')),
    h('ul', {}, ...ctx.view.notes.map(note => h('li', {}, note)))
  );
}
~~~

- `ctx.select(ids)` 将页面选中项交给 DOT。宿主只把选区和表单字段交给同一模块，服务端仍应检查 ID 是否属于当前账号可读取的数据。
- `ctx.context(readFields)` 可登记一个回调，按本轮对话选择要提供的表单字段。`ctx.memory` 用来暂存本浏览器页面草稿。需要重启后保留的数据应返回到 `state`。
- `ctx.run(action, fields, label)` 的 `label` 会出现在任务记录中。`fields` 交给执行函数，宿主不在回执里记录完整表单。
- `surfaces: ["avatar"]` 可以向 DOT 提供个人头像，浏览器入口须导出 `mountAvatar(root, view)`。当前工作台使用账号获授模块中按模块 ID 排序的首个头像提供方。[宠物模块](../plugins/pets/1.0.0/client.js)

## 状态、版本和失败

一次执行可以返回最长 24,000 个字符的 `text`，以及上限 1 MiB 的 JSON 状态。`savePng` 可以暂存一张 6 MiB 以内的 PNG，返回受账号和模块授权保护的本机访问路径。状态、生成的图片和成功回执在同一个 SQLite 事务中提交。并发写入同一状态时只接受首先提交的版本。会产生外部副作用的服务也应自行提供幂等机制，宿主不能撤销已经到达外部服务的操作。

更新插件时复制原目录到新版本，修改清单和代码，重启后可用 `npm run admin -- activate notes 1.1.0` 指定版本。该命令同样可用于回退。每个版本各自保存状态，历史任务保留原版本的回执和继续入口。需要迁移业务数据时由模块作者明确设计迁移方式，保留旧目录便于继续旧任务。

测试可以直接调用 `initialState`、`view` 和 `run`，也可以像仓内集成测试一样启动临时工作台，分别从 DOT 和页面提交相同的选择。[第三方插件接入与版本测试](../tests/plugins.test.js)
