import { useContext } from 'react';
import { defaultPetName } from '../../../core/pets/pet-name';
import { PetAppearanceContext } from './petAppearance';

export function usePetName() {
  return useContext(PetAppearanceContext).name ?? defaultPetName;
}
