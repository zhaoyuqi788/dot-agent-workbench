import { config } from '../src/config.js';
import { openStore } from '../src/store.js';
import { loadRegistry } from '../src/registry.js';
import { requireValue, token } from '../src/shared.js';

const help = `npm run admin -- list
npm run admin -- create <account> [plugin1,plugin2]
npm run admin -- grant|revoke <account> <plugin>
npm run admin -- ops <account> metrics|content|off
npm run admin -- activate <plugin> <installed-version>`;
const [command, name, arg] = process.argv.slice(2);
if (!command || command === '--help') {
  console.log(help);
  process.exit(0);
}
process.umask(0o077);
const settings = config();
const registry = await loadRegistry(settings.pluginDir);
const store = openStore(settings.dataDir);
try {
  if (command === 'list') {
    for (const id of registry.ids)
      console.log(
        id,
        registry.versions(id).join(', '),
        'active=' + registry.get(id, store.pin(id)).manifest.version,
      );
  } else if (command === 'create') {
    requireValue(
      typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/.test(name),
      400,
      '账号应为 1–63 位字母、数字、点、下划线或连字符。',
    );
    const ids = (arg || '').split(',').filter(Boolean);
    for (const id of ids) registry.get(id);
    requireValue(!store.db.prepare('SELECT 1 FROM accounts WHERE id=?').get(name), 409, '账号已存在。');
    const key = token();
    store.account(name, name, 'member', key, ids);
    console.log('账号 ' + name + ' 的访问密钥（只显示本次）：\n' + key);
  } else if (command === 'grant' || command === 'revoke') {
    requireValue(typeof name === 'string' && typeof arg === 'string', 400, help);
    registry.get(arg);
    requireValue(store.db.prepare('SELECT 1 FROM accounts WHERE id=?').get(name), 404, '账号不存在。');
    if (command === 'grant') store.grant(name, arg);
    else store.db.prepare('DELETE FROM grants WHERE owner=? AND module=?').run(name, arg);
    console.log(command, name, arg);
  } else if (command === 'ops') {
    requireValue(typeof name === 'string' && ['metrics', 'content', 'off'].includes(arg), 400, help);
    requireValue(
      store.db.prepare("SELECT 1 FROM accounts WHERE id=? AND kind='member'").get(name),
      404,
      '请选择已有成员账号。',
    );
    if (arg === 'off') store.db.prepare('DELETE FROM ops_reviewers WHERE owner=?').run(name);
    else
      store.db
        .prepare(
          'INSERT INTO ops_reviewers(owner,can_read_content) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET can_read_content=excluded.can_read_content',
        )
        .run(name, Number(arg === 'content'));
    console.log('ops', name, arg);
  } else if (command === 'activate') {
    requireValue(typeof arg === 'string' && arg, 400, help);
    registry.get(name, arg);
    store.db.prepare('INSERT OR REPLACE INTO releases VALUES (?,?)').run(name, arg);
    console.log('active', name, arg);
  } else throw new Error(help);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  store.close();
}
