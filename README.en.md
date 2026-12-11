# DOT Agent Workbench

[简体中文](README.md) · **English**

DOT Agent Workbench is a self-hosted workspace where an agent can act on the page you have open. Ask DOT to open your task history, or give it a plugin page with a form it can fill in. The main agent sees the controls exposed to your account and uses the result of each action to decide what to do next. When you collapse the conversation, DOT stays on the page as a draggable pet.

The workbench, main agent and Pet Studio come from Masteragent V5.3. You can run them together on your machine and add your own sub-agents as plugins.

![Workbench home with DOT chat on the left and cards for chat, pets and task history on the right](docs/images/workbench-blue.png)

## Try it locally

With Node.js 24 and npm installed, clone and start the workbench.

~~~sh
git clone https://github.com/zhaoyuqi788/dot-agent-workbench.git
cd dot-agent-workbench
npm ci
npm start
~~~

Open the [local workbench](http://127.0.0.1:4173/). The default setup creates a local demo account. The interface and built-in navigation commands are in Chinese. You can try both commands below without an API key.

1. Choose **先用宝宝** to start with the default lamb.
2. Click the floating pet to open DOT. Paste `查看任务记录` (“show my task history”) into the chat and send it. The history page opens on the right.
3. Send `打开宠物工坊` (“open the pet studio”) to pick a different pet. Your pet and task history persist when you refresh.

## What you can do

| Feature | How it works |
| --- | --- |
| DOT chat | Keep drafts and recent messages per account. DOT can read fields and selections a page exposes, navigate, and run permitted actions one step at a time. |
| Voice | Click the microphone to dictate into an editable draft. The waveform next to the pet starts a call. Spoken commands go through the same account and page checks as typed commands. |
| Pet Studio | Choose a lamb, otter or dachshund. Name your pet, choose what it calls you and preview its animations. An image provider adds reference-image uploads and six visual styles for custom pets. |
| Task history | Inspect conversations and plugin results. Resuming a saved plugin task uses the plugin version that originally ran it. |
| Operations dashboard | Members with access can inspect usage, timelines, sign-ins, conversations and execution traces across accounts. Reading conversation text requires a separate permission. |
| Plugins | Add a page, cover image and server-side actions to a workspace. The host grants access per account and tracks installed versions. The initial business plugin directory is empty. |

[DOT chat](docs/images/dot-blue.png) · [Pet Studio](docs/images/pet-studio-blue.png) · [Mobile view](docs/images/mobile-blue.png) · [Migration details (Chinese)](docs/migration.md)

## Open the operations dashboard

Run these commands against the same data directory as the workbench. Save the member access key displayed by the first command. It is shown once.

~~~sh
npm run admin -- create observer
npm run admin -- ops observer metrics
~~~

Sign in as `observer`, then click the bar-chart icon in the top bar or open the [local dashboard](http://127.0.0.1:4173/ops/). To authorize reading conversation text, run `npm run admin -- ops observer content`. Each read is audited. To revoke dashboard access, use `npm run admin -- ops observer off`. [Dashboard screenshot](docs/images/ops-blue.png) · [Permissions and metrics (Chinese)](docs/observability.md)

## Connect a model or image provider

The built-in navigation commands and three preset pets work offline after installation. To enable free-form conversation or generate a custom pet, copy `.env.example` to `.env`, configure the relevant provider and restart the server. Hosted models use the deployment's API credentials, including for members who already have a personal chat subscription.

| Setting | Purpose |
| --- | --- |
| `DOT_MODEL_BASE_URL`, `DOT_MODEL_NAME`, `DOT_MODEL_API_KEY` | Configure an OpenAI-compatible Chat Completions endpoint. The model must be able to return the structured routing decision requested by the main agent. |
| `DOT_MODEL_CHOICES` | Comma-separated model IDs from the same provider. Members can switch between them in the top bar. Each account keeps its own selection. |
| `DOT_IMAGE_BASE_URL`, `DOT_IMAGE_MODEL`, `DOT_IMAGE_API_KEY` | Pet generation uses `/images/generations` and `/images/edits`. The provider must return transparent 1536 × 1024 PNGs as `b64_json`. |
| `DOT_PYTHON` | Python 3 interpreter for validating and processing pet sprite sheets. Defaults to `python3`. |
| `DOT_PORT`, `DOT_DATA_DIR`, `DOT_PLUGINS_DIR` | The defaults are `4173`, `.data` and `plugins`. |
| `DOT_DEMO`, `DOT_SECURE_COOKIE` | Set `DOT_DEMO=0` to require member sign-in. Use `DOT_SECURE_COOKIE=1` when serving over HTTPS through a reverse proxy. |

Custom pet generation uses Python and Pillow to process sprite sheets. Install the dependencies in a virtual environment.

~~~sh
python3 -m venv .venv
.venv/bin/python -m pip install -r core/pets/requirements.txt
~~~

Set `DOT_PYTHON=.venv/bin/python` in `.env`. The first generation produces six base poses. Selecting **使用这个形象** (“use this appearance”) starts a second request for six additional expressions. You can retry a failed generation from the studio.

## Talk to DOT

Click the microphone beside the chat input, speak, then click it again to edit the transcript before sending. For a conversation, click the waveform and speak a command. Press `Esc` to end the call.

| Voice option | Setup and audio handling |
| --- | --- |
| Browser speech recognition | Available when the browser provides a speech recognition service. The browser may send audio to its vendor. |
| Local transcription | Install `core/voice/requirements.txt` in a Python environment. Set `DOT_WHISPER_PYTHON` to that interpreter and `DOT_WHISPER_MODEL_DIR` to a downloaded faster-whisper model directory. Audio is transcribed on the workbench host. |
| Transcription API | Set `DOT_SPEECH_BASE_URL`, `DOT_SPEECH_MODEL` and, if required, `DOT_SPEECH_API_KEY`. The server sends each recorded utterance to the selected provider. |
| Realtime voice | Configure `DOT_REALTIME_BASE_URL`, `DOT_REALTIME_MODEL` and, if required, `DOT_REALTIME_API_KEY` for a compatible WebRTC service. This supports interrupting a spoken reply. |

For server-side transcription, choose the local model or the transcription API. `DOT_VOICE_LANGUAGE` selects the language for recorded audio and defaults to `zh`. Without a realtime provider, a call transcribes each turn, sends it to DOT and reads the reply using the browser's speech synthesis. Microphone access requires HTTPS or a loopback address. [Voice controls](docs/images/voice-blue.png) · [Voice configuration (Chinese)](docs/voice.md)

## Add a sub-agent or workspace plugin

The scaffold creates a working notes plugin. Start the development server after generating it.

~~~sh
npm run plugin:new -- notes Notes
npm run dev
~~~

Open the [development workbench](http://127.0.0.1:4174/) and send `@notes Review the photos on Friday` to DOT. The sample plugin saves the note. The scaffold lives in `plugins/notes/1.0.0/`. A native workspace can instead provide a `module.json` manifest, a `createModule(host).execute` implementation and a React `page.js`. [Plugin API types](docs/plugin-api.d.ts) · [Plugin formats and permissions (Chinese)](docs/plugins.md)

On a persistent workbench with the notes plugin installed, the admin CLI can list versions, grant or revoke member access, and select the active release. Run it against the same data directory as the server.

~~~sh
npm run admin -- list
npm run admin -- create reader
npm run admin -- grant reader notes
npm run admin -- revoke reader notes
npm run admin -- activate notes 1.0.0
~~~

## Code and contributions

`core/master` contains the main agent's routing, page protocol and event stream. `core/pets` contains the pet state machine, generation worker and sprite-sheet processing. The workbench UI lives in `web/src/workbench` and `web/src/companion`. The `src` directory hosts accounts, SQLite storage, HTTP routes and plugins. The workbench stores account data, task history and pet assets on the host. Provider keys belong in the server environment.

The project uses the MIT license. The contribution guide covers setup, testing, issue reports and pull requests. [Contributing in English](CONTRIBUTING.en.md) · [MIT license](LICENSE) · [Third-party notices (Chinese)](docs/third-party.md)
