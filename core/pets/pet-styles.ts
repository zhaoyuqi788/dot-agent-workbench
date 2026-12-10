export const basicPetStyles = ['plush', 'french-ink'] as const;
export const petStyles = [...basicPetStyles, 'clay', 'pixel-art', 'paper-cut', 'cel-animation'] as const;
export type PetStyle = (typeof petStyles)[number];

export function isPetStyle(value: unknown): value is PetStyle {
  return petStyles.some((style) => style === value);
}
