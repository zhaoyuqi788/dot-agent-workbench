import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { workbench } from './harness.js';

function openBrowser() {
  const wk = process.env.DOT_BROWSER_ENGINE === 'webkit';
  return (wk ? webkit : chromium).launch({
    headless: true,
    ...(!wk && process.env.DOT_BROWSER_BIN && { executablePath: process.env.DOT_BROWSER_BIN }),
  });
}

test('voice dictation preserves an editable draft, and pet calls use the regular DOT workspace path', async (t) => {
  const app = await workbench(t);
  const browser = await openBrowser();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN',
      reducedMotion: 'reduce',
    });
    await page.addInitScript(() => {
      // Deterministic browser recognizer exercises the UI without selecting a real microphone.
      window.SpeechRecognition = class {
        start() {
          window.testRecognition = this;
          queueMicrotask(() => this.onstart?.());
        }
        stop() {
          this.onend?.();
        }
        abort() {
          window.cancelledSpeech = true;
        }
        phrase(text) {
          this.onresult?.({ results: [{ isFinal: true, 0: { transcript: text } }] });
          if (!this.continuous) this.stop();
        }
      };
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.goto(app.url);
    await page.getByRole('button', { name: /先用/ }).click();
    const call = page.getByRole('button', { name: '开始语音通话', exact: true });
    await call.waitFor();
    await page.locator('.wb-floating-pet').click();
    const draft = page.locator('#workbench-message');
    await draft.fill('已有草稿');
    await page.getByRole('button', { name: '语音输入', exact: true }).click();
    await page.waitForFunction(() => !!window.testRecognition?.onresult);
    await page.evaluate(() => window.testRecognition.phrase('查看任务记录'));
    if (process.env.DOT_SCREENSHOTS) {
      await mkdir(process.env.DOT_SCREENSHOTS, { recursive: true });
      await page.screenshot({
        path: join(process.env.DOT_SCREENSHOTS, 'voice-blue.png'),
        animations: 'disabled',
      });
    }
    await page.getByRole('button', { name: '完成听写' }).click();
    await page.waitForFunction(
      () => document.querySelector('#workbench-message').value === '已有草稿\n查看任务记录',
    );
    assert.equal((await (await page.request.get(app.url + '/api/workbench')).json()).history.length, 0);
    await page.getByRole('button', { name: '语音输入', exact: true }).click();
    await page.getByRole('button', { name: '取消', exact: true }).click();
    assert.equal(await draft.inputValue(), '已有草稿\n查看任务记录');
    await page.getByRole('button', { name: '收起对话' }).click();
    await call.click();
    await page.waitForFunction(() => window.testRecognition?.continuous === false);
    await page.evaluate(() => window.testRecognition.phrase('查看任务记录'));
    await page.getByRole('heading', { name: '任务记录', exact: true }).waitFor();
    // A call survives moving its single microphone control back into the conversation.
    await page.locator('.wb-floating-pet').click();
    await page.getByRole('button', { name: '结束语音通话' }).click();
    await call.waitFor();
    const history = (await (await page.request.get(app.url + '/api/workbench')).json()).history;
    assert.equal(history.filter((r) => !r.followup && r.prompt === '查看任务记录').length, 1);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('cancelling a permission prompt releases a late microphone, and denial leaves the draft intact', async (t) => {
  const app = await workbench(t, { env: { DOT_WHISPER_MODEL_DIR: 'test-model' } });
  const browser = await openBrowser();
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () =>
        new Promise((resolve, reject) => {
          window.grantTestMic = () =>
            resolve({
              getTracks: () => [
                {
                  stop: () => {
                    window.releasedMic = true;
                  },
                },
              ],
            });
          window.denyTestMic = () => reject(new DOMException('denied', 'NotAllowedError'));
        });
    });
    page.setDefaultTimeout(8000);
    await page.goto(app.url);
    await page.getByRole('button', { name: /先用/ }).click();
    await page.locator('.wb-floating-pet').click();
    const draft = page.locator('#workbench-message');
    await draft.fill('草稿');
    const mic = page.getByRole('button', { name: '语音输入', exact: true });
    await mic.click();
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await mic.waitFor();
    await page.evaluate(() => window.grantTestMic());
    await page.waitForFunction(() => window.releasedMic);
    await mic.click();
    await page.evaluate(() => window.denyTestMic());
    await page.getByText('未获得麦克风权限，请在浏览器中允许后再试。').waitFor();
    assert.equal(await draft.inputValue(), '草稿');
    assert.equal((await (await page.request.get(app.url + '/api/workbench')).json()).history.length, 0);
  } finally {
    await browser.close();
  }
});
