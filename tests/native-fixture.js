import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
export async function nativeFixture(directory) {
  const release = join(directory, 'journal', '1.0.0');
  await mkdir(release, { recursive: true });
  await Promise.all(
    Object.entries({
      'module.json': JSON.stringify({
        id: 'journal',
        version: '1.0.0',
        slot: 'workspace',
        theme: 'blue',
        protocol: 1,
        title: '便笺',
        description: '查看一条便笺',
        routing: '处理一条便笺',
        pages: [{ id: 'journal_new', title: '写便笺', homeAction: true }],
      }),
      'server.cjs':
        "exports.createModule=({version})=>({async execute({content}){return {status:'completed',content:version+' '+content};}});",
      'page.js':
        "export default function Page({page,navigate,run}){const {React}=globalThis[Symbol.for('masteragent.ui.v1')];return React.createElement('section',null,React.createElement('h1',null,'便笺页面'),React.createElement('input',{'aria-label':'便笺内容','data-dot-field':'note'}),React.createElement('button',{onClick:()=>run('读一条便笺')},'执行便笺'),React.createElement('button',{onClick:()=>navigate('journal_new')},page));}",
      'page.css': 'section { color: inherit; }',
    }).map(([name, contents]) => writeFile(join(release, name), contents)),
  );
}
