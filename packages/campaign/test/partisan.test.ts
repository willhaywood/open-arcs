/**
 * The Partisan (Fate 6, Act I).
 *
 * The Partisan's setup is Informants and Partisan Seizing. Informants' Spy, in place of an
 * Influence, trades the Partisan's highest-numbered action card for a rival's, once a turn.
 * Partisan Seizing takes away the seize by discarding a card and gives a seize by Provoking
 * Outrage in its place. The objective starts at 12, 11 or 10: 1 each time the Partisan gets the
 * initiative, and 2 for each ambition they win without Outrage for the resource it counts.
 */

import {
  CardLocation,
  Continue as C,
  CourtPile,
  INFORMANTS,
  PASS_SKIPS,
  advance,
  altsFor,
  applyExternal,
  contentsOf,
  courtCard,
  hasGuild,
  isOutraged,
  move,
  provokeOutrage,
  replayGame,
  startGame,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE,
  FATES,
  PARTISAN_OBJECTIVE,
  PARTISAN_SEIZING,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  objectiveOf,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { advanceForWins } from '../src/fates.js'
import { withCampaignState } from '../src/state.js'
import { actOneOver, atActTwo } from './act-one.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })
const STOP: Action = { type: 'test/stop' }

const options = (players: number, seed: number, fates: Partial<Record<FactionId, FateId>> = {}) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), fates) })

