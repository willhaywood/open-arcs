/**
 * The Caretaker's Golems on the boards (`src/golems.ts`).
 *
 * A Golem in a slot or on the Golem Hearth shows its face. An Awake Golem is public and shows
 * which Golem it is; a Sleeping one shows only that it sleeps.
 *
 * Rendered to markup, with no browser: the images' labels are the thing asserted.
 */

import { HEARTH, campaignOptions, fatesForSeats, golemToken, withCampaignState } from '@arcs/campaign'
import { Location, ResourceSlot, advance, applyExternal, contentsOf, move, parseResourceToken, startGame } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { AskModal } from '../src/components/AskModal.js'
import { Board } from '../src/components/Board.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']

/** Blue the Caretaker, after setup. */
function withCaretaker(): GameState {
  let r = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { blue: 'caretaker' }) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** `golem` in red's first slot, whatever was there sent back to its supply. */
function inRedsSlot(state: GameState, golem: string): GameState {
  const slot = ResourceSlot.citySlot('red', 0)
  let resources = state.resources
  for (const token of contentsOf(resources, slot)) {
    resources = move(resources, token, ResourceSlot.supply(parseResourceToken(token).resource))
  }
  return { ...state, resources: move(resources, golem, slot) }
}

describe('the ways out of a spent Golem', () => {
  /** Red's Prelude after leading Aggression, with `golem` Awake in their first slot. */
  const spending = (golem: string, ready: (state: GameState) => GameState = (s) => s): RuleResult => {
    const state: GameState = {
      ...ready(withCampaignState(inRedsSlot(withCaretaker(), golem), { awakeGolems: [golem] })),
      lead: { faction: 'red', cardId: 'Aggression-4', suit: 'Aggression', strength: 4, pips: 2, zeroed: false },
      current: 'red',
    }
    let r = advance(state, { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 2 }, registry)
    r = advance(r.state, actions(r).find((a) => a.type === 'campaign/golem-spend' && a['golem'] === golem)!, registry)
    // Several rivals may have room for it, and are asked about first.
    for (;;) {
      const settled = actions(r).find((a) => a.type === 'campaign/golem-place' || a.type === 'resources/arrange-done')
      if (settled === undefined) return r
      r = advance(r.state, settled, registry)
    }
  }
  const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
  const both = ['Don&#x27;t take its action', 'Cancel']

  it('are both on the hint bar where the map has its question', () => {
    const damaged = (state: GameState): GameState => {
      const ship = state.board.systems.flatMap((s) => contentsOf(state.figures, Location.system(s))).find((id) => id.startsWith('red/Ship/'))!
      return { ...state, damaged: [ship] }
    }
    for (const golem of ['warrior', 'seeker', 'protector'] as const) {
      const r = spending(golemToken(golem), damaged)
      expect(surfaceFor(r.continue), golem).toBe('map')
      const html = renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue }))
      const buttons = [...html.matchAll(/<button class="hint-out"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])
      expect(buttons, golem).toEqual(both)
    }
  })

  it('are both in the window that asks which resource the Harvester gains', () => {
    const r = spending(golemToken('harvester'))
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = renderToStaticMarkup(createElement(AskModal, { state: r.state, cont: r.continue }))
    for (const label of both) expect(html).toContain(label)
  })
})

describe('a Golem on the boards', () => {
  const warrior = golemToken('warrior')
  const seeker = golemToken('seeker')

  it('a Sleeping Golem in a rival\'s slot shows only that it sleeps', () => {
    const markup = renderToStaticMarkup(
      createElement(PlayerBoards, { state: inRedsSlot(withCaretaker(), warrior), current: 'red' }),
    )
    expect(markup).toContain('alt="Sleeping Golem"')
    expect(markup).toContain('Sleeping Golem — costs')
    expect(markup).not.toContain('Warrior')
  })

  it('an Awake Golem in a slot shows which Golem it is', () => {
    const state = withCampaignState(inRedsSlot(withCaretaker(), warrior), { awakeGolems: [warrior] })
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' }))
    expect(markup).toContain('alt="Awake Warrior Golem"')
    expect(markup).toContain('golem-warrior.webp')
    // A gold ring sets an Awake Golem apart from the board, and from a Sleeping one.
    expect(markup).toContain('class="pb-token golem-ring awake"')
  })

  it('the Golems on the Hearth ride on the Golem Hearth card\'s pill, with their raid cost', () => {
    let state = withCaretaker()
    state = { ...state, resources: move(move(state.resources, warrior, HEARTH), seeker, HEARTH) }
    state = withCampaignState(state, { awakeGolems: [seeker] })
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'blue' }))
    // In the card's own pill, after its name: each Golem ringed by its face, then the Golem key art.
    const pill = /<button[^>]*title="Golem Hearth[^"]*"[^>]*>(.*?)<\/button>/.exec(markup)
    expect(pill?.[0]).toContain('Golems on the Hearth: Sleeping Golem, Awake Seeker Golem')
    expect(pill?.[1]).toContain('<span class="pb-guild-name">Golem Hearth</span>')
    expect(pill?.[1]).toContain('class="pb-card-token golem-ring" src="/game-assets/icon/golem-sleep.webp"')
    expect(pill?.[1]).toContain('class="pb-card-token golem-ring awake" src="/game-assets/icon/golem-seeker.webp"')
    expect(pill?.[1]).toContain('keys-2-golem.webp')
  })

  it('an empty Hearth\'s pill carries nothing', () => {
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state: withCaretaker(), current: 'blue' }))
    const pill = /<button[^>]*title="Golem Hearth[^"]*"[^>]*>(.*?)<\/button>/.exec(markup)
    expect(pill?.[1]).toBe('<span class="pb-guild-name">Golem Hearth</span>')
  })
})
