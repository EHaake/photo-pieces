// The one place the site reads a photo file's own details. Two barriers
// keep anything but the listed tags out: exifr is asked for exactly these
// with location switched off, and its answer is filtered to the same list,
// so a change in exifr can't widen it. The scan of the built site
// (scripts/check-no-gps.mjs) is the last barrier.
import exifr from 'exifr';

export const TAGS = Object.freeze([
  'Make',
  'Model',
  'LensModel',
  'FocalLength',
  'FNumber',
  'ExposureTime',
  'ISO',
  'DateTimeOriginal',
  'OffsetTimeOriginal',
]);

const OPTIONS = Object.freeze({
  pick: [...TAGS],
  gps: false,
  interop: false,
  ifd1: false,
  thumbnail: false,
  xmp: false,
  iptc: false,
  icc: false,
  jfif: false,
  ihdr: false,
  // Times stay as the text in the file. A Date would be built in this
  // machine's zone.
  reviveValues: false,
});

export async function readTags(file) {
  let raw;
  try {
    raw = await exifr.parse(file, OPTIONS);
  } catch (error) {
    // exifr knows no container for some WebP files; they hold no tags it
    // could read. A file that can't be opened at all is still an error.
    if (/unknown file format/i.test(error.message)) return {};
    throw new Error(`could not read the photo's details: ${error.message}`, { cause: error });
  }
  const out = {};
  for (const tag of TAGS) if (raw?.[tag] !== undefined) out[tag] = raw[tag];
  return out;
}

const clean = (value) =>
  typeof value === 'string' ? value.replace(/\0/g, '').trim() || undefined : undefined;
const positive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const trim = (value) => String(Math.round(value * 10) / 10);

function camera(make, model) {
  const m = clean(make);
  const mo = clean(model);
  if (!m || !mo) return mo ?? m;
  // "Canon" + "Canon EOS R5" is "Canon EOS R5".
  return mo.toLowerCase().startsWith(m.split(/\s+/)[0].toLowerCase()) ? mo : `${m} ${mo}`;
}

function shutter(seconds) {
  if (!positive(seconds)) return undefined;
  if (seconds >= 0.3 && Math.abs(1 / seconds - Math.round(1 / seconds)) > 0.02) {
    return `${trim(seconds)} s`;
  }
  return seconds >= 1 ? `${trim(seconds)} s` : `1/${Math.round(1 / seconds)} s`;
}

export const LABELS = Object.freeze([
  'camera',
  'lens',
  'focalLength',
  'aperture',
  'shutter',
  'iso',
]);

/** The tags as words for a page. What the photo's note says wins. */
export function exposureOf(tags, note = {}) {
  const read = {
    camera: camera(tags.Make, tags.Model),
    lens: clean(tags.LensModel),
    focalLength: positive(tags.FocalLength) ? `${trim(tags.FocalLength)} mm` : undefined,
    aperture: positive(tags.FNumber) ? `f/${trim(tags.FNumber)}` : undefined,
    shutter: shutter(tags.ExposureTime),
    iso: positive(tags.ISO) ? `ISO ${Math.round(tags.ISO)}` : undefined,
  };
  const out = {};
  for (const key of LABELS) {
    const value = note[key] ?? read[key];
    if (value !== undefined) out[key] = value;
  }
  return out;
}
