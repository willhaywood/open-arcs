/**
 * The Caretaker's Act I Resolution card (f05-07), applied from rules version 11 (docs/27 section 6),
 * and the four Unstable cards it adds to the Court deck (f05-08 to f05-11).
 *
 * Completed: Golem Beacon is scrapped, the Golems on the map go onto the Golem Hearth, a lore card
 * per player goes to the Court deck at random from what is left of the lore deck, and so do the
 * four Unstable cards. Failed: the Beacon is scrapped, Stone-Speakers goes to the Court deck, the
 * Golems on the map are scrapped, and the Unstable cards of the Golems still in play go to the
 * Court deck, the others to the scrap.
 *
 * And what the Golems law does with the Golems left in play at Act II's setup (docs/29 section 1.7).
 */

import {
  ANCIENT_HOLDINGS,
  Continue as C,
  CourtPile,
  GOLEM_BEACON,
  GOLEM_HEARTH,
  Location,
  RESOURCES,
  ResourceSlot,
  STONE_SPEAKERS,
  TWISTED_PASSAGE,
  UNSTABLE_HARVESTER,
  UNSTABLE_PROTECTOR,
  UNSTABLE_SEEKER,
  UNSTABLE_WARRIOR,
  advance,
  applyExternal,
  breakGate,
  contentsOf,
  courtSlots,
  heldTokens,
  locationOf,
  lorePool,
  move,
  openSlots,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  slotsOf,
  spendToken,
  startGame,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  GOLEMS,
  HEARTH,
  boardPieces,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  flagshipOf,
  flagshipSystem,
  gainFlagship,
  golemToken,
  golemsHeld,
  golemsInPlay,
  isAwake,
  withCampaignState,
} from '../src/index.js'
import type { FateId, StartingPieces } from '../src/index.js'
import { GOLEM_SCRAP, ROOM_FOR_A_GOLEM_FROM } from '../src/caretaker.js'
import { COURT_SCRAP } from '../src/effects.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'

import { chooseOn, readOn } from './read-on.js'

const STOP: Action = { type: 'test/stop' }
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
const FATES: Partial<Record<FactionId, FateId>> = { red: 'founder', yellow: 'caretaker', blue: 'magnate' }

const UNSTABLE = [UNSTABLE_HARVESTER, UNSTABLE_SEEKER, UNSTABLE_PROTECTOR, UNSTABLE_WARRIOR]
const WARRIOR = golemToken('warrior')
const PROTECTOR = golemToken('protector')
const SEEKER = golemToken('seeker')
const HARVESTER = golemToken('harvester')

