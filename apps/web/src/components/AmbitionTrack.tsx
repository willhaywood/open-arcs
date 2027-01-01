/**
 * The ambitions panel, to the right of the map — as on the physical board.
 *
 * Uses the real board artwork (`ambitions.webp`, 431x1224) as the backdrop and overlays the
 * live state at percentage positions measured from that image: available markers on the
 * three hex slots at the top, and declared markers inside the matching ambition box. Below
 * it sits the chapter strip (`chapter-N.webp`) and the power goal token for this player
 * count (`goal-27` at four players, `goal-30` at three, `goal-33` at two — the 39 - 3n threshold).
 *
 * At two players the boxes also carry the **out-of-play resources**, which score as a third player
 * (rulebook p19). They are shown as a count against the ambition they feed, because a player who
 * cannot see what the phantom holds cannot tell whether declaring is worth anything.
 *
 * In a campaign whose Believer kept their fate, an ambition may have an Ideal in its box, and one
 * closed by its Ideal is flagged with the reason as the others are offered (docs/29 section 7). In
 * Act III one may be closed for want of an Ideal, or for want of a Faithful card, and a Rival who
 * destroys the Believer's city is asked here which Ideal to remove (docs/30 section 8.8).
 *
 * In one whose Magnate kept theirs, a Monopoly's supply is a count in the box it goes toward, as a
 * Cartel's is, the Warlord box has the War Profiteer marker, and the supply under the panel says
 * who has each Monopoly, or how near anyone is to one (docs/29 section 8).
 *
 * In one whose Founder kept theirs, the ambition with the Commonwealth Ambition marker has it in
 * its box, and says how it stands with the Members counted as one player (docs/29 section 9). And
 * in one whose Steward is kept for Act III, the Sponsored ambition has its token (docs/30 section
 * 8.1).
 *
 * In one with the Conspirator, their Conspiracies are at the foot of the boxes they are on, face
 * down, or by their colors to the Conspirator's own seat in a joined game (docs/30 section 6.7).
 *
 * In one with the Guardian, the sixth ambition's tile is a box of the panel too, under the one it
 * may be declared in place of (`ambition-layout.ts`).
 *
 * If the artwork is missing the panel falls back to a plain readable list.
 */

import {
  DOMINANT_FAITH,
  MONOPOLIES,
  believer,
  closedByIdeal,
  closedToUnfaithful,
  closedWithoutIdeal,
  commonwealthOn,
  faithInForce,
  hasTheMost,
  inPlay,
  lawInForce,
  monopoliesInPlay,
  monopolist,
  monopolyScrapped,
  placedConspiracies,
  guildSupremacy,
  sponsoredAmbition,
  trustTokens,
  warProfiteering,
} from '@arcs/campaign'
import {
  CARTELS,
  IRE_OF_THE_KEEPERS,
  IRE_OF_THE_TYCOONS,
  Location,
  OATH_OF_PEACE,
  RESOURCES,
  ResourceSlot,
  VOW_OF_SURVIVAL,
  ambitionsForStrength,
  contentsOf,
  courtCard,
  findLore,
  hasGuild,
  hasLore,
  isFaithfulCard,
  metric,
  parseCardId,
  phantomHolding,
  resourcesHad,
  scoreAsOne,
  supplyOf,
} from '@arcs/engine'
import type { Action, Ambition, AmbitionMarker, Continue, FactionId, FaithfulSide, GameState, Resource } from '@arcs/engine'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { ART_WIDTH, ambitionLayout } from '../ambition-layout.js'
import { ambitionFlash, liveFlash } from '../move-events.js'
import { canAct } from '../multiplayer/seat.js'
import type { SeatView } from '../multiplayer/seat.js'
import { playerName } from '../names.js'
import { standingOf } from '../standings.js'
import { store, useMoves } from '../store.js'
import { colorOf } from '../theme.js'
import { asset } from '../assets.js'
import { CommonwealthMark } from './CommonwealthMark.js'
import { Conspiracy, conspiracyTip, seesConspiracies } from './Conspiracy.js'
import { FateReader } from './FateReader.js'
import { Ideal } from './Ideal.js'
import { EconomyPanel } from './Economy.js'
import { EmpathyPanel } from './Empathy.js'
import { GuildSupremacyPanel } from './GuildSupremacy.js'
import { MartialLawPanel } from './MartialLaw.js'
import { SponsoredToken } from './SponsoredToken.js'
import { StandingCard, StandingFlag } from './Standing.js'
import { WarProfiteer } from './WarProfiteer.js'
import { Watching } from './Watching.js'

/**
 * The ambition a Cartel's supply counts toward, as `metric` counts it. The Weapon Cartel's counts
 * toward none, by its errata, so it has no row.
 */
const CARTEL_ROW: Readonly<Partial<Record<Resource, Ambition>>> = {
  Material: 'Tycoon',
  Fuel: 'Tycoon',
  Psionic: 'Empath',
  Relic: 'Keeper',
}

/** A supply that counts toward an ambition for one player: a Cartel's, or a Monopoly's. */
interface SupplyClaim {
  readonly card: string
  readonly name: string
  readonly resource: Resource
  readonly row: Ambition
  readonly holder: FactionId
}

