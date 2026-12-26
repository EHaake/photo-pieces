import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onTestFinished } from 'vitest';

export const repo = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
export const fixture = (name) => repo(`tests/fixtures/${name}`);

export function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'pp-test-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function write(root, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

/** A copy of the test content with files changed, added, or (null) removed. */
export function contentWith(files = {}) {
  const root = tempDir();
  cpSync(repo('tests/content'), root, { recursive: true });
  for (const [path, text] of Object.entries(files)) {
    if (text === null) rmSync(join(root, path), { recursive: true });
    else write(root, { [path]: text });
  }
  return root;
}