/** A game after setup, under `rulesVersion` or the newest rules. Yellow is the Caretaker. */
function afterSetup(rulesVersion?: number): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, FATES) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** The last chapter's win check, with the Caretaker's marker on `marker`: 0 completes it. */
function endAct(state: GameState, marker: number): RuleResult {
  const last = withCampaignState(
    { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
    { objectives: { ...campaignState(state).objectives, yellow: marker } },
  )
  return advance(last, { type: 'ambition/check-win' }, registry)
}

const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
const where = (state: GameState, golem: string): string | undefined => state.resources.at.get(golem)

/** `golem` into `faction`'s first empty slot, Sleeping unless `awake`. */
function holding(state: GameState, faction: FactionId, golem: string, awake = false): GameState {
  const slot = openSlots(state.resources, slotsOf(state, faction))[0]
  if (slot === undefined) throw new Error(`${faction} has no empty slot`)
  return wake({ ...state, resources: move(state.resources, golem, slot) }, golem, awake)
}

/** `golem` out of play, as the failed Resolution card scraps it. */
const scrapped = (state: GameState, golem: string): GameState => {
  const resources = state.resources.contents.has(GOLEM_SCRAP) ? state.resources : register(state.resources, GOLEM_SCRAP)
  return { ...state, resources: move(resources, golem, GOLEM_SCRAP) }
}

const onHearth = (state: GameState, golem: string, awake = false): GameState =>
  wake({ ...state, resources: move(state.resources, golem, HEARTH) }, golem, awake)

function wake(state: GameState, golem: string, awake: boolean): GameState {
  const was = campaignState(state).awakeGolems.filter((g) => g !== golem)
  return withCampaignState(state, { awakeGolems: awake ? [...was, golem] : was })
}

/** Every empty slot `faction` has, filled from the supply. */
function filled(state: GameState, faction: FactionId): GameState {
  let resources = state.resources
  for (const slot of openSlots(resources, slotsOf(state, faction))) {
    const token = RESOURCES.map((r) => contentsOf(resources, ResourceSlot.supply(r)).at(-1)).find((t) => t !== undefined)
    if (token === undefined) throw new Error('the supply is empty')
    resources = move(resources, token, slot)
  }
  return { ...state, resources }
}

/** Every resource in `faction`'s slots back to the supply. */
const emptied = (state: GameState, faction: FactionId): GameState => ({
  ...state,
  resources: heldTokens(state.resources, slotsOf(state, faction)).reduce(spendToken, state.resources),
})

/** Everything in `s` sent home, fresh. */
function cleared(state: GameState, s: SystemId): GameState {
  let figures = state.figures
  for (const id of contentsOf(state.figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  const gone = contentsOf(state.figures, Location.system(s))
  return { ...state, figures, damaged: state.damaged.filter((d) => !gone.includes(d)) }
}

/** `n` of `color`'s ships into `s`, the last `damaged` of them damaged. */
function bring(state: GameState, color: ColorId, s: SystemId, n: number, damaged = 0): GameState {
  const reserve = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Ship')
  if (reserve.length < n) throw new Error(`${color} has ${reserve.length} ships in reserve`)
  const brought = reserve.slice(0, n)
  const figures = brought.reduce((t, id) => move(t, id, Location.system(s)), state.figures)
  return { ...state, figures, damaged: [...state.damaged, ...brought.slice(n - damaged)] }
}

const shipsOf = (state: GameState, color: ColorId, s: SystemId): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const p = parseFigureId(id)
    return p.color === color && p.piece === 'Ship'
  })

/** `faction`'s Flagship, with `start` on its board, in `s`. */
function flagshipIn(state: GameState, faction: FactionId, start: StartingPieces, s: SystemId): GameState {
  const ask = gainFlagship(stoppable(state), faction, start, STOP)
  const gained = { ...advance(ask.state, asked(ask)[0]!, registry).state, ruleChain: state.ruleChain }
  return { ...gained, figures: move(gained.figures, flagshipOf(gained, faction)!, Location.system(s)) }
}

describe("the Caretaker's Resolution card (f05-07)", () => {
  it('completed: the Beacon is scrapped, the Golems go onto the Hearth, and lore and the Unstable cards go to the Court deck', () => {
    const start = afterSetup()
    const pool = lorePool(campaignState(start).expansionLore).map((c) => c.id)
    const inCourt = (state: GameState): string[] => pool.filter((id) => state.courtCards.at.has(id))
    const ended = endAct(start, 0)
    const out = ended.state
    expect(out.lores.yellow).toEqual([GOLEM_HEARTH])
    expect(at(out, GOLEM_BEACON)).toBe(COURT_SCRAP)
    for (const g of GOLEMS) expect(where(out, golemToken(g))).toBe(HEARTH)
    for (const card of UNSTABLE) expect(at(out, card)).toBe(CourtPile.deck())
    // One lore card per player, none of them one the Court had already.
    const added = inCourt(out).filter((id) => !inCourt(start).includes(id))
    expect(added).toHaveLength(3)
    for (const id of added) expect(at(out, id)).toBe(CourtPile.deck())
    expect(out.log).toContain(
      "yellow's Resolution: place Warrior Golem, Protector Golem, Seeker Golem and Harvester Golem from the map onto the Golem Hearth",
    )
    expect(out.log).toContain("yellow's Resolution: add 3 lore cards, 1 per player, at random from the lore deck to the Court deck")

    // The Hearth is the player's lore, and the Golems on it stay theirs into Act II.
    const chosen = chooseOn(ended, registry).state
    expect(golemsHeld(chosen, 'yellow')).toHaveLength(4)
  })

  it('completed: a Golem a player has already stays with them', () => {
    const out = endAct(holding(afterSetup(), 'blue', SEEKER), 0).state
    expect(golemsHeld(out, 'blue')).toEqual([SEEKER])
    expect([WARRIOR, PROTECTOR, HARVESTER].map((g) => where(out, g))).toEqual([HEARTH, HEARTH, HEARTH])
  })

  it('failed: the Golems on the map are scrapped, and only the Unstable cards of those still in play go to the Court deck', () => {
    const state = holding(onHearth(afterSetup(), SEEKER), 'blue', HARVESTER)
    const out = endAct(state, 4).state
    expect(at(out, GOLEM_BEACON)).toBe(COURT_SCRAP)
    expect(at(out, STONE_SPEAKERS)).toBe(CourtPile.deck())
    expect([WARRIOR, PROTECTOR].map((g) => where(out, g))).toEqual([GOLEM_SCRAP, GOLEM_SCRAP])
    expect(golemsInPlay(out)).toEqual([SEEKER, HARVESTER])
    for (const card of [UNSTABLE_SEEKER, UNSTABLE_HARVESTER]) expect(at(out, card)).toBe(CourtPile.deck())
    for (const card of [UNSTABLE_WARRIOR, UNSTABLE_PROTECTOR]) expect(at(out, card)).toBe(COURT_SCRAP)
    expect(out.log).toContain("yellow's Resolution: scrap Warrior Golem and Protector Golem from the map")
    expect(out.log).toContain(
      "yellow's Resolution: add Unstable Seeker and Unstable Harvester to the Court deck and scrap the other Unstable cards",
    )
  })

  it('a game recorded under rules version 10 applies nothing, and says why', () => {
    const out = endAct(afterSetup(10), 0).state
    expect(out.lores.yellow).toContain(GOLEM_BEACON)
    expect(GOLEMS.map((g) => where(out, golemToken(g))?.startsWith('golem:'))).toEqual([true, true, true, true])
    for (const card of UNSTABLE) expect(at(out, card)).toBeUndefined()
    expect(out.log).toContain("yellow's Resolution: not applied, as this game began before its cards were built")
  })

  it('the lore deck is what no player holds and the Court does not have, and a short deck gives what it has', () => {
    const start = afterSetup()
    const pool = lorePool(campaignState(start).expansionLore).map((c) => c.id)
    const left = pool.filter((id) => !start.courtCards.at.has(id))
    // Blue holds all of what is left but one.
    const state = { ...start, lores: { ...start.lores, blue: left.slice(1) } }
    const out = endAct(state, 0).state
    expect(at(out, left[0]!)).toBe(CourtPile.deck())
    for (const id of left.slice(1)) expect(at(out, id)).toBeUndefined()
    expect(out.log).toContain('The lore deck had 1 card left, and all went to the Court deck')
  })
})

// --- the Golems law at Act II's setup --------------------------------------------------------

/**
 * On from the last win check through every question of the Intermission, and Act II begun. A Caretaker
 * who may keep the fate takes the other one, so that nobody is the Caretaker in Act II.
 */
function intoActTwo(r: RuleResult): RuleResult {
  let next = r
  while (next.continue.kind === 'ask' && !asked(next).some((a) => a.type === 'campaign/act-setup')) {
    next = applyExternal(next, asked(next).find((a) => a['fate'] !== 'caretaker')!, registry)
  }
  const begin = asked(next).find((a) => a.type === 'campaign/act-setup')
  if (begin === undefined) throw new Error('the game did not stop between acts')
  return applyExternal(next, begin, registry)
}

const WOKE = /^Act II setup: .* woke, by the Golems law$/

/**
 * A state without its log and without the functions in it, which each game makes afresh: the hooks,
 * and the rules of each pile in the four trackers.
 */
const values = (state: GameState): object => {
  const piles = (t: { readonly contents: unknown; readonly at: unknown }): object => ({ contents: t.contents, at: t.at })
  const { figures, cards, resources, courtCards } = state
  const trackers = { figures: piles(figures), cards: piles(cards), resources: piles(resources), courtCards: piles(courtCards) }
  return { ...state, ...trackers, log: [], hooks: undefined }
}

describe("the Golems law at Act II's setup (f05-05)", () => {
  it('wakes the Golems the completed Resolution left Sleeping on the Hearth, with no Caretaker in Act II', () => {
    const ended = endAct(afterSetup(), 0)
    expect(GOLEMS.map((g) => isAwake(ended.state, golemToken(g)))).toEqual([false, false, false, false])
    const out = intoActTwo(ended).state
    expect(out.act).toBe(2)
    expect(Object.values(campaignState(out).fates)).not.toContain('caretaker')
    expect(GOLEMS.map((g) => isAwake(out, golemToken(g)))).toEqual([true, true, true, true])
    // They wake where they are.
    expect(golemsHeld(out, 'yellow')).toHaveLength(4)
    expect(out.log).toContain(
      'Act II setup: Warrior Golem, Protector Golem, Seeker Golem and Harvester Golem woke, by the Golems law',
    )
  })

  it("wakes one in a rival's slot and one on Ancient Holdings, and names only those that slept", () => {
    const start = afterSetup()
    const holdings = ResourceSlot.cardSlot('red', ANCIENT_HOLDINGS)
    const held: GameState = {
      ...start,
      lores: { ...start.lores, red: [...(start.lores.red ?? []), ANCIENT_HOLDINGS] },
      resources: start.resources.contents.has(holdings) ? start.resources : register(start.resources, holdings),
    }
    const onCard = { ...held, resources: move(held.resources, SEEKER, holdings) }
    const out = intoActTwo(endAct(onHearth(holding(onCard, 'blue', HARVESTER), WARRIOR, true), 4)).state
    expect(where(out, SEEKER)).toBe(holdings)
    expect(golemsHeld(out, 'blue')).toEqual([HARVESTER])
    expect([WARRIOR, SEEKER, HARVESTER].map((g) => isAwake(out, g))).toEqual([true, true, true])
    // The Protector was on the map, and the failed Resolution scrapped it: it does not wake.
    expect(where(out, PROTECTOR)).toBe(GOLEM_SCRAP)
    expect(isAwake(out, PROTECTOR)).toBe(false)
    expect(out.log).toContain('Act II setup: Seeker Golem and Harvester Golem woke, by the Golems law')
  })

  it('says nothing when every Golem is Awake already, and in a game with no Golems', () => {
    const awake = GOLEMS.reduce((s, g) => onHearth(s, golemToken(g), true), afterSetup())
    expect(intoActTwo(endAct(awake, 0)).state.log.filter((l) => WOKE.test(l))).toEqual([])

    const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { red: 'founder', yellow: 'steward', blue: 'magnate' }) })
    let r: RuleResult = startGame(recordRulesVersion(options), registry)
    while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') r = applyExternal(r, r.continue.actions[0]!, registry)
    const out = intoActTwo(endAct(r.state, 0)).state
    expect(campaignState(out).awakeGolems).toEqual([])
    expect(out.log.filter((l) => WOKE.test(l))).toEqual([])
  })

  it('changes nothing else: the same game under rules versions 20 and 21 differs in the Golems and the one line', () => {
    const now = intoActTwo(endAct(afterSetup(21), 0)).state
    const before = intoActTwo(endAct(afterSetup(20), 0)).state
    expect(campaignState(before).awakeGolems).toEqual([])
    expect(before.log.filter((l) => WOKE.test(l))).toEqual([])
    expect(now.log.filter((l) => !WOKE.test(l))).toEqual(before.log)
    expect(values(withCampaignState({ ...now, rulesVersion: 20 }, { awakeGolems: [] }))).toEqual(values(before))
  })

  it('so their holder, who is no longer the Caretaker, is offered them in an Act II Prelude', () => {
    const offered = (state: GameState): Action[] =>
      asked(advance(state, { type: 'turn/prelude', faction: 'yellow', suit: 'Aggression', pips: 2 }, registry)).filter(
        (a) => a.type === 'campaign/golem-spend',
      )
    expect(offered(intoActTwo(endAct(afterSetup(), 0)).state)).toHaveLength(4)
    expect(offered(intoActTwo(endAct(afterSetup(20), 0)).state)).toEqual([])
  })
})

