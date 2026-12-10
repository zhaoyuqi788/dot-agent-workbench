import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));

export function config() {
  const envFile = resolve(root, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const port = Number(process.env.DOT_PORT || 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid DOT_PORT');
  return {
    port,
    dataDir: resolve(root, process.env.DOT_DATA_DIR || '.data'),
    pluginDir: resolve(root, process.env.DOT_PLUGINS_DIR || 'plugins'),
    demo: process.env.DOT_DEMO !== '0',
    secureCookie: process.env.DOT_SECURE_COOKIE === '1',
    env: process.env,
  };
}
