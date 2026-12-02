/**
 * What a player holds is on its board for the whole table to see.
 *
 * Secured Guild cards and lore are public: they are live rules, and a rival has to be able to
 * read them. They are drawn on every board, the acting player's full one and the compact ones
 * beside it alike, and nothing about the board depends on which seat is looking: `PlayerBoards`
 * takes the game state and whose turn it is, and no seat.
 *
 * Rendered to markup, with no browser: the cards' names are the thing asserted.
 */

import { campaignOptions } from '@arcs/campaign'
import { CourtPile, applyExternal, contentsOf, courtCard, move, startGame } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']

function afterSetup(seed: number): GameState {
  let r = startGame(campaignOptions({ factions: SEATS, seed }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** Each player holding one Guild card, and one lore card from the Court deck or none. */
function everyoneHolding(): { state: GameState; guild: Record<string, string>; lore: Record<string, string> } {
  const base = afterSetup(5)
  const guilds = ['bc02', 'bc05', 'bc08', 'bc09']
  const lores = contentsOf(base.courtCards, CourtPile.deck()).filter((id) => courtCard(id).kind === 'lore')
  let courtCards = base.courtCards
  const guild: Record<string, string> = {}
  const lore: Record<string, string> = {}
  const held: Partial<Record<FactionId, string[]>> = {}
  SEATS.forEach((f, i) => {
    courtCards = move(courtCards, guilds[i]!, CourtPile.secured(f))
    guild[f] = courtCard(guilds[i]!).name
    const taken = lores[i]
    if (taken !== undefined) {
      held[f] = [taken]
      lore[f] = courtCard(taken).name
    }
  })
  return { state: { ...base, courtCards, lores: held }, guild, lore }
}

/** The markup of one faction's board: from its name plate to the next board's. */
function boardOf(markup: string, faction: FactionId): string {
  const boards = markup.split('<section').slice(1)
  const found = boards.find((b) => b.includes(`>${faction}</span>`))
  if (found === undefined) throw new Error(`no board for ${faction}`)
  return found
}

const escaped = (name: string): string => name.replace(/&/g, '&amp;').replace(/'/g, '&#x27;')

describe('the player boards', () => {
  it('show every player\'s Guild cards and lore, on the full board and on the compact ones', () => {
    const { state, guild, lore } = everyoneHolding()
    expect(Object.keys(lore)).toHaveLength(4)

    // Whoever is acting has the full board and the rest are compact. Try each seat in turn.
    for (const current of SEATS) {
      const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current }))
      for (const f of SEATS) {
        const board = boardOf(markup, f)
        expect(board.startsWith(' class="pboard mini')).toBe(f !== current)
        expect(board, `${f}'s Guild card, ${current} acting`).toContain(escaped(guild[f]!))
        expect(board, `${f}'s lore, ${current} acting`).toContain(escaped(lore[f]!))
        // And nobody else's.
        for (const other of SEATS.filter((o) => o !== f)) {
          expect(board).not.toContain(`>${escaped(guild[other]!)}<`)
        }
      }
    }
  })

  it('a board with nothing held shows no card row', () => {
    const state = afterSetup(5)
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' }))
    expect(markup).not.toContain('pb-guilds')
  })
})
