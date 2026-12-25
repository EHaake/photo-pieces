import { defineConfig } from 'vitest/config';

// The tests run with the machine set to a zone far from every place in
// them, so a time that leans on the machine's own clock shows up as wrong.
process.env.TZ = 'Pacific/Kiritimati';

export default defineConfig({
  test: { include: ['tests/**/*.test.mjs'], testTimeout: 30_000 },
});
