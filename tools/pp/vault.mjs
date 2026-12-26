// The content folder on this Mac: its photos, its text history (git), and
// what this Mac remembers of its last sync.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { eachOf } from '../../src/library/each.mjs';
import { RECORD, fingerprint, isPhotoPath, parseRecord } from '../../src/library/record.mjs';
import { settingsDir } from '../../src/library/where.mjs';

/** Stops the command with words meant for the person, not a stack trace. */
export class Stop extends Error {}

const IMAGE =
  /\.(jpe?g|png|webp|avif|tiff?|gif|heic|heif|hif|bmp|psd|dng|arw|nef|cr[23]|raf|rw2|orf|pef|3fr|fff)$/i;

export function openVault(content) {
  const git = (...args) =>
    new Promise((resolve) => {
      execFile(
        'git',
        ['-c', 'core.quotepath=off', ...args],
        { cwd: content, maxBuffer: 1e8, env: { ...process.env, LC_ALL: 'C' } },
        (error, stdout, stderr) =>
          resolve({ ok: !error, out: stdout.trimEnd(), err: stderr.trim() }),
      );
    });
  const must = async (...args) => {
    const { ok, out, err } = await git(...args);
    if (!ok) throw new Stop(`git ${args[0]} didn't work: ${err || out}`);
    return out;
  };
  const names = (text) => text.split('\0').filter(Boolean);

  const memory = join(
    settingsDir(),
    `last-sync-${createHash('sha256').update(content).digest('hex').slice(0, 12)}.json`,
  );
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  let round = 0;

  /** Writes beside, then swaps, so a file is never left half written. */
  const swapIn = async (file, body) => {
    const temp = join(content, '.pp', 'arriving', `${process.pid}-${(round += 1)}`);
    await mkdir(dirname(temp), { recursive: true });
    await writeFile(temp, body);
    await mkdir(dirname(file), { recursive: true });
    await rename(temp, file);
  };

  /** A free name in this run's set-aside folder. */
  const asideFor = async (path) => {
    let to = join(content, '.pp', 'set-aside', stamp, path);
    for (let n = 2; existsSync(to); n += 1) {
      to = join(content, '.pp', 'set-aside', `${stamp}-${n}`, path);
    }
    await mkdir(dirname(to), { recursive: true });
    return to;
  };
  const inGit = async (name) => join(content, await must('rev-parse', '--git-path', name));
  const stopForImages = (files, where) => {
    const images = files.filter((f) => IMAGE.test(f));
    if (images.length === 0) return;
    throw new Stop(
      `${where} holds image files, and it must not:\n  ${images.join('\n  ')}\nNothing was published. Ask Claude to take them out.`,
    );
  };

  /** To git, a file iCloud took away looks like one the author deleted. */
  const stopIfAway = async () => {
    const away = (await readdir(content, { recursive: true })).filter(
      (f) => !f.startsWith('.pp/') && /(?:^|\/)\.[^/]+\.icloud$/.test(f),
    );
    if (away.length > 0) {
      throw new Stop(
        `iCloud has taken these files off this Mac to save room:\n  ${away.join('\n  ')}\nIn Finder, choose "Download Now" for them, then run it again.`,
      );
    }
  };

  const vault = {
    content,
    git,

    /** Every photo here, private ones included, with its fingerprint. */
    async photos() {
      const paths = [];
      for (const top of ['journal', 'photographs']) {
        if (!existsSync(join(content, top))) continue;
        const found = await readdir(join(content, top), { recursive: true, withFileTypes: true });
        for (const f of found) {
          const path = join(f.parentPath, f.name).slice(content.length + 1);
          if (f.isFile() && isPhotoPath(path)) paths.push(path);
        }
      }
      const prints = await eachOf(paths, 4, async (path) =>
        fingerprint(await readFile(join(content, path))),
      );
      return Object.fromEntries(paths.map((path, i) => [path, prints[i]]));
    },
    read: (path) => readFile(join(content, path)),

    /** Moves a photo out of the way. Nothing is ever deleted. */
    async setAside(path) {
      await rename(join(content, path), await asideFor(path));
    },
    /**
     * Puts a photo in place. Whatever is there at that very moment is
     * copied aside first and stays put until the swap, so breaking off
     * half way never leaves a gap that looks like a removal.
     */
    async place(path, body) {
      const file = join(content, path);
      const replaced = existsSync(file);
      if (replaced) await copyFile(file, await asideFor(path));
      await swapIn(file, body);
      return replaced;
    },
    async keepCopy(path, text) {
      const to = await asideFor(join('other-mac', path));
      await writeFile(to, text);
      return to;
    },
    asideFolder: join(content, '.pp', 'set-aside', stamp),

    async lastSync() {
      return existsSync(memory) ? JSON.parse(await readFile(memory, 'utf8')) : {};
    },
    async remember(photos) {
      await mkdir(dirname(memory), { recursive: true });
      const temp = `${memory}.${process.pid}`;
      await writeFile(temp, JSON.stringify(photos, null, 2));
      await chmod(temp, 0o600);
      await rename(temp, memory);
    },

    /** Stops unless this is a content repository on `main`, with no image in it. */
    async ready() {
      const top = await git('rev-parse', '--show-prefix');
      if (!top.ok || top.out !== '') {
        throw new Stop(`${content} isn't the content repository. Run "pp setup".`);
      }
      if ((await git('rev-parse', '-q', '--verify', 'MERGE_HEAD')).ok) {
        // One this command began and never finished can simply begin again.
        if (!existsSync(await inGit('pp-merging'))) {
          throw new Stop('A merge was left half done in the content folder. Ask Claude to look.');
        }
        // He may have written in the files since, so they are kept.
        const kept = [];
        for (const file of names(await must('diff', '--name-only', '-z', 'HEAD'))) {
          if (!existsSync(join(content, file))) continue;
          const to = await asideFor(join('half-merged', file));
          await copyFile(join(content, file), to);
          kept.push(to);
        }
        await must('reset', '-q', '--hard', 'HEAD');
        await rm(await inGit('pp-merging'), { force: true });
        throw new Stop(
          [
            "The last run was cut off while bringing in the other Mac's text. This Mac's text",
            'is back as it was before that. Copies of the half-finished files are here:',
            ...kept.map((f) => `  ${f}`),
            'If you wrote in one of them since, copy your words back. Then run it again.',
          ].join('\n'),
        );
      }
      const branch = (await git('symbolic-ref', '--short', 'HEAD')).out;
      if (branch !== 'main') {
        throw new Stop(`The content repository is on "${branch}", not "main". Ask Claude to look.`);
      }
      stopForImages(names(await must('ls-files', '-z')), 'The content repository');
      await stopIfAway();
    },

    /** Switches on what a copy of a repository doesn't bring along. */
    async guard() {
      await must('config', 'core.hooksPath', '.githooks');
      const file = join(content, await must('rev-parse', '--git-path', 'info/exclude'));
      const now = existsSync(file) ? await readFile(file, 'utf8') : '';
      if (now.split('\n').includes('/.pp/')) return;
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, `${now.trimEnd()}\n/.pp/\n`);
    },

    /** Commits whatever text changed here. */
    async commit(message) {
      await stopIfAway();
      await must('add', '-A');
      if ((await git('diff', '--cached', '--quiet')).ok) return;
      await must('commit', '-q', '-m', message);
    },
    /** Commits the record and nothing else, whatever was typed meanwhile. */
    async commitRecord() {
      await must('add', '--', RECORD);
      if ((await git('diff', '--cached', '--quiet', '--', RECORD)).ok) return;
      await must('commit', '-q', '-m', 'Photos', '--', RECORD);
    },

    /**
     * Brings in what the other Mac published. The record is never merged:
     * the published one is taken, and the plan worked out again from it.
     */
    async bringIn({ keepMine = false } = {}) {
      const { ok, err } = await git('fetch', '-q', 'origin', 'main');
      if (!ok) {
        if (/couldn't find remote ref/i.test(err)) return;
        throw new Stop(`The content repository on GitHub can't be reached: ${err}`);
      }
      // Checked before merging: git would write such an image over a photo here.
      const coming = names(await must('ls-tree', '-r', '-z', '--name-only', 'FETCH_HEAD'));
      stopForImages(coming, 'The content repository on GitHub');

      const marker = await inGit('pp-merging');
      await writeFile(marker, '');
      try {
        await vault.merge({ keepMine });
      } finally {
        await rm(marker, { force: true });
      }
    },
    async merge({ keepMine }) {
      if ((await git('merge', '-q', '--no-edit', 'FETCH_HEAD')).ok) return;
      const clashes = names((await git('diff', '--name-only', '-z', '--diff-filter=U')).out);
      if (clashes.length === 0) {
        await git('merge', '--abort');
        throw new Stop("The other Mac's text couldn't be brought in. Ask Claude to look.");
      }
      const text = clashes.filter((f) => f !== RECORD);
      // "Keep mine" only counts for a version of theirs he has been shown.
      const shownFile = await inGit('pp-shown.json');
      const shown = existsSync(shownFile) ? JSON.parse(await readFile(shownFile, 'utf8')) : {};
      const theirs = {};
      for (const file of text) {
        const blob = await git('rev-parse', '-q', '--verify', `:3:${file}`);
        theirs[file] = blob.ok ? blob.out : 'removed';
      }
      if (text.length > 0 && !(keepMine && text.every((f) => shown[f] === theirs[f]))) {
        const copies = [];
        for (const file of text) {
          if (theirs[file] === 'removed') {
            copies.push(`${file} was removed there`);
            continue;
          }
          const { out } = await git('show', `:3:${file}`);
          copies.push(await vault.keepCopy(file, `${out}\n`));
        }
        await must('merge', '--abort');
        await writeFile(shownFile, JSON.stringify(theirs));
        throw new Stop(
          [
            'This text was changed on both Macs, so nothing was published:',
            ...text.map((f) => `  ${f}`),
            "The other Mac's version is saved here, to copy from:",
            ...copies.map((f) => `  ${f}`),
            'Put what you want to keep in the file here, then run "pp publish --keep-mine".',
          ].join('\n'),
        );
      }
      for (const file of clashes) {
        const side = file === RECORD ? '--theirs' : '--ours';
        if ((await git('checkout', side, '--', file)).ok) await must('add', '--', file);
        else await must('rm', '-q', '-f', '--ignore-unmatch', '--', file);
      }
      await must('commit', '-q', '--no-edit');
      await rm(shownFile, { force: true });
    },

    /** Text files that differ from what is published. */
    async changedText() {
      const published = (await git('rev-parse', '-q', '--verify', 'origin/main')).ok;
      const out = published
        ? await must('diff', '--name-only', '-z', 'origin/main', 'HEAD')
        : await must('ls-files', '-z');
      return names(out).filter((f) => f !== RECORD);
    },
    async isPublished() {
      const [here, there] = [await git('rev-parse', 'HEAD'), await git('rev-parse', 'origin/main')];
      return there.ok && here.out === there.out;
    },
    async push() {
      const { ok, err } = await git('push', '-q', 'origin', 'HEAD:main');
      if (ok) return;
      if (/fetch first|non-fast-forward/i.test(err)) {
        throw new Stop('The other Mac published a moment ago. Run "pp publish" again.');
      }
      throw new Stop(
        `The photos are stored, but the text couldn't be sent: ${err}\nThe site is unchanged. Run "pp publish" again.`,
      );
    },
    /**
     * The record as published, not as it stands here: a publish that broke
     * off may have left a newer one on this Mac that nobody else has seen.
     */
    async publishedRecord() {
      const { ok, out } = await git('show', `origin/main:${RECORD}`);
      return ok ? parseRecord(out) : {};
    },
    async writeRecord(text) {
      const file = join(content, RECORD);
      if (existsSync(file) && (await readFile(file, 'utf8')) === text) return;
      await swapIn(file, text);
    },
  };
  return vault;
}
