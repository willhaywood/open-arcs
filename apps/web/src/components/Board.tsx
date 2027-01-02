/**
 * The board. The real map art is the board; pieces and empty building slots are laid out at
 * precomputed points *inside* each planet's region (board-topology `render.placements`,
 * derived from the region bitmap), which is what HRF does at runtime via its FitLayer.
 *
 * The schematic node rings and adjacency lines an earlier revision drew are gone — the
 * adjacency logic still drives play, it just no longer needs to be shown.
 *
 * This is an SVG vector board rather than the canvas + real-art compositor doc 02 describes.
 * For ~24 labelled, clickable nodes that are static between actions, SVG is simpler and the
 * performance argument for canvas does not apply; the real map image is an optional backdrop
 * behind it. When component art is layered in, a canvas map layer can sit underneath.
 */

import {
  BLIGHT_PANIC,
  IMPERIAL_DEFECTORS,
  Location,
  TWISTED_PASSAGE,
  MAP_SIZE,
  colorWord,
  contentsOf,
  courtCard,
  freeSlots,
  hasShipyard,
  isFaction,
  parseFigureId,
  rulesOf,
  system as systemInfo,
  withArticle,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, GameState, SystemId, SystemInfo } from '@arcs/engine'
import {
  CAMPAIGN_MODULE,
  FLEET_REPLENISHED,
  FOR_THE_HAVEN,
  NO_LAUNCH,
  brokenWorlds,
  campaignState,
  exits,
  fragmentsOnMap,
  golemGate,
  golemsInPlay,
  hammerToken,
  empathyProvokes,
  harmDisgraces,
  harmProvokes,
  judgeFor,
  navyProvokes,
  peaceful,
  POWER_FOR_A_SHIP,
  portalSearch,
  revoltProvokes,
  rumored,
  seatsOnMap,
  shipsLeftAtFlagship,
  shipsRequisitioned,
  warriorProvokes,
} from '@arcs/campaign'
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { store, useMoves } from '../store.js'
import { stepMarks } from '../event-step.js'
import { revoltHint, revoltsOffered } from '../freedom.js'
import { touchText } from '../touch-words.js'
import type { EventDice } from './EventDice.js'
import { modeOf } from './Hand.js'
import { rumorArt, rumorsShown } from './Rumors.js'
import { SystemFacts, SystemTip, systemNear } from './SystemTip.js'
import { onPhone, useMapTouch } from './map-touch.js'
import { caption, captioned, liveEvents, markedAt, placeOf, wrapped } from '../move-events.js'
import type { MoveEvent } from '../move-events.js'
import { named, playerName, systemName } from '../names.js'
import { SEAT_ART, colorName, colorOf, figureArt } from '../theme.js'
import { asset } from '../assets.js'
import { hitPath, hitPolygon } from '../hit-areas.js'
import type { HitCircle } from '../hit-areas.js'
import { listColumns, roomFor, unitsPerPixel } from '../map-view.js'
import type { MapArea } from '../map-view.js'
import { imperialShipsPlaced } from '../piece-supply.js'

interface Props {
  state: GameState
  cont: Continue
  /** The strip between the map and the hand, where the hint goes so that it covers no system. */
  hintSlot?: HTMLElement | null
  /** Campaign: the systems the Crises or the Edicts would be in, while the table of either is open. */
  forecast?: ReturnType<typeof stepMarks>
  /**
   * Campaign: what an event's dice have done to the marks they make. Held back while they are in the
   * air, and lit up one after another once they have landed.
   */
  marks?: EventDice['marks']
}

/** Systems a battle may be declared in, from `battle/system` actions — click to fight there. */
function battleSystems(cont: Continue): Map<string, Action> {
  const m = new Map<string, Action>()
  if (cont.kind !== 'ask') return m
  for (const a of cont.actions) {
    if (a.type === 'battle/system') m.set(a['system'] as string, a)
  }
  return m
}

/**
 * Galactic Rifles, both steps, as system -> actions.
 *
 * The card is a *spatial* decision twice over — which of your systems fires, then which adjacent
 * system it hits — and both were lists of labelled buttons ("Fire from 5-Gate", "Fire at red in
 * 2-Arrow") while the map that answers them sat right there. Same treatment as Battle: reticles on
 * the systems you may choose.
 *
 * `rifles/target` is the *first* step despite the name — it carries `from`, the system that fires.
 * `rifles/roll` is the second and carries `at`, the system struck. Keyed off the field rather than
 * the type name, so the naming quirk cannot mislead.
 *
 * A struck system has an action for each color that may be fired at there, so it can hold several,
 * and the popover offers them.
 */
export function riflesSystems(cont: Continue): { map: Map<string, Action[]>; kind: 'from' | 'at' } {
  const map = new Map<string, Action[]>()
  if (cont.kind !== 'ask') return { map, kind: 'from' }
  const kind = cont.actions.some((a) => a.type === 'rifles/target') ? 'from' : 'at'
  for (const a of cont.actions) {
    if (a.type !== (kind === 'from' ? 'rifles/target' : 'rifles/roll')) continue
    const s = String(a[kind])
    map.set(s, [...(map.get(s) ?? []), a])
  }
  return { map, kind }
}

/**
 * Mass Uprising, both steps, as system -> action.
 *
 * Choosing a *cluster* was a list of "Rise up in cluster 3" with nothing on the map saying which
 * systems that is — the one decision in the game where the thing being chosen had no drawn
 * representation at all. A cluster is a set of systems, so every system in it lights up and
 * clicking any of them chooses the cluster. The First Regent chooses one the same way by the kept
 * Peacekeeper's Empire Balks at Peace.
 *
 * The second step places ships one at a time and already names a system, so it needs no
 * translation — the same shape as Galactic Rifles' target step.
 */
function uprisingSystems(
  state: GameState,
  cont: Continue,
): { map: Map<string, Action>; kind: 'cluster' | 'place' } {
  const map = new Map<string, Action>()
  if (cont.kind !== 'ask') return { map, kind: 'cluster' }

  const clusters = cont.actions.filter((a) => a.type === 'vox/uprising' || a.type === 'campaign/balk')
  if (clusters.length > 0) {
    for (const a of clusters) {
      const n = Number(a['cluster'])
      for (const id of state.board.systems) {
        if (systemInfo(id).cluster === n) map.set(id, a)
      }
    }
    return { map, kind: 'cluster' }
  }
  for (const a of cont.actions) {
    /*
     * All of these are "choose a system to place pieces in", so they read as the same gesture on
     * the map. `turn/reinforce` is the no-elimination rule (rulebook p22) offering every gate;
     * `turn/gates-place` is Gatekeepers' shortage picker (docs/20 B3), also offering gates;
     * `turn/ships-place` is the 3-ships Prelude cards' system pick, offering controlled systems.
     */
    if (
      a.type === 'vox/uprising-place' ||
      a.type === 'turn/reinforce' ||
      // Campaign: the Intermission's fleet for a player with nothing on the map, the same rule.
      a.type === 'campaign/intermission-fleet-place' ||
      a.type === 'turn/gates-place' ||
      a.type === 'turn/ships-place' ||
      // Campaign: the Policy of Escalation's Imperial ships, and Parade Fleets' two Loyal ones.
      a.type === 'campaign/requisition' ||
      a.type === 'campaign/parade-place' ||
      // Rogue Admirals' three Imperial ships.
      a.type === 'campaign/rogue-admirals-place' ||
      // And the Warrior Golem's system, where every damaged ship is destroyed.
      a.type === 'campaign/golem-warrior' ||
      // And the Founder's Incite Revolt, where every damaged ship but their own is.
      a.type === 'campaign/revolt' ||
      // The Blight Speaker's replenishing ship, and the system whose Blight Spore Ships spawns. And
      // the replenishing ship of the fates that share it (`replenish.ts`).
      a.type === 'campaign/blight-speaker-replenish' ||
      a.type === 'campaign/replenish' ||
      a.type === 'campaign/blight-speaker-spawn' ||
      // A new Flagship's system, and the ships of a player who has Resettled theirs.
      a.type === 'campaign/flagship-place' ||
      a.type === 'campaign/flagship-resettle-ship' ||
      // The Pirate's replenish, when the supply is short of a ship for every gate.
      a.type === 'campaign/pirate-gate' ||
      // The planet where the Pathfinder's Portal is, chosen in secret by the player to their right.
      a.type === 'campaign/pathfinder-secret' ||
      // The Hegemon's Song of the Banner: the planet with a Banner it calls on.
      a.type === 'campaign/hegemon-spirits' ||
      a.type === 'campaign/hegemon-bodies' ||
      // Against Hegemony, secured: the planet of a Banner to take as a Trophy.
      a.type === 'campaign/hegemony-take' ||
      // The Planet Breaker's Repair Hammer, a Fragment's planet, and Sycophants' ships, a planet of
      // the type of the Outrage provoked; Prepare's planet for the Hammer token, and a Refugees
      // card's Resettle, a planet of its type.
      a.type === 'campaign/planet-breaker-repair' ||
      a.type === 'campaign/planet-breaker-sycophants' ||
      a.type === 'campaign/planet-breaker-prepare' ||
      a.type === 'campaign/planet-breaker-resettle' ||
      // The Overlord's setup: the planet whose type's Outrage they provoke, and place ships at.
      a.type === 'campaign/overlord-outrage' ||
      // The Naturalist's Seed: a system of the cluster rolled, to place a damaged Blight in.
      a.type === 'campaign/seed-place' ||
      // Blight Reapers' Harvest: a system with a damaged Blight a player controls.
      a.type === 'campaign/reap' ||
      // The Survivalist's Captive Release: a Bunker a player controls, to name.
      a.type === 'campaign/release-name' ||
      // The Gate Wraith's setup: the gate the first Passage goes on.
      a.type === 'campaign/passage-place' ||
      // The kept Pirate's Rumors: a planet for each as they set up, one to put an agent on, and a
      // Rival's guess at the Haven, which has a way out of the same type with no system.
      a.type === 'campaign/rumor-place' ||
      a.type === 'campaign/rumor-agent' ||
      (a.type === 'campaign/haven-guess' && !isNoGuess(a))
    ) {
      map.set(a['system'] as string, a)
    }
  }
  return { map, kind: 'place' }
}

/**
 * Repair, as click targets on the damaged pieces themselves.
 *
 * The ask lists one action per damaged figure, which as buttons read as entity ids — no answer
 * to "which ship is being repaired?". The pieces are already drawn on the map wearing their
 * damaged art, so the pick goes there: one target per damaged *stack* (identical pieces in the
 * same system are interchangeable — repairing any one of them is the same repair), positioned
 * with the same layout functions that placed the tokens.
 */
function repairTargets(
  state: GameState,
  cont: Continue,
): { key: string; system: string; piece: string; color: string; at: readonly [number, number]; action: Action }[] {
  if (cont.kind !== 'ask') return []
  // Campaign: the Protector Golem repairs any ships, rival or Imperial, on the same rings.
  const repairs = cont.actions.filter((a) => a.type === 'action/repair' || a.type === 'campaign/golem-repair')
  if (repairs.length === 0) return []
  const byGroup = new Map<string, { system: string; piece: string; color: string; figure?: string; action: Action }>()
  for (const a of repairs) {
    const id = String(a['figure'])
    const loc = state.figures.at.get(id)
    if (loc === undefined || !loc.startsWith('system:')) continue
    const system = loc.slice('system:'.length)
    const { piece, color } = parseFigureId(id)
    // Buildings sit one per slot, so each damaged one is its own target; a ship stack is one.
    const building = piece === 'City' || piece === 'Starport'
    const key = building ? id : `${system}/${color}/${piece}`
    if (!byGroup.has(key)) {
      byGroup.set(key, { system, piece, color, ...(building ? { figure: id } : {}), action: a })
    }
  }
  return [...byGroup.entries()].map(([key, t]) => ({
    key,
    system: t.system,
    piece: t.piece,
    color: t.color,
    action: t.action,
    at: stackPosition(state, t.system, t.color, t.piece, true, t.figure),
  }))
}

/**
 * Where a colour's stack of `piece` (damaged or fresh) is drawn in a system — the token the
 * player is looking at, resolved with the same layout functions that placed it.
 */
function stackPosition(
  state: GameState,
  system: string,
  color: string,
  piece: string,
  damaged: boolean,
  /** For a building, the exact token — buildings are singleton groups carrying their figure id. */
  figure?: string,
): readonly [number, number] {
  const s = systemInfo(system)
  const items = slotsAndPieces(state, system, groupPieces(state, system))
  const pos = positionsFor(s, items)
  const i = items.findIndex(
    (it) =>
      it.kind === 'piece' &&
      (figure !== undefined
        ? it.group.figure === figure
        : it.group.piece === piece && it.group.color === color && it.group.damaged === damaged),
  )
  return i >= 0 ? pos[i]! : s.render.anchor
}

/**
 * Tax, Song of Freedom and Prune: the pick is a specific city or building, so the click target
 * is the piece itself — the same treatment Repair got. One target per visible stack: identical
 * pieces of one colour draw as one token, and acting on any of them is the same act, so the
 * first option of each stack stands for it.
 *
 * Inspiring's empty-slot tax names a slot rather than a figure; that target falls back to the
 * system's anchor, which is where the empty slot markers sit.
 */
/*
 * The Blight Speaker's scrap picks a ship the same way, a ring on each stack of theirs, and so
 * does the Hegemon's. The ship in their supply is not on the map: `scrapChoice` finds it for the
 * hint bar.
 */
/** The ways out of a system pick that decline an offer rather than give a pip back. */
const DECLINES: readonly string[] = [
  'campaign/planet-breaker-decline',
  'campaign/overlord-decline',
  'campaign/release-pass',
  'campaign/balk-none',
  // Navy Reprisal's way back from the cluster to which of the two things it does.
  'campaign/navy',
]

/** Campaign: a Rival who makes no guess at the Pirate's Haven as Act III ends. */
const isNoGuess = (a: Action): boolean => a.type === 'campaign/haven-guess' && a['system'] === undefined

/**
 * An action's way out on the hint bar: `action/skip`, or `action/back` that gives the pip back. And
 * the end of Passage Storms' moves, and of the ships scrapped for Seek the Portal.
 */
const isWayOut = (a: Action): boolean =>
  ['action/skip', 'action/back', 'campaign/storms-done', 'campaign/seek-done'].includes(a.type) || isNoGuess(a)

const SCRAPS: Readonly<Record<string, string>> = { 'campaign/blight-speaker-scrap': 'Blight Speaker', 'campaign/hegemon-scrap': 'Hegemon' }
const PIECE_PICK_TYPES = ['action/tax-city', 'vox/free-city', 'action/lore-prune', 'campaign/claim-seat', 'campaign/feast-seat', 'campaign/worship-city', 'campaign/seek-scrap', 'campaign/seek-ship', ...Object.keys(SCRAPS)]

/** Campaign: a player's ships on the map, which a replenishing fleet counts up to 8. */
function fleetOnMap(state: GameState, faction: string): number {
  return state.board.systems.reduce((n, s) => {
    const ships = contentsOf(state.figures, Location.system(s)).filter((id) => {
      const f = parseFigureId(id)
      return f.color === faction && f.piece === 'Ship'
    })
    return n + ships.length
  }, 0)
}

/**
 * Campaign: the Blight Speaker's or the Hegemon's scrap, if it is the ask. Whose it is, how many
 * ships are still owed, and the option that takes one from the supply, which no ring on the map
 * can stand for.
 */
function scrapChoice(state: GameState, cont: Continue): { fate: string; left: number; supply: Action | undefined } | null {
  if (cont.kind !== 'ask') return null
  const scraps = cont.actions.filter((a) => SCRAPS[a.type] !== undefined)
  if (scraps.length === 0) return null
  const onMap = (a: Action): boolean => state.figures.at.get(String(a['figure']))?.startsWith('system:') === true
  return { fate: SCRAPS[scraps[0]!.type]!, left: Number(scraps[0]!['left']), supply: scraps.find((a) => !onMap(a)) }
}

/**
 * Campaign: Seek the Portal, whose ships are rings on the map too. Its Crisis asks each player in
 * turn for a ship of theirs, so the hint names who. Secured, it is any ship at the Portal, as many
 * times as the securer likes, so the hint counts them.
 */
export function seekHint(cont: Continue): string | null {
  if (cont.kind !== 'ask') return null
  if (cont.actions.some((a) => a.type === 'campaign/seek-scrap')) {
    return `Seek the Portal — ${playerName(cont.faction)}, click one of your ships to scrap it`
  }
  const ship = cont.actions.find((a) => a.type === 'campaign/seek-ship')
  if (ship === undefined) return null
  const n = Number(ship['scrapped'])
  return `Seek the Portal — click a ship at the Portal to scrap it for ${POWER_FOR_A_SHIP} Power${n === 0 ? '' : `. ${n} so far`}`
}

/**
 * Campaign: the kept Pirate's three picks of a system. Placing the Rumors, the prompt says what
 * each one makes of the Haven. An agent goes on one by Rumors Spread or for a raid of the Pirate.
 * And as Act III ends each Rival is asked for a guess in turn, so the hint names who.
 */
export function rumorHint(state: GameState, cont: Continue): string | null {
  if (cont.kind !== 'ask') return null
  const [a] = cont.actions
  switch (a?.type) {
    case 'campaign/rumor-place':
      return (cont.prompt ?? '').replace(': ', ' — ')
    case 'campaign/rumor-agent':
      return `${a['chance'] === 'raid' ? 'Rumors of the Haven' : 'Rumors Spread'} — click a Rumor to put an agent on it and see it`
    case 'campaign/haven-guess': {
      const pirate = rumored(state)
      return `The Haven — ${playerName(cont.faction)}, click the planet you guess: right takes ${FOR_THE_HAVEN} Power from ${pirate === undefined ? 'the Pirate' : playerName(pirate)}`
    }
    default:
      return null
  }
}

