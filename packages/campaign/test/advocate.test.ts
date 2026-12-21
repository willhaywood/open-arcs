/**
 * The Advocate (Fate 4, Act I).
 *
 * The Advocate's setup is two cards, Guild Investigators and Guild Overseers. Investigators'
 * Recover, taken in place of a Move, attaches the top Guild card of the Court discard pile to a
 * Court card with no agents, and whoever secures that card takes both. Overseers lets its holder
 * use the actions on Guild cards only while they place first or second in a declared ambition.
 * The objective starts at 18 and moves only while the Advocate has Overseers: 3 for each Prelude
 * action of a Guild card that discards itself, and 2 for each Recover.
 */

import {
  Continue as C,
  CourtPile,
  GUILD_INVESTIGATORS,
  GUILD_OVERSEERS,
  Location,
  RESOURCES,
  SILVER_TONGUES,
  advance,
  altsFor,
  applyExternal,
  attachedTo,
  contentsOf,
  courtCard,
  guildPreludes,
  hasGuild,
  locationOf,
  move,
  parseFigureId,
  replayGame,
  spendable,
  startGame,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ADVOCATE_OBJECTIVE,
  CAMPAIGN_GUILDS,
  CAMPAIGN_HOOKS,
  COUNCIL_SLOT,
  FATE,
  FATES,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  objectiveOf,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { departEnvoys } from '../src/court.js'
import { actOneOver, atActTwo } from './act-one.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })

const options = (players: number, seed: number, fates: Partial<Record<FactionId, FateId>> = {}) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), fates) })

