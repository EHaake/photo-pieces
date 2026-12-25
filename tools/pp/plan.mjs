// What to do about one photo, from three facts: the version on this Mac,
// the version the text expects (the record), and the version both agreed
// on at this Mac's last sync. Nothing here touches a file.

/**
 * - `same`            nothing to do
 * - `new`             added here
 * - `replaced`        a new version here
 * - `removed`         taken away here
 * - `missing`         published from the other Mac, not here yet
 * - `stale`           replaced from the other Mac
 * - `gone-there`      taken away from the other Mac
 * - `removed-changed` taken away here, replaced from the other Mac
 * - `conflict`        changed on both
 */
export function stateOf(here, record, last) {
  if (here === record) return 'same';
  if (!record) {
    if (!last) return 'new';
    return last === here ? 'gone-there' : 'conflict';
  }
  if (!here) {
    if (!last) return 'missing';
    return last === record ? 'removed' : 'removed-changed';
  }
  if (last === record) return 'replaced';
  return last === here ? 'stale' : 'conflict';
}

/** Every photo, sorted into those states: `{ state: [path, …] }`. */
export function planOf(here, record, last) {
  const plan = Object.fromEntries(
    [
      'same',
      'new',
      'replaced',
      'removed',
      'missing',
      'stale',
      'gone-there',
      'removed-changed',
      'conflict',
    ].map((state) => [state, []]),
  );
  const paths = new Set([...Object.keys(here), ...Object.keys(record), ...Object.keys(last)]);
  for (const path of [...paths].sort())
    plan[stateOf(here[path], record[path], last[path])].push(path);
  return plan;
}

/** The last sync, brought up to date where this Mac and the record agree. */
export function settled(here, record, last) {
  const out = { ...last };
  for (const path of planOf(here, record, last).same) {
    if (record[path]) out[path] = record[path];
    else delete out[path];
  }
  return out;
}

/** A photo that left one place and turned up in another was only moved. */
export function movesOf({ removed, new: added }, here, record) {
  const moves = [];
  const free = new Set(added);
  for (const from of removed) {
    const to = [...free].find((path) => here[path] === record[from]);
    if (!to) continue;
    free.delete(to);
    moves.push({ from, to });
  }
  return moves;
}
