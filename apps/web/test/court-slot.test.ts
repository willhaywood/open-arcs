/**
 * The card shelf can draw every decision it claims.
 *
 * `surfaces.test.ts` proves each Ask has an *owner*. That is necessary and not sufficient: an owner
 * that renders nothing is the same unplayable game as no owner at all, and ownership alone cannot
 * tell the two apart. Influence, Secure and Ransack now have exactly one surface, so if a pick
 * resolved to an empty court slot the shelf would draw no card and no button for it — and if every
 * pick did, the player would face an empty modal with the decision unreachable.
 *
 * So the invariant is stated over real play, the same way `surfaces.test.ts` states its own:
 * **every pick the shelf claims resolves to a card it can draw.**
 */

import { CAMPAIGN_GUILDS, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  CourtPile,
  applyExternal,
  contentsOf,
  courtCard,
  courtSlots,
  defaultRegistry,
  move,
  register,
  startGame,
} from '@arcs/engine'
import type { Action, Continue, NewGameOptions, RuleRegistry, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { GUILD_PRINTING } from '../src/campaign-art.js'
import { CourtPanel } from '../src/components/CourtPanel.js'
import { courtArt, shelfItems, shelfParts, shelfPickCount } from '../src/court-slot.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

const registry = defaultRegistry()
type Ask = Extract<Continue, { kind: 'ask' }>

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

interface Seen {
  asks: number
  /** Shelf Asks that were the Steward's Bargain. */
  bargains: number
  /** Shelf Asks that were the Advocate's Recover. */
  recovers: number
  /** Shelf Asks that were the Believer's Teach. */
  teaches: number
  undrawable: string[]
  /** Actions on a claimed Ask that the shelf renders nothing for. */
  undrawn: string[]
}

/** Play a game, checking every Ask the shelf owns. */
function sweep(
  options: NewGameOptions,
  steps: number,
  pick: (a: Ask, i: number) => Action,
  rules: RuleRegistry = registry,
): Seen {
  const out: Seen = { asks: 0, bargains: 0, recovers: 0, teaches: 0, undrawable: [], undrawn: [] }
  let r: RuleResult = startGame(options, rules)
  for (let i = 0; i < steps; i++) {
    if (r.continue.kind !== 'ask') break
    const ask = r.continue
    if (surfaceFor(ask) === 'shelf') {
      out.asks++
      if (ask.actions.some((a) => a.type === 'campaign/bargain')) out.bargains++
      if (ask.actions.some((a) => a.type === 'campaign/recover')) out.recovers++
      if (ask.actions.some((a) => a.type === 'campaign/teach')) out.teaches++
      const offered = shelfPickCount(ask)
      const drawable = shelfItems(r.state, ask).length
      if (drawable !== offered || drawable === 0) {
        out.undrawable.push(
          `${ask.faction} "${ask.prompt ?? ''}" — offered ${offered}, drawable ${drawable}`,
        )
      }
      // The partition must account for every action on the Ask — see `shelfParts`.
      const { items, others, escape } = shelfParts(r.state, ask)
      const covered = items.length + others.length + (escape === undefined ? 0 : 1)
      if (covered !== ask.actions.length) {
        out.undrawn.push(`${ask.prompt ?? ''}: covered ${covered} of ${ask.actions.length}`)
      }
    }
    const chosen = pick(ask, i)
    try {
      r = applyExternal(r, chosen, rules)
    } catch {
      break
    }
  }
  return out
}

const configs: { name: string; options: (seed: number) => NewGameOptions }[] = [
  {
    name: 'base game, 4 players',
    options: (seed) => ({
      board: 'Board4MixUp1',
      factions: ['red', 'yellow', 'blue', 'white'],
      seed,
    }),
  },
  {
    name: 'leaders and lore, 3 players',
    options: (seed) => ({
      board: 'Board3MixUp',
      factions: ['red', 'yellow', 'blue'],
      seed,
      leadersAndLore: { expansion: true, lorePerPlayer: 3 },
    }),
  },
]

describe('the card shelf draws every pick it claims', () => {
  for (const { name, options } of configs) {
    it(`${name} — every shelf Ask is fully drawable`, () => {
      let asks = 0
      const undrawable: string[] = []
      const undrawn: string[] = []
      for (let seed = 1; seed <= 30; seed++) {
        const seen = sweep(options(seed), 900, (ask, i) => {
          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = real.length > 0 ? real : ask.actions
          return pool[(seed * 7 + i * 13) % pool.length]!
        })
        asks += seen.asks
        undrawable.push(...seen.undrawable)
        undrawn.push(...seen.undrawn)
      }

      expect([...new Set(undrawable)]).toEqual([])
      /*
       * Claiming an Ask means drawing all of it. Influence and Secure carry `action/guild-alt`
       * alternatives from `withAlts`, plus `turn/pips` and `leaders/after-declare`; an early cut of
       * the shelf drew only the card picks, so all of those were offered by the engine and rendered
       * by nobody. The partition is what makes that structurally impossible rather than remembered.
       */
      expect([...new Set(undrawn)]).toEqual([])
      // Guard against the assertion above passing vacuously: the sweep must actually reach the
      // court. Influence is the most-used decision in the game, so zero here means a broken sweep,
      // not a clean run.
      expect(asks).toBeGreaterThan(0)
    })
  }

  it('campaign with a Steward — the Bargain is a shelf of the cards a rival leads on', () => {
    /*
     * Dealmakers' Bargain picks a court card for a rival to secure. It is claimed by the shelf
     * like Secure, and the same has to hold of it: every card offered is one the shelf can draw,
     * and the Ask's way out is drawn with it. Played under the app's registry, which is where the
     * campaign's rules are.
     */
    const app = gameRegistry()
    let bargains = 0
    const undrawable: string[] = []
    const undrawn: string[] = []
    for (let seed = 1; seed <= 30; seed++) {
      const seats = ['red', 'yellow', 'blue'] as const
      const seen = sweep(
        campaignOptions({ factions: [...seats], seed, fates: fatesForSeats([...seats], { [seats[seed % 3]!]: 'steward' }) }),
        1400,
        (ask, i) => {
          // Take the Bargain whenever it is on offer, so the sweep reaches its shelf.
          const bargain = ask.actions.find(
            (a) => a.type === 'campaign/bargain' || (a.type === 'action/guild-alt' && a['alt'] === 'bargain'),
          )
          if (bargain !== undefined) return bargain
          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = real.length > 0 ? real : ask.actions
          return pool[(seed * 7 + i * 13) % pool.length]!
        },
        app,
      )
      bargains += seen.bargains
      undrawable.push(...seen.undrawable)
      undrawn.push(...seen.undrawn)
    }
    expect([...new Set(undrawable)]).toEqual([])
    expect([...new Set(undrawn)]).toEqual([])
    // The walk is a fixed one, so how many Bargains it reaches moves with any rule that changes an
    // ask on the way. That it reaches some is the point, as in the sweeps beside it.
    expect(bargains).toBeGreaterThan(0)
  })

  it('campaign with an Advocate — Recover is a shelf of the cards with no agents', () => {
    // Guild Investigators' Recover picks a court card to attach to, with the same `slot` field.
    const app = gameRegistry()
    let recovers = 0
    const undrawable: string[] = []
    const undrawn: string[] = []
    for (let seed = 1; seed <= 30; seed++) {
      const seats = ['red', 'yellow', 'blue'] as const
      const seen = sweep(
        campaignOptions({ factions: [...seats], seed, fates: fatesForSeats([...seats], { [seats[seed % 3]!]: 'advocate' }) }),
        1400,
        (ask, i) => {
          const recover = ask.actions.find(
            (a) => a.type === 'campaign/recover' || (a.type === 'action/guild-alt' && a['alt'] === 'recover'),
          )
          if (recover !== undefined) return recover
          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = real.length > 0 ? real : ask.actions
          return pool[(seed * 7 + i * 13) % pool.length]!
        },
        app,
      )
      recovers += seen.recovers
      undrawable.push(...seen.undrawable)
      undrawn.push(...seen.undrawn)
    }
    expect([...new Set(undrawable)]).toEqual([])
    expect([...new Set(undrawn)]).toEqual([])
    expect(recovers).toBeGreaterThan(0)
  })

  it('campaign with a Believer — Teach is a shelf of the Guild cards it may attach to', () => {
    // Spreading the Faith's Teach picks a Guild card in the Court, with the same `slot` field.
    const app = gameRegistry()
    let teaches = 0
    const undrawable: string[] = []
    const undrawn: string[] = []
    for (let seed = 1; seed <= 10; seed++) {
      const seats = ['red', 'yellow', 'blue'] as const
      const seen = sweep(
        campaignOptions({ factions: [...seats], seed, fates: fatesForSeats([...seats], { [seats[seed % 3]!]: 'believer' }) }),
        1400,
        (ask, i) => {
          const teach = ask.actions.find(
            (a) => a.type === 'campaign/teach' || (a.type === 'action/guild-alt' && a['alt'] === 'teach'),
          )
          if (teach !== undefined) return teach
          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = real.length > 0 ? real : ask.actions
          return pool[(seed * 7 + i * 13) % pool.length]!
        },
        app,
      )
      teaches += seen.teaches
      undrawable.push(...seen.undrawable)
      undrawn.push(...seen.undrawn)
    }
    expect([...new Set(undrawable)]).toEqual([])
    expect([...new Set(undrawn)]).toEqual([])
    expect(teaches).toBeGreaterThan(0)
  })

  it('claims influence, secure and ransack — and leaves the differently-shaped ones alone', () => {
    /*
     * The three excluded decisions were grouped under S1 in docs/15 but do not share the
     * `{ faction, slot }` payload the shelf is built on. Pinning that here so a later reader adding
     * them to `SHELF` finds out immediately rather than at runtime, where the shelf would look up
     * `a['slot']` on an action that has none and draw nothing.
     */
    const shelfOwned = (type: string, extra: Record<string, unknown> = {}): Continue => ({
      kind: 'ask',
      faction: 'red',
      actions: [{ type, faction: 'red', ...extra } as Action],
    })

    expect(surfaceFor(shelfOwned('action/influence', { slot: 1 }))).toBe('shelf')
    expect(surfaceFor(shelfOwned('action/secure', { slot: 1 }))).toBe('shelf')
    expect(surfaceFor(shelfOwned('action/ransack', { slot: 1 }))).toBe('shelf')

    for (const type of ['leaders/beloved', 'turn/bards-declare', 'leaders/generous-give']) {
      expect(surfaceFor(shelfOwned(type))).not.toBe('shelf')
    }
  })

  it("an Influence's Cancel is the shelf's way out, the one that gives the pip back as well", () => {
    const state = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry).state
    for (const type of ['action/skip', 'action/back']) {
      const cancel: Action = { type, faction: 'red', label: 'Cancel' }
      const cont: Continue = { kind: 'ask', faction: 'red', actions: [{ type: 'action/influence', faction: 'red', slot: 1 }, cancel] }
      const parts = shelfParts(state, cont)
      expect(parts.escape, type).toBe(cancel)
      expect(parts.others, type).toEqual([])
    }
  })
})

