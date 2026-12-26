// Names and ids. A photograph's id is its address: `<entry>/<name>` for a
// photo beside a journal entry, `<name>` for one in `photographs/`.
export const PHOTO_EXTENSIONS = Object.freeze([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'avif',
  'tif',
  'tiff',
]);
/** Known as photos, so a private one is handled, but no browser shows them. */
export const UNPUBLISHABLE = Object.freeze(['tif', 'tiff']);
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** What a photo's file name may hold, since the name becomes an address. */
export const PHOTO_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const PLACE_NONE = 'none';

export const extensionOf = (file) => {
  const dot = file.lastIndexOf('.');
  return dot > 0 ? file.slice(dot + 1).toLowerCase() : '';
};
export const baseOf = (file) => {
  const dot = file.lastIndexOf('.');
  return dot > 0 ? file.slice(0, dot) : file;
};
export const isPhotoFile = (file) => PHOTO_EXTENSIONS.includes(extensionOf(file));
/** The underscore rule: `_ridge.jpg` belongs to `ridge.jpg` and has no page. */
export const isPrivateName = (base) => base.startsWith('_');

export const photoId = (entry, base) => (entry ? `${entry}/${base}` : base);
export const photoUrl = (id) => `/photographs/${id}/`;
export const entryUrl = (slug) => `/journal/${slug}/`;

/** `first-light_2` reads as "First light 2", for a photo nobody has titled. */
export function readableName(base) {
  const words = base.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Whose file a private photo is, or null when nothing beside it matches.
 * `_ridge.jpg` belongs to `ridge`, and so does a stage, `_ridge.tones.jpg`.
 * The whole name is tried first because a photo's own name may hold dots.
 */
export function privateOwner(base, publicBases) {
  const name = base.replace(/^_/, '');
  if (publicBases.has(name)) return name;
  const dot = name.lastIndexOf('.');
  if (dot > 0 && publicBases.has(name.slice(0, dot))) return name.slice(0, dot);
  return null;
}

/** Fewest slips of the hand between two names; a swapped pair counts once. */
export function lettersOff(a, b) {
  let before = [];
  let above = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      let off = Math.min(above[j] + 1, row[j - 1] + 1, above[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        off = Math.min(off, before[j - 2] + 1);
      }
      row.push(off);
    }
    before = above;
    above = row;
  }
  return above[b.length];
}

/** The closest known name within a typo's reach: two letters, one if short. */
export function nearestName(name, known) {
  let best = null;
  for (const other of known) {
    const off = lettersOff(name, other);
    const reach = Math.max(name.length, other.length) <= 6 ? 1 : 2;
    if (off > 0 && off <= reach && (!best || off < best.off)) best = { name: other, off };
  }
  return best?.name ?? null;
}
