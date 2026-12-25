#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { openStorage } from '../../src/library/storage.mjs';
import { readSettings } from '../../src/library/where.mjs';
import { setup } from './setup.mjs';
import { check, fetch, publish } from './sync.mjs';
import { Stop, openVault } from './vault.mjs';

const HELP = `pp setup     tell this Mac where the content and the photo storage are
pp check     say what is wrong with the content, if anything
pp publish   check, then publish the words and photos
pp fetch     bring this Mac up to date
             --put-back also restores photos removed or replaced here

After text was changed on both Macs, --keep-mine keeps this Mac's version.`;

let waiting = [];
const typed = [];
let ended = false;
let input;
let muted = false;
/** One line from the keyboard; '' once there is no more to come. */
function line(question, hidden = false) {
  if (!input) {
    const output = new Writable({
      write(chunk, _encoding, done) {
        if (!muted) process.stdout.write(chunk);
        done();
      },
    });
    input = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
    input.on('line', (text) => (waiting.length > 0 ? waiting.shift()(text) : typed.push(text)));
    input.on('close', () => {
      for (const answer of waiting) answer('');
      waiting = [];
      ended = true;
    });
  }
  process.stdout.write(question);
  muted = hidden;
  return new Promise((resolve) => {
    const answer = (text) => {
      if (hidden) process.stdout.write('\n');
      muted = false;
      resolve(text);
    };
    if (typed.length > 0 || ended) answer(typed.shift() ?? '');
    else waiting.push(answer);
  });
}
const talk = {
  say: (text) => console.log(text),
  line,
  ask: async (question) => /^y(es)?$/i.test((await line(`${question} [y/N] `)).trim()),
};

const [word, ...flags] = process.argv.slice(2);
const KNOWN = {
  setup: [],
  check: [],
  publish: ['--keep-mine'],
  fetch: ['--put-back', '--keep-mine'],
};

try {
  if (!Object.hasOwn(KNOWN, word ?? '')) {
    console.log(HELP);
    process.exitCode = word && !/^(-h|--help|help)$/.test(word) ? 1 : 0;
  } else if (flags.some((flag) => !KNOWN[word].includes(flag))) {
    throw new Stop(`"pp ${word}" doesn't know ${flags.join(' ')}.\n\n${HELP}`);
  } else if (word === 'setup') {
    await setup(talk);
  } else {
    const settings = readSettings();
    if (!settings) throw new Stop('This Mac isn\'t set up yet. Run "pp setup" first.');
    const vault = openVault(settings.content);
    const options = {
      site: settings.site,
      putBack: flags.includes('--put-back'),
      keepMine: flags.includes('--keep-mine'),
    };
    if (word === 'check') await check(vault, talk);
    if (word === 'fetch') await fetch(vault, openStorage(settings.storage), talk, options);
    if (word === 'publish') await publish(vault, openStorage(settings.storage), talk, options);
  }
} catch (error) {
  console.error(`\n${error.message}`);
  if (process.env.PP_DEBUG) console.error(error);
  process.exitCode = 1;
} finally {
  input?.close();
}
