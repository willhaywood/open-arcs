/**
 * The campaign's bots (docs/31; `src/ai/`): they play any fate in any act to the campaign's end, by
 * nothing but what their seat may see.
 *
 * Reads files, so it needs Node's types and is excluded from the package's tsconfig, as
 * `saves-replay.test.ts` is. It still runs under vitest.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  Location,
  NO_ASKS,
  RULES_VERSION,
  connected,
  contentsOf,
  observe,
  parseFigureId,
  recordRulesVersion,
  replayGame,
  startGame,
  stepBot,
} from '@arcs/engine'
import type { Action, Bot, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { FATE_SETS, campaignBotForLevel, campaignOptions, campaignRegistry, campaignState, objectiveOf, seesRumor, withCampaignState } from '../src/index.js'
import { portalPlanets } from '../src/ai/leanings.js'
import { fateWorth } from '../src/ai/outlook.js'
import { shortlist } from '../src/ai/shortlist.js'
import { dealSecrets, seenBy, tableSeen } from '../src/ai/table.js'
import { guessable, lastGuesses } from '../src/haven.js'
import { haven, havenOf } from '../src/rumors.js'

const SAVES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'saves', 'campaigns')
const registry = campaignRegistry()

function saved(name: string): RuleResult {
  const save = JSON.parse(readFileSync(join(SAVES, `${name}.json`), 'utf8')) as { options: Parameters<typeof replayGame>[0]; journal: string[] }
  return replayGame(save.options, save.journal, registry)
}

/** Saves that have each fate, kept or drawn, in each act it is played in. */
const EVERY_FATE = [
  ...['partisan-spy', 'hegemon-setup', 'judge-move', 'conspirator-refill', 'kept-believer-lead', 'pacifist-carry'],
  ...['kept-admiral-choose', 'believer-teach', 'caretaker-spend', 'kept-founder-score', 'kept-partisan-seize', 'peaceful-setup'],
  ...['kept-steward-action', 'feudal-courts-setup', 'secure-freedom-setup', 'kept-magnate-consent', 'kept-admiral-capture'],
  ...['guild-supremacy-setup', 'consume-lore-setup', 'blight-hunger-setup', 'kept-advocate-consent', 'kept-caretaker-secure'],
  ...['martial-law-setup', 'planet-eater-setup', 'content-riches-setup', 'pilgrims-portal', 'power-bloc-both', 'nonviolence-setup'],
  ...['guide-the-flock-setup', 'sponsor-setup', 'happy-hosts-one', 'haven-setup'],
]

/** `bot`, with its own errors kept: a probe that throws is dropped in silence (`stepBot`). */
function watched(bot: Bot): { readonly bot: Bot; readonly errors: string[] } {
  const errors: string[] = []
  const decide: Bot['decide'] = (...asked) => {
    try {
      return bot.decide(...asked)
    } catch (error) {
      errors.push((error as Error).message)
      throw error
    }
  }
  return { bot: { ...bot, decide }, errors }
}

/** The bots play on from `start` for `most` answers, or to the campaign's end. */
function played(start: RuleResult, bot: Bot, most = Infinity): { readonly result: RuleResult; readonly answers: number; readonly why: readonly string[] } {
  let result = start
  let asked = NO_ASKS
  let answers = 0
  const why: string[] = []
  while (result.continue.kind === 'ask' && answers < most) {
    const step = stepBot(result, bot, result.continue.faction, registry, asked)
    result = step.result
    asked = step.asked
    why.push(step.decision.because)
    answers++
  }
  return { result, answers, why }
}

