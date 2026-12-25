// Runs after every build. Deletes full-size originals no page uses, then
// fails the build if anything hidden, or any location, is in the output.
//
//   node scripts/finish-build.mjs [folder]     # default: dist
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir, unlink } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hiddenFiles, readLibrary } from '../src/library/library.mjs';
import { isPhotoFile, photoUrl } from '../src/library/names.mjs';
import { contentDir } from '../src/library/where.mjs';

const root = process.argv[2] ?? 'dist';
const TEXT = new Set(['.html', '.css', '.js', '.json', '.xml', '.txt', '.svg']);
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile())
  .map((f) => ({ name: f.name, path: join(f.parentPath, f.name) }));

const texts = files.filter((f) => TEXT.has(extname(f.name)));
const written = (await Promise.all(texts.map((f) => readFile(f.path, 'utf8')))).join('\n');

let unused = 0;
const kept = [];
for (const file of files) {
  if (!isPhotoFile(file.name)) continue;
  if (written.includes(file.name)) kept.push(file);
  else {
    await unlink(file.path);
    unused += 1;
  }
}

const content = contentDir();
const library = await readLibrary(content, { details: false });
const print = async (path) =>
  createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
const hidden = new Map();
for (const path of hiddenFiles(library)) hidden.set(await print(join(content, path)), path);

const leaks = [];
for (const file of kept) {
  const path = hidden.get(await print(file.path));
  if (path) leaks.push(`${file.path} is the hidden photo ${path}`);
}
for (const photo of library.photos) {
  if (photo.hidden && existsSync(join(root, photoUrl(photo.id)))) {
    leaks.push(`${photoUrl(photo.id)} is a page for the hidden photo ${photo.path}`);
  }
  if (photo.hidden && written.includes(photoUrl(photo.id))) {
    leaks.push(`a page links to ${photoUrl(photo.id)}, a hidden photo`);
  }
}
if (leaks.length > 0) {
  console.error(`[hidden] ${leaks.length} hidden things are in the built site:`);
  for (const leak of leaks) console.error(`  ${leak}`);
  process.exit(1);
}
console.log(
  `[hidden] ${kept.length} images kept, ${unused} unused removed, none of ${hidden.size} hidden photos in the output.`,
);

const scan = fileURLToPath(new URL('./check-no-gps.mjs', import.meta.url));
try {
  execFileSync(process.execPath, [scan, root], { stdio: 'inherit' });
} catch {
  process.exit(1);
}
