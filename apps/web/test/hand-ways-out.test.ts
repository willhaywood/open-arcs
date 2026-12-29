/**
 * The hand's ways out are drawn.
 *
 * The surface sweep (`surfaces.test.ts`) decides who owns an Ask by its substantive actions, and
 * leaves the escapes to whoever drew the menu (`ESCAPES`). So an Ask the hand owns can offer an
 * escape that nothing draws, and the sweep passes. The lead's Pass was one: the cards were on the
 * fan and the Pass was nowhere, so a player holding cards could never pass the initiative.
 *
 * The fan draws cards only, so every escape a hand Ask offers is a button on the board's hint
 * bar. This plays real games to their leads and checks the board drawn for each.
 */

import { campaignOptions, fatesForSeats } from '@arcs/campaign'
import { CardLocation, CourtPile, advance, applyExternal, contentsOf, move, startGame } from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, NewGameOptions, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Board } from '../src/components/Board.js'
import { Hand, modeOf } from '../src/components/Hand.js'
import { gameRegistry } from '../src/registry.js'
import { ESCAPES, surfaceFor } from '../src/surfaces.js'

// The app's own registry, so the games play under the modules the app plays under.
const registry = gameRegistry()
type Ask = Extract<Continue, { kind: 'ask' }>

const contentsOfHand = (state: GameState, faction: FactionId): readonly string[] =>
  contentsOf(state.cards, CardLocation.hand(faction))

/** The hint bar's buttons, by their text. */
function hintButtons(html: string): string[] {
  return [...html.matchAll(/<button class="hint-out"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]!)
}

/**
 * Play a game, and for each Ask the hand owns that offers an escape, the board drawn for it.
 * The picker takes a substantive option, varied by step, so the game moves on to later leads.
 */
function handAsksWithEscapes(options: NewGameOptions, wanted: number): { ask: Ask; html: string }[] {
  const found: { ask: Ask; html: string }[] = []
  let r: RuleResult = startGame(options, registry)
  for (let i = 0; i < 600 && found.length < wanted; i++) {
    if (r.continue.kind !== 'ask') break
    const ask = r.continue
    if (surfaceFor(ask) === 'hand' && ask.actions.some((a) => ESCAPES.includes(a.type))) {
      found.push({ ask, html: renderToStaticMarkup(createElement(Board, { state: r.state, cont: ask })) })
    }
    const plain = ask.actions.filter((a) => !ESCAPES.includes(a.type))
    const pool: readonly Action[] = plain.length > 0 ? plain : ask.actions
    r = applyExternal(r, pool[(i * 7) % pool.length]!, registry)
  }
  return found
}

describe("the hand's ways out", () => {
  const games: { name: string; options: NewGameOptions }[] = [
    { name: 'base game, 3 players', options: { board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 3 } },
    {
      name: 'campaign, 3 players',
      options: campaignOptions({ factions: ['red', 'yellow', 'blue'], seed: 3, fates: fatesForSeats(['red', 'yellow', 'blue']) }),
    },
  ]

  for (const { name, options } of games) {
    it(`each escape a hand Ask offers is a button on the hint bar: ${name}`, () => {
      const found = handAsksWithEscapes(options, 4)
      // The lead offers Pass beside its cards, so a game reaches some.
      expect(found.length).toBeGreaterThan(0)
      for (const { ask, html } of found) {
        const buttons = hintButtons(html)
        for (const escape of ask.actions.filter((a) => ESCAPES.includes(a.type))) {
          expect(buttons, `${ask.prompt ?? ''}: ${escape.type}`).toContain(String(escape['label']))
        }
      }
    })
  }

  it("The Young Light's discard is a Discard button on each hand card, and its Cancel is on the hint bar", () => {
    const r = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
    const hand = contentsOfHand(r.state, 'red')
    const then = { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 }
    const discard = (card: string): Action => ({
      type: 'campaign/place-discard',
      faction: 'red',
      card: 'f08-16',
      taken: 'Faithful-5',
      from: 'blue',
      discard: card,
      then,
      label: `Discard ${card}`,
    })
    const cancel: Action = { type: 'action/skip', faction: 'red', then, label: 'Cancel' }
    const ask: Ask = { kind: 'ask', faction: 'red', prompt: 'The Young Light', actions: [...hand.map(discard), cancel] }
    expect(surfaceFor(ask)).toBe('hand')
    expect(modeOf(ask)).toEqual({ kind: 'place', name: 'The Young Light', back: cancel })
    const html = renderToStaticMarkup(createElement(Board, { state: r.state, cont: ask }))
    expect(html).toContain('The Young Light — press Discard on a card below to place it')
    expect(hintButtons(html)).toEqual(['Cancel'])
    // Each card in the hand wears a Discard button, for that card and not the Guild card.
    const fan = renderToStaticMarkup(createElement(Hand, { state: r.state, cont: ask }))
    expect(fan.match(/<button class="play-btn">Discard<\/button>/g)).toHaveLength(hand.length)
  })

  it('Farseers has its Cancel beside its Done, whatever is picked', () => {
    const { state } = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
    const held = { ...state, courtCards: move(state.courtCards, 'bc17', CourtPile.secured('red')) }
    const menu = advance(held, { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 }, registry)
    const take = (r: RuleResult, is: (a: Action) => boolean): RuleResult => {
      if (r.continue.kind !== 'ask') throw new Error('not at a question')
      return applyExternal(r, r.continue.actions.find(is)!, registry)
    }
    const asking = take(menu, (a) => a['ability'] === 'farseers')
    const picked = take(asking, (a) => a.type === 'turn/farseers-pick')
    // A card picked is tagged on the fan, and no longer a choice. The rest are, and have no tag.
    const fan = renderToStaticMarkup(createElement(Hand, { state: picked.state, cont: picked.continue }))
    expect(fan.match(/class="hand-card picked"/g)).toHaveLength(1)
    expect(fan.match(/<span class="hand-picked">Picked<\/span>/g)).toHaveLength(1)
    expect(fan.match(/class="hand-card playable"/g)).toHaveLength(contentsOfHand(picked.state, 'red').length - 1)
    for (const r of [asking, picked]) {
      expect(surfaceFor(r.continue)).toBe('hand')
      const buttons = hintButtons(renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue })))
      expect(buttons).toHaveLength(2)
      expect(buttons[1]).toBe('Cancel')
    }
  })

  it('the lead, with cards to lead, reads as the lead and carries its Pass', () => {
    const r = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
    if (r.continue.kind !== 'ask') throw new Error('not at a question')
    const pass = r.continue.actions.find((a) => a.type === 'turn/pass')
    expect(r.continue.actions.some((a) => a.type === 'turn/lead')).toBe(true)
    expect(modeOf(r.continue)).toEqual({ kind: 'lead', pass })
  })
})