// --- the Unstable cards ----------------------------------------------------------------------

/** The row holding `cards`, left to right. Whatever was there goes under the deck. */
function withRow(state: GameState, cards: readonly string[]): GameState {
  let courtCards = state.courtCards
  for (const id of cards) if (!courtCards.at.has(id)) courtCards = place(courtCards, [id], CourtPile.deck())
  const slots = courtSlots(state.factions.length)
  for (const n of slots) {
    for (const id of contentsOf(courtCards, CourtPile.slot(n))) courtCards = move(courtCards, id, CourtPile.deck())
  }
  cards.forEach((id, i) => {
    courtCards = move(courtCards, id, CourtPile.slot(slots[i]!))
  })
  return { ...state, courtCards }
}

/** The row with `card` second, and the dice rolled on `symbol` and `cluster`. */
function rowWith(state: GameState, card: string, symbol: 'Arrow' | 'Crescent' | 'Hex' = 'Arrow', cluster = 1): GameState {
  return withCampaignState(withRow(state, ['bc02', card, 'bc05', 'bc08']), {
    lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster, symbol },
  })
}

const crises = (state: GameState): RuleResult =>
  readOn(advance(stoppable(state), { type: 'campaign/court-crises', slots: courtSlots(state.factions.length), then: STOP }, registry), registry)

