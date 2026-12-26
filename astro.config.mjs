// @ts-check
import { unified } from '@astrojs/markdown-remark';
import { defineConfig } from 'astro/config';
import remarkDirective from 'remark-directive';
import { library } from './src/integration.mjs';
import { remarkPhotos } from './src/library/blocks.mjs';
import { contentDir } from './src/library/where.mjs';

const content = contentDir();

export default defineConfig({
  // Kept apart in tests, so a test's content never meets a real build's.
  cacheDir: process.env.PP_CACHE_DIR ?? './node_modules/.astro',
  // Every photo in the text gets a set of sizes to choose from.
  image: { layout: 'constrained', responsiveStyles: true },
  integrations: [library(content)],
  markdown: {
    syntaxHighlight: false,
    processor: unified({
      remarkPlugins: [remarkDirective, [remarkPhotos, { contentDir: content }]],
    }),
  },
});