describe('a campaign played by bots', () => {
  it('comes to its end, the same each time, and replays from its journal', () => {
    const options = recordRulesVersion(campaignOptions({ factions: ['red', 'yellow'], seed: 5, drawFates: true, randomInitiative: true, tableFirst: true }))
    const { bot, errors } = watched(campaignBotForLevel('easy'))
    const { result } = played(startGame(options, registry), bot)
    expect(errors).toEqual([])
    expect(result.continue.kind).toBe('gameOver')
    expect(result.state.act).toBe(3)
    expect(result.state.winners).toHaveLength(1)
    // A question that comes round again is not answered for nothing, as by two of one resource.
    expect(result.state.log.filter((line) => /swapped (\w+) with \1/.test(line))).toEqual([])
    const again = replayGame(options, result.state.journal, registry)
    expect(again.state.log).toEqual(result.state.log)
    // The bots answer alike from the same position, which a save and a Worker both rely on.
    const some = played(startGame(options, registry), campaignBotForLevel('easy'), 150).result
    expect(some.state.journal).toEqual(result.state.journal.slice(0, some.state.journal.length))
  })

  it('has every fate of every act played, at every level', () => {
    const { A, B, C } = FATE_SETS
    const wanted = new Set([...A.map((f) => `1:${f}`), ...[...A, ...B].map((f) => `2:${f}`), ...[...A, ...B, ...C].map((f) => `3:${f}`)])
    expect(wanted.size).toBe(8 + 16 + 24)
    const levels = ['easy', 'normal', 'hard'] as const
    const bots = levels.map((level) => watched(campaignBotForLevel(level)))
    EVERY_FATE.forEach((name, i) => {
      const start = saved(name)
      const { fates } = campaignState(start.state)
      const { bot, errors } = bots[i % bots.length]!
      const { answers } = played(start, bot, 20)
      expect(errors, name).toEqual([])
      expect(answers, name).toBeGreaterThan(0)
      for (const f of start.state.factions) wanted.delete(`${start.state.act}:${fates[f]}`)
    })
    expect([...wanted]).toEqual([])
  })

  it('is played for the objective: a Hegemon plants Banners, and is paid for them', () => {
    const start = saved('hegemon-setup')
    const hegemon = start.state.factions.find((f) => campaignState(start.state).fates[f] === 'hegemon')!
    const { result, why } = played(start, campaignBotForLevel('normal'), 320)
    expect(objectiveOf(result.state, hegemon)).toBeLessThan(objectiveOf(start.state, hegemon)!)
    // Some choices are a step's, and some the base bot's with the fate's worth in its score.
    expect(why.some((w) => w.startsWith('the Hegemon: '))).toBe(true)
    expect(why.filter((w) => w.startsWith('for their objective: ')).length).toBeGreaterThan(10)
  })
})

describe('a deal at a Summit', () => {
  // The Magnate's first offer, by the bots alone.
  const options = recordRulesVersion(campaignOptions({ factions: ['red', 'yellow', 'blue'], seed: 33, drawFates: true, randomInitiative: true, tableFirst: true }))
  const bot = campaignBotForLevel('easy')
  const offered = (): RuleResult => {
    let result = startGame(options, registry)
    for (let i = 0; i < 1000 && result.continue.kind === 'ask'; i++) {
      if (result.continue.actions.some((a) => a.type === 'campaign/summit-accept')) return result
      result = played(result, bot, 1).result
    }
    throw new Error('no deal was offered')
  }
  const start = offered()
  const { summit, fates } = campaignState(start.state)
  const deal = summit!.deal!
  const rival = deal.with[0]!

  it('is drawn up by the Magnate in Act I: a resource for another, and a Favor', () => {
    expect(fates[deal.by]).toBe('magnate')
    expect(deal.items.map((i) => [i.kind, i.from === deal.by ? 'given' : 'got']).sort()).toEqual([
      ['promise', 'given'],
      ['resource', 'given'],
      ['resource', 'got'],
    ])
    const traded = deal.items.flatMap((i) => (i.kind === 'resource' ? [i.resource] : []))
    expect(new Set(traded).size).toBe(2)
  })

  it('is accepted for a gift, and refused by a player who gets nothing', () => {
    const answer = (items: typeof deal.items): string => {
      const state = withCampaignState(start.state, { summit: { ...summit!, deal: { ...deal, items } } })
      return stepBot({ ...start, state }, bot, rival, registry, NO_ASKS).decision.action.type
    }
    expect(answer(deal.items.filter((i) => i.to === rival))).toBe('campaign/summit-accept')
    expect(answer(deal.items.filter((i) => i.from === rival))).toBe('campaign/summit-refuse')
  })
})

/** What `faction` is told of the campaign, as text. */
const told = (state: GameState, faction: FactionId): string => JSON.stringify(seenBy(state, faction))