const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return readOn(advance(r.state, pick, registry), registry)
}
const slotCard = (state: GameState, n: number): string | undefined => contentsOf(state.courtCards, CourtPile.slot(n))[0]

describe('the Unstable cards, their Crises (f05-08 to f05-11)', () => {
  it('Harvester: whoever has it discards every resource in their slots, and keeps the Golem', () => {
    const state = rowWith(filled(holding(afterSetup(), 'blue', HARVESTER), 'blue'), UNSTABLE_HARVESTER)
    const out = crises(state).state
    expect(heldTokens(out.resources, slotsOf(out, 'blue'))).toEqual([])
    expect(golemsHeld(out, 'blue')).toEqual([HARVESTER])
    expect(out.log.some((l) => l.startsWith('Unstable Harvester: blue, who has the Harvester Golem, discarded '))).toBe(true)
    // The card stays in the Court.
    expect(slotCard(out, 2)).toBe(UNSTABLE_HARVESTER)
  })

  it('Harvester on the Golem Hearth: its holder has it', () => {
    const state = rowWith(filled(onHearth(afterSetup(), HARVESTER), 'yellow'), UNSTABLE_HARVESTER)
    const out = crises(state).state
    expect(heldTokens(out.resources, slotsOf(out, 'yellow'))).toEqual([])
  })

  it('Seeker: its holder\'s ships on planets of the rolled symbol are placed at the rolled cluster\'s gate, and no one else\'s', () => {
    let state = holding(afterSetup(), 'blue', SEEKER)
    for (const s of ['1-Arrow', '6-Arrow', '1-Gate', '6-Crescent']) state = cleared(state, s)
    state = bring(bring(bring(bring(state, 'blue', '1-Arrow', 2, 1), 'blue', '6-Arrow', 1), 'red', '6-Arrow', 1), 'blue', '6-Crescent', 1)
    const out = crises(rowWith(state, UNSTABLE_SEEKER, 'Arrow', 1)).state
    expect(shipsOf(out, 'blue', '1-Gate')).toHaveLength(3)
    expect([shipsOf(out, 'blue', '1-Arrow'), shipsOf(out, 'blue', '6-Arrow')]).toEqual([[], []])
    expect(shipsOf(out, 'red', '6-Arrow')).toHaveLength(1)
    expect(shipsOf(out, 'blue', '6-Crescent')).toHaveLength(1)
    // The damaged ship stays damaged.
    expect(shipsOf(out, 'blue', '1-Gate').filter((id) => out.damaged.includes(id))).toHaveLength(1)
    expect(out.log).toContain(
      'Unstable Seeker: blue, who has the Seeker Golem, placed 3 ships from 1-Arrow and 6-Arrow at 1-Gate, the gate of cluster 1',
    )
  })

  it("Seeker: with a Passage on that gate, they go to the map's center", () => {
    let state = holding(afterSetup(), 'blue', SEEKER)
    state = bring(cleared(cleared(state, '1-Arrow'), '1-Gate'), 'blue', '1-Arrow', 2)
    const figures = register(state.figures, Location.system(TWISTED_PASSAGE))
    const out = crises(rowWith({ ...state, figures, board: breakGate(state.board, '1-Gate') }, UNSTABLE_SEEKER, 'Arrow', 1)).state
    expect(shipsOf(out, 'blue', TWISTED_PASSAGE)).toHaveLength(2)
  })

  it('Seeker: a Flagship is a Loyal ship, and goes with them', () => {
    // The Golem comes after the Flagship, whose swap of the cities covers slots it could be in.
    const flagged = flagshipIn(cleared(cleared(afterSetup(), '2-Hex'), '3-Gate'), 'blue', {}, '2-Hex')
    const state = holding(emptied(flagged, 'blue'), 'blue', SEEKER)
    const out = crises(rowWith(state, UNSTABLE_SEEKER, 'Hex', 3)).state
    expect(flagshipSystem(out, 'blue')).toBe('3-Gate')
    // Blue's ships from setup on 1-Hex go too.
    expect(out.log).toContain(
      'Unstable Seeker: blue, who has the Seeker Golem, placed 3 ships and their Flagship from 1-Hex and 2-Hex at 3-Gate, ' +
        'the gate of cluster 3',
    )
  })

  it('Protector: every ship but its holder\'s is repaired, the Empire\'s too, and each rival mends one piece of their Flagship', () => {
    let state = flagshipIn(cleared(afterSetup(), '6-Arrow'), 'red', { crane: 'Starport', hull: 'City' }, '6-Arrow')
    state = holding(state, 'blue', PROTECTOR)
    state = bring(bring(bring(state, 'blue', '6-Arrow', 1, 1), 'red', '6-Arrow', 2, 2), 'empire', '6-Arrow', 1, 1)
    const [crane, hull] = boardPieces(state, 'red').map((p) => p.id)
    state = { ...state, damaged: [...state.damaged, crane!, hull!] }

    const asks = crises(rowWith(state, UNSTABLE_PROTECTOR))
    expect(asks.continue.kind === 'ask' && asks.continue.faction).toBe('red')
    expect(labels(asks)).toEqual(['Repair your Ship Crane', 'Repair your Hull'])
    const out = choose(asks, 'Repair your Hull').state
    const damaged = (color: ColorId): number => contentsOf(out.figures, Location.system('6-Arrow')).filter((id) => parseFigureId(id).color === color && out.damaged.includes(id)).length
    expect([damaged('blue'), damaged('red'), damaged('empire')]).toEqual([1, 0, 0])
    expect([out.damaged.includes(crane!), out.damaged.includes(hull!)]).toEqual([true, false])
    expect(out.log).toContain('Unstable Protector: blue has the Protector Golem, and every other ship was repaired: 2 red, 1 empire')
    expect(out.log).toContain("Unstable Protector: red repaired their Flagship's Hull")
  })

  it('Warrior: its holder\'s damaged ships are destroyed, back to their supply, and no one else\'s', () => {
    let state = holding(cleared(afterSetup(), '6-Arrow'), 'blue', WARRIOR)
    state = bring(bring(state, 'blue', '6-Arrow', 3, 2), 'red', '6-Arrow', 1, 1)
    const reserve = contentsOf(state.figures, Location.reserve('blue')).length
    const out = crises(rowWith(state, UNSTABLE_WARRIOR)).state
    expect(shipsOf(out, 'blue', '6-Arrow')).toHaveLength(1)
    expect(shipsOf(out, 'red', '6-Arrow').filter((id) => out.damaged.includes(id))).toHaveLength(1)
    expect(contentsOf(out.figures, Location.reserve('blue'))).toHaveLength(reserve + 2)
    expect(out.log).toContain('Unstable Warrior: blue, who has the Warrior Golem, lost 2 damaged ships in 6-Arrow')
  })

  it('with its Golem out of play the card is scrapped instead: off the row, its agents home, the slot refilled', () => {
    let state = scrapped(rowWith(afterSetup(), UNSTABLE_WARRIOR), WARRIOR)
    const agent = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Agent')!
    state = { ...state, figures: move(state.figures, agent, Location.court(2)) }
    const out = crises(state).state
    expect(at(out, UNSTABLE_WARRIOR)).toBe(COURT_SCRAP)
    expect(out.figures.at.get(agent)).toBe(Location.reserve('red'))
    expect(slotCard(out, 2)).toBeDefined()
    expect(out.log).toContain('Unstable Warrior was scrapped, as the Warrior Golem is not in play')
  })

  it('a Golem nobody has, on the map in Act I, does nothing', () => {
    const out = crises(rowWith(afterSetup(), UNSTABLE_WARRIOR)).state
    expect(out.log).toContain('Unstable Warrior: no player has the Warrior Golem')
  })
})