/**
 * Every Cartel and Monopoly someone has whose supply counts toward an ambition. The Weapon
 * Monopoly's counts toward Warlord, under War Profiteering, where the Weapon Cartel's counts toward
 * none. A game has no resource with both cards.
 */
export function supplyClaims(state: GameState): readonly SupplyClaim[] {
  const claims = [
    ...CARTELS.map(([card, resource]) => ({
      card,
      name: courtCard(card).name,
      resource,
      row: CARTEL_ROW[resource],
      holder: state.factions.find((f) => hasGuild(state, f, card)),
    })),
    ...MONOPOLIES.map(({ id, name, resource }) => ({
      card: id,
      name,
      resource,
      row: resource === 'Weapon' && warProfiteering(state) ? ('Warlord' as const) : CARTEL_ROW[resource],
      holder: monopolist(state, resource),
    })),
  ]
  return claims.flatMap(({ row, holder, ...rest }) => (row === undefined || holder === undefined ? [] : [{ ...rest, row, holder }]))
}

/** The Edenguard tile's words: what it counts, how it is declared, and what each player has now. */
export function edenguardTip(state: GameState): string {
  const counts = state.factions.map((f) => `${playerName(f)} ${metric(state, f, 'Edenguard')}`)
  return `Edenguard: control the most Material and Fuel planets. Any card that declares Tycoon may declare it instead. Now: ${counts.join(', ')}.`
}

/** The Blightkin tile's words, as the Edenguard's are. */
export function blightkinTip(state: GameState): string {
  const counts = state.factions.map((f) => `${playerName(f)} ${metric(state, f, 'Blightkin')}`)
  return `Blightkin: control the most systems with fresh Blight. Any card that declares Empath may declare it instead. Now: ${counts.join(', ')}.`
}

/** The War Profiteer marker's words: the law, and what each player's Warlord comes to by it. */
export function warlordTip(state: GameState): string {
  const counts = state.factions.map((f) => {
    const all = metric(state, f, 'Warlord')
    const trophies = contentsOf(state.figures, Location.trophies(f)).length
    const weapons = all - trophies
    return `${playerName(f)} ${all} (${trophies} ${trophies === 1 ? 'Trophy' : 'Trophies'}, ${weapons} Weapon${weapons === 1 ? '' : 's'})`
  })
  const twice = guildSupremacy(state) ? ', each Guild card as 2' : ''
  return `War Profiteering: Warlord counts the Weapons a player has with their Trophies, Guild cards among them${twice}. Now: ${counts.join(', ')}.`
}

/**
 * The Commonwealth Ambition marker's words: how the ambition it is on is scored, what everyone
 * comes to now, and what that would pay.
 */
export function commonwealthTip(state: GameState, ambition: Ambition): string {
  const score = scoreAsOne(state, ambition)
  if (score === undefined) return ''
  const { members, total, first, pot, paid } = score
  const count = (f: FactionId): string => `${playerName(f)} ${metric(state, f, ambition)}`
  const rivals = state.factions.filter((f) => !members.includes(f))
  const phantom = phantomHolding(state, ambition)
  const counts = [
    `the Commonwealth ${total}${members.length === 0 ? ', with no Members' : ` (${members.map(count).join(', ')})`}`,
    ...rivals.map(count),
    ...(phantom === 0 ? [] : [`the out-of-play resources ${phantom}`]),
  ]
  const winner = Object.keys(paid)[0] as FactionId | undefined
  const now =
    first === 'group'
      ? `the Commonwealth wins it, and its ${pot} Power is split evenly: ${Math.floor(pot / members.length)} for each Member`
      : first === 'rival' && winner !== undefined
        ? `${playerName(winner)} wins it from outside the Commonwealth, for twice its ${pot} Power`
        : first === undefined
          ? 'nobody counts anything toward it'
          : first === 'tied'
            ? 'first place is tied, so it pays nobody'
            : 'the out-of-play resources lead, so it pays nobody'
  return `Commonwealth Ambition: the Members count toward ${ambition} as one player, and only an untied first place pays. ${upper(counts.join(', '))}. As it stands, ${now}.`
}

/** The Sponsored token's words: what declaring the ambition it is on brings. */
export function sponsoredTip(state: GameState, ambition: Ambition): string {
  const held = trustTokens(state).length
  const take = held === 0 ? 'takes a resource from the Imperial Trust, which is empty now' : `takes 1 of the ${held} resource${held === 1 ? '' : 's'} in the Imperial Trust`
  return `Sponsored token: whoever declares ${ambition} ${take}, and gains the second place Power of the marker they place. An Outlaw who does becomes a Regent. The token then goes back to the First Regent tile.`
}