describe('what a campaign bot sees', () => {
  it('hides the Portal from everyone but the player who hid it', () => {
    const { state } = saved('pathfinder-search')
    const { portal } = campaignState(state)
    const elsewhere = withCampaignState(state, { portal: { ...portal!, planet: portal!.planet === '1-Hex' ? '1-Moon' : '1-Hex' } })
    for (const f of state.factions) {
      expect(told(state, f) === told(elsewhere, f), f).toBe(f !== portal!.chooser)
    }
  })

  it('hides the Conspiracies from everyone but the Conspirator', () => {
    const { state } = saved('conspirator-guess')
    const { conspiracies, fates } = campaignState(state)
    const [one, ...rest] = conspiracies!.placed
    const other = state.factions.find((f) => f !== one!.color)!
    const named = withCampaignState(state, { conspiracies: { ...conspiracies!, placed: [{ ...one!, color: other }, ...rest] } })
    for (const f of state.factions) {
      expect(told(state, f) === told(named, f), f).toBe(fates[f] !== 'conspirator')
    }
  })

  it('hides the Rumors from everyone but the Pirate, and a Rival with an agent on one', () => {
    const { state } = saved('haven-raid')
    const { rumors } = campaignState(state)
    let hidden = 0
    for (const f of state.factions) {
      for (const at of rumors!.placed.filter((r) => !r.up)) {
        const face = at.face === 'false' ? 'cluster' : 'false'
        const turned = withCampaignState(state, { rumors: { ...rumors!, placed: rumors!.placed.map((r) => (r === at ? { ...r, face } : r)) } })
        const sees = seesRumor(state, f, at)
        expect(told(state, f) === told(turned, f), `${f} at ${at.system}`).toBe(!sees)
        if (!sees) hidden++
      }
    }
    expect(hidden).toBeGreaterThan(0)
  })

  it('has no card in it but the bot\'s own hand, and no dice to come', () => {
    for (const name of ['pathfinder-search', 'act-choose-fate']) {
      const { state } = saved(name)
      for (const f of state.factions) {
        const table = tableSeen(observe(state, f))
        const held = [...table.cards.contents.values()].flat()
        expect(held).toEqual(observe(state, f).hand)
        expect(table.rng).not.toEqual(state.rng)
        expect(table.journal).toEqual([])
      }
    }
  })

  it('is only told to a bot in a campaign', () => {
    const { state } = startGame({ board: 'Board3Frontiers', factions: ['red', 'yellow', 'blue'], seed: 1, rulesVersion: RULES_VERSION }, registry)
    expect(observe(state, 'red').mode).toBeUndefined()
    expect(() => tableSeen(observe(state, 'red'))).toThrow(/not a campaign/)
  })
})

/** The game with its Rumors' faces moved round, for each way that still makes a Haven. */
function otherHavens(state: GameState): readonly GameState[] {
  const { rumors } = campaignState(state)
  const { placed } = rumors!
  return placed.flatMap((cluster) =>
    placed.flatMap((symbol) => {
      const faces = placed.map((r) => ({ ...r, face: r === cluster ? ('cluster' as const) : r === symbol ? ('symbol' as const) : ('false' as const) }))
      if (cluster === symbol || havenOf(state, faces) === undefined) return []
      return [withCampaignState(state, { rumors: { ...rumors!, placed: faces } })]
    }),
  )
}

