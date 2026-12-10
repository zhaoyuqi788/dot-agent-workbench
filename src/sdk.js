import { requireValue } from './shared.js';

/** Report an actionable input error to both the page and the DOT conversation. */
export function input(condition, message) {
  requireValue(condition, 400, message);
}
