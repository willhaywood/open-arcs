/**
 * Every Ask the engine can produce is drawn by some surface.
 *
 * This is the check the three worst UI bugs so far could not have survived. All three had the same
 * shape — the engine produced a valid Ask and nothing on screen would draw it — and none of them
 * can fail an engine test, because the engine is correct in every case:
 *
 *   - Railgun Arrays assigned a hit before dice existed. The panel hid `battle/hit` believing the
 *     battle window owned it; the window required a roll it did not have. The game stopped dead.
 *   - The reroll was offered as text with the dice nowhere on screen.
 *   - Ancient Holdings' slot was returned by the engine and drawn by nobody.
 *
 * The invariant is stated over **real play** rather than a list of known action types, because a
 * list is exactly what failed: both components had one, they disagreed, and no list can contain a
 * type nobody thought of. Games are played to a depth that reaches battles, raids, preludes and the
 * expansion cards, and every Ask along the way must have an owner.
 *
 * When this fails, the fix is to claim the action type in `src/surfaces.ts` for whichever surface
 * should draw it — and then actually make that surface draw it.
 */

import { campaignOptions, fatesForSeats } from '@arcs/campaign'
import { applyExternal, loadGame, startGame } from '@arcs/engine'
import type { Action, Continue, FactionId, NewGameOptions, RuleResult } from '@arcs/engine'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { preludeTiles } from '../src/prelude-tiles.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

// The app's own registry, so the sweep plays under the modules the app plays under.
const registry = gameRegistry()
type Ask = Extract<Continue, { kind: 'ask' }>

/** A description precise enough to act on when this fails. */
const describeAsk = (a: Ask): string =>
  `${a.faction} — "${a.prompt ?? ''}" [${[...new Set(a.actions.map((x) => x.type))].join(', ')}]`

/** The Prelude's actions that are on no tile, or on more than one. */
function notOnATile(r: RuleResult, ask: Ask): string[] {
  const drawn = preludeTiles(r.state, ask.faction as FactionId, ask.actions).flatMap((t) => t.choices.map((c) => c.action))
  return ask.actions
    .filter((a) => a.type !== 'turn/prelude-done' && a.type !== 'turn/prelude-arrange')
    .filter((a) => drawn.filter((d) => d === a).length !== 1)
    .map((a) => `no tile for ${a.type}: ${String(a['label'])}`)
}

/**
 * Play a game, claiming every Ask against the table.
 *
 * The picker prefers *substantive* actions over escapes, so games reach real decisions rather than
 * skipping to the end — a sweep that passes by cancelling everything would prove nothing. It varies
 * its choice by seed so different seeds explore different branches.
 */
function sweep(options: NewGameOptions, steps: number, pick: (a: Ask, i: number) => Action): string[] {
  const orphans: string[] = []
  let r: RuleResult = startGame(options, registry)
  for (let i = 0; i < steps; i++) {
    if (r.continue.kind !== 'ask') break
    const ask = r.continue
    const surface = surfaceFor(ask)
    if (surface === undefined) orphans.push(describeAsk(ask))
    // Claiming an ask is not drawing it: the Prelude claimed four lore actions and drew none.
    if (surface === 'prelude') orphans.push(...notOnATile(r, ask))
    const chosen = pick(ask, i)
    try {
      r = applyExternal(r, chosen, registry)
    } catch {
      break
    }
  }
  return orphans
}

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

/**
 * The sweep's answer at a Summit's floor or over a deal of three actions, or undefined anywhere
 * else.
 *
 * Passing is the only way a Summit ends, and the picker below takes it for an escape and never
 * would: every game with an Event in it would spend the rest of its steps dealing. So the floor
 * passes two times in three. The mix is hashed and not a stride, because a Summit's questions
 * come round in a fixed cycle and a stride that divides it gives the same answer every time.
 *
 * A deal is offered once three of its actions could be taken back. Left to the picker it grows
 * to its limit every time, since most of what it is offered is something more to add, and a
 * question about a full deal is the dearest in the game: every action in it is checked for
 * whether the rest would stand without it.
 */
