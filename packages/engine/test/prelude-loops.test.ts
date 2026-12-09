/**
 * Turns that never ended: three Prelude loops, each found as a table of one level against itself
 * that ran to the stuck cap (docs/19 sections 27 and 28).
 *
 * Every one is a Prelude action that leaves the position as it was, chosen because it stood before
 * Begin on the menu and scored the same, and then offered again:
 *
 *   - **A Material spent on a Build that can only gain it back** (Manufacture), and **Tycoon's
 *     Charm trading Material for Material**, on a turn of one pip. A bot that does not settle
 *     through actions reads such a line at the end of the turn, so the repeat gate saw the worth of
 *     the action after it and let it through.
 *   - **Tycoon's Charm trading Fuel for Material and back.** The two are priced alike, and the sum
 *     taken in another order came out 7e-15 higher: strictly greater, so a gain.
 *   - **Tycoon's Ambition declared with no Guild card to give.** The declare is forfeit, and the
 *     forfeit is a question the lead's own declaration had already met, a step before the Prelude;
 *     landing on something asked earlier was read as unwinding, not as a repeat.
 *
 * `stepBot` ends them without judging any of that: back in a position it has already come back to
 * this turn, a seat is not offered what it did from there last time (`AskedThisTurn.taken`). So a
 * loop is taken twice — once to arrive, once to be seen arriving — and then its way round is gone.
 * A position is everything the game goes on from, so a turn that has spent a pip or rolled dice
 * since is not back anywhere; the last test here holds that.
 *
 * Each is pinned at the decision where that happens: the same game, driven by the level's own bot.
 * The drive is part of the pin — if the bots change it will land elsewhere, and the checks on the
 * menu and on the decisions before it say so. The Build loop no longer turns up in the games easy
 * plays, so its seat is taken over, at a real position, by a bot that always goes round.
 */

import { describe, expect, it } from 'vitest'

import { botForLevel, botToAct, defaultRegistry, startGame, turnKey } from '../src/index.js'
import { NO_ASKS, stepBot } from '../src/ai/play.js'
import type { AskedThisTurn, BotStep } from '../src/ai/play.js'
import type { Bot, BotLevel, FactionId, NewGameOptions, RuleResult } from '../src/index.js'

const registry = defaultRegistry()
const LORE = { leadersAndLore: { expansion: true, lorePerPlayer: 1 } } as const

/**
 * Every seat the level's bot, driven `steps` decisions; then that position's own decision. With
 * `takeover`, `takeover.bot` decides from decision `takeover.at` on.
 */
function decisionAt(
  level: BotLevel,
  options: NewGameOptions,
  steps: number,
  takeover?: { at: number; bot: Bot },
): {
  /** What each decision of the drive chose, by label. */
  chose: string[]
  before: RuleResult
  step: BotStep
  drive: (more: number) => RuleResult
} {
  const factions = options.factions as readonly FactionId[]
  const bot = botForLevel(level)
  let cur: RuleResult = startGame({ ...options, bots: [...factions] }, registry)
  let asked: AskedThisTurn = NO_ASKS
  const chose: string[] = []
  const take = (): BotStep => {
    const f = botToAct(cur, factions)
    expect(f, 'a bot is to act').toBeDefined()
    const by = takeover !== undefined && chose.length >= takeover.at ? takeover.bot : bot
    const step = stepBot(cur, by, f!, registry, asked)
    chose.push(String(step.decision.action['label']))
    cur = step.result
    asked = step.asked
    return step
  }
  for (let i = 0; i < steps; i++) take()
  const before = cur
  const step = take()
  return {
    chose,
    before,
    step,
    drive: (more) => {
      for (let i = 0; i < more && botToAct(cur, factions) !== undefined; i++) take()
      return cur
    },
  }
}

/** The labels on offer at a position, and its prompt. */
function menu(at: RuleResult): { prompt: string; labels: string[] } {
  const c = at.continue
  if (c.kind !== 'ask') throw new Error('expected an ask')
  return { prompt: String(c.prompt), labels: c.actions.map((a) => String(a['label'])) }
}

/** The labels the bot was given to choose between. */
function weighed(step: BotStep): string[] {
  return (step.decision.considered ?? []).map((c) => String(c.action['label']))
}

