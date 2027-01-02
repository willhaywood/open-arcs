/**
 * A roll in the battle window: what is held back while the dice are in the air, which of them a
 * reroll throws again, choosing dice in the tray, the switch for their sound, and how long a bot
 * waits for them (`Dice3D.tsx`, `dice-sound.ts`, and the store's `botPace`).
 *
 * Rendered to markup, with no browser. A tray is then drawn as its first frame, and never lands: a
 * device that asks for less motion is what shows a roll that is over.
 */

import { readFileSync } from 'node:fs'

import {
  CourtPile,
  FACES,
  Location,
  advance,
  contentsOf,
  encodeAction,
  move,
  parseFigureId,
  startGame,
  system,
} from '@arcs/engine'
import type { Action, AdvanceResult, DieRoll, FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Battle, faceWords, rerollOf } from '../src/components/Battle.js'
import { CUT } from '../src/components/Dice3D.js'
import { DIE, THROW_LIMIT_MS } from '../src/dice-throw.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' }

/** Six red ships beside five of yellow's and a city, about to roll, with what red may reroll by. */
function field(cards: { torpedoes?: boolean; skirmishers?: boolean } = {}): AdvanceResult {
  const { state } = startGame({ factions: SEATS, seed: 5, board: 'Board4Frontiers' }, registry)
  const planet = state.board.systems.find((s) => (system(s).buildingSlots ?? 0) >= 2)!
  let figures = state.figures
  for (const id of contentsOf(figures, Location.system(planet))) {
    figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  const put = (color: 'red' | 'yellow', piece: string, n: number): void => {
    const found = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece)
    for (const id of found.slice(0, n)) figures = move(figures, id, Location.system(planet))
  }
  put('red', 'Ship', 6)
  put('yellow', 'Ship', 5)
  put('yellow', 'City', 1)
  const ready: GameState = {
    ...state,
    figures,
    damaged: [],
    current: 'red',
    lores: { ...state.lores, red: cards.torpedoes === true ? ['lore14'] : [] },
    courtCards: cards.skirmishers === true ? move(state.courtCards, 'bc13', CourtPile.secured('red')) : state.courtCards,
  }
  return advance(ready, { type: 'battle/target', faction: 'red', system: planet, enemy: 'yellow', then: STOP }, registry)
}

/** Take an offered action, as the store does: it goes in the journal, and is played. */
function take(r: AdvanceResult, pick: (a: Action) => boolean): AdvanceResult {
  if (r.continue.kind !== 'ask') throw new Error(`not an ask: ${r.continue.kind}`)
  const action = r.continue.actions.find(pick)
  if (action === undefined) throw new Error(`not offered: ${r.continue.actions[0]!.type}`)
  return advance({ ...r.state, journal: [...r.state.journal, encodeAction(action)] }, action, registry)
}
const roll = (r: AdvanceResult, skirmish: number, assault: number, raid: number): AdvanceResult =>
  take(r, (a) => a['skirmish'] === skirmish && a['assault'] === assault && a['raid'] === raid)
const reroll = (r: AdvanceResult, ...indices: number[]): AdvanceResult =>
  take(r, (a) => a.type === 'battle/reroll' && String(a['indices']) === String(indices))

const show = (r: AdvanceResult): string => renderToStaticMarkup(createElement(Battle, { state: r.state, cont: r.continue }))
const count = (markup: string, part: string): number => markup.split(part).length - 1
/** The button that has the dice land, which is there only while some are in the air. */
const IN_THE_AIR = 'class="dice-finish"'

const lessMotion = (): void => {
  vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q.includes('prefers-reduced-motion') }) })
}

beforeEach(() => {
  // React says of every tray that its layout effects do nothing here, which is the point.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a roll with nothing to reroll', () => {
  it('holds back what it came to until the dice have landed', () => {
    const markup = show(roll(field(), 2, 2, 2))
    expect(count(markup, 'class="die"')).toBe(6)
    expect(markup).toContain(IN_THE_AIR)
    expect(markup).not.toContain('bt-tally')
    expect(markup).not.toContain('Your force')
  })

  it('is over at once on a device that asks for less motion', () => {
    lessMotion()
    const markup = show(roll(field(), 2, 2, 2))
    expect(count(markup, 'class="die"')).toBe(6)
    expect(markup).not.toContain(IN_THE_AIR)
    expect(markup).toContain('class="bt-tally da-tally"')
    expect(markup).toContain('Your force')
  })
})

