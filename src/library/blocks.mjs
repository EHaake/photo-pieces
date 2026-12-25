// The Markdown step. A photo written the ordinary way, ![words](./a.jpg),
// becomes a link to that photo's own page. Blocks (`::name`) are a closed
// set, and at spec 020 the set is empty, so any block stops the build.
import { relative, resolve, dirname, sep } from 'node:path';
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { visit, SKIP } from 'unist-util-visit';
import { baseOf, isPhotoFile, isPrivateName, photoId, photoUrl } from './names.mjs';

export const BLOCKS = Object.freeze([]);

const real = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
};

/** Where a written photo path leads: `{ id, path }`, or `{ problem }`. */
export function resolvePhoto(src, file, contentDir) {
  let decoded = src;
  try {
    decoded = decodeURIComponent(src);
  } catch {
    /* a stray % is part of the name */
  }
  if (/^[a-z][a-z0-9+.-]*:|^\//i.test(decoded)) {
    return { problem: `"${src}" is outside the vault. Photos sit beside the entry, as ./name.jpg` };
  }
  const target = resolve(dirname(file), decoded);
  const parts = relative(contentDir, target).split(sep);
  const name = parts.at(-1);
  if (!isPhotoFile(name)) return { problem: `"${src}" is not a photo the site can use` };
  let entry = null;
  if (parts.length === 3 && parts[0] === 'journal') entry = parts[1];
  else if (!(parts.length === 2 && parts[0] === 'photographs')) {
    return { problem: `"${src}" is not beside an entry or in photographs/` };
  }
  if (isPrivateName(baseOf(name))) {
    return { problem: `"${src}" is private (its name starts with _), so an entry can't show it` };
  }
  if (!existsSync(target)) return { problem: `"${src}" doesn't exist` };
  return { id: photoId(entry, baseOf(name)), path: parts.join('/') };
}

/**
 * `contentDir` is the vault's content folder. `onPhoto`, when given, hears
 * of every photo an entry shows.
 */
export function remarkPhotos({ contentDir, onPhoto } = {}) {
  const root = real(contentDir);
  return (tree, vfile) => {
    const path = vfile.path instanceof URL ? fileURLToPath(vfile.path) : String(vfile.path ?? '');
    const file = real(path);
    const where = relative(root, file);
    const fail = (node, message) => {
      const line = node.position?.start.line;
      throw new Error(`${where}${line ? ` (line ${line})` : ''}: ${message}`);
    };

    visit(tree, (node, index, parent) => {
      if (node.type === 'containerDirective' || node.type === 'leafDirective') {
        fail(node, `there is no block called "${node.name}"`);
      }
      if (node.type === 'textDirective') {
        // A colon in a sentence, like 6:40am, is not a block. Put back
        // exactly what was typed.
        const source = String(vfile.value).slice(
          node.position.start.offset,
          node.position.end.offset,
        );
        parent.children[index] = { type: 'text', value: source };
        return SKIP;
      }
      if (node.type === 'text' && node.value.includes('![[')) {
        fail(node, 'a photo is written ![words](./name.jpg). Turn off "Use Wikilinks" in Obsidian');
      }
      if (node.type === 'imageReference') {
        fail(node, 'a photo is written ![words](./name.jpg), with its path in place');
      }
      if (node.type === 'image') {
        const found = resolvePhoto(node.url, file, root);
        if (found.problem) fail(node, found.problem);
        onPhoto?.({ ...found, alt: node.alt ?? '', line: node.position?.start.line });
        if (parent.type === 'link') return SKIP;
        // A link needs words for someone who can't see the photo.
        if (!node.alt?.trim()) {
          fail(node, `"${node.url}" needs a few words between the brackets saying what it shows`);
        }
        parent.children[index] = {
          type: 'link',
          url: photoUrl(found.id),
          children: [node],
          data: { hProperties: { 'data-photo': found.id } },
        };
        return SKIP;
      }
      return undefined;
    });
  };
}
