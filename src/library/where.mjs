// Which content folder is in use. A deployed build must be told, so that it
// can never publish the test content by accident.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TEST_CONTENT = fileURLToPath(new URL('../../tests/content', import.meta.url));

export const settingsDir = () =>
  process.env.PP_SETTINGS_DIR ?? join(homedir(), '.config', 'photo-pieces');

export function readSettings() {
  const file = join(settingsDir(), 'settings.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

export function contentDir() {
  const named = process.env.PP_CONTENT;
  if (process.env.PP_REQUIRE_CONTENT && !named) {
    throw new Error('This build needs the real content, and PP_CONTENT does not name it.');
  }
  const dir = resolve(named || readSettings()?.content || TEST_CONTENT);
  if (!existsSync(dir)) throw new Error(`The content folder ${dir} doesn't exist.`);
  return realpathSync(dir);
}