describe('a turn that has come full circle does not go round again', () => {
  it('a Material spent on a Build that could only gain it back — easy, one pip', () => {
    /*
     * Board3MixUp seed 44, base game, blue with one pip. Blue spends a Material on Build, and the
     * Build gains one back by Manufacture: the Prelude again, token for token. Easy used to go
     * round 200 times and counting, at Board3MixUp seed 25. Since the Prelude opens for a card
     * ability with nothing in the slots, the games easy plays no longer reach that turn, and none
     * of 763 base games on all twelve boards went round twice. Here easy goes round once and then
     * begins, so the seat is played on by a bot that takes the way round whenever it is offered:
     * the gate holds whatever the bot wants. (Seed 257 was the pin until the raze outrage moved
     * before the raid, which changed the game.)
     */
    const spend = 'Material: Build'
    const manufacture = 'Manufacture — gain 1 Material'
    const easy = botForLevel('easy')
    const roundAgain: Bot = {
      ...easy,
      id: 'round-again',
      decide(observed, actions, ...rest) {
        const round = actions.find((a) => a['label'] === spend || a['label'] === manufacture)
        return round === undefined
          ? easy.decide(observed, actions, ...rest)
          : { action: round, because: 'round again' }
      },
    }
    const { chose, before, step, drive } = decisionAt(
      'easy',
      { board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 44 },
      437,
      { at: 435, bot: roundAgain },
    )
    // Round once by easy's choice to arrive back, and once more to be seen arriving back.
    expect(chose.slice(433, 437)).toEqual([spend, manufacture, spend, manufacture])
    const { prompt, labels } = menu(before)
    expect(prompt).toBe('blue — Prelude')
    expect(labels).toContain(spend)

    // The third time the spend is on the engine's menu and not on the bot's.
    expect(weighed(step)).not.toContain(spend)
    expect(step.decision.action.type).toBe('turn/prelude-done')
    // And the turn ends: the one pip is spent and the next seat is asked.
    expect(turnKey(drive(8).state)).not.toBe(turnKey(before.state))
    // What the turn remembers is strings, so it crosses to the web app's Worker with `asked`.
    for (const [position, names] of step.asked.taken ?? []) {
      expect(typeof position).toBe('string')
      expect(names.every((name) => typeof name === 'string')).toBe(true)
    }
    expect(step.asked.taken?.size).toBeGreaterThan(0)
  })

  it("Tycoon's Charm trading Material for Material — easy, one pip", () => {
    /*
     * Board3CoreConflict seed 372, yellow following with one pip. More ways round than one: a
     * trade of Material for Fuel is a new position with trades of its own, so four are taken
     * before every way back has been used. It ends, which is the claim; it does not end well.
     * (Seed 87, yellow, was the pin until the raze Outrage moved ahead of the raid, and seed 226,
     * red, until a raid needed an attacking ship left. Each moved the games.)
     */
    const { chose, before, step } = decisionAt(
      'easy',
      { board: 'Board3CoreConflict', factions: ['red', 'yellow', 'blue'], seed: 372, ...LORE },
      401,
    )
    const trades = chose.slice(397, 401)
    expect(trades.every((label) => label.startsWith("Tycoon's Charm — trade "))).toBe(true)
    expect(trades).toContain("Tycoon's Charm — trade Material for Material")
    const { prompt, labels } = menu(before)
    expect(prompt).toBe('yellow — Prelude')
    const offered = labels.filter((label) => label.startsWith("Tycoon's Charm — trade "))
    expect(offered.length).toBeGreaterThan(0)

    // Trades are still on the engine's menu; the ones already taken from here are not on the bot's.
    const left = weighed(step).filter((label) => label.startsWith("Tycoon's Charm — trade "))
    expect(left.length).toBeLessThan(offered.length)
    expect(step.decision.action.type).toBe('turn/prelude-done')
  })

  it("Tycoon's Charm trading Fuel for Material and back — hard", () => {
    /*
     * Board2MixUp1 seed 5030, yellow leading with four pips. A trade through the supply can return
     * the token it sent, so a round trip can be the position again. Hard went round by its own
     * choice here, the two prices 7e-15 apart, until the two-player ambition boxes took their
     * tokens out of the supply; that moved the game, and none of seeds 5000-5199 goes round now. So
     * from the same kind of turn, a real position, the seat is played on by a bot that takes the
     * trade either way whenever it is offered, as the Build loop's is: the gate holds whatever the
     * bot wants. Yellow holds more than one Fuel, so there is more than one way round, and the
     * trades run through all of them before the last way back is gone.
     */
    const there = "Tycoon's Charm — trade Fuel for Material"
    const back = "Tycoon's Charm — trade Material for Fuel"
    const hard = botForLevel('hard')
    const roundAgain: Bot = {
      ...hard,
      id: 'round-again',
      decide(observed, actions, ...rest) {
        const round = actions.find((a) => a['label'] === there || a['label'] === back)
        return round === undefined ? hard.decide(observed, actions, ...rest) : { action: round, because: 'round again' }
      },
    }
    const { chose, before, step } = decisionAt(
      'hard',
      { board: 'Board2MixUp1', factions: ['red', 'yellow'], seed: 5030, ...LORE },
      313,
      { at: 305, bot: roundAgain },
    )
    expect(chose.slice(305, 313).every((label) => label === there || label === back)).toBe(true)
    expect(chose.slice(311, 313)).toEqual([there, back])
    const { prompt, labels } = menu(before)
    expect(prompt).toBe('yellow — Prelude')
    expect(labels).toContain(there)

    // The trade is still on the engine's menu, and not on the bot's: it does something else.
    expect(weighed(step)).not.toContain(there)
    expect([there, back]).not.toContain(String(step.decision.action['label']))
  })

  it("Tycoon's Ambition declared with no Guild card to give — normal", () => {
    /*
     * Board2MixUp1 seed 175, red leading. Red's leader must give a Guild card to declare and has
     * none, so the lead's own declaration is forfeit — and Tycoon's Ambition, from the Prelude,
     * declares into the same forfeit, for each of the four ambitions in turn. (Decision 300 was the
     * pin until a raid needed an attacking ship left, which moved the game by one; 301 until the
     * two-player ambition boxes took their tokens out of the supply, which moved it to a later
     * turn of the same kind, led with a Tyrant declaration.)
     */
    const declare = (ambition: string): string =>
      `Tycoon's Ambition — discard all Material and Fuel to declare ${ambition}`
    const { chose, before, step } = decisionAt(
      'normal',
      { board: 'Board2MixUp1', factions: ['red', 'yellow'], seed: 175, ...LORE },
      447,
    )
    expect(chose.slice(435, 438)).toEqual(['Declare Tyrant', 'Forfeit declaring Tyrant', 'Material: Build'])
    expect(chose.slice(435, 447).filter((label) => label.startsWith("Tycoon's Ambition"))).toEqual([
      declare('Tyrant'),
      declare('Warlord'),
      declare('Keeper'),
      declare('Empath'),
    ])
    const { prompt, labels } = menu(before)
    expect(prompt).toBe('red — Prelude')
    expect(labels).toContain(declare('Tyrant'))

    expect(weighed(step).some((label) => label.startsWith("Tycoon's Ambition"))).toBe(false)
    expect(step.decision.action.type).toBe('turn/prelude-done')
  })
})

describe('and a turn that has moved on is not held to where it was', () => {
  it('a battle whose dice all missed can be fought again — easy, three pips', () => {
    /*
     * Board2MixUp1 seed 2, base game, red on its third pip. Its second battle in 3-Crescent
     * missed with every die, so the board is as that battle found it — and the turn is not: a pip
     * is spent, which rides in the answers on offer, and the dice have been rolled. A position
     * read from the board alone took this for a return and left the third battle off the menu;
     * that changed 762 games in 2,848 (docs/19 section 28).
     */
    const battle = 'Battle in 3-Crescent'
    const { chose, before, step } = decisionAt(
      'easy',
      { board: 'Board2MixUp1', factions: ['red', 'yellow'], seed: 2 },
      218,
    )
    // The second battle: chosen, rolled, and confirmed with no hit to assign.
    expect(chose.slice(213, 218)).toEqual(['Battle', battle, 'Roll 4S 0A 0R', 'Confirm', 'Battle'])
    expect(chose[208]).toBe(battle)
    expect(menu(before).prompt).toBe('Battle — choose a system')

    expect(weighed(step)).toContain(battle)
    expect(String(step.decision.action['label'])).toBe(battle)
  })
})
