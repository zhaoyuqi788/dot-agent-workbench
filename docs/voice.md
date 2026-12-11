# DOT 语音

展开 DOT，点击输入框旁的麦克风开始听写，再点一次将识别结果追加到草稿。可以编辑后发送，也可以在录音过程中取消。点击声波图标开始通话，悬浮宠物旁也有同一个入口。再次点击通话按钮或按 Esc 即可结束。

![DOT 听写和通话入口](images/voice-blue.png)

## 识别和通话方式

| 方式 | 部署设置 | 使用体验 |
| --- | --- | --- |
| 浏览器听写 | 浏览器支持 SpeechRecognition 时可直接使用 | 由浏览器提供识别，可能调用浏览器厂商的在线服务。 |
| 本机转写 | 安装下述 Python 依赖，指定本地模型目录 | 录音在工作台主机识别。适合自托管及离线使用。 |
| 转写 API | 配置兼容的 `/audio/transcriptions` 地址和模型 | 工作台服务端将单段录音交给所选服务，识别结果回到当前账号。 |
| 实时语音 | 配置兼容的 `/realtime/calls` WebRTC 服务 | 可边听边说、打断回复。涉及工作台操作时，通话调用当前账号的 DOT，再根据实际回执回答。 |

本机和 API 转写任选其一。没有配置实时服务时，通话使用当前的识别方式，停顿后将一句话交给 DOT，再用浏览器的朗读功能播放回答。也可以点「说完了」结束当前一句。文本模型按工作台原有设置使用。本地指令可以直接试「查看任务记录」或「打开宠物工坊」。

## 本机转写

准备一个已下载、适合当前语言的 faster-whisper / CTranslate2 模型目录，其中应有 `model.bin`、分词器和配置文件。下例假定模型放在 `models/whisper-small`。从仓库根目录执行以下命令。

~~~sh
python3 -m venv .venv
.venv/bin/python -m pip install -r core/voice/requirements.txt
~~~

在本机 `.env` 中设置以下两项，重启服务后生效。

~~~dotenv
DOT_WHISPER_PYTHON=.venv/bin/python
DOT_WHISPER_MODEL_DIR=models/whisper-small
DOT_VOICE_LANGUAGE=zh
~~~

## 语音 API

在 `.env` 中填写部署者所选服务的信息。修改配置后重启工作台。

| 环境变量 | 含义 |
| --- | --- |
| `DOT_SPEECH_BASE_URL`、`DOT_SPEECH_MODEL`、`DOT_SPEECH_API_KEY` | 转写服务的 API 基址、模型名、服务端凭据。基址可包含 `/v1`。 |
| `DOT_REALTIME_BASE_URL`、`DOT_REALTIME_MODEL`、`DOT_REALTIME_API_KEY` | 实时 WebRTC 服务的 API 基址、模型名、服务端凭据。可独立于转写服务配置。 |
| `DOT_VOICE_LANGUAGE` | 文件转写的语言代码，默认 `zh`。设为空字符串可交给识别模型判断。 |

同一套部署的成员共用服务端语音配置。浏览器向工作台提交录音或 SDP 会话描述，长期 API Key 留在工作台服务端。实时通话通过 WebRTC 将音频传给实时服务。公开仓库仅包含空的配置示例。[转写协议](https://developers.openai.com/api/docs/guides/speech-to-text) · [WebRTC 接入协议](https://developers.openai.com/api/docs/guides/voice-webrtc?voice-api=realtime) · [浏览器语音识别](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)

## 权限与记录

浏览器首次使用时会请求麦克风权限。请通过 HTTPS 或本机回环地址访问。单段录音上限为一分钟、8 MiB，工作台在内存中处理录音。结束通话后关闭麦克风和媒体连接。实时通话会在约 15 分钟后结束，浏览器意外离开时，服务端根据心跳清理会话。

听写文字先进入当前账号的草稿。发送给 DOT 的指令及其回执进入原有任务记录，可按观察台权限查看。转写和实时服务的费用以各自提供方的账单为准。
