export const defaultPetName = '宝宝';
export const defaultOwnerAddress = '主人';
export const maxPetNameLength = 24;

export function normalizedOwnerAddress(value: unknown): string | null {
  return typeof value === 'string' && !value.trim() ? defaultOwnerAddress : normalizedPetName(value);
}

export function normalizedPetName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name && Array.from(name).length <= maxPetNameLength && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(name)
    ? name
    : null;
}
