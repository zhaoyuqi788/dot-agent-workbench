import { config } from './config.js';
import { createWorkbench } from './server.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.umask(0o077);
const settings = config();
const development = process.argv.includes('--dev');
if (development) {
  settings.dataDir = await mkdtemp(join(tmpdir(), 'dot-dev-'));
  settings.port = Number(process.env.DOT_DEV_PORT || 4174);
  settings.demo = true;
  settings.development = true;
}
const app = await createWorkbench(settings);
app.server.listen(settings.port, '127.0.0.1', () => {
  console.log(
    'DOT Workbench  http://127.0.0.1:' +
      settings.port +
      (development ? '  (temporary development space)' : ''),
  );
});
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    await app.close();
    if (development) await rm(settings.dataDir, { recursive: true, force: true });
  });
