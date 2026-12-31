/**
 * The order of play under the Lead slot, and the boards in that order (docs/10 section 2b). What it
 * says of a position is held to what the game then does, over whole recorded and played games.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CardLocation, RULES_VERSION, applyExternal, contentsOf, decodeAction, moveAll, startGame } from '@arcs/engine'
import type { FactionId, GameState, NewGameOptions, RoundPlay, RuleResult } from '@arcs/engine'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'

import { PlayedCards } from '../src/components/PlayedCards.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { TurnOrder } from '../src/components/TurnOrder.js'
import { showNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'
import { isRoundOver, orderWords, rowOf, seatsFrom, turnOrder } from '../src/turn-order.js'

;(globalThis as Record<string, unknown>)['React'] = React

const FOUR: FactionId[] = ['red', 'yellow', 'blue', 'white']
const registry = gameRegistry()

/** Every position of a recorded campaign. */
function recorded(name: string): RuleResult[] {
  const { options, journal } = JSON.parse(
    readFileSync(new URL(`../../../saves/campaigns/${name}.json`, import.meta.url), 'utf8'),
  ) as { options: NewGameOptions; journal: string[] }
  const at = [startGame(options, registry)]
  for (const entry of journal) at.push(applyExternal(at.at(-1)!, decodeAction(entry), registry))
  return at
}

/** Every position of a base game with four players, who choose at random and never pass. */
function atRandom(seed: number): RuleResult[] {
  const at = [startGame({ board: 'Board4MixUp1', factions: FOUR, seed, rulesVersion: RULES_VERSION }, registry)]
  for (let i = 0, x = seed; i < 2000; i++) {
    const { continue: cont } = at.at(-1)!
    if (cont.kind !== 'ask') break
    const may = cont.actions.filter((a) => a.type !== 'turn/pass')
    x = (x * 1103515245 + 12345) % 2 ** 31
    at.push(applyExternal(at.at(-1)!, may[Math.floor(x / 2 ** 16) % may.length] ?? cont.actions[0]!, registry))
  }
  return at
}

const base = atRandom(1)
const turns = (state: GameState): Record<string, string> =>
  Object.fromEntries(turnOrder(state).map(({ who, turn }) => [who, turn]))
const isOver = (s: GameState): boolean => s.lead === undefined && s.roundPlays.length > 0
const opening = base.find(({ state: s }) => s.round === 1 && s.lead === undefined)!.state
const led = base.find(({ state: s }) => s.lead !== undefined)!.state
const markup = (state: GameState): string => renderToStaticMarkup(createElement(TurnOrder, { state }))

afterEach(() => showNames(null))