const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** A resource's Monopoly in words: who has it, or how near anyone is to it. */
export function monopolyTip(state: GameState, resource: Resource): string {
  if (monopolyScrapped(state, resource)) {
    return `The ${resource} Monopoly is scrapped, so nobody can have it. What players still have of it goes back to an ordinary supply when spent. Click to read the card.`
  }
  const holder = monopolist(state, resource)
  const shares = state.factions.flatMap((f) => {
    const n = resourcesHad(state, f, resource)
    return n === 0 ? [] : [`${playerName(f)} has ${n}`]
  })
  const next = hasTheMost(state, resource)
  const all = inPlay(state, resource)
  return [
    holder === undefined
      ? `Nobody has the ${resource} Monopoly.`
      : `${playerName(holder)} has the ${resource} Monopoly: what is left in the supply counts as theirs, and they cannot spend it.`,
    `Of the ${all} ${resource} in play, ${shares.length === 0 ? 'nobody has any' : shares.join(', ')}.`,
    next === undefined || next === holder
      ? `More than half takes it when the Edicts resolve.`
      : `${playerName(next)} takes it when the Edicts resolve, with more than half.`,
    'Click to read the card.',
  ].join(' ')
}

/**
 * The kept Founder's question, as they declare: whether the Commonwealth Ambition marker goes on
 * that row.
 */
const MARK = 'campaign/commonwealth-mark'

/** The Conspirator's, as they refill the Court: which row, of those with no marker, a token goes on. */
const PLOT = 'campaign/conspirator-box'

/** Breaking the Faith's, of whoever destroyed the Believer's city: which row an Ideal comes off. */
const REMOVE = 'campaign/remove-ideal'

/** Imperial Sponsor's, of the First Regent: which row the Sponsored token goes on, or stays on. */
const SPONSOR = 'campaign/sponsor'

/**
 * The questions this track asks of one ambition alone, or that declare none, so no other is closed
 * to them.
 */
const NOT_EVERY_AMBITION = ['campaign/witness-declare', 'campaign/rebuke-declare', MARK, PLOT, REMOVE, SPONSOR]

/** How far above its box's middle an Ideal is drawn, in the board art's pixels. */
const IDEAL_LIFT = 27

/** How far below it the Conspiracies are, at the foot of the box. */
const PLOT_DROP = 52

/** Where the `i`th of `n` Conspiracies in a box is across it: side by side, or lapped where many. */
export const plotX = (i: number, n: number): string => `${Number((11 + i * Math.min(14, 78 / Math.max(n - 1, 1))).toFixed(2))}%`

/** The height of the flash on a box just declared, in the same pixels. */
const EVENT_HEIGHT = 184

/** Centres of the three hex slots for undeclared markers. */
const HEX_X = ['18%', '50%', '82%']

const percent = (fraction: number): string => `${Number((fraction * 100).toFixed(4))}%`

function markerSrc(m: AmbitionMarker): string {
  return asset(`game-assets/ambition/ambition-values-${m.high}-${m.low}.webp`)
}

/**
 * The lore whose holder may not declare one ambition: the Peacekeeper's, the Survivalist's and the
 * Redeemer's, and the Guardian's.
 */
const CLOSED_BY_LORE: readonly (readonly [Ambition, string])[] = [
  ['Warlord', OATH_OF_PEACE],
  ['Tyrant', VOW_OF_SURVIVAL],
  ['Keeper', IRE_OF_THE_KEEPERS],
  ['Tycoon', IRE_OF_THE_TYCOONS],
]

/**
 * The ambitions a question to declare would have offered but for their Ideal, or for a lore card
 * the player holds (`CLOSED_BY_LORE`), each with the reason. Every such question offers any
 * ambition to a player whose card is Faithful, but the Witnesses' and the Edict's, which are one
 * ambition's alone. The Commonwealth Ambition marker's declares nothing, and nor does the
 * Conspirator's of a box to put a token in, Breaking the Faith's or Imperial Sponsor's. A card that
 * declares one ambition closes no other, so Keeper, say, is said to be closed only where there are
 * several to choose from, or the card is Faithful, to which the laws on faith can leave one. Tycoon
 * is wherever Edenguard is offered, which any card that declares it does. An ambition on offer is
 * never closed: Judge Sets Agenda declares with no card, so past any Ideal.
 *
 * `asked` is whether the reader is the player asked. Anyone else is told whose card it is, and a
 * card played face down is not said to be other than Faithful.
 */
