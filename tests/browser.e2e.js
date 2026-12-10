import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { fakeProvider, workbench } from './harness.js';

test(
  'a browser can select feedback, ask DOT, design and activate a pet, and resume a receipt',
  { timeout: 90000 },
  async (t) => {
    const app = await workbench(t);
    const browser = await chromium.launch({
      headless: true,
      ...(process.env.DOT_BROWSER_BIN && { executablePath: process.env.DOT_BROWSER_BIN }),
    });
    t.after(() => browser.close());
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      deviceScaleFactor: 1,
      locale: 'zh-CN',
      reducedMotion: 'reduce',
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    async function capture(name) {
      const directory = process.env.DOT_SCREENSHOTS;
      if (!directory) return;
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: join(directory, name + '.png'), animations: 'disabled' });
    }
    await page.goto(app.url);
    for (const id of ['F01', 'F02', 'F04'])
      await page.getByRole('checkbox', { name: '选择 ' + id, exact: true }).check();
    await page.getByLabel('给 DOT 发消息').fill('把选中的三条反馈归类，每个主题附一句原话。');
    await page.getByRole('button', { name: '发送消息' }).click();
    await page.getByText('3 条来源', { exact: true }).waitFor();
    assert.equal(await page.locator('.report-theme').count(), 2);
    await page.setViewportSize({ width: 1440, height: 1130 });
    await capture('feedback-workspace');
    await page.setViewportSize({ width: 1440, height: 880 });
    await page.getByRole('button', { name: '宠物工坊', exact: true }).click();
    await page.getByLabel('名字', { exact: true }).fill('芋圆');
    await page.getByLabel('物种').selectOption('cat');
    await page.getByRole('button', { name: '香芋' }).click();
    await page.getByLabel('设计描述').fill('一只戴围巾的香芋色小猫，喜欢陪人读书。');
    await page.getByRole('button', { name: '生成设计', exact: true }).click();
    await page.getByRole('button', { name: '设为伙伴', exact: true }).click();
    await page.locator('#avatar [role=img][aria-label="芋圆"]').waitFor();
    await page.getByRole('button', { name: '招手', exact: true }).click();
    assert.equal(await page.locator('.pet-stage .mood-wave').count(), 1);
    await capture('pet-studio');
    await page.reload();
    await page.locator('#avatar [role=img][aria-label="芋圆"]').waitFor();
    await page.getByRole('button', { name: '任务记录', exact: true }).click();
    await page.getByRole('button', { name: '按原版继续' }).first().click();
    await page.getByText('正在继续原任务', { exact: false }).waitFor();
    await page.getByRole('button', { name: '返回当前版本' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('heading', { name: '宠物工坊' }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await otherPage.goto(app.url);
    await otherPage.locator('#avatar [role=img][aria-label="栗栗"]').waitFor();
    assert.deepEqual(errors, []);
  },
);

test(
  'the pet studio can send an explicitly selected reference and activate the generated portrait',
  { timeout: 60000 },
  async (t) => {
    let png,
      received = 0;
    const base = await fakeProvider(t, (path, body) => {
      assert.equal(path, '/images/edits');
      assert.equal(body.get('image').type, 'image/png');
      assert.ok(body.get('prompt').includes('黏土'));
      received++;
      return { data: [{ b64_json: png }] };
    });
    const app = await workbench(t, {
      env: { DOT_IMAGE_BASE_URL: base, DOT_IMAGE_MODEL: 'browser-fixture' },
    });
    const browser = await chromium.launch({
      headless: true,
      ...(process.env.DOT_BROWSER_BIN && { executablePath: process.env.DOT_BROWSER_BIN }),
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole('button', { name: '宠物工坊', exact: true }).click();
    png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 24;
      const g = canvas.getContext('2d');
      g.fillStyle = '#9594a1';
      g.fillRect(0, 0, 24, 24);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.getByLabel('名字', { exact: true }).fill('云团');
    await page.getByLabel('设计描述').fill('圆耳朵的小熊');
    await page.getByLabel('生成方式').selectOption('image');
    await page.getByLabel('插画风格').selectOption('clay');
    await page
      .getByLabel('参考图（可选）')
      .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await page.getByRole('button', { name: '生成设计', exact: true }).click();
    await page.getByRole('button', { name: '设为伙伴', exact: true }).click();
    await page.waitForFunction(
      () => document.querySelector('#avatar [aria-label="云团"] img')?.naturalWidth === 24,
    );
    assert.equal(received, 1);
  },
);
