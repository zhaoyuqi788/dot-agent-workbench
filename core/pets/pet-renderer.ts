import { execFile } from 'node:child_process';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { WorkspaceError } from '../error.js';
import { PetStudio, type PetStyle, petPreset, type RenderJob } from './pet-studio.js';

import { petAssetFile } from './asset.js';

const exec = promisify(execFile);
const presetBases = {
  sheep: 'sheep-base.png',
  otter: 'river-otter-base-v1.webp',
  dachshund: 'french-dachshund-base-v1.webp',
};
const presetFile = (file: string) =>
  fileURLToPath(new URL('../core/pets/pet-presets/' + file, import.meta.url));
export const presetPortrait = (id: keyof typeof presetBases) => readFile(presetFile(id + '-portrait.webp'));
const sheet =
  "Create one original mascot for a quiet friendly workspace. Six poses of ONE identically proportioned individual on a 1536x1024 landscape sprite sheet. Exactly 3 columns by 2 rows, six equal 512-square cells. Center the full body in each cell, using one consistent view that shows its face and characteristic silhouette. Same scale, colors and accessories. Feet on one baseline. Leave generous transparent padding on every side. Keep the animal's natural number of ears and limbs; attach them in visibly distinct places. True transparent alpha background, clear gutters, no floor, cast shadows, frame, grid, labels or particles.";
const media: Record<PetStyle, string> = {
  plush: 'Use the tactile three-dimensional clay and plush illustration style with softly lit wool or fur.',
  'french-ink':
    'Use original flat French picture-book illustration, fluid variable-width fountain-pen contours, simple expressive shapes, transparent watercolor washes with subtle dry-brush pigment inside the silhouette. The character is a two-dimensional drawing. Keep the surrounding canvas completely clear.',
  clay: 'Render a handmade polymer-clay figurine. Sculpt the fur, ears and details from smooth rounded solid shapes, with subtle thumb impressions, muted matte color and soft directional studio light. No fibers or fabric pile.',
  'pixel-art':
    'Use retro 16-bit pixel art with a deliberately small fixed palette. Build each pose on the same coarse logical pixel grid, then upscale with nearest-neighbor steps. Use solid opaque square pixel clusters, stepped contours and clean flat shading; leave everything outside the sprite transparent.',
  'paper-cut':
    'Construct a dimensional cut-paper collage from overlapping pieces of colored matte art paper. Use crisp hand-cut silhouettes, subtle paper fibers and short shadows only where one paper shape overlaps another. No sheet of paper behind the figure.',
  'cel-animation':
    'Draw an original hand-inked cel-animation character. Use confident tapered ink contours, expressive eyes, clean flat colors, and one or two hard-edged shadow shapes. No gradients, sketch hatching or watercolor texture.',
};
const basePoses =
  'Top row: sleepy half-lidded, awake neutral with open eyes, happy smiling. Bottom row: thinking with paw at chin; shy, head lowered with closed eyes, a small forepaw beside the nose, ears resting naturally at the sides and a clear forehead; waving one paw.';
const extraPoses =
  'Use the provided approved six-pose sheet as exact identity and framing reference. Top row: blink with eyes gently closed, sleep with tilted head, surprised. Bottom row: love/blushing with paws at cheeks, stretching overhead within cell, curious. Keep the accessory, colors and markings of the reference.';
type Receipt = { requestId: string | null; usage: unknown };
export type DrawPet = (
  prompt: string,
  reference: Buffer | null,
  model: string,
  signal: AbortSignal,
  receipt: Receipt,
) => Promise<Buffer>;

