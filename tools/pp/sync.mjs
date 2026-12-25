// `pp check`, `pp fetch` and `pp publish`.
//
// `talk` is how they speak: say(text), and ask(question), which is true
// only for a clear yes.
import { eachOf } from '../../src/library/each.mjs';
import { hasLocation, withoutLocation } from '../../src/library/gps.mjs';
import { readLibrary } from '../../src/library/library.mjs';
import { recordText } from '../../src/library/record.mjs';
import { movesOf, planOf, settled } from './plan.mjs';
import { Stop } from './vault.mjs';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listed = (title, items) => [title, ...items.map((item) => `  ${item}`)].join('\n');

async function checkLibrary(vault, talk) {
  const { problems, notes, photos } = await readLibrary(vault.content);
  if (notes.length > 0) talk.say(listed('Worth knowing (nothing stops for these):', notes));
  if (problems.length > 0) {
    throw new Stop(listed('This needs fixing first. Nothing was published:', problems));
  }
  return photos.length;
}

async function withLocation(vault, paths) {
  const flags = await eachOf(paths, 4, async (path) => hasLocation(await vault.read(path)));
  return paths.filter((_, i) => flags[i]);
}

export async function check(vault, talk) {
  await vault.ready();
  const total = await checkLibrary(vault, talk);
  const found = await withLocation(vault, Object.keys(await vault.photos()));
  if (found.length > 0) {
    throw new Stop(
      listed('These photos carry a location. "pp publish" will offer to remove it:', found),
    );
  }
  talk.say(`Everything is in order: ${count(total, 'photo')}.`);
}

const situation = async (vault) => {
  const here = await vault.photos();
  const record = await vault.publishedRecord();
  const last = await vault.lastSync();
  return { here, record, last, plan: planOf(here, record, last) };
};

/** Brings this Mac's photos up to date with the record. */
async function bringPhotos(vault, storage, talk, { putBack = false, wanted = () => false } = {}) {
  const { here, record, last, plan } = await situation(vault);
  if (plan.conflict.length > 0) {
    throw new Stop(
      [
        listed('These photos were changed on both Macs, so nothing was done:', plan.conflict),
        "Move this Mac's version somewhere outside the content folder and run it again. That",
        'brings the published one here. To publish yours instead, put it back after that.',
      ].join('\n'),
    );
  }
  const leaving = plan['gone-there'];
  const coming = [
    ...plan.missing,
    ...plan.stale,
    ...plan['removed-changed'].filter((p) => !wanted(p)),
  ];
  if (putBack) coming.push(...plan.replaced, ...plan.removed);

  // On a Mac, IMG.jpg and img.jpg are one file, so one would replace the other.
  const staying = Object.keys(here).filter((path) => !leaving.includes(path));
  const twins = coming.flatMap((path) =>
    staying
      .filter((other) => other !== path && other.toLowerCase() === path.toLowerCase())
      .map((other) => `${other} here, ${path} on the other Mac`),
  );
  if (twins.length > 0) {
    throw new Stop(
      listed(
        'Two different photos have the same name but for capitals. Rename yours first:',
        twins,
      ),
    );
  }

  // Room first, then arrivals: on a Mac, Ridge.jpg and ridge.jpg are one file.
  for (const path of leaving) await vault.setAside(path);
  let done = 0;
  const replaced = [];
  await eachOf(coming, 4, async (path) => {
    const body = await storage.get(path, record[path]);
    if (await vault.place(path, body)) replaced.push(path);
    done += 1;
    if (done % 10 === 0) talk.say(`  ${done} of ${coming.length} photos fetched`);
  });
  if (coming.length > 0) talk.say(listed(`Fetched ${count(coming.length, 'photo')}:`, coming));
  if (leaving.length > 0) {
    talk.say(listed('Removed on the other Mac, so set aside here:', leaving));
  }
  if (replaced.length > 0) {
    talk.say(listed('These took the place of a different version here:', replaced.sort()));
  }
  if (leaving.length + replaced.length > 0) {
    talk.say(`The versions this Mac had are kept in ${vault.asideFolder}`);
  }
  const now = await vault.photos();
  return { now, record, last };
}

