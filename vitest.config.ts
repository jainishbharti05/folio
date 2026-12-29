import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{apps,packages,tools}/*/{src,test}/**/*.test.{ts,tsx}'],
    hookTimeout: 30_000,
  },
});
