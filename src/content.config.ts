import { pathToFileURL } from 'node:url';
import { glob } from 'astro/loaders';
import { defineCollection } from 'astro:content';
import { published } from 'virtual:published';
import { schemas } from './library/schema.mjs';

const base = pathToFileURL(`${published.root}/`);

// Only the listed files are opened, so a draft's words never enter a build.
// `deferRender` matters: without it a body that fails is logged, and an
// empty page ships (withastro/astro#18054).
const journal = defineCollection({
  loader: glob({
    base,
    pattern: published.entries,
    generateId: ({ entry }) => entry.split('/')[1]!,
    deferRender: true,
  }),
  schema: schemas.journal,
});

/** What is written about a photo, found by its file's path. */
const notes = defineCollection({
  loader: glob({
    base,
    pattern: published.notes,
    generateId: ({ entry }) => entry,
    deferRender: true,
  }),
  schema: schemas.note,
});

export const collections = { journal, notes };