export async function fetch(vault, storage, talk, { putBack = false, keepMine = false } = {}) {
  await vault.ready();
  await vault.commit('Text');
  await vault.bringIn({ keepMine });
  const { now, record, last } = await bringPhotos(vault, storage, talk, { putBack });
  await vault.remember(settled(now, record, last));
  const plan = planOf(now, record, last);
  const waiting = plan.new.length + plan.replaced.length + plan.removed.length;
  talk.say('This Mac is up to date.');
  if (waiting > 0) {
    talk.say(`${count(waiting, 'photo change')} made here not published yet.`);
  }
}

export async function publish(vault, storage, talk, { site, keepMine = false } = {}) {
  await vault.ready();
  await vault.commit('Text');
  await vault.bringIn({ keepMine });

  // Taken away here while the other Mac replaced it: only he knows.
  const first = await situation(vault);
  const wanted = new Set();
  if (first.plan.conflict.length === 0) {
    for (const path of first.plan['removed-changed']) {
      const yes = await talk.ask(
        `You removed ${path} here, but the other Mac has since published a new version. Remove it from the site?`,
      );
      if (yes) wanted.add(path);
    }
  }
  const brought = await bringPhotos(vault, storage, talk, { wanted: (path) => wanted.has(path) });
  await vault.remember(settled(brought.now, brought.record, brought.last));

  // What is checked is what is sent: anything typed after this waits.
  await vault.commit('Text');
  await checkLibrary(vault, talk);

  let { here, record, plan } = await situation(vault);
  const located = await withLocation(vault, [...plan.new, ...plan.replaced]);
  if (located.length > 0) {
    talk.say(listed('These photos carry a location:', located));
    const yes = await talk.ask(
      'Remove the location from them? The picture itself is untouched, and the original is kept.',
    );
    if (!yes) throw new Stop('Nothing was published.');
    const refused = [];
    for (const path of located) {
      try {
        const clean = await withoutLocation(await vault.read(path), path);
        await vault.place(path, clean);
      } catch (error) {
        refused.push(`${path}: ${error.message}`);
      }
    }
    if (refused.length > 0) {
      throw new Stop(listed("These couldn't be cleaned. Nothing was published:", refused));
    }
    talk.say(`Removed. The originals are in ${vault.asideFolder}`);
    ({ here, record, plan } = await situation(vault));
  }

  const removed = [...plan.removed, ...plan['removed-changed']];
  const moves = movesOf({ removed, new: plan.new }, here, record);
  const movedFrom = new Set(moves.map((m) => m.from));
  const movedTo = new Set(moves.map((m) => m.to));
  const changes = [
    ['New photos:', plan.new.filter((p) => !movedTo.has(p))],
    ['Replaced photos:', plan.replaced],
    ['Removed photos:', removed.filter((p) => !movedFrom.has(p))],
    ['Moved photos:', moves.map((m) => `${m.from} to ${m.to}`)],
    ['Changed text:', await vault.changedText()],
  ].filter(([, items]) => items.length > 0);

  const photosChange = plan.new.length + plan.replaced.length + removed.length > 0;
  if (changes.length === 0 && !photosChange && (await vault.isPublished())) {
    talk.say('Nothing has changed since the last publish.');
    return;
  }
  for (const [title, items] of changes) talk.say(listed(title, items));

  const taken = removed.filter((p) => !movedFrom.has(p) && !wanted.has(p));
  if (plan.replaced.length + taken.length > 0) {
    const parts = [
      plan.replaced.length > 0 && `replace ${count(plan.replaced.length, 'photo')}`,
      taken.length > 0 && `remove ${count(taken.length, 'photo')}`,
    ].filter(Boolean);
    if (!(await talk.ask(`This will ${parts.join(' and ')} on the site. Go ahead?`))) {
      throw new Stop(
        'Nothing was published. "pp fetch --put-back" brings the published photos back to this Mac.',
      );
    }
  }

  const sending = [...plan.new, ...plan.replaced];
  let sent = 0;
  await eachOf(sending, 4, async (path) => {
    const body = await vault.read(path);
    await storage.add(path, body, here[path]);
    sent += 1;
    if (sent % 10 === 0) talk.say(`  ${sent} of ${sending.length} photos stored`);
  });

  await vault.writeRecord(recordText(here));
  await vault.commitRecord();
  await vault.push();
  await vault.remember(here);
  talk.say(`Published. The site updates in a few minutes${site ? `: ${site}` : ''}`);
}
