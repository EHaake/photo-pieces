import { describe, expect, it } from 'vitest';
import { hiddenFiles, publicIndex, readLibrary } from '../src/library/library.mjs';
import { contentWith, repo } from './helpers.mjs';
import { readFileSync } from 'node:fs';

const ENTRY = 'journal/fog-lifting/index.md';
const entry = readFileSync(repo(`tests/content/${ENTRY}`), 'utf8');
const photo = readFileSync(repo('tests/content/photographs/dock.jpg'));
const problemsWith = async (files) =>
  (await readLibrary(contentWith(files), { details: false })).problems;

describe('the library', () => {
  it('reads the test content with nothing wrong', async () => {
    const library = await readLibrary(contentWith());
    expect(library.problems).toEqual([]);
    const { photos, entries } = publicIndex(library);
    expect(photos.map((p) => p.id)).toEqual(['fog-lifting/ridge', 'fog-lifting/trail', 'dock']);
    expect(entries.map((e) => e.slug)).toEqual(['fog-lifting']);
    expect(photos[0]).toMatchObject({
      title: 'The ridge comes first',
      alt: 'A ridge above fog',
      width: 1800,
      height: 1200,
      time: { local: '2026-08-28T06:41', source: 'place' },
      place: { slug: 'north-cove', title: 'North Cove' },
    });
  });

  it('keeps drafts and private files out, and names them as hidden', async () => {
    const library = await readLibrary(contentWith());
    const index = JSON.stringify(publicIndex(library));
    expect(index).not.toMatch(/secret|unfinished|not-ready|_ridge\.jpg/);
    expect(hiddenFiles(library).sort()).toEqual([
      'journal/fog-lifting/_ridge.jpg',
      'journal/not-ready/secret.jpg',
      'photographs/unfinished.jpg',
    ]);
  });

  it("shows drafts in the author's own preview", async () => {
    const library = await readLibrary(contentWith());
    expect(publicIndex(library, { drafts: true }).photos).toHaveLength(5);
  });

  it('mentions a photo with no recorded zone without stopping', async () => {
    const { notes, problems } = await readLibrary(contentWith());
    expect(problems).toEqual([]);
    expect(notes.join('\n')).toMatch(/dock\.jpg: shown as 2018-05-01 07:30.*zone isn't recorded/);
  });

  it("settles that note with a time line, including Obsidian's own date form", async () => {
    for (const time of ['2018-05-01 07:45', '2018-05-01T07:45:00', '07:45']) {
      const root = contentWith({ 'photographs/_dock.md': `---\ntime: ${time}\n---\n` });
      const library = await readLibrary(root);
      expect(library.problems).toEqual([]);
      expect(library.notes.join()).not.toMatch(/dock/);
      expect(library.photos.find((p) => p.id === 'dock').time.local).toBe('2018-05-01T07:45');
    }
  });

  it('counts a blank field as not written', async () => {
    const text = entry.replace('at: north-cove', 'at:').replace('draft: false', 'draft:');
    expect(await problemsWith({ [ENTRY]: text })).toEqual([]);
  });

  it("lets a photo's own place, or none, win over its entry's", async () => {
    const root = contentWith({ 'journal/fog-lifting/_trail.md': '---\nat: none\n---\n' });
    const { photos } = await readLibrary(root, { details: false });
    const at = (id) => photos.find((p) => p.id === id).place;
    expect(at('fog-lifting/trail')).toBeNull();
    expect(at('fog-lifting/ridge')).toBe('north-cove');
  });
});

describe('a mistake is named with its file', () => {
  const add = (line) => ({ [ENTRY]: `${entry}\n${line}\n` });
  it.each([
    [
      'a missing photo',
      add('![x](./gone.jpg)'),
      /^journal\/fog-lifting\/index\.md \(line 19\): "\.\/gone\.jpg" doesn't exist/,
    ],
    [
      'an unknown block',
      add('::sparkle{a=1}'),
      /index\.md \(line 19\): there is no block called "sparkle"/,
    ],
    [
      'a mistyped block',
      add('::pair ./ridge.jpg ./trail.jpg'),
      /line 19\): there is no block called "pair"/,
    ],
    ['a mistyped container', add(':::study two words\nx\n:::'), /no block called "study"/],
    ['a block in mid-sentence', add('text ::sparkle end'), /no block called "sparkle"/],
    ['a photo written as HTML', add('<img src="./_ridge.jpg" alt="x">'), /line 19\): .* is HTML/],
    ['HTML inside a sentence', add('so <img src="./_ridge.jpg"> it is'), /is HTML/],
    ['a comment never closed', add('%% note to self'), /never closed/],
    [
      "a draft shown by a photo's note",
      { 'photographs/_dock.md': '![A view](./unfinished.jpg)\n' },
      /_dock\.md: it shows "unfinished", which is a draft/,
    ],
    [
      'a near miss of draft',
      { 'photographs/_dock.md': '---\nDraft: true\n---\n' },
      /"Draft" should be "draft"/,
    ],
    [
      'a time with a zone on it',
      { 'photographs/_dock.md': '---\ntime: 2026-06-05T06:40:00-07:00\n---\n' },
      /_dock\.md: time: .*own clock/,
    ],
    [
      'a time that is only a date',
      { 'photographs/_dock.md': '---\ntime: 2026-06-05\n---\n' },
      /_dock\.md: time: /,
    ],
    ['a date that is a number', { [ENTRY]: entry.replace('2026-08-28', '5') }, /index\.md: date: /],
    [
      'a photo no browser shows',
      { 'photographs/scan.tif': photo },
      /scan\.tif: .*Export it as a JPEG/,
    ],
    ['an unknown container', add(':::study\nx\n:::'), /no block called "study"/],
    ['a private photo shown', add('![x](./_ridge.jpg)'), /is private/],
    ['a photo from outside', add('![x](https://example.com/a.jpg)'), /outside the vault/],
    ['a photo with no words', add('![](./ridge.jpg)'), /needs a few words/],
    ['a wikilink photo', add('![[ridge.jpg]]'), /Use Wikilinks/],
    [
      'a draft photo shown',
      add('![x](../../photographs/unfinished.jpg)'),
      /"unfinished", which is a draft/,
    ],
    [
      'a missing title',
      { [ENTRY]: entry.replace(/title:.*\n/, '') },
      /index\.md: title: this is needed/,
    ],
    [
      'a wrong field',
      { [ENTRY]: entry.replace('draft: false', 'draft: maybe') },
      /index\.md: draft: /,
    ],
    [
      'properties that do not parse',
      { [ENTRY]: '---\ntitle: "x\n---\n' },
      /properties can't be read/,
    ],
    [
      'a misspelt place',
      { [ENTRY]: entry.replace('north-cove', 'noth-cove') },
      /nearly "north-cove"/,
    ],
    [
      'a place with no such zone',
      { 'places/north-cove.md': '---\ntitle: N\ntimezone: PST\n---\n' },
      /north-cove\.md: timezone: .*America/,
    ],
    [
      'a time that is not one',
      { 'photographs/_dock.md': '---\ntime: dawn\n---\n' },
      /_dock\.md: time: /,
    ],
    [
      'a gallery photo that is not there',
      { 'galleries/g.md': '---\ntitle: G\nimages: [nope]\n---\n' },
      /g\.md: there is no photo "nope"/,
    ],
    [
      'a gallery photo that is a draft',
      { 'galleries/g.md': '---\ntitle: G\nimages: [unfinished]\n---\n' },
      /g\.md: "unfinished" is a draft/,
    ],
    [
      'a private photo with no owner',
      { 'photographs/_lost.jpg': photo },
      /_lost\.jpg: no photo it belongs to/,
    ],
    [
      'a note with no photo',
      { 'photographs/_lost.md': '' },
      /_lost\.md: there is no photo called "lost"/,
    ],
    ['two photos at one address', { 'photographs/Dock.png': photo }, /would share an address/],
    ['a photo name with a space', { 'photographs/a b.jpg': photo }, /becomes its address/],
    ['an entry with no text', { 'journal/empty/a.jpg': photo }, /no index\.md/],
  ])('%s', async (_, files, message) => {
    const problems = await problemsWith(files);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(message);
  });

  it('a file that is not really a photo', async () => {
    const { problems } = await readLibrary(contentWith({ 'photographs/dock.jpg': 'not a photo' }));
    expect(problems.join()).toMatch(/photographs\/dock\.jpg: /);
  });

  it('leaves a colon in a sentence alone', async () => {
    expect(await problemsWith(add('It was 6:40am, ratio 3:2, note:this.'))).toEqual([]);
  });

  it('checks a draft too, though it may show other drafts', async () => {
    const draft = (line) => ({
      'journal/not-ready/index.md': `---\ntitle: D\ndate: 2026-01-01\ndraft: true\n---\n\n${line}\n`,
    });
    expect(await problemsWith(draft('![y](../../photographs/unfinished.jpg)'))).toEqual([]);
    expect(await problemsWith(draft('![x](./gone.jpg)'))).toEqual([
      expect.stringMatching(/not-ready\/index\.md \(line 7\): "\.\/gone\.jpg" doesn't exist/),
    ]);
  });

  it('a folder that is not the content', async () => {
    const { problems } = await readLibrary(repo('tests'), { details: false });
    expect(problems.join()).toMatch(/Is it the right one/);
  });

  it("leaves the author's own comments out of the checks", async () => {
    const text =
      '%% for me: ![x](./gone.jpg) %%\n\n%%\nmore\n\n::sparkle\n\n- a\n%%\n\n<!-- and this -->';
    expect(await problemsWith(add(text))).toEqual([]);
  });
});
