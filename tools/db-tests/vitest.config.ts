import { defineConfig } from 'vitest/config';

/** Database tests (PGlite): `npm run test:db`. Separate from the Angular unit tests (`npm test`). */
export default defineConfig({
  test: {
    include: ['tools/db-tests/**/*.test.ts'],
    environment: 'node',
    // Each file builds its own database: applying every migration takes a few seconds.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
