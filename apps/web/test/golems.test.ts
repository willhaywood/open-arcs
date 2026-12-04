/**
 * The Caretaker's Golems on the boards (`src/golems.ts`).
 *
 * A Golem in a slot or on the Golem Hearth shows its face. An Awake Golem is public and shows
 * which Golem it is; a Sleeping one shows only that it sleeps.
 *
 * Rendered to markup, with no browser: the images' labels are the thing asserted.
 */

import { HEARTH, campaignOptions, golemToken, withCampaignState } from '@arcs/campaign'
import { ResourceSlot, applyExternal, contentsOf, move, parseResourceToken, startGame } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']

/** Blue the Caretaker, after setup. */
function withCaretaker(): GameState {
  let r = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: { blue: 'caretaker' } }), registry)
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

  it('the Golems on the Caretaker\'s Hearth are drawn with its cards, and say their raid cost', () => {
    let state = withCaretaker()
    state = { ...state, resources: move(move(state.resources, warrior, HEARTH), seeker, HEARTH) }
    state = withCampaignState(state, { awakeGolems: [seeker] })
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'blue' }))
    expect(markup).toContain('pb-hearth')
    expect(markup).toContain('On the Golem Hearth: Sleeping Golem, Awake Seeker Golem. 2 keys each to raid.')
    // A pill of its own in the card row, each Golem ringed by its face, with the Golem key art.
    expect(markup).toContain('>Hearth</span>')
    expect(markup).toContain('class="pb-hearth-golem golem-ring" src="/game-assets/icon/golem-sleep.webp"')
    expect(markup).toContain('class="pb-hearth-golem golem-ring awake" src="/game-assets/icon/golem-seeker.webp"')
    expect(markup).toContain('keys-2-golem.webp')
  })

  it('a board with no Golems has no Hearth', () => {
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state: withCaretaker(), current: 'blue' }))
    expect(markup).not.toContain('pb-hearth')
  })
})