export function closedAmbitions(
  state: GameState,
  cont: Continue | undefined,
  asked = true,
): readonly (readonly [Ambition, string])[] {
  if (cont?.kind !== 'ask' || cont.actions.some((a) => NOT_EVERY_AMBITION.includes(a.type))) return []
  const any =
    cont.actions.filter((a) => a['ambition'] !== undefined).length > 1 ||
    state.roundPlays.some((p) => p.faction === cont.faction && p.kind !== 'copy' && isFaithfulCard(p.cardId))
  const offered = cont.actions.map((a) => a['ambition'])
  const named = namedByCard(state, cont, asked)
  return state.ambitions.filter((a) => !offered.includes(a)).flatMap((a): readonly (readonly [Ambition, string])[] => {
    const lore = CLOSED_BY_LORE.find(([closed, id]) => closed === a && hasLore(state, cont.faction, id))?.[1]
    if (lore !== undefined && (a === 'Tycoon' ? offered.includes('Edenguard') : any)) {
      return [[a, `${a} closed: ${asked ? 'you hold' : `${playerName(cont.faction)} holds`} ${findLore(lore)!.name}`]]
    }
    const ideal = closedByIdeal(state, cont.faction, a)
    if (ideal !== undefined) return [[a, `${a} closed: its Ideal is ${ideal}`]]
    if (closedWithoutIdeal(state, cont.faction, a)) return [[a, `${a} closed: it has no Ideal`]]
    return named.includes(a) && closedToUnfaithful(state, cont.faction, a)
      ? [[a, `${a} closed: it has an Ideal, and ${asked ? 'your' : `${playerName(cont.faction)}'s`} card is not Faithful`]]
      : []
  })
}

/**
 * The ambitions a question to declare could offer a card that is not Faithful: those the card
 * names, where the card is what declares, or any. None to a reader who may not know the card.
 */
function namedByCard(state: GameState, cont: Extract<Continue, { kind: 'ask' }>, asked: boolean): readonly Ambition[] {
  const played = state.roundPlays.filter((p) => p.faction === cont.faction).at(-1)
  if (played === undefined || (played.kind === 'copy' && !asked)) return []
  return cont.actions.some((a) => a.type === 'ambition/declare' || a.type === 'turn/bards-declare')
    ? ambitionsForStrength(parseCardId(played.cardId).strength, state.ambitions)
    : state.ambitions
}

/** What an Ideal on an ambition does, by the laws in force. */
export function idealTip(state: GameState, ambition: Ambition, side: FaithfulSide): string {
  const faithful = believer(state)
  const others = lawInForce(state, DOMINANT_FAITH) ? ' On a turn you play any other card, you cannot declare it.' : ''
  const worth =
    faithful === undefined
      ? ''
      : state.act === 3
        ? ` Each marker on it counts toward ${playerName(faithful)}'s grand ambitions.`
        : ` Winning it advances ${playerName(faithful)}'s objective by the Power it pays.`
  return `Ideal of ${side}. On a turn you play a Faithful card, you may declare ${ambition} only while the Doctrine is ${side}.${others}${worth}`
}

/** Half the height of a declare flag on a phone (`.amb-flag`, two lines and 37px), in px. */
const FLAG_HALF = 19

/** Campaign: the two tables of what an event would do, and their buttons (docs/10 sections 2cc and 2cd). */
export type Forecast = 'crises' | 'edicts'
const FORECASTS: readonly (readonly [Forecast, string])[] = [
  ['crises', 'Crisis'],
  ['edicts', 'Edicts'],
]

export function AmbitionTrack({
  state,
  cont,
  view,
  onEmpire,
  onForecast,
  forecast = null,
}: {
  state: GameState
  cont?: Continue
  /** Whose screen this is, for what one player alone may see. */
  view?: SeatView
  /** Campaign: opens the Empire sheet from a panel at the foot of the column. */
  onEmpire?: (() => void) | undefined
  /** Campaign: opens and closes the table of what the Crises or the Edicts would do, where there is one. */
  onForecast?: ((which: Forecast) => void) | undefined
  /** Which of them is open. */
  forecast?: Forecast | null
}): JSX.Element {
  const [artBroken, setArtBroken] = useState(false)
  /*
   * The chip tooltips are a fixed-position element rather than CSS `::after`, for two reasons
   * found the hard way: native `title` bubbles are drawn by the browser chrome and never appear
   * in an embedded/streamed view, and a pseudo-element cannot escape the track's `overflow`
   * clipping — the panel is far narrower than a readable sentence. Fixed positioning anchors to
   * the chip's rect and grows leftward over the map, where the room is.
   */
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null)
  const showTip = (e: React.MouseEvent<HTMLElement>): void => {
    const el = e.currentTarget
    const text = el.dataset['tip']
    if (text === undefined) return
    const r = el.getBoundingClientRect()
    setTip({ text, x: r.right, y: r.bottom + 6 })
  }
  const hideTip = (): void => setTip(null)
  /** The standing under the pointer, and where its detail goes. */
  const [over, setOver] = useState<{ ambition: Ambition; x: number; y: number } | null>(null)
  const detail = over === null ? undefined : standingOf(state, over.ambition)
  const threshold = 39 - state.factions.length * 3
  const layout = ambitionLayout(state.ambitions)
  /** The middle of an ambition's box, or `up` above it in the art's pixels, down the panel. */
  const rowY = (a: Ambition, up = 0): string => percent(layout.row(a) - up / layout.height)

  // A bot or another player declaring an ambition flashes that row (see move-events.ts).
  useMoves()
  const flash = liveFlash(store.moveEvents, performance.now(), ambitionFlash)
  const rowFlash =
    flash !== undefined && state.ambitions.includes(flash.value as Ambition) ? (
      <div
        key={`evt-${flash.id}`}
        className="amb-evt evt-flash"
        style={{ top: rowY(flash.value as Ambition), height: percent(EVENT_HEIGHT / layout.height) }}
      />
    ) : null

  /*
   * Populist Demands declares an ambition, and declaring one is a thing you do *to this track* —
   * it was a list of "Declare Tycoon" buttons beside the board that shows the five ambitions and
   * which are already taken. The row you would be claiming is right there, so it is clickable.
   */
  const declarable = new Map<Ambition, Action>()
  if (cont?.kind === 'ask') {
    for (const a of cont.actions) {
      /*
       * Every way an ambition gets declared claims its row here: Populist Demands' free one,
       * the standard declare off the led card, Galactic Bards', and the campaign's Lesser
       * Regent's, Witnesses', Rebuke of the Keepers' and Judge Sets Agenda's. Same gesture, same
       * surface (Phase 4); the "do not declare" way out rides in the board's hint bar. The
       * Commonwealth Ambition marker goes on a row the same way, and so do a Conspiracy as its
       * holder refills the Court and the Sponsored token, and an Ideal comes off one.
       */
      if (
        a.type === 'vox/populist' ||
        a.type === 'ambition/declare' ||
        a.type === 'turn/bards-declare' ||
        a.type === 'campaign/lesser-regent-declare' ||
        a.type === 'campaign/witness-declare' ||
        a.type === 'campaign/rebuke-declare' ||
        a.type === 'campaign/agenda-ambition' ||
        a.type === MARK ||
        a.type === PLOT ||
        a.type === REMOVE ||
        a.type === SPONSOR
      ) {
        declarable.set(a['ambition'] as Ambition, a)
      }
    }
  }

  const mayDeclare = view === undefined || cont === undefined || canAct(cont, view)
  const closed = declarable.size === 0 ? [] : closedAmbitions(state, cont, mayDeclare)
  const ideals = faithInForce(state)?.ideals ?? {}
  const marked = commonwealthOn(state)
  const plots = placedConspiracies(state)
  const seen = seesConspiracies(state, view)
  const sponsored = sponsoredAmbition(state)
  /** How many of the other two markers are in the box the Commonwealth's is in. */
  const besideMark =
    marked === undefined ? 0 : Number(ideals[marked] !== undefined) + Number(marked === 'Warlord' && warProfiteering(state))
  /** And how many of the three are in the box the Sponsored token is in. */
  const besideToken =
    sponsored === undefined
      ? 0
      : Number(ideals[sponsored] !== undefined) + Number(sponsored === 'Warlord' && warProfiteering(state)) + Number(marked === sponsored)

  /*
   * The declare flags hang to the LEFT of the track, each pointing at the row it would claim.
   * The old treatment laid a labelled strip over the row itself — text over the board's own
   * printed text. The flags need to escape the track's `overflow-y: auto` clipping, so they are
   * fixed-position portals anchored to the panel's live rect, the same trick the chip tooltips
   * use (see the note above) — re-measured on render, resize and scroll.
   *
   * And whenever the panel or its column changes size. A page loaded on a declare question is
   * measured before the display font arrives, and the font then makes the bar above and the player
   * boards below taller. That moves the panel down, and a column left too short for its contents
   * gets a scrollbar, which narrows the panel. The column is watched as well as the panel because a
   * panel that only moves keeps its size.
   *
   * On a phone the track is in a box that scrolls (`.board-rest`). A declare question brings its
   * rows to the middle of the box, or its first to the top if they do not all fit, and so does
   * coming back to it from another tab. A flag scrolled out of the box is not drawn, nor one past
   * its top edge, where it would lie over the hint's button. None is while another tab is up, when
   * the panel has no size. On anything larger the box has none, and every flag is drawn.
   */
  const panelRef = useRef<HTMLDivElement>(null)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const [box, setBox] = useState<DOMRect | null>(null)
  const rows = [...declarable.keys()].map((a) => layout.row(a))
  useLayoutEffect(() => {
    const rest = panelRef.current?.closest('.board-rest')
    const bringRows = (p: DOMRect): void => {
      if (!rest || rows.length === 0) return
      const b = rest.getBoundingClientRect()
      const [first, last] = [Math.min(...rows), Math.max(...rows)].map((row) => p.top + p.height * row - b.top)
      rest.scrollTop += Math.min((first! + last! - b.height) / 2, first! - 24)
    }
    let shown = false
    const measure = (): void => {
      const p = panelRef.current?.getBoundingClientRect()
      if (p !== undefined && p.height > 0 && !shown) bringRows(p)
      shown = p !== undefined && p.height > 0
      // Read again, as bringing its rows into view has moved it.
      setAnchor(panelRef.current?.getBoundingClientRect() ?? null)
      setBox(rest?.getBoundingClientRect() ?? null)
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    const ro = new ResizeObserver(measure)
    for (const el of [panelRef.current, panelRef.current?.parentElement, rest]) if (el) ro.observe(el)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      ro.disconnect()
    }
    // Re-measure when the ask changes: the flags only exist during a declare moment. And when the
    // art fails, which swaps the panel for the plain list.
  }, [cont, artBroken])

  const flagTop = (a: Ambition): number => (anchor === null ? 0 : anchor.top + anchor.height * layout.row(a))
  const inView = (a: Ambition): boolean =>
    box === null || box.height === 0 || (flagTop(a) >= box.top + FLAG_HALF && flagTop(a) < box.bottom)

  const declaredByAmbition = new Map<Ambition, AmbitionMarker[]>()
  for (const d of state.declared) {
    const list = declaredByAmbition.get(d.ambition) ?? []
    list.push(d.marker)
    declaredByAmbition.set(d.ambition, list)
  }

  /*
   * The claim strip has to survive the art failing to load.
   *
   * This early return sits *before* the track's own markup, so putting the Populist Demands buttons
   * only in the main return would leave that decision undrawable whenever the artwork 404s — and
   * the action panel steps aside for anything this surface claims, so the game would stop. The
   * renderability invariant cannot catch this: it asks who owns an Ask, not whether a runtime
   * branch inside the owner happens to draw it.
   */
  /*
   * The flags are on `body`, and the track they point at is open to everyone, so neither is inside
   * `App`'s `Watching`. They have their own: a watcher sees which rows are open and cannot press one.
   */
  const claims =
    declarable.size === 0 || anchor === null || anchor.height === 0
      ? null
      : createPortal(
          <Watching canAct={mayDeclare}>
            {[...declarable.entries()].filter(([a]) => inView(a)).map(([a, action]) => (
              <button
                key={`declare-${a}`}
                type="button"
                className="amb-flag"
                style={{
                  top: flagTop(a),
                  left: anchor.left - 10,
                }}
                title={String(action['label'] ?? `Declare ${a}`)}
                onClick={() => store.apply(action)}
              >
                {action.type === MARK
                  ? `Put the marker on ${a}`
                  : action.type === PLOT
                    ? `Put a Conspiracy on ${a}`
                    : action.type === REMOVE
                      ? `Remove the Ideal from ${a}`
                      : action.type === SPONSOR
                        ? `${a === sponsored ? 'Leave the token' : 'Put the token'} on ${a}`
                        : `Declare ${a}`}
              </button>
            ))}
            {closed.filter(([a]) => inView(a)).map(([a, why]) => (
              <span
                key={`closed-${a}`}
                className="amb-flag closed"
                style={{ top: flagTop(a), left: anchor.left - 10 }}
              >
                {why}
              </span>
            ))}
          </Watching>,
          document.body,
        )

  /*
   * The Empire sheet's door, in Imperial purple as on the First Regent's standing tag. It was a
   * toolbar button; down here it costs the header nothing (docs/10 section 2ca). Under it, while
   * the law is in force, is the reminder card of Martial Law, of Guild Supremacy and of Empathy for
   * All, and the Magnate's Economy card.
   */
  const empire =
    onEmpire === undefined ? null : (
      <>
        <div className="empire-row">
          <button type="button" className="empire-panel" onClick={onEmpire}>
            Empire
          </button>
          {FORECASTS.map(([which, name]) => (
            <button
              key={which}
              type="button"
              className={`empire-panel ${which}${forecast === which ? ' on' : ''}`}
              aria-expanded={forecast === which}
              disabled={onForecast === undefined}
              onClick={() => onForecast?.(which)}
            >
              {name}
            </button>
          ))}
        </div>
        <MartialLawPanel state={state} />
        <GuildSupremacyPanel state={state} />
        <EconomyPanel state={state} />
        <EmpathyPanel state={state} />
      </>
    )

  if (artBroken) {
    return (
      <div className="amb-wrap" ref={panelRef}>
        <AmbitionFallback state={state} threshold={threshold} />
        {claims}
        {empire}
      </div>
    )
  }

  return (
    <div className="ambition-track">
      {tip !== null && (
        <div className="amb-tip" style={{ left: tip.x, top: tip.y }}>
          {tip.text}
        </div>
      )}
      {over !== null && detail !== undefined ? <StandingCard standing={detail} x={over.x} y={over.y} /> : null}
      <div className="ambition-panel" ref={panelRef} style={{ width: percent(layout.width), aspectRatio: `${ART_WIDTH} / ${layout.height}` }}>
        {/* The board's art, in one piece, or cut where a mode's ambition has its tile. */}
        {layout.slices.map(({ from, to, down }, i) => (
          <div
            key={`art-${from}`}
            className="ambition-slice"
            style={{ top: percent((from + down) / layout.height), height: percent((to - from) / layout.height) }}
          >
            <img
              className="ambition-art"
              src={asset('game-assets/ambitions.webp')}
              alt={i === 0 ? 'Ambitions' : ''}
              style={{ top: percent(-from / (to - from)) }}
              onError={() => setArtBroken(true)}
            />
          </div>
        ))}
        {layout.tiles.map(({ ambition, src, top, height }) => (
          <img
            key={`tile-${ambition}`}
            className="ambition-tile"
            src={asset(src)}
            alt={ambition}
            style={{ top: percent(top / layout.height), height: percent(height / layout.height) }}
            onMouseEnter={showTip}
            onMouseLeave={hideTip}
            data-tip={ambition === 'Blightkin' ? blightkinTip(state) : edenguardTip(state)}
          />
        ))}

        {/* Undeclared markers sit on the hex slots. */}
        {state.ambitionable.slice(0, 3).map((m, i) => (
          <img
            key={`${m.high}-${m.low}-${i}`}
            className="amb-marker"
            src={markerSrc(m)}
            alt={`${m.high}/${m.low}`}
            style={{ left: HEX_X[i], top: percent(layout.hex) }}
          />
        ))}

        {/* Populist Demands — click the ambition's row to declare it. */}
        {claims}

        {/* A declaration, flashed on the row it claimed. */}
        {rowFlash}

        {/*
          * Who is winning each, in a flag beside its box, declared or not. The six out-of-play
          * resources of two players are in it as a count of their own.
          */}
        {state.ambitions.map((a) => {
          const standing = standingOf(state, a)
          return standing === undefined ? null : (
            <StandingFlag
              key={`standing-${a}`}
              standing={standing}
              top={rowY(a)}
              onEnter={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                setOver({ ambition: a, x: r.left - 6, y: (r.top + r.bottom) / 2 })
              }}
              onLeave={() => setOver(null)}
            />
          )
        })}

        {/*
          * The Cartels' supply claim (docs/13): while secured, the holder counts the entire token
          * supply of that resource toward an ambition (`CARTEL_ROW`). On a table the tokens sit on
          * the card; here the claim would be invisible, so it is a
          * count on the row. Tycoon's two Cartels sit side by side. A Monopoly's is the same claim.
          *
          * Shown whenever the card is held, **including at zero**: a held Cartel at 0 supply is
          * still the standing claim that rivals' scoring discards will land on.
          */}
        {supplyClaims(state).map(({ card, name, resource, row, holder }) => {
          const n = supplyOf(state.resources, resource).length
          return (
            <span
              key={`cartel-${card}`}
              className="amb-cartel"
              style={{
                top: rowY(row),
                left: resource === 'Fuel' ? '62%' : '48%',
                borderColor: colorOf(holder),
                /*
                 * Hoverable for the tooltip except while a declare ask is live: the chips sit on
                 * the claim rows, and a click must win over a hover explanation.
                 */
                pointerEvents: declarable.size > 0 ? 'none' : 'auto',
              }}
              onMouseEnter={showTip}
              onMouseLeave={hideTip}
              data-tip={`${playerName(holder)}'s ${name}: the ${n} ${resource} in the supply count toward ${playerName(holder)}'s ${row} — held on the card, and ${playerName(holder)} can't spend them`}
            >
              {n}
            </span>
          )
        })}

        {/* The Ideals, each in the corner of its ambition's box, clear of the markers and the notes. */}
        {state.ambitions.map((a) => {
          const side = ideals[a]
          if (side === undefined) return null
          return (
            <span
              key={`ideal-${a}`}
              className="amb-ideal"
              style={{ top: rowY(a, IDEAL_LIFT) }}
              onMouseEnter={showTip}
              onMouseLeave={hideTip}
              data-tip={idealTip(state, a, side)}
            >
              <Ideal side={side} />
            </span>
          )
        })}

        {/* The War Profiteer marker, in the same corner of Warlord's box, or beside its Ideal. */}
        {warProfiteering(state) ? (
          <span
            className="amb-ideal"
            style={{
              top: rowY('Warlord', IDEAL_LIFT),
              ...(ideals.Warlord === undefined ? {} : { left: '70%' }),
            }}
            onMouseEnter={showTip}
            onMouseLeave={hideTip}
            data-tip={warlordTip(state)}
          >
            <WarProfiteer />
          </span>
        ) : null}

        {/*
          * The Commonwealth Ambition marker, in the same corner of its ambition's box. It goes
          * beside a marker a Believer or a Magnate at the same table put there, and under both.
          */}
        {marked === undefined ? null : (
          <span
            className="amb-ideal"
            style={{
              top: rowY(marked, (besideMark === 2 ? -1.5 : 1) * IDEAL_LIFT),
              left: besideMark === 1 ? '70%' : undefined,
            }}
            onMouseEnter={showTip}
            onMouseLeave={hideTip}
            data-tip={commonwealthTip(state, marked)}
          >
            <CommonwealthMark />
          </span>
        )}

        {/* The Sponsored token, in the first corner of its box that none of those three is in. */}
        {sponsored === undefined ? null : (
          <span
            className="amb-ideal"
            style={{
              top: rowY(sponsored, (besideToken > 1 ? -1.5 : 1) * IDEAL_LIFT),
              left: besideToken % 2 === 1 ? '70%' : undefined,
            }}
            onMouseEnter={showTip}
            onMouseLeave={hideTip}
            data-tip={sponsoredTip(state, sponsored)}
          >
            <SponsoredToken />
          </span>
        )}

        {/* Declared markers sit in their ambition's box. */}
        {state.ambitions.map((a) => {
          const markers = declaredByAmbition.get(a) ?? []
          return markers.map((m, i) => (
            <img
              key={`${a}-${i}`}
              className="amb-marker declared"
              src={markerSrc(m)}
              alt={`${a} ${m.high}/${m.low}`}
              // Left of centre so the Tyrant/Warlord "return in cleanup" notes stay legible.
              style={{
                left: `${45 + (i - (markers.length - 1) / 2) * 24}%`,
                top: rowY(a),
              }}
            />
          ))
        })}

        {/* The Conspiracies, along the foot of their ambition's box in the order they were placed. */}
        {state.ambitions.map((a) => {
          const here = plots.filter((c) => c.ambition === a)
          return here.map((token, i) => (
            <span
              key={`plot-${a}-${i}`}
              className="amb-conspiracy"
              // A flag's click wins over a hover here too.
              style={{ top: rowY(a, -PLOT_DROP), left: plotX(i, here.length), pointerEvents: declarable.size > 0 ? 'none' : 'auto' }}
              onMouseEnter={showTip}
              onMouseLeave={hideTip}
              data-tip={conspiracyTip(state, token, seen)}
            >
              <Conspiracy color={seen ? token.color : undefined} />
            </span>
          ))
        })}
      </div>

      <div className="chapter-strip">
        <img
          src={asset(`game-assets/chapter-${Math.min(Math.max(state.chapter, 1), 5)}.webp`)}
          alt={`Chapter ${state.chapter}`}
        />
      </div>

      {/* A campaign act has no power goal: it ends on its last chapter. Base games sit at act 0. */}
      {state.act >= 1 ? null : (
        <div className="goal-row">
          <img src={asset(`game-assets/goal-${threshold}.webp`)} alt={`${threshold} power`} />
          <span>to win</span>
        </div>
      )}

      <Supply state={state} showTip={showTip} hideTip={hideTip} />
      {empire}
    </div>
  )
}

