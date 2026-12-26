// photos.lock.json: which version of each photo the text expects. A photo
// is known by its fingerprint, and stored under it, so a stored photo is
// never written over.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extensionOf, isPhotoFile } from './names.mjs';

export const RECORD = 'photos.lock.json';

export const fingerprint = (buffer) => createHash('sha256').update(buffer).digest('hex');
export const storageKey = (path, print) => `photos/${print}.${extensionOf(path)}`;

/** Only a path like this is ever read from, or written into, the content. */
export const isPhotoPath = (path) =>
  /^(?:journal\/[^/\\]+|photographs)\/[^/\\]+$/.test(path) &&
  !path.split('/').some((part) => part.startsWith('.')) &&
  isPhotoFile(path);

export function parseRecord(text) {
  let photos;
  try {
    ({ photos } = JSON.parse(text));
  } catch {
    throw new Error(`${RECORD} is damaged and can't be read.`);
  }
  for (const [path, print] of Object.entries(photos ?? {})) {
    if (!isPhotoPath(path) || !/^[0-9a-f]{64}$/.test(print)) {
      throw new Error(`${RECORD} is damaged at "${path}".`);
    }
  }
  return photos ?? {};
}

export const readRecord = (content) =>
  existsSync(join(content, RECORD)) ? parseRecord(readFileSync(join(content, RECORD), 'utf8')) : {};

export const recordText = (photos) =>
  `${JSON.stringify({ photos: Object.fromEntries(Object.entries(photos).sort(([a], [b]) => (a < b ? -1 : 1))) }, null, 2)}\n`;
