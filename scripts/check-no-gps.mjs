// The last of the three location checks: no image in the built site may
// carry a location, whatever path it took to get there.
//
//   node scripts/check-no-gps.mjs [folder]     # default: dist
import { readFile, readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { hasLocation } from '../src/library/gps.mjs';

const IMAGES = new Set(
  ['jpg', 'jpeg', 'png', 'webp', 'avif', 'tif', 'tiff', 'heic', 'gif'].map((e) => `.${e}`),
);

const root = process.argv[2] ?? 'dist';
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile() && IMAGES.has(extname(f.name).toLowerCase()))
  .map((f) => join(f.parentPath, f.name));

const found = [];
for (const file of files) if (await hasLocation(await readFile(file))) found.push(file);

if (found.length > 0) {
  console.error(`[location] ${found.length} of ${files.length} images carry a location:`);
  for (const file of found) console.error(`  ${file}`);
  process.exit(1);
}
console.log(`[location] ${files.length} images checked in ${root}/, none carries a location.`);
