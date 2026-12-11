import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { storage } from './storage-client.mjs';

// Compiled third-party dependency: cached out of Git, bundled into dist at build.
// Refuse a changed upstream binary rather than silently upgrade executable code.
const artifacts = [
  ['packingsolver.js', 'packingsolver.cjs', '27a920820ebd0f537466843f83cd026946ece227e92f4ba34c9967cc4c6fd5a3'],
  ['packingsolver.wasm', 'packingsolver.wasm', '2501da3c871f152a213159cc1d91be1adb0fefcdca5907df1192d33dcd4cabdb'],
];
const cache = path.resolve('.cache/packing-solver');
await mkdir(cache, { recursive: true });
for (const [remote, local, digest] of artifacts) {
  let bytes: Buffer | undefined;
  for (const candidate of [path.join(cache, local), path.resolve('generated-artifacts/packing-solver', local)]) {
    try {
      const data = await readFile(candidate);
      if (createHash('sha256').update(data).digest('hex') === digest) { bytes = data; break; }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  if (!bytes) {
    const bucket = process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID;
    if (!bucket) throw new Error('App Storage is required to restore the reviewed PackingSolver runtime.');
    [bytes] = await storage.bucket(bucket).file(`awl-suite/packing-solver/${digest}/${local}`).download();
  }
  if (bytes.length > 12_000_000 || createHash('sha256').update(bytes).digest('hex') !== digest)
    throw new Error('PackingSolver dependency changed. Review the new build before updating its checksum.');
  await writeFile(path.join(cache, local), bytes);
}
const destination = path.resolve('dist/packing-solver');
await mkdir(destination, { recursive: true });
if (destination !== cache) {
  for (const [, local] of artifacts)
    await copyFile(path.join(cache, local), path.join(destination, local));
}
await build({
  entryPoints: ['src/packing-solver/runner.ts'],
  outfile: path.join(destination, 'runner.cjs'),
  platform: 'node', format: 'cjs', bundle: true, target: 'node20',
});
await copyFile('../awl-suite/public/licenses/packing-solver.txt', path.join(destination, 'THIRD-PARTY-NOTICES.txt'));
console.log('Reviewed PackingSolver runtime prepared.');
