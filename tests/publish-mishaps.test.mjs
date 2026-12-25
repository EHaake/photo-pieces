import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { fingerprint } from '../src/library/record.mjs';
import { fetch, publish } from '../tools/pp/sync.mjs';
import { write } from './helpers.mjs';
import { DOCK, RIDGE, git, mac, picture, recordOnline as onlineRecord, twoMacs } from './macs.mjs';

let store;
let origin;
let studio;
let laptop;
const recordOnline = () => onlineRecord(origin);

beforeEach(async () => {
  ({ store, origin, studio, laptop } = await twoMacs());
});

describe('when something goes wrong', { timeout: 60_000 }, () => {
  it('picks up after photos stopped half way, and the site is untouched meanwhile', async () => {
    const before = recordOnline();
    for (const c of ['red', 'green', 'blue', 'white', 'black', 'gray']) {
      write(studio.folder, { [`photographs/${c}.jpg`]: await picture(c) });
    }
    const puts = () => store.seen.filter((s) => s.startsWith('PUT')).length;
    store.breakAfter = puts() + 2;
    await expect(studio.run(publish)).rejects.toThrow(/storage answered with an error/);
    expect(recordOnline()).toEqual(before);
    store.breakAfter = Infinity;
    const at = puts();
    await studio.run(publish);
    expect(puts() - at).toBe(4);
    expect(Object.keys(recordOnline())).toHaveLength(12);
  });

  it('picks up after the text could not be sent, even if the photo changed since', async () => {
    write(studio.folder, { 'photographs/new.jpg': await picture('red') });
    renameSync(origin, `${origin}-away`);
    await expect(studio.run(publish)).rejects.toThrow(/can't be reached/);
    renameSync(`${origin}-away`, origin);
    write(origin, { 'hooks/pre-receive': '#!/bin/sh\nexit 1\n' });
    execFileSync('chmod', ['+x', join(origin, 'hooks/pre-receive')]);
    await expect(studio.run(publish)).rejects.toThrow(/text couldn't be sent|published a moment/);
    rmSync(join(origin, 'hooks/pre-receive'));
    write(studio.folder, { 'photographs/new.jpg': await picture('green') });
    await studio.run(publish);
    expect(recordOnline()['photographs/new.jpg']).toBe(studio.print('photographs/new.jpg'));
  });

  it('stores a photo again if it arrived damaged', async () => {
    write(studio.folder, { 'photographs/new.jpg': await picture('red') });
    store.damage = true;
    await expect(studio.run(publish)).rejects.toThrow(/arrived damaged/);
    store.damage = false;
    await studio.run(publish);
    await laptop.run(fetch);
    expect(laptop.print('photographs/new.jpg')).toBe(studio.print('photographs/new.jpg'));
  });

  it('will not put a damaged photo in place', async () => {
    write(studio.folder, { [DOCK]: await picture('red') });
    studio.answers = [true];
    await studio.run(publish);
    const old = laptop.print(DOCK);
    store.files.set(`photos/${studio.print(DOCK)}.jpg`, Buffer.from('nonsense'));
    await expect(laptop.run(fetch)).rejects.toThrow(/dock\.jpg arrived damaged/);
    expect(laptop.print(DOCK)).toBe(old);
  });

  it('takes photos added on both at once', async () => {
    write(studio.folder, { 'photographs/a.jpg': await picture('red') });
    write(laptop.folder, { 'photographs/b.jpg': await picture('blue') });
    await studio.run(publish);
    await laptop.run(publish);
    await studio.run(fetch);
    expect(studio.has('photographs/b.jpg')).toBe(true);
    expect(Object.keys(recordOnline())).toHaveLength(8);
  });

  it('sets aside a photo dropped in while another of its name was on the way', async () => {
    write(studio.folder, { 'photographs/new.jpg': await picture('red') });
    await studio.run(publish);
    const mine = await picture('blue');
    store.onGet = () => write(laptop.folder, { 'photographs/new.jpg': mine });
    await laptop.run(fetch);
    expect(laptop.print('photographs/new.jpg')).toBe(studio.print('photographs/new.jpg'));
    const kept = laptop.aside().find((f) => f.endsWith('new.jpg'));
    expect(readFileSync(laptop.path(`.pp/set-aside/${kept}`)).equals(mine)).toBe(true);
    expect(laptop.said.join('\n')).toMatch(/different version here:\n {2}photographs\/new\.jpg/);
  });

  it('stops for two photos whose names differ only by capitals', async () => {
    write(studio.folder, { 'photographs/IMG.jpg': await picture('red') });
    await studio.run(publish);
    write(laptop.folder, { 'photographs/img.jpg': await picture('blue') });
    await expect(laptop.run(fetch)).rejects.toThrow(/but for capitals/);
    expect(laptop.has('photographs/IMG.jpg')).toBe(false);
  });

  it('leaves a photo where it is if swapping in the new one fails', async () => {
    write(studio.folder, { [DOCK]: await picture('red') });
    studio.answers = [true];
    await studio.run(publish);
    const old = laptop.print(DOCK);
    // A file where the arriving photo would be written makes the write fail.
    rmSync(laptop.path('.pp/arriving'), { recursive: true });
    write(laptop.folder, { '.pp/arriving': 'in the way' });
    await expect(laptop.run(fetch)).rejects.toThrow();
    expect(laptop.print(DOCK)).toBe(old);
    rmSync(laptop.path('.pp/arriving'));
    await laptop.run(fetch);
    expect(laptop.print(DOCK)).toBe(studio.print(DOCK));
  });

  it('starts again after being killed in the middle of a merge', async () => {
    write(studio.folder, { 'photographs/a.jpg': await picture('red') });
    await studio.run(publish);
    write(laptop.folder, { 'photographs/b.jpg': await picture('blue'), 'photos.lock.json': '{}' });
    git(laptop.folder, 'commit', '-qam', 'x');
    git(laptop.folder, 'fetch', '-q', 'origin', 'main');
    expect(() => git(laptop.folder, 'merge', '-q', 'FETCH_HEAD')).toThrow();
    await expect(laptop.run(publish)).rejects.toThrow(/left half done/);
    write(laptop.folder, {
      '.git/pp-merging': '',
      'places/north-cove.md': '---\ntitle: Typed since\ntimezone: UTC\n---\n',
    });
    await expect(laptop.run(publish)).rejects.toThrow(/cut off[\s\S]*north-cove/);
    const kept = laptop.aside().find((f) => f.endsWith('north-cove.md'));
    expect(readFileSync(laptop.path(`.pp/set-aside/${kept}`), 'utf8')).toContain('Typed since');
    await laptop.run(publish);
    expect(Object.keys(recordOnline())).toHaveLength(8);
  });

  it('brings every photo back to a Mac that lost its folder and was set up again', async () => {
    rmSync(laptop.folder, { recursive: true });
    // The first try is cut short, after the copy but before the end.
    const { settings } = store;
    store.settings = { ...settings, keyId: 'WRONG' };
    await expect(mac('laptop', store, origin, dirname(laptop.folder))).rejects.toThrow(/refused/);
    store.settings = settings;
    const again = await mac('laptop', store, origin, dirname(laptop.folder));
    await again.run(fetch);
    expect(again.print(RIDGE)).toBe(studio.print(RIDGE));
  });

  it('accepts a fingerprint the storage marks as weak', async () => {
    store.weak = true;
    write(studio.folder, { 'photographs/new.jpg': await picture('red') });
    await studio.run(publish);
    expect(Object.keys(recordOnline())).toHaveLength(7);
  });
});
