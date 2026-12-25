// `pp setup`: asks where the content is and how to reach the photo
// storage, checks both, and remembers them for this Mac only.
import { execFileSync } from 'node:child_process';
import { chmod, mkdir, readdir, realpath, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { openStorage } from '../../src/library/storage.mjs';
import { readSettings, settingsDir } from '../../src/library/where.mjs';
import { Stop, openVault } from './vault.mjs';

/** A folder as someone types it, or drags it into Terminal. */
export const folderFrom = (typed) =>
  resolve(
    typed
      .trim()
      .replace(/^(['"])(.*)\1$/, '$2')
      .replace(/\\(.)/g, '$1')
      .replace(/^~(?=\/|$)/, homedir()),
  );

export async function setup(talk) {
  const old = readSettings() ?? {};
  const answer = async (question, before, hidden = false) => {
    const shown = before ? ` [${hidden ? 'keep the one saved' : before}]` : '';
    const said = (await talk.line(`${question}${shown}: `, hidden)).trim();
    if (!said && !before)
      throw new Stop('That one is needed. Run "pp setup" again when you have it.');
    return said || before;
  };

  const folder = folderFrom(await answer('The content folder', old.content));
  await mkdir(folder, { recursive: true });
  const empty = (await readdir(folder)).filter((f) => f !== '.DS_Store').length === 0;
  if (empty) {
    const from = await answer('It is empty. The address of the content repository on GitHub');
    try {
      execFileSync('git', ['clone', '-q', '--', from, folder], { stdio: 'inherit' });
    } catch {
      throw new Stop("The content repository couldn't be copied here. See the message above.");
    }
  }
  const content = await realpath(folder);
  const vault = openVault(content);
  await vault.ready();
  await vault.guard();
  // A fresh copy has no photos yet, which must not look like removing them.
  if (empty) await vault.remember({});

  const storage = {
    ...old.storage,
    account: await answer('Cloudflare account ID', old.storage?.account),
    bucket: await answer('Name of the photo storage (bucket)', old.storage?.bucket),
    keyId: await answer('Access key ID', old.storage?.keyId),
    secret: await answer('Secret access key', old.storage?.secret, true),
  };
  const site = await answer("The test site's address", old.site ?? 'none yet');
  talk.say('Checking the photo storage…');
  await openStorage(storage).test();

  await mkdir(settingsDir(), { recursive: true, mode: 0o700 });
  const file = join(settingsDir(), 'settings.json');
  const temp = `${file}.${process.pid}`;
  await writeFile(
    temp,
    `${JSON.stringify({ content, storage, ...(site === 'none yet' ? {} : { site }) }, null, 2)}\n`,
    { mode: 0o600 },
  );
  await chmod(temp, 0o600);
  await rename(temp, file);
  talk.say('This Mac is set up. "pp fetch" brings the photos here.');
}
