/**
 * Where a whole game of Act I, or of Acts I and II, ends. With two of Act II's fates built, a
 * two-player game has the cards for Act II and goes on into it (docs/24 section 7, rule 4): its Act
 * I is over at the stop between the acts. Three and four players still end the game there. With two
 * of Act III's built its Act II is over at the next stop, in the same way (docs/30 section 4.1).
 */

import type { RuleResult } from '@arcs/engine'

/** At a stop between acts, whose one answer sets the next act up. */
const betweenActs = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/act-setup'

/** At the stop between Acts I and II, whose one answer sets Act II up. */
export const atActTwo = betweenActs

/** Act I played out: the game over, or at the stop before Act II. */
export const actOneOver = (r: RuleResult): boolean => r.continue.kind === 'gameOver' || atActTwo(r)

/** At the stop between Acts II and III, whose one answer sets Act III up. */
export const atActThree = (r: RuleResult): boolean => r.state.act === 2 && betweenActs(r)

/** Act II played out: the game over, or at the stop before Act III. */
export const actTwoOver = (r: RuleResult): boolean => (r.state.act === 2 && r.continue.kind === 'gameOver') || atActThree(r)