function atTheFloor(ask: Ask, seed: number, i: number): Action | undefined {
  const offer = ask.actions.find((a) => a.type === 'campaign/summit-propose')
  if (offer !== undefined && ask.actions.filter((a) => a.type === 'campaign/summit-unadd').length >= 3) return offer
  const pass = ask.actions.find((a) => a.type === 'campaign/summit-pass')
  if (pass === undefined) return undefined
  let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
  return ((x ^ (x >>> 15)) >>> 0) % 3 === 0 ? undefined : pass
}

describe('the campaign\'s own asks', () => {
  /*
   * The sweep below plays campaign games, but some of these come up once in many games (a regent
   * with nothing to give and no agents; too few Weapons to go round), and some share an ask with a
   * sibling that would carry it alone. So each is checked by itself.
   */
  const lone = (type: string) => surfaceFor({ kind: 'ask', faction: 'red', actions: [{ type }] })

  it('each has its surface, whichever of an ask\'s options is left standing', () => {
    for (const type of [
      'campaign/policy-enforce',
      'campaign/policy-switch',
      'campaign/imperial-action',
      'campaign/quorum-pass',
      'campaign/policy-leave',
      'campaign/collect',
      'campaign/expel',
      'campaign/forgive',
      'campaign/arm',
      'campaign/leave-empire',
      'campaign/first-regent',
      'campaign/council-crises',
      'campaign/council-edicts',
      'campaign/council-steal',
      'campaign/council-steal-done',
      'campaign/fiasco-discard',
      'campaign/intrigue-place',
      'campaign/league-gain',
      'campaign/chaos-join',
      'campaign/vault',
    ]) {
      expect(lone(type), type).toBe('modal')
    }
    for (const type of ['campaign/place', 'campaign/escort', 'campaign/requisition', 'campaign/parade-place']) {
      expect(lone(type), type).toBe('map')
    }
    // The Summit is one dialog from the call to the last pass.
    for (const type of [
      'campaign/summit-call',
      'campaign/summit-return',
      'campaign/summit-petition',
      'campaign/summit-leave',
      'campaign/summit-revive',
      'campaign/summit-negotiate',
      'campaign/summit-force',
      'campaign/summit-deal',
      'campaign/summit-pass',
      'campaign/summit-add',
      'campaign/summit-unadd',
      'campaign/summit-propose',
      'campaign/summit-drop',
      'campaign/summit-accept',
      'campaign/summit-refuse',
      'campaign/summit-consent',
      'campaign/summit-withhold',
      'campaign/summit-allow',
      'campaign/summit-forbid',
      'campaign/summit-export',
    ]) {
      expect(lone(type), type).toBe('summit')
    }
    // An event's stop: the one option is to go on, and the panel is what the step did.
    expect(lone('campaign/event-continue')).toBe('event')
    expect(lone('campaign/mirror')).toBe('hand')
    // The Steward's Bargain picks a court card, so it is drawn as the cards.
    expect(lone('campaign/bargain')).toBe('shelf')
    // So does the Advocate's Recover.
    expect(lone('campaign/recover')).toBe('shelf')
    // The Caretaker's Golems: spent in the Prelude, their actions on the map or in a modal, and
    // the rival a released one goes to. A sweep seldom reaches them; few Golems ever wake.
    expect(lone('campaign/golem-spend')).toBe('prelude')
    for (const type of ['campaign/golem-warrior', 'campaign/golem-repair', 'campaign/golem-seek', 'campaign/unstable-repair']) {
      expect(lone(type), type).toBe('map')
    }
    for (const type of ['campaign/golem-harvest', 'campaign/golem-place']) {
      expect(lone(type), type).toBe('modal')
    }
    // Stone-Speakers' questions on a declaration: end the turn, then which Golems to take.
    for (const type of ['campaign/stone-end', 'campaign/stone-take']) {
      expect(lone(type), type).toBe('modal')
    }
    // The Partisan: Informants' Spy is a modal, and the seize by Provoking Outrage is the hand's.
    for (const type of ['campaign/spy-give', 'campaign/spy-return']) {
      expect(lone(type), type).toBe('modal')
    }
    expect(lone('campaign/partisan-seize')).toBe('hand')
    // Kept for Act II, its People's Hero: which Outrage to clear, drawn as the player's Outrage.
    expect(lone('campaign/hero-clear')).toBe('modal')
    // The Advocate's Demand: the rivals' Guild cards, then the answer of the rival it is of.
    for (const type of ['campaign/advocate-name', 'campaign/advocate-give', 'campaign/advocate-keep']) {
      expect(lone(type), type).toBe('modal')
    }
    // What it carries into Act III: a Guildmasters' steal, and Guilds Withdraw's bury.
    for (const type of ['campaign/guildmasters-steal', 'campaign/withdraw-bury']) {
      expect(lone(type), type).toBe('modal')
    }
    // The kept Believer's Set Doctrine: the two sides of the Doctrine card.
    expect(lone('campaign/doctrine')).toBe('modal')
    // The Admiral's Use Imperial Foundries: a ship to replace, or not, at each starport.
    expect(lone('campaign/foundry')).toBe('modal')
    // Setup's drawn fates: which of two Fate cards to keep, drawn as the cards. And the
    // Intermission's fate for Act II, chosen the same way.
    expect(lone('campaign/keep-fate')).toBe('modal')
    expect(lone('campaign/choose-fate')).toBe('modal')
    // The stop between two acts: drawn on the act's screen, and on the strip once that is closed.
    expect(lone('campaign/act-setup')).toBe('strip')
    // And Imperial Officers' Imperial ships moved alone: chosen from and to, then how many, as a move is.
    for (const type of ['campaign/imperial-pick', 'campaign/imperial-move']) {
      expect(lone(type), type).toBe('map')
    }
    // The Blight Speaker's Act II setup, a ship to scrap and a system to place one in, and Spore
    // Ships' Spawn, the system whose Blight spawns: all picked on the map.
    for (const type of ['campaign/blight-speaker-scrap', 'campaign/blight-speaker-replenish', 'campaign/blight-speaker-spawn']) {
      expect(lone(type), type).toBe('map')
    }
    // A new Flagship's system. No fate grants one yet, so no sweep reaches it.
    expect(lone('campaign/flagship-place')).toBe('map')
    // The Flagship's Resettle: two buttons on its board, with the map's hint bar naming the ask,
    // then Build's rings for the city and the starport, and a system for each ship.
    for (const type of ['campaign/flagship-resettle', 'campaign/flagship-keep', 'campaign/flagship-resettle-build', 'campaign/flagship-resettle-ship']) {
      expect(lone(type), type).toBe('map')
    }
    // A Flagship player's builds: the ship is a ring on the Flagship's system, and a slot of the
    // board is lit on their player board, with the map's hint bar naming the ask.
    for (const type of ['campaign/flagship-ship', 'campaign/flagship-build']) {
      expect(lone(type), type).toBe('map')
    }
    // Book of Liberation's Free building, a ring on its system with the Build's other pieces.
    expect(lone('campaign/free-build')).toBe('map')
    // A Flagship's moves: alone, with a fleet or left behind, and the Slipstream Drive's catapult,
    // which the Prelude offers and the map then asks from where to and with what.
    for (const type of ['campaign/flagship-pick', 'campaign/flagship-move', 'campaign/flagship-along']) {
      expect(lone(type), type).toBe('map')
    }
    expect(lone('campaign/slipstream')).toBe('prelude')
    for (const type of ['campaign/slipstream-pick', 'campaign/slipstream-go']) {
      expect(lone(type), type).toBe('map')
    }
    // The Hegemon: Planting Banners in the Prelude; the setup's scrap, as the Blight Speaker's, and
    // Song of the Banner's two calls, a planet with a Banner, on the map.
    expect(lone('campaign/hegemon-plant')).toBe('prelude')
    for (const type of ['campaign/hegemon-scrap', 'campaign/hegemon-spirits', 'campaign/hegemon-bodies']) {
      expect(lone(type), type).toBe('map')
    }
    // The Planet Breaker: Repair Hammer's Fragment and Sycophants' planet, with its Decline, Prepare's
    // planet and a Refugees card's Resettle, on the map; a rival's Decline of a battle before Break
    // World in the battle window, with that battle's own target.
    for (const type of [
      'campaign/planet-breaker-repair',
      'campaign/planet-breaker-sycophants',
      'campaign/planet-breaker-decline',
      'campaign/planet-breaker-prepare',
      'campaign/planet-breaker-resettle',
    ]) {
      expect(lone(type), type).toBe('map')
    }
    expect(lone('campaign/planet-breaker-hold')).toBe('battle')
    // The Overlord's setup: the planet whose Outrage they provoke, with its Decline, on the map.
    for (const type of ['campaign/overlord-outrage', 'campaign/overlord-decline']) {
      expect(lone(type), type).toBe('map')
    }
    // The Redeemer: the order of the Relic Cartel and the scrap, and the scrap, in the question's
    // window, and Rebuke of the Keepers' declaration on the ambition track.
    for (const type of ['campaign/redeemer-cartel-first', 'campaign/redeemer-first', 'campaign/redeemer-scrap']) {
      expect(lone(type), type).toBe('modal')
    }
    expect(lone('campaign/rebuke-declare')).toBe('ambitions')
    // The Pacifist: a Witness turned to Psionic in the Prelude, its declaration on the ambition
    // track, and the Witnesses' moves, alone or with a fleet, on the map.
    expect(lone('campaign/witness-flip')).toBe('prelude')
    expect(lone('campaign/witness-declare')).toBe('ambitions')
    for (const type of ['campaign/witness-pick', 'campaign/witness-move', 'campaign/witness-along']) {
      expect(lone(type), type).toBe('map')
    }
    // The Naturalist's Blight moves the same way, and Seed's system, and what changes its roll.
    for (const move of ['pick', 'move', 'along']) expect(lone(`campaign/blight-${move}`), move).toBe('map')
    for (const step of ['place', 'change', 'nothing']) expect(lone(`campaign/seed-${step}`), step).toBe('map')
    // The Crises to prevent are systems on the map.
    expect(lone('campaign/blight-prevent')).toBe('map')
    // The Survivalist's Bunkers, built and named on the map, and the questions its hint bar asks.
    // The Judge's ships, moved by the holder of Judge's Chosen, and what the Edict asks past the
    // ambition, which is the track's. The Arbiter's gifts are a dialog.
    for (const type of ['judge-pick', 'judge-move', 'judge-along', 'agenda-marker', 'agenda-chosen']) {
      expect(lone(`campaign/${type}`), type).toBe('map')
    }
    expect(lone('campaign/agenda-ambition')).toBe('ambitions')
    expect(lone('campaign/arbiter-give')).toBe('modal')
    for (const type of ['bunker-build', 'bunker-capture', 'bunker-scrap', 'keep-captive', 'release-name', 'release-pass', 'release-return', 'release-outrage']) {
      expect(lone(`campaign/${type}`), type).toBe('map')
    }
    // The Gate Wraith's first gate, what a Catapult that breaks one loses, and the end of Passage
    // Storms' moves, on the map; and the Court card it is attached to, on the shelf.
    for (const type of ['passage-place', 'launch', 'storms-done']) expect(lone(`campaign/${type}`), type).toBe('map')
    expect(lone('campaign/storms-attach')).toBe('shelf')
    // The Conspirator's token, the Guild card that refills the Court, and a Rival's guess, each in
    // the question's window; and the ambition a token goes on, or no refill of theirs, on the track.
    for (const type of ['conspiracy-place', 'conspirator-card', 'foil-guess', 'foil-pass']) expect(lone(`campaign/${type}`), type).toBe('modal')
    for (const type of ['conspirator-box', 'conspirator-draw']) expect(lone(`campaign/${type}`), type).toBe('ambitions')
    // Their Act III's Court token and the ship for Warden's Levy in the question's window, and a
    // Feast Day's Seat city on the map.
    for (const type of ['court-token', 'court-token-none', 'levy']) expect(lone(`campaign/${type}`), type).toBe('modal')
    expect(lone('campaign/feast-seat')).toBe('map')
    // The Caretaker's in Act III: what they scrap at a chapter's end, the Guild card their edict
    // takes and the Golem Golem Worship gives are dialogs, and the city it returns is on the map.
    for (const type of ['consume-lore', 'silence-golem', 'grand-decline', 'sate-guild', 'worship-take']) {
      expect(lone(`campaign/${type}`), type).toBe('modal')
    }
    expect(lone('campaign/worship-city')).toBe('map')
    // The Magnate's in Act III: the Monopoly they scrap at a chapter's end, and Extortion's steal.
    for (const type of ['scrap-monopoly', 'extort']) expect(lone(`campaign/${type}`), type).toBe('modal')
    // The Pacifist's: who gains the last of the Psionic, and Forgive in the Call to Order.
    expect(lone('campaign/rebuke-gain')).toBe('modal')
    for (const type of ['summit-pardon', 'summit-forgive']) expect(lone(`campaign/${type}`), type).toBe('summit')
    // The Peacekeeper's: the Weapon that harm in a cluster at Peace costs, the cluster Empire Balks
    // at Peace turns to War, on the map, and Broker Peace, in the Summit.
    expect(lone('campaign/end-ceasefire')).toBe('modal')
    for (const type of ['balk', 'balk-none']) expect(lone(`campaign/${type}`), type).toBe('map')
    for (const type of ['summit-broker', 'summit-broker-ask', 'summit-broker-answer', 'summit-broker-drop']) {
      expect(lone(`campaign/${type}`), type).toBe('summit')
    }
    // The Steward's in Act III: the ambition for the Sponsored token, on the track; the Policy, the
    // resources Imperial Sponsor and War ask for, in the question's window; what Navy Reprisal
    // does, on the map; and the Imperial Council that Council Insiders flips, on the shelf.
    expect(lone('campaign/sponsor')).toBe('ambitions')
    for (const type of ['authority', 'provided', 'sponsor-pass', 'sponsored-take']) expect(lone(`campaign/${type}`), type).toBe('modal')
    expect(lone('campaign/navy')).toBe('map')
    expect(lone('campaign/insiders-flip')).toBe('shelf')
    // The Pathfinder's in Act III: Pilgrims in the Prelude, each one's move and Use the Portal on
    // the map, with Seek the Portal's ships; and Call to Pilgrimage's card and suit, in the window.
    expect(lone('campaign/pilgrims')).toBe('prelude')
    for (const type of ['pilgrim-move', 'use-portal', 'seek-scrap', 'seek-ship', 'seek-done']) expect(lone(`campaign/${type}`), type).toBe('map')
    for (const type of ['call-discard', 'call-suit']) expect(lone(`campaign/${type}`), type).toBe('modal')
    // The Pirate's: a planet for each Rumor, a Rumor to put an agent on and a Rival's guess at the
    // Haven, on the map; and emptying the Hoard, and what they declare of the Haven, in the window.
    for (const type of ['rumor-place', 'rumor-agent', 'haven-guess']) expect(lone(`campaign/${type}`), type).toBe('map')
    for (const type of ['hoard-spend', 'hoard-place', 'hoard-return', 'haven-declare']) expect(lone(`campaign/${type}`), type).toBe('modal')
    // The Founder's Incite Revolt: the system it rises in, on the map.
    expect(lone('campaign/revolt')).toBe('map')
    // The Warden's Claim Fief: the Court card on the shelf, and the Seat's city on the map.
    expect(lone('campaign/claim-fief')).toBe('shelf')
    // The kept Caretaker's Librarians: the card that refilled the Court, to attach a lore card to or
    // not, and by its Crisis the card to attach Librarians to.
    expect(lone('campaign/librarians-draw')).toBe('shelf')
    expect(lone('campaign/librarians-attach')).toBe('shelf')
    expect(lone('campaign/claim-seat')).toBe('map')
    // The kept Founder's: the marker on the track, as a declaration is, and the Court cards an
    // Armistice and the agents under one go to.
    expect(lone('campaign/commonwealth-mark')).toBe('ambitions')
    // Breaking the Faith's Ideal, which comes off its row, or none.
    for (const type of ['remove-ideal', 'leave-ideals']) expect(lone(`campaign/${type}`), type).toBe('ambitions')
    expect(lone('campaign/armistice-attach')).toBe('shelf')
    expect(lone('campaign/armistice-move')).toBe('shelf')
  })
})

