# 贡献指南

**简体中文** · [English](CONTRIBUTING.en.md)

欢迎通过 [Issues](https://github.com/zhaoyuqi788/dot-agent-workbench/issues) 报告问题或讨论改进。提交代码时，先 Fork 仓库，在自己的分支完成改动和验收，再向主仓的 `main` 提交 Pull Request。框架改动放在主仓，业务实现放在独立插件中。

## 第一次开发

1. 安装 Node.js 24 和 npm，克隆仓库，执行 `npm ci`。
2. 安装 Python 3，在虚拟环境中执行 `python -m pip install -r core/pets/requirements.txt`。运行测试时可激活虚拟环境，或设置 `DOT_PYTHON` 为对应解释器路径。
3. 用 `git switch -c feature/简短名称` 创建分支，运行 `npm run dev`。开发工作台使用临时数据和独立会话，正常退出时清理该次临时目录。
4. 打开本机 `http://127.0.0.1:4174`，通过真实入口复现要改的行为。开发一个插件时可先运行 `npm run plugin:new -- notes 随手记`。[插件契约](docs/plugins.md)

## 改动应放在哪里

| 范围 | 目录与约定 |
| --- | --- |
| 主 Agent、页面动作 | `core/master`。模型返回须经过结构、页面权限和流程校验。新增可执行控件应由页面声明，将回执纳入测试。 |
| 宠物 | `core/pets` 与 `web/src/companion`。核对账号隔离、修订冲突、生成失败和用户主动应用形象。 |
| 语音 | `web/src/voice`、`src/voice*.js` 和 `core/voice`。覆盖听写草稿、通话中的 DOT 指令、取消和麦克风释放。 |
| 工作台界面 | `web/src/workbench`。保持首页图上文下、DOT 的展开收起、移动端可读性。使用通用素材或有权贡献的图像。 |
| 插件宿主 | `src`。已使用的插件版本保持内容固定，发布改动时递增版本并保留旧目录。 |

## 本地验收

~~~sh
npm run format:check
npm run check
npm test
npx playwright install chromium
npm run test:browser
~~~

Linux 首次安装浏览器可使用 `npx playwright install --with-deps chromium`。已有 Chrome 时可令 `DOT_BROWSER_BIN` 指向可执行文件。设置 `DOT_SCREENSHOTS` 为本机目录即可保存验收截图。服务测试使用临时账号、临时插件和本地图像提供方替身，会运行真实的图集处理。测试无需模型密钥。

观察台改动用临时成员验证普通账号、统计权限、正文权限和撤权。提交截图时使用合成账号和消息。每个指标应能追溯到相应的运行或提供方回执；缺少用量应单列。[运营观察台](docs/observability.md)

语音改动请覆盖拒绝麦克风、取消录音、权限隔离和服务端释放通话。测试使用合成音频与临时账号。模型权重、真实录音和服务端密钥保存在部署环境。[语音指南](docs/voice.md)

## 提交改动

- **问题报告**写清操作步骤、预期和实际结果，附上相关 Node.js、浏览器或插件版本。用合成资料复现。
- **Pull Request**写明用户可见的变化、验证命令及结果。界面改动附运行截图，协议改动附示例和兼容说明。
- **合入前**核对资料来源、测试、旧任务版本和文档。凭据、内部服务地址、业务数据、个人宠物和数据库保存在本地，提交前检查暂存区。
- 仓内附有 [GitHub Actions 配置示例](docs/examples/github-actions.yml)。本地验收命令可以直接运行。
