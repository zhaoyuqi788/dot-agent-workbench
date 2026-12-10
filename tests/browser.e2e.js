import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { nativeFixture } from './native-fixture.js';
import { client, fakeProvider, temp, workbench } from './harness.js';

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

test(
  'operations dashboard, member sign-in, content audit, trace comparison and mobile navigation',
  { timeout: 60000 },
  async (t) => {
    const app = await workbench(t);
    const secret = randomUUID();
    app.store.account('operator', '观察员', 'member', secret, []);
    app.store.db.prepare('INSERT INTO ops_reviewers VALUES(?,1)').run('operator');
    for (const [id, name, messages] of [
      ['notebook', '笔记空间', ['打开工作台', '查看任务记录', '整理读书笔记']],
      ['studio', '创作空间', ['打开宠物工坊', '记录灵感']],
    ]) {
      const pass = randomUUID();
      app.store.account(id, name, 'member', pass, []);
      const user = client(app);
      await user.call('/api/login', { name: id, secret: pass });
      const csrf = (await user.call('/ops/api/bootstrap')).data.csrf;
      const view = async (kind, resource) => {
        const res = await fetch(app.url + '/ops/api/event', {
          method: 'POST',
          headers: { cookie: user.cookie, 'content-type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify({ kind, module: 'home', id: randomUUID(), resource }),
        });
        assert.equal(res.status, 200);
      };
      await view('workspace_ready');
      let last;
      for (const text of messages) last = (await user.run({ text })).data;
      if (id === 'notebook') await view('result_viewed', last.id);
    }
    const wk = process.env.DOT_BROWSER_ENGINE === 'webkit';
    const browser = await (wk ? webkit : chromium).launch({
      headless: true,
      ...(!wk && process.env.DOT_BROWSER_BIN && { executablePath: process.env.DOT_BROWSER_BIN }),
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        locale: 'zh-CN',
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(7000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(app.url);
      await page.getByRole('button', { name: /先用/ }).click();
      await page.waitForSelector('[data-ops-access="hidden"]', { state: 'attached' });
      assert.equal(await page.getByRole('link', { name: '运营观察台' }).count(), 0);
      await page.goto(app.url + '/ops/');
      await page.getByRole('link', { name: '使用已授权的成员账号登录' }).click();
      await page.getByLabel('账号', { exact: true }).fill('operator');
      await page.getByLabel('访问密钥').fill(secret);
      await page.getByRole('button', { name: '登录', exact: true }).click();
      await page.locator('.metric-value').first().waitFor();
      const nav = (name) =>
        page
          .getByRole('navigation', { name: '管理导航' })
          .getByRole('button', { name, exact: true })
          .click();
      assert.equal(await page.locator('#nav button').count(), 6);
      assert.equal(await page.locator('.metric-value').nth(2).innerText(), '5');
      const screenshot = async (name) => {
        if (process.env.DOT_SCREENSHOTS) {
          await mkdir(process.env.DOT_SCREENSHOTS, { recursive: true });
          await page.screenshot({
            path: join(process.env.DOT_SCREENSHOTS, name + '.png'),
            animations: 'disabled',
          });
        }
      };
      await screenshot('ops-blue');
      await nav('用量统计');
      await page.getByRole('heading', { name: '用户用量' }).waitFor();
      await page.locator('#usage-owner').selectOption('notebook');
      await nav('用户日时间线');
      await page.locator('#person').selectOption('notebook');
      await page.locator('.op-row').first().waitFor();
      await nav('登录历史');
      await page.getByRole('cell', { name: '互动登录' }).first().waitFor();
      await nav('对话记录');
      await page.getByRole('button', { name: 'DOT对话' }).first().click();
      await page.getByRole('button', { name: '查看提问与工作台回复' }).click();
      await page.getByRole('heading', { name: '本轮问答' }).waitFor();
      assert.equal(await page.locator('#drawer .turn').count(), 2);
      await page.getByRole('button', { name: '关闭', exact: true }).click();
      await page.getByRole('button', { name: 'DOT对话' }).first().click();
      await page.getByRole('link', { name: '查看关联执行' }).click();
      await page.locator('[data-tr-pick]').first().waitFor();
      assert.equal(await page.locator('[data-tr-pick]').count(), 1);
      await page.getByRole('link', { name: '清除对话筛选' }).click();
      await page.locator('[data-tr-pick]').nth(1).check();
      await page.locator('[data-tr-pick]').first().check();
      await page.getByRole('link', { name: '对比所选（2/2）' }).click();
      await page.waitForFunction(() => document.querySelectorAll('.op-tr-compare .tr-facts').length === 2);
      await page.getByRole('link', { name: '返回执行列表' }).click();
      await page.locator('.tr-title-link').first().click();
      await page.locator('.tr-facts').waitFor();
      await nav('使用概览');
      await page.locator('.metric-value').first().waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await screenshot('ops-mobile-blue');
      await page.getByRole('link', { name: '返回工作台' }).first().click();
      const invite = page.getByRole('button', { name: /先用/ });
      await invite.click();
      await page.getByRole('link', { name: '运营观察台' }).waitFor();
      await page.getByRole('link', { name: '运营观察台' }).click();
      await page.locator('.metric-value').first().waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  },
);