function afterSetup(seed: number, players = 3, fates: Partial<Record<FactionId, FateId>> = {}): RuleResult {
  let r = startGame(options(players, seed, fates), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** A three-player game after setup. Yellow is the Advocate; red is the First Regent. */
const set = (seed = 5): GameState => afterSetup(seed, 3, { yellow: 'advocate' }).state

const run = (state: GameState, action: Action): RuleResult => advance(stoppable(state), action, registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const prompt = (r: RuleResult): string => (r.continue.kind === 'ask' ? (r.continue.prompt ?? '') : '')
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return advance(r.state, pick, registry)
}
const marker = (r: RuleResult | GameState, f: FactionId = 'yellow'): number | undefined =>
  objectiveOf('state' in r ? r.state : r, f)

const cardIn = (state: GameState, slot: number): string | undefined => contentsOf(state.courtCards, CourtPile.slot(slot))[0]

/** A campaign Guild card from the deck, the `n`th from the top. */
const deckGuild = (state: GameState, n = 0): string =>
  contentsOf(state.courtCards, CourtPile.deck()).filter((id) => (CAMPAIGN_GUILDS as readonly string[]).includes(id))[n]!

/** `ids` discarded from wherever they are, in order, so the last is the pile's top. */
const discarding = (state: GameState, ...ids: string[]): GameState => ({
  ...state,
  courtCards: ids.reduce((t, id) => move(t, id, CourtPile.discard()), state.courtCards),
})

/** `card` moved from wherever it is into `faction`'s secured cards. */
const giving = (state: GameState, faction: FactionId, card: string): GameState => ({
  ...state,
  courtCards: move(state.courtCards, card, CourtPile.secured(faction)),
})

/** `n` of `faction`'s agents onto court slot `slot`. */
function agentsTo(state: GameState, faction: FactionId, slot: number, n = 1): GameState {
  let figures = state.figures
  const agents = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent')
  for (const id of agents.slice(0, n)) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}

/**
 * Tyrant declared, with `captives` agents of a rival held by each player named: the simplest
 * standing to set, since nobody starts with a captive.
 */
function standing(state: GameState, captives: Partial<Record<FactionId, number>>, low = 2): GameState {
  let figures = state.figures
  for (const [f, n] of Object.entries(captives) as [FactionId, number][]) {
    const of = state.factions.find((o) => o !== f)!
    const agents = contentsOf(figures, Location.reserve(of)).filter((id) => parseFigureId(id).piece === 'Agent')
    for (const id of agents.slice(0, n)) figures = move(figures, id, Location.captives(f))
  }
  return { ...state, figures, declared: [{ ambition: 'Tyrant', marker: { high: 3, low }, round: 1 }] }
}

/** The Advocate placing first in Tyrant, so Guild Overseers allows them their Guild cards. */
const allowed = (state: GameState): GameState => standing(state, { yellow: 1 })

/** The Advocate's Move menu, and the Recover on it if one is offered. */
const moveMenu = (state: GameState): RuleResult => run(state, { type: 'action/take', faction: 'yellow', action: 'Move', then: STOP })
const recoverIn = (r: RuleResult): Action | undefined =>
  asked(r).find((a) => a.type === 'action/guild-alt' && a['alt'] === 'recover')

/** Recover taken through a real Move: the alternative chosen, then the card to attach to. */
function recover(state: GameState, slot: number): RuleResult {
  const menu = moveMenu(state)
  const take = recoverIn(menu)
  if (take === undefined) throw new Error(`Recover is not offered: ${labels(menu).join(' | ')}`)
  const ask = advance(menu.state, take, registry)
  const onto = asked(ask).find((a) => a.type === 'campaign/recover' && a['slot'] === slot)
  if (onto === undefined) throw new Error(`slot ${slot} is not offered: ${labels(ask).join(' | ')}`)
  return advance(ask.state, onto, registry)
}

/** A Guild card's Prelude action, as the Prelude menu builds it. */
function preludeOf(state: GameState, faction: FactionId, card: string): Action {
  const g = guildPreludes(state, faction).find((o) => o.card === card)
  if (g === undefined) throw new Error(`${card} has no Prelude action on offer`)
  return { ...g, type: 'turn/prelude-guild', ability: g.kind, faction, suit: 'Administration', pips: 2 }
}

// --- setup -------------------------------------------------------------------------------------

describe('the Advocate\'s setup', () => {
  it('the Advocate is the fourth fate built, and it is Fate Set 4', () => {
    expect(FATES.slice(0, 4)).toEqual(['steward', 'founder', 'magnate', 'advocate'])
    // The table's summary of what moves the marker is the web app's to check (`fates.test.ts`).
    expect(FATE.advocate).toMatchObject({
      name: 'Advocate',
      objective: 'Prove Yourself to the Overseers',
      set: 4,
      cards: [GUILD_INVESTIGATORS, GUILD_OVERSEERS],
    })
  })

  it('gains Guild Investigators and Guild Overseers, and starts a regent like everyone', () => {
    const state = set()
    expect(contentsOf(state.courtCards, CourtPile.secured('yellow'))).toEqual([GUILD_INVESTIGATORS, GUILD_OVERSEERS])
    expect(campaignState(state).regents).toEqual(['red', 'yellow', 'blue'])
    expect(state.log).toEqual(
      expect.arrayContaining([
        'yellow is the Advocate: Prove Yourself to the Overseers',
        'yellow gained Guild Investigators and Guild Overseers',
        'yellow\'s objective marker starts at 18',
      ]),
    )
  })

  it('the objective marker starts at 18 at two, three or four players', () => {
    for (const players of [2, 3, 4]) {
      expect(ADVOCATE_OBJECTIVE[players]).toBe(18)
      expect(marker(afterSetup(3, players, { yellow: 'advocate' }))).toBe(18)
    }
  })

  it('sits beside the other three fates: each sets up its own', () => {
    const state = afterSetup(5, 4, { red: 'steward', yellow: 'advocate', blue: 'founder', white: 'magnate' }).state
    expect(campaignState(state).objectives).toEqual({ red: 14, yellow: 18, blue: 14, white: 10 })
    expect(hasGuild(state, 'yellow', GUILD_OVERSEERS)).toBe(true)
  })

  it('a game without the Advocate has neither card', () => {
    const state = afterSetup(5, 3).state
    expect(locationOf(state.courtCards, GUILD_INVESTIGATORS)).toBeUndefined()
    expect(locationOf(state.courtCards, GUILD_OVERSEERS)).toBeUndefined()
  })
})

// --- Guild Overseers ---------------------------------------------------------------------------

describe('Guild Overseers', () => {
  const may = (state: GameState, f: FactionId): boolean | undefined => CAMPAIGN_HOOKS.mayUseGuildActions!(state, f)

  it('closes its holder\'s Guild card actions while no ambition is declared', () => {
    const state = giving(set(), 'yellow', 'bc02')
    expect(state.declared).toEqual([])
    expect(may(state, 'yellow')).toBe(false)
    expect(guildPreludes(state, 'yellow')).toEqual([])
    expect(altsFor(state, 'yellow', 'Build').map((a) => a.id)).not.toContain('manufacture')
  })

  it('opens them while its holder is first, tied for first, or second alone in a declared ambition', () => {
    const state = giving(set(), 'yellow', 'bc02')
    expect(may(standing(state, { yellow: 2 }), 'yellow')).toBe(true)
    expect(may(standing(state, { yellow: 1, red: 1 }), 'yellow')).toBe(true)
    expect(may(standing(state, { yellow: 1, red: 2 }), 'yellow')).toBe(true)
    const open = standing(state, { yellow: 1, red: 2 })
    expect(guildPreludes(open, 'yellow').map((g) => g.card)).toContain('bc02')
    expect(altsFor(open, 'yellow', 'Build').map((a) => a.id)).toContain('manufacture')
  })

  it('keeps them closed for third place, a tie for second, or none of what the ambition counts', () => {
    const state = set()
    expect(may(standing(state, { red: 2, blue: 1 }), 'yellow')).toBe(false)
    expect(may(standing(state, { red: 2, blue: 1, yellow: 1 }), 'yellow')).toBe(false)
    expect(may(standing(state, { red: 3, blue: 2, yellow: 1 }), 'yellow')).toBe(false)
  })

  it('second place in an ambition that pays it nothing is still second place', () => {
    expect(may(standing(set(), { red: 2, yellow: 1 }, 0), 'yellow')).toBe(true)
  })

  it('limits only its holder, and nobody once it is gone', () => {
    const state = giving(set(), 'red', 'bc02')
    expect(may(state, 'red')).toBeUndefined()
    expect(guildPreludes(state, 'red').map((g) => g.card)).toContain('bc02')
    const without = discarding(giving(set(), 'yellow', 'bc02'), GUILD_OVERSEERS)
    expect(may(without, 'yellow')).toBeUndefined()
    expect(guildPreludes(without, 'yellow').map((g) => g.card)).toContain('bc02')
  })

  it('closes Guild Investigators\' Recover with the rest', () => {
    const state = discarding(set(), deckGuild(set()))
    expect(recoverIn(moveMenu(state))).toBeUndefined()
    expect(recoverIn(moveMenu(allowed(state)))).toBeDefined()
  })
})

// --- Guild Investigators: Recover --------------------------------------------------------------

describe('Recover', () => {
  /** The Advocate allowed their cards, with one Guild card in the Court discard. */
  const ready = (): { state: GameState; card: string } => {
    const card = deckGuild(set())
    return { state: allowed(discarding(set(), card)), card }
  }

  it('is offered on Move with a Guild card discarded, and asks which Court card to attach it to', () => {
    const { state, card } = ready()
    const take = recoverIn(moveMenu(state))!
    expect(String(take['label'])).toContain('Recover')
    const ask = advance(moveMenu(state).state, take, registry)
    expect(prompt(ask)).toBe(`Recover: attach ${courtCard(card).name} to a Court card with no agents`)
    // The Council is a card in the Court like the row's, and nobody has an agent anywhere yet.
    expect(asked(ask).filter((a) => a.type === 'campaign/recover').map((a) => a['slot'])).toEqual([COUNCIL_SLOT, 1, 2, 3, 4])
    expect(labels(ask)).toContain(`Attach ${courtCard(card).name} to ${courtCard(cardIn(state, 2)!).name}`)
    expect(labels(ask).at(-1)).toBe('Cancel')
  })

  it('leaves out a card with agents on it or a card already attached', () => {
    const { state } = ready()
    const ask = advance(moveMenu(agentsTo(state, 'red', 2)).state, recoverIn(moveMenu(agentsTo(state, 'red', 2)))!, registry)
    expect(asked(ask).filter((a) => a.type === 'campaign/recover').map((a) => a['slot'])).toEqual([COUNCIL_SLOT, 1, 3, 4])
  })

  it('attaches the card above the one chosen, and advances the objective 2', () => {
    const { state, card } = ready()
    const host = cardIn(state, 2)!
    const r = recover(state, 2)
    expect(attachedTo(r.state, 2)).toBe(card)
    expect(cardIn(r.state, 2)).toBe(host)
    expect(contentsOf(r.state.courtCards, CourtPile.discard())).not.toContain(card)
    expect(marker(r)).toBe(16)
    expect(r.state.log).toEqual(
      expect.arrayContaining([
        `yellow recovered ${courtCard(card).name} and attached it to ${courtCard(host).name}`,
        'yellow advanced their objective 2 for Recover: 16 to go',
      ]),
    )
  })

  it('takes the topmost Guild card, past a Vox card discarded after it', () => {
    const { state } = ready()
    const later = deckGuild(state, 1)
    const vox = contentsOf(state.courtCards, CourtPile.deck()).find((id) => courtCard(id).kind === 'vox')!
    const r = recover(discarding(state, later, vox), 3)
    expect(attachedTo(r.state, 3)).toBe(later)
  })

  it('may be attached to the Council, even Decided', () => {
    const { state, card } = ready()
    const decided: GameState = { ...state, ext: { ...state.ext, campaign: { ...campaignState(state), council: 'decided' } } }
    const r = recover(decided, COUNCIL_SLOT)
    expect(attachedTo(r.state, COUNCIL_SLOT)).toBe(card)
  })

  it('cancelled, attaches nothing and advances nothing', () => {
    const { state } = ready()
    const menu = moveMenu(state)
    const r = choose(advance(menu.state, recoverIn(menu)!, registry), 'Cancel')
    expect([0, 1, 2, 3, 4].map((n) => attachedTo(r.state, n))).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect(marker(r)).toBe(18)
  })

  it('is not offered with nothing to attach, or nowhere to attach it', () => {
    expect(recoverIn(moveMenu(allowed(set())))).toBeUndefined()
    let full = ready().state
    for (const slot of [COUNCIL_SLOT, 1, 2, 3, 4]) full = agentsTo(full, 'blue', slot)
    expect(recoverIn(moveMenu(full))).toBeUndefined()
  })

  it('advances nothing once the Advocate has lost Guild Overseers, and is open to them then', () => {
    const { state, card } = ready()
    const without = discarding(state, GUILD_OVERSEERS)
    // Overseers is now the top Guild card of the discard, so it is the one recovered.
    const r = recover({ ...without, declared: [] }, 1)
    expect(attachedTo(r.state, 1)).toBe(GUILD_OVERSEERS)
    expect(contentsOf(r.state.courtCards, CourtPile.discard())).toContain(card)
    expect(marker(r)).toBe(18)
  })

  it('refuses a slot it would not offer', () => {
    const { state } = ready()
    expect(() => run(agentsTo(state, 'red', 2), { type: 'campaign/recover', faction: 'yellow', slot: 2, then: STOP })).toThrow(
      'a card cannot be attached in court slot 2',
    )
  })
})

// --- attached cards in the Court ---------------------------------------------------------------

describe('a card attached in the Court', () => {
  /** A Guild card attached to the card in `slot` by a real Recover. */
  const attached = (slot: number): { state: GameState; card: string } => {
    const card = deckGuild(set())
    const state = recover(allowed(discarding(set(), card)), slot).state
    return { state: { ...state, declared: [] }, card }
  }

  it('goes with the card it is attached to, to whoever secures that card', () => {
    const { state, card } = attached(2)
    const host = cardIn(state, 2)!
    const r = run(agentsTo(state, 'blue', 2), { type: 'action/secure', faction: 'blue', slot: 2, then: STOP })
    expect(hasGuild(r.state, 'blue', card)).toBe(true)
    if (courtCard(host).kind === 'guild') expect(hasGuild(r.state, 'blue', host)).toBe(true)
    expect(attachedTo(r.state, 2)).toBeUndefined()
    expect(r.state.log).toContain(`blue also took ${courtCard(card).name}, attached to it`)
  })

  it('goes to whoever secures the Council, which stays where it is', () => {
    const { state, card } = attached(COUNCIL_SLOT)
    const r = run(agentsTo(state, 'red', COUNCIL_SLOT), { type: 'action/secure', faction: 'red', slot: COUNCIL_SLOT, then: STOP })
    expect(hasGuild(r.state, 'red', card)).toBe(true)
    expect(cardIn(r.state, COUNCIL_SLOT)).toBe(cardIn(state, COUNCIL_SLOT))
    expect(attachedTo(r.state, COUNCIL_SLOT)).toBeUndefined()
  })

  it('goes with a lore card taken from the Court', () => {
    const { state, card } = attached(1)
    // A lore card from the deck in slot 1, under the attached card.
    const lore = contentsOf(state.courtCards, CourtPile.deck()).find((id) => courtCard(id).kind === 'lore')!
    let courtCards = move(state.courtCards, cardIn(state, 1)!, CourtPile.deck())
    courtCards = move(courtCards, lore, CourtPile.slot(1))
    const r = run(agentsTo({ ...state, courtCards }, 'blue', 1), { type: 'action/secure', faction: 'blue', slot: 1, then: STOP })
    expect(r.state.lores['blue']).toContain(lore)
    expect(hasGuild(r.state, 'blue', card)).toBe(true)
  })

  it('slides down in its place when a Crisis buries the card, and the agents on it stay', () => {
    const { state, card } = attached(3)
    const host = cardIn(state, 3)!
    const stood = agentsTo(state, 'red', 3, 2)
    const r = run(stood, { type: 'campaign/bury-slot', slot: 3, then: STOP })
    expect(cardIn(r.state, 3)).toBe(card)
    expect(attachedTo(r.state, 3)).toBeUndefined()
    expect(contentsOf(r.state.courtCards, CourtPile.deck()).at(-1)).toBe(host)
    expect(contentsOf(r.state.figures, Location.court(3))).toHaveLength(2)
    expect(r.state.log).toContain(`${courtCard(card).name}, attached to the card that left, slid down in its place`)
  })

  it('a buried card with nothing attached is replaced from the deck, and its agents go home', () => {
    const state = agentsTo(set(), 'red', 3, 2)
    const top = contentsOf(state.courtCards, CourtPile.deck())[0]!
    const r = run(state, { type: 'campaign/bury-slot', slot: 3, then: STOP })
    expect(cardIn(r.state, 3)).toBe(top)
    expect(contentsOf(r.state.figures, Location.court(3))).toEqual([])
  })

  it('slides down when Guild Envoys Depart buries the card at two players', () => {
    const card = deckGuild(afterSetup(5, 2, { yellow: 'advocate' }).state)
    const two = recover(allowed(discarding(afterSetup(5, 2, { yellow: 'advocate' }).state, card)), 1).state
    const host = cardIn(two, 1)!
    const after = departEnvoys(two)
    if (courtCard(host).kind === 'guild') {
      expect(cardIn(after, 1)).toBe(card)
      expect(attachedTo(after, 1)).toBeUndefined()
    } else {
      // A Vox card is not buried by the edict, and the card stays attached to it.
      expect(attachedTo(after, 1)).toBe(card)
    }
  })

  it('may be recovered onto again once the card it slid into has gone', () => {
    const { state } = attached(3)
    const slid = run(state, { type: 'campaign/bury-slot', slot: 3, then: STOP }).state
    const next = deckGuild(slid)
    const r = recover(allowed(discarding(slid, next)), 3)
    expect(attachedTo(r.state, 3)).toBe(next)
  })
})

// --- Prove Yourself to the Overseers -----------------------------------------------------------

describe('Prove Yourself to the Overseers', () => {
  it('a Guild card\'s Prelude action that discards the card advances it 3', () => {
    const state = allowed(giving(set(), 'yellow', 'bc02'))
    const r = run(state, preludeOf(state, 'yellow', 'bc02'))
    expect(contentsOf(r.state.courtCards, CourtPile.discard())).toContain('bc02')
    expect(marker(r)).toBe(15)
    expect(r.state.log).toContain('yellow advanced their objective 3 for a Guild card that discarded itself: 15 to go')
  })

  it('so does discarding one for nothing, where what it does is not on offer', () => {
    // Gatekeepers with no ship in reserve: "you may discard this to place 1 ship in each gate".
    let state = allowed(giving(set(), 'yellow', 'bc08'))
    let figures = state.figures
    for (const id of contentsOf(figures, Location.reserve('yellow'))) {
      if (id.startsWith('yellow/Ship/')) figures = move(figures, id, Location.scrap())
    }
    state = { ...state, figures }
    const plain = preludeOf(state, 'yellow', 'bc08')
    expect(plain['ability']).toBe('discard-card')
    const r = run(state, plain)
    expect(contentsOf(r.state.courtCards, CourtPile.discard())).toContain('bc08')
    expect(marker(r)).toBe(15)
  })

  it('so does Lattice Spies\' seize, which discards the card in the Prelude', () => {
    const state = allowed(giving(set(), 'yellow', 'bc16'))
    const r = run(state, { type: 'turn/lattice-seize', faction: 'yellow', pips: 2, suit: 'Administration' })
    expect(r.state.seized).toBe('yellow')
    expect(marker(r)).toBe(15)
  })

  it('a Prelude action that keeps its card advances nothing: Silver-Tongues finding the resource gone', () => {
    const state = allowed(giving(set(), 'yellow', SILVER_TONGUES))
    const gone = RESOURCES.find((r) => !spendable(state, 'blue').includes(r))!
    const steal: Action = {
      type: 'turn/prelude-guild',
      ability: 'silver-tongues-resource',
      kind: 'silver-tongues-resource',
      card: SILVER_TONGUES,
      rival: 'blue',
      resource: gone,
      faction: 'yellow',
      suit: 'Administration',
      pips: 2,
    }
    const r = run(state, steal)
    expect(hasGuild(r.state, 'yellow', SILVER_TONGUES)).toBe(true)
    expect(marker(r)).toBe(18)
  })

  it('a rival\'s Prelude action moves no marker', () => {
    const state = allowed(giving(set(), 'blue', 'bc02'))
    const r = run(state, preludeOf(state, 'blue', 'bc02'))
    expect(contentsOf(r.state.courtCards, CourtPile.discard())).toContain('bc02')
    expect(marker(r)).toBe(18)
  })

  it('neither step advances it in Act II, where a kept Advocate has another objective card', () => {
    const prelude = { ...allowed(giving(set(), 'yellow', 'bc02')), act: 2 }
    const r = run(prelude, preludeOf(prelude, 'yellow', 'bc02'))
    expect(contentsOf(r.state.courtCards, CourtPile.discard())).toContain('bc02')
    expect(marker(r)).toBe(18)

    const card = deckGuild(set())
    const recovered = recover({ ...allowed(discarding(set(), card)), act: 2 }, 2)
    expect(attachedTo(recovered.state, 2)).toBe(card)
    expect(marker(recovered)).toBe(18)
  })

  it('advances nothing once the Advocate has lost Guild Overseers', () => {
    const state = discarding(giving(set(), 'yellow', 'bc02'), GUILD_OVERSEERS)
    const r = run(state, preludeOf(state, 'yellow', 'bc02'))
    expect(contentsOf(r.state.courtCards, CourtPile.discard())).toContain('bc02')
    expect(marker(r)).toBe(18)
  })

  it('stops at 0, where the objective is complete', () => {
    let state = allowed(giving(set(), 'yellow', 'bc02'))
    state = { ...state, ext: { ...state.ext, campaign: { ...campaignState(state), objectives: { yellow: 2 } } } }
    const r = run(state, preludeOf(state, 'yellow', 'bc02'))
    expect(marker(r)).toBe(0)
    expect(r.state.log).toContain('yellow completed their objective')
  })
})

// --- whole games -------------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

/**
 * A player who answers at random, declares when it can, and takes the Advocate's actions when
 * offered. They influence and secure a Court card with a card attached to it before any other,
 * which random play rarely does on its own.
 */
function advocate(ask: { actions: readonly Action[] }, seed: number, i: number, state: GameState): Action {
  const roll = (n: number, salt: number): number => {
    let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
    return ((x ^ (x >>> 15)) >>> 0) % n
  }
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const recovering = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'recover')
  if (recovering !== undefined && roll(2, 1) === 0) return recovering
  const onto = of('campaign/recover')
  if (onto.length > 0) return onto[roll(onto.length, 2)]!
  const prelude = of('turn/prelude-guild')
  if (prelude.length > 0) return prelude[roll(prelude.length, 5)]!
  // Work the Court, where the Guild cards are: secure what can be, influence often.
  const carries = (a: Action): boolean =>
    (state.courtCards.contents.get(CourtPile.attached(a['slot'] as number)) ?? []).length > 0
  const secure = of('action/secure')
  const carrying = secure.find(carries)
  if (carrying !== undefined) return carrying
  if (secure.length > 0) return secure[roll(secure.length, 6)]!
  const influence = of('action/influence')
  const towards = influence.find(carries)
  if (towards !== undefined) return towards
  if (influence.length > 0 && roll(2, 7) === 0) return influence[roll(influence.length, 9)]!
  const call = of('campaign/summit-call')[0]
  if (call !== undefined) return of('action/skip')[0] ?? call
  const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
  const pool = roll(5, 8) !== 0 && real.length > 0 ? real : ask.actions
  return (
    of('campaign/mirror')[0] ??
    (roll(2, 10) === 0 ? of('ambition/declare')[0] : undefined) ??
    pool[(seed * 7 + i * 13) % pool.length]!
  )
}

describe('whole games with an Advocate', () => {
  it('the marker only moves down, by 3 or 2, only while Overseers is held; every save replays', () => {
    const seen = { recovered: 0, preludes: 0, secured: 0 }

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 8; seed++) {
        const holder = SEATS[seed % players]!
        const fates = { [holder]: 'advocate' as const }
        const o = options(players, seed, fates)
        let r = afterSetup(seed, players, fates)
        let now = ADVOCATE_OBJECTIVE[players]!
        const cards = r.state.courtCards.at.size

        for (let i = 0; i < 9000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const before = r.state
          r = applyExternal(r, advocate(ask, seed, i, before), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's
          const { state } = r

          // Every card is somewhere, once: an attached card is in a pile of its own.
          expect(state.courtCards.at.size).toBe(cards)
          // Every player has a marker. The Advocate's never climbs, and moves by what the card says.
          expect(Object.keys(campaignState(state).objectives).sort()).toEqual([...state.factions].sort())
          const at = objectiveOf(state, holder)!
          expect(at).toBeGreaterThanOrEqual(0)
          expect(at).toBeLessThanOrEqual(now)
          if (at < now) {
            expect(hasGuild(before, holder, GUILD_OVERSEERS)).toBe(true)
            // 3 or 2, or less where it stops at 0.
            expect(at === 0 ? now - at <= 3 : [2, 3].includes(now - at)).toBe(true)
          }
          now = at
          // At most one card above each slot.
          for (const n of [0, 1, 2, 3, 4]) {
            const pile = state.courtCards.contents.get(CourtPile.attached(n))
            expect((pile ?? []).length).toBeLessThanOrEqual(1)
          }
        }
        expect(actOneOver(r), `${players}p seed ${seed}`).toBe(true)

        for (const line of r.state.log) {
          if (line.includes(' recovered ') && line.includes(' and attached it to ')) seen.recovered += 1
          if (line.includes('for a Guild card that discarded itself')) seen.preludes += 1
          if (/also took .+, attached to it/.test(line)) seen.secured += 1
        }

        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state)).toEqual(campaignState(r.state))
      }
    }

    // The games reach every part of the fate.
    expect(seen.recovered).toBeGreaterThan(5)
    expect(seen.preludes).toBeGreaterThan(2)
    expect(seen.secured).toBeGreaterThan(0)
  })
})
