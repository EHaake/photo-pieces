// Draws the test content's photos: flat colour fields with a horizon, never
// real photographs. The details written into them are invented, and the
// location in the gps files is sharp's own example, not anywhere the
// photographer has been. Run it again to redraw them all.
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const details = (time, offset, shutter, iso, focal) => ({
  IFD0: { Make: 'Fixture', Model: 'Fixture FX-1' },
  IFD2: {
    DateTimeOriginal: time,
    ...(offset ? { OffsetTimeOriginal: offset } : {}),
    ExposureTime: shutter,
    FNumber: '8/1',
    ISOSpeedRatings: iso,
    FocalLength: `${focal}/1`,
    LensModel: 'Fixture 24-85mm f/1.8',
  },
});
const GPS = {
  IFD3: {
    GPSVersionID: '2 3 0 0',
    GPSLatitudeRef: 'N',
    GPSLatitude: '51/1 30/1 3230/100',
    GPSLongitudeRef: 'W',
    GPSLongitude: '0/1 7/1 4366/100',
  },
};

const FOG = 'content/journal/fog-lifting';
const ALONE = 'content/photographs';
// [file, width, height, sky, ground, details]
const PHOTOS = [
  // A camera left on New York time, at a place on Pacific time.
  [
    `${FOG}/ridge.jpg`,
    1800,
    1200,
    '#9fabb8',
    '#5f7285',
    ['2026:08:28 09:41:12', '-04:00', '1/250', '100', 35],
  ],
  [
    `${FOG}/_ridge.jpg`,
    1800,
    1200,
    '#b8b5ae',
    '#98958e',
    ['2026:08:28 09:41:12', '-04:00', '1/250', '100', 35],
  ],
  [
    `${FOG}/trail.jpg`,
    1200,
    1800,
    '#a3a98f',
    '#5d6650',
    ['2026:08:28 10:05:31', '-04:00', '1/60', '200', 24],
  ],
  [
    'content/journal/not-ready/secret.jpg',
    1500,
    1000,
    '#b39c94',
    '#70504a',
    ['2026:09:02 18:20:00', '-07:00', '1/30', '400', 50],
  ],
  // No time zone in the file.
  [
    `${ALONE}/dock.jpg`,
    2000,
    1000,
    '#c2ab8d',
    '#6d5a40',
    ['2018:05:01 07:30:00', null, '8/1', '100', 20],
  ],
  [
    `${ALONE}/unfinished.jpg`,
    1400,
    1400,
    '#aab5a4',
    '#566652',
    ['2026:01:10 12:00:00', '-08:00', '1/500', '100', 85],
  ],
  [
    'fixtures/gps.jpg',
    600,
    400,
    '#c2ab8d',
    '#a58c6c',
    ['2026:08:28 06:41:12', '-07:00', '1/250', '100', 35],
    GPS,
  ],
  ['fixtures/gps.webp', 600, 400, '#c2ab8d', '#a58c6c', null, GPS],
  ['fixtures/plain.jpg', 600, 400, '#aab5a4', '#8b9887', null],
];

for (const [file, width, height, sky, ground, facts, gps] of PHOTOS) {
  const path = fileURLToPath(new URL(`../tests/${file}`, import.meta.url));
  await mkdir(dirname(path), { recursive: true });
  const horizon = Math.round(height * 0.6);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${sky}"/><rect y="${horizon}" width="100%" height="100%" fill="${ground}"/><circle cx="${width * 0.7}" cy="${horizon * 0.6}" r="${height * 0.06}" fill="#f3e9d2"/></svg>`;
  const exif = { ...(facts ? details(...facts) : {}), ...gps };
  let image = sharp(Buffer.from(svg)).removeAlpha();
  if (Object.keys(exif).length > 0) image = image.withExif(exif);
  await (path.endsWith('.webp') ? image.webp() : image.jpeg({ quality: 80 })).toFile(path);
}
console.log(`Drew ${PHOTOS.length} test photos.`);
