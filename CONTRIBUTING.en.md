# Contributing to DOT Agent Workbench

[简体中文](CONTRIBUTING.md) · **English** · [Project overview](README.en.md)

Report a bug or discuss an improvement in [GitHub Issues](https://github.com/zhaoyuqi788/dot-agent-workbench/issues). To contribute code, fork the repository, make your change on a branch and open a pull request against `main`. Changes to the shared workbench belong here. Put integrations specific to your own workflow in a separate plugin.

## Set up a development checkout

1. Install Node.js 24, npm and Python 3. Clone your fork and open its root directory.
2. Create a branch with `git switch -c feature/short-description` and install the JavaScript dependencies with `npm ci`.
3. Install the Python dependencies used by the pet tests. The following commands use a Unix shell. Keep the environment active when running tests, or set `DOT_PYTHON` to its Python executable.

   ~~~sh
   python3 -m venv .venv
   . .venv/bin/activate
   python -m pip install -r core/pets/requirements.txt
   ~~~

4. Run `npm run dev` and reproduce the behavior through the [local development workbench](http://127.0.0.1:4174/). Each development run uses a separate session cookie and temporary data. Stopping the server with Ctrl+C cleans up that run's data directory.

To work on a plugin, scaffold one with `npm run plugin:new -- notes Notes`, then start or restart the development server so it loads the new version. [Plugin API types](docs/plugin-api.d.ts) · [Plugin guide (Chinese)](docs/plugins.md)

## Where to make a change

| Area | What to check |
| --- | --- |
| Main agent and page actions | In `core/master`, validate model output against the routing schema, page permissions and allowed sequence of actions. Declare new controls on their page. Test the result the page reports after each action. |
| Pets | In `core/pets` and `web/src/companion`, cover account isolation, conflicting edits, generation failures and the user's choice to apply a generated appearance. |
| Voice | In `web/src/voice`, `src/voice.js`, `src/voice-calls.js` and `core/voice`, check editable transcripts, DOT actions during a call, cancellation and microphone release. |
| Workbench UI | In `web/src/workbench`, keep home-card images above their text. Check that DOT expands and collapses and that the page is readable on mobile. Use assets you have permission to contribute. |
| Plugin host | The host lives in `src`. Release changed plugin code under a new version directory and keep older versions available for saved tasks. |

## Run the checks

~~~sh
npm run format:check
npm run check
npm test
npx playwright install chromium
npm run test:browser
~~~

On a fresh Linux machine, `npx playwright install --with-deps chromium` also installs browser system dependencies. To test with an existing Chrome installation, set `DOT_BROWSER_BIN` to its executable. Set `DOT_SCREENSHOTS` to a local directory to save screenshots.

The test suite uses temporary accounts and plugins. It runs the actual pet sprite-sheet processing against images from a local test provider. You can run the suite without a model API key. [Example GitHub Actions workflow](docs/examples/github-actions.yml)

- **Operations dashboard.** Test an ordinary member, a member with metrics access, one with content access, and a member whose access has been revoked. Use synthetic accounts and conversations in screenshots. Trace each usage figure to a run or provider response and report missing usage separately. [Dashboard guide (Chinese)](docs/observability.md)
- **Voice.** Cover denied microphone access, cancelling a recording, access across accounts and server-side call cleanup. Use synthetic audio and temporary accounts for tests. Keep model weights, real recordings and credentials in your deployment. [Voice guide (Chinese)](docs/voice.md)

## File an issue or open a pull request

- **Bug reports.** Give the steps to reproduce, what you expected and what happened. Include relevant Node.js, browser and plugin versions. Use synthetic data that another contributor can reproduce locally.
- **Pull requests.** Describe what changes for the user, which checks you ran and their results. Attach a screenshot for a UI change. Include an example and explain compatibility for a protocol change.
- **Before submitting.** Check asset sources, tests, documentation and whether saved tasks still work with their original plugin versions. Review the staged diff for credentials, internal service addresses, business data, personal pet assets and databases.
