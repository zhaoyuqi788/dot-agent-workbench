import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { petAssetFile } from './asset.js';
import { WorkspaceError } from '../error.js';

import type { PetWorker } from './pet-renderer.js';

export async function handlePetHttp(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  owner: string,
  worker: PetWorker,
  json: (res: ServerResponse, value: unknown, status?: number) => void,
  body?: Record<string, unknown>,
  canDraw = false,
) {
  if (url.pathname === '/api/pets' && req.method === 'GET') {
    json(res, worker.studio.view(owner, url.searchParams.get('visit') === '1'));
    return;
  }
  if (url.pathname === '/api/pets' && req.method === 'POST') {
    const action = body ?? {};
    if (!canDraw && ['generate', 'retry'].includes(String(action.action)))
      throw new WorkspaceError('请先配置图像服务，再生成自定义宠物。预设宠物可直接使用。', 503);
    const state = worker.studio.apply(owner, action);
    if (action.action !== 'open_draft') worker.wake();
    json(res, state);
    return;
  }
  const asset = /^\/api\/pets\/assets\/([a-f0-9-]{36})\/(base|expressions)$/.exec(url.pathname);
  if (!asset || req.method !== 'GET') throw new WorkspaceError('宠物接口不存在。', 404);
  const design = worker.studio.design(owner, asset[1]);
  const file = asset[2] === 'base' ? design.base_file : design.extra_file;
  if (!file) throw new WorkspaceError('这组表情尚未就绪。', 404);
  const bytes = await readFile(petAssetFile(worker.directory, design, file));
  res.writeHead(200, {
    'Content-Type': 'image/webp',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(bytes);
}