export function openAiPetDrawer(baseUrl: string, key: () => string): DrawPet {
  return async (prompt, reference, model, signal, receipt) => {
    const headers: Record<string, string> = key() ? { Authorization: 'Bearer ' + key() } : {};
    const fields = {
      model,
      prompt,
      size: '1536x1024',
      quality: 'medium',
      background: 'transparent',
      output_format: 'png',
    };
    let body: string | FormData;
    if (reference) {
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.set(name, value);
      const png = reference[0] === 0x89;
      form.set(
        'image',
        new Blob([new Uint8Array(reference)], { type: png ? 'image/png' : 'image/webp' }),
        png ? 'reference.png' : 'reference.webp',
      );
      body = form;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(fields);
    }
    const response = await fetch(`${baseUrl}/images/${reference ? 'edits' : 'generations'}`, {
      method: 'POST',
      redirect: 'error',
      headers,
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(300000)]),
    });
    receipt.requestId = response.headers.get('x-request-id');
    if (!response.ok) {
      const detail = (await response.json().catch(() => null)) as {
        error?: { code?: string; type?: string };
      } | null;
      const reason = detail?.error;
      if (
        reason?.code === 'credit_balance_exhausted' ||
        reason?.code === 'insufficient_quota' ||
        reason?.type === 'insufficient_quota'
      )
        throw new Error('图像服务额度已用完，请联系工作台管理员补充额度后重试。');
      if (reason?.code === 'content_policy_violation' || reason?.code === 'moderation_blocked')
        throw new Error('请调整形象描述后重新生成。');
      throw new Error(`图像服务暂时无法完成请求（${response.status}）。`);
    }
    const data = (await response.json()) as { data?: { b64_json?: string }[]; usage?: unknown };
    receipt.usage = data.usage ?? null;
    const encoded = data.data?.[0]?.b64_json;
    if (!encoded || encoded.length > 45_000_000) throw new Error('图像服务返回的素材无效。');
    return Buffer.from(encoded, 'base64');
  };
}
export class PetWorker {
  private controller = new AbortController();
  private running: Promise<void> | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  onChange?: (owner: string) => void;
  private portraits = new Map<string, Promise<Buffer>>();
  constructor(
    readonly studio: PetStudio,
    readonly directory: string,
    readonly model: string,
    private python: string,
    private draw: DrawPet,
  ) {}
  private async baseReference(owner: string, id: string): Promise<string> {
    if (!petPreset(id)) {
      const d = this.studio.design(owner, id);
      if (!d.base_file) throw new WorkspaceError('参考形象尚未完成。', 409);
      return petAssetFile(this.directory, d, d.base_file);
    }
    return presetFile(presetBases[id]);
  }
  async portrait(owner: string, id: string) {
    if (petPreset(id)) return presetPortrait(id);
    const path = await this.baseReference(owner, id);
    const cached = this.portraits.get(path);
    if (cached) return cached;
    if (this.portraits.size >= 64) this.portraits.delete(this.portraits.keys().next().value!);
    const render = exec(
      this.python,
      ['-B', fileURLToPath(new URL('../core/pets/pet-atlas.py', import.meta.url)), '--portrait', path],
      { encoding: 'buffer', timeout: 10000 },
    ).then((result) => result.stdout);
    this.portraits.set(path, render);
    try {
      return await render;
    } catch (error) {
      this.portraits.delete(path);
      throw error;
    }
  }
  async execute(job: RenderJob) {
    const d = job.design,
      folder = join(this.directory, d.id);
    const temp = join(folder, `${job.token}.png`),
      asset = `${job.token}.webp`;
    const receipt: Receipt = { requestId: null, usage: null };
    let result: string | null = null,
      error: string | null = null;
    try {
      const extra = job.part === 'expressions';
      const uploaded = !extra && d.reference_id?.startsWith('upload:');
      const ref = extra
        ? await this.baseReference(d.owner, d.id)
        : d.reference_id && !uploaded
          ? await this.baseReference(d.owner, d.reference_id)
          : null;
      const reference = uploaded
        ? this.studio.uploadedReference(d.owner, d.id)
        : ref
          ? await readFile(ref)
          : null;
      const direction = extra
        ? extraPoses
        : (reference
            ? 'Render the reference mascot in the selected art medium. Preserve its identity, anatomy, markings and accessories except for requested changes. '
            : '') + basePoses;
      const text = `${sheet} ${media[d.style]} ${direction}\nUser's appearance description: ${d.prompt}`;
      const data = await this.draw(text, reference, this.model, this.controller.signal, receipt);
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await writeFile(temp, data, { mode: 0o600 });
      try {
        await exec(
          this.python,
          [
            '-B',
            fileURLToPath(new URL('../core/pets/pet-atlas.py', import.meta.url)),
            temp,
            join(folder, asset),
            ...(extra && ref ? [ref] : []),
            ...(d.style === 'pixel-art' ? ['--pixel'] : []),
          ],
          { timeout: 20000, signal: this.controller.signal },
        );
      } catch {
        throw new Error('这组表情的背景、裁切或角色一致性未通过检查，请重试。');
      }
      result = asset;
    } catch (cause) {
      error =
        cause instanceof Error && /^(请调整|这组表情|图像服务|默认小羊)/.test(cause.message)
          ? cause.message
          : '生成回执中断，可在此手动重试。';
    } finally {
      await unlink(temp).catch(() => {});
    }
    this.studio.finish(job, result, error, receipt.requestId, receipt.usage);
  }
  wake() {
    if (this.running || this.controller.signal.aborted) return;
    this.running = Promise.resolve()
      .then(async () => {
        while (!this.controller.signal.aborted) {
          const job = this.studio.claim(this.model);
          if (!job) break;
          try {
            await this.execute(job);
          } finally {
            this.onChange?.(job.design.owner);
          }
        }
      })
      .catch(() => {
        console.error('Pet generation queue unavailable');
      })
      .finally(() => {
        this.running = null;
      });
  }
  start() {
    // On restart, settle inherited renders once when their original lease expires.
    const inherited = this.studio.inheritedRenders();
    if (inherited.length) {
      this.timer = setTimeout(
        () => {
          this.wake();
          void this.running?.then(() => {
            for (const row of inherited) this.onChange?.(row.owner);
          });
        },
        Math.max(1, ...inherited.map((row) => Number(row.remaining) + 10)),
      );
      this.timer.unref();
    }
    this.wake();
  }
  async close() {
    clearTimeout(this.timer);
    this.controller.abort();
    await this.running;
    this.studio.close();
  }
}
