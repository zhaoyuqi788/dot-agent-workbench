# DOT Workbench

DOT Workbench 是一个可以自己运行的 Agent 工作台。开发者把子 Agent 的动作、执行逻辑和页面放进同一个插件。使用者可以在右侧选中资料，在左侧告诉 DOT 怎么处理，也可以直接点页面按钮。两个入口执行同一份插件代码，并把结果记在同一个账号下。

仓库附带**反馈收件箱**和**宠物工坊**。前者用六条虚构反馈演示带原文引用的任务，后者可以设计宠物、预览动作，并把选中的形象用作 DOT 头像。默认模式使用本地路由、像素绘制和 SQLite，首次体验无需外部账号或 API 密钥。

![选中三条反馈后，DOT 与工作区显示相同的归类和原话](docs/images/feedback-workspace.png)

## 在本机运行

准备 Node.js 24 或更新版本及 npm。获得私有仓访问权限后执行以下命令。

~~~sh
git clone https://github.com/zhaoyuqi788/dot-agent-workbench.git
cd dot-agent-workbench
npm ci
npm start
~~~

在浏览器打开 [本机工作台](http://127.0.0.1:4173)。首次访问会创建独立的体验账号。用同一浏览器刷新或重启服务可继续使用原空间，清除站点 Cookie 后会进入新的体验账号。需要跨浏览器登录时可以创建成员账号。

1. 在「反馈收件箱」勾选任意三条，在 DOT 输入「把这三条反馈归类，每个主题附一句原话」。点击右边的「整理所选反馈」也可以得到相同的主题和来源编号。
2. 在 DOT 输入 `@pets 生成一只名叫青禾的薄荷兔子`。进入「宠物工坊」切换待机、招手和小憩，再点「设为伙伴」。左侧 DOT 头像随之更新。
3. 打开顶部「任务记录」，点一条已完成任务的「按原版继续」。即使管理员升级了模块，这个入口仍会使用原来的版本。

![宠物工坊的动作预览、设计表单与已启用的 DOT 伙伴](docs/images/pet-studio.png)

## 接入自己的子 Agent

下面的脚手架会生成一个可以通过页面和 DOT 保存笔记的插件。它包含模块清单、服务端执行函数和浏览器页面。

~~~sh
npm run plugin:new -- notes 随手记
~~~

重启工作台，打开「随手记」或输入 `@notes 保存 今天的想法`。体验账号会看到新插件。对已有成员执行 `npm run admin -- grant alice notes` 即可授权。把 `plugins/notes/1.0.0/server.js` 的 `run` 接到自己的 Agent，再在 `client.js` 展示返回结果。涉及旧版本升级时，按下文创建新版本目录。

开发插件时可用 `npm run dev` 启动独立的临时工作台，默认端口为 4174。每次重启会重新载入代码并创建空的体验空间，便于在定版前反复修改。

- [插件开发指南](docs/plugins.md) 给出最小接口、页面选区、模型调用、外部服务适配和版本切换示例。
- [协议类型](docs/plugin-api.d.ts) 可直接查看服务端与浏览器分别收到哪些字段。
- [贡献指南](CONTRIBUTING.md) 说明本地开发、测试、PR 和维护者合并流程。

## 账号和任务

~~~sh
npm run admin -- create alice feedback,pets
npm run admin -- create reviewer feedback
npm run admin -- revoke alice pets
npm run admin -- grant alice pets
npm run admin -- list
~~~

`create` 向执行命令的终端显示一次随机访问密钥。成员在右上角点击当前空间，使用账号和密钥登录。模块目录、对话路由、页面资源、任务记录和宠物图片都会检查该账号的授权。宠物工坊的设计和启用状态按账号保存。

服务固定监听 `127.0.0.1`，每份 SQLite 数据目录运行一个服务进程。默认数据目录为 `.data/`。任务编号、用户输入、执行结果、插件状态和生成的图片保存在本机。可在停服后备份整个数据目录。多人共用时，设置 `DOT_DEMO=0` 并创建成员账号。若通过自己的 HTTPS 反向代理提供访问，保留原始 Host 并设置 `DOT_SECURE_COOKIE=1`。

## 可选的文本和图像服务

复制 `.env.example` 为 `.env`，按需配置后重启。以下变量只由服务端读取。插件是管理员安装的受信任代码，安装前应审阅其服务端和浏览器入口。

| 配置 | 用途 |
| --- | --- |
| `DOT_PORT`、`DOT_DATA_DIR`、`DOT_PLUGINS_DIR` | 自定义本机端口、数据目录、插件目录。默认分别为 `4173`、`.data`、`plugins`。 |
| `DOT_DEMO`、`DOT_SECURE_COOKIE` | `DOT_DEMO=0` 关闭体验访问，`DOT_SECURE_COOKIE=1` 启用 HTTPS 会话 Cookie。 |
| `DOT_MODEL_BASE_URL`、`DOT_MODEL_NAME`、`DOT_MODEL_API_KEY` | 提供兼容 Chat Completions 的模型。没有匹配到本地指令时，DOT 可向模型询问如何路由。插件也可显式调用模型。 |
| `DOT_IMAGE_BASE_URL`、`DOT_IMAGE_MODEL`、`DOT_IMAGE_API_KEY` | 启用宠物插画生成。服务须返回 `b64_json` 格式的 PNG。使用参考图时还需支持图像编辑接口。 |

Base URL 填到 API 前缀，例如 `https://api.openai.com/v1`。自托管服务可使用自己的地址，免鉴权端点可以省略密钥。接入文本模型后可在 DOT 输入 `@feedback 追问 所选反馈对导出功能有什么启发？`。该插件只把本次选择的原话和问题发送给模型；未选择时使用全部六条虚构反馈。

宠物的本地绘制支持四种物种、四种配色和三种装扮。选择外部图像模型后，可指定毛绒、线描、黏土、像素、剪纸或赛璐璐风格，并附一张参考图。浏览器先缩小参考图，在点击「生成设计」后发送到配置的图像服务。设计保存后仍由用户决定何时启用。外部服务的使用会按该服务的约定计费。[图像端点参考](https://developers.openai.com/api/reference/resources/images)

## 版本与执行方式

每个安装版本都有独立目录，例如 `plugins/feedback/1.0.0/`。首次启动时登记版本目录的 SHA-256 指纹，再次启动时核对。更改已安装插件时保留原目录，把新实现放入递增版本号的目录。默认启用已安装的最高版本，也可以显式选择或回退。

~~~sh
npm run admin -- activate feedback 1.0.0
~~~

每项任务记录模块、版本、操作、输入文字和结果。插件状态按账号、模块、版本分别保存。继续旧任务时会载入该版本的当前状态和前一条回执。新版本初次使用自己的初始状态。并发写入发生冲突时页面会提示刷新。进程意外中断的任务在下次启动时标记为失败，可核对后重新提交。

## 开发验证

~~~sh
npm test
npx playwright install chromium
npm run test:browser
~~~

服务测试启动临时数据库，使用本机模拟端点验证可选的文本与图像接口。浏览器测试覆盖选区、DOT 对话、创建并激活宠物、账号隔离、继续旧任务和移动端宽度。生产模型或付费图像服务均无需参与测试。

## 仓库状态

当前为私有预览版。仓内样例为虚构数据，像素宠物由随仓绘制代码生成。公开发布时将由维护者确定项目许可证。