describe('court card art', () => {
  const base = startGame({ board: 'Board4MixUp1', factions: ['red', 'yellow', 'blue', 'white'], seed: 1 }, registry).state
  const campaign = startGame(campaignOptions({ factions: ['red', 'yellow', 'blue'], seed: 1, fates: fatesForSeats(['red', 'yellow', 'blue']) }), gameRegistry()).state
  const court = (file: string): RegExp => new RegExp(`game-assets/court/${file}\\.webp$`)

  it('a Guild or Vox card is in the court folder', () => {
    expect(courtArt('bc02', base)).toMatch(court('bc02'))
    expect(courtArt('cc14', campaign)).toMatch(court('cc14'))
  })

  it('the campaign has a printing of each Guild card it deals, numbered as its deck is', () => {
    expect(Object.keys(GUILD_PRINTING)).toEqual([...CAMPAIGN_GUILDS])
    expect(CAMPAIGN_GUILDS.map((id) => GUILD_PRINTING[id])).toEqual([
      'cc01',
      'cc02',
      'cc03',
      'cc04',
      'cc05',
      'cc06',
      'cc07',
      'cc08',
      'cc09',
      'cc10',
    ])
  })

  it('a campaign game draws the campaign\'s printing of a Guild card, and a base game the base one', () => {
    for (const id of CAMPAIGN_GUILDS) {
      expect(courtArt(id, campaign), id).toMatch(court(GUILD_PRINTING[id]!))
      expect(courtArt(id, base), id).toMatch(court(id))
    }
    // A Guild card the campaign does not deal has the one printing, whatever the game.
    expect(courtArt('bc01', campaign)).toMatch(court('bc01'))
  })

  it('the court rail shows the printing of the game it is in', () => {
    const srcs = (markup: string): string[] => [...markup.matchAll(/game-assets\/court\/((?:bc|cc)\d\d)\.webp/g)].map((m) => m[1]!)
    const dealt = (state: typeof campaign): string[] =>
      courtSlots(state.factions.length).flatMap((n) => contentsOf(state.courtCards, CourtPile.slot(n)))

    const inCampaign = srcs(renderToStaticMarkup(createElement(CourtPanel, { state: campaign })))
    // The row holds Guild cards under their base ids, or the test below it proves nothing.
    expect(dealt(campaign).some((id) => id.startsWith('bc'))).toBe(true)
    expect(inCampaign).toEqual(dealt(campaign).map((id) => GUILD_PRINTING[id] ?? id))
    expect(inCampaign.filter((file) => file.startsWith('bc'))).toEqual([])

    const inBase = srcs(renderToStaticMarkup(createElement(CourtPanel, { state: base })))
    expect(inBase).toEqual(dealt(base))
    expect(inBase.filter((file) => file.startsWith('cc'))).toEqual([])
  })

  it('the court rail draws a card attached above another, and says so', () => {
    const guild = contentsOf(campaign.courtCards, CourtPile.deck()).find((id) =>
      (CAMPAIGN_GUILDS as readonly string[]).includes(id),
    )!
    const pile = CourtPile.attached(2)
    const attached = { ...campaign, courtCards: move(register(campaign.courtCards, pile), guild, pile) }
    const host = courtCard(contentsOf(campaign.courtCards, CourtPile.slot(2))[0]!).name
    const markup = renderToStaticMarkup(createElement(CourtPanel, { state: attached }))
    expect(markup).toContain('class="court-attached"')
    expect(markup).toContain(`game-assets/court/${GUILD_PRINTING[guild]!}.webp`)
    expect(markup).toContain(`${host}, with ${courtCard(guild).name} attached`)
    // A second, which only a Crisis with no free Court card attaches, is drawn and named too.
    const second = contentsOf(attached.courtCards, CourtPile.deck()).find((id) => courtCard(id).kind === 'guild')!
    const both = renderToStaticMarkup(createElement(CourtPanel, { state: { ...attached, courtCards: move(attached.courtCards, second, pile) } }))
    expect(both.split('class="court-attached"')).toHaveLength(3)
    expect(both).toContain(`${host}, with ${courtCard(guild).name} and ${courtCard(second).name} attached`)
    // Nothing attached, nothing drawn.
    expect(renderToStaticMarkup(createElement(CourtPanel, { state: campaign }))).not.toContain('court-attached')
  })

  it('a lore card dealt into the Court is drawn with its lore art', () => {
    expect(courtArt('lore10', base)).toMatch(/game-assets\/lore\/lore10\.webp$/)
  })

  it('the Imperial Council has two faces, with the Empire\'s cards, and the game says which is up', () => {
    expect(campaignState(campaign).council).toBe('in session')
    expect(courtArt('aid01', campaign)).toMatch(/game-assets\/empire\/aid01a\.webp$/)
    const decided = withCampaignState(campaign, { ...campaignState(campaign), council: 'decided' })
    expect(courtArt('aid01', decided)).toMatch(/game-assets\/empire\/aid01b\.webp$/)
  })
})
