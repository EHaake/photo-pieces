import { execFile, execFileSync } from 'node:child_process';
import { readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { beforeEach, describe, expect, it } from 'vitest';
import { hasLocation } from '../src/library/gps.mjs';
import { fingerprint } from '../src/library/record.mjs';
import { openStorage } from '../src/library/storage.mjs';
import { check, fetch, publish } from '../tools/pp/sync.mjs';
import { fixture, repo, tempDir, write } from './helpers.mjs';
import { DOCK, RIDGE, git, picture, recordOnline as onlineRecord, twoMacs } from './macs.mjs';

let store;
let origin;
let studio;
let laptop;
const recordOnline = () => onlineRecord(origin);

beforeEach(async () => {
  ({ store, origin, studio, laptop } = await twoMacs());
});

describe('a photo with a location', { timeout: 60_000 }, () => {
  beforeEach(() =>
    write(studio.folder, { 'photographs/located.jpg': readFileSync(fixture('gps.jpg')) }),
  );
  const uploads = () => store.seen.filter((s) => s.startsWith('PUT')).length;

  it('is stopped before it is uploaded', async () => {
    const before = uploads();
    studio.answers = [false];
    await expect(studio.run(publish)).rejects.toThrow(/Nothing was published/);
    expect(studio.said.join()).toContain('photographs/located.jpg');
    expect(uploads()).toBe(before);
    await expect(studio.run(check)).rejects.toThrow(/carry a location/);
  });

  it('is cleaned on a yes, with the original kept on this Mac', async () => {
    studio.answers = [true];
    await studio.run(publish);
    const photos = [...store.files].filter(([key]) => key.startsWith('photos/'));
    expect(photos).toHaveLength(7);
    for (const [, body] of photos) expect(await hasLocation(body)).toBe(false);
    expect(await hasLocation(readFileSync(studio.path('photographs/located.jpg')))).toBe(false);
    const kept = studio.aside().find((f) => f.endsWith('located.jpg'));
    expect(await hasLocation(readFileSync(studio.path(`.pp/set-aside/${kept}`)))).toBe(true);
    expect(recordOnline()['photographs/located.jpg']).toBe(studio.print('photographs/located.jpg'));
  });

  it('is refused by the storage itself, whoever asks', async () => {
    const body = readFileSync(fixture('gps.jpg'));
    const storage = openStorage(store.settings);
    await expect(storage.add('photographs/x.jpg', body, fingerprint(body))).rejects.toThrow(
      /carries a location/,
    );
  });
});

describe('the text', { timeout: 60_000 }, () => {
  const ENTRY = 'journal/fog-lifting/index.md';
  const change = (one, words) =>
    write(one.folder, {
      [ENTRY]: readFileSync(repo(`tests/content/${ENTRY}`), 'utf8').replace(/The trail .*/, words),
    });

  it('with a mistake is not published', async () => {
    const before = git(origin, 'rev-parse', 'main');
    change(studio, '![x](./gone.jpg)');
    await expect(studio.run(publish)).rejects.toThrow(/fog-lifting\/index\.md \(line 13\)/);
    expect(git(origin, 'rev-parse', 'main')).toBe(before);
  });

  it('changed on both Macs stops, leaves this one as it was, and has a way out', async () => {
    change(studio, 'From the studio.');
    await studio.run(publish);
    change(laptop, 'From the laptop.');
    await expect(laptop.run(publish)).rejects.toThrow(/both Macs[\s\S]*index\.md[\s\S]*keep-mine/);
    const mine = readFileSync(laptop.path(ENTRY), 'utf8');
    expect(mine).toContain('From the laptop.');
    expect(mine).not.toMatch(/<<<<|From the studio/);
    const kept = laptop.aside().find((f) => f.endsWith('index.md'));
    expect(readFileSync(laptop.path(`.pp/set-aside/${kept}`), 'utf8')).toContain(
      'From the studio.',
    );

    await laptop.run(publish, { keepMine: true });
    expect(git(origin, 'show', `main:${ENTRY}`)).toContain('From the laptop.');
  });

  it('is not thrown away unseen: keeping mine shows a newer version first', async () => {
    change(studio, 'First from the studio.');
    await studio.run(publish);
    change(laptop, 'From the laptop.');
    // Asked for before anything was shown, it still shows and stops.
    await expect(laptop.run(publish, { keepMine: true })).rejects.toThrow(/both Macs/);
    change(studio, 'Second from the studio.');
    await studio.run(publish);
    await expect(laptop.run(publish, { keepMine: true })).rejects.toThrow(/both Macs/);
    expect(git(origin, 'show', `main:${ENTRY}`)).toContain('Second from the studio.');
    const kept = laptop.aside().filter((f) => f.endsWith('index.md'));
    const words = kept.map((f) => readFileSync(laptop.path(`.pp/set-aside/${f}`), 'utf8')).join();
    expect(words).toContain('Second from the studio.');
    await laptop.run(publish, { keepMine: true });
    expect(git(origin, 'show', `main:${ENTRY}`)).toContain('From the laptop.');
  });

  it('removed here and changed there stays removed when mine is kept', async () => {
    const place = (title) => ({ 'places/cape.md': `---\ntitle: ${title}\ntimezone: UTC\n---\n` });
    write(studio.folder, place('Cape'));
    await studio.run(publish);
    await laptop.run(fetch);
    write(studio.folder, place('The cape'));
    await studio.run(publish);
    rmSync(laptop.path('places/cape.md'));
    await expect(laptop.run(publish)).rejects.toThrow(/both Macs/);
    await laptop.run(publish, { keepMine: true });
    expect(laptop.has('places/cape.md')).toBe(false);
    expect(git(origin, 'ls-tree', '-r', '--name-only', 'main')).not.toContain('cape.md');
  });

  it('typed while a question is open waits for the next publish', async () => {
    write(studio.folder, { [DOCK]: await picture('red') });
    studio.answers = [
      () => {
        change(studio, 'Half a sen');
        return true;
      },
    ];
    await studio.run(publish);
    expect(git(origin, 'show', `main:${ENTRY}`)).not.toContain('Half a sen');
    expect(readFileSync(studio.path(ENTRY), 'utf8')).toContain('Half a sen');
    await studio.run(publish);
    expect(git(origin, 'show', `main:${ENTRY}`)).toContain('Half a sen');
  });

  it('that iCloud took off this Mac is not taken for removed', async () => {
    renameSync(studio.path('places/north-cove.md'), studio.path('places/.north-cove.md.icloud'));
    await expect(studio.run(publish)).rejects.toThrow(/iCloud[\s\S]*north-cove/);
    expect(git(origin, 'ls-tree', '-r', '--name-only', 'main')).toContain('north-cove.md');
  });

  it('that iCloud takes off this Mac in the middle of a publish is not removed either', async () => {
    write(studio.folder, { 'photographs/new.jpg': await picture('red') });
    await studio.run(publish);
    store.onGet = () =>
      renameSync(laptop.path('places/north-cove.md'), laptop.path('places/.north-cove.md.icloud'));
    await expect(laptop.run(publish)).rejects.toThrow(/iCloud/);
    expect(git(origin, 'ls-tree', '-r', '--name-only', 'main')).not.toContain('icloud');
  });

  it('is published though iCloud took away an old copy set aside', async () => {
    write(studio.folder, { '.pp/set-aside/then/photographs/.old.jpg.icloud': '' });
    await studio.run(publish);
    expect(studio.said.join()).toMatch(/Nothing has changed/);
  });

  it('stops for an image put into git online, before it can land on a photo here', async () => {
    const other = join(tempDir(), 'other');
    execFileSync('git', ['clone', '-q', origin, other]);
    write(other, { [DOCK]: await picture('blue') });
    git(other, 'add', '-f', DOCK);
    git(other, '-c', 'user.name=x', '-c', 'user.email=x@example.com', 'commit', '-qm', 'x');
    git(other, 'push', '-q', 'origin', 'HEAD:main');
    write(laptop.folder, { [DOCK]: await picture('red') });
    const mine = laptop.print(DOCK);
    await expect(laptop.run(publish)).rejects.toThrow(/on GitHub holds image files/);
    expect(laptop.print(DOCK)).toBe(mine);
  });

  it('never brings an image into git, even by force', async () => {
    git(studio.folder, 'add', '-f', DOCK);
    expect(() => git(studio.folder, 'commit', '-qm', 'x')).toThrow(/don't go in this repository/);
    git(studio.folder, 'commit', '-q', '--no-verify', '-m', 'x');
    await expect(studio.run(publish)).rejects.toThrow(/holds image files[\s\S]*dock\.jpg/);
    expect(git(origin, 'ls-tree', '-r', '--name-only', 'main')).not.toMatch(/\.jpg/);
  });
});

describe('the deployed build', { timeout: 120_000 }, () => {
  const exec = promisify(execFile);
  const bring = async (to) => {
    const s = store.settings;
    try {
      const { stdout } = await exec(process.execPath, ['scripts/fetch-content.mjs'], {
        cwd: repo('.'),
        env: {
          ...process.env,
          PP_CONTENT_TO: to,
          PP_CONTENT_REPO: `file://${origin}`,
          PP_STORAGE_ENDPOINT: s.endpoint,
          PP_STORAGE_ACCOUNT: s.account,
          PP_STORAGE_BUCKET: s.bucket,
          PP_STORAGE_KEY_ID: s.keyId,
          PP_STORAGE_SECRET: s.secret,
        },
      });
      return { code: 0, out: stdout };
    } catch (error) {
      return { code: error.code, out: `${error.stdout}${error.stderr}` };
    }
  };

  it('gets exactly what was published', async () => {
    const to = join(tempDir(), 'content');
    const { code, out } = await bring(to);
    expect(out).toMatch(/6 photos are here/);
    expect(code).toBe(0);
    expect(fingerprint(readFileSync(join(to, RIDGE)))).toBe(studio.print(RIDGE));
  });

  it('stops on a damaged or missing photo', async () => {
    const key = `photos/${studio.print(RIDGE)}.jpg`;
    store.files.set(key, Buffer.from('nonsense'));
    expect(await bring(join(tempDir(), 'content'))).toMatchObject({
      code: 1,
      out: expect.stringContaining('ridge.jpg arrived damaged'),
    });
    store.files.delete(key);
    expect(await bring(join(tempDir(), 'content'))).toMatchObject({
      code: 1,
      out: expect.stringContaining("ridge.jpg isn't in the photo storage"),
    });
  });
});
