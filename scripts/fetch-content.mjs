// The deployed build's first step: the text from the content repository
// and the photos from storage, each checked against its fingerprint. With
// --then-build it goes on to build the site from them, and from nothing
// else. Any failure stops the build, so the last good site stays up.
//
// Set where the site is built:
//   PP_CONTENT_REPO    https address of the content repository
//   PP_CONTENT_TOKEN   a token that can read it
//   PP_STORAGE_ACCOUNT, PP_STORAGE_BUCKET, PP_STORAGE_KEY_ID, PP_STORAGE_SECRET
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eachOf } from '../src/library/each.mjs';
import { readRecord } from '../src/library/record.mjs';
import { openStorage } from '../src/library/storage.mjs';

const env = process.env;
const stop = (message) => {
  console.error(`[content] ${message}`);
  process.exit(1);
};
const NEEDED = [
  'PP_CONTENT_REPO',
  'PP_STORAGE_ACCOUNT',
  'PP_STORAGE_BUCKET',
  'PP_STORAGE_KEY_ID',
  'PP_STORAGE_SECRET',
];
const missing = NEEDED.filter((name) => !env[name]);
if (missing.length > 0) stop(`these are not set: ${missing.join(', ')}`);

const root = fileURLToPath(new URL('..', import.meta.url));
const content = env.PP_CONTENT_TO ?? join(root, '.cache', 'content');
await rm(content, { recursive: true, force: true });
await mkdir(dirname(content), { recursive: true });

// The token goes in through the environment, so it is in no command line
// and is not kept in the copy.
const login = Buffer.from(`x-access-token:${env.PP_CONTENT_TOKEN ?? ''}`).toString('base64');
const signedIn = env.PP_CONTENT_TOKEN
  ? {
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'http.extraHeader',
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${login}`,
    }
  : {};
try {
  execFileSync(
    'git',
    ['clone', '-q', '--depth', '1', '--branch', 'main', '--', env.PP_CONTENT_REPO, content],
    { stdio: 'inherit', env: { ...env, ...signedIn, GIT_TERMINAL_PROMPT: '0' } },
  );
} catch {
  stop("the content repository couldn't be copied");
}

const tracked = execFileSync('git', ['-c', 'core.quotepath=off', 'ls-files'], {
  cwd: content,
  encoding: 'utf8',
});
if (/\.(jpe?g|png|webp|avif|tiff?|gif|heic|heif|hif|psd|dng)$/im.test(tracked)) {
  stop('the content repository holds an image file, and it must not');
}

try {
  const storage = openStorage({
    endpoint: env.PP_STORAGE_ENDPOINT,
    account: env.PP_STORAGE_ACCOUNT,
    bucket: env.PP_STORAGE_BUCKET,
    keyId: env.PP_STORAGE_KEY_ID,
    secret: env.PP_STORAGE_SECRET,
  });
  const photos = Object.entries(readRecord(content));
  await eachOf(photos, 6, async ([path, print]) => {
    const body = await storage.get(path, print);
    await mkdir(dirname(join(content, path)), { recursive: true });
    await writeFile(join(content, path), body);
  });
  console.log(`[content] the text and ${photos.length} photos are here`);
} catch (error) {
  stop(error.message);
}

if (process.argv.includes('--then-build')) {
  const { status } = spawnSync('npm', ['run', 'build'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...env, PP_CONTENT: content, PP_REQUIRE_CONTENT: '1' },
  });
  process.exit(status ?? 1);
}