function piecePickTargets(
  state: GameState,
  cont: Continue,
): { key: string; type: string; system: string; at: readonly [number, number]; action: Action; title: string }[] {
  if (cont.kind !== 'ask') return []
  const picks = cont.actions.filter((a) => PIECE_PICK_TYPES.includes(a.type))
  const out = new Map<
    string,
    { key: string; type: string; system: string; at: readonly [number, number]; action: Action; title: string }
  >()
  for (const a of picks) {
    const id = String(a['city'] ?? a['figure'] ?? '')
    const loc = state.figures.at.get(id)
    const system = String(
      a['system'] ?? (loc !== undefined && loc.startsWith('system:') ? loc.slice(7) : ''),
    )
    if (system === '') continue
    let key: string
    let at: readonly [number, number]
    try {
      const f = parseFigureId(id)
      const damaged = state.damaged.includes(id)
      const building = f.piece === 'City' || f.piece === 'Starport'
      // A building is its own token in its own slot, so every one gets its own ring.
      key = building ? `${a.type}/${id}` : `${a.type}/${system}/${f.color}/${f.piece}/${damaged}`
      at = stackPosition(state, system, f.color, f.piece, damaged, building ? id : undefined)
    } catch {
      // Not a figure (an Inspiring slot): anchor the target to the system itself.
      key = `${a.type}/${system}/slot`
      at = systemInfo(system).render.anchor
    }
    if (!out.has(key)) {
      out.set(key, { key, type: a.type, system, at, action: a, title: String(a['label'] ?? a.type) })
    }
  }
  return [...out.values()]
}

/**
 * Build: the systems something could go up in, each carrying its options for the popover.
 *
 * The campaign's setup placement (`campaign/place`) is the same gesture — pick a system, then
 * City or Starport — so it rides the same rings and popover rather than growing its own.
 * The city and the starport of a player who Resettles their Flagship ride them too.
 */
function buildPicks(cont: Continue): Map<string, Action[]> {
  const m = new Map<string, Action[]>()
  if (cont.kind !== 'ask') return m
  for (const a of cont.actions) {
    // Campaign: the ship built at a Flagship is a build in its system like any other, and so are
    // Book of Liberation's Free building and the Survivalist's Bunker.
    const campaign =
      a.type === 'campaign/place' ||
      a.type === 'campaign/flagship-ship' ||
      a.type === 'campaign/free-build' ||
      a.type === 'campaign/bunker-build' ||
      a.type === 'campaign/flagship-resettle-build'
    if (a.type !== 'action/build' && !campaign) continue
    const s = String(a['system'])
    m.set(s, [...(m.get(s) ?? []), a])
  }
  return m
}

/**
 * Whether an empty supply is all that keeps a ship out of this player's Build, which the hint bar
 * then says. Without it the starport they have just built looks like the thing at fault. Campaign:
 * a ship is also built at a Flagship, the player's own or, with Judge's Chosen, the Judge's.
 */
export function outOfShips(state: GameState, faction: FactionId): boolean {
  if (contentsOf(state.figures, Location.reserve(faction)).some((id) => parseFigureId(id).piece === 'Ship')) return false
  const hosts = [faction, judgeFor(state, faction)]
  return hasShipyard(state, faction) || hosts.some((f) => f !== undefined && shipsLeftAtFlagship(state, f) > 0)
}

/** A volley at one color: "Fire at yellow", and with its system for the hover text. */
function fireLabel(a: Action, withSystem = false): string {
  return `Fire at ${colorName(String(a['enemy']))}${withSystem ? ` in ${String(a['at'])}` : ''}`
}

/** Campaign: whether a volley of Galactic Rifles would provoke Outrage by a law, hits or none. */
export function volleyProvokes(state: GameState, volley: Action): boolean {
  const [by, at] = [volley['faction'] as FactionId, String(volley['at'])]
  return empathyProvokes(state, by, at) !== undefined || harmProvokes(state, by, volley['enemy'] as ColorId, at) !== undefined
}

/** The Court card an agent comes back from to change a Seed's roll, by the option's label. */
const seedCard = (a: Action): string => String(a['label']).replace(/^Return an agent from (.*): cluster \d$/, '$1')

/** A button of Seed's hint bar: an answer, or the cluster to show the Court cards of (or null). */
interface SeedButton {
  readonly label: string
  readonly title?: string
  readonly answer?: Action
  readonly to?: number | null
}

/** Empath's Vision's reroll of the number die, where it is offered. */
const visionButton = (actions: readonly Action[], type: string): SeedButton[] =>
  actions.filter((a) => a.type === type).map((a) => ({ label: 'Roll again', title: String(a['label']), answer: a }))

/**
 * Campaign: the Naturalist's Seed, for the hint bar: the roll, with a button for each cluster that
 * an agent of theirs comes back from the Court to change it to. Where agents on several Court cards
 * would, `to` is the cluster picked and the bar asks which, since all of it at once is up to ten
 * buttons.
 */
export function seedBar(cont: Continue, to: number | null): { text: string; buttons: SeedButton[] } | null {
  if (cont.kind !== 'ask') return null
  const changes = cont.actions.filter((a) => a.type === 'campaign/seed-change')
  const nothing = cont.actions.find((a) => a.type === 'campaign/seed-nothing')
  const place = cont.actions.find((a) => a.type === 'campaign/seed-place')
  if (nothing === undefined && place === undefined) return null
  const cards = changes.filter((a) => a['to'] === to)
  if (cards.length > 0) {
    return {
      text: `Seed: cluster ${to}, for your agent on`,
      buttons: [
        ...cards.map((a) => ({ label: seedCard(a), title: String(a['label']), answer: a })),
        { label: 'Back', to: null },
      ],
    }
  }
  // "Seed: you rolled 4, now 5. Place…", cut to keep the bar to one line.
  const prompt = (cont.prompt ?? 'Seed').replace('you rolled', 'rolled')
  return {
    text: place === undefined ? prompt : `${prompt.split('. ')[0]} — click a system of cluster ${String(place['cluster'])}`,
    buttons: [
      ...[...new Set(changes.map((a) => Number(a['to'])))].map((cluster) => {
        const ways = changes.filter((a) => a['to'] === cluster)
        const label = `Agent for cluster ${cluster}`
        return ways.length === 1
          ? { label, title: String(ways[0]!['label']), answer: ways[0]! }
          : { label, title: `Return an agent from the Court: cluster ${cluster}`, to: cluster }
      }),
      ...(nothing === undefined ? [] : [{ label: String(nothing['label']), answer: nothing }]),
      ...visionButton(cont.actions, 'campaign/seed-reroll'),
    ],
  }
}

/**
 * Campaign: the Blight Speaker's Anger, for the hint bar: the roll, the Blight Crises it has now,
 * which the map marks, and a button for each cluster a Psionic would change it to. With Loyal
 * Empaths there may be several resources to spend as one, and then the bar asks which, as Seed's
 * does for the agent.
 */
export function angerBar(cont: Continue, to: number | null): { text: string; buttons: SeedButton[] } | null {
  if (cont.kind !== 'ask') return null
  const go = cont.actions.find((a) => a.type === 'campaign/anger-go')
  if (go === undefined) return null
  const changes = cont.actions.filter((a) => a.type === 'campaign/anger-change')
  const systems = go['systems'] as readonly SystemId[]
  const spends = changes.filter((a) => a['to'] === to)
  if (spends.length > 0) {
    return {
      text: `Anger: cluster ${to}, spending`,
      buttons: [
        ...spends.map((a) => ({ label: String(a['resource']), title: String(a['label']), answer: a })),
        { label: 'Back', to: null },
      ],
    }
  }
  const rolled = (cont.prompt ?? 'Anger').split('. ')[0]!.replace('you rolled', 'rolled')
  const cluster = Number(go['cluster'])
  const strikes = systems.length === 1 ? 'a Blight Crisis where marked' : 'Blight Crises where marked'
  return {
    text: `${rolled} — ${systems.length === 0 ? `no ship stands with Blight in cluster ${cluster}` : strikes}`,
    buttons: [
      { label: systems.length === 0 ? 'Go on' : `Strike cluster ${cluster}`, title: String(go['label']), answer: go },
      ...[...new Set(changes.map((a) => Number(a['to'])))].map((cluster) => {
        const ways = changes.filter((a) => a['to'] === cluster)
        return ways.length === 1
          ? { label: `${String(ways[0]!['resource'])} for cluster ${cluster}`, title: String(ways[0]!['label']), answer: ways[0]! }
          : { label: `Spend for cluster ${cluster}`, title: `Spend a resource as Psionic: cluster ${cluster}`, to: cluster }
      }),
      ...visionButton(cont.actions, 'campaign/anger-reroll'),
    ],
  }
}

/**
 * The questions with nothing on the map to click: the Survivalist's (`survivalist.ts`), the marker
 * and the title of Judge Sets Agenda (`judge.ts`), what launches the Gate Wraith's Catapult into a
 * gate it breaks and whether Empath's Vision rolls the exits again (`gate-wraith.ts`), and what the
 * securer of Navy Reprisal does with it, before the cluster it does it in (`navy-reprisal.ts`).
 */
const BAR_ASKS = [
  'campaign/bunker-capture',
  'campaign/bunker-scrap',
  'campaign/keep-captive',
  'campaign/release-return',
  'campaign/release-outrage',
  'campaign/agenda-marker',
  'campaign/agenda-chosen',
  'campaign/launch',
  'campaign/exit-reroll',
  'campaign/navy',
]

/** A bar's button, where the whole label is too long for a row of them: it is the title too. */
const barLabel = (a: Action): string => {
  if (a.type === 'campaign/agenda-chosen') return String(a['rival'])
  if (a.type === 'campaign/exit-reroll') return 'Roll again'
  if (a.type === 'campaign/launch') {
    if (a['launch'] === NO_LAUNCH) return 'Only move there'
    // "Catapult from your starport, lose it, and break 4-Gate": what is lost is the choice.
    const [, lost] = /^Catapult (?:from|by) (.+), lose it/.exec(String(a['label'])) ?? []
    return lost === undefined ? 'Break it' : `Lose ${lost}`
  }
  const marker = a.type === 'campaign/agenda-marker' ? (a['marker'] as { high: number; low: number }) : undefined
  return marker === undefined ? String(a['label']) : `${marker.high}/${marker.low}: lose ${marker.low} Power`
}

/** A bar's words: the engine's own, or fewer for the Judge's, whose buttons say the rest. */
function barText(a: Action, prompt: string): string {
  if (a.type === 'campaign/agenda-marker') return `Judge Sets Agenda — which marker for ${String(a['ambition'])}?`
  if (a.type === 'campaign/launch') {
    return `Breaking Gates — break ${String(a['to'])}? Your ships stop in the Twisted Passage`
  }
  // The map marks the exits, and the buttons are the question.
  if (a.type === 'campaign/exit-reroll') return prompt.split('. ')[0]!.replace(': ', ' — ')
  if (a.type !== 'campaign/agenda-chosen') return prompt.replace(': ', ' — ')
  const [, held = ''] = /\.( \w+ had it)$/.exec(prompt) ?? []
  return `Judge's Chosen — who may act with your ships?${held}`
}

/**
 * Campaign: a question the hint bar asks whole, with a button for each answer: whose agent a Bunker
 * captures, which Captive its destroyer scraps, which Captives a player keeps, what the Survivalist
 * does about a Bunker named, which marker the Judge declares with, who has Judge's Chosen, what a
 * Catapult that breaks a gate loses, whether the exits are rolled again, and what Navy Reprisal
 * does. Most are asked of a player on another's turn, or on nobody's, so the bar says whom.
 */
export function barAsk(cont: Continue): { who: FactionId; text: string; answers: readonly Action[] } | null {
  if (cont.kind !== 'ask' || !cont.actions.some((a) => BAR_ASKS.includes(a.type))) return null
  // Beside the clusters of Navy Reprisal, its question is the way back.
  if (cont.actions.some((a) => a.type === 'vox/uprising')) return null
  return {
    who: cont.faction,
    text: named(barText(cont.actions[0]!, cont.prompt ?? '')),
    answers: cont.actions,
  }
}

/**
 * The hint bar's words for the Judge's declaration. It says how much Power is lost where one marker
 * is left, and otherwise the question after it does, of each.
 */
const agendaHint = ({ ambitionable }: GameState): string =>
  `Judge Sets Agenda — declare on the track, and lose ${ambitionable.length === 1 ? `${ambitionable[0]!.low} Power` : 'Power'}`

/** The option's label without the system the popover is already standing on. */
function buildChipLabel(a: Action): string {
  /*
   * Campaign: a ship at a Free starport says so. A Flagship player's popover may hold it beside
   * the ship built at the Flagship, and "Ship" alone would not tell the two apart.
   */
  const at = a['starport']
  if (a.type === 'action/build' && a['piece'] === 'Ship' && typeof at === 'string') {
    // Tool Priests names a city here, and keeps its own label.
    const built = parseFigureId(at)
    if (built.color === 'free' && built.piece === 'Starport') return 'Ship at the Free starport'
  }
  return String(a['label'] ?? a['piece'])
    .replace(/ (?:in|on) [-\w]+/, '')
    .replace(/^(?:Build|Place) /, '')
    .replace(/^Summon /, '')
}

/** The answers of a question about which pieces go, once where from and where to are settled. */
const WHO_GOES: readonly string[] = [
  'action/move-ships',
  'action/move-more-go',
  'campaign/flagship-move',
  'campaign/witness-move',
  'campaign/blight-move',
  'campaign/imperial-move',
]

/**
 * Campaign: the option in such a question that sends the Judge's ships by themselves, for the
 * holder of Judge's Chosen (`chosen-move.ts`). It is a button on the hint bar and not a place on
 * the map, as the place is settled.
 */
export function onlyJudges(cont: Continue): Action | undefined {
  if (cont.kind !== 'ask' || !cont.actions.some((a) => WHO_GOES.includes(a.type))) return undefined
  return cont.actions.find((a) => a.type === 'campaign/judge-pick' || a.type === 'action/move-more')
}

/**
 * Campaign: Use the Portal, the Pathfinder's own Move (`pilgrims.ts`), which goes nowhere on the
 * map. It is a button on the hint bar beside the moves, `says` without the system in the option's
 * own label.
 */
export function portalUse(cont: Continue): { readonly action: Action; readonly says: string } | undefined {
  const action = cont.kind === 'ask' ? cont.actions.find((a) => a.type === 'campaign/use-portal') : undefined
  return action === undefined ? undefined : { action, says: String(action['label']).replace(` at ${String(action['system'])}`, '') }
}

/**
 * Moves offered by the current decision, as a map of origin -> destination -> action.
 *
 * The board does not invent moves: it is an alternative *renderer* for whatever `Ask` the
 * engine is already offering, so clicking a system dispatches exactly the action the side
 * panel would have. Undo, save and replay are untouched by this.
 */
export function moveGraph(cont: Continue): {
  origins: Map<string, Map<string, Action>>
  /** Catapult continuations, which have no origin choice — the fleet is already there. */
  onward: Map<string, Action>
} {
  const origins = new Map<string, Map<string, Action>>()
  const onward = new Map<string, Action>()
  if (cont.kind !== 'ask') return { origins, onward }
  const only = onlyJudges(cont)
  for (const a of cont.actions) {
    if (a === only) continue
    // Campaign: the Seeker Golem's catapult is chosen from and to, as a move is, and so are
    // Imperial ships moved alone, except the one a fleet's own question offers (`only`). So are
    // a Flagship's move with none of its player's ships, its Slipstream Drive's catapult, the
    // Pacifist's Witnesses moved from where they have no ship, the Naturalist's Blight, the
    // Pathfinder's Pilgrims, one at a time, and the Judge's ships moved alone by the holder of
    // Judge's Chosen.
    const imperial = a.type === 'campaign/imperial-pick' && a['only'] !== true
    const flagship = a.type === 'campaign/flagship-pick' || a.type === 'campaign/slipstream-pick'
    const tokens = ['campaign/witness-pick', 'campaign/blight-pick', 'campaign/pilgrim-move'].includes(a.type)
    const judges = a.type === 'campaign/judge-pick'
    if (a.type === 'action/move-pick' || a.type === 'campaign/golem-seek' || imperial || flagship || tokens || judges) {
      const from = a['from'] as string
      const to = a['to'] as string
      const dests = origins.get(from) ?? new Map<string, Action>()
      dests.set(to, a)
      origins.set(from, dests)
    } else if (a.type === 'action/move-more') {
      onward.set(a['to'] as string, a)
    }
  }
  return { origins, onward }
}

/** Whose ships a move carries: a catapult leg names them in its group, an opening leg is the mover's. */
function shipColor(a: Action): string {
  const first = (a['group'] as readonly string[] | undefined)?.[0]
  return first === undefined ? (a['faction'] as string) : parseFigureId(first).color
}

/**
 * Campaign: ships named one by one, of one player: how many, how many damaged, and the Flagship.
 */
interface ShipsGoing {
  readonly color: string
  readonly count: number
  readonly damaged: number
  readonly flagship: boolean
}

function shipsGoing(state: GameState, pieces: readonly string[]): ShipsGoing {
  const ships = pieces.filter((id) => parseFigureId(id).piece === 'Ship')
  return {
    color: parseFigureId(pieces[0]!).color,
    count: ships.length,
    damaged: ships.filter((id) => state.damaged.includes(id)).length,
    flagship: ships.length < pieces.length,
  }
}

interface FleetRow {
  /** The ships in the row. */
  count: number
  /** How many of them are damaged ones, drawn as such. */
  damaged: number
  /** Campaign: the mover's Flagship is in the row, after the ships or by itself. */
  flagship: boolean
  /** Campaign: how many of the Pacifist's Witnesses are in the row, after the ships or by themselves. */
  witnesses: number
  /** Campaign: the Blight in the row, after the ships or by itself. */
  blight?: { readonly fresh: number; readonly damaged: number }
  /** Campaign: another player's pieces in the row, the Judge's, after the rest or by themselves. */
  judges?: ShipsGoing
  /** What clicking the row does, in words. */
  title: string
  action: Action
}

interface FleetChoice {
  to: string
  faction: string
  /** What the hint bar says of the question. */
  hint: string
  /** Each row shows how many ships it holds. */
  counted: boolean
  options: FleetRow[]
}

/** Campaign: the Blight an answer moves. */
const blightOf = (a: Action): { fresh: number; damaged: number } => ({
  fresh: a['fresh'] as number,
  damaged: a['damaged'] as number,
})

/** Campaign: a move of a Flagship by itself, on an opening leg or as the one piece of a catapult leg. */
function flagshipAlone(a: Action): boolean {
  if (a.type === 'campaign/flagship-move') return true
  const group = a['group'] as readonly string[] | undefined
  return a.type === 'action/move-more-go' && group?.length === 1 && parseFigureId(group[0]!).piece === 'Flagship'
}