describe('the order of play', () => {
  it.each([
    ['a base game', base],
    ['a campaign', recorded('act-two-chapter-one')],
    ['a campaign with Edicts and Summits', recorded('crises-heavy-fates')],
  ] as const)('is the order the players then act in: %s', (_, at) => {
    let handed = 0
    let leads = 0
    for (let i = 1; i < at.length; i++) {
      const [was, now] = [at[i - 1]!.state, at[i]!.state]
      const [first] = turnOrder(now)
      if (first !== undefined && now.lead !== undefined) expect(first.who).toBe(now.lead.faction)
      if (was.lead === undefined && now.lead !== undefined) leads++
      const isSameRound = was.lead !== undefined && was.lead.cardId === now.lead?.cardId
      if (!isSameRound || was.current === now.current) continue
      const order = turnOrder(was)
      const next = order.slice(order.findIndex((p) => p.who === was.current) + 1).find((p) => p.turn === 'next')
      // Past the last player with cards, the game steps through those with none.
      if (next === undefined) expect(turnOrder(now).some((p) => p.turn === 'now')).toBe(false)
      else {
        expect(now.current).toBe(next.who)
        expect(turns(now)).toMatchObject({ [was.current!]: 'played', [next.who]: 'now' })
        handed++
      }
    }
    expect(leads).toBeGreaterThan(3)
    expect(handed).toBeGreaterThan(6)
  })

  it('starts with the leader, whose turn it is before they play a card', () => {
    expect(turnOrder(opening).map((p) => p.who)).toEqual(seatsFrom(opening, opening.current!))
    expect(Object.values(turns(opening))).toEqual(['now', 'next', 'next', 'next'])
  })

  it('is the next round’s once a round is over, and no one’s turn', () => {
    const over = recorded('crises-heavy-fates').find(({ state }) => isOver(state))!.state
    expect(turnOrder(over).map((p) => p.who)).toEqual(over.initiativeOrder)
    expect(turnOrder(over).every((p) => p.turn === 'next' || p.turn === 'out')).toBe(true)
    expect(orderWords(over)).toMatch(/^Next round: /)
    expect(markup(over)).toContain('>Next round<')
  })

  it('has a player with no cards as out, unless they have played this round', () => {
    const [leader, second] = turnOrder(led).map((p) => p.who) as [FactionId, FactionId]
    const emptied = (who: FactionId): GameState => ({
      ...led,
      cards: moveAll(led.cards, [...contentsOf(led.cards, CardLocation.hand(who))], CardLocation.discard()),
    })
    expect(turns(emptied(second))[second]).toBe('out')
    expect(turns(emptied(leader))[leader]).toBe('now')
    expect(turns({ ...emptied(leader), current: second })[leader]).toBe('played')
  })

  it('is empty where there are no rounds, and once the game is over', () => {
    expect(turnOrder({ ...led, chapter: 0 })).toEqual([])
    expect(markup({ ...led, isOver: true })).toBe('')
    // The cards are dealt and no round has begun.
    expect(Object.values(turns({ ...opening, round: 0 }))).toEqual(['next', 'next', 'next', 'next'])
  })

  it('reads as words, with the players’ names and who has seized the next round', () => {
    const at = { ...led, factions: FOUR, current: 'blue' as const, seized: 'white' as const }
    const state = {
      ...at,
      lead: { ...led.lead!, faction: 'yellow' as const },
      roundPlays: [{ ...led.roundPlays[0]!, faction: 'yellow' as const }],
    }
    showNames({ factions: FOUR, names: { blue: 'alex' } })
    expect(orderWords(state)).toBe(
      'Turn order: Yellow (led), Alex (now), White, Red. White seized the initiative and leads the next round.',
    )
  })

  it('is under the Lead slot: a letter to each player, the one to act lit', () => {
    showNames({ factions: FOUR, names: { [led.current!]: 'zoë' } })
    const rail = renderToStaticMarkup(createElement(PlayedCards, { state: led }))
    expect(rail.indexOf('play-order')).toBeGreaterThan(rail.indexOf('>Lead<'))
    expect([...rail.matchAll(/po-place po-(\w+)"[^>]*>(.)</g)].map((m) => `${m[2]} ${m[1]}`)).toEqual(
      turnOrder(led).map(({ who, turn }) => `${who === led.current ? 'Z' : who[0]!.toUpperCase()} ${turn}`),
    )
    expect(rail).toContain(`aria-label="${orderWords(led)}"`)
  })
})

describe('the played cards in one row', () => {
  /** What the row shows from the left: `R lead` for a card, `B` for the empty place of one to come. */
  const rowIn = (state: GameState): string[] => {
    const rail = renderToStaticMarkup(createElement(PlayedCards, { state }))
    const cards = [...rail.matchAll(/class="slot-card[^"]*" style="[^"]*--at:(-?\d+)" title="(\w)\w* — (\w+)/g)]
    const seats = [...rail.matchAll(/class="po-seat( now)?" style="--at:(-?\d+)"[^>]*><span class="po-place[^>]*>(.)</g)]
    const empty = isRoundOver(state) ? [] : seats
    const at = [
      ...cards.map((m) => [Number(m[1]), `${m[2]!.toUpperCase()} ${m[3]}`] as const),
      ...empty.map((m) => [Number(m[2]), m[3]!] as const),
    ]
    expect(at.map(([place]) => place).sort()).toEqual(at.map((_, i) => i))
    expect(rail).toContain(`--places:${Math.max(1, at.length)}"`)
    return at.sort((a, b) => a[0] - b[0]).map(([, what]) => what)
  }

  it.each([
    ['a base game', base],
    ['a campaign', recorded('act-two-chapter-one')],
    ['a campaign with Edicts and Summits', recorded('crises-heavy-fates')],
  ] as const)('have a place to each card and each player still to play, in order: %s', (_, at) => {
    const seen = new Set<string>()
    for (const { state } of at) {
      const key = JSON.stringify([state.round, state.roundPlays, turnOrder(state)])
      if (seen.has(key)) continue
      seen.add(key)
      const played = state.roundPlays.map((p) => `${p.faction[0]!.toUpperCase()} ${p.kind}`)
      const order = turnOrder(state).map(({ who }) => who[0]!.toUpperCase())
      // Once the round is over, or the game, its cards are in the order they were played.
      const inOrder = order.map((who) => played.find((p) => p[0] === who) ?? who)
      const expected = isRoundOver(state) || order.length === 0 ? played : inOrder
      expect(rowIn(state)).toEqual(expected)
    }
    expect(seen.size).toBeGreaterThan(30)
  })

  it('leave a player who is out of cards their place, between the ones who played', () => {
    const [first, second, third] = turnOrder(led).map((p) => p.who) as [FactionId, FactionId, FactionId]
    const cards = moveAll(led.cards, [...contentsOf(led.cards, CardLocation.hand(second))], CardLocation.discard())
    const [lead] = led.roundPlays as [RoundPlay]
    const roundPlays = [lead, { ...lead, faction: third, kind: 'copy' as const }]
    const skipped = { ...led, cards, current: third, roundPlays }
    const letter = (who: FactionId): string => who[0]!.toUpperCase()
    expect(rowIn(skipped).slice(0, 3)).toEqual([`${letter(first)} lead`, letter(second), `${letter(third)} copy`])
    expect(rowOf(skipped).places).toBe(4)
  })

  it('light the card of whoever is acting, and say in its tip who has seized', () => {
    const rail = renderToStaticMarkup(createElement(PlayedCards, { state: { ...led, seized: led.current } }))
    expect(rail.match(/class="slot-card[^"]* acting"/g)).toHaveLength(1)
    expect(rail).toMatch(/ acting" style="[^"]*" title="\w+ — lead, and seized the initiative"/)
    const over = recorded('crises-heavy-fates').find(({ state }) => isOver(state))!.state
    expect(renderToStaticMarkup(createElement(PlayedCards, { state: over }))).not.toContain(' acting"')
  })

  it('have the word Lead in the first place alone, and the next round’s order as a line of its own', () => {
    expect(markup(opening).match(/>Lead</g)).toHaveLength(1)
    expect(markup(opening).indexOf('>Lead<')).toBeLessThan(markup(opening).indexOf('po-next'))
    // It is lit while its player is to lead, and a tap on any empty place says the whole order.
    expect(markup(opening).match(/class="po-seat now"/g)).toHaveLength(1)
    expect(markup(opening).indexOf('po-seat now')).toBeLessThan(markup(opening).indexOf('>Lead<'))
    expect(markup(opening).split(`title="${orderWords(opening)}"><span class="po-place`)).toHaveLength(5)
    expect(markup(led)).toContain('class="play-order"')
    const over = recorded('crises-heavy-fates').find(({ state }) => isOver(state))!.state
    expect(markup(over)).toContain('class="play-order next"')
  })
})

describe('the player boards', () => {
  it.each(FOUR)('are in the order the players act in, from whoever acts: %s', (current) => {
    const boards = renderToStaticMarkup(createElement(PlayerBoards, { state: led, current }))
    const names = [...boards.matchAll(/class="pb-name-text[^"]*"[^>]*>(\w+)/g)].map((m) => m[1])
    expect(names).toEqual(seatsFrom(led, current))
    expect(seatsFrom(led, current)[0]).toBe(current)
  })
})

describe('the styles', () => {
  const css = readFileSync(join(import.meta.dirname, '../src/styles.css'), 'utf8')

  it('fit four tokens in the narrowest column, with the arrows and the ring', () => {
    const place = /--place: min\(22px, calc\(\(var\(--play-col\) - (\d+)px\) \/ 4\)\)/.exec(css)
    // Three arrows of 4px, six gaps of 2px, the ring's 4px, and the box's own 8px.
    expect(Number(place?.[1])).toBeGreaterThanOrEqual(3 * 4 + 6 * 2 + 4 + 8)
  })

  it('put the cards in one row on a phone, whose places shrink so that none is cut off', () => {
    const from = css.indexOf('/*\n * The flat strip: one row')
    const flat = css.slice(from, css.indexOf('\n}\n', from))
    const rule = (selector: string): string => flat.split(`\n  ${selector} {`)[1]?.split('}')[0] ?? ''
    expect(flat).toContain('(max-width: 640px)')
    expect(rule('.play-rail')).toContain('repeat(var(--places), minmax(0, 68px))')
    // With the Faithful stack or the Doctrine, a line and one place more.
    expect(rule('.play-rail:has(> :is(.stack, .doctrine))')).toContain('minmax(0, 68px)) 1px minmax(0, 68px)')
    expect(rule('.slot-card,\n  .play-order:not(.next) .po-seat')).toContain('order: var(--at)')
    expect(flat).toMatch(/:is\(\.po-title, \.po-then\),\n {2}\.play-order:not\(\.next\) \.po-seat\.down \{\n {4}display: none/)
    // And in the column a place is no box of its own.
    expect(css.slice(0, from)).toMatch(/\.po-seat \{\n {2}display: contents;/)
    expect(css.slice(0, from)).toMatch(/\.po-lead \{\n {2}display: none;/)
  })
})
