import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { fingerprint, parseRecord } from '../src/library/record.mjs';
import { openStorage } from '../src/library/storage.mjs';
import { setup } from '../tools/pp/setup.mjs';
import { check, fetch, publish } from '../tools/pp/sync.mjs';
import { openVault } from '../tools/pp/vault.mjs';
import { fakeStorage } from './fake-storage.mjs';
import { repo, tempDir, write } from './helpers.mjs';

export const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
export const RIDGE = 'journal/fog-lifting/ridge.jpg';
export const DOCK = 'photographs/dock.jpg';
export const picture = (colour) =>
  sharp({ create: { width: 60, height: 40, channels: 3, background: colour } })
    .jpeg()
    .toBuffer();

/** A Mac: its own settings folder and its own copy, set up by `pp setup`. */
export async function mac(name, store, origin, home = tempDir()) {
  const folder = join(home, 'content');
  const env = { PP_SETTINGS_DIR: join(home, 'settings') };
  const said = [];
  const asked = [];
  const one = {
    name,
    folder,
    said,
    asked,
    answers: [],
    path: (file) => join(folder, file),
    has: (file) => existsSync(join(folder, file)),
    print: (file) => fingerprint(readFileSync(join(folder, file))),
    async run(command, options = {}) {
      Object.assign(process.env, env);
      said.length = 0;
      asked.length = 0;
      const vault = openVault(folder);
      const storage = openStorage(store.settings);
      if (command === check) return check(vault, talk);
      return command(vault, storage, talk, options);
    },
    aside: () =>
      existsSync(join(folder, '.pp/set-aside'))
        ? readdirSync(join(folder, '.pp/set-aside'), { recursive: true }).map(String)
        : [],
  };
  const talk = {
    say: (text) => said.push(text),
    ask: async (question) => {
      asked.push(question);
      if (one.answers.length === 0) throw new Error(`Nobody expected: ${question}`);
      const answer = one.answers.shift();
      return typeof answer === 'function' ? answer() : answer;
    },
    line: async (question) => {
      if (/content folder/.test(question)) return folder;
      if (/repository on GitHub/.test(question)) return origin;
      if (/account ID/.test(question)) return 'test';
      if (/bucket/.test(question)) return store.settings.bucket;
      if (/Access key ID/.test(question)) return store.settings.keyId;
      if (/Secret/.test(question)) return store.settings.secret;
      return '';
    },
  };
  Object.assign(process.env, env);
  write(env.PP_SETTINGS_DIR, {
    'settings.json': JSON.stringify({ storage: { endpoint: store.settings.endpoint } }),
  });
  await setup(talk);
  git(folder, 'config', 'user.name', name);
  git(folder, 'config', 'user.email', `${name}@example.com`);
  return one;
}
export const recordOnline = (origin) => parseRecord(git(origin, 'show', 'main:photos.lock.json'));

/**
 * Two Macs, a content repository and a photo storage, all real but the
 * last: the test content published from the first and fetched on the second.
 */
export async function twoMacs() {
  const store = await fakeStorage();
  const origin = join(tempDir(), 'origin.git');
  const seed = tempDir();
  cpSync(repo('tools/content'), seed, { recursive: true });
  git(seed, 'init', '-q', '-b', 'main');
  git(seed, 'add', '-A');
  git(seed, '-c', 'user.name=x', '-c', 'user.email=x@example.com', 'commit', '-qm', 'Start');
  execFileSync('git', ['clone', '-q', '--bare', seed, origin]);
  const studio = await mac('studio', store, origin);
  const laptop = await mac('laptop', store, origin);
  cpSync(repo('tests/content'), studio.folder, { recursive: true });
  await studio.run(publish);
  await laptop.run(fetch);
  return { store, origin, studio, laptop };
}
