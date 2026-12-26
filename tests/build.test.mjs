import { execFile } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { contentWith, fixture, repo, tempDir } from './helpers.mjs';

const exec = promisify(execFile);
const node = async (args, env = {}) => {
  try {
    const { stdout, stderr } = await exec(process.execPath, args, {
      cwd: repo('.'),
      env: { ...process.env, PP_REQUIRE_CONTENT: '', ...env },
      maxBuffer: 1e8,
    });
    return { code: 0, out: stdout + stderr };
  } catch (error) {
    return { code: error.code, out: `${error.stdout}${error.stderr}` };
  }
};

/** The site's own build, into a folder of its own. */
async function build(content, env = {}) {
  const dir = tempDir();
  const out = join(dir, 'dist');
  const made = await node(['node_modules/astro/bin/astro.mjs', 'build', '--outDir', out], {
    PP_CONTENT: content,
    PP_CACHE_DIR: join(dir, 'cache'),
    ASTRO_TELEMETRY_DISABLED: '1',
    ...env,
  });
  return { ...made, dist: out };
}
const finish = (dist, content) => node(['scripts/finish-build.mjs', dist], { PP_CONTENT: content });

const everyName = (dir) => readdirSync(dir, { recursive: true }).map(String);
const everyWord = (dir) =>
  everyName(dir)
    .filter((f) => /\.(html|json|js|css|txt)$/.test(f))
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n');

describe('the built site', { timeout: 120_000 }, () => {
  it('has the public photos, and no trace of drafts or private files', async () => {
    const entry = 'journal/fog-lifting/index.md';
    const text = readFileSync(repo(`tests/content/${entry}`), 'utf8');
    const remark = 'Seen %%appear nowhere%% from above.\n\n<!-- appear nowhere -->\n';
    const content = contentWith({ [entry]: `${text}\n${remark}` });
    const { code, out, dist } = await build(content);
    expect(code, out).toBe(0);
    const names = everyName(dist).join('\n');
    const words = everyWord(dist);
    expect(names).toMatch(/photographs\/fog-lifting\/ridge\/index\.html/);
    expect(names).not.toMatch(/secret|unfinished|not-ready|_ridge/);
    expect(words).not.toMatch(/secret|unfinished|not[ -]ready|_ridge|appear nowhere/i);

    const page = readFileSync(join(dist, 'photographs/fog-lifting/ridge/index.html'), 'utf8');
    for (const fact of [
      'August 28, 2026, 6:41 am',
      'North Cove',
      'Fixture FX-1',
      'Fixture 24-85mm f/1.8',
      '35 mm, f/8, 1/250 s, ISO 100',
      'before the water does',
    ]) {
      expect(page).toContain(fact);
    }
    const index = JSON.parse(readFileSync(join(dist, 'photos.json'), 'utf8'));
    expect(index.map((p) => p.id)).toEqual(['fog-lifting/ridge', 'fog-lifting/trail', 'dock']);
    expect(index[0].colours.length).toBeGreaterThan(1);

    const finished = await finish(dist, content);
    expect(finished.code, finished.out).toBe(0);
    expect(finished.out).toMatch(/none of 3 hidden/);
  });

  it('stops on a mistake in the text, naming the file', async () => {
    const content = contentWith({
      'journal/oops/index.md': '---\ntitle: Oops\ndate: 2026-01-01\n---\n\n::sparkle\n',
    });
    const { code, out, dist } = await build(content);
    expect(code).not.toBe(0);
    expect(out).toContain('journal/oops/index.md (line 6): there is no block called "sparkle"');
    expect(existsSync(join(dist, 'index.html'))).toBe(false);
  });

  it('refuses to fall back on test content when told the real one is needed', async () => {
    const { code, out } = await build('', { PP_REQUIRE_CONTENT: '1' });
    expect(code).not.toBe(0);
    expect(out).toContain('needs the real content');
  });
});

describe('after the build', () => {
  const site = (files) => {
    const dist = tempDir();
    mkdirSync(join(dist, '_astro'));
    for (const [name, from] of Object.entries(files)) copyFileSync(from, join(dist, name));
    return dist;
  };
  const linked = (dist, name) =>
    writeFileSync(join(dist, 'index.html'), `<img src="/_astro/${name}">`);

  it.each(['gps.jpg', 'gps.webp'])('fails on %s, which carries a location', async (name) => {
    const dist = site({ [`_astro/${name}`]: fixture(name) });
    linked(dist, name);
    const { code, out } = await finish(dist, contentWith());
    expect(code).toBe(1);
    expect(out).toMatch(/1 of 1 images carry a location/);
    expect(out).toContain(name);
  });

  it('fails on a hidden photo under any name', async () => {
    const content = contentWith();
    const dist = site({ '_astro/x.jpg': join(content, 'journal/not-ready/secret.jpg') });
    linked(dist, 'x.jpg');
    const { code, out } = await finish(dist, content);
    expect(code).toBe(1);
    expect(out).toContain('is the hidden photo journal/not-ready/secret.jpg');
  });

  it('fails on a link to a hidden photo', async () => {
    const dist = site({});
    writeFileSync(join(dist, 'index.html'), '<a href="/photographs/unfinished/">x</a>');
    const { code, out } = await finish(dist, contentWith());
    expect(code).toBe(1);
    expect(out).toContain('links to /photographs/unfinished/, a hidden photo');
  });

  it('removes an original that no page uses', async () => {
    const dist = site({ '_astro/x.jpg': fixture('plain.jpg') });
    const { code } = await finish(dist, contentWith());
    expect(code).toBe(0);
    expect(existsSync(join(dist, '_astro/x.jpg'))).toBe(false);
  });
});
