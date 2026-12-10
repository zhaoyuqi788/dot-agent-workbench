import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
await Promise.all([
  build({
    entryPoints: ['core/index.ts'],
    outfile: 'dist/core.mjs',
    platform: 'node',
    format: 'esm',
    target: 'node24',
    bundle: true,
    packages: 'external',
  }),
  build({
    entryPoints: { workbench: 'web/src/main.tsx' },
    outdir: 'dist/web',
    format: 'esm',
    bundle: true,
    minify: true,
    jsx: 'automatic',
    target: ['es2022'],
    assetNames: 'assets/[name]-[hash]',
    loader: { '.webp': 'file', '.png': 'file', '.jpg': 'file' },
    legalComments: 'none',
  }),
]);
