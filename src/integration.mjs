// Joins the content folder to the site's build. Reads the library once,
// stops the build on a problem, and gives the pages two modules:
// `virtual:photos`, the public photos with their images, and
// `virtual:published`, the exact list of text files the build may open.
import { join } from 'node:path';
import { publicIndex, readLibrary } from './library/library.mjs';

const PHOTOS = 'virtual:photos';
const PUBLISHED = 'virtual:published';

export function library(content) {
  let index;
  let signature;

  const read = async (command, logger) => {
    const found = await readLibrary(content, { colours: true });
    for (const note of found.notes) logger.info(`note: ${note}`);
    if (found.problems.length > 0) {
      const text = found.problems.map((p) => `  ${p}`).join('\n');
      const count = found.problems.length === 1 ? 'a problem' : `${found.problems.length} problems`;
      if (command !== 'dev') throw new Error(`The content has ${count}:\n${text}`);
      logger.error(`The content has ${count}:\n${text}`);
    }
    // Drafts show in the author's own preview and nowhere else.
    index = publicIndex(found, { drafts: command === 'dev' });
    signature = JSON.stringify(index);
  };

  const photosModule = () => {
    const lines = index.photos.map(
      (photo, i) => `import i${i} from ${JSON.stringify(join(content, photo.path))};`,
    );
    const list = index.photos.map(
      ({ path, ...photo }, i) => `{ ...${JSON.stringify(photo)}, image: i${i} }`,
    );
    return `${lines.join('\n')}\nexport const photos = [${list.join(',\n')}];`;
  };
  const publishedModule = () =>
    `export const published = ${JSON.stringify({
      root: content,
      entries: index.entries.map((e) => e.path),
      notes: index.photos.flatMap((p) => (p.note ? [p.note] : [])),
    })};`;

  return {
    name: 'photo-pieces:library',
    hooks: {
      'astro:config:setup': async ({ command, logger, updateConfig }) => {
        logger.info(`content: ${content}`);
        if (command === 'preview') return;
        await read(command, logger);
        updateConfig({
          vite: {
            server: { fs: { allow: ['.', content] } },
            plugins: [
              {
                name: 'photo-pieces:library',
                resolveId: (id) => (id === PHOTOS || id === PUBLISHED ? `\0${id}` : undefined),
                load(id) {
                  if (id === `\0${PHOTOS}`) return photosModule();
                  if (id === `\0${PUBLISHED}`) return publishedModule();
                  return undefined;
                },
              },
            ],
          },
        });
      },
      // While writing, a change to what is published (not to the words of a
      // body, which reload by themselves) starts the preview again.
      'astro:server:setup': ({ server, logger }) => {
        server.watcher.add(content);
        let timer;
        server.watcher.on('all', (_event, path) => {
          if (!path.startsWith(content)) return;
          clearTimeout(timer);
          timer = setTimeout(async () => {
            const before = signature;
            try {
              await read('dev', logger);
            } catch (error) {
              logger.error(error.message);
              return;
            }
            if (signature !== before) await server.restart();
          }, 300);
        });
      },
    },
  };
}
