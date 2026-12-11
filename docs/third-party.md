# 第三方声明

Masteragent 的 Agent 源代码树附带 [Prime / Pi 的 MIT 许可文本](licenses/prime-mit.txt)，迁入的 Agent 目录保留上游声明。本项目采用 [MIT 许可证](../LICENSE)。

React、React DOM、Lucide React、TypeBox、esbuild、TypeScript、Prettier 和 Playwright 的版本记录在 `package-lock.json`，各自许可随相应 npm 包分发。自定义宠物生成的图集处理使用 Pillow。本机语音转写可选用 faster-whisper、CTranslate2 和 PyAV；部署者另行安装模型，并依照所选模型的许可使用。标准宠物素材来自迁入的宠物模块，首页蓝色封面为本项目新生成。
## 蓝色首页封面

使用内置 imagegen 生成一张三栏原图，再按上、中、下三个画面分别导出 [DOT 对话](../web/src/art/conversation.jpg)、[宠物工坊](../web/src/art/companion.jpg) 和 [任务记录](../web/src/art/history.jpg)。其中的羊是首页插图，实际可拖动的宠物沿用原版图集。

<details><summary>生成提示词</summary>

Create a single high-end editorial still-life cover atlas for a blue agent workbench homepage. One square image divided into exactly THREE edge-to-edge HORIZONTAL bands of equal height stacked top to bottom, hard cuts at 1/3 and 2/3, no margins or gutters. Each band is a separately composed superwide photograph, with the main subject centered horizontally and vertically and comfortably within its band. TOP: two sculptural translucent cobalt and frosted blue glass speech bubbles resting together on a pale sky-blue photography stage, physically plausible refraction, sunny window-light caustics. MIDDLE: one small ivory curly-wool plush lamb mascot with soft taupe face and tiny black eyes standing on a pale powder-blue paper studio set, close still life, highly tactile wool, subtle shadow, gentle and quietly charming. BOTTOM: a stack of three open translucent cornflower, indigo and milky acrylic document trays with a few cream paper sheets, deep indigo studio backdrop, grazing light, contemporary industrial design. Maintain well-defined silhouettes, rich optical details, quiet editorial art direction, brushed paper, selective cobalt accents. All objects entirely contained in their own band. No text, numbers, words, logos, watermarks or line drawings anywhere.
</details>
