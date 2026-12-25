import { readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { fingerprint } from '../src/library/record.mjs';
import { fetch, publish } from '../tools/pp/sync.mjs';
import { write } from './helpers.mjs';
import { DOCK, RIDGE, git, picture, recordOnline as onlineRecord, twoMacs } from './macs.mjs';

let store;
let origin;
let studio;
let laptop;
const recordOnline = () => onlineRecord(origin);

beforeEach(async () => {
  ({ store, origin, studio, laptop } = await twoMacs());
});

describe('publishing from two Macs', { timeout: 60_000 }, () => {
  it('carries words and photos from one to the other, and no photo into git', async () => {
    expect(laptop.print(RIDGE)).toBe(studio.print(RIDGE));
    expect(laptop.has('photographs/unfinished.jpg')).toBe(true);
    expect(git(origin, 'ls-tree', '-r', '--name-only', 'main')).not.toMatch(/\.jpg/);
    expect(Object.keys(recordOnline())).toHaveLength(6);
    expect(store.files.has(`photos/${studio.print(DOCK)}.jpg`)).toBe(true);
    expect(git(studio.folder, 'status', '--porcelain')).toBe('');
  });

  it('says so when nothing has changed, and sends nothing', async () => {
    const before = store.seen.length;
    await studio.run(publish);
    expect(studio.said.join()).toMatch(/Nothing has changed/);
    expect(store.seen).toHaveLength(before);
  });

  it('adds a new photo without a question', async () => {
    write(laptop.folder, { 'photographs/new.jpg': await picture('red') });
    await laptop.run(publish);
    expect(laptop.asked).toEqual([]);
    expect(laptop.said.join('\n')).toMatch(/New photos:\n {2}photographs\/new\.jpg/);
    await studio.run(fetch);
    expect(studio.print('photographs/new.jpg')).toBe(laptop.print('photographs/new.jpg'));
  });

  it('asks before replacing, and a no publishes nothing', async () => {
    const before = recordOnline();
    write(studio.folder, { [DOCK]: await picture('red') });
    studio.answers = [false];
    await expect(studio.run(publish)).rejects.toThrow(/Nothing was published/);
    expect(studio.asked[0]).toMatch(/replace 1 photo/);
    expect(recordOnline()).toEqual(before);

    studio.answers = [true];
    await studio.run(publish);
    expect(recordOnline()[DOCK]).toBe(studio.print(DOCK));
    expect(store.files.has(`photos/${before[DOCK]}.jpg`)).toBe(true);
  });

  it('asks before removing, and can put a photo back after a no', async () => {
    const print = studio.print('photographs/unfinished.jpg');
    rmSync(studio.path('photographs/unfinished.jpg'));
    rmSync(studio.path('photographs/_unfinished.md'));
    studio.answers = [false];
    await expect(studio.run(publish)).rejects.toThrow(/put-back/);
    expect(studio.asked[0]).toMatch(/remove 1 photo/);
    await studio.run(fetch, { putBack: true });
    expect(studio.print('photographs/unfinished.jpg')).toBe(print);

    rmSync(studio.path('photographs/unfinished.jpg'));
    studio.answers = [true];
    await studio.run(publish);
    await laptop.run(fetch);
    expect(laptop.has('photographs/unfinished.jpg')).toBe(false);
    expect(laptop.aside().join()).toContain('unfinished.jpg');
  });

  it('fetches over a stale copy, keeping the old one, and never publishes it', async () => {
    const old = laptop.print(DOCK);
    write(studio.folder, { [DOCK]: await picture('red') });
    studio.answers = [true];
    await studio.run(publish);
    write(laptop.folder, { 'places/cape.md': '---\ntitle: Cape\ntimezone: UTC\n---\n' });
    await laptop.run(publish);
    expect(laptop.asked).toEqual([]);
    expect(laptop.said.join('\n')).toMatch(/Fetched 1 photo:\n {2}photographs\/dock\.jpg/);
    expect(laptop.print(DOCK)).toBe(studio.print(DOCK));
    expect(recordOnline()[DOCK]).toBe(studio.print(DOCK));
    const kept = laptop.aside().find((f) => f.endsWith('dock.jpg'));
    expect(fingerprint(readFileSync(laptop.path(`.pp/set-aside/${kept}`)))).toBe(old);
  });

  it('stops when both changed one photo, touching neither', async () => {
    write(studio.folder, { [DOCK]: await picture('red') });
    studio.answers = [true];
    await studio.run(publish);
    write(laptop.folder, { [DOCK]: await picture('blue') });
    const mine = laptop.print(DOCK);
    await expect(laptop.run(publish)).rejects.toThrow(/both Macs[\s\S]*dock\.jpg/);
    await expect(laptop.run(fetch)).rejects.toThrow(/both Macs/);
    expect(laptop.print(DOCK)).toBe(mine);
    expect(recordOnline()[DOCK]).toBe(studio.print(DOCK));

    // The way out it describes works.
    renameSync(laptop.path(DOCK), `${laptop.folder}-mine.jpg`);
    await laptop.run(fetch);
    expect(laptop.print(DOCK)).toBe(studio.print(DOCK));
    renameSync(`${laptop.folder}-mine.jpg`, laptop.path(DOCK));
    laptop.answers = [true];
    await laptop.run(publish);
    expect(recordOnline()[DOCK]).toBe(mine);
  });

  it('asks when a photo removed here was replaced there', async () => {
    write(studio.folder, { [DOCK]: await picture('red') });
    studio.answers = [true];
    await studio.run(publish);
    rmSync(laptop.path(DOCK));
    laptop.answers = [false];
    await laptop.run(publish);
    expect(laptop.asked[0]).toMatch(/other Mac has since published/);
    expect(laptop.print(DOCK)).toBe(studio.print(DOCK));
  });

  it('sees a photo that only moved, and asks nothing', async () => {
    renameSync(studio.path('photographs/unfinished.jpg'), studio.path('photographs/later.jpg'));
    renameSync(studio.path('photographs/_unfinished.md'), studio.path('photographs/_later.md'));
    await studio.run(publish);
    expect(studio.asked).toEqual([]);
    expect(studio.said.join('\n')).toMatch(/Moved photos:/);
  });
});
