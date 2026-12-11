# DOT Agent Workbench

**简体中文** · [English](README.en.md)

从 Masteragent V5.3 迁出的蓝色工作台。主 Agent 读取当前页面和最近对话，决定回复、切页或调用已授权的模块。DOT 是用户和主 Agent 对话的地方，收起后会变成可拖动的宠物。仓库内置宠物伴侣，业务 Sub Agent 由使用者自行接入。

![蓝色工作台的真实运行截图](docs/images/workbench-blue.png)

## 本地启动

需要 Node.js 24 和 npm。在仓库根目录运行以下命令。

~~~sh
npm ci
npm start
~~~

浏览器打开 **http://127.0.0.1:4173**。默认会创建独立的本地体验账号。首次进入可以选择宠物，也可以先用默认的小羊。比如在 DOT 里输入「查看任务记录」，右侧会切到记录页。刷新后，账号、宠物和历史都保存在本机。

## 工作台里有什么

| 入口 | 可以做什么 |
| --- | --- |
| DOT 对话 | 点击悬浮宠物展开对话，保留账号草稿和近期消息。主 Agent 可以读取授权页面的字段、勾选项和控件，导航或逐步操作，按实际回执继续。 |
| 语音 | 用麦克风听写到草稿，或从声波按钮与 DOT 通话、操作当前页面。可选浏览器听写、本机 Whisper、转写 API 和实时 WebRTC。 |
| 宠物工坊 | 选择小羊、小水獭或腊肠狗，编辑名字、宠物对你的称呼，预览动作。接入图像服务后可以上传参考图、切换六种画风，依次生成基础形象和扩展表情。 |
| 任务记录 | 查看当前账号的对话和模块执行结果，从已保存的模块任务继续时沿用原版本。 |
| 运营观察台 | 顶栏柱状图进入跨账号概览、用量、时间线、登录历史、对话与执行追踪。统计和正文权限单独授予。 |
| 插件 | 挂载第三方工作区、页面、封面和执行器。账号授权控制展示和调用，发布目录按版本固定。初始业务插件数为零。 |

[DOT 展开效果](docs/images/dot-blue.png) · [宠物工坊](docs/images/pet-studio-blue.png) · [手机效果](docs/images/mobile-blue.png) · [源码迁移对照](docs/migration.md)

## 进入运营观察台

在工作台使用的数据目录下为成员开通统计权限。首次创建成员时请保存命令显示的访问密钥。

~~~sh
npm run admin -- create observer
npm run admin -- ops observer metrics
~~~

用该账号登录后点击右上角柱状图，或直接打开 **http://127.0.0.1:4173/ops/**。需要阅读单轮问答时可授予正文权限，读取会记入审计。[权限和指标说明](docs/observability.md) · [页面截图](docs/images/ops-blue.png)

## 模型和生成

自托管时，将 `.env.example` 复制为 `.env`，分别配置自己的文本和图像 API，然后重启工作台。同一部署上的成员可在顶栏选择已配置的文本模型。个人聊天订阅的网页登录尚未接入。

| 环境变量 | 用途 |
| --- | --- |
| `DOT_MODEL_BASE_URL`、`DOT_MODEL_NAME`、`DOT_MODEL_API_KEY` | OpenAI 兼容的 Chat Completions 服务。回复须遵循 Master 的结构化路由协议。 |
| `DOT_MODEL_CHOICES` | 同一服务提供的其他模型 ID，用逗号分隔。点击顶栏模型入口轮换，选择按账号保存。 |
| `DOT_IMAGE_BASE_URL`、`DOT_IMAGE_MODEL`、`DOT_IMAGE_API_KEY` | 图像服务须支持 `/images/generations` 和 `/images/edits`、透明 1536×1024 PNG 和 `b64_json` 返回。 |
| `DOT_PYTHON` | 图集校验和处理所用的 Python 3 可执行文件，默认 `python3`。 |
| `DOT_PORT`、`DOT_DATA_DIR`、`DOT_PLUGINS_DIR` | 默认分别为 `4173`、`.data`、`plugins`。 |
| `DOT_DEMO`、`DOT_SECURE_COOKIE` | 设 `DOT_DEMO=0` 启用成员登录。HTTPS 反向代理部署可设 `DOT_SECURE_COOKIE=1`。 |

基础指令和三只预设宠物可离线使用。自定义生成需要 Python 3、Pillow 和图像服务。安装图集依赖可以使用专用虚拟环境。

~~~sh
python3 -m venv .venv
.venv/bin/python -m pip install -r core/pets/requirements.txt
~~~

在 `.env` 中设置 `DOT_PYTHON=.venv/bin/python`。一次自定义形象先生成六个基础动作，预览满意后点击「使用这个形象」，才会发起六个补充表情的第二次请求。失败的生成由用户手动重试。

## 用语音操作 DOT

点击输入框旁的麦克风开始听写。点击悬浮宠物旁的声波按钮可以直接通话。语音指令和键盘输入共用 DOT 的账号授权与执行回执。本机模型、转写服务和实时通话的配置方法见[语音指南](docs/voice.md)。

## 接入自己的 Sub Agent

~~~sh
npm run plugin:new -- notes 随手记
npm run dev
~~~

开发入口为 **http://127.0.0.1:4174**。打开「随手记」页面，或在 DOT 中输入 `@notes 保存 周五整理照片`。脚手架按需生成在本地插件目录。原生工作区也可以用 `module.json`、`createModule(host).execute` 和 React 的 `page.js` 接入。[两种接口和权限说明](docs/plugins.md)

持久工作台可通过以下命令管理版本和账号。`create` 只显示一次成员密钥。

~~~sh
npm run admin -- list
npm run admin -- create reader notes
npm run admin -- grant reader notes
npm run admin -- revoke reader notes
npm run admin -- activate notes 1.0.0
~~~

## 代码与贡献

`core/master` 是主 Agent 路由、页面协议和事件流，`core/pets` 是宠物状态机、生成 worker 和图集处理。`web/src/workbench` 与 `web/src/companion` 是迁入的界面，`src` 提供本地账号、SQLite、HTTP 和插件宿主。账号、生成图片、参考图、运行记录和 API 密钥均留在部署环境。

本项目采用 [MIT 许可证](LICENSE)。第三方依赖及上游许可信息见 [第三方声明](docs/third-party.md)。开发环境、验收和 PR 流程见 [贡献指南](CONTRIBUTING.md)。