function afterSetup(seed: number, players = 3, fates: Partial<Record<FactionId, FateId>> = {}): RuleResult {
  let r = startGame(options(players, seed, fates), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** A three-player game after setup, with hands dealt. Yellow is the Partisan. */
const set = (seed = 5): GameState => afterSetup(seed, 3, { yellow: 'partisan' }).state

const run = (state: GameState, action: Action): RuleResult => advance(stoppable(state), action, registry)

const marker = (state: GameState): number | undefined => objectiveOf(state, 'yellow')

const handOf = (state: GameState, f: FactionId): readonly string[] => contentsOf(state.cards, CardLocation.hand(f))

/** `faction`'s hand made exactly `cards`, the rest back to the deck. */
function withHand(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
  let next = state.cards
  for (const id of handOf(state, faction)) next = move(next, id, CardLocation.deck())
  for (const id of cards) next = move(next, id, CardLocation.hand(faction))
  return { ...state, cards: next }
}

/** Red holds the initiative, nobody has seized, and it is yellow's turn as a follower. */
const following = (state: GameState): GameState => ({
  ...state,
  initiativeOrder: ['red', 'yellow', 'blue'],
  seized: undefined,
  current: 'yellow',
  usedThisTurn: [],
})

/** Red is to lead or pass, and yellow, the Partisan, has no cards in hand. */
const emptyHanded = (): GameState => ({
  ...following(withHand(set(), 'yellow', [])),
  current: 'red',
  lead: undefined,
  roundPlays: [],
})

/** Red's pass as it is offered now, in a game that has had no marked lead or pass. */
const MARKED_PASS: Action = { type: 'turn/pass', faction: 'red', [PASS_SKIPS]: true }

const CheckSeize = (faction: FactionId): Action => ({ type: 'turn/check-seize', faction, pips: 2, suit: 'Administration' })

describe('the Partisan\'s setup', () => {
  it('the Partisan is the sixth fate built, and it is Fate Set 6', () => {
    expect(FATES).toContain('partisan')
    expect(FATE.partisan).toMatchObject({ name: 'Partisan', objective: 'Sow Division in the Reach', set: 6 })
    expect(FATE.partisan.cards).toEqual([INFORMANTS])
    expect(FATE.partisan.abilities).toEqual([{ id: PARTISAN_SEIZING, name: 'Partisan Seizing' }])
  })

  it('gains Informants', () => {
    const state = set()
    expect(hasGuild(state, 'yellow', INFORMANTS)).toBe(true)
    expect(contentsOf(state.courtCards, CourtPile.secured('yellow'))).toContain(INFORMANTS)
    expect(courtCard(INFORMANTS).keys).toBe(0)
  })

  it('the objective marker starts at 12, 11 or 10 for two, three or four players', () => {
    expect(PARTISAN_OBJECTIVE).toEqual({ 2: 12, 3: 11, 4: 10 })
    for (const players of [2, 3, 4]) {
      expect(marker(afterSetup(5, players, { yellow: 'partisan' }).state)).toBe(PARTISAN_OBJECTIVE[players])
    }
  })
})

describe('Partisan Seizing', () => {
  it('the Partisan is offered a seize by Provoking Outrage for each type not yet Outraged, and no discard', () => {
    const state = following(withHand(set(), 'yellow', ['Administration-3', 'Aggression-5']))
    const outraged = provokeOutrage(state, 'yellow', 'Relic')
    const r = run(outraged, CheckSeize('yellow'))
    expect(r.continue.kind).toBe('ask')
    const types = r.continue.kind === 'ask' ? r.continue.actions.map((a) => a.type) : []
    expect(types).not.toContain('turn/seize')
    expect(types).toContain('turn/skip-seize')
    const provokes = r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'campaign/partisan-seize') : []
    expect(provokes.map((a) => a['resource'])).toEqual(['Material', 'Fuel', 'Weapon', 'Psionic'])
  })

  it('a rival seizes by discarding a card, as the base rules say', () => {
    const state = { ...following(withHand(set(), 'blue', ['Administration-3', 'Aggression-5'])), current: 'blue' as const }
    const r = run(state, CheckSeize('blue'))
    const types = r.continue.kind === 'ask' ? r.continue.actions.map((a) => a.type) : []
    expect(types).toContain('turn/seize')
    expect(types).not.toContain('campaign/partisan-seize')
  })

  it('the Partisan with an empty hand may still seize by Provoking Outrage', () => {
    const r = run(following(withHand(set(), 'yellow', [])), CheckSeize('yellow'))
    const types = r.continue.kind === 'ask' ? r.continue.actions.map((a) => a.type) : []
    expect(types).toContain('campaign/partisan-seize')
  })

  it('no seize is offered once someone has seized', () => {
    const state = { ...following(withHand(set(), 'yellow', ['Administration-3'])), seized: 'blue' as const }
    const r = run(state, CheckSeize('yellow'))
    expect(r.continue.kind === 'ask' && r.continue.actions.some((a) => a.type === 'campaign/partisan-seize')).toBe(false)
  })

  it('a seize Provokes the Outrage, discarding that type and its Guild cards, and seizes', () => {
    const state = following(withHand(set(), 'yellow', ['Administration-3']))
    const asked = run(state, CheckSeize('yellow'))
    const psionic = asked.continue.kind === 'ask' ? asked.continue.actions.find((a) => a['resource'] === 'Psionic')! : STOP
    const r = run(asked.state, psionic)
    expect(r.state.seized).toBe('yellow')
    expect(isOutraged(r.state, 'yellow', 'Psionic')).toBe(true)
    // Informants is a Psionic Guild card, and Outrage drives the guilds of its suit away.
    expect(hasGuild(r.state, 'yellow', INFORMANTS)).toBe(false)
    expect(r.state.log).toContain('yellow seized the initiative with Partisan Seizing')
    expect(handOf(r.state, 'yellow')).toEqual(['Administration-3'])
  })

  it('a type the Partisan holds none of may be provoked', () => {
    const state = following(withHand(set(), 'yellow', ['Administration-3']))
    const r = run(state, { type: 'campaign/partisan-seize', faction: 'yellow', resource: 'Weapon', pips: 2, suit: 'Administration' })
    expect(r.state.seized).toBe('yellow')
    expect(isOutraged(r.state, 'yellow', 'Weapon')).toBe(true)
  })
})

describe('Informants: Spy', () => {
  it('is offered in place of an Influence once a turn, with a numbered card in hand', () => {
    const state = following(withHand(set(), 'yellow', ['Administration-3', 'Aggression-5']))
    expect(altsFor(state, 'yellow', 'Influence').map((a) => a.id)).toContain('spy')
    expect(altsFor({ ...state, usedThisTurn: [INFORMANTS] }, 'yellow', 'Influence').map((a) => a.id)).not.toContain('spy')
    expect(altsFor(withHand(state, 'yellow', []), 'yellow', 'Influence').map((a) => a.id)).not.toContain('spy')
  })

  it('gives a rival the highest card and takes back theirs', () => {
    let state = following(withHand(set(), 'yellow', ['Administration-3', 'Aggression-5']))
    state = withHand(state, 'blue', ['Construction-6', 'Mobilization-2'])
    const asked = run(state, { type: 'action/guild-alt', faction: 'yellow', alt: 'spy', then: STOP })
    const give = asked.continue.kind === 'ask' ? asked.continue.actions : []
    expect(give.map((a) => a['label'])).toEqual(['Give red your Aggression-5', 'Give blue your Aggression-5'])
    const r = run(asked.state, give[1]!)
    expect(handOf(r.state, 'yellow').slice().sort()).toEqual(['Administration-3', 'Construction-6'])
    expect(handOf(r.state, 'blue').slice().sort()).toEqual(['Aggression-5', 'Mobilization-2'])
    expect(r.state.usedThisTurn).toContain(INFORMANTS)
    // The log does not name the cards, which are hidden in hands.
    expect(r.state.log.slice(-2)).toEqual(['yellow gave blue an action card with Informants', 'blue gave yellow an action card back'])
  })

  it('the card given may come straight back', () => {
    let state = following(withHand(set(), 'yellow', ['Aggression-5']))
    state = withHand(state, 'blue', ['Mobilization-2'])
    const asked = run(state, { type: 'action/guild-alt', faction: 'yellow', alt: 'spy', then: STOP })
    const toBlue = asked.continue.kind === 'ask' ? asked.continue.actions.find((a) => a['to'] === 'blue')! : STOP
    const r = run(asked.state, toBlue)
    expect(handOf(r.state, 'yellow')).toEqual(['Aggression-5'])
  })

  it('a tie is the giver\'s choice: the Partisan\'s first, then the rival\'s', () => {
    let state = following(withHand(set(), 'yellow', ['Aggression-5', 'Construction-5']))
    state = withHand(state, 'blue', ['Mobilization-5', 'Administration-2'])
    const asked = run(state, { type: 'action/guild-alt', faction: 'yellow', alt: 'spy', then: STOP })
    const toBlue = asked.continue.kind === 'ask' ? asked.continue.actions.filter((a) => a['to'] === 'blue') : []
    expect(toBlue.map((a) => a['card'])).toEqual(['Aggression-5', 'Construction-5'])
    const back = run(asked.state, toBlue[1]!)
    expect(back.continue.kind === 'ask' && back.continue.faction).toBe('blue')
    const options = back.continue.kind === 'ask' ? back.continue.actions : []
    expect(options.map((a) => a['card']).sort()).toEqual(['Construction-5', 'Mobilization-5'])
    const r = run(back.state, options.find((a) => a['card'] === 'Mobilization-5')!)
    expect(handOf(r.state, 'yellow').slice().sort()).toEqual(['Aggression-5', 'Mobilization-5'])
  })

  it('Event cards have no number: a hand of them cannot Spy, and one beside a numbered card stays', () => {
    const events = following(withHand(set(), 'yellow', ['Event-1']))
    expect(altsFor(events, 'yellow', 'Influence').map((a) => a.id)).not.toContain('spy')
    const mixed = withHand(events, 'yellow', ['Event-1', 'Administration-3'])
    const asked = run(mixed, { type: 'action/guild-alt', faction: 'yellow', alt: 'spy', then: STOP })
    const cards = asked.continue.kind === 'ask' ? asked.continue.actions.map((a) => a['card']) : []
    expect(new Set(cards)).toEqual(new Set(['Administration-3']))
  })
})

describe('Sow Division in the Reach / Appeal to Your Supporters', () => {
  it('each ambition won without its Outrage advances it 2; its Outrage blocks it', () => {
    const state = set()
    const won = (s: GameState, ambition: 'Tycoon' | 'Tyrant' | 'Warlord' | 'Keeper' | 'Empath') =>
      marker(advanceForWins({ ...s, ambitionWins: [{ faction: 'yellow', ambition, power: 5 }] }))
    expect(won(state, 'Keeper')).toBe(9)
    expect(won(provokeOutrage(state, 'yellow', 'Relic'), 'Keeper')).toBe(11)
    expect(won(provokeOutrage(state, 'yellow', 'Weapon'), 'Warlord')).toBe(11)
    expect(won(provokeOutrage(state, 'yellow', 'Psionic'), 'Empath')).toBe(11)
    // Tycoon counts Material and Fuel, so either blocks it.
    expect(won(provokeOutrage(state, 'yellow', 'Fuel'), 'Tycoon')).toBe(11)
    expect(won(provokeOutrage(state, 'yellow', 'Material'), 'Tycoon')).toBe(11)
    // No Outrage blocks Tyrant (the official FAQ).
    let all = state
    for (const r of ['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic'] as const) all = provokeOutrage(all, 'yellow', r)
    expect(won(all, 'Tyrant')).toBe(9)
  })

  it('getting the initiative from a rival at a round\'s end advances it 1; keeping it does not', () => {
    const state = { ...following(set()), lead: undefined, roundPlays: [] }
    const seized = run({ ...state, seized: 'yellow' }, { type: 'round/end' })
    expect(seized.state.initiativeOrder[0]).toBe('yellow')
    expect(marker(seized.state)).toBe(10)
    expect(seized.state.log).toContain('yellow advanced their objective 1 for getting the initiative: 10 to go')
    const kept = run({ ...state, initiativeOrder: ['yellow', 'blue', 'red'], seized: undefined }, { type: 'round/end' })
    expect(kept.state.initiativeOrder[0]).toBe('yellow')
    expect(marker(kept.state)).toBe(11)
  })

  it('getting it in Act II advances nothing, as a kept Partisan has another objective card', () => {
    const state = { ...following(set()), act: 2, lead: undefined, roundPlays: [], seized: 'yellow' as const }
    const seized = run(state, { type: 'round/end' })
    expect(seized.state.initiativeOrder[0]).toBe('yellow')
    expect(marker(seized.state)).toBe(11)
  })

  it('a rival passing the initiative to the Partisan advances it 1', () => {
    const state = { ...following(set()), current: 'red' as const, lead: undefined, roundPlays: [] }
    const r = run(state, { type: 'turn/pass', faction: 'red' })
    expect(r.state.initiativeOrder[0]).toBe('yellow')
    expect(marker(r.state)).toBe(10)
  })

  it('a pass goes by a Partisan with no cards, and advances nothing (issue #242)', () => {
    const r = run(emptyHanded(), MARKED_PASS)
    expect(r.state.initiativeOrder[0]).toBe('blue')
    expect(r.continue.kind === 'ask' && r.continue.faction).toBe('blue')
    expect(marker(r.state)).toBe(11)
    expect(campaignState(r.state).markerOwed).toBeUndefined()
  })
})

/**
 * A game recorded before a pass skipped players with no cards (issue #242). Its passes carry no
 * mark, so they stop at the Partisan and advance their objective, as they did when it was played.
 * Its next lead or pass carries the mark, and puts the marker where it should stand.
 */
describe('a marker advanced by a pass to a Partisan with no cards', () => {
  const lead = (r: RuleResult): Action => {
    const found = r.continue.kind === 'ask' ? r.continue.actions.find((a) => a.type === 'turn/lead') : undefined
    if (found === undefined) throw new Error('no lead on offer')
    return found
  }
  /** Red passed in the old game: it stopped at yellow, the Partisan, and blue is to lead. */
  const stopped = (from = 11): RuleResult => {
    const state = emptyHanded()
    const objectives = { ...campaignState(state).objectives, yellow: from }
    return run(withCampaignState(state, { objectives }), { type: 'turn/pass', faction: 'red' })
  }

  it('replays as it was played, with its place kept', () => {
    const old = stopped()
    expect(old.state.initiativeOrder[0]).toBe('blue')
    expect(marker(old.state)).toBe(10)
    expect(campaignState(old.state).markerOwed).toEqual({ yellow: 11 })
  })

  it('goes back at the next lead, and says so once', () => {
    const r = run(stopped().state, lead(stopped()))
    expect(marker(r.state)).toBe(11)
    expect(r.state.log.filter((l) => l.includes('objective went back'))).toEqual([
      "yellow's objective went back 1 for getting the initiative with no cards in hand: 11 to go",
    ])
    expect(campaignState(r.state).markerOwed).toBeUndefined()
    expect(r.state.passSkips).toBe(true)
  })

  it('goes back at the next pass too, by each stop there was', () => {
    const once = stopped().state
    const again = run({ ...once, initiativeOrder: ['red', 'yellow', 'blue'], passed: 0 }, { type: 'turn/pass', faction: 'red' })
    expect(marker(again.state)).toBe(9)
    expect(campaignState(again.state).markerOwed).toEqual({ yellow: 11 })
    const r = run({ ...again.state, initiativeOrder: ['red', 'yellow', 'blue'], passed: 0 }, MARKED_PASS)
    expect(marker(r.state)).toBe(11)
    expect(r.state.initiativeOrder[0]).toBe('blue')
  })

  it('keeps what the Partisan advanced since', () => {
    const won = advanceForWins({ ...stopped().state, ambitionWins: [{ faction: 'yellow', ambition: 'Keeper', power: 5 }] })
    expect(marker(won)).toBe(8)
    expect(marker(run(won, lead(stopped())).state)).toBe(9)
  })

  it('opens an objective that such an advance completed, unless it would be complete without it', () => {
    const done = stopped(1)
    expect(marker(done.state)).toBe(0)
    expect(marker(run(done.state, lead(done)).state)).toBe(1)
    const won = advanceForWins({ ...done.state, ambitionWins: [{ faction: 'yellow', ambition: 'Keeper', power: 5 }] })
    const r = run(won, lead(done))
    expect(marker(r.state)).toBe(0)
    expect(r.state.log.some((l) => l.includes('objective went back'))).toBe(false)
  })

  it('stays where it is in a game past Act I, which has settled it', () => {
    const r = run({ ...stopped().state, act: 2 }, lead(stopped()))
    expect(marker(r.state)).toBe(10)
  })

  it('a move with no mark, from a game played on before, puts nothing right', () => {
    const { [PASS_SKIPS]: _, ...old } = lead(stopped())
    const r = run(stopped().state, old as Action)
    expect(marker(r.state)).toBe(10)
    expect(campaignState(r.state).markerOwed).toEqual({ yellow: 11 })
  })
})

// --- whole games -------------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

/** A player who answers at random, and takes the Partisan's actions when offered. */
function player(ask: { actions: readonly Action[] }, seed: number, i: number): Action {
  const roll = (n: number, salt: number): number => {
    let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
    return ((x ^ (x >>> 15)) >>> 0) % n
  }
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const spy = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'spy')
  if (spy !== undefined && roll(2, 1) === 0) return spy
  const seize = of('campaign/partisan-seize')
  if (seize.length > 0 && roll(3, 2) === 0) return seize[roll(seize.length, 3)]!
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

describe('whole games with a Partisan', () => {
  it('the marker only moves down, by 1 or 2; the Partisan never seizes by discarding; every save replays', () => {
    const seen = { spied: 0, seized: 0, initiative: 0, wins: 0 }

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 6; seed++) {
        const holder = SEATS[seed % players]!
        const fates = { [holder]: 'partisan' as const }
        const o = options(players, seed, fates)
        let r = afterSetup(seed, players, fates)
        let now = PARTISAN_OBJECTIVE[players]!

        for (let i = 0; i < 9000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          if (ask.faction === holder) {
            expect(ask.actions.some((a) => a.type === 'turn/seize')).toBe(false)
          }
          r = applyExternal(r, player(ask, seed, i), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's
          const at = objectiveOf(r.state, holder)!
          // Every player has a marker.
          expect(Object.keys(campaignState(r.state).objectives).sort()).toEqual([...r.state.factions].sort())
          expect(at).toBeGreaterThanOrEqual(0)
          expect(at).toBeLessThanOrEqual(now)
          now = at
        }
        expect(actOneOver(r), `${players}p seed ${seed}`).toBe(true)

        for (const line of r.state.log) {
          if (line.endsWith('an action card with Informants')) seen.spied += 1
          if (line.endsWith('seized the initiative with Partisan Seizing')) seen.seized += 1
          if (line.includes('for getting the initiative')) seen.initiative += 1
          if (line.includes('without its Outrage')) seen.wins += 1
        }

        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state)).toEqual(campaignState(r.state))
      }
    }

    expect(seen.spied).toBeGreaterThan(3)
    expect(seen.seized).toBeGreaterThan(3)
    expect(seen.initiative).toBeGreaterThan(3)
    expect(seen.wins).toBeGreaterThan(0)
  })
})
