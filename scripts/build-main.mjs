import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distMainDir = path.join(rootDir, 'dist', 'main');
const distPreloadDir = path.join(rootDir, 'dist', 'preload');

mkdirSync(distMainDir, { recursive: true });
mkdirSync(distPreloadDir, { recursive: true });

await build({
  entryPoints: [path.join(rootDir, 'src', 'main', 'index.ts')],
  outfile: path.join(distMainDir, 'index.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron'],
  sourcemap: true,
});

await build({
  entryPoints: [path.join(rootDir, 'src', 'preload', 'index.ts')],
  outfile: path.join(distPreloadDir, 'index.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron'],
  sourcemap: true,
});

const wasmSrc = path.join(rootDir, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
const wasmDest = path.join(distMainDir, 'sql-wasm.wasm');
copyFileSync(wasmSrc, wasmDest);

console.log('Built main, preload, and copied sql-wasm.wasm');

