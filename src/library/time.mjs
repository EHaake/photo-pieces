// When a photo was taken, in the time of the place it was taken at. The
// camera may be set to another zone, so its clock is only believed together
// with the offset the file records. Everything here works on written
// digits, never on this machine's own zone.
const FILE_TIME = /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/;
const WRITTEN = /^(?:(\d{4})-(\d\d)-(\d\d)[ T])?(\d\d?):(\d\d)(?::\d\d)?$/;
const OFFSET = /^([+-])(\d\d):?(\d\d)$/;

export function isZone(name) {
  if (!/^(UTC|[A-Za-z_]+\/[A-Za-z0-9_+\-/]+)$/.test(name)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

function digits([y, mo, d, h, mi]) {
  const date = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi));
  const real =
    date.getUTCMonth() === +mo - 1 && date.getUTCDate() === +d && +h < 24 && +mi < 60 && +y > 1800;
  return real ? date : null;
}
const written = (date) => date.toISOString().slice(0, 16);

/** `06:40` or `2026-06-05 06:40`, as `{ date?, clock }`, or null. */
export function parseWrittenTime(text) {
  const m = WRITTEN.exec(String(text).trim());
  if (!m) return null;
  const clock = `${m[4].padStart(2, '0')}:${m[5]}`;
  if (!digits([m[1] ?? 2000, m[2] ?? 1, m[3] ?? 1, m[4], m[5]])) return null;
  return m[1] ? { date: `${m[1]}-${m[2]}-${m[3]}`, clock } : { clock };
}

export function parseOffset(text) {
  const m = OFFSET.exec(String(text ?? '').trim());
  return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : null;
}

/** An instant's wall clock in a zone, as `2026-06-05T06:40`. */
export function wallClock(instant, zone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/**
 * `{ local, source }`, with `missing` naming what kept the camera's time
 * from being converted. `source` is `note` (written by hand, so it wins),
 * `place` (converted), or `camera` (as the camera wrote it).
 */
export function captureTime({ fileTime, offset, zone, note }) {
  const m = FILE_TIME.exec(String(fileTime ?? ''));
  const camera = m && digits(m.slice(1, 6));
  const minutes = parseOffset(offset);

  let taken = null;
  if (camera && minutes !== null && zone) {
    const instant = new Date(camera.valueOf() - minutes * 60_000);
    taken = { local: wallClock(instant, zone), source: 'place' };
  } else if (camera) {
    const missing = [];
    if (minutes === null) missing.push('zone');
    if (!zone) missing.push('place');
    taken = { local: written(camera), source: 'camera', missing };
  }

  const own = note === undefined ? null : parseWrittenTime(note);
  if (own) {
    const date = own.date ?? taken?.local.slice(0, 10);
    if (date) return { local: `${date}T${own.clock}`, source: 'note' };
  }
  return taken;
}

const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  );

/** `2026-06-05T18:40` as "June 5, 2026, 6:40 pm". */
export function readableTime(local) {
  const [, y, mo, d, h, mi] = /^(\d+)-(\d+)-(\d+)T(\d+):(\d+)$/.exec(local);
  return `${MONTHS[mo - 1]} ${+d}, ${y}, ${+h % 12 || 12}:${mi} ${+h < 12 ? 'am' : 'pm'}`;
}