describe('a roll that a card may reroll', () => {
  const both = { torpedoes: true, skirmishers: true }

  it('is thrown before it is asked about', () => {
    const r = roll(field(both), 2, 2, 2)
    expect(r.continue.kind === 'ask' && r.continue.actions[0]!.type).toBe('battle/reroll')
    const markup = show(r)
    expect(markup).toContain(IN_THE_AIR)
    expect(markup).not.toContain('Keep these dice')
    expect(markup).not.toContain('dice-pick')
    // Which may be chosen is not given away while they fly.
    expect(markup).not.toContain('locked')
  })

  it('has a button for each die, saying what it shows, and only those the card may reroll can be chosen', () => {
    lessMotion()
    const r = roll(field(both), 2, 2, 2)
    const markup = show(r)
    expect(markup).toContain('Keep these dice')
    expect(count(markup, 'class="dice-pick"')).toBe(6)
    expect(count(markup, 'class="die"')).toBe(2)
    expect(count(markup, 'class="die locked"')).toBe(4)
    expect(count(markup, 'cannot reroll this" disabled=""')).toBe(4)
    const rolls = (r.continue.kind === 'ask' ? r.continue.actions[0]!['rolls'] : []) as DieRoll[]
    const source = r.continue.kind === 'ask' ? String(r.continue.actions[0]!['source']) : ''
    expect(source).toBe('Skirmishers')
    for (const d of rolls) {
      const title = `${d.die} — ${faceWords(d)}${d.die === 'Skirmish' ? '' : `. ${source} cannot reroll this`}`
      expect(markup).toContain(`title="${title}"`)
    }
  })

  it('can have either of two dice alike chosen, where the card takes only one', () => {
    lessMotion()
    const r = roll(field({ skirmishers: true }), 6, 0, 0)
    const actions = r.continue.kind === 'ask' ? r.continue.actions : []
    const faces = (actions[0]!['rolls'] as DieRoll[]).map((d) => d.face)
    expect(new Set(faces).size).toBeLessThan(6)
    expect(Math.max(...actions.map((a) => (a['indices'] as number[]).length))).toBe(1)
    expect(show(r)).toContain('up to <strong>1</strong>')
    expect(count(show(r), 'class="die"')).toBe(6)
    expect(show(r)).not.toContain('cannot reroll this')
  })

  it('is not thrown again when it is kept, for the next card or for the hits', () => {
    const second = reroll(roll(field(both), 2, 2, 2))
    const next = show(second)
    expect(next).toContain('Seeker Torpedoes')
    expect(next).toContain('Keep these dice')
    expect(next).not.toContain(IN_THE_AIR)
    const hits = show(reroll(second))
    expect(hits).toContain('bt-tally')
    expect(hits).not.toContain(IN_THE_AIR)
  })

  it('is thrown again where dice went back in the cup, with the ones that were kept in their places', () => {
    const second = reroll(roll(field(both), 2, 2, 2), 0)
    expect(show(second)).toContain(IN_THE_AIR)
    expect(show(second)).not.toContain('Keep these dice')
    const last = reroll(reroll(roll(field(both), 2, 2, 2)), 2, 3)
    expect(show(last)).toContain(IN_THE_AIR)
    expect(show(last)).not.toContain('bt-tally')
  })
})

