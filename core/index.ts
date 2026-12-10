import { DatabaseSync } from 'node:sqlite';
import { readFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { PetStudio } from './pets/pet-studio.js';
import { PetWorker, openAiPetDrawer } from './pets/pet-renderer.js';
export { WorkspaceError } from './error.js';
export { handlePetHttp } from './pets/pet-http.js';
export { createMasterResponder, failedMasterReplyReceipt, parseMasterRouting } from './master/responder.js';
export { isWorkspaceContext } from './master/workspace-contract.js';
export { workspaceFlowLimit, isWorkspaceActionResult } from './master/workspace-flow.js';
export { modulePages, validModuleId } from './master/module-contract.js';

export function createPetWorker(
  directory: string,
  provider: { url: string; key?: string; model: string } | null,
  python = 'python3',
) {
  const path = join(directory, 'pets.sqlite');
  const db = new DatabaseSync(path);
  chmodSync(path, 0o600);
  db.exec(readFileSync(new URL('../core/pets/schema.sql', import.meta.url), 'utf8'));
  const studio = new PetStudio(db, Number.MAX_SAFE_INTEGER);
  const draw = provider
    ? openAiPetDrawer(provider.url, () => provider.key || '')
    : async () => {
        throw new Error('图像服务尚未配置。');
      };
  const worker = new PetWorker(
    studio,
    join(directory, 'pet-art'),
    provider?.model || 'offline',
    python,
    draw,
  );
  if (provider) worker.start();
  return worker;
}

export { streamMasterChanges } from './master/event-stream.js';
export { MasterChangeLog } from './master/change-log.js';
