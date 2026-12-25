import { describe, expect, it } from 'vitest';
import { captureTime, isZone, parseWrittenTime, readableTime } from '../src/library/time.mjs';

const LA = 'America/Los_Angeles';

describe('capture time', () => {
  it('runs on a machine far from every place tested here', () => {
    expect(new Date(2026, 5, 5).getTimezoneOffset()).toBe(-14 * 60);
  });

  it.each([
    ['camera on New York time', '2026:06:05 21:40:12', '-04:00', '2026-06-05T18:40'],
    ['camera left on winter time in summer', '2025:07:01 04:10:00', '-08:00', '2025-07-01T05:10'],
    ['camera already right', '2026:01:10 07:00:00', '-08:00', '2026-01-10T07:00'],
    ['conversion crosses midnight', '2026:06:06 02:00:00', '-04:00', '2026-06-05T23:00'],
    ['just before clocks go forward', '2026:03:08 09:59:00', '+00:00', '2026-03-08T01:59'],
    ['just after clocks go forward', '2026:03:08 10:00:00', '+00:00', '2026-03-08T03:00'],
    ['just after clocks go back', '2026:11:01 09:00:00', '+00:00', '2026-11-01T01:00'],
  ])('%s', (_, fileTime, offset, local) => {
    expect(captureTime({ fileTime, offset, zone: LA })).toEqual({ local, source: 'place' });
  });

  it("keeps the camera's time, and says what is missing, when it can't convert", () => {
    const fileTime = '2018:05:01 07:30:00';
    const local = '2018-05-01T07:30';
    expect(captureTime({ fileTime, zone: LA })).toEqual({
      local,
      source: 'camera',
      missing: ['zone'],
    });
    expect(captureTime({ fileTime, offset: '-08:00' }).missing).toEqual(['place']);
    expect(captureTime({ fileTime }).missing).toEqual(['zone', 'place']);
  });

  it("lets the photo's note win, with the date from the file if it gives only a time", () => {
    const base = { fileTime: '2026:06:05 21:40:12', offset: '-04:00', zone: LA };
    expect(captureTime({ ...base, note: '6:05' })).toEqual({
      local: '2026-06-05T06:05',
      source: 'note',
    });
    expect(captureTime({ note: '2013-04-02 19:15' })).toEqual({
      local: '2013-04-02T19:15',
      source: 'note',
    });
  });

  it('has nothing to say about a file with no time or a nonsense one', () => {
    expect(captureTime({ zone: LA })).toBeNull();
    expect(captureTime({ fileTime: '0000:00:00 00:00:00', offset: '-08:00', zone: LA })).toBeNull();
  });

  it('reads written times strictly', () => {
    expect(parseWrittenTime('25:00')).toBeNull();
    expect(parseWrittenTime('2026-02-30 10:00')).toBeNull();
    expect(parseWrittenTime('dawn')).toBeNull();
  });

  it('knows a zone from an abbreviation or a slip', () => {
    expect(isZone(LA)).toBe(true);
    expect(isZone('PST')).toBe(false);
    expect(isZone('America/Los_Angles')).toBe(false);
  });

  it('reads out loud', () => {
    expect(readableTime('2026-06-05T00:05')).toBe('June 5, 2026, 12:05 am');
    expect(readableTime('2026-12-31T18:40')).toBe('December 31, 2026, 6:40 pm');
  });
});
