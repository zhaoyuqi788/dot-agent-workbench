import { join } from 'node:path';
import { WorkspaceError } from '../error.js';
import { petId, type PetDesign } from './pet-studio.js';

export function petAssetFile(directory: string, design: PetDesign, name: string) {
  if (
    !petId.test(design.id) ||
    !name.endsWith('.webp') ||
    !petId.test(name.slice(0, -5)) ||
    (name !== design.base_file && name !== design.extra_file)
  )
    throw new WorkspaceError('图集不存在。', 404);
  return join(directory, design.id, name);
}
