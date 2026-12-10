# 接入工作区插件

安装根目录默认为 `plugins/<id>/<版本>/`。宿主启动时登记每个发行版的内容摘要，授权、执行记录和当前版本存在 SQLite 中。DOT 的可路由目标来自当前账号的目录。插件以宿主权限运行，安装方应选择可信代码。与真实业务系统的连接由插件部署者提供。

## 轻量 JavaScript 接口

执行 `npm run plugin:new -- notes 随手记` 会生成可运行的 `manifest.json`、`server.js` 和 `client.js`。启动开发工作台即可看到「随手记」。仓库默认的 `plugins` 目录只有占位文件。

- 清单中用 `id`、`version`、`title` 和 `description` 登记模块。`actions` 声明动作，`defaultAction` 供自然语言路由使用。`assets` 列出浏览器可读取的文件，至少包含 `client.js`。可添加 `style.css` 和 `cover.webp`。
- 服务端导出 `initialState()`、`view(state, options)` 和 `run(input)`。返回 `{text, state?}`。宿主在同一事务内保存状态和任务回执，旧修订发生并发写入会返回 409。
- 客户端导出 `mount(root, ctx)`，可以返回卸载函数。`ctx.run(action, fields, label)` 从页面发起动作。`ctx.context(readFields)` 和 `ctx.select(ids)` 提供当前页面的表单和勾选项，DOT 对该页面说话时可使用它们。
- `data-dot-field="note"` 开放一个文本字段，`data-dot-control` 开放一个按钮或筛选控件，`data-dot-row="id"` 声明可选行。宿主只采集当前可见、可用的声明控件。填写和点击会再次核对页面修订。
- `@notes 保存 …` 会明确调用该模块。配置文本模型后，Master 也能根据模块说明选择 `discuss`、`clarify` 或 `execute`。模块只在可执行路由或用户明确操作下运行。[轻量接口类型](plugin-api.d.ts)

## Masteragent 原生工作区接口

将编译好的 `module.json`、`server.cjs`、`page.js`、`page.css` 放入版本目录。有首页封面时附 `cover.webp`。`module.json` 沿用 `protocol: 1`、`slot: "workspace"`、`title`、`description`、`routing`、`theme` 和 `pages`。子页 ID 使用 `<模块ID>_<子页ID>`。`homeAction` 可把入口放到首页标题旁，`homePanel` 可在首页挂载模块面板。[原生模块清单](../core/master/module-contract.ts)

~~~js
exports.createModule = ({ version }) => ({
  async execute({ owner, requestId, content, originalContent, signal }) {
    return { status: 'completed', content: version + ' · ' + content };
  }
});
~~~

宿主给工厂传入 `version` 和 `releaseDir`。执行器按原签名接收账号、请求编号、当前查询、原始用户消息和取消信号。返回 `status` 与 `content`，失败回执按失败处理。需要原企业基础设施的模块须自行适配其依赖。

`page.js` 的默认导出是 React 组件，可从 `globalThis[Symbol.for('masteragent.ui.v1')]` 取得共享的 `React`、`ReactDOM`、`JSX`、账号请求函数和宠物外观上下文。页面接收 `session`、`page`、`navigate`、`slot`、`run`，例如 `run('读取这条便笺')`。资料上传、语音及企业专属插槽未在此宿主实现。

## 版本与授权

修改已安装版本会触发摘要核验。新代码发布为新目录，重启后执行 `npm run admin -- activate notes 1.1.0`。回退时指定旧版。点击任务详情里的「继续此版本的任务」，宿主会按原始回执装载模块代码和状态。`grant` / `revoke` 对账号生效，模块资产、页面和后端执行均检查授权。[独立插件验收](../tests/plugins.test.js)
