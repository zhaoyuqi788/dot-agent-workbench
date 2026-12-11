# Masteragent 源码迁移对照

第一版 `f5066e9` 依据 Masteragent 的设计重写了一个小型工作台。下表中的本版是直接迁移后正在运行的代码。框架参考 V5.3 的正式构建留档和源码修订 `38f833e`，宠物参考独立模块源码修订 `3158de2`。运营观察台从原版独立模块修订 `f24cc0d` 直接迁入。仓库使用独立 Git 历史。

| 部分 | 第一版 | 本版直接沿用 | 移植和取舍 |
| --- | --- | --- | --- |
| 主 Agent | 关键词、显式模块名和简化的 JSON 路由 | `createMasterResponder`、上下文裁剪、结构化路由、模型回执、页面命令校验、连续目标和事件续读 | 将业务提示和固定路由改为按账号发现模块。模型从部署环境读取，账号和状态使用本地 SQLite。企业登录、生产 PostgreSQL、云发布控制器、业务任务调度和云端生产审计未迁入。 |
| DOT 和工作台 | 独立实现的绿色 DOM 页面 | 正式版的首页卡片、顶栏骨架、常驻左侧对话、发送框、账号草稿、页面上下文、悬浮入口、跨页步骤标记和 React 模块挂载器 | 换为蓝色主题，三张首页卡片对应对话、宠物、记录。内置模块为空时也可以用。原有业务导航、反馈和附件识别没有对应的服务接入。 |
| 宠物伴侣 | 示例像素形象和简化的生成/启用流程 | 原版工坊、三只预设、命名和称呼、拖动和动作、六种画风、上传参考图、基础预览、应用后补全表情、保存设计和手动重试 | 生成沿用原 worker 与 Python 图集校验，状态和回执存 SQLite。账号专属宠物、用户素材、历史设计、服务配置和额度均未复制。 |
| 语音 | 首版没有语音入口 | 根据原版语音模块的录音、WebRTC 连接、通话状态及悬浮宠物入口移植 | 提供听写、通话及 DOT 页面操作。语音服务、密钥和识别模型由部署者配置，业务专用语音审核未迁入。[语音指南](voice.md) |
| 运营观察台 | 只有账号、授权和版本管理命令 | 直接沿用原版侧栏、概览与漏斗、日期和账号筛选、时间线、登录与对话表格、正文抽屉、脱敏规则和顶栏授权入口 | 查询接入本地 SQLite，用量来自通用主 Agent、模块和宠物回执。追踪页展示运行、页面动作及比较；业务专用候选依据、外部工具详情、云端报错转发和真实运营记录未迁入。 |
| Sub Agent 扩展 | 自定义 JS 插件协议及两个演示插件 | 原生 `module.json` 清单、React 页面加载器与 `createModule` 执行签名，亦可使用原有 JS 脚手架 | 保留授权、内容摘要和按任务固定版本，默认安装业务插件 0 个。原企业执行器依赖的外部服务需由插件作者提供。 |

## 在代码中核对

- 主 Agent 的 [回答和回执](../core/master/responder.ts)、[页面路由](../core/master/routing.ts)、[页面动作校验](../core/master/workspace-contract.ts)、[连续操作](../core/master/workspace-flow.ts) 和 [事件流](../core/master/event-stream.ts) 都在正常请求路径上。
- 原始工作台组件见 [首页](../web/src/workbench/HomePage.tsx)、[对话面板](../web/src/workbench/ConversationPane.tsx)、[工作台外壳](../web/src/workbench/WorkbenchShell.tsx) 和 [原生模块加载器](../web/src/workbench/ModuleOutlet.tsx)。[工作台接线](../web/src/workbench/Workbench.tsx) 将这些组件接到本地宿主。
- 宠物的 [编辑器](../web/src/companion/PetStudio.tsx)、[浮动入口](../web/src/companion/FloatingPet.tsx)、[状态机](../core/pets/pet-studio.ts)、[生成 worker](../core/pets/pet-renderer.ts) 和 [图集检查](../core/pets/pet-atlas.py) 构成完整的创建与应用路径。
- 首页三张蓝色封面是本次新制的中性素材，存放在 [web/src/art](../web/src/art)。预设宠物和动作用的是迁入的原版素材。[界面截图](images/workbench-blue.png)
- 运营观察台的[页面和交互](../ops/public/admin.js)、[统计查询](../ops/queries.js)、[访问控制](../ops/module.js)与[执行追踪](../ops/traces.js)对应[使用说明](observability.md)。