/**
 * What is left in the general supply, one row per resource.
 *
 * Worth showing because it is information the board already contains but hides: tokens live in a
 * pile off to one side, and running a type dry is a real event — `gain` reports
 * "(none left in supply)" and the tax simply yields nothing. A player who cannot see the counts has
 * no warning that the Fuel is about to run out, and no way to understand it afterwards.
 *
 * Rendered as a compact strip under the chapter marker rather than as tokens: at this width the
 * rail has room for a glyph and a number, and the number is the part that matters.
 *
 * With the Monopolies in play each row is its Monopoly's place too, as on a table each supply sits
 * on its card. One somebody has is in their color with its glyph faded, as it is spoken for. A
 * click opens the card.
 */
function Supply({
  state,
  showTip,
  hideTip,
}: {
  state: GameState
  showTip: (e: React.MouseEvent<HTMLElement>) => void
  hideTip: () => void
}): JSX.Element {
  const [open, setOpen] = useState<string | null>(null)
  const monopolies = monopoliesInPlay(state)
  return (
    <div className="supply-row" title={monopolies ? undefined : 'Resources left in the supply'}>
      {RESOURCES.map((r) => {
        const left = contentsOf(state.resources, ResourceSlot.supply(r)).length
        if (monopolies) {
          const holder = monopolist(state, r)
          return (
            <button
              key={r}
              type="button"
              className={`supply-chip monopoly${holder === undefined ? '' : ' held'}${left === 0 ? ' out' : ''}`}
              style={holder === undefined ? undefined : { borderColor: colorOf(holder) }}
              onMouseEnter={showTip}
              onMouseLeave={hideTip}
              onClick={() => setOpen(MONOPOLIES.find((m) => m.resource === r)!.id)}
              data-tip={monopolyTip(state, r)}
              aria-label={`${left} ${r} in the supply. ${monopolyTip(state, r)}`}
            >
              <img src={asset(`game-assets/icon/${r.toLowerCase()}.webp`)} alt="" />
              <span>{left}</span>
            </button>
          )
        }
        return (
          <span key={r} className={`supply-chip${left === 0 ? ' out' : ''}`}>
            <img src={asset(`game-assets/icon/${r.toLowerCase()}.webp`)} alt={r} />
            <span>{left}</span>
          </span>
        )
      })}
      {open === null ? null : <FateReader fate="magnate" act={2} first={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function AmbitionFallback({
  state,
  threshold,
}: {
  state: GameState
  threshold: number
}): JSX.Element {
  const declared = new Map<string, { high: number; low: number }>()
  for (const d of state.declared) {
    const cur = declared.get(d.ambition) ?? { high: 0, low: 0 }
    declared.set(d.ambition, { high: cur.high + d.marker.high, low: cur.low + d.marker.low })
  }
  const plots = (a: Ambition): number => placedConspiracies(state).filter((c) => c.ambition === a).length
  return (
    <div className="ambition-track fallback">
      <div className="section-title">Ambitions</div>
      {state.ambitions.map((a) => {
        const m = declared.get(a)
        const ideal = faithInForce(state)?.ideals[a]
        const notes = [
          ...(ideal === undefined ? [] : [`Ideal of ${ideal}`]),
          ...(a === 'Warlord' && warProfiteering(state) ? ['War Profiteering'] : []),
          ...(a === commonwealthOn(state) ? ['Commonwealth Ambition'] : []),
          ...(plots(a) === 0 ? [] : [plots(a) === 1 ? '1 Conspiracy' : `${plots(a)} Conspiracies`]),
        ]
        return (
          <div key={a} className={`ambition${m ? ' declared' : ''}`}>
            <span>{notes.length === 0 ? a : `${a} (${notes.join(', ')})`}</span>
            <span>{m ? `${m.high}/${m.low}` : '—'}</span>
          </div>
        )
      })}
      <div className="ambition-avail">
        available: {state.ambitionable.map((m) => `${m.high}/${m.low}`).join('  ') || '—'}
      </div>
      <div className="ambition-avail">
        chapter {state.chapter}
        {state.act >= 1 ? '' : ` · ${threshold} power to win`}
      </div>
    </div>
  )
}