describe('every Ask has a surface that draws it', () => {
  /*
   * Base game and the full expansion, three and four players. The expansion matters most: the lore
   * and leader cards are where new Ask shapes come from, and two of the three bugs above were
   * expansion cards.
   */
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
    /*
     * Two players, which nothing above covered.
     *
     * The 2-player rules are not a subset: the mulligan (rulebook p19) is offered *only* at two, so
     * `turn/mulligan` and `turn/keep-hand` were unclaimed and this sweep could never say so. A
     * reported dead game found it instead — the cost this test exists to avoid paying.
     *
     * With leaders and lore on, because that is the reported configuration and because the draft is
     * where the 2-player setup differs most.
     */
    {
      name: 'leaders and lore, 2 players',
      options: (seed) => ({
        board: 'Board2MixUp2',
        factions: ['red', 'yellow'],
        seed,
        leadersAndLore: { expansion: true, lorePerPlayer: 1 },
      }),
    },
    {
      name: 'base game, 2 players',
      options: (seed) => ({
        board: 'Board2Frontiers',
        factions: ['red', 'yellow'],
        seed,
      }),
    },
    /*
     * The campaign (docs/23). Its setup asks a question the base game never does, and from the
     * first turn the base rules run on a map holding Imperial ships, Blight and Free cities.
     */
    {
      name: 'campaign, 4 players',
      options: (seed) => campaignOptions({ factions: ['red', 'yellow', 'blue', 'white'], seed, fates: fatesForSeats(['red', 'yellow', 'blue', 'white']) }),
    },
    {
      name: 'campaign, 2 players',
      options: (seed) => campaignOptions({ factions: ['red', 'yellow'], seed, fates: fatesForSeats(['red', 'yellow']) }),
    },
    {
      // The Court deck's lore drawn from all 28 cards: the expansion lore's asks need surfaces too.
      name: 'campaign with expansion lore, 3 players',
      options: (seed) => campaignOptions({ factions: ['red', 'yellow', 'blue'], seed, expansionLore: true, fates: fatesForSeats(['red', 'yellow', 'blue']) }),
    },
    {
      // A fate brings cards and asks of its own: the Steward's Bargain, and taxes under its Authority.
      name: 'campaign with a Steward, 3 players',
      options: (seed) =>
        campaignOptions({
          factions: ['red', 'yellow', 'blue'],
          seed,
          fates: fatesForSeats(['red', 'yellow', 'blue'], { [(['red', 'yellow', 'blue'] as const)[seed % 3]!]: 'steward' }),
        }),
    },
    {
      // The Founder's Parade Fleets asks on every declaration, and leaving the Empire asks in turn.
      name: 'campaign with a Founder and a Steward, 4 players',
      options: (seed) => {
        const seats = ['red', 'yellow', 'blue', 'white'] as const
        return campaignOptions({
          factions: [...seats],
          seed,
          fates: fatesForSeats([...seats], { [seats[seed % 4]!]: 'founder', [seats[(seed + 1) % 4]!]: 'steward' }),
        })
      },
    },
    {
      // The Magnate's Merchant League asks on every declaration, and the Magnate may export at a
      // Summit's floor. Its Crisis is a stop of the event's.
      name: 'campaign with a Magnate and a Steward, 3 players',
      options: (seed) => {
        const seats = ['red', 'yellow', 'blue'] as const
        return campaignOptions({
          factions: [...seats],
          seed,
          fates: fatesForSeats([...seats], { [seats[seed % 3]!]: 'magnate', [seats[(seed + 1) % 3]!]: 'steward' }),
        })
      },
    },
    {
      // The Advocate's Recover asks which Court card to attach to, and Guild Overseers closes and
      // opens its holder's Guild card actions as the ambitions stand.
      name: 'campaign with an Advocate and a Founder, 4 players',
      options: (seed) => {
        const seats = ['red', 'yellow', 'blue', 'white'] as const
        return campaignOptions({
          factions: [...seats],
          seed,
          fates: fatesForSeats([...seats], { [seats[seed % 4]!]: 'advocate', [seats[(seed + 1) % 4]!]: 'founder' }),
        })
      },
    },
    {
      // The Caretaker's Golems: Awaken, a Golem spent in any player's Prelude with its action on
      // the map or in a modal, and where a released Golem goes. The Hearth's Crisis is a stop.
      name: 'campaign with a Caretaker and a Magnate, 3 players',
      options: (seed) => {
        const seats = ['red', 'yellow', 'blue'] as const
        return campaignOptions({
          factions: [...seats],
          seed,
          fates: fatesForSeats([...seats], { [seats[seed % 3]!]: 'caretaker', [seats[(seed + 1) % 3]!]: 'magnate' }),
        })
      },
    },
    {
      // The Partisan: Informants' Spy and the rival's card back, and the seize by Provoking Outrage.
      name: 'campaign with a Partisan and a Steward, 4 players',
      options: (seed) => {
        const seats = ['red', 'yellow', 'blue', 'white'] as const
        return campaignOptions({
          factions: [...seats],
          seed,
          fates: fatesForSeats([...seats], { [seats[seed % 4]!]: 'partisan', [seats[(seed + 1) % 4]!]: 'steward' }),
        })
      },
    },
    {
      // The Admiral: Use Imperial Foundries at each Edicts, and Imperial Officers' fleet anywhere.
      name: 'campaign with an Admiral and a Partisan, 3 players',
      options: (seed) => {
        const seats = ['red', 'yellow', 'blue'] as const
        return campaignOptions({
          factions: [...seats],
          seed,
          fates: fatesForSeats([...seats], { [seats[seed % 3]!]: 'admiral', [seats[(seed + 1) % 3]!]: 'partisan' }),
        })
      },
    },
    {
      // The Believer: Teach onto a Guild card, a Faithful card led or followed on either side, and
      // one drawn into a hand by securing the card it is attached to.
      name: 'campaign with a Believer and an Advocate, 4 players',
      options: (seed) => {
        const seats = ['red', 'yellow', 'blue', 'white'] as const
        return campaignOptions({
          factions: [...seats],
          seed,
          fates: fatesForSeats([...seats], { [seats[seed % 4]!]: 'believer', [seats[(seed + 1) % 4]!]: 'advocate' }),
        })
      },
    },
    {
      // Drawn fates: each player keeps one of two at setup, and every seat plays the one it kept.
      name: 'campaign with drawn fates, 4 players',
      options: (seed) => campaignOptions({ factions: ['red', 'yellow', 'blue', 'white'], seed, drawFates: true }),
    },
  ]

  for (const { name, options } of configs) {
    it(`${name} — 40 seeds played deep`, () => {
      const orphans: string[] = []
      for (let seed = 1; seed <= 40; seed++) {
        orphans.push(
          ...sweep(options(seed), 900, (ask, i) => {
            const pass = atTheFloor(ask, seed, i)
            if (pass !== undefined) return pass
            const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
            const pool = real.length > 0 ? real : ask.actions
            return pool[(seed * 7 + i * 13) % pool.length]!
          }),
        )
      }
      // Deduplicated: one unclaimed type shows up on hundreds of Asks and the list should name the
      // problem, not bury it.
      expect([...new Set(orphans)]).toEqual([])
    })
  }

  /*
   * The checked-in interaction saves are the sharper half of this. Each is parked on a card
   * interaction that a human found worth watching, including the exact Railgun position that
   * deadlocked — so they are the Asks most likely to be unusual, and the cheapest possible
   * regression net for the bug this module exists to prevent.
   */
  it('every checked-in lore save resumes on an Ask some surface draws', () => {
    const dir = join(import.meta.dirname, '..', '..', '..', 'saves', 'lore')
    const files = readdirSync(dir).filter((n) => n.endsWith('.json'))
    expect(files.length).toBeGreaterThan(20)

    const orphans: string[] = []
    for (const f of files) {
      const save = JSON.parse(readFileSync(join(dir, f), 'utf8')) as {
        options: NewGameOptions
        journal: string[]
      }
      let r: RuleResult = startGame(save.options, registry)
      // Replaying by hand rather than through `loadGame` so each intermediate Ask is checked too,
      // not only the position the save ends on.
      for (const entry of save.journal) {
        if (r.continue.kind === 'ask' && surfaceFor(r.continue) === undefined) {
          orphans.push(`${f}: ${describeAsk(r.continue)}`)
        }
        const ask = r.continue
        if (ask.kind !== 'ask') break
        const next = ask.actions.find((a) => entry.startsWith(`${a.type}(`))
        if (next === undefined) break
        r = applyExternal(r, next, registry)
      }
      const { result } = loadGame(readFileSync(join(dir, f), 'utf8'), registry)
      if (result.continue.kind === 'ask' && surfaceFor(result.continue) === undefined) {
        orphans.push(`${f} (resume): ${describeAsk(result.continue)}`)
      }
    }
    expect([...new Set(orphans)]).toEqual([])
  })

  it('the Railgun volley — the Ask that deadlocked — is owned by the battle window', () => {
    const dir = join(import.meta.dirname, '..', '..', '..', 'saves', 'lore')
    const { result } = loadGame(
      readFileSync(join(dir, 'lore12-railgun-arrays--volley.json'), 'utf8'),
      registry,
    )
    expect(result.continue.kind).toBe('ask')
    // Not merely "some surface": the battle window specifically, with no roll on the table. That
    // combination is the deadlock exactly — the panel steps aside, so the window must draw it.
    expect(surfaceFor(result.continue)).toBe('battle')
    expect(result.state.lastRoll).toBeUndefined()
  })
})

describe('the Cancel that gives the pip back', () => {
  // `action/back`, offered in place of `action/skip` or `battle/cancel` before an action taken from
  // the pip menu has done anything. A way out like them: it never decides who draws an ask.
  const back: Action = { type: 'action/back', faction: 'red', label: 'Cancel' }
  const ask = (...actions: Action[]): Continue => ({ kind: 'ask', faction: 'red', actions })

  it('leaves an ask to whichever surface draws the rest of it, and alone is the strip\'s', () => {
    for (const type of ['action/influence', 'action/move-pick', 'action/tax-city', 'action/build', 'battle/system', 'battle/roll']) {
      const pick: Action = { type, faction: 'red', slot: 1 }
      expect(surfaceFor(ask(pick, back)), type).toBe(surfaceFor(ask(pick)))
    }
    expect(surfaceFor(ask(back))).toBe('strip')
  })
})
