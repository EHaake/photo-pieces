// Reads the content folder and says what is in it and what is wrong with
// it. The site's build and the publish command both stop on `problems`, and
// both only mention `notes`.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createMarkdownProcessor, parseFrontmatter } from '@astrojs/markdown-remark';
import remarkDirective from 'remark-directive';
import sharp from 'sharp';
import { remarkPhotos } from './blocks.mjs';
import { mainColours } from './colours.mjs';
import { exposureOf, readTags } from './exif.mjs';
import {
  PHOTO_NAME,
  PLACE_NONE,
  SLUG,
  UNPUBLISHABLE,
  baseOf,
  extensionOf,
  isPhotoFile,
  isPrivateName,
  lettersOff,
  nearestName,
  photoId,
  privateOwner,
  readableName,
} from './names.mjs';
import { schemas, unknownFields, withoutBlankFields } from './schema.mjs';
import { captureTime, parseWrittenTime } from './time.mjs';

const list = async (dir) =>
  existsSync(dir)
    ? (await readdir(dir, { withFileTypes: true }))
        .filter((e) => !e.name.startsWith('.'))
        .sort((a, b) => (a.name < b.name ? -1 : 1))
    : [];

async function eachOf(items, limit, work) {
  const out = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await work(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

/** Every photo and note under one folder, public and private. */
async function folder(root, path, entry, problems) {
  const photos = [];
  const privates = [];
  const notes = new Map();
  const files = [];
  for (const item of await list(join(root, path))) {
    const where = `${path}/${item.name}`;
    if (item.isDirectory()) {
      problems.push(`${where}: a folder inside ${path} isn't read. Move its files up`);
    } else if (isPhotoFile(item.name)) {
      const base = baseOf(item.name);
      if (!PHOTO_NAME.test(base.replace(/^_/, ''))) {
        problems.push(
          `${where}: a photo's name becomes its address, so use letters, digits, - and _`,
        );
      } else if (isPrivateName(base)) privates.push({ path: where, base });
      else if (UNPUBLISHABLE.includes(extensionOf(item.name))) {
        problems.push(`${where}: browsers can't show this kind of file. Export it as a JPEG`);
      } else photos.push({ id: photoId(entry, base), path: where, entry, base });
    } else if (item.name.endsWith('.md') && item.name.startsWith('_')) {
      notes.set(item.name.slice(1, -3), where);
    } else files.push({ name: item.name, where });
  }
  const bases = new Set(photos.map((p) => p.base));
  for (const { path: where, base } of privates) {
    if (!privateOwner(base, bases)) {
      problems.push(`${where}: no photo it belongs to is beside it`);
    }
  }
  for (const [base, where] of notes) {
    if (!bases.has(base)) problems.push(`${where}: there is no photo called "${base}" beside it`);
  }
  return { photos, privates: privates.map((p) => p.path), notes, files };
}

/**
 * The whole library. With `details`, each photo is also opened for its size,
 * exposure and time; with `colours`, for its main colours too.
 */
export async function readLibrary(root, { details = true, colours = false } = {}) {
  const problems = [];
  const notes = [];
  if (!existsSync(join(root, 'journal')) && !existsSync(join(root, 'photographs'))) {
    problems.push(`${root} has no journal/ or photographs/ folder. Is it the right one?`);
  }

  const read = async (where, kind) => {
    const raw = await readFile(join(root, where), 'utf8');
    let parsed;
    try {
      parsed = parseFrontmatter(raw, { frontmatter: 'empty-with-spaces' });
    } catch (error) {
      problems.push(`${where}: its properties can't be read (${error.message.split('\n')[0]})`);
      return null;
    }
    // YAML turns a full time into an instant and forgets what was typed, so
    // the line itself is checked. A zone on it would silently move the time.
    const time = /^time:[ \t]*(.*?)[ \t]*(?:[ \t]#.*)?$/m.exec(parsed.rawFrontmatter)?.[1];
    if (
      kind === 'note' &&
      time &&
      parseWrittenTime(time.replace(/^(["'])(.*)\1$/, '$2')) === null
    ) {
      problems.push(
        `${where}: time: "${time}" should be like 06:40 or 2026-06-05 06:40, on the place's own clock`,
      );
      return null;
    }
    const filled = withoutBlankFields(parsed.frontmatter);
    const result = schemas[kind].safeParse(parsed.frontmatter);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path.join('.') || 'properties';
        const missing = issue.path.length === 1 && !(issue.path[0] in filled);
        problems.push(`${where}: ${field}: ${missing ? 'this is needed' : issue.message}`);
      }
      return null;
    }
    for (const field of unknownFields(kind, parsed.frontmatter)) {
      // A slip in this one would publish something meant to stay hidden.
      if (lettersOff(field.toLowerCase(), 'draft') <= 1) {
        problems.push(`${where}: "${field}" should be "draft"`);
      } else notes.push(`${where}: "${field}" isn't something the site reads`);
    }
    return { data: result.data, body: parsed.content };
  };

  const slugged = async (path, kind) => {
    const out = new Map();
    for (const item of await list(join(root, path))) {
      const where = `${path}/${item.name}`;
      if (!item.isFile() || !item.name.endsWith('.md')) {
        problems.push(`${where}: only .md files belong in ${path}/`);
        continue;
      }
      const slug = item.name.slice(0, -3);
      if (!SLUG.test(slug) || slug === PLACE_NONE) {
        problems.push(`${where}: its name becomes its address: small letters, digits and hyphens`);
        continue;
      }
      const file = await read(where, kind);
      out.set(slug, { slug, path: where, ...(file ?? { broken: true }) });
    }
    return out;
  };

  const places = await slugged('places', 'place');
  const galleries = await slugged('galleries', 'gallery');

  const entries = new Map();
  const folders = [];
  for (const item of await list(join(root, 'journal'))) {
    const path = `journal/${item.name}`;
    if (!item.isDirectory()) {
      problems.push(`${path}: an entry is a folder with an index.md in it`);
      continue;
    }
    if (!SLUG.test(item.name)) {
      problems.push(`${path}: its name becomes its address: small letters, digits and hyphens`);
      continue;
    }
    const found = await folder(root, path, item.name, problems);
    const index = found.files.find((f) => f.name === 'index.md');
    for (const f of found.files) {
      if (f !== index) problems.push(`${f.where}: this file has no use in an entry's folder`);
    }
    if (!index) {
      problems.push(`${path}: there is no index.md in it`);
      continue;
    }
    const file = await read(index.where, 'journal');
    entries.set(item.name, { slug: item.name, path: index.where, ...(file ?? { broken: true }) });
    folders.push(found);
  }
  const alone = await folder(root, 'photographs', null, problems);
  for (const f of alone.files) problems.push(`${f.where}: this file has no use in photographs/`);
  folders.push(alone);

  // Photos, with their notes, their place and whether anyone may see them.
  const photos = new Map();
  const byLower = new Map();
  const privates = folders.flatMap((f) => f.privates);
  for (const found of folders) {
    for (const photo of found.photos) {
      const twin = byLower.get(photo.id.toLowerCase());
      if (twin) {
        problems.push(`${photo.path} and ${twin.path} would share an address. Rename one`);
      }
      byLower.set(photo.id.toLowerCase(), photo);
      const where = found.notes.get(photo.base);
      const note = where ? await read(where, 'note') : null;
      const entry = photo.entry ? entries.get(photo.entry) : null;
      const own = note?.data.at;
      const named = own ?? entry?.data?.at;
      photos.set(photo.id, {
        ...photo,
        note: note?.data ?? {},
        noteBody: note?.body ?? '',
        notePath: where ?? null,
        place: !named || named === PLACE_NONE ? null : named,
        placeFrom: own ? where : entry?.path,
        draft: Boolean(entry?.data?.draft || note?.data.draft),
        // One whose properties can't be read might be a draft, so it is
        // hidden too. Its own problem is already on the list.
        hidden: Boolean(
          entry?.broken || entry?.data?.draft || note?.data.draft || (where && !note),
        ),
      });
    }
  }

  // Places. One nobody has written a file for is allowed, but a near miss
  // of a known name is a typo, not a new place.
  const unknown = new Map();
  const checkPlace = (slug, where) => {
    if (!slug || slug === PLACE_NONE || places.has(slug)) return;
    if (!SLUG.test(slug)) {
      problems.push(`${where}: at: "${slug}" should be small letters, digits and hyphens`);
      return;
    }
    const near = nearestName(slug, [...places.keys(), PLACE_NONE]);
    if (near) problems.push(`${where}: at: "${slug}" is nearly "${near}". Is it a typo?`);
    else unknown.set(slug, where);
  };
  for (const e of entries.values()) checkPlace(e.data?.at, e.path);
  for (const p of photos.values()) checkPlace(p.note.at, p.notePath);
  for (const [slug, where] of unknown) {
    notes.push(`${where}: at: "${slug}" has no file in places/ yet, so its times aren't converted`);
  }

  // Bodies, through the very step the build uses.
  const render = async (where, body, onPhoto) => {
    const processor = await createMarkdownProcessor({
      syntaxHighlight: false,
      remarkPlugins: [remarkDirective, [remarkPhotos, { contentDir: root, onPhoto }]],
    });
    try {
      await processor.render(body, { fileURL: new URL(`file://${encodeURI(join(root, where))}`) });
    } catch (error) {
      const message = String(error.cause?.message ?? error.message);
      const at = message.indexOf(`${where} (line`);
      problems.push(at >= 0 ? message.slice(at) : `${where}: ${message}`);
    }
  };
  for (const entry of entries.values()) {
    if (entry.broken) continue;
    entry.shows = [];
    await render(entry.path, entry.body, ({ id, alt }) => {
      entry.shows.push(id);
      const photo = photos.get(id);
      if (photo && !photo.alt && photo.entry === entry.slug) photo.alt = alt;
      if (photo?.draft && !entry.data.draft) {
        problems.push(`${entry.path}: it shows "${id}", which is a draft`);
      }
    });
  }
  for (const photo of photos.values()) {
    if (!photo.notePath || !photo.noteBody.trim()) continue;
    await render(photo.notePath, photo.noteBody, ({ id }) => {
      if (photos.get(id)?.draft && !photo.draft) {
        problems.push(`${photo.notePath}: it shows "${id}", which is a draft`);
      }
    });
  }
  for (const gallery of galleries.values()) {
    for (const id of gallery.data?.images ?? []) {
      const photo = photos.get(id);
      if (!photo) problems.push(`${gallery.path}: there is no photo "${id}"`);
      else if (photo.draft && !gallery.data.draft) {
        problems.push(`${gallery.path}: "${id}" is a draft`);
      }
    }
  }

  for (const photo of photos.values()) {
    photo.title = photo.note.title ?? readableName(photo.base);
    photo.alt = photo.note.alt ?? photo.alt ?? photo.title;
  }

  if (details) {
    await eachOf([...photos.values()], 6, async (photo) => {
      const file = join(root, photo.path);
      try {
        const [tags, meta] = await Promise.all([readTags(file), sharp(file).metadata()]);
        const turned = (meta.orientation ?? 1) >= 5;
        photo.width = turned ? meta.height : meta.width;
        photo.height = turned ? meta.width : meta.height;
        photo.exposure = exposureOf(tags, photo.note);
        photo.time = captureTime({
          fileTime: tags.DateTimeOriginal,
          offset: tags.OffsetTimeOriginal,
          zone: places.get(photo.place)?.data?.timezone,
          note: photo.note.time,
        });
        if (colours) photo.colours = await mainColours(file);
      } catch (error) {
        problems.push(`${photo.path}: ${error.message.split('\n')[0]}`);
      }
    });
    for (const photo of photos.values()) {
      const missing = photo.time?.missing ?? [];
      if (!photo.time) notes.push(`${photo.path}: the file doesn't say when it was taken`);
      else if (missing.length > 0) {
        const why = missing
          .map((m) => (m === 'zone' ? "the camera's time zone isn't recorded" : 'it has no place'))
          .join(' and ');
        notes.push(`${photo.path}: shown as ${photo.time.local.replace('T', ' ')}, since ${why}`);
      }
    }
  }

  return {
    root,
    photos: [...photos.values()],
    privates,
    entries: [...entries.values()],
    places: [...places.values()],
    galleries: [...galleries.values()],
    problems,
    notes,
  };
}

/**
 * The only door to the pages. Drafts and private files don't come through
 * it. `drafts` opens it for the author's own preview, never for a build.
 */
export function publicIndex(library, { drafts = false } = {}) {
  const seen = (item) => !item.broken && (drafts || !item.data.draft);
  const entries = library.entries.filter(seen);
  const places = new Map(library.places.filter(seen).map((p) => [p.slug, p]));
  const photos = library.photos
    .filter((p) => drafts || !p.hidden)
    .map((p) => ({
      id: p.id,
      path: p.path,
      entry: p.entry,
      title: p.title,
      alt: p.alt,
      caption: p.note.caption ?? null,
      width: p.width,
      height: p.height,
      time: p.time ? { local: p.time.local, source: p.time.source } : null,
      exposure: p.exposure ?? {},
      colours: p.colours ?? [],
      place: places.has(p.place) ? { slug: p.place, title: places.get(p.place).data.title } : null,
      note: p.noteBody.trim() ? p.notePath : null,
    }));
  return { photos, entries: entries.map((e) => ({ slug: e.slug, path: e.path, shows: e.shows })) };
}

/** Files that must leave no trace in a built site. */
export const hiddenFiles = (library) => [
  ...library.photos.filter((p) => p.hidden).map((p) => p.path),
  ...library.privates,
];
