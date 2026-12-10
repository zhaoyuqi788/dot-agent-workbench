import otterBase from '../../../core/pets/pet-presets/river-otter-base-v1.webp';
import otterExpressions from '../../../core/pets/pet-presets/river-otter-expressions-v1.webp';
import dogBase from '../../../core/pets/pet-presets/french-dachshund-base-v1.webp';
import dogExpressions from '../../../core/pets/pet-presets/french-dachshund-expressions-v1.webp';
import { createContext } from 'react';
import { defaultPetName } from '../../../core/pets/pet-name';

import type { PetStyle } from '../../../core/pets/pet-styles';

export { basicPetStyles, type PetStyle } from '../../../core/pets/pet-styles';
export const presetIds = ['sheep', 'otter', 'dachshund'] as const;
export type PetPreset = (typeof presetIds)[number];
export const presetLabels: Record<PetPreset, string> = {
  sheep: '小羊',
  otter: '小水獭',
  dachshund: '腊肠狗',
};
export type PetPhase =
  | 'queued'
  | 'drawing'
  | 'preview'
  | 'extra_queued'
  | 'extra_drawing'
  | 'complete'
  | 'base_failed'
  | 'extra_failed';
export interface PetAppearance {
  id: string;
  name?: string;
  style: PetStyle;
  description: string;
  base: boolean;
  expressions: boolean;
  phase: PetPhase;
  error: string | null;
}
export interface PetProfile {
  availableStyles?: readonly PetStyle[];
  owner_address: string;
  saved_designs?: Pick<PetAppearance, 'id' | 'description' | 'style'>[];
  revision: number;
  welcome: boolean;
  available: boolean;
  active: PetAppearance;
  draft: PetAppearance | null;
}
export function presetPet(id: PetPreset): PetAppearance {
  return {
    id,
    style: id === 'dachshund' ? 'french-ink' : 'plush',
    description: '',
    base: true,
    expressions: true,
    phase: 'complete',
    error: null,
  };
}
export const defaultPet: PetAppearance = { ...presetPet('sheep'), name: defaultPetName };
export const PetAppearanceContext = createContext(defaultPet);
export function petSheet(pet: PetAppearance, part: 'base' | 'expressions') {
  if (pet.id === 'sheep') return undefined;
  if (pet.id === 'otter') return part === 'base' ? otterBase : otterExpressions;
  if (pet.id === 'dachshund') return part === 'base' ? dogBase : dogExpressions;
  if (!/^[a-f0-9-]{36}$/.test(pet.id) || !pet[part]) return undefined;
  return `/api/pets/assets/${pet.id}/${part}`;
}
export function petPending(pet: PetAppearance | null | undefined) {
  return !!pet && ['queued', 'drawing', 'extra_queued', 'extra_drawing'].includes(pet.phase);
}
