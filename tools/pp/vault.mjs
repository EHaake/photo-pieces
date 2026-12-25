// The content folder on this Mac: its photos, its text history (git), and
// what this Mac remembers of its last sync.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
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
  const lines = (text) => text.split('\n').filter(Boolean);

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
      let to = join(content, '.pp', 'set-aside', stamp, path);
      for (let n = 2; existsSync(to); n += 1) {
        to = join(content, '.pp', 'set-aside', `${stamp}-${n}`, path);
      }
      await mkdir(dirname(to), { recursive: true });
      await rename(join(content, path), to);
    },
    /** Puts a photo in place, setting aside the one that was there. */
    async place(path, body, replaces) {
      if (replaces) await vault.setAside(path);
      await swapIn(join(content, path), body);
    },
    async keepCopy(name, text) {
      const to = join(content, '.pp', 'set-aside', stamp, 'other-mac', name);
      await mkdir(dirname(to), { recursive: true });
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
        throw new Stop('A merge was left half done in the content folder. Ask Claude to look.');
      }
      const branch = (await git('symbolic-ref', '--short', 'HEAD')).out;
      if (branch !== 'main') {
        throw new Stop(`The content repository is on "${branch}", not "main". Ask Claude to look.`);
      }
      const images = lines(await must('ls-files')).filter((f) => IMAGE.test(f));
      if (images.length > 0) {
        throw new Stop(
          `The content repository holds image files, and it must not:\n  ${images.join('\n  ')}\nNothing was published. Ask Claude to take them out of its history.`,
        );
      }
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
      await must('add', '-A');
      if ((await git('diff', '--cached', '--quiet')).ok) return;
      await must('commit', '-q', '-m', message);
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
      if ((await git('merge', '-q', '--no-edit', 'FETCH_HEAD')).ok) return;
      const clashes = lines((await git('diff', '--name-only', '--diff-filter=U')).out);
      if (clashes.length === 0) {
        await git('merge', '--abort');
        throw new Stop("The other Mac's text couldn't be brought in. Ask Claude to look.");
      }
      const text = clashes.filter((f) => f !== RECORD);
      if (text.length > 0 && !keepMine) {
        const copies = [];
        for (const file of text) {
          const theirs = await git('show', `:3:${file}`);
          if (theirs.ok) copies.push(await vault.keepCopy(file, `${theirs.out}\n`));
        }
        await must('merge', '--abort');
        throw new Stop(
          [
            'This text was changed on both Macs, so nothing was published:',
            ...text.map((f) => `  ${f}`),
            ...(copies.length > 0
              ? [
                  "The other Mac's version is saved here, to copy from:",
                  ...copies.map((f) => `  ${f}`),
                ]
              : []),
            'Put what you want to keep in the file here, then run "pp publish --keep-mine".',
          ].join('\n'),
        );
      }
      for (const file of clashes) {
        const side = file === RECORD ? '--theirs' : '--ours';
        if ((await git('checkout', side, '--', file)).ok) await must('add', '--', file);
        else await must('rm', '-q', '--cached', '--ignore-unmatch', '--', file);
      }
      await must('commit', '-q', '--no-edit');
    },

    /** Text files that differ from what is published. */
    async changedText() {
      const published = (await git('rev-parse', '-q', '--verify', 'origin/main')).ok;
      const out = published
        ? await must('diff', '--name-only', 'origin/main', 'HEAD')
        : await must('ls-files');
      return lines(out).filter((f) => f !== RECORD);
    },
    async isPublished() {
      const [here, there] = [await git('rev-parse', 'HEAD'), await git('rev-parse', 'origin/main')];
      return there.ok && here.out === there.out;
    },
    async push() {
      const { ok, err } = await git('push', '-q', 'origin', 'HEAD:main');
      if (ok) return;
      if (/rejected|fetch first|non-fast-forward/i.test(err)) {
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
