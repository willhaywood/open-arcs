/**
 * Where a whole game of Act I ends. With two of Act II's fates built, a two-player game has the
 * cards for Act II and goes on into it (docs/24 section 7, rule 4): its Act I is over at the stop
 * between the acts. Three and four players still end the game there.
 */

import type { RuleResult } from '@arcs/engine'

/** At the stop between Acts I and II, whose one answer sets Act II up. */
export const atActTwo = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/act-setup'

/** Act I played out: the game over, or at the stop before Act II. */
export const actOneOver = (r: RuleResult): boolean => r.continue.kind === 'gameOver' || atActTwo(r)