describe('a campaign bot trying a choice out', () => {
  /** What stands for the secrets where `faction` tries a choice out. */
  const dealt = (state: GameState, faction: FactionId): string => JSON.stringify(campaignState(dealSecrets(state, faction)))

  it('guesses at the Haven alike, wherever it is', () => {
    const { state } = saved('haven-crisis')
    const { fates, rumors } = campaignState(state)
    // As the act ends, with the other Rivals' guesses in: the Haven is shown as this one answers,
    // so a guess tried out on the game itself would tell.
    const faction = 'yellow'
    const guesses = state.factions.filter((f) => f !== faction && fates[f] !== 'pirate').map((f) => ({ faction: f, system: undefined }))
    const ending = withCampaignState({ ...state, chapter: 4 }, { rumors: { ...rumors!, guesses } })
    const worlds = otherHavens(ending).filter((w) => told(w, faction) === told(ending, faction))
    // Three of the planets they may guess could each be the Haven.
    expect(guessable(ending, faction).filter((s) => worlds.some((w) => haven(w) === s))).toHaveLength(3)
    for (const level of ['easy', 'normal', 'hard'] as const) {
      const made = worlds.map((w) => {
        const { action } = stepBot(lastGuesses(w)!, campaignBotForLevel(level), faction, registry, NO_ASKS).decision
        expect(action.type).toBe('campaign/haven-guess')
        return action['system']
      })
      expect(new Set(made).size, level).toBe(1)
    }
  })

  it('has the Rumors dealt from those it may not look at, and as they are if it is the Pirate', () => {
    const { state } = saved('haven-raid')
    const { fates, rumors } = campaignState(state)
    const all = otherHavens(state)
    for (const f of state.factions) {
      const alike = all.filter((w) => told(w, f) === told(state, f))
      expect(alike.length > 1, f).toBe(fates[f] !== 'pirate')
      expect(new Set(alike.map((w) => dealt(w, f))).size, f).toBe(1)
      const faces = campaignState(dealSecrets(state, f)).rumors!.placed
      for (const [i, r] of rumors!.placed.entries()) if (seesRumor(state, f, r)) expect(faces[i]).toEqual(r)
      expect(havenOf(state, faces)).toBeDefined()
    }
  })

  it('has the Portal on a planet the Clues still allow, the same whichever it is on', () => {
    const { state } = saved('pathfinder-search')
    const portal = campaignState(state).portal!
    const could = portalPlanets(state)
    expect(could).toContain(portal.planet)
    const at = (planet: SystemId): GameState => withCampaignState(state, { portal: { ...portal, planet } })
    for (const f of state.factions) {
      const planets = could.map((s) => campaignState(dealSecrets(at(s), f)).portal!.planet)
      expect(planets, f).toEqual(f === portal.chooser ? could : could.map(() => planets[0]))
      expect(could).toContain(planets[0])
    }
  })

  it('has the Conspiracies dealt from all there are, the same whatever they name', () => {
    const { state } = saved('conspirator-guess')
    const { conspiracies, fates } = campaignState(state)
    const { supply, placed } = conspiracies!
    const colors = [...supply, ...placed.map((p) => p.color)].sort()
    // Every color that could be the first one placed, changed for the one that is.
    const worlds = [...new Set(supply)].map((color) =>
      withCampaignState(state, {
        conspiracies: {
          ...conspiracies!,
          placed: placed.map((p, i) => (i === 0 ? { ...p, color } : p)),
          supply: [...supply.filter((_, i) => i !== supply.indexOf(color)), placed[0]!.color],
        },
      }),
    )
    for (const f of state.factions) {
      const seen = new Set([state, ...worlds].map((w) => JSON.stringify(campaignState(dealSecrets(w, f)).conspiracies!.placed)))
      expect(seen.size > 1, f).toBe(fates[f] === 'conspirator')
      const after = campaignState(dealSecrets(state, f)).conspiracies!
      expect([...after.supply, ...after.placed.map((p) => p.color)].sort()).toEqual(colors)
    }
  })

  it('is told nothing new where there is no secret', () => {
    const { state } = saved('hegemon-setup')
    for (const f of state.factions) expect(dealSecrets(state, f)).toBe(state)
  })
})

describe('what a campaign bot wants', () => {
  const near = (state: GameState, faction: FactionId, left: number): GameState =>
    withCampaignState(state, { objectives: { ...campaignState(state).objectives, [faction]: left } })

  it('is worth more the fewer spaces are left, in every act', () => {
    for (const name of ['advocate-prelude', 'hegemon-setup', 'gate-wraith-setup']) {
      const { state } = saved(name)
      for (const f of state.factions) {
        const left = objectiveOf(state, f) ?? 0
        if (left < 2) continue
        expect(fateWorth(near(state, f, left - 1), f), `${name} ${f}`).toBeGreaterThan(fateWorth(state, f))
      }
    }
  })

  it('weighs the pools that roll the most dice, and no more than 24 of them', () => {
    const { state } = saved('hegemon-plant')
    const pools: Action[] = []
    for (let assault = 0; assault <= 6; assault++) {
      for (let skirmish = 0; skirmish <= 6; skirmish++) {
        for (let raid = 0; raid <= 6; raid++) {
          if (assault + skirmish + raid > 0 && assault + skirmish + raid <= 9) pools.push({ type: 'battle/roll', assault, skirmish, raid })
        }
      }
    }
    const kept = shortlist(state, 'red', pools)
    expect(kept).toHaveLength(24)
    expect(kept.every((a) => Number(a['assault']) + Number(a['skirmish']) + Number(a['raid']) === 9)).toBe(true)
    const few = pools.slice(0, 5)
    expect(shortlist(state, 'red', few)).toEqual(few)
  })

  it('weighs six places for a ship that may go anywhere, all by its own pieces', () => {
    const { state } = saved('hegemon-plant')
    const anywhere = state.board.systems.map((system): Action => ({ type: 'campaign/replenish', system }))
    const kept = shortlist(state, 'red', anywhere)
    expect(kept).toHaveLength(6)
    const own = (s: SystemId): boolean => contentsOf(state.figures, Location.system(s)).some((id) => parseFigureId(id).color === 'red')
    for (const { system } of kept as readonly (Action & { system: SystemId })[]) {
      expect(own(system) || connected(state.board, system).some(own), system).toBe(true)
    }
    // A question of something else is asked in full.
    const other = anywhere.map((a) => ({ ...a, type: 'battle/system' }))
    expect(shortlist(state, 'red', other)).toEqual(other)
  })
})
