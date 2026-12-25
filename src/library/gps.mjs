// Whether a photo file says where it was taken, and how to make it stop.
// This only ever answers yes or no. It never decodes or reports a location.
import exifr from 'exifr';
import sharp from 'sharp';
import { extensionOf } from './names.mjs';

const isJpeg = (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8;
const isTiff = (buffer) => ['II*\0', 'MM\0*'].includes(buffer.toString('latin1', 0, 4));

const GPS_POINTER = 0x8825;
const GPS_VERSION = 0;
const TYPE_BYTES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
const XMP_GPS =
  /GPS(?:Dest)?(?:Latitude|Longitude|Position|Altitude|DateStamp|TimeStamp|AreaInformation|ImgDirection|Bearing|Distance|MapDatum)/i;
// The same thing without the "GPS", as drones and older tools write it.
const NAMED = String.raw`[\w-]+:(?:GPS\w+|\w*(?:latitude|longitude)\w*|lat|long|lon)`;
const COORDINATE = new RegExp(
  String.raw`[\w-]+:(?:\w*(?:latitude|longitude)\w*|lat|long|lon)\s*(?:=\s*["']|>)`,
  'i',
);
// Old tools tuck a whole camera-data block into a PNG as text. It isn't
// worth decoding: a file that has one is treated as carrying a location.
const PNG_PROFILE = /Raw profile type (?:exif|APP1|xmp)/i;
const inText = (text) => XMP_GPS.test(text) || COORDINATE.test(text);

/** Where each camera-data block starts: a TIFF is one, a JPEG holds some. */
function* blockStarts(buffer) {
  if (isTiff(buffer)) yield 0;
  const mark = Buffer.from('Exif\0\0', 'latin1');
  for (let at = buffer.indexOf(mark); at !== -1; at = buffer.indexOf(mark, at + 1)) {
    yield at + mark.length;
  }
}

/** Every camera-data block, embedded previews included. */
function* tiffBlocks(buffer) {
  for (const start of blockStarts(buffer)) {
    const order = buffer.toString('latin1', start, start + 2);
    if (order !== 'II' && order !== 'MM') continue;
    const little = order === 'II';
    const inside = (offset, length) => start + offset + length <= buffer.length;
    yield {
      start,
      inside,
      u16: (o) => (little ? buffer.readUInt16LE(start + o) : buffer.readUInt16BE(start + o)),
      u32: (o) => (little ? buffer.readUInt32LE(start + o) : buffer.readUInt32BE(start + o)),
    };
  }
}

function* gpsTables(buffer) {
  for (const t of tiffBlocks(buffer)) {
    if (!t.inside(4, 4)) continue;
    const first = t.u32(4);
    if (!t.inside(first, 2)) continue;
    for (let i = 0; i < t.u16(first); i += 1) {
      const entry = first + 2 + i * 12;
      if (!t.inside(entry, 12)) break;
      if (t.u16(entry) !== GPS_POINTER) continue;
      const table = t.u32(entry + 8);
      if (t.inside(table, 2)) yield { t, table, count: t.u16(table) };
    }
  }
}

export async function hasLocation(buffer) {
  if (isJpeg(buffer) || isTiff(buffer)) {
    for (const { t, table, count } of gpsTables(buffer)) {
      for (let i = 0; i < count; i += 1) {
        const entry = table + 2 + i * 12;
        if (!t.inside(entry, 12)) break;
        // Some cameras write the version of the location block and no more.
        if (t.u16(entry) !== GPS_VERSION) return true;
      }
    }
    return inText(buffer.toString('latin1'));
  }
  const meta = await sharp(buffer).metadata();
  if (meta.exif) {
    const at = meta.exif.indexOf('Exif\0\0') === 0 ? 6 : 0;
    const tags = await exifr
      .parse(meta.exif.subarray(at), { tiff: true, ifd0: true, exif: true, gps: true })
      .catch(() => null);
    const found = Object.keys(tags ?? {}).some(
      (key) => /^(GPS|latitude$|longitude$)/.test(key) && key !== 'GPSVersionID',
    );
    if (found) return true;
  }
  if (meta.format === 'png' && PNG_PROFILE.test(buffer.toString('latin1'))) return true;
  return Boolean(meta.xmp && inText(meta.xmp.toString('utf8')));
}

/**
 * A copy of a JPEG with its location blanked where it stands. Nothing
 * moves and the picture isn't compressed again. Throws for any other
 * format, and if a location is somehow still there afterwards.
 */
export async function withoutLocation(buffer, file = 'photo.jpg') {
  if (!isJpeg(buffer)) {
    throw new Error(
      `a ${extensionOf(file) || 'file'} can't be cleaned in place. Export it again with "Remove Location Info" ticked`,
    );
  }
  let out = Buffer.from(buffer);
  for (const { t, table, count } of [...gpsTables(out)]) {
    for (let i = 0; i < count; i += 1) {
      const entry = table + 2 + i * 12;
      if (!t.inside(entry, 12)) break;
      const bytes = (TYPE_BYTES[t.u16(entry + 2)] ?? 1) * t.u32(entry + 4);
      if (bytes > 4) {
        const value = t.u32(entry + 8);
        if (t.inside(value, bytes)) out.fill(0, t.start + value, t.start + value + bytes);
      }
      out.fill(0, t.start + entry, t.start + entry + 12);
    }
    out.fill(0, t.start + table, t.start + table + 2);
  }
  const blank = (match) => ' '.repeat(match.length);
  out = Buffer.from(
    out
      .toString('latin1')
      .replace(new RegExp(`<(${NAMED})(?:\\s[^<>]*)?>[\\s\\S]{0,4000}?</\\1>`, 'gi'), blank)
      .replace(new RegExp(`<${NAMED}(?:\\s[^<>]*)?/>`, 'gi'), blank)
      .replace(new RegExp(`${NAMED}\\s*=\\s*(?:"[^"]*"|'[^']*')`, 'gi'), blank),
    'latin1',
  );
  if (out.length !== buffer.length || (await hasLocation(out))) {
    throw new Error('its location could not be removed. Export it again without location');
  }
  return out;
}
