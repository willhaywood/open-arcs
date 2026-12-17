import { configDefaults, defineConfig } from 'vitest/config'

/*
 * Two things Vitest 2 did by default and later versions do not, kept so `vitest run` finds the
 * same tests and passes the same way.
 *
 * - Skip `dist`. The typecheck writes the engine's compiled tests to `packages/engine/dist/test`,
 *   and without this they run a second time, stale.
 * - Let the whole-game sweeps finish. They are synchronous and take up to a minute and a half.
 *   Vitest 2 could not time out a synchronous test; later versions fail one that overran once it
 *   returns. Five minutes still stops a hung asynchronous test from stalling the run.
 */
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, '**/dist/**'],
    testTimeout: 300_000,
  },
})