/**
 * A pending "how many ships continue?" decision, if the engine is asking one.
 *
 * Covers both the opening leg (`action/move-ships`) and every catapult leg
 * (`action/move-more-go`) — they are the same question, so they get the same answer surface.
 */
export function fleetChoice(state: GameState, cont: Continue): FleetChoice | null {
  if (cont.kind !== 'ask') return null
  const prompt = cont.prompt ?? ''
  const said = (a: Action): string => String(a['label'] ?? '')
  /*
   * The campaign's escort question is the same picture — rows of ships at the destination, pick a
   * row — so it rides the same picker, drawn with the Empire's ships and with a row for none. So
   * does Imperial Officers' "how many Imperial ships" for Imperial ships moved alone. Where damaged
   * Imperial ships stand, a row for each mix of fresh and damaged, most fresh first.
   */
  const escorts = cont.actions.filter((a) => a.type === 'campaign/escort' || a.type === 'campaign/imperial-move')
  if (escorts.length > 0) {
    return {
      to: escorts[0]!['to'] as string,
      faction: 'empire',
      // The engine's own question, which says whether the Movement Law's limit applies.
      hint: prompt,
      counted: true,
      options: escorts
        .map((a) => ({
          count: (a['imperial'] ?? a['count']) as number,
          damaged: (a['damaged'] ?? 0) as number,
          flagship: false,
          witnesses: 0,
          title: said(a),
          action: a,
        }))
        .sort((a, b) => b.count - a.count || a.damaged - b.damaged),
    }
  }
  /*
   * Campaign: a Flagship's questions are rows of the same picker, with the Flagship drawn in the
   * rows it goes in. "Does it go with the fleet?" is the ships with it and the ships without. The
   * Slipstream Drive's "who goes?" is a row for each number of ships, and one for the Flagship. For
   * the holder of Judge's Chosen it has rows of the Judge's ships too, and where the Drive is the
   * Judge's, the Flagship it is on is the Judge's and their own is one of the others (`pieces`).
   */
  const along = cont.actions.filter((a) => a.type === 'campaign/flagship-along' || a.type === 'campaign/slipstream-go')
  if (along.length > 0) {
    return {
      to: along[0]!['to'] as string,
      faction: along[0]!['faction'] as string,
      hint: prompt,
      // "Bring it or leave it" is the same ships twice, so their number tells nothing.
      counted: along.some((a) => a.type === 'campaign/slipstream-go'),
      options: along.map((a) => {
        const owner = a['owner'] as string | undefined
        const named = a['pieces'] === undefined ? undefined : shipsGoing(state, a['pieces'] as readonly string[])
        const mine = named !== undefined && named.color === a['faction']
        const judges =
          named !== undefined && !mine
            ? named
            : owner !== undefined && a['flagship'] === true
              ? { color: owner, count: 0, damaged: 0, flagship: true }
              : undefined
        return {
          count: (a['count'] ?? 0) as number,
          damaged: 0,
          flagship: a['bring'] === true || mine || (a['flagship'] === true && owner === undefined),
          witnesses: 0,
          ...(judges === undefined ? {} : { judges }),
          title: said(a),
          action: a,
        }
      }),
    }
  }
  /*
   * Campaign: "which of the Judge's ships go too?" is the same again, for the holder of Judge's
   * Chosen: their own fleet with each mix of the Judge's beside it, most first, and by itself.
   */
  const beside = cont.actions.filter((a) => a.type === 'campaign/judge-along')
  if (beside.length > 0) {
    return {
      to: beside[0]!['to'] as string,
      faction: beside[0]!['faction'] as string,
      hint: prompt,
      counted: false,
      options: beside.map((a) => {
        const pieces = a['pieces'] as readonly string[]
        const flagship = flagshipAlone(a['move'] as Action)
        return {
          count: flagship ? 0 : (a['count'] as number),
          damaged: 0,
          flagship,
          witnesses: 0,
          ...(pieces.length === 0 ? {} : { judges: shipsGoing(state, pieces) }),
          title: said(a),
          action: a,
        }
      }),
    }
  }
  /*
   * And the Judge's ships by themselves, on an opening leg or a further one: a row for each mix of
   * them, all of one color. The engine's question says whose they are.
   */
  const theirs = cont.actions.flatMap((a) => {
    const pieces = a.type === 'campaign/judge-move' ? a['pieces'] : a.type === 'action/move-more-go' ? a['group'] : undefined
    if (pieces === undefined || (pieces as readonly string[]).length === 0) return []
    const going = shipsGoing(state, pieces as readonly string[])
    return isFaction(going.color as ColorId) && going.color !== a['faction'] ? [{ a, going }] : []
  })
  if (theirs.length > 0) {
    return {
      to: theirs[0]!.a['to'] as string,
      faction: theirs[0]!.going.color,
      hint: prompt,
      counted: true,
      options: theirs.map(({ a, going }) => ({
        count: going.count,
        damaged: going.damaged,
        flagship: going.flagship,
        witnesses: 0,
        title: said(a),
        action: a,
      })),
    }
  }
  /*
   * Campaign: "how many Witnesses go with them?" is the same rows again, the fleet with each number
   * of the Pacifist's Witnesses beside it, most first, and the fleet by itself.
   */
  const carried = cont.actions.filter((a) => a.type === 'campaign/witness-along')
  if (carried.length > 0) {
    return {
      to: carried[0]!['to'] as string,
      faction: carried[0]!['faction'] as string,
      hint: prompt,
      counted: false,
      options: carried.map((a) => ({
        count: a['count'] as number,
        damaged: 0,
        flagship: false,
        witnesses: a['carry'] as number,
        title: said(a),
        action: a,
      })),
    }
  }
  /*
   * Campaign: "how much Blight goes with them?" is the same again, for a holder of Blight Society:
   * a row for each mix of fresh and damaged, and one for none. It may go with a Flagship alone.
   */
  const tended = cont.actions.filter((a) => a.type === 'campaign/blight-along')
  if (tended.length > 0) {
    return {
      to: tended[0]!['to'] as string,
      faction: tended[0]!['faction'] as string,
      hint: prompt,
      counted: false,
      options: tended.map((a) => ({
        count: a['count'] as number,
        damaged: 0,
        flagship: a['flagship'] === true,
        witnesses: 0,
        blight: blightOf(a),
        title: said(a),
        action: a,
      })),
    }
  }
  const opts = cont.actions.filter(
    (a) =>
      a.type === 'action/move-ships' ||
      a.type === 'action/move-more-go' ||
      a.type === 'campaign/flagship-move' ||
      a.type === 'campaign/witness-move' ||
      a.type === 'campaign/blight-move',
  )
  if (opts.length === 0) return null
  const options = opts
    .map((a): FleetRow => {
      // Campaign: "Only your Flagship", in a fleet's question or as the whole of its own.
      if (flagshipAlone(a)) return { count: 0, damaged: 0, flagship: true, witnesses: 0, title: said(a), action: a }
      // Campaign: "Only 2 Witnesses", in the same two places.
      if (a.type === 'campaign/witness-move') {
        return { count: 0, damaged: 0, flagship: false, witnesses: a['count'] as number, title: said(a), action: a }
      }
      // Campaign: "Only 1 fresh Blight", in the same two places again.
      if (a.type === 'campaign/blight-move') {
        return { count: 0, damaged: 0, flagship: false, witnesses: 0, blight: blightOf(a), title: said(a), action: a }
      }
      const count = a['count'] as number
      return {
        count,
        damaged: 0,
        flagship: false,
        witnesses: 0,
        title: `Continue with ${count} ship${count === 1 ? '' : 's'}`,
        action: a,
      }
    })
    .sort((a, b) => b.count - a.count || b.witnesses - a.witnesses)
  const to = opts[0]!['to'] as string
  // Only a later leg of a catapult has ships that have come this far and may stop here.
  const goingOn = opts.some((a) => a.type === 'action/move-more-go')
  return {
    to,
    // Drawn in the color of the ships going, not the mover's: a catapult leg may be Imperial ships
    // moved alone by Imperial Officers' holder.
    faction: shipColor(opts[0]!),
    // Campaign: a picker holding the Flagship and no ships is its own move, to be confirmed, and so
    // is one holding Witnesses or Blight, which says how many.
    hint: options.some((o) => o.count > 0)
      ? `Click the ships ${goingOn ? 'that carry on' : 'to move'} to ${to} — the rest stay behind`
      : options.some((o) => o.witnesses > 0)
        ? `Click the Witnesses to move to ${to} — the rest stay behind`
        : options.some((o) => o.flagship)
          ? `Click your Flagship to move it to ${to}`
          : `Click the Blight to move to ${to} — the rest stays behind`,
    counted: true,
    options,
  }
}

/**
 * How big every reticle is drawn, in map units.
 *
 * **Fixed, deliberately.** `centreOf` sizes its circle to the system's painted region, which runs
 * from 86 to nearly 300 units — so reticles drawn at that radius came out two and three times the
 * size of each other and the row of them read as an accident. The hit area still uses the region's
 * own radius, so a big system stays easy to click; only the art is pinned.
 */
const RETICLE_R = 100

/**
 * A targeting reticle over a system, in four states.
 *
 * The map is a printed board and the selection is an *overlay on* it — kit the fleet is painting
 * over the chart, not ink on the chart. So it is built from the vocabulary of a targeting display
 * rather than from a highlight: corner brackets, a swept ring, radial ticks, a crosshair.
 *
 *   `idle`   — a system you *could* set out from. A bare, quiet ring.
 *   `locked` — the origin you picked. The ring solidifies and the sweep **stops**.
 *   `dest`   — somewhere you may go. The ring sweeps and the ticks light.
 *   `battle` — a system you may fight in. The same kit in the game's red, plus a crosshair.
 *
 * **At rest they are deliberately faint.** A dozen bright rings at once is a wall, not a menu, so
 * resting weight is just enough to say "these are the options" and the *hover* state does the
 * work of saying "this one" — it fills, brightens, thickens and lifts. Reading the map is then a
 * sweep of the cursor rather than an exercise in telling near-identical rings apart.
 *
 * Everything here is decoration: `pointer-events` are off, and the transparent `.sys-target`
 * circle beside it in the DOM stays the hit area, so enlarging the art can never shrink the
 * clickable region.
 */
function Reticle({
  cx,
  cy,
  kind,
}: {
  cx: number
  cy: number
  kind: 'idle' | 'locked' | 'dest' | 'battle'
}): JSX.Element {
  const r = RETICLE_R

  // Radial ticks around the ring — the scale marks that make it read as an instrument.
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6
    const inner = r * 0.9
    const outer = i % 3 === 0 ? r * 1.02 : r * 0.97
    return (
      <line
        key={i}
        x1={cx + Math.cos(a) * inner}
        y1={cy + Math.sin(a) * inner}
        x2={cx + Math.cos(a) * outer}
        y2={cy + Math.sin(a) * outer}
      />
    )
  })

  return (
    <g className={`ret ret-${kind}`} filter="url(#sel-glow)">
      {/* Empty until hovered, when it fills — the strongest part of the hover state. */}
      <circle className="ret-disc" cx={cx} cy={cy} r={r} />
      <circle className="ret-ring" cx={cx} cy={cy} r={r} />
      {/* Idle is a bare ring: a system you *could* leave from should not compete with a live one. */}
      {kind !== 'idle' ? (
        <>
          <circle className="ret-sweep" cx={cx} cy={cy} r={r} />
          <g className="ret-ticks">{ticks}</g>
        </>
      ) : null}
      {kind === 'battle' ? (
        <g className="ret-cross">
          <line x1={cx - r * 1.18} y1={cy} x2={cx - r * 0.62} y2={cy} />
          <line x1={cx + r * 0.62} y1={cy} x2={cx + r * 1.18} y2={cy} />
          <line x1={cx} y1={cy - r * 1.18} x2={cx} y2={cy - r * 0.62} />
          <line x1={cx} y1={cy + r * 0.62} x2={cx} y2={cy + r * 1.18} />
        </g>
      ) : null}
    </g>
  )
}

/**
 * A movement route: a curve, not a chord.
 *
 * Straight lines between system centres read as a diagram. Bowing each route away from the
 * midpoint makes them read as trajectories, and — the practical part — two routes between the
 * same pair of systems no longer lie on top of each other. The dashes flow toward the
 * destination, so the direction of travel is legible without reading the arrowhead.
 */
function Route({
  from,
  to,
}: {
  from: { cx: number; cy: number }
  to: { cx: number; cy: number }
}): JSX.Element {
  const dx = to.cx - from.cx
  const dy = to.cy - from.cy
  const len = Math.hypot(dx, dy) || 1
  // Start and end on the rings rather than in the middles, so the curve joins the reticles — the
  // same fixed radius they are drawn at.
  const ux = dx / len
  const uy = dy / len
  const ax = from.cx + ux * RETICLE_R
  const ay = from.cy + uy * RETICLE_R
  const bx = to.cx - ux * RETICLE_R
  const by = to.cy - uy * RETICLE_R
  // Bow perpendicular to the run, a fixed fraction of its length.
  const mx = (ax + bx) / 2 - uy * len * 0.14
  const my = (ay + by) / 2 + ux * len * 0.14
  const d = `M ${ax} ${ay} Q ${mx} ${my} ${bx} ${by}`

  return (
    <g className="route" filter="url(#sel-glow)">
      <path className="route-bed" d={d} />
      <path className="route-flow" d={d} markerEnd="url(#route-head)" />
    </g>
  )
}

/** The least size of a mark's caption, in CSS pixels, so that it can be read on a phone. */
const CAPTION_PX = 12

/** From one line of a caption to the next, in its own units, where its letters are 30 high. */
const CAPTION_LINE = 36

/**
 * What the bots do, and in a joined game the other players, drawn where it happened.
 *
 * Replaces the BotPanel's prose narration: each event from `store.moveEvents` renders for
 * ~2.6 seconds as a pulse (or battle pulse) on its system — an arrow along its move — with the
 * engine's own log line as a caption chip. The interval only runs while something is live, and
 * expiry is handled here so the store never needs a cleanup timer.
 */
function MoveEventLayer({
  state,
  scale,
  within,
}: {
  state: GameState
  scale: number
  within: MapArea
}): JSX.Element | null {
  useMoves()
  const [, bump] = useState(0)
  const events = liveEvents(store.moveEvents, performance.now())
  useEffect(() => {
    if (store.moveEvents.length === 0) return
    const t = setInterval(() => {
      bump((n) => n + 1)
      if (liveEvents(store.moveEvents, performance.now()).length === 0) clearInterval(t)
    }, 300)
    return () => clearInterval(t)
  }, [store.moveEvents.length > 0 ? store.moveEvents[store.moveEvents.length - 1]!.id : 0])
  if (events.length === 0) return null

  const known = new Set(state.board.systems)
  const told = captioned(events)
  return (
    <g className="move-events">
      {events.map((e) => (
        <MoveEventMark
          key={e.id}
          state={state}
          event={e}
          known={known}
          told={told.has(e.id)}
          scale={scale}
          within={within}
        />
      ))}
    </g>
  )
}

function MoveEventMark({
  state,
  event,
  known,
  told,
  scale,
  within,
}: {
  state: GameState
  event: MoveEvent
  known: ReadonlySet<string>
  /** Whether its caption shows. */
  told: boolean
  /** Map units per CSS pixel. */
  scale: number
  /** The part of the map that is on screen, which the caption stays in. */
  within: MapArea
}): JSX.Element | null {
  const place = placeOf(event)
  const at = markedAt(place)
  if (place === null || at === undefined || !known.has(at)) return null
  const { cx, cy } = centreOf(state, at)
  const battle = place.kind === 'battle'
  const text = named(caption(event))
  // Drawn at 30 map units, which is too small to read on a small map. A battle's then needs lines.
  const size = Math.max(1, (CAPTION_PX * scale) / 30)
  const lines = wrapped(text, Math.floor(((within.width - 16) / size - 28) / 16.8))
  const long = Math.max(...lines.map((l) => l.length)) * 8.4 + 14
  const foot = 19 + (lines.length - 1) * CAPTION_LINE
  // Clamped to the room: a caption for an edge system flips above it / slides in from the sides.
  const half = long * size
  const capX = Math.min(Math.max(cx, within.x + half + 8), within.x + within.width - half - 8)
  const below = cy + RETICLE_R + 21 + 25 * size
  const capY = below + foot * size > within.y + within.height - 8 ? cy - RETICLE_R - 27 - foot * size : below
  return (
    <g className={`move-event${battle ? ' battle' : ''}`}>
      {place.kind === 'arrow' && place.from !== undefined && known.has(place.from) ? (
        <Route from={centreOf(state, place.from)} to={centreOf(state, at)} />
      ) : null}
      <Reticle cx={cx} cy={cy} kind={battle ? 'battle' : 'dest'} />
      <circle className="evt-pulse" cx={cx} cy={cy} r={RETICLE_R} />
      {told ? (
        <g className="evt-caption" transform={`translate(${capX}, ${capY}) scale(${size})`}>
          <rect x={-long} y={-25} width={long * 2} height={25 + foot} rx={22} />
          {lines.map((line, i) => (
            <text key={i} x={0} y={7 + i * CAPTION_LINE}>{line}</text>
          ))}
        </g>
      ) : null}
    </g>
  )
}

/** Room left between the declare hint and the nearest ambition flag, in CSS pixels. */
const FLAG_GAP = 8

/**
 * How far in from the right the declare hint has to end so that no ambition flag can cover it, or
 * null when none can where the hint normally sits.
 *
 * The flags are fixed-position portals that hang left of the ambition track (AmbitionTrack.tsx), so
 * only their measured rects say where they are. In a short window the track scrolls, and the flag
 * of a row past its foot is level with the hint, or below it. Scrolling the track only ever lifts
 * the flags, so one that is level with the hint or below it when the track is scrolled back to the
 * top can cover it at some scroll. A flag measured while it slides in sits up to 8px left of where
 * it settles, which only errs toward moving.
 */
