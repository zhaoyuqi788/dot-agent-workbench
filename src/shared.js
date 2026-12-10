import { createHash, randomBytes } from 'node:crypto';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireValue(condition, status, message) {
  if (!condition) throw new RequestError(status, message);
}
export const identifier = /^[a-z][a-z0-9-]{0,47}$/;
export const versionPattern = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
export const digest = (value) => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const clean = (value, max) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;

export function compareVersions(a, b) {
  const left = a.split('.').map(Number),
    right = b.split('.').map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}
