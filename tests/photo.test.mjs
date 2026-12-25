import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import exifr from 'exifr';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { mainColours } from '../src/library/colours.mjs';
import { exposureOf, readTags, TAGS } from '../src/library/exif.mjs';
import { hasLocation, withoutLocation } from '../src/library/gps.mjs';
import { fixture, tempDir } from './helpers.mjs';

const gps = () => readFileSync(fixture('gps.jpg'));

describe('the reader', () => {
  it('never returns a location, from a file that has one', async () => {
    const all = await exifr.parse(fixture('gps.jpg'));
    expect(all.latitude).toBeCloseTo(51.5, 0);
    const tags = await readTags(fixture('gps.jpg'));
    expect(Object.keys(tags).sort()).toEqual([...TAGS].sort());
  });

  it('gives the time as written, not as a date', async () => {
    const tags = await readTags(fixture('gps.jpg'));
    expect(tags.DateTimeOriginal).toBe('2026:08:28 06:41:12');
    expect(tags.OffsetTimeOriginal).toBe('-07:00');
  });

  it.each(['webp', 'avif', 'png'])('reads a %s as well as a JPEG', async (kind) => {
    const dir = tempDir();
    await sharp(fixture('gps.jpg')).keepExif().toFormat(kind).toFile(`${dir}/a.${kind}`);
    const tags = await readTags(`${dir}/a.${kind}`);
    expect(tags).toMatchObject({ Model: 'Fixture FX-1', OffsetTimeOriginal: '-07:00' });
    expect(Object.keys(tags).sort()).toEqual([...TAGS].sort());
  });

  it('reads a file with no details as empty, and fails on a missing one', async () => {
    expect(await readTags(fixture('plain.jpg'))).toEqual({});
    await expect(readTags(fixture('nope.jpg'))).rejects.toThrow(/could not read/);
  });

  it('words the exposure, and lets the note win', () => {
    const s = (ExposureTime) => exposureOf({ ExposureTime }).shutter;
    expect([0.002, 1 / 60, 1 / 3, 0.5, 0.4, 1, 2.5, 30].map(s)).toEqual([
      '1/500 s',
      '1/60 s',
      '1/3 s',
      '1/2 s',
      '0.4 s',
      '1 s',
      '2.5 s',
      '30 s',
    ]);
    expect(exposureOf({ Make: 'Canon', Model: 'Canon EOS R5' }).camera).toBe('Canon EOS R5');
    expect(exposureOf({ Make: 'FUJIFILM', Model: 'X-T5' }).camera).toBe('FUJIFILM X-T5');
    expect(exposureOf({ FNumber: 8, ISO: 100 }, { aperture: 'f/11' })).toEqual({
      aperture: 'f/11',
      iso: 'ISO 100',
    });
  });
});

describe('a location in a file', () => {
  it('is noticed in a JPEG and a WebP, and not where there is none', async () => {
    expect(await hasLocation(gps())).toBe(true);
    expect(await hasLocation(readFileSync(fixture('gps.webp')))).toBe(true);
    expect(await hasLocation(readFileSync(fixture('plain.jpg')))).toBe(false);
  });

  it('is noticed in a TIFF, and in a PNG that hides its details as text', async () => {
    // A JPEG's camera data is a small TIFF, so it stands in for one here.
    const tiff = (await sharp(fixture('gps.jpg')).metadata()).exif.subarray(6);
    expect(tiff.toString('latin1', 0, 2)).toMatch(/II|MM/);
    expect(await hasLocation(tiff)).toBe(true);
    expect(await hasLocation(await sharp(fixture('plain.jpg')).tiff().toBuffer())).toBe(false);
    const png = await sharp(fixture('plain.jpg')).png().toBuffer();
    expect(await hasLocation(png)).toBe(false);
    const text = Buffer.from('tEXtRaw profile type exif\0\nexif\n 4\n00000000\n', 'latin1');
    const chunk = Buffer.concat([Buffer.alloc(4), text, Buffer.alloc(4)]);
    chunk.writeUInt32BE(text.length - 4);
    chunk.writeUInt32BE(crc32(text), chunk.length - 4);
    const old = Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
    expect(await hasLocation(old)).toBe(true);
  });

  it.each([
    'geo:lat="51.5" geo:long="-0.1"',
    'drone-dji:Latitude="51.5"',
    'drone-dji:GpsLatitude="51.5"',
  ])('is noticed and removed when written as %s', async (field) => {
    const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:geo="http://www.w3.org/2003/01/geo/wgs84_pos#" xmlns:drone-dji="http://www.dji.com/drone-dji/1.0/" ${field}/></rdf:RDF></x:xmpmeta>`;
    const file = await sharp(fixture('plain.jpg')).withXmp(xmp).jpeg().toBuffer();
    expect(await hasLocation(file)).toBe(true);
    const after = await withoutLocation(file);
    expect(after.toString('latin1')).not.toContain('51.5');
  });

  it('is removed without touching the picture or the other details', async () => {
    const before = gps();
    const after = await withoutLocation(before);
    expect(after.length).toBe(before.length);
    expect(await hasLocation(after)).toBe(false);
    const all = await exifr.parse(after, { gps: true });
    expect(Object.keys(all).filter((k) => /gps|latitude|longitude/i.test(k))).toEqual([]);
    expect(all.Model).toBe('Fixture FX-1');
    const pixels = (b) => sharp(b).raw().toBuffer();
    expect((await pixels(after)).equals(await pixels(before))).toBe(true);
  });

  it('is found and removed from the XMP text too', async () => {
    const xmp =
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="51,30.5N"><exif:GPSLongitude>0,7.7W</exif:GPSLongitude></rdf:Description></rdf:RDF></x:xmpmeta>';
    const file = await sharp(fixture('plain.jpg')).withXmp(xmp).jpeg().toBuffer();
    expect(await hasLocation(file)).toBe(true);
    const after = await withoutLocation(file);
    expect(after.toString('latin1')).not.toMatch(/51,30|0,7\.7/);
    expect(await hasLocation(after)).toBe(false);
  });

  it('is found in a second picture tucked inside the file', async () => {
    const both = Buffer.concat([readFileSync(fixture('plain.jpg')), gps()]);
    expect(await hasLocation(both)).toBe(true);
    expect(await hasLocation(await withoutLocation(both))).toBe(false);
  });

  it('asks for a new export of a format it cannot clean', async () => {
    await expect(withoutLocation(readFileSync(fixture('gps.webp')), 'a.webp')).rejects.toThrow(
      /Export it again/,
    );
  });
});

describe('main colours', () => {
  it('are the ones in the picture, the largest first, the same every time', async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="200" height="100" fill="#204060"/><rect x="200" width="100" height="100" fill="#e0a030"/></svg>`;
    const file = await sharp(Buffer.from(svg)).png().toBuffer();
    const colours = await mainColours(file);
    expect(colours[0].hex).toMatch(/^#(1f|20|21)(3f|40|41)(5f|60|61)$/);
    expect(colours[0].share).toBeGreaterThan(0.6);
    expect(colours[1].hex).toMatch(/^#(df|e0|e1)(9f|a0|a1)(2f|30|31)$/);
    expect(await mainColours(file)).toEqual(colours);
  });
});