function clearOfFlags(hint: HTMLElement): number | null {
  const column = hint.closest('.board-col')
  const flags = [...document.querySelectorAll('.amb-flag')].map((f) => f.getBoundingClientRect())
  if (column === null || flags.length === 0) return null
  // The hint is measured where it normally sits, however it is drawn right now.
  const moved = hint.classList.contains('clear-flags')
  hint.classList.remove('clear-flags')
  const at = hint.getBoundingClientRect()
  if (moved) hint.classList.add('clear-flags')
  const lift = document.querySelector('.ambition-track')?.scrollTop ?? 0
  if (!flags.some((f) => f.left < at.right && f.right > at.left && f.bottom + lift > at.top)) return null
  const edge = column.getBoundingClientRect().right - parseFloat(getComputedStyle(column).paddingRight)
  return Math.ceil(edge - Math.min(...flags.map((f) => f.left)) + FLAG_GAP)
}

export function Board({ state, cont, hintSlot = null, forecast, marks }: Props): JSX.Element {
  const systems = state.board.systems.map(systemInfo)
  const { origins, onward } = moveGraph(cont)
  const [from, setFrom] = useState<string | null>(null)

  /**
   * Map units per CSS pixel.
   *
   * The board is a 2528-wide viewBox squeezed into ~800px, so anything drawn in map units
   * lands at about a third of its nominal size — a 96-unit ship icon renders ~31px, and a
   * row of them is too small to read or hit. UI chrome drawn *inside* the SVG has to be
   * sized in map units scaled by this, or it shrinks with the map.
   */
  const svgRef = useRef<SVGSVGElement>(null)
  const [box, setBox] = useState({ width: 800, height: (800 * MAP_SIZE.height) / MAP_SIZE.width })
  // The viewBox is fitted with `meet`, so the *smaller* of the two scales wins and the
  // other axis is letterboxed. Measuring width alone under-reports the units-per-pixel
  // whenever the box is height-limited, and the chrome then renders too small.
  const unitsPerPx = unitsPerPixel(box, MAP_SIZE)
  useEffect(() => {
    const el = svgRef.current
    if (el === null) return
    const measure = (): void => {
      const { width, height } = el.getBoundingClientRect()
      if (width <= 0 || height <= 0) return
      setBox((b) => (b.width === width && b.height === height ? b : { width, height }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  /*
   * A phone's map can be enlarged (`map-touch.ts`), and a tap on it never acts by itself. It puts
   * the system in a row under the map (`.sys-pick`), and where the tap was on a choice, the row has
   * the button that makes it. `key` is the choice's, or null for a look at a system that is none.
   */
  const [picked, setPicked] = useState<{ system: string; key: string | null } | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const { view, showWhole, cell } = useMapTouch(frameRef, svgRef, (x, y) => {
    const system = systemNear(state, x, y)
    setPicked((p) => (system === null || (p?.key === null && p.system === system) ? null : { system, key: null }))
  })
  const room = roomFor(view, box, MAP_SIZE)
  /** What each choice drawn this frame does, by its key, for the row's button. */
  const choices = new Map<string, { label: string; run: () => void }>()
  /** The click on a choice: with a mouse it is made, and on a phone it is shown first. */
  const choose = (key: string, system: string, label: string, run: () => void): (() => void) => {
    choices.set(key, { label, run })
    return () => (onPhone() ? look(key, system) : run())
  }
  /** Shows the system a choice is in, or puts it away again if that is the one shown. */
  function look(key: string, system: string): void {
    setPicked((p) => (p?.key === key ? null : { system, key }))
  }
  /** The click on a choice with a list of answers, which opens the list on a phone too. */
  const list = (open: () => void): (() => void) => () => {
    setPicked(null)
    open()
  }
  const lit = (key: string): string => (picked?.key === key ? ' picked' : '')
  const inSlot = (hint: JSX.Element | null): ReactNode =>
    hintSlot === null ? touchText(hint) : createPortal(touchText(hint), hintSlot)

  // The cluster a Seed's or an Anger's roll is to be changed to, while the hint bar asks by what.
  const [seedTo, setSeedTo] = useState<number | null>(null)

  // A new decision invalidates any half-made selection.
  const askKey = cont.kind === 'ask' ? `${cont.faction}:${cont.actions.length}` : cont.kind
  useEffect(() => {
    setFrom(null)
    setBuildAt(null)
    setStrikeAt(null)
    setSeedTo(null)
  }, [askKey])
  // The next question can have as many options as the last. So the button under a phone's map goes
  // with its question, or a second tap on it could answer the next. A look at a system stays.
  useEffect(() => setPicked((p) => (p?.key === null ? p : null)), [cont])

  // Campaign: Use the Portal, which may be all the Move there is.
  const portal = portalUse(cont)
  const picking = origins.size > 0 || onward.size > 0 || portal !== undefined
  /*
   * Campaign: the Slipstream Drive's catapult leaves from the Flagship's system and no other. That
   * system is still picked first, as a move's is, so nothing is lit that could be taken for a
   * second place to leave from.
   */
  const slipping = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/slipstream-pick')
  // The Pathfinder's Pilgrims, each moved once in the Prelude.
  const pilgrims = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/pilgrim-move')
  // And Passage Storms' moves, which leave from the Twisted Passage alone.
  const storming = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/storms-done')
  const dests = from === null ? undefined : origins.get(from)
  const fleet = fleetChoice(state, cont)
  const battleSys = battleSystems(cont)
  const rifles = riflesSystems(cont)
  const uprising = uprisingSystems(state, cont)
  const eventMarks = (marks === 'held' ? undefined : stepMarks(state, cont)) ?? forecast
  const repairs = repairTargets(state, cont)
  const piecePicks = piecePickTargets(state, cont)
  const scrap = scrapChoice(state, cont)
  const seeks = seekHint(cont)
  const rumors = rumorHint(state, cont)
  const builds = buildPicks(cont)
  /** The build rings are showing a campaign setup placement, not a Build action. */
  const placing = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/place')
  /** Campaign: Sower of Division, answered on the Rivals' boards. The hint bar has its Decline. */
  const sowing = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/sow')
  const sowOut = sowing && cont.kind === 'ask' ? cont.actions.find(isWayOut) : undefined
  /*
   * Campaign: a player with a Flagship, Resettling it as Act III is set up. Whether to is answered
   * on their Flagship board (`FlagshipPanel`); the hint bar names the ask and carries Keep. Then
   * the build rings show where the city and the starport may go, `resettled` those still to place.
   */
  const resettleKeep = cont.kind === 'ask' ? cont.actions.find((a) => a.type === 'campaign/flagship-keep') : undefined
  const resettled = cont.kind === 'ask' ? cont.actions.filter((a) => a.type === 'campaign/flagship-resettle-build') : []
  const resettledKinds = [...new Set(resettled.map((a) => String(a['piece']).toLowerCase()))]
  // Which system's build popover is open. Reset with the ask, like `from`.
  const [buildAt, setBuildAt] = useState<string | null>(null)
  // The same for a system Galactic Rifles may strike, where more than one color can be fired at.
  const [strikeAt, setStrikeAt] = useState<string | null>(null)
  // Campaign: the Golem actions that borrow the move and the repair gestures name themselves.
  const seeking = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/golem-seek')
  const protecting = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/golem-repair')
  const unstable = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/unstable-repair')
  /*
   * Campaign: a Flagship player's board is not on the map. Its slots and its damaged pieces are
   * lit on their player board (`PlayerBoards`), and the hint bar here still names the ask and
   * carries its way out, with or without a target on the map.
   */
  const boardBuilds = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/flagship-build')
  const onFlagshipBoard = (...types: readonly string[]): boolean =>
    cont.kind === 'ask' &&
    cont.actions.some(
      (a) => types.includes(a.type) && state.figures.at.get(String(a['figure']))?.startsWith('flagship:') === true,
    )
  // And the Unstable Protector's Crisis, in which each rival repairs a piece of their own.
  const boardRepairs = onFlagshipBoard('action/repair', 'campaign/golem-repair', 'campaign/unstable-repair')
  const boardPrunes = onFlagshipBoard('action/lore-prune')
  const boardReturns = onFlagshipBoard('campaign/worship-city')
  /** Repair Drones asks its attacker by the Repair gesture, and goes back into the battle. */
  const droning =
    cont.kind === 'ask' &&
    cont.actions.some((a) => a.type === 'action/repair' && (a['then'] as Action | undefined)?.type === 'battle/settle')
  const repairOut =
    cont.kind === 'ask' && (repairs.length > 0 || boardRepairs)
      ? cont.actions.find(isWayOut)
      : undefined
  /*
   * The ways out the side panel used to render alongside these picks. The map owns the asks now,
   * so their escapes ride in the hint bar: battle's cancel, and the move family's skip — which is
   * "Cancel" on the opening leg and "Stop here" on a catapult continuation. Before an action has
   * done anything, its Cancel is `action/back`, which gives the pip back.
   */
  const battleOut =
    cont.kind === 'ask' && battleSys.size > 0
      ? cont.actions.find((a) => a.type === 'battle/cancel' || a.type === 'action/back')
      : undefined
  const moveOut =
    cont.kind === 'ask' && (picking || fleet !== null)
      ? cont.actions.find(isWayOut)
      : undefined
  // Campaign: Imperial Officers' holder may send the Imperial ships alone from a fleet's question.
  const imperialOnly =
    cont.kind === 'ask' && fleet !== null
      ? cont.actions.find((a) => a.type === 'campaign/imperial-pick' && a['only'] === true)
      : undefined
  // And the holder of Judge's Chosen may send the Judge's.
  const judgesOnly = fleet !== null ? onlyJudges(cont) : undefined
  const buildOut =
    cont.kind === 'ask' && (builds.size > 0 || boardBuilds)
      ? cont.actions.find(isWayOut)
      : undefined
  // The Pathfinder's Upgrade or Armor from its Resolution card, which is no Build action: only the
  // slots of the Flagship board, and no way out. Its prompt says what becomes of it.
  const givenBuild =
    cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/flagship-build' && a['anywhere'] === true)
      ? named(cont.prompt ?? '').replace(': ', ' — ')
      : undefined
  const askingWhere = (builds.size > 0 || boardBuilds) && !placing && buildAt === null && givenBuild === undefined
  const noShips = askingWhere && cont.kind === 'ask' && outOfShips(state, cont.faction)
  /*
   * The hand-shaped asks (seize, the mulligan, Farseers, the lead). The cards live on the fan, but
   * their prompt and every way out belong up here, in the hint bar — the fan is a field of costly
   * click targets, and a button an inch from a card that seizes on contact was a misclick trap.
   * A watcher's view has these asks' actions emptied, so the mode reads as plain and no hint
   * (or hand information) renders for them.
   */
  const handMode = modeOf(cont)
  /*
   * The declare asks light rows on the ambition track (to the right of the map); the hint bar
   * says so and carries the decline, the same division of labour as the hand modes above.
   */
  const declareAsk =
    cont.kind === 'ask' &&
    cont.actions.some(
      (a) =>
        a.type === 'ambition/declare' ||
        a.type === 'turn/bards-declare' ||
        a.type === 'campaign/lesser-regent-declare' ||
        a.type === 'campaign/witness-declare' ||
        a.type === 'campaign/rebuke-declare' ||
        a.type === 'campaign/agenda-ambition' ||
        a.type === 'campaign/commonwealth-mark' ||
        a.type === 'campaign/conspirator-box' ||
        a.type === 'campaign/remove-ideal' ||
        a.type === 'campaign/sponsor',
    )
  /** The row the kept Founder may put the Commonwealth Ambition marker on, as they declare it. */
  const markable =
    cont.kind === 'ask' ? cont.actions.find((a) => a.type === 'campaign/commonwealth-mark')?.['ambition'] : undefined
  /** The Guild card the Conspirator refills the Court with, as they choose the row its token goes on. */
  const refilling = cont.kind === 'ask' ? cont.actions.find((a) => a.type === 'campaign/conspirator-box')?.['card'] : undefined
  /** Breaking the Faith, of whoever destroyed the Believer's cities: how many are still to answer. */
  const breaking = cont.kind === 'ask' ? cont.actions.find((a) => a.type === 'campaign/remove-ideal')?.['cities'] : undefined
  /** Rebuke of the Keepers, which offers one ambition, on nobody's turn. */
  const rebuke = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/rebuke-declare')
  /** Imperial Sponsor, on nobody's turn too: the First Regent puts the Sponsored token on a row. */
  const sponsoring = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/sponsor')
  /** Judge Sets Agenda, on nobody's turn too, which costs what its marker pays for second place. */
  const agenda = cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/agenda-ambition')
  // The Lesser Regent's way out is a Cancel, back to the Prelude, and the Witnesses' a skip. The
  // Conspirator's is a refill from the deck, and Breaking the Faith's leaves the Ideals.
  const declareOut =
    cont.kind === 'ask' && declareAsk
      ? cont.actions.find((a) => ['ambition/skip-declare', 'turn/bards-skip', 'campaign/conspirator-draw', 'campaign/leave-ideals'].includes(a.type) || isWayOut(a))
      : undefined
  /*
   * Where a flag could cover the declare hint, the hint moves left of the flags (`clearOfFlags`);
   * otherwise it stays in the middle, as every other hint does. Checked again when it or the map
   * changes size, a frame later, since the flags are placed again by then.
   */
  const declareHintRef = useRef<HTMLDivElement>(null)
  const [flagsInset, setFlagsInset] = useState<number | null>(null)
  useLayoutEffect(() => {
    const hint = declareHintRef.current
    if (hint === null) return
    const check = (): void => setFlagsInset(clearOfFlags(hint))
    check()
    const ro = new ResizeObserver(() => requestAnimationFrame(check))
    for (const el of [hint, cell]) if (el !== null) ro.observe(el)
    return () => ro.disconnect()
  }, [cont, hintSlot, cell])
  const pieceOut =
    cont.kind === 'ask' && (piecePicks.length > 0 || boardPrunes || boardReturns)
      ? cont.actions.find((a) => isWayOut(a) || a.type === 'vox/done')
      : undefined
  // The place bucket serves three cards' asks, so the hint names whichever is actually up.
  const placeType = [...uprising.map.values()][0]?.type
  // Navy Reprisal's cluster: its Crisis there, or hits on the Imperial ships, which may provoke
  // Outrage.
  const navyDeed = placeType === 'vox/uprising' ? ([...uprising.map.values()][0]?.['deed'] as 'crisis' | 'hit' | undefined) : undefined
  const voxOut =
    cont.kind === 'ask' && uprising.map.size > 0
      ? cont.actions.find((a) => a.type === 'vox/done' || isWayOut(a) || DECLINES.includes(a.type))
      : undefined
  const seeding = seedBar(cont, seedTo) ?? angerBar(cont, seedTo)
  const barred = barAsk(cont)
  // And whether they spend a Psionic to prevent the Blight Crises in the systems the map marks.
  const prevents = cont.kind === 'ask' ? cont.actions.filter((a) => a.type === 'campaign/blight-prevent') : []
  const spared = (prevents[0]?.['spared'] as readonly string[] | undefined) ?? []
  // Campaign: a Golem spent in the Prelude is declined, which leaves it spent, or its Cancel gives
  // it back. Both are drawn, the decline first (`caretaker.ts`).
  const ways = cont.kind === 'ask' ? cont.actions.filter((a) => a.type === 'action/skip' || a.type === 'action/back') : []
  const golemBack = ways.length > 1 ? ways.find((a) => a.type === 'action/back') : undefined
  const riflesOut =
    cont.kind === 'ask' && rifles.map.size > 0
      ? cont.actions.find((a) => a.type === 'battle/cancel' || isWayOut(a))
      : undefined
  // Campaign: whether a volley on offer would end the player's Commonwealth membership. Once a
  // system is picked, only the volleys there count.
  const riflesDisgrace =
    rifles.kind === 'at' &&
    (strikeAt === null ? [...rifles.map.values()].flat() : (rifles.map.get(strikeAt) ?? [])).some((a) =>
      harmDisgraces(state, a['faction'] as FactionId, a['enemy'] as ColorId),
    )

  // Campaign: the systems on offer where a Warrior Golem's destruction, or Incite Revolt's, would
  // provoke Outrage, under Feudal Law or Empathy for All. And those where a Harvest or a Spawn
  // would under Empathy for All, whoever is harmed. The hint is cut short to name them, so it stays
  // on one line.
  const provokes =
    placeType === 'campaign/golem-warrior'
      ? warriorProvokes
      : placeType === 'campaign/revolt'
        ? revoltProvokes
        : placeType === 'campaign/reap' || placeType === 'campaign/blight-speaker-spawn'
          ? empathyProvokes
          : navyDeed === 'hit'
            ? navyProvokes
            : undefined
  const outrageIn =
    provokes === undefined
      ? []
      : [...uprising.map].filter(([s, a]) => provokes(state, a['faction'] as FactionId, s) !== undefined).map(([s]) => s)
  // The same for a volley of Galactic Rifles, under either. Feudal Law turns on whom it is fired
  // at, so where a system has several targets the list of them says which.
  const riflesOutrage =
    rifles.kind === 'at'
      ? [...rifles.map]
          .filter(([s, volleys]) => (strikeAt === null || strikeAt === s) && volleys.some((a) => volleyProvokes(state, a)))
          .map(([s]) => s)
      : []
  // Campaign: what Incite Revolt would destroy, for the hint where there is one system, and for the
  // map's hover.
  const revolts = revoltsOffered(state, cont.kind === 'ask' ? cont.actions : [])

  /** What a click on this system does right now, if anything. */
  function roleOf(id: string): 'origin' | 'dest' | 'onward' | null {
    if (onward.has(id)) return 'onward'
    if (dests?.has(id)) return 'dest'
    if (origins.has(id)) return 'origin'
    return null
  }

  /*
   * Every click target drawn this frame, of every layer below. Each one's area gives way to the
   * others where they overlap (`hit-areas.ts`), so a click goes to the nearest target's system.
   */
  const targets: HitCircle[] = [
    ...[...uprising.map.keys(), ...rifles.map.keys(), ...builds.keys(), ...battleSys.keys()].map((id) => centreOf(state, id)),
    ...(picking ? systems.filter((s) => roleOf(s.id) !== null).map((s) => centreOf(state, s.id)) : []),
    ...[...repairs, ...piecePicks].map((t) => ({ cx: t.at[0], cy: t.at[1], r: PIECE_HIT_R })),
  ]

  function onSystem(id: string): void {
    const move = onward.get(id) ?? dests?.get(id)
    if (move !== undefined) {
      setFrom(null)
      store.apply(move)
      return
    }
    if (origins.has(id)) setFrom(id === from ? null : id)
  }

  return (
    <div className="board">
      <div className="map-view" ref={frameRef}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${MAP_SIZE.width} ${MAP_SIZE.height}`}
          className="board-svg"
        >
          <defs>
            {/*
              The holographic bloom every selector wears. One filter, two users — a targeting
              overlay that does not glow reads as printed on the board rather than projected over it.
            */}
            <filter id="sel-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            {/* The head on a movement route, in the route's own colour. */}
            <marker
              id="route-head"
              viewBox="0 0 12 12"
              refX="9"
              refY="6"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path className="route-head" d="M 1 1 L 11 6 L 1 11 z" />
            </marker>
          </defs>
          {/*
            The real map. Fully opaque and carrying its own shadow: it sits on the cover art now,
            and at 95% it blended into it — the board has to read as an object on the table rather
            than as one more layer of illustration. The shadow follows the image's own edge, which
            a shadow on the element could not: the viewBox is fitted with `meet`, so the SVG box is
            always taller or wider than the painted map.
          */}
          <image
            className="map-plate"
            href={asset('game-assets/map-no-slots.webp')}
            x={0}
            y={0}
            width={MAP_SIZE.width}
            height={MAP_SIZE.height}
            onError={(e) => {
              ;(e.target as SVGImageElement).style.display = 'none'
            }}
          />

          {/*
            Clusters not in play at this player count are covered by the board's own overlay
            art. Each `map-out-N` is a full-map-size transparent layer carrying both the dark
            starfield that blanks the cluster and the gold gate arrow showing where the gate
            ring now routes around it. Drawn at (0,0) like HRF (arcs/ui.scala:539-543).
          */}
          {outOfPlayClusters(state.board.clusters).map((i) => (
            <image
              key={`out-${i}`}
              href={asset(`game-assets/map-out-${i}.webp`)}
              x={0}
              y={0}
              width={MAP_SIZE.width}
              height={MAP_SIZE.height}
              onError={(e) => {
                ;(e.target as SVGImageElement).style.display = 'none'
              }}
            />
          ))}

          <PassagesOnMap state={state} />

          {/*
            The board's frame, drawn after the out-of-play overlays so it sits on the board proper.

            Borrowed from the printed ambition track: a heavy gold bracket at each corner that
            thins into a light rule along each edge. A uniform hairline read as a web border on
            artwork that has no uniform hairlines anywhere; this is the game's own way of framing
            a panel. Laid out in map units, so it scales with the board.
          */}
          <MapFrame />

          {/* Movement routes from the chosen origin, drawn under the pieces. */}
          {from !== null &&
            [...(dests?.keys() ?? [])].map((to) => (
              <Route key={`route-${to}`} from={centreOf(state, from)} to={centreOf(state, to)} />
            ))}

          {systems.map((s) => {
            const items = slotsAndPieces(state, s.id, groupPieces(state, s.id))
            const positions = positionsFor(s, items)
            return (
              <g key={s.id}>
                {items.map((r, i) => {
                  const at = positions[i]!
                  return r.kind === 'slot' ? (
                    <EmptySlot key={`slot-${i}`} at={at} />
                  ) : (
                    <PieceBadge key={r.group.key} at={at} piece={r.group} />
                  )
                })}
              </g>
            )
          })}

          <GolemsOnMap state={state} />
          <CluesOnMap state={state} />
          <RumorsOnMap state={state} cont={cont} />
          <FragmentsOnMap state={state} />
          <HammerOnMap state={state} />
          <CeasefiresOnMap state={state} />

          {fleet !== null ? (
            <FleetPicker state={state} choice={fleet} scale={unitsPerPx} within={room} />
          ) : null}

          {/*
            * Campaign: where an event's step happened (`EventStop`). A mark and not a choice, so
            * there is no hit area: struck by the Blight in the battle kit, changed by a Vox card
            * or about to be spared a Crisis locked on, and the systems the dice point at ahead of
            * time as bare rings.
            */}
          {eventMarks?.systems.map((id, i) => {
            const { cx, cy } = centreOf(state, id)
            return (
              <g
                key={`step-${id}`}
                className={`sys-mark ${eventMarks.mark}${marks === 'in turn' ? ' lights' : ''}`}
                style={marks === 'in turn' ? { animationDelay: `${i * 110}ms` } : undefined}
              >
                <title>{systemName(id)}</title>
                <Reticle
                  cx={cx}
                  cy={cy}
                  kind={eventMarks.mark === 'struck' ? 'battle' : eventMarks.mark === 'changed' ? 'locked' : 'idle'}
                />
              </g>
            )
          })}

          {/*
            Mass Uprising — the whole cluster lights up, then the systems ships land in. Two such
            systems side by side (Spore Ships' Spawn) share their overlap (`HitArea`).
          */}
          {uprising.map.size > 0 &&
            [...uprising.map.entries()]
              .map(([id, action]) => ({ id, action, ...centreOf(state, id) }))
              .map(({ id, action, cx, cy, r }) => (
                <g
                  key={`uprising-${id}`}
                  className={`sys-hit battle${lit(`uprising-${id}`)}`}
                  onClick={choose(`uprising-${id}`, id, String(action['label']), () => store.apply(action))}
                >
                  <title>{String(action['label'])}</title>
                  <Reticle cx={cx} cy={cy} kind="battle" />
                  <HitArea cx={cx} cy={cy} r={r} rivals={targets} />
                </g>
              ))}

          {/*
            Galactic Rifles: pick the firing system, then the system it strikes. The popover asks who
            is fired at where more than one color could be.
          */}
          {rifles.map.size > 0 &&
            [...rifles.map.entries()].map(([id, opts]) => {
              const { cx, cy, r } = centreOf(state, id)
              const key = `rifles-${id}`
              const title =
                rifles.kind === 'from'
                  ? `Fire Rifles from ${systemName(id)}`
                  : opts.length === 1
                    ? fireLabel(opts[0]!, true)
                    : `Fire Rifles into ${systemName(id)}…`
              const strike = (): void => {
                setStrikeAt(null)
                store.apply(opts[0]!)
              }
              return (
                <g
                  key={key}
                  className={`sys-hit battle${strikeAt === id ? ' selected' : ''}${lit(key)}`}
                  onClick={opts.length === 1 ? choose(key, id, title, strike) : list(() => setStrikeAt(strikeAt === id ? null : id))}
                >
                  <title>{title}</title>
                  <Reticle cx={cx} cy={cy} kind={strikeAt === id ? 'locked' : 'battle'} />
                  <HitArea cx={cx} cy={cy} r={r} rivals={targets} />
                </g>
              )
            })}
          {strikeAt !== null && rifles.kind === 'at' && rifles.map.has(strikeAt) ? (
            <ChoicePopover
              state={state}
              system={strikeAt}
              options={rifles.map.get(strikeAt)!.map((a) => {
                const outrage = volleyProvokes(state, a) ? ': Outrage' : ''
                return { label: `${fireLabel(a)}${outrage}`, full: `${fireLabel(a, true)}${outrage}`, action: a }
              })}
              scale={unitsPerPx}
              within={room}
              onPick={(a) => {
                setStrikeAt(null)
                store.apply(a)
              }}
            />
          ) : null}

          {/* Repair — the damaged pieces themselves, ringed: click one to fix it. */}
          {repairs.map((t) => {
            const key = `repair-${t.key}`
            // The Protector can mend anyone's ships, so its targets say whose.
            const title = protecting
              ? named(`Repair ${withArticle(`${colorWord(t.color as ColorId)} ship`)} in ${t.system}`)
              : `Repair ${t.piece} in ${systemName(t.system)}`
            return (
              <g
                key={key}
                className={`sys-hit repair${lit(key)}`}
                onClick={choose(key, t.system, title, () => store.apply(t.action))}
              >
                <title>{title}</title>
                <Reticle cx={t.at[0]} cy={t.at[1]} kind="dest" />
                <HitArea cx={t.at[0]} cy={t.at[1]} r={PIECE_HIT_R} rivals={targets} />
              </g>
            )
          })}

          {/* Build — the systems something could go up in; the popover offers the pieces. */}
          {[...builds.entries()].map(([id, opts]) => {
            const { cx, cy, r } = centreOf(state, id)
            const key = `build-${id}`
            const title =
              opts.length === 1
                ? String(opts[0]!['label'])
                : `${placing || resettled.length > 0 ? 'Place' : 'Build'} in ${systemName(id)}…`
            const build = (): void => {
              setBuildAt(null)
              store.apply(opts[0]!)
            }
            return (
              <g
                key={key}
                className={`sys-hit${buildAt === id ? ' selected' : ''}${lit(key)}`}
                onClick={opts.length === 1 ? choose(key, id, title, build) : list(() => setBuildAt(buildAt === id ? null : id))}
              >
                <title>{title}</title>
                <Reticle cx={cx} cy={cy} kind={buildAt === id ? 'locked' : 'dest'} />
                <HitArea cx={cx} cy={cy} r={r} rivals={targets} />
              </g>
            )
          })}
          {buildAt !== null && builds.has(buildAt) ? (
            <ChoicePopover
              state={state}
              system={buildAt}
              options={builds.get(buildAt)!.map((a) => ({ label: buildChipLabel(a), full: String(a['label'] ?? ''), action: a }))}
              scale={unitsPerPx}
              within={room}
              onPick={(a) => {
                setBuildAt(null)
                store.apply(a)
              }}
            />
          ) : null}

          {/* Tax, Song of Freedom, Prune, Claim Fief — the city or building itself, ringed. */}
          {piecePicks.map((t) => (
            <g
              key={t.key}
              className={`sys-hit${lit(t.key)}`}
              onClick={choose(t.key, t.system, t.title, () => store.apply(t.action))}
            >
              <title>{t.title}</title>
              <Reticle cx={t.at[0]} cy={t.at[1]} kind="dest" />
              <HitArea cx={t.at[0]} cy={t.at[1]} r={PIECE_HIT_R} rivals={targets} />
            </g>
          ))}

          {/* Battle — systems you may fight in: click the system to attack there. */}
          {battleSys.size > 0 &&
            [...battleSys.entries()].map(([id, action]) => {
              const { cx, cy, r } = centreOf(state, id)
              return (
                <g
                  key={`battle-sys-${id}`}
                  className={`sys-hit battle${lit(`battle-sys-${id}`)}`}
                  onClick={choose(`battle-sys-${id}`, id, `Battle in ${systemName(id)}`, () => store.apply(action))}
                >
                  <title>{`Battle in ${systemName(id)}`}</title>
                  <Reticle cx={cx} cy={cy} kind="battle" />
                  <HitArea cx={cx} cy={cy} r={r} rivals={targets} />
                </g>
              )
            })}


          {/* Click targets last, so they sit above the art and the tokens. */}
          {picking &&
            systems.map((s) => {
              const role = roleOf(s.id)
              if (role === null) return null
              const { cx, cy, r } = centreOf(state, s.id)
              const selected = s.id === from
              const key = `hit-${s.id}`
              const title =
                role === 'origin'
                  ? `Move from ${systemName(s.id)}`
                  : role === 'onward'
                    ? `Continue to ${systemName(s.id)}`
                    : `Move to ${systemName(s.id)}`
              // Where a move leaves from is only a choice to look onward from, so a tap makes it.
              const leave = (): void => {
                onSystem(s.id)
                if (onPhone()) look(key, s.id)
              }
              return (
                <g
                  key={key}
                  className={`sys-hit ${role}${selected ? ' selected' : (slipping || storming) && from === null ? ' sole' : ''}${lit(key)}`}
                  onClick={role === 'origin' ? leave : choose(key, s.id, title, () => onSystem(s.id))}
                >
                  <title>{title}</title>
                  <Reticle
                    cx={cx}
                    cy={cy}
                    kind={role === 'origin' ? (selected ? 'locked' : 'idle') : 'dest'}
                  />
                  <HitArea cx={cx} cy={cy} r={r} rivals={targets} />
                </g>
              )
            })}
          <MoveEventLayer state={state} scale={unitsPerPx} within={room} />
        </svg>
      </div>
      {/*
        * Out of the map's own wrapper, which is `inert` for a watcher: they may look and move the
        * map about as anyone may. Phones only; nothing else opens these.
        */}
      {cell !== null
        ? createPortal(
            <>
              {/* A list of answers may need the button's corner, and keeps itself in view. */}
              {view.k > 1 && fleet === null && buildAt === null && strikeAt === null ? (
                <button className="map-whole" onClick={showWhole}>
                  Whole map
                </button>
              ) : null}
              {picked !== null ? (
                <PickedSystem
                  state={state}
                  system={picked.system}
                  choice={picked.key === null ? undefined : choices.get(picked.key)}
                  onClose={() => setPicked(null)}
                />
              ) : null}
            </>,
            cell,
          )
        : null}
      {/* Who controls the system under the pointer, in icons. */}
      <SystemTip state={state} svgRef={svgRef} revolts={revolts} />
      {inSlot(fleet !== null ? (
        <div className="board-hint">
          {fleet.hint}
          {imperialOnly !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(imperialOnly)}>
              {String(imperialOnly['label'] ?? 'Only Imperial ships')}
            </button>
          ) : null}
          {judgesOnly !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(judgesOnly)}>
              {String(judgesOnly['label'])}
            </button>
          ) : null}
          {moveOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(moveOut)}>
              {String(moveOut['label'] ?? 'Cancel')}
            </button>
          ) : null}
        </div>
      ) : declareAsk ? (
        <div
          ref={declareHintRef}
          className={flagsInset === null ? 'board-hint' : 'board-hint clear-flags'}
          style={flagsInset === null ? undefined : ({ '--flags-clear': `${flagsInset}px` } as CSSProperties)}
        >
          {markable !== undefined
            ? `Commonwealth Ambition — click ${String(markable)} on the track to put the marker there`
            : rebuke
              ? 'Rebuke of the Keepers — you have the most Relics: click Keeper on the track to declare it'
              : agenda
                ? agendaHint(state)
                : refilling !== undefined
                  ? `${courtCard(String(refilling)).name} refills the Court — click the Conspiracy’s row on the track`
                  : breaking !== undefined
                    ? `Breaking the Faith — click an ambition on the track to remove its Ideal${breaking === 1 ? '' : `, the first of ${String(breaking)}`}`
                    : sponsoring
                      ? 'Imperial Sponsor — click an ambition for the token'
                      : 'Declare an ambition — click its row on the track'}
          {declareOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(declareOut)}>
              {String(declareOut['label'] ?? 'Do not declare')}
            </button>
          ) : null}
        </div>
      ) : handMode.kind === 'seize' ? (
        <div className="board-hint">
          {handMode.provokes.length > 0
            ? 'Partisan Seizing — provoke an Outrage to seize'
            : 'Seize the initiative — press Seize on a card below'}
          {handMode.provokes.map((a) => (
            <button
              key={String(a['resource'])}
              className="hint-out"
              title={String(a['label'])}
              onClick={() => store.apply(a)}
            >
              {String(a['resource'])}
            </button>
          ))}
          {handMode.lattice !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(handMode.lattice!)}>
              {String(handMode.lattice['label'] ?? 'Seize with Lattice Spies')}
            </button>
          ) : null}
          {handMode.out !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(handMode.out!)}>
              {String(handMode.out['label'] ?? 'Keep cards')}
            </button>
          ) : null}
        </div>
      ) : handMode.kind === 'mulligan' ? (
        <div className="board-hint">
          Keep this hand, or draw a new six?
          <button className="hint-out" onClick={() => store.apply(handMode.draw)}>
            Draw a new six
          </button>
          <button className="hint-out" onClick={() => store.apply(handMode.keep)}>
            Keep this hand
          </button>
        </div>
      ) : handMode.kind === 'farseers' ? (
        <div className="board-hint">
          Farseers — discard any cards below ({handMode.picked.length} picked)
          <button className="hint-out" onClick={() => store.apply(handMode.done)}>
            {String(handMode.done['label'] ?? 'Done')}
          </button>
          {handMode.back !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(handMode.back!)}>
              {String(handMode.back['label'] ?? 'Cancel')}
            </button>
          ) : null}
        </div>
      ) : handMode.kind === 'place' ? (
        <div className="board-hint">
          {handMode.name} — press Discard on a card below to place it
          {handMode.back !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(handMode.back!)}>
              {String(handMode.back['label'] ?? 'Cancel')}
            </button>
          ) : null}
        </div>
      ) : handMode.kind === 'lead' ? (
        <div className="board-hint">
          Your lead — play a card from your hand, or pass the initiative
          <button className="hint-out" onClick={() => store.apply(handMode.pass)}>
            {String(handMode.pass['label'] ?? 'Pass')}
          </button>
        </div>
      ) : battleSys.size > 0 ? (
        <div className="board-hint battle">
          Battle — click a system to attack there
          {battleOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(battleOut)}>
              {String(battleOut['label'] ?? 'Cancel')}
            </button>
          ) : null}
        </div>
      ) : repairs.length > 0 || boardRepairs ? (
        <div className="board-hint">
          {protecting
            ? !boardRepairs
              ? 'Protector Golem — click a damaged ship to repair it'
              : repairs.length > 0
                ? 'Protector Golem — click a damaged ship or Flagship piece'
                : 'Protector Golem — click a damaged piece on a Flagship board to repair it'
            : `${droning ? 'Repair Drones' : unstable ? 'Unstable Protector' : 'Repair'} — ${
                !boardRepairs
                  ? 'click the damaged piece to fix it'
                  : repairs.length > 0
                    ? 'click the damaged piece to fix it, on the map or on your Flagship board'
                    : 'click the damaged piece on your Flagship board'
              }`}
          {repairOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(repairOut)}>
              {String(repairOut['label'] ?? 'Cancel')}
            </button>
          ) : null}
          {golemBack !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(golemBack)}>
              {String(golemBack['label'])}
            </button>
          ) : null}
        </div>
      ) : sowing ? (
        <div className="board-hint">
          Sower of Division — place an agent on an empty Outrage slot of a Rival’s board
          {sowOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(sowOut)}>
              {String(sowOut['label'])}
            </button>
          ) : null}
        </div>
      ) : resettleKeep !== undefined ? (
        <div className="board-hint">
          Resettle — on your Flagship board, trade your Flagship for a ship, a city and a starport, and ships up to{' '}
          {FLEET_REPLENISHED} on the map
          <button className="hint-out" onClick={() => store.apply(resettleKeep)}>
            {String(resettleKeep['label'])}
          </button>
        </div>
      ) : resettled.length > 0 ? (
        // Not optional, so no way out.
        <div className="board-hint">
          {buildAt !== null
            ? `Resettle — placing in ${buildAt}: pick what goes there`
            : resettled[0]!['replaces'] === undefined
              ? `Resettle — click a system with an empty slot to place your ${resettledKinds.join(' or ')}`
              : `Resettle — no slot is empty: click a system to replace a Free building with your ${resettledKinds.join(' or ')}`}
        </div>
      ) : builds.size > 0 || boardBuilds ? (
        <div className="board-hint">
          {givenBuild !== undefined
            ? givenBuild
            : placing
            ? buildAt === null
              ? 'Place a building and 3 ships — click a system the Empire holds'
              : `Placing in ${buildAt} — City or Starport`
            : buildAt !== null
              ? `Building in ${systemName(buildAt)} — pick what goes up`
              : !boardBuilds
                ? 'Build — click a system'
                : builds.size > 0
                  ? 'Build — click a system, or a slot on your Flagship board'
                  : 'Build — click a slot on your Flagship board'}
          {noShips ? ' (no ships left in supply)' : ''}
          {buildOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(buildOut)}>
              {String(buildOut['label'] ?? 'Cancel')}
            </button>
          ) : null}
        </div>
      ) : scrap !== null ? (
        // Not optional, so no way out: a ring on each of their stacks, and the supply's ship here.
        <div className="board-hint">
          {`${scrap.fate} — scrap ${scrap.left} of your ships` +
            (piecePicks.length === 0 ? '' : scrap.supply === undefined ? ': click one on the map' : ': click one on the map, or')}
          {scrap.supply !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(scrap.supply!)}>
              Scrap one from your supply
            </button>
          ) : null}
        </div>
      ) : piecePicks.length > 0 || boardPrunes || boardReturns ? (
        <div className="board-hint">
          {seeks !== null
            ? seeks
            : piecePicks[0]?.type === 'action/tax-city'
            ? 'Tax — click a city'
            : piecePicks[0]?.type === 'vox/free-city'
              ? 'Song of Freedom — click a city to free it'
              : piecePicks[0]?.type === 'campaign/claim-seat'
                ? 'Claim Fief — click your city to take its cluster’s Seat'
                : piecePicks[0]?.type === 'campaign/feast-seat'
                ? 'Feast Day — click a Rival’s Seat city to put yours in its place'
                : boardReturns || piecePicks[0]?.type === 'campaign/worship-city'
                ? `Golem Worship — click a city to return it to your player board${boardReturns ? ', on the map or on your Flagship board' : ''}`
                : !boardPrunes
                  ? 'Prune — click the building to swap it'
                  : piecePicks.length > 0
                    ? 'Prune — click the building to swap it, on the map or on your Flagship board'
                    : 'Prune — click the building to swap it on your Flagship board'}
          {pieceOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(pieceOut)}>
              {String(pieceOut['label'] ?? 'Cancel')}
            </button>
          ) : null}
        </div>
      ) : prevents.length > 0 ? (
        // Not optional: letting them happen is one of the answers.
        <div className="board-hint">
          {`Blight Society — prevent ${spared.length === 1 ? 'the Crisis' : `the ${spared.length} Crises`} marked?`}
          {prevents.map((a) => (
            <button key={String(a['label'])} className="hint-out" title={String(a['label'])} onClick={() => store.apply(a)}>
              {a['resource'] === undefined ? String(a['label']) : `Spend ${String(a['resource'])}`}
            </button>
          ))}
        </div>
      ) : barred !== null ? (
        // Every answer is a button here: these questions have no way out.
        <div className="board-hint">
          <span>
            <span style={{ color: colorOf(barred.who) }}>{playerName(barred.who)}</span>
            {`. ${barred.text}`}
          </span>
          {barred.answers.map((a) => (
            <button
              key={String(a['label'])}
              className="hint-out"
              title={named(String(a['label']))}
              onClick={() => store.apply(a)}
            >
              {named(barLabel(a))}
            </button>
          ))}
        </div>
      ) : seeding !== null ? (
        <div className="board-hint">
          {seeding.text}
          {seeding.buttons.map(({ label, title, answer, to }) => (
            <button
              key={title ?? label}
              className="hint-out"
              title={title}
              onClick={() => {
                // An answer may lead to a question just like this one, so it ends the pick itself.
                setSeedTo(to ?? null)
                if (answer !== undefined) store.apply(answer)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : uprising.map.size > 0 ? (
        <div className="board-hint battle">
          {placeType === 'campaign/balk'
            ? 'Empire Balks at Peace — click a cluster to turn it to War'
            : navyDeed === 'crisis'
            ? 'Navy Reprisal — click a cluster for its Crisis'
            : navyDeed === 'hit'
            ? `Navy Reprisal — click a cluster to hit its Imperial ships${outrageIn.length > 0 ? `. Outrage in ${outrageIn.join(', ')}` : ''}`
            : uprising.kind === 'cluster'
            ? ['cc15', BLIGHT_PANIC].includes(rulesOf(String([...uprising.map.values()][0]?.['card'])))
              ? `${courtCard(String([...uprising.map.values()][0]?.['card'])).name} — click a cluster to destroy the damaged Blight in it`
              : rulesOf(String([...uprising.map.values()][0]?.['card'])) === IMPERIAL_DEFECTORS
                ? 'Imperial Defectors — click a cluster to resolve its Crisis there'
                : 'Mass Uprising — click any system in the cluster you want'
            : placeType === 'turn/gates-place'
              ? 'Gatekeepers — click a gate to place a ship'
              : placeType === 'turn/reinforce' || placeType === 'campaign/intermission-fleet-place'
                ? 'Swept from the map — click a gate to place your ships'
                : placeType === 'turn/ships-place'
                  ? 'Place your ships — click a system you control'
                  : placeType === 'campaign/requisition'
                    ? `Requisition Ships — click a system to place ${imperialShipsPlaced(state, shipsRequisitioned(state))}`
                    : placeType === 'campaign/parade-place'
                      ? 'Parade Fleets — click a system with a Free city to place your ships'
                      : placeType === 'campaign/golem-warrior'
                        ? outrageIn.length > 0
                          ? `Warrior Golem — click a system. Outrage in ${outrageIn.join(', ')}`
                          : 'Warrior Golem — click a system to destroy its damaged ships'
                        : placeType === 'campaign/blight-speaker-replenish' || placeType === 'campaign/replenish'
                          ? `Replenish your fleet — click any system to place a ship (${fleetOnMap(state, String([...uprising.map.values()][0]?.['faction']))} of ${FLEET_REPLENISHED} on the map)`
                          : placeType === 'campaign/blight-speaker-spawn'
                            ? `Spawn — click a system where you control a fresh Blight${outrageIn.length > 0 ? `. Outrage in ${outrageIn.join(', ')}` : ''}`
                            : placeType === 'campaign/flagship-place'
                              ? 'Flagship — click a system with your pieces to place it'
                              : placeType === 'campaign/pirate-gate'
                                ? 'Replenish your fleet — click a gate to place a ship'
                                : placeType === 'campaign/pathfinder-secret'
                                  ? 'Clues to the Portal — click a planet to hide the Portal there, in secret'
                                  : placeType === 'campaign/hegemon-spirits'
                                    ? 'Call Spirits — click a planet with a Banner to gain 2 of its resource'
                                    : placeType === 'campaign/hegemon-bodies'
                                      ? 'Call Bodies — click a Banner to place 2 fresh ships there'
                                      : placeType === 'campaign/hegemony-take'
                                      ? 'Against Hegemony — click a Banner you control to take it as a Trophy'
                                      : placeType === 'campaign/planet-breaker-repair'
                                        ? 'Repair Hammer — click a Hammer Fragment you control: take it and place a fresh ship'
                                        : placeType === 'campaign/planet-breaker-sycophants'
                                          ? `Sycophants — click a ${(campaignState(state).sycophants?.types ?? []).join(' or ')} planet to place 2 fresh ships`
                                          : placeType === 'campaign/planet-breaker-prepare'
                                            ? 'Prepare — click a planet you control to place the Hammer token: Break World may break it on a later turn'
                                            : placeType === 'campaign/planet-breaker-resettle'
                                              ? `Resettle — click a ${courtCard(String([...uprising.map.values()][0]?.['card'])).suit ?? ''} planet you control to build a Free city there`
                                              : placeType === 'campaign/rogue-admirals-place'
                                                ? `Rogue Admirals — click a system you control to place ${imperialShipsPlaced(state, 3)}`
                                                : placeType === 'campaign/flagship-resettle-ship'
                                                  ? `Resettle — click a system with your pieces to place a ship (${fleetOnMap(state, String([...uprising.map.values()][0]?.['faction']))} of ${FLEET_REPLENISHED} on the map)`
                                                  : placeType === 'campaign/overlord-outrage'
                                                    ? 'Overlord — click a planet to provoke Outrage of its type and place 2 ships there'
                                                    : placeType === 'campaign/reap'
                                                      ? outrageIn.length > 0
                                                        ? `Harvest — click a system. Outrage in ${outrageIn.join(', ')}, before the gain`
                                                        : 'Harvest — click a system to destroy a damaged Blight there and gain a resource'
                                                    : placeType === 'campaign/release-name'
                                                      ? `Captive Release — ${playerName(cont.kind === 'ask' ? cont.faction : '')}, click a Bunker you control to name it`
                                                      : placeType === 'campaign/revolt'
                                                        ? revoltHint(revolts, outrageIn)
                                                      : placeType === 'campaign/passage-place'
                                                        ? 'Placing Passages — click a gate to break it'
                                                      : rumors !== null
                                                        ? rumors
                  : 'Mass Uprising — click a system to place a ship'}
          {voxOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(voxOut)}>
              {String(voxOut['label'] ?? 'Skip')}
            </button>
          ) : null}
          {golemBack !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(golemBack)}>
              {String(golemBack['label'])}
            </button>
          ) : null}
        </div>
      ) : rifles.map.size > 0 ? (
        /*
         * Carries its own way out. The panel steps aside for anything the map owns, so without a
         * cancel here a player who opened Galactic Rifles by mistake would be stuck choosing a
         * target — the same shape of trap as the Railgun deadlock, one surface stepping back and
         * the other not covering everything it took on.
         */
        <div className="board-hint battle">
          {rifles.kind === 'from'
            ? 'Galactic Rifles — click one of your systems to fire from'
            : `Galactic Rifles — ${
                strikeAt !== null ? 'pick who to fire at' : riflesDisgrace || riflesOutrage.length > 0 ? 'click a system' : 'click an adjacent system to strike'
              }${riflesDisgrace ? '. Firing at a Free building ends your membership' : ''}${
                riflesOutrage.length > 0 ? `. Outrage in ${riflesOutrage.join(', ')}` : ''
              }`}
          {riflesOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(riflesOut)}>
              {String(riflesOut['label'] ?? 'Cancel')}
            </button>
          ) : null}
        </div>
      ) : picking ? (
        <div className="board-hint">
          {onward.size > 0
            ? 'Catapult — click a system to continue'
            : from === null
              ? origins.size === 0
                ? 'Move — nothing else may move'
                : pilgrims
                ? 'Pilgrims — click one to move it, once each'
                : seeking
                ? 'Seeker Golem — click a system to catapult from'
                : slipping
                  ? 'Slipstream Drive — click your Flagship to catapult from it'
                  : storming
                    ? 'Passage Storms — click the center to move from it'
                    : 'Click a system to move from'
              : `${slipping ? 'Slipstream Drive' : pilgrims ? 'Pilgrim' : 'Moving'} from ${systemName(from)} — click a destination`}
          {portal !== undefined && from === null ? (
            <button className="hint-out" title={String(portal.action['label'])} onClick={() => store.apply(portal.action)}>
              {portal.says}
            </button>
          ) : null}
          {moveOut !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(moveOut)}>
              {String(moveOut['label'] ?? 'Cancel')}
            </button>
          ) : null}
          {golemBack !== undefined ? (
            <button className="hint-out" onClick={() => store.apply(golemBack)}>
              {String(golemBack['label'])}
            </button>
          ) : null}
        </div>
      ) : null)}
    </div>
  )
}

/**
 * The row under a phone's map: what is in the system last tapped, and the button for the choice
 * there, if the tap was on one.
 */
function PickedSystem({
  state,
  system,
  choice,
  onClose,
}: {
  state: GameState
  system: string
  choice: { label: string; run: () => void } | undefined
  onClose: () => void
}): JSX.Element {
  return (
    <div className="sys-pick">
      <div className="sys-pick-facts">
        <SystemFacts state={state} system={system} />
      </div>
      <button className="sys-pick-close" aria-label="Close" onClick={onClose}>
        ×
      </button>
      {choice !== undefined ? (
        <button
          className="sys-pick-do"
          onClick={() => {
            onClose()
            choice.run()
          }}
        >
          {choice.label}
        </button>
      ) : null}
    </div>
  )
}

/** How far a list on the map stays from the edge of its room, and its rows from the list's own. */
const LIST_EDGE = 8
const LIST_PAD = 9

/** How tall a list's rows are: `least`, or on a phone a thumb's height if they all fit in view. */
function rowHeight(least: number, rows: number, within: MapArea, scale: number): number {
  return onPhone() ? Math.max(least, Math.min(42 * scale, (within.height - 34 * scale) / rows)) : least
}

/**
 * Where a list of answers goes: above its system, or below it if that would leave the room there
 * is for it (`roomFor`). A list too tall for either is kept in the room.
 */
function listAt(
  target: HitCircle,
  list: { width: number; height: number },
  within: MapArea,
  scale: number,
): { left: number; top: number } {
  const edge = LIST_EDGE * scale
  let top = target.cy - target.r - list.height - 12 * scale
  if (top < within.y + edge) top = target.cy + target.r + 12 * scale
  return {
    top: Math.max(within.y + edge, Math.min(top, within.y + within.height - list.height - edge)),
    left: Math.min(Math.max(within.x + edge, target.cx - list.width / 2), within.x + within.width - list.width - edge),
  }
}

/**
 * A short menu pinned to a system: Build's "which piece goes up here?", and Galactic Rifles' "at
 * whom?".
 *
 * The FleetPicker's shape (a fixed-CSS-size panel beside the system, rows you click) with
 * labelled chips instead of ship rows: build options are heterogeneous (City, Starport, a Cloud
 * City with its price, an Annex), so words carry them better than icons would.
 */
function ChoicePopover({
  state,
  system,
  options,
  scale,
  within,
  onPick,
}: {
  state: GameState
  system: string
  options: { label: string; full: string; action: Action }[]
  scale: number
  /** Where on the map there is room for the list, which it stays in. */
  within: MapArea
  onPick: (a: Action) => void
}): JSX.Element {
  const target = centreOf(state, system)
  const px = (n: number): number => n * scale
  const ROW_H = rowHeight(px(30), options.length, within, scale)
  const PAD = px(9)
  const CHAR_W = px(7.4)
  const widest = Math.max(...options.map((o) => o.label.length))
  const boxW = PAD * 2 + widest * CHAR_W + px(16)
  const boxH = options.length * ROW_H + PAD * 2

  const { left, top } = listAt(target, { width: boxW, height: boxH }, within, scale)

  return (
    <g className="choice-popover">
      <rect
        className="fp-box"
        x={left}
        y={top}
        width={boxW}
        height={boxH}
        rx={px(10)}
        style={{ strokeWidth: px(2) }}
      />
      {options.map((o, i) => {
        const rowY = top + PAD + i * ROW_H
        return (
          <g key={i} className="cp-row" onClick={() => onPick(o.action)}>
            <title>{o.full}</title>
            <rect
              className="cp-chip"
              x={left + PAD}
              y={rowY + px(2)}
              width={boxW - PAD * 2}
              height={ROW_H - px(6)}
              rx={px(6)}
              style={{ strokeWidth: px(1) }}
            />
            <text
              className="cp-label"
              x={left + PAD + px(8)}
              y={rowY + ROW_H / 2 + px(4)}
              style={{ fontSize: px(13) }}
            >
              {o.label}
            </text>
          </g>
        )
      })}
    </g>
  )
}

/** The pieces of one kind in a row of the picker, and the shape their art has. */
interface Pieces {
  readonly shape: keyof typeof PICKER_SIZE
  readonly art: string | null
  readonly n: number
}

/**
 * How big a piece is drawn in the picker, in CSS pixels, and in its counted rows. A Flagship stands
 * taller than a ship lies, and a Witness or a Blight is a round token, taller than a ship too.
 */
const PICKER_SIZE = {
  ship: { width: 46, height: 19, counted: 1 },
  flagship: { width: 24, height: 33, counted: 0.75 },
  token: { width: 26, height: 26, counted: 0.85 },
}

/**
 * What is in a row, in the order it is drawn: the fresh ships and then the damaged, the Flagship,
 * the Witnesses or the Blight, and the Judge's pieces the same way.
 */
function piecesOf(o: FleetRow, faction: string): readonly Pieces[] {
  const fleet = (color: string, { count, damaged, flagship }: Omit<ShipsGoing, 'color'>): Pieces[] => [
    { shape: 'ship', art: figureArt(color, 'ship'), n: count - damaged },
    { shape: 'ship', art: figureArt(color, 'ship', true), n: damaged },
    { shape: 'flagship', art: figureArt(color, 'flagship'), n: flagship ? 1 : 0 },
  ]
  const row: Pieces[] = [
    ...fleet(faction, o),
    { shape: 'token', art: figureArt('white', 'witness'), n: o.witnesses },
    { shape: 'token', art: figureArt('blight', 'blight'), n: o.blight?.fresh ?? 0 },
    { shape: 'token', art: figureArt('blight', 'blight', true), n: o.blight?.damaged ?? 0 },
    ...(o.judges === undefined ? [] : fleet(o.judges.color, o.judges)),
  ]
  return row.filter((p) => p.n > 0)
}

/** One piece in the picker, its middle at `y`. */
function PickerPiece({ of, x, y, size }: { of: Pieces; x: number; y: number; size: number }): JSX.Element {
  const { width, height } = PICKER_SIZE[of.shape]
  return (
    <image
      className={`fp-ship${of.shape === 'ship' ? '' : ` fp-${of.shape}`}`}
      href={of.art ?? undefined}
      x={x}
      y={y - (height * size) / 2}
      width={width * size}
      height={height * size}
      preserveAspectRatio="xMidYMid meet"
    />
  )
}

/**
 * "How many carry on?" drawn as rows of ships beside the destination: four ships, then three,
 * then two, then one. You click the row you want to keep moving with; the rest stay put.
 *
 * A count is a poor thing to read as a word when the pieces are right there — and the rows
 * make the trade-off visible, because the gap between the row you pick and the row above it
 * *is* the detachment you are leaving behind.
 *
 * That is while they fit. A row for each mix of fresh and damaged ships can come to 20, and a big
 * fleet is wider than the map, so a list too big for its room has counted rows (`CountedRows`).
 */
function FleetPicker({
  state,
  choice,
  scale,
  within,
}: {
  state: GameState
  choice: FleetChoice
  /** Map units per CSS pixel, so this chrome keeps a fixed on-screen size. */
  scale: number
  /** Where on the map there is room for the list, which it stays in. */
  within: MapArea
}): JSX.Element {
  const target = centreOf(state, choice.to)
  const rows = choice.options.map((o) => piecesOf(o, choice.faction))

  // Sizes below are CSS pixels, converted to map units so they do not shrink with the board.
  const px = (n: number): number => n * scale
  const GAP = px(5)
  const PAD = px(LIST_PAD)
  const tallest = Math.max(...rows.flat().map((p) => px(PICKER_SIZE[p.shape].height)), px(PICKER_SIZE.ship.height))
  const ROW_H = rowHeight(tallest + px(12), rows.length, within, scale)
  const widthOf = (row: readonly Pieces[]): number =>
    row.reduce((sum, p) => sum + p.n * (px(PICKER_SIZE[p.shape].width) + GAP), 0) - (row.length > 0 ? GAP : 0)
  const widestRow = Math.max(...rows.map(widthOf))
  // The count sits in its own column. Leaving it out of the box width put the widest row's
  // numeral outside the panel.
  const NUM_GAP = px(8)
  const NUM_W = px(22)
  const boxW = PAD * 2 + widestRow + NUM_GAP + NUM_W
  const boxH = rows.length * ROW_H + PAD * 2
  const edge = px(LIST_EDGE) * 2
  if (boxW > within.width - edge || boxH > within.height - edge) {
    return <CountedRows choice={choice} rows={rows} target={target} scale={scale} within={within} />
  }

  /** The number beside a row: the ships in it, whoever's. */
  const shipsIn = (o: FleetRow): number => o.count + (o.judges?.count ?? 0)
  const { left, top } = listAt(target, { width: boxW, height: boxH }, within, scale)
  return (
    <g className="fleet-picker">
      <PickerBox at={{ x: left, y: top, width: boxW, height: boxH }} scale={scale} />
      {choice.options.map((o, i) => {
        const rowTop = top + PAD + i * ROW_H
        const middle = rowTop + (ROW_H - px(12)) / 2
        let x = left + PAD
        return (
          <PickerRow
            key={`${i}/${o.title}`}
            option={o}
            at={{ x: left + PAD - px(4), y: rowTop - px(4), width: boxW - PAD * 2 + px(8), height: ROW_H - px(4) }}
            scale={scale}
          >
            {rows[i]!.flatMap((p, kind) =>
              Array.from({ length: p.n }, (_, k) => {
                const piece = <PickerPiece key={`${kind}/${k}`} of={p} x={x} y={middle} size={scale} />
                x += px(PICKER_SIZE[p.shape].width) + GAP
                return piece
              }),
            )}
            {/* The ships in the row, counted: 0 marks an empty one. A Flagship or tokens alone need no number. */}
            {choice.counted && (shipsIn(o) > 0 || rows[i]!.length === 0) ? (
              <text className="fp-n" x={left + PAD + widestRow + NUM_GAP} y={middle + px(6.65)} style={{ fontSize: px(17) }}>
                {shipsIn(o)}
              </text>
            ) : null}
          </PickerRow>
        )
      })}
    </g>
  )
}

/**
 * The picker's rows with each kind of piece drawn once and its number beside it, in as many columns
 * as it takes. A kind is in the same place in every row, so the numbers read down as a table.
 */
function CountedRows({
  choice,
  rows,
  target,
  scale,
  within,
}: {
  choice: FleetChoice
  rows: readonly (readonly Pieces[])[]
  target: HitCircle
  scale: number
  within: MapArea
}): JSX.Element {
  // Every kind some row has, in the order the longest row has them.
  const kinds: Pieces[] = []
  for (const p of [...rows].sort((a, b) => b.length - a.length).flat()) {
    if (!kinds.some((k) => k.art === p.art)) kinds.push(p)
  }
  const most = (art: string | null): number => Math.max(...rows.flat().map((p) => (p.art === art ? p.n : 0)))
  const widths = kinds.map((k) => {
    const { width, counted } = PICKER_SIZE[k.shape]
    return width * counted + (k.shape === 'flagship' ? 0 : 12 + 10 * String(most(k.art)).length) + 12
  })
  const row = { width: widths.reduce((sum, w) => sum + w, 0), height: kinds.some((k) => k.shape !== 'ship') ? 34 : 29 }
  const room = { width: within.width / scale - LIST_EDGE * 2, height: within.height / scale - LIST_EDGE * 2 }
  const { columns, size } = listColumns(rows.length, row, LIST_PAD, room)

  // From here on the sizes are of the list as it is drawn, `size` of the full one.
  const px = (n: number): number => n * size * scale
  const long = Math.ceil(rows.length / columns)
  const ROW_H = rowHeight(px(row.height), long, within, scale)
  const boxW = px(columns * (row.width + LIST_PAD) + LIST_PAD)
  const boxH = long * ROW_H + px(LIST_PAD) * 2
  const { left, top } = listAt(target, { width: boxW, height: boxH }, within, scale)
  const columnAt = (column: number): number => left + px(LIST_PAD + column * (row.width + LIST_PAD))
  return (
    <g className="fleet-picker">
      <PickerBox at={{ x: left, y: top, width: boxW, height: boxH }} scale={scale} />
      {/* A line between two columns, or a row in each would read as one answer. */}
      {Array.from({ length: columns - 1 }, (_, k) => (
        <rect
          key={k}
          className="fp-rule"
          x={columnAt(k + 1) - px(LIST_PAD)}
          y={top + px(LIST_PAD)}
          width={scale}
          height={boxH - px(LIST_PAD) * 2}
        />
      ))}
      {choice.options.map((o, i) => {
        const x = columnAt(Math.floor(i / long))
        const y = top + px(LIST_PAD) + (i % long) * ROW_H
        // An empty row has none of the first kind.
        const said = rows[i]!.length === 0 ? [{ ...kinds[0]!, n: 0 }] : rows[i]!
        return (
          <PickerRow
            key={`${i}/${o.title}`}
            option={o}
            at={{ x: x - px(4), y: y + px(1), width: px(row.width), height: ROW_H - px(2) }}
            scale={scale}
          >
            {said.map((p) => {
              const kind = kinds.findIndex((k) => k.art === p.art)
              const at = x + px(widths.slice(0, kind).reduce((sum, w) => sum + w, 0))
              const { width, counted } = PICKER_SIZE[p.shape]
              return (
                <Fragment key={kind}>
                  <PickerPiece of={p} x={at} y={y + ROW_H / 2} size={px(counted)} />
                  {p.shape === 'flagship' ? null : (
                    <text className="fp-n" x={at + px(width * counted + 3)} y={y + ROW_H / 2 + px(5.5)} style={{ fontSize: px(15) }}>
                      ×{p.n}
                    </text>
                  )}
                </Fragment>
              )
            })}
          </PickerRow>
        )
      })}
    </g>
  )
}

/** The panel behind the picker's rows. */
const PickerBox = ({ at, scale }: { at: MapArea; scale: number }): JSX.Element => (
  <rect className="fp-box" {...at} rx={10 * scale} style={{ strokeWidth: 2 * scale }} />
)

/** A row of the picker, which is one answer. All of it takes the click, beside its pieces too. */
function PickerRow({
  option,
  at,
  scale,
  children,
}: {
  option: FleetRow
  at: MapArea
  scale: number
  children: ReactNode
}): JSX.Element {
  return (
    <g className="fp-row" onClick={() => store.apply(option.action)}>
      <title>{option.title}</title>
      <rect className="fp-hit" {...at} rx={6 * scale} />
      {children}
    </g>
  )
}

/**
 * The board's frame, in the printed game's idiom — the way the ambition track frames its rows:
 * a heavy gold bracket at each corner which then **opens into two parallel rails** running the
 * length of each edge. Read off the component art: the thick bar does not thin to a single line,
 * it splits, so an edge is `L=====`.
 *
 * The rails sit on the bracket's own two edges (±half its stroke), which is what makes them look
 * like the bar continuing rather than a second border floating nearby.
 *
 * Drawn in map units at the viewBox bounds, so it lands exactly on the map art. It cannot be a
 * CSS border on the SVG element — `preserveAspectRatio` fits the viewBox with `meet`, so the
 * element is always taller or wider than the painted map and a border would frame empty space.
 */
function MapFrame(): JSX.Element {
  const W = MAP_SIZE.width
  const H = MAP_SIZE.height
  /** How far each bracket arm runs from its corner, and how sharply it turns. */
  const ARM = 150
  const R = 22
  /** Half the bracket's stroke — where its two edges lie, and so where the rails run. */
  const OFF = 5.5
  /** The inked break between the end of a bracket and the start of the rails. */
  const GAP = 8

  // One corner: up the edge, round the turn, out along the next edge. `sx`/`sy` point inward.
  const bracket = (cx: number, cy: number, sx: number, sy: number): string =>
    `M ${cx} ${cy + sy * ARM} L ${cx} ${cy + sy * R} Q ${cx} ${cy} ${cx + sx * R} ${cy} ` +
    `L ${cx + sx * ARM} ${cy}`

  const a = ARM + GAP
  const rails =
    // top and bottom: a rail on each side of the edge line
    `M ${a} ${-OFF} H ${W - a} M ${a} ${OFF} H ${W - a} ` +
    `M ${a} ${H - OFF} H ${W - a} M ${a} ${H + OFF} H ${W - a} ` +
    // left and right
    `M ${-OFF} ${a} V ${H - a} M ${OFF} ${a} V ${H - a} ` +
    `M ${W - OFF} ${a} V ${H - a} M ${W + OFF} ${a} V ${H - a}`

  return (
    <g className="map-frame" pointerEvents="none">
      <path className="mf-rail" d={rails} />
      <path
        className="mf-bracket"
        d={
          `${bracket(0, 0, 1, 1)} ${bracket(W, 0, -1, 1)} ` +
          `${bracket(0, H, 1, -1)} ${bracket(W, H, -1, -1)}`
        }
      />
    </g>
  )
}

/** Footprint of whatever is currently rendered at a system. */
/** A Golem token on the map, about the size of a city. */
const GOLEM_SIZE = 84

/** A Clue or the Portal token on the map, a little smaller than a Golem. */
const CLUE_SIZE = 70

/** A Ceasefire token on the map, which speaks for its whole cluster. */
const CEASEFIRE_SIZE = 90
/** And the least it stands left of and above the gate's pieces. */
const CEASEFIRE_OUT = 62

/** Where the ring of gates starts and ends on the map, from its center, in map units. */
const RING = { inner: 325, outer: 555 }

/**
 * Campaign: the Gate Wraith's Passages (`packages/campaign/src/passages.ts`), in the board's own
 * art. Each gate with one has an overlay the size of the map, by the symbol on the event die: an
 * arrow into the center from each system beside the gate, with a head at both ends where the die
 * leads out as well. The die leads out to its planet in every cluster, so where no overlay shows
 * that one an arrow is drawn here, from the center to the planet. Nothing takes clicks.
 */
function PassagesOnMap({ state }: { state: GameState }): JSX.Element | null {
  const exit = campaignState(state).passages?.exit
  if (exit === undefined) return null
  const broken = (state.board.broken ?? []).map((gate) => systemInfo(gate).cluster)
  const [cx, cy] = systemInfo(TWISTED_PASSAGE).render.anchor
  return (
    <g className="passages" pointerEvents="none">
      {['map-twisted-passage', ...broken.map((n) => `map-broken-gate-${n}-${exit.toLowerCase()}`)].map((layer) => (
        <image
          key={layer}
          href={asset(`game-assets/${layer}.webp`)}
          x={0}
          y={0}
          width={MAP_SIZE.width}
          height={MAP_SIZE.height}
        />
      ))}
      {exits(state)
        .map(systemInfo)
        .filter((s) => !broken.includes(s.cluster))
        .map((s) => {
          const [x, y] = s.render.planet ?? s.render.anchor
          const len = Math.hypot(x - cx, y - cy)
          const [ux, uy] = [(x - cx) / len, (y - cy) / len]
          const at = (along: number, aside: number): string =>
            `${cx + ux * along - uy * aside} ${cy + uy * along + ux * aside}`
          return (
            <path
              key={s.id}
              className="passage-exit"
              data-system={s.id}
              d={
                `M ${at(RING.inner, -9)} L ${at(RING.outer - 40, -9)} L ${at(RING.outer - 40, -25)} ` +
                `L ${at(RING.outer, 0)} L ${at(RING.outer - 40, 25)} L ${at(RING.outer - 40, 9)} ` +
                `L ${at(RING.inner, 9)} Z`
              }
            />
          )
        })}
    </g>
  )
}

/**
 * Campaign: the Pathfinder's Clue tokens, each at the planet it was placed at, and the Portal once
 * it is found or placed as Act II ends (`packages/campaign/src/pathfinder.ts`). The Portal's planet
 * is secret until then, so nothing is drawn for it before. Each sits on the edge of its planet's
 * ring, clear of the pieces, and takes no clicks.
 */
function CluesOnMap({ state }: { state: GameState }): JSX.Element | null {
  const search = portalSearch(state)
  if (search === undefined) return null
  const tokens: { system: string; art: string; title: string }[] = search.clues.map((c) => ({
    system: c.system,
    art: c.kind === 'check' ? 'clue-right' : 'clue-wrong',
    title:
      c.kind === 'check'
        ? `A Check Clue at ${c.system}: the Portal's planet is in its cluster or has its symbol, not both`
        : `An X Clue at ${c.system}: the Portal's planet is in another cluster and has another symbol`,
  }))
  if (search.found && search.planet !== undefined) {
    tokens.push({ system: search.planet, art: 'portal', title: `The Portal, at ${search.planet}` })
  }
  if (tokens.length === 0) return null
  return (
    <g className="clues" pointerEvents="none">
      {tokens.map((t) => {
        const { cx, cy, r } = centreOf(state, t.system)
        return (
          <image
            key={t.system}
            className="clue-on-map"
            data-system={t.system}
            data-token={t.art}
            href={asset(`game-assets/figure/${t.art}.webp`)}
            x={cx - r * 0.66 - CLUE_SIZE / 2}
            y={cy - r * 0.66 - CLUE_SIZE / 2}
            width={CLUE_SIZE}
            height={CLUE_SIZE}
          >
            <title>{t.title}</title>
          </image>
        )
      })}
    </g>
  )
}

/**
 * Campaign: the kept Pirate's Rumors, each at its planet, face down or up, and to a seat that may
 * see one face down, its face in a broken ring (`Rumors.tsx`). Each sits across the planet's ring
 * from where a Clue does, as a Portal token may be at the same planet, and takes no clicks.
 */
function RumorsOnMap({ state, cont }: { state: GameState; cont: Continue }): JSX.Element | null {
  const rumors = rumorsShown(state, store.seatView(), cont)
  if (rumors.length === 0) return null
  return (
    <g className="rumors" pointerEvents="none">
      {rumors.map((r) => {
        const { cx, cy, r: ring } = centreOf(state, r.system)
        const [x, y] = [cx + ring * 0.66, cy - ring * 0.66]
        return (
          <g key={r.system} className="rumor-on-map" data-system={r.system} data-face={r.face ?? 'down'}>
            <title>{r.title}</title>
            <image
              href={rumorArt(r.face)}
              x={x - CLUE_SIZE / 2}
              y={y - CLUE_SIZE / 2}
              width={CLUE_SIZE}
              height={CLUE_SIZE}
            />
            {r.secret ? <circle className="rumor-seen" cx={x} cy={y} r={CLUE_SIZE / 2 + 3} /> : null}
          </g>
        )
      })}
    </g>
  )
}

/**
 * Campaign: the Planet Breaker's Hammer Fragments, each at its planet until the Planet Breaker
 * takes it (`packages/campaign/src/planet-breaker.ts`). Each sits on its planet's disc, which
 * lies inside its own system, above the building row across the disc's middle. The ring of
 * pieces is no guide: its edge can lie beside a neighbor's fleet. A Fragment takes no clicks:
 * Repair Hammer's pick is the system.
 */
function FragmentsOnMap({ state }: { state: GameState }): JSX.Element | null {
  const fragments = fragmentsOnMap(state)
  if (fragments.length === 0) return null
  return (
    <g className="fragments" pointerEvents="none">
      {fragments.map((s) => {
        const [x, y] = abovePlanetRow(state, s)
        return (
          <image
            key={s}
            className="fragment-on-map"
            data-system={s}
            href={asset('game-assets/figure/hammer.webp')}
            x={x - CLUE_SIZE / 2}
            y={y - CLUE_SIZE / 2}
            width={CLUE_SIZE}
            height={CLUE_SIZE}
          >
            <title>{`A Hammer Fragment at ${s}`}</title>
          </image>
        )
      })}
    </g>
  )
}

/**
 * Campaign: the Planet Breaker's Hammer token, at the planet Prepare placed it on, and its Broken
 * Worlds, each a Hammer token turned over (`packages/campaign/src/planet-breaker.ts`). Drawn where a
 * Fragment is, on the planet's disc above the building row, and they take no clicks.
 */
function HammerOnMap({ state }: { state: GameState }): JSX.Element | null {
  const token = hammerToken(state)
  const tokens = [
    ...brokenWorlds(state).map((s) => ({
      system: s,
      art: 'broken-world',
      className: 'broken-world-on-map',
      title: `A Broken World: ${s} has no building slots`,
    })),
    ...(token === undefined
      ? []
      : [
          {
            system: token,
            art: 'hammer',
            className: 'hammer-on-map',
            title: `The Hammer token at ${token}: Break World may break this planet`,
          },
        ]),
  ]
  if (tokens.length === 0) return null
  return (
    <g className="hammer-tokens" pointerEvents="none">
      {tokens.map((t) => {
        const [x, y] = abovePlanetRow(state, t.system)
        return (
          <image
            key={`${t.art}-${t.system}`}
            className={t.className}
            data-system={t.system}
            href={asset(`game-assets/figure/${t.art}.webp`)}
            x={x - CLUE_SIZE / 2}
            y={y - CLUE_SIZE / 2}
            width={CLUE_SIZE}
            height={CLUE_SIZE}
          >
            <title>{t.title}</title>
          </image>
        )
      })}
    </g>
  )
}

/**
 * Campaign: the Caretaker's Sleeping Golems, each at its gate until the Caretaker takes it
 * (`packages/campaign/src/caretaker.ts`). On the map a Golem is always Sleeping, so it shows
 * only that. It sits on the edge of the gate's ring, clear of the pieces in it, and takes no
 * clicks.
 */
function GolemsOnMap({ state }: { state: GameState }): JSX.Element | null {
  const gates = golemsInPlay(state).flatMap((g) => {
    const gate = golemGate(state, g)
    return gate === undefined ? [] : [gate]
  })
  if (gates.length === 0) return null
  return (
    <g className="golems" pointerEvents="none">
      {gates.map((gate) => {
        const { cx, cy, r } = centreOf(state, gate)
        return (
          <image
            key={gate}
            className="golem-on-map"
            data-gate={gate}
            href={asset('game-assets/icon/golem-sleep.webp')}
            x={cx + r * 0.62 - GOLEM_SIZE / 2}
            y={cy - r * 0.62 - GOLEM_SIZE / 2}
            width={GOLEM_SIZE}
            height={GOLEM_SIZE}
          >
            <title>A Sleeping Golem at {gate}</title>
          </image>
        )
      })}
    </g>
  )
}

/**
 * Campaign: the kept Peacekeeper's Ceasefire tokens, one in the gate of each cluster, on its Peace
 * or its War side (`packages/campaign/src/ceasefires.ts`). It is about the whole cluster, and stays
 * by the gate's printed place if the gate is broken. It sits on the edge of the gate's ring, across
 * from a Golem's, and takes no clicks.
 */
function CeasefiresOnMap({ state }: { state: GameState }): JSX.Element | null {
  const calm = state.ruleChain.includes(CAMPAIGN_MODULE) ? peaceful(state) : undefined
  if (calm === undefined) return null
  const gates = [...state.board.systems, ...(state.board.broken ?? [])].filter((s) => systemInfo(s).isGate && s !== TWISTED_PASSAGE)
  return (
    <g className="ceasefires" pointerEvents="none">
      {gates.map((gate) => {
        const { cluster } = systemInfo(gate)
        const side = calm.includes(cluster) ? 'peace' : 'war'
        const { cx, cy, r } = centreOf(state, gate)
        // Far enough out to clear a lone piece, whose ring is small.
        const out = Math.max(r * 0.62, CEASEFIRE_OUT)
        return (
          <image
            key={gate}
            className="ceasefire-on-map"
            data-cluster={cluster}
            data-side={side}
            href={asset(`game-assets/figure/ceasefire-${side}.webp`)}
            x={cx - out - CEASEFIRE_SIZE / 2}
            y={cy - out - CEASEFIRE_SIZE / 2}
            width={CEASEFIRE_SIZE}
            height={CEASEFIRE_SIZE}
          >
            <title>{side === 'peace' ? `Cluster ${cluster} is at Peace: harm there costs a Weapon` : `Cluster ${cluster} is at War`}</title>
          </image>
        )
      })}
    </g>
  )
}

/** How far a target on a piece itself reaches (a Repair, a Tax), in map units. */
const PIECE_HIT_R = 110

/**
 * A target's click area: its circle, cut back wherever another target's center is nearer
 * (`hit-areas.ts`). Unpainted; the reticle drawn with it is the art.
 */
function HitArea({ cx, cy, r, rivals }: HitCircle & { rivals: readonly HitCircle[] }): JSX.Element {
  return <path className="sys-target" d={hitPath(hitPolygon({ cx, cy, r }, rivals))} />
}

/**
 * The centre for a token on a planet's disc, above the building row across its middle: inside the
 * disc where it is large enough, else clear of the row and over the disc's top edge. A gate has no
 * planet, so its token goes at the top of its ring of pieces.
 */
function abovePlanetRow(state: GameState, id: string): readonly [number, number] {
  const planet = systemInfo(id).render.planet
  if (planet === null) {
    const { cx, cy, r } = centreOf(state, id)
    return [cx, cy - r]
  }
  const [px, py, pr] = planet
  return [px, py - Math.max(pr - CLUE_SIZE / 2, CLUE_SIZE)]
}

export function centreOf(state: GameState, id: string): { cx: number; cy: number; r: number } {
  const info = systemInfo(id)
  const occupied = slotsAndPieces(state, id, groupPieces(state, id)).length
  return footprint(info, occupied)
}

/** One stack of identical pieces: same colour, same type, same damage state. */
interface PieceGroup {
  key: string
  color: string
  piece: string
  damaged: boolean
  count: number
  /** Set for buildings, which never stack — each City/Starport is its own token in its own slot. */
  figure?: string
  /** Campaign: a city with a Seat above it (`warden.ts`). */
  seat?: true
}

/**
 * Where the i-th thing at a system sits. Beyond the precomputed points we step outward on a
 * small diagonal rather than wrapping — wrapping put two tokens on the identical point.
 */
function placementFor(s: SystemInfo, i: number): readonly [number, number] {
  const pts = s.render.placements
  if (pts.length === 0) return s.render.anchor
  if (i < pts.length) return pts[i]!
  const overflow = i - pts.length + 1
  const [x, y] = pts[pts.length - 1]!
  return [x + overflow * 46, y + overflow * 46]
}

/**
 * Positions for everything at a system, aligned with `slotsAndPieces`' order.
 *
 * The physical board prints its building slots **on the planet disc**, so buildings and the
 * empty-slot markers — the contiguous prefix `slotsAndPieces` puts first — are laid out as a
 * centred row on `render.planet`. Ships and agents keep the precomputed `placements`, indexed
 * as if the prefix still occupied the early points, so fleets sit exactly where they always
 * did. Gates have no planet (`planet: null`) and keep the old combined layout — their
 * buildings only exist through Gate Ports/Stations, which invent the position anyway.
 */
function positionsFor(
  s: SystemInfo,
  items: readonly Renderable[],
): (readonly [number, number])[] {
  const planet = s.render.planet
  if (planet === null) return items.map((_, i) => placementFor(s, i))
  const isSlotish = (it: Renderable): boolean =>
    it.kind === 'slot' || it.group.piece === 'City' || it.group.piece === 'Starport'
  const onDisc = items.filter(isSlotish).length
  const [px, py, pr] = planet
  // A centred row, spaced one token apart but never wider than the disc allows.
  const spacing = onDisc <= 1 ? 0 : Math.min(92, (2 * pr - 70) / (onDisc - 1))
  return items.map((it, i) => {
    if (!isSlotish(it)) return placementFor(s, i)
    // The prefix is contiguous, so `i` is also the index within the disc row.
    return [px + (i - (onDisc - 1) / 2) * spacing, py] as const
  })
}

/**
 * Where a system's pieces actually sit, and how much room they take.
 *
 * The hit ring used to be centred on `render.anchor`, which is the hand-picked *hub* point.
 * Tokens are laid out at `render.placements`, which fan up to ~100px away from it, so the
 * ring sat beside the ships rather than around them. Centring on the placements in use, and
 * sizing to cover them, puts it where the fleet is.
 */
function footprint(
  s: SystemInfo,
  occupied: number,
): { cx: number; cy: number; r: number } {
  const pts = s.render.placements.slice(0, Math.max(1, occupied))
  if (pts.length === 0) return { cx: s.render.anchor[0], cy: s.render.anchor[1], r: 92 }
  const cx = pts.reduce((n, p) => n + p[0], 0) / pts.length
  const cy = pts.reduce((n, p) => n + p[1], 0) / pts.length
  const reach = Math.max(...pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy)))
  // Half a token beyond the outermost placement, with a floor so a lone piece still rings.
  return { cx, cy, r: Math.max(86, reach + 62) }
}

/** The clusters (1..6) that are not part of this board's layout. */
function outOfPlayClusters(inPlay: readonly number[]): number[] {
  return [1, 2, 3, 4, 5, 6].filter((i) => !inPlay.includes(i))
}

/**
 * Piece -> art basename. Starports use the triangle variant, matching the physical component
 * and the city silhouette. The star variant (`starport-alt`) is HRF's `StarStarports` option.
 */
const PIECE_ART: Record<string, string> = {
  Ship: 'ship',
  City: 'city',
  Starport: 'starport',
  Agent: 'agent',
  Blight: 'blight',
  Flagship: 'flagship',
  Banner: 'banner',
  Bunker: 'bunker',
  Witness: 'witness',
  Pilgrim: 'pilgrim',
}

/** Native on-map size of each token, from the asset dimensions. */
const PIECE_SIZE: Record<string, { w: number; h: number }> = {
  Ship: { w: 194, h: 81 },
  City: { w: 122, h: 122 },
  Starport: { w: 122, h: 122 },
  Agent: { w: 42, h: 68 },
  // The Blight is a round token, about the size of a city on the table.
  Blight: { w: 116, h: 116 },
  // Campaign: a Flagship stands taller than a city, as the piece does on the table.
  Flagship: { w: 131, h: 179 },
  // The Hegemon's Banner, a round token like the Blight's.
  Banner: { w: 116, h: 116 },
  // The Survivalist's Bunker, and the same.
  Bunker: { w: 116, h: 116 },
  // The Pacifist's Witness, a round token of the same size.
  Witness: { w: 116, h: 116 },
  // And the Pathfinder's Pilgrim.
  Pilgrim: { w: 116, h: 116 },
}

const TOKEN_SCALE = 0.72   // 122 -> ~88px, inside the 98px placement spacing

function artFor(group: PieceGroup): string | null {
  const art = PIECE_ART[group.piece]
  if (art === undefined) return null
  return figureArt(group.color, group.seat === true ? SEAT_ART : art, group.damaged)
}

/** Group by colour + piece + damage, so fresh and damaged draw their own art. */
function groupPieces(state: GameState, systemId: string): PieceGroup[] {
  const ids = contentsOf(state.figures, Location.system(systemId))
  const seats = seatsOnMap(state).map((seat) => seat.city)
  const map = new Map<string, PieceGroup>()
  for (const id of ids) {
    const f = parseFigureId(id)
    const damaged = state.damaged.includes(id)
    /*
     * Buildings do not stack. The planet prints one slot per building, so each City and
     * Starport is its own token standing in its own slot — two Cities drawn as one token with a
     * x2 badge left a printed slot looking empty. Ships and agents keep stacking: a fleet is a
     * pile, a building is an address.
     */
    const single = f.piece === 'City' || f.piece === 'Starport'
    const key = single ? id : `${f.color}/${f.piece}/${damaged ? 'dmg' : 'ok'}`
    const g =
      map.get(key) ??
      ({ key, color: f.color, piece: f.piece, damaged, count: 0, ...(single ? { figure: id } : {}), ...(seats.includes(id) ? { seat: true } : {}) } as PieceGroup)
    g.count++
    map.set(key, g)
  }
  // Buildings first so they sit behind the ships fanned in front of them.
  const order = (p: string) => (p === 'City' || p === 'Starport' ? 0 : 1)
  return [...map.values()].sort(
    (a, b) => order(a.piece) - order(b.piece) || a.key.localeCompare(b.key),
  )
}

/**
 * What sits at a system: the pieces there, plus one marker per still-open building slot.
 *
 * Buildings come first, then the empty slots they would fill, then ships and agents — so the
 * building area of a planet reads together. As buildings go up, `freeSlots` shrinks and the
 * empty markers are simply replaced by the real tokens.
 */
type Renderable = { kind: 'slot' } | { kind: 'piece'; group: PieceGroup }

function slotsAndPieces(
  state: GameState,
  systemId: string,
  pieces: PieceGroup[],
): Renderable[] {
  const isBuilding = (p: string) => p === 'City' || p === 'Starport'
  const buildings = pieces.filter((p) => isBuilding(p.piece))
  const rest = pieces.filter((p) => !isBuilding(p.piece))
  const open = Math.max(0, freeSlots(state, systemId))

  return [
    ...buildings.map((group) => ({ kind: 'piece', group }) as const),
    ...Array.from({ length: open }, () => ({ kind: 'slot' }) as const),
    ...rest.map((group) => ({ kind: 'piece', group }) as const),
  ]
}

/** An open building slot on a planet — replaced by a City or Starport once built. */
function EmptySlot({ at }: { at: readonly [number, number] }): JSX.Element {
  const size = 122 * TOKEN_SCALE
  const [bx, by] = at
  return (
    <image
      href={asset('game-assets/figure/building-empty.webp')}
      x={bx - size / 2}
      y={by - size / 2}
      width={size}
      height={size}
      opacity={0.85}
      onError={(e) => {
        ;(e.target as SVGImageElement).style.display = 'none'
      }}
    />
  )
}

/** One token stack drawn with the real component art, with a count if more than one. */
/**
 * A fleet is drawn as ships, not as a numeral.
 *
 * Ships are the piece whose count changes constantly and matters at a glance — reading "how big
 * is that fleet" off a small badge meant reading a digit when the answer could just be the
 * silhouette. Each ship in the stack is a real token, offset up and to the right so the ones
 * behind still show, and the whole stack stays centred on the placement point.
 *
 * Only ships stack. Buildings come one or two to a system and sit in their own slots, and an
 * agent stack is a court thing rather than a map thing, so those keep the count badge.
 */
const STACKS = 'Ship'
/**
 * How many hulls are ever drawn. Nothing in the rules caps a fleet — neither the engine nor HRF
 * limits ships per system, so one can legally hold a faction's whole supply of 15 — so this is a
 * legibility choice, not a rule. Past five the hulls stop adding information and start crowding
 * their neighbours, so the drawing stops and the badge carries the rest: a twelve-ship fleet is
 * five hulls and a "12".
 */
const MAX_STACK = 5
/** Wide enough that each hull is plainly its own ship, not a thickened edge on the one below. */
const STACK_STEP = { x: 14, y: -17 }
const STEP_LEN = Math.hypot(STACK_STEP.x, STACK_STEP.y)

/**
 * A stable pseudo-random 0..1 from a number — the classic sine hash.
 *
 * The scatter below has to be **deterministic**: it is derived from where a stack sits and which
 * ship in it this is, never from `Math.random`, so a fleet lands the same way on every render,
 * after an undo, and on a reloaded save. A random scatter would make the whole map twitch each
 * time any unrelated piece of state changed.
 */
function scatter(seed: number): number {
  const n = Math.sin(seed) * 43758.5453
  return n - Math.floor(n)
}

function PieceBadge({
  at,
  piece,
}: {
  at: readonly [number, number]
  piece: PieceGroup
}): JSX.Element | null {
  const href = artFor(piece)
  if (href === null) return null

  const native = PIECE_SIZE[piece.piece] ?? { w: 100, h: 100 }
  const w = native.w * TOKEN_SCALE
  const h = native.h * TOKEN_SCALE

  const [bx, by] = at
  const stacked = piece.piece === STACKS
  const drawn = stacked ? Math.min(piece.count, MAX_STACK) : 1
  /*
   * A pair of hulls is unambiguous at a glance, so two ships carry no numeral. From three up the
   * overlap starts costing you a beat to count, so the badge states it. Pieces that do not stack
   * need it from two, since one token is all you would otherwise see.
   */
  const showCount = piece.count > (stacked ? 2 : 1)

  const span = drawn - 1

  /*
   * Every fleet climbing the same diagonal at the same pitch read as a ruled ladder rather than
   * as ships. The stack leans by up to ~22° either side of that diagonal, chosen from where it
   * sits, so no two systems stack alike; each hull then takes a small nudge and a few degrees of
   * roll, so a fleet looks set down by hand. All of it is a function of position and index — see
   * `scatter` — so it is stable across renders.
   */
  const lean = (scatter(bx * 0.017 + by * 0.031) - 0.5) * 0.78
  const angle = Math.atan2(STACK_STEP.y, STACK_STEP.x) + lean
  const stepX = Math.cos(angle) * STEP_LEN
  const stepY = Math.sin(angle) * STEP_LEN

  /*
   * Which way the fleet is pointed. The art is drawn facing left, so every fleet on the board
   * sailed the same way; mirroring about half of them gives the map some weather. It is decided
   * per *fleet*, not per hull — ships in one system pointing different ways would read as a
   * scrap rather than a formation — and from a different seed than the lean, so facing and pitch
   * do not correlate.
   */
  const faceRight = stacked && scatter(bx * 0.043 + by * 0.011) > 0.5

  return (
    <g transform={`translate(${bx}, ${by})`}>
      {/* The mirror wraps only the hulls: flipping the group would reverse the numeral too. */}
      <g transform={faceRight ? 'scale(-1, 1)' : undefined}>
        {Array.from({ length: drawn }, (_, i) => {
          // Centre the stack on the point rather than growing away from it.
          const k = i - span / 2
          const nudgeX = stacked ? (scatter(bx + by * 0.7 + i * 3.7) - 0.5) * 7 : 0
          const nudgeY = stacked ? (scatter(bx * 1.3 + by + i * 5.1) - 0.5) * 7 : 0
          const roll = stacked ? (scatter(bx * 0.9 + by * 1.7 + i * 2.3) - 0.5) * 11 : 0
          const cx = k * stepX + nudgeX
          const cy = k * stepY + nudgeY
          return (
            <image
              key={i}
              href={href}
              x={-w / 2 + cx}
              y={-h / 2 + cy}
              width={w}
              height={h}
              transform={roll === 0 ? undefined : `rotate(${roll.toFixed(2)} ${cx} ${cy})`}
              onError={(e) => {
                ;(e.target as SVGImageElement).style.display = 'none'
              }}
            />
          )
        })}
      </g>
      {showCount ? (
        <g transform={`translate(${w / 2 - 6}, ${h / 2 - 6})`}>
          <circle r={26} fill="#0b0d13" stroke={colorOf(piece.color)} strokeWidth={3} />
          <text textAnchor="middle" dy={11} fontSize={32} className="badge-count">
            {piece.count}
          </text>
        </g>
      ) : null}
    </g>
  )
}