describe('the reroll sent for the dice picked', () => {
  const dice: DieRoll[] = [
    { die: 'Skirmish', face: 2 },
    { die: 'Assault', face: 2 },
    { die: 'Assault', face: 5 },
    { die: 'Assault', face: 2 },
  ]
  /** One offer for each set of faces, as the engine makes them, naming the first that show them. */
  const offers: Action[] = [[0], [2], [0, 2], [0, 1], [0, 1, 2], [0, 1, 3], [0, 1, 2, 3], []].map((indices) => ({
    type: 'battle/reroll',
    rolls: dice,
    indices,
    source: "Empath's Vision",
  }))

  it('is of those dice, and not of others that show the same', () => {
    expect(rerollOf(offers, [3])).toEqual({ ...offers[0], indices: [3] })
    expect(rerollOf(offers, [1])).toEqual({ ...offers[0], indices: [1] })
    expect(rerollOf(offers, [3, 2])).toEqual({ ...offers[2], indices: [2, 3] })
    expect(rerollOf(offers, [])).toEqual(offers.at(-1))
  })

  it('is nothing for dice that are not on offer', () => {
    expect(rerollOf(offers.slice(0, 2), [0, 2])).toBeUndefined()
    expect(rerollOf([], [])).toBeUndefined()
  })

  it('changes only them, in the game', () => {
    const r = roll(field({ torpedoes: true }), 0, 6, 0)
    const actions = r.continue.kind === 'ask' ? r.continue.actions : []
    const rolls = actions[0]!['rolls'] as DieRoll[]
    const twin = rolls.findIndex((d, i) => rolls.findIndex((e) => e.face === d.face) < i)
    expect(twin).toBeGreaterThan(0)
    expect(actions.some((a) => String(a['indices']) === String(twin))).toBe(false)
    const after = advance(r.state, rerollOf(actions, [twin])!, registry).state.lastRoll!.dice
    expect(after.filter((_, i) => i !== twin)).toEqual(rolls.filter((_, i) => i !== twin))
  })
})

describe('a hit with no roll behind it', () => {
  it('is there to be placed at once, and has no tray', () => {
    const r = roll(field(), 2, 2, 2)
    const { lastRoll: _, ...state } = r.state
    const markup = renderToStaticMarkup(createElement(Battle, { state, cont: r.continue }))
    expect(markup).not.toContain('dice-tray')
    expect(markup).toContain('Your force')
  })
})

describe("the attacker's side", () => {
  /** Red choosing its dice, and then which of its own ships to damage, as `view` has them. */
  const asked = (view: SeatView): string[] => {
    lessMotion()
    vi.spyOn(store, 'seatView').mockReturnValue(view)
    const rolled = roll(field(), 0, 6, 0)
    expect(rolled.continue.kind === 'ask' && rolled.continue.actions[0]!['phase']).toBe('self')
    return [show(field()), show(rolled)]
  }

  it('is yours to the player attacking, and on a screen that plays every seat', () => {
    for (const view of [{ kind: 'hotseat' }, { kind: 'seat', faction: 'red' }] as const) {
      const [gather, damage] = asked(view)
      expect(gather).toContain('Your force')
      expect(damage).toContain('Your force')
      expect(damage).toContain('ships from your force')
    }
  })

  it('is the attacker\'s to the player attacked and to anyone watching', () => {
    for (const view of [{ kind: 'seat', faction: 'yellow' }, { kind: 'spectator' }] as const) {
      const [gather, damage] = asked(view)
      for (const markup of [gather!, damage!]) expect(markup).not.toMatch(/your force/i)
      expect(gather).toContain('red force')
      expect(damage).toContain('ships from red force')
    }
  })
})

describe('the words for a face', () => {
  it('name all that is on it', () => {
    const words = (die: DieRoll['die']): string[] => FACES[die].map((_, i) => faceWords({ die, face: i + 1 }))
    expect(new Set(words('Skirmish'))).toEqual(new Set(['1 hit', 'blank']))
    expect(words('Assault')).toContain('2 hits')
    expect(words('Assault')).toContain('1 hit, intercept')
    expect(words('Raid')).toContain('1 building hit, 1 self-hit')
    expect(words('Raid')).toContain('1 key, 1 self-hit')
  })
})

describe('the sound of the dice', () => {
  const sound = async (): Promise<typeof import('../src/dice-sound.js')> => {
    vi.resetModules()
    return import('../src/dice-sound.js')
  }
  const kept = new Map<string, string>()
  beforeEach(() => {
    kept.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    })
  })

  it('is off until it is turned on, and stays as it was left', async () => {
    expect((await sound()).diceSoundOn()).toBe(false)
    ;(await sound()).setDiceSound(true)
    expect((await sound()).diceSoundOn()).toBe(true)
    ;(await sound()).setDiceSound(false)
    expect((await sound()).diceSoundOn()).toBe(false)
  })

  it('makes nothing to play it with while it is off', async () => {
    const made = vi.fn()
    vi.stubGlobal('AudioContext', made)
    const { knock, wakeDiceSound } = await sound()
    wakeDiceSound()
    knock(1, false)
    expect(made).not.toHaveBeenCalled()
  })

  it('works where nothing can be kept', async () => {
    const refuse = (): never => {
      throw new Error('no storage')
    }
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse })
    const { diceSoundOn, setDiceSound } = await sound()
    expect(diceSoundOn()).toBe(false)
    setDiceSound(true)
    expect(diceSoundOn()).toBe(true)
  })

  it('has its switch in the window before a die is rolled', () => {
    expect(show(field())).toContain('aria-label="Dice sound"')
  })
})