describe('the Unstable cards, secured', () => {
  /** `faction` secures the card in slot 2 with an agent there, and play goes on to the stop. */
  /** `card` in the Court's second slot, with one of `faction`'s agents on it. */
  function atCourt(state: GameState, card: string, faction: FactionId): GameState {
    const next = withRow(state, ['bc02', card, 'bc05', 'bc08'])
    const agent = contentsOf(next.figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === 'Agent')!
    return { ...next, figures: move(next.figures, agent, Location.court(2)) }
  }

  function secured(state: GameState, card: string, faction: FactionId): GameState {
    const next = atCourt(state, card, faction)
    let r = advance(stoppable(next), { type: 'action/secure', faction, slot: 2, then: STOP }, registry)
    // A Golem taken into a slot is a token taken, so the slots may be rearranged.
    const done = asked(r).find((a) => a.type === 'resources/arrange-done')
    if (done !== undefined) r = applyExternal(r, done, registry)
    expect(asked(r)[0]?.type).toBe('test/stop')
    return r.state
  }

  it("takes the Golem Awake from a rival's slot into an empty slot, and the card is discarded", () => {
    const out = secured(holding(afterSetup(), 'blue', HARVESTER), UNSTABLE_HARVESTER, 'red')
    expect(golemsHeld(out, 'red')).toEqual([HARVESTER])
    expect(isAwake(out, HARVESTER)).toBe(true)
    expect(at(out, UNSTABLE_HARVESTER)).toBe(CourtPile.discard())
    expect(out.log).toContain('Unstable Harvester: red took the Awake Harvester Golem from blue')
  })

  it('takes it onto the Golem Hearth for its holder, from the map as well', () => {
    const out = secured(afterSetup(), UNSTABLE_SEEKER, 'yellow')
    expect(where(out, SEEKER)).toBe(HEARTH)
    expect(isAwake(out, SEEKER)).toBe(true)
    expect(out.log).toContain('Unstable Seeker: yellow took the Awake Seeker Golem from the map, onto the Golem Hearth')
  })

  it('flips it Awake for a securer who has it already', () => {
    const out = secured(holding(afterSetup(), 'blue', WARRIOR), UNSTABLE_WARRIOR, 'blue')
    expect(golemsHeld(out, 'blue')).toEqual([WARRIOR])
    expect(isAwake(out, WARRIOR)).toBe(true)
    expect(out.log).toContain('Unstable Warrior: blue has the Warrior Golem, and flipped it Awake')
  })

  it('with no slot open, the securer makes room for it before the card is discarded', () => {
    const state = { ...filled(holding(afterSetup(), 'blue', PROTECTOR), 'red'), rulesVersion: ROOM_FOR_A_GOLEM_FROM }
    let r = advance(stoppable(atCourt(state, UNSTABLE_PROTECTOR, 'red')), { type: 'action/secure', faction: 'red', slot: 2, then: STOP }, registry)
    expect(r.state.log).toContain("Unstable Protector: red took the Awake Protector Golem from blue")
    expect(asked(r).every((a) => a.type.startsWith('resources/arrange'))).toBe(true)
    expect(at(r.state, UNSTABLE_PROTECTOR)).not.toBe(COURT_SCRAP)
    const land = asked(r).find((a) => a.type === 'resources/arrange-move' && a['token'] === PROTECTOR)!
    r = applyExternal(r, land, registry)
    r = applyExternal(r, asked(r).find((a) => a.type === 'resources/arrange-done')!, registry)
    expect(asked(r)[0]?.type).toBe('test/stop')
    expect(golemsHeld(r.state, 'red')).toEqual([PROTECTOR])
    expect(isAwake(r.state, PROTECTOR)).toBe(true)
    expect(at(r.state, UNSTABLE_PROTECTOR)).toBe(CourtPile.discard())
  })

  it('with none open under the older rules, flips it Awake and leaves it where it is', () => {
    const before = { ...filled(holding(afterSetup(), 'blue', PROTECTOR), 'red'), rulesVersion: ROOM_FOR_A_GOLEM_FROM - 1 }
    const out = secured(before, UNSTABLE_PROTECTOR, 'red')
    expect(golemsHeld(out, 'blue')).toEqual([PROTECTOR])
    expect(isAwake(out, PROTECTOR)).toBe(true)
    expect(out.log).toContain('Unstable Protector: the Protector Golem flipped Awake, and red has no room to take it')
  })

  it('with its Golem out of play, the card is scrapped and not discarded', () => {
    const out = secured(scrapped(afterSetup(), SEEKER), UNSTABLE_SEEKER, 'red')
    expect(at(out, UNSTABLE_SEEKER)).toBe(COURT_SCRAP)
    expect(out.log).toContain('Unstable Seeker was scrapped, as the Seeker Golem is not in play')
    expect(out.log).not.toContain('Unstable Seeker discarded')
  })
})
