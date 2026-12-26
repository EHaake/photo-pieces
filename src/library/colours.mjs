// A photo's five main colours and how much of it each covers. Grouped in
// OKLab, where distance is close to what the eye sees. The starting points
// are chosen by a fixed rule, so the same photo always gives the same answer.
import sharp from 'sharp';

const COUNT = 5;
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gamma = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function toLab(r, g, b) {
  const [R, G, B] = [r, g, b].map((v) => linear(v / 255));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function toHex([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const byte = (v) => Math.round(Math.min(1, Math.max(0, gamma(Math.max(0, v)))) * 255);
  return `#${rgb.map((v) => byte(v).toString(16).padStart(2, '0')).join('')}`;
}

const apart = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
const mean = (points) =>
  [0, 1, 2].map((i) => points.reduce((sum, p) => sum + p[i], 0) / points.length);

export async function mainColours(file) {
  const { data, info } = await sharp(file)
    .rotate()
    .resize(64, 64, { fit: 'inside' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const points = [];
  for (let i = 0; i < data.length; i += info.channels) {
    const at = (n) => data[i + (info.channels >= 3 ? n : 0)];
    points.push(toLab(at(0), at(1), at(2)));
  }

  // Start from the average, then add whichever point is worst served.
  let centres = [mean(points)];
  while (centres.length < COUNT) {
    let far = null;
    let distance = 1e-4;
    for (const p of points) {
      const d = Math.min(...centres.map((c) => apart(p, c)));
      if (d > distance) [far, distance] = [p, d];
    }
    if (!far) break;
    centres.push(far);
  }
  let groups = [];
  for (let round = 0; round < 12; round += 1) {
    groups = centres.map(() => []);
    for (const p of points) {
      let best = 0;
      for (let c = 1; c < centres.length; c += 1) {
        if (apart(p, centres[c]) < apart(p, centres[best])) best = c;
      }
      groups[best].push(p);
    }
    groups = groups.filter((g) => g.length > 0);
    centres = groups.map(mean);
  }
  return groups
    .map((g, i) => ({ hex: toHex(centres[i]), share: g.length / points.length }))
    .sort((a, b) => b.share - a.share)
    .map(({ hex, share }) => ({ hex, share: Math.round(share * 100) / 100 }));
}
