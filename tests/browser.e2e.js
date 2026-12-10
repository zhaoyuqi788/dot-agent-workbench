import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { nativeFixture } from './native-fixture.js';
import { fakeProvider, temp, workbench } from './harness.js';

test(
  'home covers, floating DOT, real page navigation, pet editing and mobile layout',
  { timeout: 85000 },
  async (t) => {
    const app = await workbench(t),
      webkitMode = process.env.DOT_BROWSER_ENGINE === 'webkit';
    const browser = await (webkitMode ? webkit : chromium).launch({
      headless: true,
      ...(!webkitMode && process.env.DOT_BROWSER_BIN && { executablePath: process.env.DOT_BROWSER_BIN }),
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        locale: 'zh-CN',
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const bad = [];
      page.on('response', (r) => {
        if (r.status() >= 400) bad.push(r.status() + ' ' + new URL(r.url()).pathname);
      });
      async function capture(name) {
        if (process.env.DOT_SCREENSHOTS) {
          await mkdir(process.env.DOT_SCREENSHOTS, { recursive: true });
          await page.screenshot({
            path: join(process.env.DOT_SCREENSHOTS, name + '.png'),
            animations: 'disabled',
          });
        }
      }
      await page.goto(app.url);
      await page.getByRole('button', { name: /先用/ }).click();
      await page.locator('.wb-floating-pet').waitFor();
      assert.equal(await page.locator('.wb-home-entry').count(), 3);
      const covers = await page.locator('.wb-home-entry').evaluateAll((cards) =>
        cards.map((c) => {
          const i = c.querySelector('img');
          return (
            i.complete &&
            i.naturalWidth > 0 &&
            i.getBoundingClientRect().bottom <= c.querySelector('strong').getBoundingClientRect().top
          );
        }),
      );
      assert.deepEqual(covers, [true, true, true]);
      await capture('workbench-blue');
      await page.locator('.wb-floating-pet').click();
      const draft = page.locator('#workbench-message');
      await draft.fill('查看任务记录');
      await draft.press('Enter');
      await page.getByRole('heading', { name: '任务记录', exact: true }).waitFor();
      await page.locator('.studio-message').filter({ hasText: '已完成页面操作' }).waitFor();
      await draft.fill('保存这段草稿');
      await page.reload();
      await page.locator('.wb-floating-pet').click();
      assert.equal(await draft.inputValue(), '保存这段草稿');
      await draft.fill('');
      await capture('dot-blue');
      await page.getByRole('button', { name: '收起对话' }).click();
      await page.getByRole('button', { name: '我的宠物', exact: true }).click();
      await page.getByRole('heading', { name: '我的宠物' }).waitFor();
      await capture('pet-studio-blue');
      await page
        .getByRole('group', { name: '可用形象' })
        .getByRole('button', { name: /小水獭/ })
        .click();
      await page.locator('.ps-apply').click();
      await page.waitForFunction(() => !document.querySelector('.pet-dialog[open]'));
      assert.equal((await (await page.request.get(app.url + '/api/pets')).json()).active.id, 'otter');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: '工作台', exact: true }).click();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await capture('mobile-blue');
      assert.deepEqual(errors, []);
      assert.deepEqual(bad, []);
    } finally {
      await browser.close();
    }
  },
);
test(
  'a native page receives validated DOT field actions and stale browser commands cannot overwrite user edits',
  { timeout: 45000 },
  async (t) => {
    const dir = await temp(t);
    await nativeFixture(dir);
    let late = false,
      calls = 0;
    const pending = Promise.withResolvers(),
      release = Promise.withResolvers();
    const provider = await fakeProvider(t, async (_, body) => {
      const context = body.messages[0].content;
      let actions = [],
        status = 'complete';
      if (!context.includes('"action_result":{"')) {
        actions = [{ type: 'set_field', target: 'note', value: '周五整理笔记', ids: [] }];
        status = 'continue';
        if (late) {
          pending.resolve();
          await release.promise;
        }
      }
      calls++;
      return {
        id: 'field-test',
        usage: { total_tokens: 10 },
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                reply: actions.length ? '填写当前便笺。' : '便笺已填写。',
                route: 'journal',
                intent: 'discuss',
                ui_actions: actions,
                flow: {
                  goal: '填写便笺',
                  status,
                  authorization: 'none',
                  authorization_quote: '',
                  new_task: false,
                },
              }),
            },
          },
        ],
      };
    });
    const app = await workbench(t, {
      pluginDir: dir,
      env: { DOT_MODEL_BASE_URL: provider, DOT_MODEL_NAME: 'field-test' },
    });
    const webkitMode = process.env.DOT_BROWSER_ENGINE === 'webkit';
    const browser = await (webkitMode ? webkit : chromium).launch({
      headless: true,
      ...(!webkitMode && process.env.DOT_BROWSER_BIN && { executablePath: process.env.DOT_BROWSER_BIN }),
    });
    try {
      const page = await browser.newPage({ locale: 'zh-CN' });
      page.setDefaultTimeout(7000);
      await page.goto(app.url);
      await page.getByRole('button', { name: /先用/ }).click();
      await page.getByRole('button', { name: '写便笺', exact: true }).click();
      const note = page.getByRole('textbox', { name: '便笺内容' });
      await note.waitFor();
      await page.locator('.wb-floating-pet').click();
      await page.locator('#workbench-message').fill('帮我填写当前便笺');
      await page.locator('#workbench-message').press('Enter');
      await page.locator('.studio-message').filter({ hasText: '便笺已填写。' }).waitFor();
      assert.equal(calls, 2);
      assert.equal(await note.inputValue(), '周五整理笔记');
      late = true;
      await page.locator('#workbench-message').fill('再填写一次');
      await page.locator('#workbench-message').press('Enter');
      await Promise.race([
        pending.promise,
        new Promise((_, reject) => {
          const timer = setTimeout(() => reject(Error('model call missing')), 5000);
          timer.unref();
        }),
      ]);
      await note.fill('用户手动修改');
      release.resolve();
      await page.getByRole('alert').filter({ hasText: '页面已变化' }).waitFor();
      assert.equal(await note.inputValue(), '用户手动修改');
    } finally {
      release.resolve();
      await browser.close();
    }
  },
);