describe('a bot that has rolled', () => {
  const BOT_PACE = 1500

  it('leaves the dice time to land, and takes its usual pace after that', async () => {
    vi.useFakeTimers()
    vi.resetModules()
    const { store } = await import('../src/store.js')
    const journal = (): readonly string[] => store.result?.state.journal ?? []
    try {
      const bots: FactionId[] = ['red', 'yellow', 'blue']
      store.start({ board: 'Board3Frontiers', factions: bots, seed: 3, bots, botLevel: 'easy' })
      for (let i = 0; i < 400 && journal().at(-1)?.startsWith('battle/roll(') !== true; i++) {
        if (store.interlude !== null) store.dismissInterlude()
        store.stepBotOnce()
      }
      expect(journal().at(-1)).toMatch(/^battle\/roll\(/)
      const rolled = journal().length
      vi.advanceTimersByTime(THROW_LIMIT_MS - 1)
      expect(journal()).toHaveLength(rolled)
      vi.advanceTimersByTime(1)
      expect(journal()).toHaveLength(rolled + 1)
      vi.advanceTimersByTime(BOT_PACE)
      expect(journal()).toHaveLength(rolled + 2)
    } finally {
      store.reset()
      vi.useRealTimers()
    }
  })

  it('does not wait for a reroll that kept every die', async () => {
    vi.resetModules()
    const { store } = await import('../src/store.js')
    const paced = store as unknown as { result: AdvanceResult | null; botPace: () => number }
    const second = roll(field({ torpedoes: true, skirmishers: true }), 2, 2, 2)
    const pace = (r: AdvanceResult): number => {
      paced.result = r
      return paced.botPace()
    }
    expect(pace(second)).toBe(THROW_LIMIT_MS)
    expect(pace(reroll(second, 0))).toBe(THROW_LIMIT_MS)
    expect(pace(reroll(second))).toBe(BOT_PACE)
    paced.result = null
  })
})

describe('the styles the throw is worked out for', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  const rule = (selector: string, from = 0): string => {
    const at = css.indexOf(`\n${selector} {`, from)
    if (at < 0) throw new Error(`no rule for ${selector}`)
    return css.slice(at, css.indexOf('}', at))
  }

  it('draw a die the size it is thrown at', () => {
    const side = rule('.die-side')
    expect(side).toContain(`width: ${DIE - 2 * CUT}px`)
    expect(side).toContain(`height: ${DIE - 2 * CUT}px`)
    expect(side).toContain(`translateZ(${DIE / 2}px)`)
    // The picture is of the whole side, edges and all.
    const art = rule('.die-side img,\n.die-side svg')
    expect(art).toContain(`inset: -${CUT}px`)
    expect(art).toContain(`width: ${DIE}px`)
  })

  it('let the dice fly to the edges of the window, at its own padding', () => {
    expect(rule('.da-modal')).toContain('padding: 18px var(--da-side) 20px')
    const phone = css.slice(css.indexOf('.da-backdrop > .da-modal {\n    --da-side'))
    expect(phone.slice(0, phone.indexOf('}'))).toMatch(/--da-side: 12px;[\s\S]*padding: 12px;/)
    expect(rule('.dice-clip')).toContain('calc(-1 * var(--da-side))')
    expect(rule('.dice-clip')).toContain('overflow: hidden')
  })

  it('give the tray one width, with or without a scroll bar in the window or a watcher’s panel', () => {
    // Its height follows its width, and a scroll bar that came and went with it blanked the page.
    const boxes = '.da-modal:has(.dice-tray),\n.dialogs:has(> .watching .dice-tray)'
    expect(rule(boxes)).toContain('scrollbar-gutter: stable')
    const older = css.slice(css.indexOf('@supports not (scrollbar-gutter: stable) {')).slice(0, 200)
    expect(older.replace(/\s+/g, ' ')).toContain(`${boxes.replace('\n', ' ')} { overflow-y: scroll;`)
  })
})
