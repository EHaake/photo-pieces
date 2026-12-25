import { describe, expect, it } from 'vitest';
import { movesOf, planOf, settled, stateOf } from '../tools/pp/plan.mjs';

const _ = undefined;
// Every way three facts can be equal, different or absent: A, B and C are
// three versions of one photo.
const TABLE = [
  // here, record, last
  [_, _, _, 'same'],
  [_, _, 'A', 'same'],
  ['A', 'A', _, 'same'],
  ['A', 'A', 'A', 'same'],
  ['A', 'A', 'B', 'same'],
  ['A', _, _, 'new'],
  ['A', _, 'A', 'gone-there'],
  ['A', _, 'B', 'conflict'],
  ['B', 'A', 'A', 'replaced'],
  ['A', 'B', 'A', 'stale'],
  ['A', 'B', _, 'conflict'],
  ['A', 'B', 'C', 'conflict'],
  [_, 'A', _, 'missing'],
  [_, 'A', 'A', 'removed'],
  [_, 'B', 'A', 'removed-changed'],
];

/** `B A A` and `A B B` are the same case; name versions as they appear. */
const shapeOf = (facts) => {
  const names = new Map();
  return facts
    .map((f) => {
      if (!f) return '-';
      if (!names.has(f)) names.set(f, names.size);
      return names.get(f);
    })
    .join(' ');
};

describe('what to do about a photo', () => {
  it.each(TABLE)('here %s, record %s, last %s: %s', (here, record, last, state) => {
    expect(stateOf(here, record, last)).toBe(state);
  });

  it('has a row for every combination there is', () => {
    const every = new Set();
    for (const h of [_, 'A', 'B', 'C']) {
      for (const r of [_, 'A', 'B', 'C']) {
        for (const l of [_, 'A', 'B', 'C']) every.add(shapeOf([h, r, l]));
      }
    }
    expect(new Set(TABLE.map((row) => shapeOf(row.slice(0, 3))))).toEqual(every);
  });

  it('remembers only what this Mac and the record agree on', () => {
    const here = { a: 'A', b: 'B2', c: 'C' };
    const record = { a: 'A', b: 'B1', d: 'D' };
    const last = { b: 'B1', gone: 'G' };
    expect(settled(here, record, last)).toEqual({ a: 'A', b: 'B1' });
  });

  it('sees a move as a move, each photo once', () => {
    const here = { new1: 'A', new2: 'A', other: 'B' };
    const record = { old1: 'A', old2: 'C' };
    expect(movesOf(planOf(here, record, record), here, record)).toEqual([
      { from: 'old1', to: 'new1' },
    ]);
  });
});
